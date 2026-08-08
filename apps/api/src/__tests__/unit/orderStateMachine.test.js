'use strict';

// describe/it/expect are globals (vitest.config.js → test.globals). Pure unit suite —
// no DB, so no assertSafeTestDb (that guard is only for DB-touching suites).
const {
  VALID_TRANSITIONS,
  assertTransition,
  allowedTransitions,
  isTerminal,
  transition,
} = require('../../domain/orderStateMachine');

const ALL_STATUSES = Object.keys(VALID_TRANSITIONS);
const TERMINAL_STATUSES = [
  'delivered',
  'served',
  'cancelled',
  'rejected',
  'payment_failed',
  'expired',
];

describe('orderStateMachine', () => {
  describe('assertTransition — every whitelisted transition passes', () => {
    // Drive directly off the §7 table so the test can't drift from the source of truth.
    for (const [from, targets] of Object.entries(VALID_TRANSITIONS)) {
      for (const to of targets) {
        it(`allows ${from} → ${to}`, () => {
          expect(() => assertTransition(from, to)).not.toThrow();
        });
      }
    }
  });

  describe('assertTransition — representative invalid transitions reject', () => {
    const invalid = [
      ['delivered', 'preparing'],
      ['cancelled', 'dispatched'],
      ['served', 'dispatched'],
      ['preparing', 'placed'],
    ];
    for (const [from, to] of invalid) {
      it(`rejects ${from} → ${to} with 422 INVALID_TRANSITION`, () => {
        expect(() => assertTransition(from, to)).toThrow();
        try {
          assertTransition(from, to);
        } catch (err) {
          expect(err.status).toBe(422);
          expect(err.code).toBe('INVALID_TRANSITION');
        }
      });
    }
  });

  describe('terminal states reject ALL outgoing transitions', () => {
    for (const from of TERMINAL_STATUSES) {
      it(`${from} is terminal and rejects every target status`, () => {
        expect(isTerminal(from)).toBe(true);
        for (const to of ALL_STATUSES) {
          expect(() => assertTransition(from, to)).toThrow();
        }
      });
    }
  });

  it('rejects an unknown from-state', () => {
    expect(() => assertTransition('banana', 'placed')).toThrow();
    try {
      assertTransition('banana', 'placed');
    } catch (err) {
      expect(err.status).toBe(422);
      expect(err.code).toBe('INVALID_TRANSITION');
    }
  });

  describe('allowedTransitions', () => {
    it('returns the whitelist array for a known state', () => {
      expect(allowedTransitions('ready')).toEqual(['dispatched', 'served']);
    });

    it('returns a copy — mutating it does not corrupt the table', () => {
      allowedTransitions('ready').push('hacked');
      expect(allowedTransitions('ready')).toEqual(['dispatched', 'served']);
    });

    it('returns [] for an unknown state', () => {
      expect(allowedTransitions('banana')).toEqual([]);
    });
  });

  describe('isTerminal', () => {
    it('is true for a terminal state', () => {
      expect(isTerminal('delivered')).toBe(true);
    });

    it('is false for a non-terminal state', () => {
      expect(isTerminal('placed')).toBe(false);
    });

    it('is false for an unknown state', () => {
      expect(isTerminal('banana')).toBe(false);
    });
  });

  // transition() takes supabase as a parameter, so a hand-made fake is enough — no DB here.
  // makeSupabase serves one order row and records every rpc() call.
  describe('transition (the only JS path to a status change)', () => {
    function makeSupabase({ status = 'placed', rowMissing = false, readError = null, rpcError = null } = {}) {
      const rpc = vi.fn(() => Promise.resolve({ error: rpcError }));
      const from = () => ({
        select: () => ({
          eq: () => ({
            maybeSingle: () =>
              Promise.resolve({ data: rowMissing ? null : { status }, error: readError }),
          }),
        }),
      });
      return { from, rpc };
    }

    it('calls transition_order with the exact expected params', async () => {
      const supabase = makeSupabase({ status: 'placed' });

      await transition(supabase, 'order-1', 'confirmed', 'system', { via: 'kot_sent' });

      expect(supabase.rpc).toHaveBeenCalledTimes(1);
      expect(supabase.rpc).toHaveBeenCalledWith('transition_order', {
        p_order_id: 'order-1',
        p_new_status: 'confirmed',
        p_event: 'status_changed',
        p_actor: 'system',
        p_payload: { via: 'kot_sent' },
      });
    });

    it('defaults actor to system and payload to an empty object', async () => {
      const supabase = makeSupabase({ status: 'placed' });

      await transition(supabase, 'order-1', 'confirmed');

      const params = supabase.rpc.mock.calls[0][1];
      expect(params.p_actor).toBe('system');
      expect(params.p_payload).toEqual({});
    });

    it('does NOT put from/to in the payload — the RPC appends those itself (005)', async () => {
      const supabase = makeSupabase({ status: 'placed' });

      await transition(supabase, 'order-1', 'confirmed', 'staff', { via: 'dev_route' });

      const payload = supabase.rpc.mock.calls[0][1].p_payload;
      expect(payload).toEqual({ via: 'dev_route' });
      expect(payload).not.toHaveProperty('from');
      expect(payload).not.toHaveProperty('to');
    });

    it('throws INVALID_TRANSITION for an illegal jump BEFORE any RPC call is made', async () => {
      const supabase = makeSupabase({ status: 'preparing' });

      await expect(transition(supabase, 'order-1', 'delivered')).rejects.toMatchObject({
        status: 422,
        code: 'INVALID_TRANSITION',
      });
      // The whole point of the app-layer mirror: a doomed transition costs no write round-trip.
      expect(supabase.rpc).not.toHaveBeenCalled();
    });

    it('throws INVALID_TRANSITION from a terminal state, without calling the RPC', async () => {
      const supabase = makeSupabase({ status: 'cancelled' });

      await expect(transition(supabase, 'order-1', 'confirmed')).rejects.toMatchObject({
        code: 'INVALID_TRANSITION',
      });
      expect(supabase.rpc).not.toHaveBeenCalled();
    });

    it('throws 404 ORDER_NOT_FOUND when the order does not exist', async () => {
      const supabase = makeSupabase({ rowMissing: true });

      await expect(transition(supabase, 'nope', 'confirmed')).rejects.toMatchObject({
        status: 404,
        code: 'ORDER_NOT_FOUND',
      });
      expect(supabase.rpc).not.toHaveBeenCalled();
    });

    it('throws ORDER_LOOKUP_FAILED when reading the current status errors', async () => {
      const supabase = makeSupabase({ readError: { message: 'timeout' } });

      await expect(transition(supabase, 'order-1', 'confirmed')).rejects.toMatchObject({
        status: 500,
        code: 'ORDER_LOOKUP_FAILED',
      });
    });

    // The RPC re-checks the whitelist under a row lock, so it can reject a move that passed the
    // mirror (a concurrent transition landed in between). That must surface as the domain error,
    // not as a transport failure, or a lost race looks like an outage.
    it('maps an RPC invalid-transition error onto INVALID_TRANSITION', async () => {
      const supabase = makeSupabase({
        status: 'placed',
        rpcError: { message: 'Invalid transition: cancelled → confirmed' },
      });

      await expect(transition(supabase, 'order-1', 'confirmed')).rejects.toMatchObject({
        status: 422,
        code: 'INVALID_TRANSITION',
      });
    });

    it('maps any other RPC error onto 500 TRANSITION_FAILED', async () => {
      const supabase = makeSupabase({ status: 'placed', rpcError: { message: 'connection reset' } });

      await expect(transition(supabase, 'order-1', 'confirmed')).rejects.toMatchObject({
        status: 500,
        code: 'TRANSITION_FAILED',
      });
    });
  });
});
