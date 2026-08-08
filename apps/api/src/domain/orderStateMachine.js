'use strict';

// Application-layer mirror of the order state machine from architecture §7. The DB's
// transition_order RPC is the ULTIMATE enforcer (INVARIANT: status changes only via RPC);
// this module is a pure, fail-fast guard that rejects illegal transitions BEFORE a DB
// round-trip and powers the future admin "next states" UI. Keep it in lockstep with §7.
//
// VALID_TRANSITIONS is copied verbatim from §7. Frozen so the whitelist can't be mutated
// at runtime; allowedTransitions() hands out copies so callers can't mutate it either.
const VALID_TRANSITIONS = Object.freeze({
  pending_payment: ['placed', 'payment_failed', 'expired'],
  placed: ['confirmed', 'rejected', 'cancelled'],
  confirmed: ['preparing', 'cancelled'],
  preparing: ['ready'],
  ready: ['dispatched', 'served'], // dispatched=delivery, served=dine-in
  dispatched: ['delivered', 'cancelled'],
  // Terminal states — no further transitions allowed
  delivered: [],
  served: [],
  cancelled: [],
  rejected: [],
  payment_failed: [],
  expired: [],
});

// Build the domain error in the project's { error, code } contract shape: errorHandler
// reads err.status / err.code / err.message off a thrown Error.
function invalidTransitionError(message) {
  const err = new Error(message);
  err.status = 422;
  err.code = 'INVALID_TRANSITION';
  return err;
}

// Throws when `from` is an unknown status or `to` is not whitelisted from `from`.
// Returns nothing on success.
function assertTransition(from, to) {
  if (!Object.prototype.hasOwnProperty.call(VALID_TRANSITIONS, from)) {
    throw invalidTransitionError(`Invalid transition: unknown status "${from}"`);
  }
  if (!VALID_TRANSITIONS[from].includes(to)) {
    throw invalidTransitionError(`Invalid transition: ${from} → ${to}`);
  }
}

// The whitelist for `from` (a copy), or [] for an unknown status. Powers the admin UI's
// "what can this order move to next" without exposing the frozen internal array.
function allowedTransitions(from) {
  const allowed = VALID_TRANSITIONS[from];
  return allowed ? allowed.slice() : [];
}

// True only for a KNOWN status with no outgoing transitions. Unknown statuses → false.
function isTerminal(status) {
  const allowed = VALID_TRANSITIONS[status];
  return Array.isArray(allowed) && allowed.length === 0;
}

// transition — the ONLY JavaScript path to a status change (architecture §7 signature, kept
// verbatim so the doc and the code stay in lockstep). The DB's transition_order RPC remains the
// ultimate enforcer; this wrapper reads the current status, rejects an illegal move BEFORE the
// write round-trip, and then delegates the status change + audit event to the RPC atomically.
//
// supabase is a PARAMETER, not a module import: the same reason drainOnce takes injected deps —
// it keeps this callable from a job worker, a route, or a unit test with no live database.
//
// @param {object} supabase  service-role client
// @param {string} orderId   uuid
// @param {string} to        target status (must be whitelisted from the current one)
// @param {string} actor     'system' | 'staff' | 'customer' — recorded on the event
// @param {object} payload   extra event context (see the from/to note below)
async function transition(supabase, orderId, to, actor = 'system', payload = {}) {
  const { data: order, error: readError } = await supabase
    .from('orders')
    .select('status')
    .eq('id', orderId)
    .maybeSingle();

  if (readError) {
    const err = new Error(`Failed to load order for transition: ${readError.message}`);
    err.status = 500;
    err.code = 'ORDER_LOOKUP_FAILED';
    throw err;
  }
  // maybeSingle: zero rows is { data: null, error: null }, so "missing" is a clean null check.
  if (!order) {
    const err = new Error('Order not found');
    err.status = 404;
    err.code = 'ORDER_NOT_FOUND';
    throw err;
  }

  // Fail fast on the app-layer mirror before spending a write round-trip on a doomed RPC call.
  assertTransition(order.status, to);

  const { error: rpcError } = await supabase.rpc('transition_order', {
    p_order_id: orderId,
    p_new_status: to,
    p_event: 'status_changed',
    p_actor: actor,
    // DELIBERATE DEVIATION from the §7 example, which passes { from, to, ...payload }: the RPC
    // itself appends `payload || jsonb_build_object('from', v_current, 'to', p_new_status)` (005),
    // so re-including from/to here would duplicate them and let a stale app-side read overwrite
    // the DB's own locked, authoritative values. Pass ONLY the caller's payload.
    p_payload: payload,
  });

  if (rpcError) {
    // The RPC re-checks the whitelist under a row lock, so it can legitimately reject a move that
    // passed the mirror above (a concurrent transition changed the status between read and call).
    // Surface that as the SAME domain error a caller already handles, so a lost race is not
    // mistaken for a transport failure.
    if (/invalid transition/i.test(rpcError.message || '')) {
      throw invalidTransitionError(rpcError.message);
    }
    const err = new Error(`transition_order failed: ${rpcError.message}`);
    err.status = 500;
    err.code = 'TRANSITION_FAILED';
    throw err;
  }
}

module.exports = {
  VALID_TRANSITIONS,
  assertTransition,
  allowedTransitions,
  isTerminal,
  transition,
};
