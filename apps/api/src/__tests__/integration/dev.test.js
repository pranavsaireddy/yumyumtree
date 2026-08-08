'use strict';

// describe/it/expect are globals (vitest.config.js → test.globals).
//
// This suite guards an INVARIANT, not a feature: "dev-only routes mount solely under
// APP_ENV === 'development'". A dev route reachable in production is an explicit failure
// condition for S12 — /dev/orders/:id/transition has NO authentication and can move any order to
// any status, so its only protection is the mount gate in app.js.
//
// vitest.config.js pins APP_ENV=test for every run, so simply requiring the app here reproduces
// the not-development case. No assertSafeTestDb: an unmounted route 404s before any handler runs,
// so nothing in this file touches the database.
const request = require('supertest');

const app = require('../../app');
const config = require('../../config');

describe('dev routes mount gate', () => {
  it('runs under APP_ENV=test — i.e. NOT development (the precondition for the check below)', () => {
    expect(config.APP_ENV).toBe('test');
  });

  it('POST /dev/orders/:id/transition is NOT mounted → 404', async () => {
    const res = await request(app)
      .post('/dev/orders/00000000-0000-0000-0000-000000000000/transition')
      .send({ to: 'confirmed' });

    expect(res.status).toBe(404);
  });

  it('no /dev/* path is served at all', async () => {
    const res = await request(app).get('/dev');
    expect(res.status).toBe(404);
  });
});
