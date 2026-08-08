-- 008_petpooja_order_id_unique.sql
-- Idempotent via IF NOT EXISTS. Requires 001_core_tables.sql to have been applied first.
--
-- WHY (T-016): the outbox drain is AT-LEAST-ONCE. A row can be re-sent if mark-processed fails
-- after a successful boss.send, or on a restart mid-batch — so pos.pushKot can run twice for the
-- same order. Once that job places a REAL kitchen ticket, a duplicate run is a duplicate KOT.
-- The job's read-then-write guard (order.petpooja_order_id already set → skip) closes the common
-- case but is NOT atomic: two concurrent workers can both read NULL before either writes.
--
-- This partial unique index makes the guarantee a DATABASE CONSTRAINT instead of app logic,
-- exactly as orders_razorpay_payment_id_idx (003) does for at-least-once Razorpay webhooks —
-- the project's idempotency invariant is "by constraint, not by check".
--
-- Partial (WHERE NOT NULL) so the many orders that have no KOT yet do not collide with each
-- other on NULL — same shape and reasoning as the razorpay_payment_id index in 003.
CREATE UNIQUE INDEX IF NOT EXISTS orders_petpooja_order_id_idx
  ON orders (petpooja_order_id)
  WHERE petpooja_order_id IS NOT NULL;
