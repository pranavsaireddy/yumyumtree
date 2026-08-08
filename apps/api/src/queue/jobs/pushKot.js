'use strict';

// pos.pushKot — turn a paid order into a kitchen ticket. This is the job that finally makes a
// 'placed' order DO something (T-015), running against the MOCK PetPooja provider.
//
// WHY THE PAYLOAD IS NOT PETPOOJA'S REAL save_order SHAPE: the real body requires per-item TAX
// BIFURCATION (CGST/SGST split) and REAL PetPooja item ids. This project has neither — there is
// no tax model in the schema at all, and menu_items.petpooja_id currently holds placeholder
// values, not ids PetPooja would recognise. Inventing either here would be fiction that S21 has
// to unpick. So buildKotPayload emits an INTERNAL, honest shape describing our own order, and
// services/petpooja.js is the SINGLE place S21 adapts internal → external.
//
// Add-ons are cut (C-02): there is no `addons` key in this payload, and order_items.addons is
// deliberately not even selected.

const config = require('../../config');
const loggerSingleton = require('../../lib/logger');
const supabaseSingleton = require('../../lib/supabase');
const petpoojaSingleton = require('../../services/petpooja');
const { transition: transitionSingleton } = require('../../domain/orderStateMachine');

const QUEUE = 'pos.pushKot';

// Retry metadata comes off the JOB (queue/workers.js passes includeMetadata: true), verified
// against the installed pg-boss 12.19.1: retryCount/retryLimit are declared on JobWithMetadata
// (dist/types.d.ts:364-365) and selected only under includeMetadata (dist/plans.js:315-321).
//
// retryCount is a RETRY count, so it is 0 on the first attempt → attempt = retryCount + 1.
// FINALITY: pg-boss decides a failed job's next state with `retry_count < retry_limit THEN retry
// ELSE failed` (dist/plans.js:1136), comparing the SAME counter the handler just saw. So the run
// where retryCount === retryLimit is the last one — after it throws, the job is archived failed.
function isFinalAttempt(job) {
  return job.retryCount >= job.retryLimit;
}

/**
 * buildKotPayload — PURE. Given the order and its related rows, produce the KOT body.
 *
 * Shape is internal (see the file-top note). Exactly one of delivery_address / table_number is
 * present, keyed off order_type — the real API carries the same distinction in one payload field.
 *
 * @param {{ order: object, items: object[], customer: object|null, table: object|null }} input
 */
function buildKotPayload({ order, items, customer, table }) {
  const isDineIn = order.order_type === 'dine_in';

  return {
    order_ref: order.id,
    order_type: order.order_type,
    payment: {
      // Every order reaching this job is already paid — confirm_order runs only on a verified
      // payment.captured webhook, so the POS is always told the money is collected.
      method: 'prepaid',
      razorpay_payment_id: order.razorpay_payment_id,
      // Rupees, straight off the DB row. Paise exist ONLY at the Razorpay edge (conventions).
      amount: Number(order.total),
    },
    customer: {
      name: (customer && customer.name) || null,
      // Google sign-in yields no phone number, so this is legitimately null for most orders.
      // The kitchen gets the ticket either way; a rider callback number is a Shadowfax concern.
      phone: (customer && customer.phone) || null,
    },
    ...(isDineIn
      ? { table_number: (table && table.table_number) != null ? table.table_number : null }
      : { delivery_address: order.delivery_address || null }),
    items: (items || []).map((i) => ({
      // name + price are the ORDER-TIME snapshot from order_items — never re-priced from the
      // live menu, so a later menu edit cannot rewrite what the kitchen was told.
      name: i.name,
      price: Number(i.price),
      quantity: i.quantity,
    })),
  };
}

// Best-effort audit write. Used on the FAILURE path only: if recording the failure itself fails,
// the ORIGINAL provider error must still be the one that propagates, so this never throws.
async function recordEvent(supabase, logger, orderId, event, payload) {
  const { error } = await supabase.from('order_events').insert({
    order_id: orderId,
    event,
    actor: 'system',
    payload,
  });
  if (error) {
    logger.error({ orderId, event, err: error }, `${QUEUE}: failed to write audit event`);
  }
}

