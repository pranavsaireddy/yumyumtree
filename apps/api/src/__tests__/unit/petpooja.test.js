'use strict';

// describe/it/expect are globals (vitest.config.js → test.globals).
const petpooja = require('../../services/petpooja');
const seed = require('../../mocks/petpooja/menu');

// The service defaults to 'mock' mode (PETPOOJA_MODE unset in test env), so getMenu()
// returns the seed verbatim. MODE is captured ONCE at module load from the frozen config, so it
// cannot be flipped from inside this file — the 'live' 501 branch is asserted in its own file,
// petpooja.live.test.js, which sets PETPOOJA_MODE before its first require and gets a fresh
// module registry from Vitest's per-file isolation.
describe('petpooja service (mock mode)', () => {
  it('runs in mock mode by default', () => {
    expect(petpooja.MODE).toBe('mock');
  });

  it('getMenu() returns the seed shaped as { categories, items }', async () => {
    const menu = await petpooja.getMenu();
    expect(menu.categories).toEqual(seed.categories);
    expect(menu.items).toEqual(seed.items);
  });

  it('spot-checks seed prices against the source menu', async () => {
    const menu = await petpooja.getMenu();
    const byId = Object.fromEntries(menu.items.map((i) => [i.petpooja_id, i]));
    expect(byId.item_chicken_faham_half.price).toBe(499);
    expect(byId.item_mutton_hand_piece_full.price).toBe(1399);
    expect(byId.item_french_fries.price).toBe(99);
  });

  it('getCategories() / getItems() are thin wrappers over getMenu()', async () => {
    expect(await petpooja.getCategories()).toEqual(seed.categories);
    expect(await petpooja.getItems()).toEqual(seed.items);
  });
});

describe('petpooja sendOrder (mock KOT push, S12)', () => {
  // MOCK_PETPOOJA_FAIL is read at CALL time (not captured at module load), so these tests can
  // flip it without reloading the module. Restore it after each case so ordering never matters.
  const previous = process.env.MOCK_PETPOOJA_FAIL;
  afterEach(() => {
    if (previous === undefined) delete process.env.MOCK_PETPOOJA_FAIL;
    else process.env.MOCK_PETPOOJA_FAIL = previous;
  });

  it('resolves with { success, petpooja_order_id } and a pp_mock_ prefixed id', async () => {
    delete process.env.MOCK_PETPOOJA_FAIL;

    const result = await petpooja.sendOrder({ order_ref: 'order-1', items: [] });

    expect(result.success).toBe(true);
    expect(typeof result.petpooja_order_id).toBe('string');
    expect(result.petpooja_order_id).toMatch(/^pp_mock_/);
  });

  it('MOCK_PETPOOJA_FAIL=true throws a PETPOOJA_DOWN error (drives the retry/DLQ path)', async () => {
    process.env.MOCK_PETPOOJA_FAIL = 'true';

    await expect(petpooja.sendOrder({ order_ref: 'order-1', items: [] })).rejects.toMatchObject({
      code: 'PETPOOJA_DOWN',
    });
  });

  it('only the literal string "true" injects a failure', async () => {
    process.env.MOCK_PETPOOJA_FAIL = 'yes';

    const result = await petpooja.sendOrder({ order_ref: 'order-1', items: [] });
    expect(result.success).toBe(true);
  });
});
