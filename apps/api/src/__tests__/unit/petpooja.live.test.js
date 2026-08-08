'use strict';

// describe/it/expect are globals (vitest.config.js → test.globals).
//
// WHY THIS IS ITS OWN FILE: services/petpooja.js captures `MODE` once, at module load, from the
// frozen config object. That is deliberate — the provider mode is a boot-time property, not a
// per-call one — so it cannot be flipped from inside a test that has already required the module.
// Vitest isolates the module registry PER FILE, so setting PETPOOJA_MODE before this file's first
// require loads the service fresh in live mode, with no cache manipulation and no source change.
//
// The env assignment MUST stay above every require in this file.
const PREVIOUS_MODE = process.env.PETPOOJA_MODE;
process.env.PETPOOJA_MODE = 'live';

const petpoojaLive = require('../../services/petpooja');

// MODE is now captured, so the env var has done its whole job. Restore it immediately: Vitest may
// run later test files in this same worker process, and a leaked PETPOOJA_MODE=live would make
// them load the service in live mode too.
if (PREVIOUS_MODE === undefined) delete process.env.PETPOOJA_MODE;
else process.env.PETPOOJA_MODE = PREVIOUS_MODE;

describe('petpooja service (live mode)', () => {
  it('loaded in live mode (proves the per-file env override took effect)', () => {
    expect(petpoojaLive.MODE).toBe('live');
  });

  // The seam's core safety property: live mode is a hard 501 until the real integration lands, so
  // an unconfigured "live" deployment fails loudly instead of quietly serving mock data.
  it('sendOrder is a hard 501 — never a silent fallback to mock', async () => {
    await expect(petpoojaLive.sendOrder({ order_ref: 'order-1' })).rejects.toMatchObject({
      status: 501,
      code: 'NOT_IMPLEMENTED',
    });
  });

  it('getMenu is a hard 501 in live mode too', async () => {
    await expect(petpoojaLive.getMenu()).rejects.toMatchObject({
      status: 501,
      code: 'NOT_IMPLEMENTED',
    });
  });
});
