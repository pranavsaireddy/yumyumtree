'use strict';

// DEV-ONLY ROUTER — TODO(S19): remove this file when the admin dashboard owns transitions.
//
// Why it exists: after S12 a paid order reaches 'confirmed' by itself (mock KOT + auto-accept),
// but nothing can drive it further — confirmed → preparing → ready → dispatched/served is the
// kitchen's job, and the kitchen UI is S19. Without this the later half of the state machine and
// the live /track stepper are undrivable locally.
//
// This is NOT a staff API. It has NO authentication and it is mounted ONLY under
// APP_ENV === 'development' (see app.js) — the invariant that keeps it off any real environment.
// The real thing (authenticated, audited, admin_transition_order) is S19.

const express = require('express');

const asyncHandler = require('../middleware/asyncHandler');
const supabase = require('../lib/supabase');
const { transition } = require('../domain/orderStateMachine');

const router = express.Router();

// POST /dev/orders/:id/transition   body: { to: '<status>' }
// Goes through transition() → transition_order RPC like every other status change: even a dev
// tool never writes orders.status directly (INVARIANT), so the whitelist and the audit event
// apply here exactly as they would in production.
router.post(
  '/orders/:id/transition',
  asyncHandler(async (req, res) => {
    const to = req.body && req.body.to;
    if (typeof to !== 'string' || to.trim() === '') {
      return res.status(422).json({ error: 'Body must include { to: "<status>" }', code: 'VALIDATION_ERROR' });
    }

    // Throws 422 INVALID_TRANSITION for an illegal jump and 404 ORDER_NOT_FOUND for a bad id;
    // errorHandler renders both in the { error, code } contract.
    await transition(supabase, req.params.id, to.trim(), 'staff', { via: 'dev_route' });

    return res.status(200).json({ order_id: req.params.id, status: to.trim() });
  })
);

module.exports = router;
