-- 009_record_kot_sent.sql
-- CREATE OR REPLACE makes this idempotent (same style as 005_functions.sql).
-- Requires 001 and 002 to have been applied first; 008's partial unique index on
-- petpooja_order_id is the constraint-level backstop behind it.

-- ---------------------------------------------------------------------------
-- record_kot_sent
-- Called by the pos.pushKot job after the POS accepts a kitchen ticket.
-- Atomically: stores the external KOT id on the order and appends the kot_sent
-- audit event. These are two tables, so they must not be two client writes —
-- the same reason place_order / confirm_order / transition_order exist.
--
-- WHY ATOMIC MATTERS HERE: the outbox drain is at-least-once, so pushKot can run
-- twice. Before this function existed, the job stored the id and then inserted the
-- event separately; a failure in between left the order holding a KOT id with no
-- kot_sent event, and the job's own "already pushed" guard then made every retry
-- return immediately — the order sat at 'placed' forever with nothing able to
-- detect it. One transaction plus the re-entrancy below removes that window.
--
-- RE-ENTRANT by design (this is what lets the job retry safely):
--   * same order + same id, called twice  -> exactly one kot_sent event, no error
--   * order already holds a DIFFERENT id  -> concurrent duplicate: the winner's id
--     is left untouched and NO second event is written
--
-- Does NOT touch orders.status. Status changes remain the exclusive province of
-- transition_order (INVARIANT §3); the caller advances placed -> confirmed itself.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION record_kot_sent(
  p_order_id          uuid,
  p_petpooja_order_id text
) RETURNS void
LANGUAGE plpgsql
AS $$
DECLARE
  v_existing text;
BEGIN
  -- Lock the order row for the duration of this transaction so two concurrent
  -- workers cannot both pass the IS NULL check below.
  SELECT petpooja_order_id INTO v_existing
  FROM orders
  WHERE id = p_order_id
  FOR UPDATE;

  -- SELECT INTO sets FOUND. A missing order is a genuine anomaly (confirm_order
  -- writes the order and the outbox row in one transaction), so raise rather than
  -- silently succeeding on a no-op.
  IF NOT FOUND THEN
    RAISE EXCEPTION 'record_kot_sent: order % not found', p_order_id;
  END IF;

  -- Concurrent duplicate: another push already claimed this order with a different
  -- external id. That id is the one the kitchen knows about, so leave it in place
  -- and write no second event — the winner's own call recorded (or will record) it.
  IF v_existing IS NOT NULL AND v_existing <> p_petpooja_order_id THEN
    RETURN;
  END IF;

  IF v_existing IS NULL THEN
    UPDATE orders
    SET petpooja_order_id = p_petpooja_order_id
    WHERE id = p_order_id;
  END IF;

  -- Exactly one kot_sent per order, so a retry after a mid-write failure converges
  -- instead of appending duplicate audit rows.
  IF NOT EXISTS (
    SELECT 1 FROM order_events
    WHERE order_id = p_order_id
      AND event    = 'kot_sent'
  ) THEN
    INSERT INTO order_events (order_id, event, actor, payload)
    VALUES (
      p_order_id,
      'kot_sent',
      'system',
      jsonb_build_object('petpooja_order_id', p_petpooja_order_id)
    );
  END IF;
END;
$$;
