'use strict';

// describe/it/expect/vi are globals (vitest.config.js → test.globals). Pure unit suite — the job
// CORE (pushKotCore) runs with INJECTED fakes for supabase / petpooja / transition, so there is
// no database and no real provider here. Same pattern (and reason) as outboxDrain.test.js.
const { pushKotCore, buildKotPayload } = require('../../queue/jobs/pushKot');

// ── Fake Supabase ──────────────────────────────────────────────────────────────
// Backs the query shapes the job uses:
//   orders       SELECT : .from('orders').select(...).eq('id', id).maybeSingle()
//   order_items  SELECT : .from('order_items').select(...).eq('order_id', id)   (thenable)
//   customers    SELECT : .from('customers').select(...).eq('id', id).maybeSingle()
//   tables       SELECT : .from('tables').select(...).eq('id', id).maybeSingle()
//   order_events INSERT : .from('order_events').insert({...})                  (thenable)
//   RPC                 : .rpc('record_kot_sent', {...})
//
// There is deliberately NO orders UPDATE shape: storing petpooja_order_id moved into the
// record_kot_sent RPC (migration 009) so it is atomic with the kot_sent event.
//
// `errors` lets a test force a specific failure, e.g. { rpc: { message: 'connection reset' } }.
function makeSupabase({ order, items = [], customer = null, table = null, errors = {} }) {
  const inserted = [];
  const rpc = vi.fn(() => Promise.resolve({ error: errors.rpc || null }));

  function builder(name) {
    const state = { table: name, op: 'select', payload: null };
    const chain = {
      select() {
        return chain;
      },
      insert(payload) {
        state.op = 'insert';
        state.payload = payload;
        return chain;
      },
      eq() {
        return chain;
      },
      maybeSingle() {
        if (state.table === 'orders') {
          return Promise.resolve({ data: order, error: errors.ordersSelect || null });
        }
        if (state.table === 'customers') {
          return Promise.resolve({ data: customer, error: errors.customersSelect || null });
        }
        if (state.table === 'tables') {
          return Promise.resolve({ data: table, error: errors.tablesSelect || null });
        }
        return Promise.resolve({ data: null, error: { message: `unhandled maybeSingle on ${state.table}` } });
      },
      then(resolve, reject) {
        let result;
        if (state.table === 'order_items') {
          result = { data: items, error: errors.itemsSelect || null };
        } else if (state.table === 'order_events' && state.op === 'insert') {
          if (errors.eventInsert) {
            result = { error: errors.eventInsert };
          } else {
            inserted.push(state.payload);
            result = { error: null };
          }
        } else {
          result = { data: null, error: { message: `unhandled query on ${state.table}` } };
        }
        return Promise.resolve(result).then(resolve, reject);
      },
    };
    return chain;
  }

  return { from: (name) => builder(name), rpc, _inserted: inserted };
}

const noopLogger = { info: () => {}, warn: () => {}, error: () => {} };

// A realistic pg-boss job as delivered under { includeMetadata: true }: retryCount is the number
// of retries ALREADY performed (0 on the first attempt) and retryLimit is the queue's budget.
// Verified against pg-boss 12.19.1 — JobWithMetadata, dist/types.d.ts:364-365.
const RETRY_LIMIT = 5; // matches the pos.pushKot queue option in queue/workers.js
function makeJob(orderId, retryCount = 0, retryLimit = RETRY_LIMIT) {
  return { id: 'job-1', name: 'pos.pushKot', data: { orderId }, retryCount, retryLimit };
}

const DELIVERY_ORDER = {
  id: 'order-del',
  order_type: 'delivery',
  status: 'placed',
  total: '848.00', // DB numeric arrives as a string — the payload must carry a number
  customer_id: 'cust-1',
  table_id: null,
  delivery_address: { line1: 'Flat 4, Banjara Hills', lat: 17.385, lng: 78.4867 },
  razorpay_payment_id: 'pay_test_123',
  petpooja_order_id: null,
};

const DINE_IN_ORDER = {
  id: 'order-din',
  order_type: 'dine_in',
  status: 'placed',
  total: '499.00',
  customer_id: 'cust-1',
  table_id: 'table-7',
  delivery_address: null,
  razorpay_payment_id: 'pay_test_456',
  petpooja_order_id: null,
};