/**
 * pushKotCore — the job body with dependencies INJECTED, so it is unit-testable without a live
 * database and without a real provider. Same pattern (and same reason) as outboxDrain.drainOnce.
 *
 * @param {object} deps.job         the pg-boss job (payload in job.data, retry counter on the job)
 * @param {object} deps.supabase    service-role client
 * @param {object} deps.petpooja    provider seam (needs .sendOrder)
 * @param {Function} deps.transition  orderStateMachine.transition
 * @param {boolean} deps.autoconfirm  config.PETPOOJA_AUTOCONFIRM
 * @param {object} deps.logger      pino logger (injected so the unit suite stays quiet)
 */
async function pushKotCore({ job, supabase, petpooja, transition, autoconfirm, logger }) {
  const { orderId } = job.data;
  logger.info({ orderId }, QUEUE);

  // ── 1. Load the order ────────────────────────────────────────────────────────
  const { data: order, error: orderErr } = await supabase
    .from('orders')
    .select('id, order_type, status, total, customer_id, table_id, delivery_address, razorpay_payment_id, petpooja_order_id')
    .eq('id', orderId)
    .maybeSingle();

  // TRANSIENT (DB/network): throw so pg-boss retries.
  if (orderErr) throw new Error(`${QUEUE}: load order ${orderId} failed: ${orderErr.message}`);

  // PERMANENT: confirm_order writes the order and the outbox row in one transaction, so a
  // missing order is a data anomaly that will never resolve. Retrying it 5 times just spams
  // errors — same reasoning the outbox drain applies to its own order-not-found case.
  if (!order) {
    logger.warn({ orderId }, `${QUEUE}: order not found — skipping, data anomaly (not retried)`);
    return;
  }

  // ── 2. Push the KOT, unless it has already been pushed ───────────────────────
  // The drain is at-least-once, so this job CAN run twice for one order. What must not repeat is
  // the PROVIDER CALL — a second send is a second kitchen ticket.
  //
  // The guard therefore skips only the send, NOT the rest of the job. Returning early here (the
  // original S12 shape) is what stranded an order permanently: if the post-push writes below threw
  // AFTER petpooja_order_id was stored, every retry saw a populated id, returned immediately, and
  // no kot_sent / auto-confirm ever landed. Falling through instead makes a retry CONVERGE, and
  // the writes below are re-entrant precisely so that is safe.
  let petpoojaOrderId = order.petpooja_order_id;

  if (petpoojaOrderId) {
    logger.info(
      { orderId, petpoojaOrderId },
      `${QUEUE}: KOT already pushed — skipping the provider call, converging the post-push writes`
    );
  } else {
    // ── Load the related rows the kitchen needs (only when actually sending) ────
    // order_items.addons is NOT selected — add-ons are cut (C-02).
    const { data: items, error: itemsErr } = await supabase
      .from('order_items')
      .select('name, price, quantity')
      .eq('order_id', orderId);
    if (itemsErr) throw new Error(`${QUEUE}: load order_items for ${orderId} failed: ${itemsErr.message}`);

    const { data: customer, error: customerErr } = await supabase
      .from('customers')
      .select('name, phone')
      .eq('id', order.customer_id)
      .maybeSingle();
    if (customerErr) throw new Error(`${QUEUE}: load customer for ${orderId} failed: ${customerErr.message}`);

    // Dine-in only: the kitchen needs the human-readable table number, not our uuid table_id.
    let table = null;
    if (order.order_type === 'dine_in' && order.table_id) {
      const { data: tableRow, error: tableErr } = await supabase
        .from('tables')
        .select('table_number')
        .eq('id', order.table_id)
        .maybeSingle();
      if (tableErr) throw new Error(`${QUEUE}: load table for ${orderId} failed: ${tableErr.message}`);
      table = tableRow;
    }

    const payload = buildKotPayload({ order, items, customer, table });

    let result;
    try {
      result = await petpooja.sendOrder(payload);
    } catch (err) {
      const attempt = job.retryCount + 1;
      await recordEvent(supabase, logger, orderId, 'kot_attempt_failed', { attempt, error: String(err) });

      if (isFinalAttempt(job)) {
        // Last attempt: the retry budget is spent, so this order will NOT reach the kitchen without
        // human action. The distinct event is what the admin System Health card (S19) reads.
        await recordEvent(supabase, logger, orderId, 'kot_failed', { final: true, attempt, error: String(err) });
        logger.error({ orderId, attempt }, `${QUEUE}: FINAL attempt failed — order will not reach the kitchen`);
      }

      // Rethrow so pg-boss applies its backoff and eventually archives the job as failed
      // (visible via dlq.getFailedCounts()). Swallowing here would lose the side effect silently.
      throw err;
    }

    petpoojaOrderId = result.petpooja_order_id;
  }

  // ── 3. Record the push ATOMICALLY (migration 009) ────────────────────────────
  // Storing petpooja_order_id and appending kot_sent are two tables, so they go through an RPC —
  // the same invariant place_order / confirm_order / transition_order exist to satisfy. Doing them
  // as two separate client writes is what allowed a half-recorded push.
  //
  // record_kot_sent is re-entrant: same order + same id twice leaves exactly one kot_sent event
  // and does not error, and it will not overwrite a DIFFERENT id already on the order (the
  // concurrent-duplicate case — the winner keeps it and no second event is written). That is what
  // makes the fall-through above safe on every retry.
  //
  // RESIDUAL WINDOW (T-016, not closable here): if THIS call fails, its transaction rolls back and
  // petpooja_order_id is never stored — so the retry sees NULL and sends a SECOND ticket. That is
  // the dual-write problem; no amount of local transactionality fixes it, because the provider call
  // sits outside our database. The real close is provider-side idempotency on clientOrderID, which
  // is precisely what T-016 requires of the S21 integration.
  const { error: rpcError } = await supabase.rpc('record_kot_sent', {
    p_order_id: orderId,
    p_petpooja_order_id: petpoojaOrderId,
  });
  if (rpcError) throw new Error(`${QUEUE}: record_kot_sent failed for ${orderId}: ${rpcError.message}`);

  // ── 4. MOCK-PHASE AUTO-ACCEPT ────────────────────────────────────────────────
  // Real PetPooja pushes acceptance back to us: it POSTs a status callback (C-03) and THAT is
  // what moves placed → confirmed in S21. There is no callback from the mock, so a KOT accepted
  // by nobody would leave every order stuck at 'placed' and the kitchen lifecycle untestable.
  // This flag-gated transition stands in for that callback, and is deleted when the real one
  // lands. Set PETPOOJA_AUTOCONFIRM=false to see the un-assumed behaviour.
  if (autoconfirm) {
    try {
      await transition(supabase, orderId, 'confirmed', 'system', { via: 'kot_sent' });
    } catch (err) {
      // Someone already moved the order on (a cancellation, a concurrent transition). The KOT is
      // pushed and recorded — that is this job's contract — so a refused transition is a logged
      // skip, not a job failure that would retry the push.
      if (err.code === 'INVALID_TRANSITION') {
        logger.warn({ orderId, err: err.message }, `${QUEUE}: auto-confirm skipped — transition not allowed`);
      } else {
        throw err;
      }
    }
  }
}

// The pg-boss handler. queue/workers.js passes the whole JOB (not just job.data) so the body can
// read the retry counter.
module.exports = async function pushKot(job) {
  return pushKotCore({
    job,
    supabase: supabaseSingleton,
    petpooja: petpoojaSingleton,
    transition: transitionSingleton,
    autoconfirm: config.PETPOOJA_AUTOCONFIRM,
    logger: loggerSingleton,
  });
};

module.exports.pushKotCore = pushKotCore;
module.exports.buildKotPayload = buildKotPayload;
