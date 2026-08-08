'use strict';

const boss = require('./boss');
const logger = require('../lib/logger');

const pushKot = require('./jobs/pushKot');
const dispatchDelivery = require('./jobs/dispatchDelivery');
const sendNotification = require('./jobs/sendNotification');
const awardLoyalty = require('./jobs/awardLoyalty');

// pg-boss v12 notes (the §9 example predates v12; same intent, current API):
//   1. Retry policy (retryLimit/retryBackoff) is a QUEUE-level option set via createQueue —
//      it is NOT a boss.work() option in v12. Jobs inherit it from the queue.
//   2. Queues must be created explicitly before work()/send(). createQueue is idempotent.
//   3. A work handler receives a BATCH (array) of jobs; default batchSize is 1.
//   4. Handlers receive the WHOLE job, not job.data (changed in S12): pushKot must read the
//      retry counter off the job to know whether a failure is its final attempt.
//   5. includeMetadata is REQUIRED for that (S12 fix). Verified in the installed v12.19.1:
//      types.d.ts:351 `Job` carries only id/name/data/expireInSeconds/heartbeatSeconds/signal/
//      groupId/groupTier — NO retry fields; the retry columns live on `JobWithMetadata`
//      (types.d.ts:364-365 retryLimit/retryCount), and plans.js:315 selects the minimal column
//      set unless includeMetadata is on. Without the flag, retryCount is simply absent.
const QUEUES = [
  // Retry policy stays at the QUEUE level, per architecture §9. The job reads the limit back off
  // the job metadata rather than from a shared constant, so the two cannot drift.
  { name: 'pos.pushKot', options: { retryLimit: 5, retryBackoff: true }, handler: pushKot },
  { name: 'delivery.dispatch', options: { retryLimit: 3, retryBackoff: true }, handler: dispatchDelivery },
  { name: 'notify.statusChanged', options: { retryLimit: 3 }, handler: sendNotification },
  { name: 'loyalty.award', options: { retryLimit: 3 }, handler: awardLoyalty },
];

let started = false;

async function startWorkers() {
  await boss.start();

  for (const queue of QUEUES) {
    await boss.createQueue(queue.name, queue.options);
    // includeMetadata: true is what puts retryCount/retryLimit on the job (see note 5 above).
    // Applied to all four queues — the extra columns are one row read at this scale.
    await boss.work(queue.name, { includeMetadata: true }, async (jobs) => {
      for (const job of jobs) {
        // Pass the whole job: handlers destructure job.data themselves, and pushKot also needs
        // the job's retry counter to distinguish a retryable failure from the final one.
        await queue.handler(job);
      }
    });
  }

  started = true;
  logger.info('pg-boss workers started');
}

// Readiness signal for /readyz. Read via the module object (workers.isBossStarted()) so the
// boolean reflects the current value, not a captured reference.
function isBossStarted() {
  return started;
}

module.exports = { startWorkers, isBossStarted };