const ITEMS = [
  { name: 'Chicken Faham (Half)', price: '499.00', quantity: 1 },
  { name: 'Mutton Hand Piece (Full)', price: '349.00', quantity: 1 },
];

const CUSTOMER = { name: 'Pranav', phone: null };

function deps(overrides = {}) {
  return {
    petpooja: { sendOrder: vi.fn(() => Promise.resolve({ success: true, petpooja_order_id: 'pp_mock_999' })) },
    transition: vi.fn(() => Promise.resolve()),
    autoconfirm: true,
    logger: noopLogger,
    ...overrides,
  };
}

describe('pos.pushKot job body', () => {
  it('(a) delivery order → sends the exact expected payload, stores the id, writes kot_sent, confirms', async () => {
    const supabase = makeSupabase({ order: DELIVERY_ORDER, items: ITEMS, customer: CUSTOMER });
    const d = deps();

    await pushKotCore({ job: makeJob('order-del'), supabase, ...d });

    // Asserted as a LITERAL object: this is the contract S21 adapts to PetPooja's save_order, so
    // an accidental extra/renamed/dropped key must fail the suite, not slip through.
    expect(d.petpooja.sendOrder).toHaveBeenCalledTimes(1);
    expect(d.petpooja.sendOrder).toHaveBeenCalledWith({
      order_ref: 'order-del',
      order_type: 'delivery',
      payment: {
        method: 'prepaid',
        razorpay_payment_id: 'pay_test_123',
        amount: 848,
      },
      customer: { name: 'Pranav', phone: null },
      delivery_address: { line1: 'Flat 4, Banjara Hills', lat: 17.385, lng: 78.4867 },
      items: [
        { name: 'Chicken Faham (Half)', price: 499, quantity: 1 },
        { name: 'Mutton Hand Piece (Full)', price: 349, quantity: 1 },
      ],
    });

    // The id store + kot_sent event are ONE atomic RPC call (009), not two client writes.
    expect(supabase.rpc).toHaveBeenCalledTimes(1);
    expect(supabase.rpc).toHaveBeenCalledWith('record_kot_sent', {
      p_order_id: 'order-del',
      p_petpooja_order_id: 'pp_mock_999',
    });
    // No client-side order_events insert on the success path — the RPC owns that write.
    expect(supabase._inserted).toEqual([]);
    expect(d.transition).toHaveBeenCalledWith(supabase, 'order-del', 'confirmed', 'system', { via: 'kot_sent' });
  });

  it('(a2) money and add-ons: amount/prices are numbers from DB rows, and no `addons` key exists (C-02)', async () => {
    const supabase = makeSupabase({ order: DELIVERY_ORDER, items: ITEMS, customer: CUSTOMER });
    const d = deps();

    await pushKotCore({ job: makeJob('order-del'), supabase, ...d });

    const payload = d.petpooja.sendOrder.mock.calls[0][0];
    expect(typeof payload.payment.amount).toBe('number');
    expect(payload.items.every((i) => typeof i.price === 'number')).toBe(true);
    // C-02 is an invariant, so assert on the serialized payload — catches an `addons` key at ANY
    // depth, not just the two levels a hand-written check would remember to look at.
    expect(JSON.stringify(payload)).not.toContain('addons');
  });

  it('(b) dine-in order → payload carries table_number and order_type dine_in, no delivery_address', async () => {
    const supabase = makeSupabase({
      order: DINE_IN_ORDER,
      items: ITEMS,
      customer: CUSTOMER,
      table: { table_number: 7 },
    });
    const d = deps();

    await pushKotCore({ job: makeJob('order-din'), supabase, ...d });

    const payload = d.petpooja.sendOrder.mock.calls[0][0];
    expect(payload.order_type).toBe('dine_in');
    expect(payload.table_number).toBe(7);
    expect(payload).not.toHaveProperty('delivery_address');
  });

  it('(c) failure on the FINAL attempt → kot_attempt_failed + kot_failed{final:true}, error rethrown', async () => {
    const supabase = makeSupabase({ order: DELIVERY_ORDER, items: ITEMS, customer: CUSTOMER });
    const boom = Object.assign(new Error('mock petpooja down'), { code: 'PETPOOJA_DOWN' });
    const d = deps({ petpooja: { sendOrder: vi.fn(() => Promise.reject(boom)) } });

    // pg-boss archives a failed job when retry_count is NOT < retry_limit (plans.js:1136), so the
    // run that SEES retryCount === retryLimit is the last one. attempt is 1-based → limit + 1.
    const job = makeJob('order-del', RETRY_LIMIT, RETRY_LIMIT);

    await expect(pushKotCore({ job, supabase, ...d })).rejects.toThrow('mock petpooja down');

    const events = supabase._inserted.map((e) => e.event);
    expect(events).toEqual(['kot_attempt_failed', 'kot_failed']);
    expect(supabase._inserted[0].payload).toEqual({ attempt: RETRY_LIMIT + 1, error: String(boom) });
    expect(supabase._inserted[1].payload).toMatchObject({ final: true });
    // Nothing was recorded as sent and the order was never advanced on a failure.
    expect(supabase.rpc).not.toHaveBeenCalled();
    expect(d.transition).not.toHaveBeenCalled();
  });

  it('(c2) failure on a NON-final attempt → kot_attempt_failed only, no kot_failed, still rethrown', async () => {
    const supabase = makeSupabase({ order: DELIVERY_ORDER, items: ITEMS, customer: CUSTOMER });
    const boom = new Error('mock petpooja down');
    const d = deps({ petpooja: { sendOrder: vi.fn(() => Promise.reject(boom)) } });

    await expect(pushKotCore({ job: makeJob('order-del', 0), supabase, ...d })).rejects.toThrow('mock petpooja down');

    const events = supabase._inserted.map((e) => e.event);
    expect(events).toEqual(['kot_attempt_failed']);
    expect(events).not.toContain('kot_failed');
    expect(supabase._inserted[0].payload.attempt).toBe(1);
  });

  // THE off-by-one guard: retryCount === retryLimit - 1 still has one retry left, so claiming
  // final: true here would fire kot_failed while the job is still going to run again.
  it('(c3) the attempt just BEFORE the last one is not treated as final', async () => {
    const supabase = makeSupabase({ order: DELIVERY_ORDER, items: ITEMS, customer: CUSTOMER });
    const d = deps({ petpooja: { sendOrder: vi.fn(() => Promise.reject(new Error('down'))) } });

    const job = makeJob('order-del', RETRY_LIMIT - 1, RETRY_LIMIT);
    await expect(pushKotCore({ job, supabase, ...d })).rejects.toThrow('down');

    expect(supabase._inserted.map((e) => e.event)).toEqual(['kot_attempt_failed']);
    expect(supabase._inserted[0].payload.attempt).toBe(RETRY_LIMIT);
  });

  // Finality is read off the JOB's own retryLimit, not a constant in the job module, so a queue
  // whose budget differs is judged by its own budget.
  it('(c4) reads the limit off the job: a retryLimit of 1 makes the second run final', async () => {
    const supabase = makeSupabase({ order: DELIVERY_ORDER, items: ITEMS, customer: CUSTOMER });
    const d = deps({ petpooja: { sendOrder: vi.fn(() => Promise.reject(new Error('down'))) } });

    await expect(pushKotCore({ job: makeJob('order-del', 1, 1), supabase, ...d })).rejects.toThrow('down');

    expect(supabase._inserted.map((e) => e.event)).toEqual(['kot_attempt_failed', 'kot_failed']);
    expect(supabase._inserted[0].payload.attempt).toBe(2);
  });

  it('(d) petpooja_order_id already set → provider never called (at-least-once idempotency, T-016)', async () => {
    const supabase = makeSupabase({
      order: { ...DELIVERY_ORDER, petpooja_order_id: 'pp_mock_already' },
      items: ITEMS,
      customer: CUSTOMER,
    });
    const d = deps();

    await pushKotCore({ job: makeJob('order-del'), supabase, ...d });

    // The provider is the ONLY step skipped — a second send would be a second kitchen ticket.
    expect(d.petpooja.sendOrder).not.toHaveBeenCalled();
    // The post-push writes still run, against the id already on the order. This is the fix for the
    // permanent-strand bug: returning early here left kot_sent and the confirm unrecoverable.
    expect(supabase.rpc).toHaveBeenCalledWith('record_kot_sent', {
      p_order_id: 'order-del',
      p_petpooja_order_id: 'pp_mock_already',
    });
    expect(d.transition).toHaveBeenCalledWith(supabase, 'order-del', 'confirmed', 'system', { via: 'kot_sent' });
  });

  it('(e) PETPOOJA_AUTOCONFIRM disabled → the push is recorded but NO transition attempted', async () => {
    const supabase = makeSupabase({ order: DELIVERY_ORDER, items: ITEMS, customer: CUSTOMER });
    const d = deps({ autoconfirm: false });

    await pushKotCore({ job: makeJob('order-del'), supabase, ...d });

    expect(d.petpooja.sendOrder).toHaveBeenCalledTimes(1);
    expect(supabase.rpc).toHaveBeenCalledWith('record_kot_sent', {
      p_order_id: 'order-del',
      p_petpooja_order_id: 'pp_mock_999',
    });
    expect(d.transition).not.toHaveBeenCalled();
  });

  it('an INVALID_TRANSITION from auto-confirm is a logged skip, not a job failure', async () => {
    const supabase = makeSupabase({ order: DELIVERY_ORDER, items: ITEMS, customer: CUSTOMER });
    const refused = Object.assign(new Error('Invalid transition: cancelled → confirmed'), {
      status: 422,
      code: 'INVALID_TRANSITION',
    });
    const d = deps({ transition: vi.fn(() => Promise.reject(refused)) });

    // Resolves: the KOT was pushed and recorded, which is this job's contract.
    await expect(pushKotCore({ job: makeJob('order-del'), supabase, ...d })).resolves.toBeUndefined();
    expect(supabase.rpc).toHaveBeenCalledTimes(1);
  });

  it('a NON-transition error from auto-confirm still fails the job (it is not swallowed)', async () => {
    const supabase = makeSupabase({ order: DELIVERY_ORDER, items: ITEMS, customer: CUSTOMER });
    const d = deps({
      transition: vi.fn(() => Promise.reject(Object.assign(new Error('db gone'), { code: 'TRANSITION_FAILED' }))),
    });

    await expect(pushKotCore({ job: makeJob('order-del'), supabase, ...d })).rejects.toThrow('db gone');
  });

  // The concurrent-duplicate case (order already holds a DIFFERENT id) is resolved INSIDE
  // record_kot_sent now — it keeps the winner's id and writes no second event — so there is no
  // client-side unique-violation branch left to test here. See 009 for that contract.
  it('a record_kot_sent failure throws so pg-boss retries, and does NOT advance the order', async () => {
    const supabase = makeSupabase({
      order: DELIVERY_ORDER,
      items: ITEMS,
      customer: CUSTOMER,
      errors: { rpc: { message: 'connection reset' } },
    });
    const d = deps();

    await expect(pushKotCore({ job: makeJob('order-del'), supabase, ...d })).rejects.toThrow(/record_kot_sent/);
    expect(d.transition).not.toHaveBeenCalled();
  });

  it('a missing order is permanent: skipped without calling the provider and without throwing', async () => {
    const supabase = makeSupabase({ order: null });
    const d = deps();

    await expect(pushKotCore({ job: makeJob('order-ghost'), supabase, ...d })).resolves.toBeUndefined();
    expect(d.petpooja.sendOrder).not.toHaveBeenCalled();
  });

  it('a transient order-load error throws so pg-boss retries', async () => {
    const supabase = makeSupabase({ order: null, errors: { ordersSelect: { message: 'timeout' } } });

    await expect(pushKotCore({ job: makeJob('order-del'), supabase, ...deps() })).rejects.toThrow(/timeout/);
  });
});

