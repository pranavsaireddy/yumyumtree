'use strict';

// PetPooja menu service — THE SEAM. Today it serves a mock seed; S21 replaces the 'mock'
// branch with real PetPooja HTTP (§17 getCategory / getItems) syncing into menu_items /
// menu_categories, and the route reads from the DB. Nothing else in the app changes.
//
// Mode flag pattern (the template every external provider copies): MODE comes from config,
// defaults to 'mock' because PetPooja credentials don't exist yet. 'live' is intentionally
// a hard 501 until S21 — never a silent fallback to mock.

const config = require('./../config');
const seed = require('../mocks/petpooja/menu');
const supabase = require('../lib/supabase');

const MODE = config.PETPOOJA_MODE || 'mock';

function notImplemented() {
  const err = new Error('PetPooja live mode is not implemented yet (real sync lands in S21)');
  err.status = 501;
  err.code = 'NOT_IMPLEMENTED';
  return err;
}

// Mimic a network round-trip in mock mode so callers exercise the async path. Jitter only,
// no real I/O; the 50-150ms default keeps the menu tests fast.
function jitter(minMs = 50, spanMs = 100) {
  const ms = minMs + Math.floor(Math.random() * spanMs);
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// getMenu — the §12 source. Returns the provider's full menu as { categories, items }
// (flat item list + categories; the frontend groups items by category_ref). The route owns
// the §12 visibility filtering (inactive categories), keeping this service a faithful mirror
// of what the provider returns.
async function getMenu() {
  if (MODE === 'live') {
    throw notImplemented();
  }
  await jitter();
  return { categories: seed.categories, items: seed.items };
}

// getMenuFromDb — the route's ACTUAL source as of S8. The S7 seed populated menu_categories
// + menu_items with real uuid ids; the route now reads them so the cart can store an item's
// uuid `id` (POST /api/orders fetches menu_items by id). getMenu() above is UNCHANGED and stays
// the seed source for scripts/seedMenu.js and the S21 live seam — only the route's source moved.
//
// This is a faithful DB mirror: it returns EVERY category and item (ordered by sort_order)
// mapped to the §12 client contract, and does NOT filter. The route keeps ownership of §12
// visibility filtering (inactive categories excluded; unavailable items kept with the flag),
// exactly as before — now over DB rows. Each item carries BOTH ids: `id` (uuid, for the cart →
// order path), `petpooja_id` (text), `category_id` (uuid), and `category_ref` (the parent's
// petpooja_id, kept for backward-compat with the frontend's category_ref grouping).
async function getMenuFromDb() {
  const { data: categories, error: catError } = await supabase
    .from('menu_categories')
    .select('id, petpooja_id, name, sort_order, is_active')
    .order('sort_order', { ascending: true });
  if (catError) {
    const err = new Error('Failed to fetch menu categories');
    err.status = 500;
    err.code = 'MENU_FETCH_FAILED';
    throw err;
  }

  const { data: items, error: itemError } = await supabase
    .from('menu_items')
    .select('id, petpooja_id, category_id, name, description, price, is_veg, is_available, image_url, sort_order')
    .order('sort_order', { ascending: true });
  if (itemError) {
    const err = new Error('Failed to fetch menu items');
    err.status = 500;
    err.code = 'MENU_FETCH_FAILED';
    throw err;
  }

  // category_id (uuid) → petpooja_id (text), so each item can carry category_ref for the
  // backward-compat client contract without a join.
  const petpoojaIdByCategoryId = {};
  for (const c of categories || []) {
    petpoojaIdByCategoryId[c.id] = c.petpooja_id;
  }

  const mappedCategories = (categories || []).map((c) => ({
    id: c.id,
    petpooja_id: c.petpooja_id,
    name: c.name,
    sort_order: c.sort_order,
    is_active: c.is_active,
  }));

  const mappedItems = (items || []).map((i) => ({
    id: i.id,
    petpooja_id: i.petpooja_id,
    category_id: i.category_id,
    category_ref: petpoojaIdByCategoryId[i.category_id] || null,
    name: i.name,
    description: i.description,
    // DB numeric comes back as a string over the wire — coerce so the client never has to.
    price: Number(i.price),
    is_veg: i.is_veg,
    is_available: i.is_available,
    image_url: i.image_url,
  }));

  return { categories: mappedCategories, items: mappedItems };
}

// Thin §17 wrappers (getCategory / getItems map to these). Kept for seam fidelity so S21 can
// swap each branch independently; getMenu is the seed source today.
async function getCategories() {
  const menu = await getMenu();
  return menu.categories;
}

async function getItems() {
  const menu = await getMenu();
  return menu.items;
}

// sendOrder — push one order to the POS as a kitchen ticket. ONE function, deliberately, even
// though delivery and dine-in behave differently downstream: the real PetPooja API has a single
// save_order endpoint with an `order_type` field on the payload (H = home delivery, P = parcel,
// D = dine-in). Modelling sendDeliveryOrder/sendDineInOrder now would bake in a seam that S21
// would have to demolish, so the branch lives in the PAYLOAD, not in the function list.
//
// THIS IS THE ADAPTATION POINT. S21 replaces the mock branch below with real HTTP and maps our
// internal payload (built by queue/jobs/pushKot.js → buildKotPayload) onto PetPooja's real
// save_order body — including the tax bifurcation and the real PetPooja item ids that our schema
// does not carry yet. Callers never learn the difference.
//
// @param {object} payload  internal KOT payload — see buildKotPayload for the shape
// @returns {Promise<{ success: boolean, petpooja_order_id: string }>}
async function sendOrder(payload) {
  if (MODE === 'live') {
    throw notImplemented();
  }

  // A failing call costs latency too, so jitter BEFORE the failure branch — that is what makes
  // the 5 backed-off retries observably spaced in the manual test.
  await jitter(150, 250);

  // Fault injection for exercising retry/backoff/DLQ against a harmless provider. Read from
  // process.env (not config) ON PURPOSE: config is frozen at boot, and this is a per-run test
  // toggle, so `MOCK_PETPOOJA_FAIL=true npm run dev` must be enough to flip it. Never used in
  // production — 'live' mode does not reach this line.
  if (process.env.MOCK_PETPOOJA_FAIL === 'true') {
    throw Object.assign(new Error('mock petpooja down'), { code: 'PETPOOJA_DOWN' });
  }

  return { success: true, petpooja_order_id: `pp_mock_${Date.now()}` };
}

module.exports = { getMenu, getMenuFromDb, getCategories, getItems, sendOrder, MODE };