// REGRESSION SUITE for the permanent-strand bug. Before the fix, pushKotCore returned early
// whenever petpooja_order_id was set. So if any post-push step threw AFTER the id was stored, every
// retry short-circuited: kot_sent never landed, the auto-confirm never happened, no failure event
// was recorded, and the order sat at 'placed' forever holding a KOT id. Each test below fails
// against that shape.
describe('pushKot convergence after a post-push failure', () => {
  it('a retry after a failed auto-confirm converges: kot_sent recorded, transition applied, NO second send', async () => {
    // ── Run 1: the provider accepts the ticket and record_kot_sent lands, then the confirm throws
    //    a transport error (not INVALID_TRANSITION), so the job fails with the order at 'placed'.
    const s1 = makeSupabase({ order: DELIVERY_ORDER, items: ITEMS, customer: CUSTOMER });
    const d1 = deps({
      transition: vi.fn(() => Promise.reject(Object.assign(new Error('db gone'), { code: 'TRANSITION_FAILED' }))),
    });

    await expect(pushKotCore({ job: makeJob('order-del', 0), supabase: s1, ...d1 })).rejects.toThrow('db gone');
    expect(d1.petpooja.sendOrder).toHaveBeenCalledTimes(1);
    expect(s1.rpc).toHaveBeenCalledTimes(1);

    // ── Run 2: pg-boss retries. The order now carries the id run 1 stored, which is exactly the
    //    state that used to short-circuit the job into a permanent no-op.
    const s2 = makeSupabase({
      order: { ...DELIVERY_ORDER, petpooja_order_id: 'pp_mock_999' },
      items: ITEMS,
      customer: CUSTOMER,
    });
    const d2 = deps();

    await expect(pushKotCore({ job: makeJob('order-del', 1), supabase: s2, ...d2 })).resolves.toBeUndefined();

    // Converged, and the kitchen was not told twice.
    expect(d2.petpooja.sendOrder).toHaveBeenCalledTimes(0);
    expect(s2.rpc).toHaveBeenCalledWith('record_kot_sent', {
      p_order_id: 'order-del',
      p_petpooja_order_id: 'pp_mock_999',
    });
    expect(d2.transition).toHaveBeenCalledWith(s2, 'order-del', 'confirmed', 'system', { via: 'kot_sent' });
  });

  it('the resumed run does not re-read items/customer — it only replays the post-push writes', async () => {
    // Nothing to build a payload from: no item rows, no customer. A run that still tried to send
    // would produce a garbage ticket; the resumed run must not go near the provider at all.
    const supabase = makeSupabase({
      order: { ...DELIVERY_ORDER, petpooja_order_id: 'pp_mock_999' },
      items: null,
      customer: null,
    });
    const d = deps();

    await expect(pushKotCore({ job: makeJob('order-del', 2), supabase, ...d })).resolves.toBeUndefined();

    expect(d.petpooja.sendOrder).not.toHaveBeenCalled();
    expect(supabase.rpc).toHaveBeenCalledTimes(1);
    expect(d.transition).toHaveBeenCalledTimes(1);
  });

  it('a resumed run whose order is already confirmed settles quietly (re-entrant, no throw)', async () => {
    // The far end of convergence: the confirm DID land last time, so the transition is refused.
    // That is success, not failure — the job must not fail a job whose work is complete.
    const supabase = makeSupabase({
      order: { ...DELIVERY_ORDER, petpooja_order_id: 'pp_mock_999', status: 'confirmed' },
      items: ITEMS,
      customer: CUSTOMER,
    });
    const refused = Object.assign(new Error('Invalid transition: confirmed → confirmed'), {
      status: 422,
      code: 'INVALID_TRANSITION',
    });
    const d = deps({ transition: vi.fn(() => Promise.reject(refused)) });

    await expect(pushKotCore({ job: makeJob('order-del', 3), supabase, ...d })).resolves.toBeUndefined();
    expect(d.petpooja.sendOrder).not.toHaveBeenCalled();
  });
});

describe('buildKotPayload (pure)', () => {
  it('tolerates a null customer and a null phone (Google sign-in provides no phone number)', () => {
    const payload = buildKotPayload({ order: DELIVERY_ORDER, items: ITEMS, customer: null, table: null });
    expect(payload.customer).toEqual({ name: null, phone: null });
  });

  it('emits table_number null for a dine-in order whose table row is missing', () => {
    const payload = buildKotPayload({ order: DINE_IN_ORDER, items: [], customer: CUSTOMER, table: null });
    expect(payload.table_number).toBeNull();
    expect(payload).not.toHaveProperty('delivery_address');
  });

  it('emits an empty items array (never undefined) when there are no item rows', () => {
    const payload = buildKotPayload({ order: DELIVERY_ORDER, items: null, customer: CUSTOMER, table: null });
    expect(payload.items).toEqual([]);
  });

  it('is pure — it does not mutate the order row it is given', () => {
    const order = { ...DELIVERY_ORDER };
    buildKotPayload({ order, items: ITEMS, customer: CUSTOMER, table: null });
    expect(order).toEqual(DELIVERY_ORDER);
  });
});
