# YumYumTree — Implementation Roadmap & Claude Code Program
> Role: Staff Engineer / TPM program for a single developer using Claude Code.
> Source of truth: `YumYumTree_Full_Context.md` (architecture v3). When this roadmap and the architecture disagree, the architecture wins — flag the conflict, do not silently resolve it.

---

## 0. How to Use This Roadmap

1. One session = one focused work block (3–4 hrs). Large sessions are tagged **[L]** and may take two blocks — they still end at a single checkpoint.
2. Per session ritual:
   - Read **Pre-Session Prerequisites** and complete them manually (Claude Code cannot do these).
   - Paste the **Claude Code Prompt** into Claude Code from the repo root.
   - Review every generated file. Reject anything out of scope.
   - Run the **Manual Testing Checklist** yourself.
   - If all **Acceptance Criteria** pass → commit with the suggested message → append the **Claude Context Update** to `claude.md`.
   - If any **Failure Condition** triggers → fix within the session or revert; never carry a broken state forward.
3. Rules Claude Code must always obey (include in every prompt; also keep in `claude.md`):
   - Architecture document is authoritative.
   - Build only what the session scope says. No future features, no speculative abstractions.
   - Repository must boot, lint, and pass all existing tests at the end of every session.
   - External services are mocked behind env flags until their dedicated "real integration" session.
   - Never trust client-supplied prices, totals, or status transitions.
   - Secrets only via env vars; never committed, never hardcoded.

---

## 1. High-Level Roadmap

| Phase | Sessions | Theme | Exit Checkpoint |
|---|---|---|---|
| A — Foundation | 1–3 | Schema + backend platform + domain core | DB complete, server hardened, tested pure logic |
| B — Menu Slice | 4–5 | Mock PetPooja → menu API → menu UI | Browsable menu with cart, end to end |
| C — Identity | 6 | Supabase Auth both sides | Logged-in customer, protected routes |
| D — Money Path | 7–10 | Order create → checkout → webhook → queue | Paid order reaches `placed`, side effects queued |
| E — Fulfilment (mocked) | 11–13 | Tracking, KOT job, delivery job + webhook | Full lifecycle to `delivered` on mocks |
| F — Hardening + Deploy | 14–15 | Lifecycle crons, reconcile, Railway/Vercel, Sentry | Public demo; real Razorpay test webhooks |
| G — Dine-In | 16 | QR vertical slice | Table order to `served` |
| H — Loyalty | 17 | Award + redeem + profile | Points lifecycle correct under failure |
| I — Admin & Security | 18–20 | Admin auth, rate limits, ops API, dashboard | Owner-operable system |
| J — Real Integrations | 21–22 | PetPooja live, Shadowfax live (externally blocked) | Real KOT prints; real rider |
| K — WhatsApp + Go-Live | 23–25 | Meta plumbing, bot brain, launch | Production launch |

---

## 2. Session Dependency Graph

```
S1 ──► S2 ──► S3 ──► S4 ──► S5
               │      │
               │      └────────────┐
               └──► S6 ────────────┤
                                   ▼
                            S7 ──► S8
                            │
                            ▼
                            S9 ──► S10 ──► S11
                                    │
                                    ▼
                                   S12 ──► S13 ──► S14 ──► S15
                                                            │
              ┌─────────────┬──────────────┬────────────────┤
              ▼             ▼              ▼                ▼
             S16 ──► S17   S21*           S22*             S23 ──► S24
                      │   (needs S12)    (needs S13)               │
                      ▼                                            │
                     S18 ──► S19 ──► S20 ──────────────────────────┤
                                                                   ▼
                                                                  S25
* = blocked on external party (credentials/onboarding); slot in whenever unblocked, after S15.
```

---

## 3. Total Session List

| # | Session | Layer | Effort | Depends on | External blocker |
|---|---|---|---|---|---|
| 1 | Database schema completion + RPCs | DB | M | — | No |
| 2 | Backend platform hardening + test harness | Backend | M | 1 | No |
| 3 | Domain core: state machine, Zod, pricing | Backend | M | 2 | No |
| 4 | Menu backend slice (mock PetPooja + sync + API) | Backend | M | 3 | No |
| 5 | Menu frontend (layout, menu page, cart store) | Frontend | M | 4 | No |
| 6 | Auth end-to-end (Supabase) | Full | M | 3,5 | Google OAuth config |
| 7 | Order creation API (idempotent + Razorpay order) | Backend | L | 4,6 | Razorpay test account |
| 8 | Checkout frontend (Razorpay Checkout) | Frontend | M | 7 | No |
| 9 | Payment webhook (signature, idempotency, confirm) | Backend | L | 7 | No |
| 10 | pg-boss queue + outbox drain + stub workers | Backend/Jobs | M | 9 | No |
| 11 | Order tracking (API + Realtime UI) | Full | M | 10 | No |
| 12 | KOT push job vs mock PetPooja | Jobs | M | 10 | No |
| 13 | Shadowfax mock dispatch + delivery webhook | Jobs/Backend | M | 12 | No |
| 14 | Lifecycle hardening (expire, cancel, reconcile-flag) | Backend/Jobs | M | 13 | No |
| 15 | Deploy (Railway+Vercel) + Sentry + real test E2E | Ops | L | 14 | Accounts |
| 16 | QR dine-in vertical slice | Full | M | 15 | No |
| 17 | Loyalty award + redeem + profile | Full | L | 16 | No |
| 18 | Security: admin auth + TOTP + rate limiting + audit | Backend | M | 15 | No |
| 19 | Admin operations API | Backend | L | 18 | No |
| 20 | Admin dashboard frontend | Frontend | L | 19 | No |
| 21 | Real PetPooja integration | Integration | M | 12,15 | **PetPooja keys** |
| 22 | Real Shadowfax integration | Integration | M | 13,15 | **Shadowfax onboarding** |
| 23 | WhatsApp plumbing (verify/receive/send) | Backend | M | 15 | **Meta approval** |
| 24 | Bot state machine + Claude NLU + payment links | Backend | L | 23 | Claude API key |
| 25 | Go-live: checklist execution + UAT + runbook | Ops | M | 17,20,21,22 | Owner availability |

---

# PHASE A — FOUNDATION

---

## Session 1 — Database Schema Completion + RPCs

**Objective**
Bring Supabase to the full architecture schema: all remaining tables, all indexes/constraints, and the two core PostgreSQL functions (`confirm_order`, `transition_order`). Migrations live in the repo as numbered SQL files.

**Why This Session Exists**
Every later session writes to these tables. Idempotency, the state machine, and the outbox are *database-enforced* in this architecture — if they're bolted on later, early code paths will bypass them. The DB must be finished before any business logic exists.

**Pre-Session Prerequisites (manual, by you)**
- Supabase project reachable; you can open the SQL Editor.
- Confirm which tables already exist (`customers`, `menu_categories`, `menu_items`).

**Scope**
- SQL migration files only (Claude Code writes files; *you* execute them in the Supabase SQL Editor).
- Tables to add: `menu_addons`, `tables`, `orders`, `order_items`, `order_events`, `processed_webhooks`, `outbox`, `loyalty_transactions`, `menu_sync_log`, `whatsapp_sessions` — column-for-column per architecture §6.
- All indexes from §6, including partial unique index on `orders.razorpay_payment_id` and the active-orders partial index.
- Functions per §26: `confirm_order`, `transition_order` (state whitelist enforced in SQL, `FOR UPDATE` lock).
- A `db/README.md` documenting run order and the two manual dashboard steps (enable Realtime on `orders` and `menu_items`).
- Migrations must be idempotent (`CREATE TABLE IF NOT EXISTS`, `CREATE OR REPLACE FUNCTION`, guarded index creation).

**Out of Scope**
- No `create_order_with_items` RPC yet (Session 7). No loyalty RPCs (Session 17). No admin tables (Session 18).
- No seed data except: nothing. (Tables seeding for dine-in happens in Session 16.)
- No application code changes.

**Files Expected**
```
apps/api/db/
  migrations/
    001_core_tables.sql          (menu_addons, tables, orders, order_items)
    002_reliability_tables.sql   (order_events, processed_webhooks, outbox,
                                  loyalty_transactions, menu_sync_log, whatsapp_sessions)
    003_indexes.sql
    004_functions.sql            (confirm_order, transition_order)
  README.md
```

**Deliverables**
- Four migration files matching architecture §6 and §26 exactly.
- README with execution order + Realtime enablement steps.
- All migrations executed by you in Supabase; schema visible in Table Editor.

**Manual Testing Checklist**
1. Run 001→004 in SQL Editor; re-run all four again — second run must succeed with no errors (idempotency).
2. Insert a dummy order (`status='pending_payment'`, any `idempotency_key`).
3. Call `transition_order(<id>,'placed','status_changed','test','{}')` → succeeds; `order_events` has a row with `from/to` in payload.
4. Call `transition_order(<id>,'delivered',...)` directly from `placed` → must `RAISE EXCEPTION 'Invalid transition...'`.
5. Call `confirm_order(<id>,'pay_test_1','razorpay','payment.captured','{}'::jsonb)` twice → exactly one `processed_webhooks` row, one `payment_confirmed` event, one `outbox` row.
6. Insert two orders with the same `idempotency_key` → second insert fails on unique constraint.
7. Enable Realtime on `orders` and `menu_items` in dashboard; screenshot for your notes.

**Failure Conditions**
- Any migration errors on second run.
- `transition_order` allows any transition not in the §7 whitelist.
- `confirm_order` double-processes a duplicate webhook.
- Column names/types deviate from architecture §6.

**Acceptance Criteria**
- [ ] All 10 new tables exist with exact columns/constraints.
- [ ] Both functions exist and pass checklist steps 3–5.
- [ ] Duplicate `idempotency_key` and duplicate `razorpay_payment_id` are impossible at DB level.
- [ ] Realtime enabled on `orders` and `menu_items`.

**Git Commit Message**
```
feat(db): complete schema with reliability tables, indexes, and confirm/transition RPCs
```

**Claude Context Update**
```markdown
### Session 1 complete — Database schema + RPCs
- Full schema deployed: orders, order_items, order_events, processed_webhooks, outbox,
  menu_addons, tables, loyalty_transactions, menu_sync_log, whatsapp_sessions.
- Idempotency is DB-enforced: UNIQUE(idempotency_key), UNIQUE(razorpay_payment_id),
  UNIQUE(source,event_id,event_type) on processed_webhooks.
- State machine enforced inside transition_order() — invalid transitions RAISE EXCEPTION.
- confirm_order() is the only legal path for payment confirmation (webhook dedup + status +
  event + outbox in one transaction).
- Realtime enabled on: orders, menu_items.
- Migrations in apps/api/db/migrations/ (001–004), idempotent, run manually in Supabase.
```

**Claude Code Prompt**
```
You are working in the YumYumTree monorepo. Read claude.md and YumYumTree_Full_Context.md
first; architecture sections 6, 7, 8, 26 are authoritative for this task.

TASK: Write SQL migration files only. Do not modify any application code.

Create apps/api/db/migrations/ with four files:
1. 001_core_tables.sql — menu_addons, tables, orders, order_items exactly as architecture §6
   (orders includes idempotency_key, channel, the full 12-state status CHECK, razorpay/
   shadowfax/petpooja reference columns, delivery_address jsonb, scheduled_at, placed_at).
2. 002_reliability_tables.sql — order_events, processed_webhooks (UNIQUE(source,event_id,
   event_type)), outbox, loyalty_transactions (order_id UNIQUE), menu_sync_log,
   whatsapp_sessions.
3. 003_indexes.sql — every index from §6 including the partial unique index on
   razorpay_payment_id and the partial active-orders index.
4. 004_functions.sql — confirm_order and transition_order copied semantically from §26:
   transition_order must SELECT ... FOR UPDATE, enforce the exact whitelist from §7 in SQL,
   and RAISE EXCEPTION 'Invalid transition: % → %' otherwise; confirm_order must be a no-op
   on duplicate (source,event_id,event_type).

Constraints:
- Every statement idempotent: IF NOT EXISTS / CREATE OR REPLACE / DO $$ guards for indexes.
- Note that customers, menu_categories, menu_items already exist — do not recreate them
  destructively; include them only as IF NOT EXISTS for completeness.
- No seed data. No extra tables. No triggers. No RLS policies in this session.

Also create apps/api/db/README.md documenting: execution order, that migrations are run
manually in the Supabase SQL Editor, and the manual step to enable Realtime on orders and
menu_items.

Definition of done: files exist, SQL is valid PostgreSQL 15, re-runnable without error.
```

---

## Session 2 — Backend Platform Hardening + Test Harness

**Objective**
Turn the bare Express skeleton into a production-shaped service: validated config, structured logging, central error handling, a server-side Supabase client, `/health` + `/readyz`, and a Vitest+Supertest harness with a first passing test.

**Why This Session Exists**
Every subsequent backend session assumes these primitives exist. Tests must be installable *before* business logic (requirement: testing before new dependencies). The webhook raw-body mounting order — the #1 webhook bug (§25.1) — is established as a documented pattern now so Session 9 cannot get it wrong.

**Pre-Session Prerequisites (manual, by you)**
- `apps/api/.env` contains `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `PORT`, `FRONTEND_URL`.

**Scope**
- `src/config.js`: loads dotenv, validates required env vars at boot, exits with a clear message if missing. Required now: PORT, FRONTEND_URL, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY. Optional-now (warn only): everything else from §11.
- `src/lib/logger.js`: pino, pretty in dev, JSON in production. No console.log anywhere.
- `src/lib/supabase.js`: single service-role client export.
- `src/middleware/errorHandler.js`: central error handler returning `{ error, code }` with proper status; logs stack via pino.
- `src/middleware/asyncHandler.js`: wrapper so route handlers can throw.
- Restructure `app.js`: CORS from config, **a clearly commented mounting plan**: `// WEBHOOK ROUTES (express.raw) MUST MOUNT BEFORE express.json() — see architecture §8` with placeholder comments for /payments/webhook and /delivery/webhook; then `express.json()`; then API routes; errorHandler last.
- `GET /health` (static ok) and `GET /readyz` (Supabase ping: select 1 from customers limit 1; returns 503 on failure).
- Vitest + Supertest dev deps; `vitest.config.js`; one integration test hitting /health and /readyz; npm scripts `test`, `test:watch`, `dev`, `start`.

**Out of Scope**
- No business routes, no auth middleware, no rate limiting (S18), no Sentry (S15), no pg-boss (S10), no Zod (S3).

**Files Expected**
```
apps/api/
  src/config.js
  src/lib/logger.js
  src/lib/supabase.js
  src/middleware/errorHandler.js
  src/middleware/asyncHandler.js
  src/app.js            (restructured)
  src/server.js         (uses config + logger)
  src/__tests__/integration/health.test.js
  vitest.config.js
  package.json          (scripts updated)
```

**Deliverables**
- Server boots with validated config; crashes loudly on missing required env.
- `npm test` green.

**Manual Testing Checklist**
1. Remove SUPABASE_URL from .env → `npm run dev` exits immediately with a clear error naming the variable.
2. Restore env → boots; logs are structured (pino), no console.log output.
3. `curl localhost:4000/health` → 200 `{status:"ok"}`.
4. `curl localhost:4000/readyz` → 200; temporarily set a wrong SUPABASE_URL → /readyz returns 503.
5. `npm test` → all pass.
6. Throw inside a temporary test route → response is `{error, code}` JSON with 500, stack appears in logs only.

**Failure Conditions**
- Any console.log remains. Config does not fail fast. /readyz returns 200 when DB unreachable. Tests flaky.

**Acceptance Criteria**
- [ ] Boot fails fast on missing required env with actionable message.
- [ ] /health and /readyz behave per checklist.
- [ ] Central error handler shapes all thrown errors.
- [ ] `npm test` passes; harness ready for future sessions.
- [ ] app.js contains the documented webhook-before-json mounting plan.

**Git Commit Message**
```
feat(api): config validation, pino logging, error handling, health/readyz, vitest harness
```

**Claude Context Update**
```markdown
### Session 2 complete — Backend platform
- Config validated at boot (src/config.js); server exits on missing required env.
- Logging: pino only (src/lib/logger.js). console.log is banned.
- Central error contract: { error, code } via middleware/errorHandler.js; routes use asyncHandler.
- Supabase service client: src/lib/supabase.js (service role, backend only).
- /health (liveness) and /readyz (DB ping) live.
- Test harness: Vitest + Supertest; run with npm test.
- app.js documents mandatory mounting order: webhook raw-body routes BEFORE express.json().
```

**Claude Code Prompt**
```
You are working in apps/api of the YumYumTree monorepo. Read claude.md and architecture
sections 5, 8 (raw-body rule), 11, 15, 25 first.

TASK: Platform hardening only — no business features.

Build:
1. src/config.js — dotenv load; REQUIRED vars [PORT, FRONTEND_URL, SUPABASE_URL,
   SUPABASE_SERVICE_ROLE_KEY] validated at import time; process.exit(1) with a message
   listing every missing var. Export a frozen config object. All other §11 vars read as
   optional with a single warn log listing absentees.
2. src/lib/logger.js — pino; pino-pretty transport only when NODE_ENV!=='production'.
3. src/lib/supabase.js — createClient(config.SUPABASE_URL, config.SUPABASE_SERVICE_ROLE_KEY)
   single export.
4. src/middleware/asyncHandler.js and src/middleware/errorHandler.js — handler returns
   res.status(err.status||500).json({ error: err.message, code: err.code||'INTERNAL' });
   logs err with stack via logger.
5. Restructure src/app.js: cors({origin: config.FRONTEND_URL}); then a comment block:
   "WEBHOOK ROUTES MOUNT HERE WITH express.raw BEFORE express.json — architecture §8" with
   commented-out placeholder lines for /payments/webhook and /delivery/webhook; then
   express.json(); GET /health; GET /readyz (supabase.from('customers').select('id').limit(1),
   503 on error); errorHandler last.
6. src/server.js — uses config.PORT and logger.
7. Vitest + Supertest: vitest.config.js (node environment); src/__tests__/integration/
   health.test.js asserting /health 200 and /readyz 200. package.json scripts: dev (nodemon),
   start, test ("vitest run"), test:watch.

Constraints: CommonJS throughout apps/api. No new routes beyond health/readyz. No console.log.
Do not install zod, pg-boss, sentry, or rate limiters.

Definition of done: npm run dev boots clean; npm test green; killing SUPABASE_URL makes boot
fail fast and /readyz (when booted with bad URL) return 503.
```

---

## Session 3 — Domain Core: State Machine, Zod Schemas, Pricing (+ Unit Tests)

**Objective**
Implement the pure domain logic with full unit tests: the order state machine (app-side mirror of the SQL whitelist), shared Zod schemas in `packages/types`, the `validate()` middleware, and a server-side pricing service that recomputes totals from DB prices.

**Why This Session Exists**
Sessions 7–9 (the money path) consume all three. Pure logic with tests first means the riskiest code (payments) is assembled from already-verified parts. This also sets up npm workspaces so frontend and backend share one schema source.

**Pre-Session Prerequisites (manual, by you)**
- None.

**Scope**
- Root `package.json` gains `"workspaces": ["apps/*", "packages/*"]` (private: true).
- `packages/types`: package named `@yumyumtree/types`, exporting Zod schemas from architecture §27 verbatim in intent: `OrderItemSchema`, `CreateOrderSchema` (Hyderabad lat/lng bounds, 6-digit pincode, same-day `scheduled_at` refine, delivery⇄address / dine_in⇄table cross-refine, `loyalty_points_to_redeem` default 0), `RedeemLoyaltySchema`, `AdminTransitionSchema`. Plain JS + zod (CJS-compatible exports).
- `apps/api/src/services/orderStateMachine.js`: `VALID_TRANSITIONS` exactly §7; `assertTransition(from,to)`; `transition(supabase, orderId, to, actor, payload)` calling the `transition_order` RPC (per §7 code).
- `apps/api/src/middleware/validate.js` per §27.
- `apps/api/src/services/pricing.js`: `computeTotals({ items, supabase })` → fetches `menu_items` (must be `is_available`) and `menu_addons` by ids, computes subtotal from **DB prices only**, returns `{ subtotal, lineItems }` where lineItems carry name/price snapshots for `order_items`. Throws typed errors: `ITEM_NOT_FOUND`, `ITEM_UNAVAILABLE`, `ADDON_MISMATCH` (addon not belonging to its item).
- Unit tests: every transition pair (valid + invalid + all terminals), schema accept/reject matrix (≥10 cases incl. past schedule, bad pincode, missing address, missing table, >50 qty), pricing with a mocked supabase returning fixtures (correct math, unavailable item rejection, addon-item mismatch rejection).

**Out of Scope**
- No routes. No order creation. No loyalty math beyond accepting the field. No DB calls in unit tests (mock the client).

**Files Expected**
```
package.json                          (workspaces)
packages/types/package.json
packages/types/src/index.js           (schemas export)
apps/api/src/services/orderStateMachine.js
apps/api/src/services/pricing.js
apps/api/src/middleware/validate.js
apps/api/src/__tests__/unit/orderStateMachine.test.js
apps/api/src/__tests__/unit/validation.test.js
apps/api/src/__tests__/unit/pricing.test.js
```

**Deliverables**
- `npm install` from root links the workspace; `require('@yumyumtree/types')` works in apps/api.
- All unit tests green.

**Manual Testing Checklist**
1. From repo root: `npm install` → workspace symlink created.
2. `cd apps/api && npm test` → state machine, validation, pricing suites all green.
3. Node REPL: `require('@yumyumtree/types').CreateOrderSchema.safeParse({})` → success:false with readable issues.
4. Spot-check one valid payload parses and coerces defaults (`addons: []`, `loyalty_points_to_redeem: 0`).

**Failure Conditions**
- Any transition outside §7 whitelist passes. Any pricing path that uses a client-supplied price. Workspace import fails in apps/api.

**Acceptance Criteria**
- [ ] 100% of §7 transition matrix covered by tests.
- [ ] CreateOrderSchema enforces every §27 rule listed in Scope.
- [ ] computeTotals provably ignores client prices (test feeds wrong client prices, asserts DB price wins).
- [ ] All tests green; no network/DB in unit tests.

**Git Commit Message**
```
feat(domain): order state machine, shared zod schemas, server-side pricing with unit tests
```

**Claude Context Update**
```markdown
### Session 3 complete — Domain core
- npm workspaces active; shared schemas live in @yumyumtree/types (packages/types).
- Zod CreateOrderSchema enforces: idempotency_key uuid, 1–50 items, qty 1–50, Hyderabad
  lat/lng box, 6-digit pincode, same-day scheduled_at, delivery↔address & dine_in↔table.
- orderStateMachine.js mirrors SQL whitelist; transition() always goes through the
  transition_order RPC — never raw UPDATE on orders.status.
- pricing.computeTotals() recomputes from DB; client prices are never trusted. Typed errors:
  ITEM_NOT_FOUND, ITEM_UNAVAILABLE, ADDON_MISMATCH.
- validate(schema) middleware replaces req.body with parsed data; 422 on failure.
```

**Claude Code Prompt**
```
You are working in the YumYumTree monorepo. Read claude.md; architecture §7 and §27 are
authoritative. This session is pure domain logic + unit tests. No routes, no live DB calls.

Build:
1. Root package.json: add "private": true and "workspaces": ["apps/*","packages/*"].
2. packages/types — name "@yumyumtree/types", main src/index.js, dependency zod. Export
   OrderItemSchema, CreateOrderSchema, RedeemLoyaltySchema, AdminTransitionSchema exactly
   per architecture §27 (CommonJS-consumable).
3. apps/api/src/services/orderStateMachine.js — VALID_TRANSITIONS per §7;
   assertTransition(from,to) throwing Error('Invalid transition: <from> → <to>');
   async transition(supabase, orderId, to, actor='system', payload={}) that reads current
   status, assertTransition, then supabase.rpc('transition_order', {...}) per §7.
4. apps/api/src/middleware/validate.js per §27 (422 with field/message list; req.body
   replaced by result.data).
5. apps/api/src/services/pricing.js — computeTotals({ items, supabase }): batch-fetch
   menu_items by id (select id,name,price,is_available) and menu_addons by id; throw typed
   errors {code:'ITEM_NOT_FOUND'|'ITEM_UNAVAILABLE'|'ADDON_MISMATCH', status:422}; subtotal
   = Σ(db item price × qty) + Σ(db addon price × qty of parent item); return { subtotal,
   lineItems:[{item_id,name,price,quantity,addons:[{addon_id,name,price}]}] } using ONLY DB
   values for name/price snapshots.
6. Unit tests (Vitest) in apps/api/src/__tests__/unit/: full transition matrix incl. all six
   terminal states; ≥10 schema cases; pricing tests with a hand-rolled mock supabase object
   (no jest-style network), including a case where client sends wrong prices and assertions
   prove DB prices are used.

Constraints: add only zod as a new runtime dependency. Do not touch app.js routes. Keep
everything CommonJS in apps/api.

Definition of done: npm install at root links workspace; npm test in apps/api fully green.
```

---

# PHASE B — MENU SLICE

---

## Session 4 — Menu Backend Slice (Mock PetPooja → Sync → API)

**Objective**
A working menu pipeline on mocks: a PetPooja client with `PETPOOJA_MODE=mock`, realistic mandi fixtures shaped like real PetPooja responses, a sync service upserting into Supabase, a 15-minute cron (plus sync-on-boot), `GET /api/menu`, and `GET /api/restaurant/status`.

**Why This Session Exists**
The menu is the simplest vertical slice (§21 build order #1) and unblocks all frontend work. Mock-first satisfies the "mock before real integration" rule; Session 21 only swaps the client.

**Pre-Session Prerequisites (manual, by you)**
- Get the real menu from the owner if available (even a photo). If not, fixtures use a realistic mandi menu.

**Scope**
- `src/services/petpooja.js`: exports `getCategories()`, `getItems()`, `getRestaurantStatus()`; reads `PETPOOJA_MODE` (only `mock` implemented — `live` throws `NOT_IMPLEMENTED`). Mock reads from `src/mocks/petpooja/` JSON fixtures whose shape mirrors PetPooja (string ids in `petpooja_id` style fields, categories with rank, items with price/category ref/veg flag/instock flag).
- Fixtures: ~6 categories (Soups, Starters, Mandi, Biryani, Breads, Beverages/Desserts), 40–60 items total, realistic Hyderabad mandi names/prices.
- `src/services/menuSync.js`: `syncMenu()` — fetch via petpooja service, upsert `menu_categories` then `menu_items` on `petpooja_id` conflict, mark items missing from feed `is_available=false` (never delete), write `menu_sync_log` (items_updated/status/error).
- `src/cron/menuSync.js`: node-cron `*/15 * * * *` + invoke once on boot; wire in server.js.
- `GET /api/menu` (route + thin handler): reads from **Supabase**, returns `{ categories:[{id,name,sort_order,items:[...]}] }` only active categories / available flag included on items; `Cache-Control: public, max-age=60`.
- `GET /api/restaurant/status`: from petpooja service mock → `{ is_open, opens_at, closes_at }`.

**Out of Scope**
- No live PetPooja HTTP calls. No add-ons sync (manual table per §17). No admin force-sync. No order endpoints.

**Files Expected**
```
apps/api/src/mocks/petpooja/categories.json
apps/api/src/mocks/petpooja/items.json
apps/api/src/mocks/petpooja/status.json
apps/api/src/services/petpooja.js
apps/api/src/services/menuSync.js
apps/api/src/cron/menuSync.js
apps/api/src/routes/menu.js
apps/api/src/routes/restaurant.js
apps/api/src/app.js               (mount routes)
apps/api/src/server.js            (start cron)
apps/api/src/__tests__/integration/menu.test.js
```

**Deliverables**
- Booting the server populates Supabase from fixtures and logs a `menu_sync_log` row.
- `GET /api/menu` serves the synced menu from DB.

**Manual Testing Checklist**
1. `npm run dev` → boot log shows "menu sync complete: N items".
2. Supabase Table Editor: categories + items rows exist with petpooja_id filled.
3. `curl localhost:4000/api/menu` → grouped JSON; spot-check 3 prices vs fixtures.
4. Edit one fixture price → restart → DB + endpoint reflect new price (upsert works).
5. Remove one item from fixtures → restart → that row flips `is_available=false` (not deleted).
6. `curl /api/restaurant/status` → matches status.json.
7. `npm test` green (menu integration test included).

**Failure Conditions**
- /api/menu reads fixtures directly instead of DB. Sync deletes rows. Duplicate rows on repeated sync.

**Acceptance Criteria**
- [ ] Sync is idempotent across restarts (row counts stable).
- [ ] Missing-from-feed items become unavailable, never deleted.
- [ ] Endpoint serves from Supabase with documented shape + cache header.
- [ ] menu_sync_log written on success and on simulated failure (rename fixture → boot logs failure row, server still boots).

**Git Commit Message**
```
feat(menu): mock petpooja client, idempotent menu sync + cron, GET /api/menu and /api/restaurant/status
```

**Claude Context Update**
```markdown
### Session 4 complete — Menu backend (mock)
- petpooja.js behind PETPOOJA_MODE=mock; live mode intentionally throws NOT_IMPLEMENTED.
- Fixtures in src/mocks/petpooja/ mirror real response shape; treat as the contract for S21.
- menuSync upserts on petpooja_id; absent items → is_available=false (soft removal policy).
- Cron: every 15 min + on boot. Failures recorded in menu_sync_log; boot never crashes on
  sync failure.
- GET /api/menu serves FROM DB (never from fixtures), Cache-Control max-age=60.
```

**Claude Code Prompt**
```
You are in apps/api of YumYumTree. Read claude.md; architecture §17 (PetPooja), §6 (menu
tables), §21 (#1) are authoritative. PETPOOJA IS MOCKED — no HTTP to petpooja domains.

Build:
1. src/mocks/petpooja/{categories.json,items.json,status.json} — realistic Hyderabad mandi
   menu: ~6 categories, 40–60 items, integer rupee prices, veg/non-veg flags, every record
   carrying a string petpooja-style id; items reference category ids; instock flag present.
2. src/services/petpooja.js — getCategories/getItems/getRestaurantStatus switching on
   process env PETPOOJA_MODE ('mock' reads fixtures; anything else throws
   {code:'NOT_IMPLEMENTED'}). Pure data-returning functions, no Express here.
3. src/services/menuSync.js — syncMenu(): upsert categories (onConflict petpooja_id), then
   items (onConflict petpooja_id) mapping fixture fields → schema columns; set
   is_available=false for DB items whose petpooja_id is absent from the feed; insert a
   menu_sync_log row {items_updated,status:'success'|'failed',error}. Never delete rows.
   Wrap in try/catch: failures log + write failed row, never throw to caller on boot path.
4. src/cron/menuSync.js — node-cron '*/15 * * * *' calling syncMenu; export start();
   server.js calls start() and one immediate syncMenu() after listen.
5. src/routes/menu.js — GET / using asyncHandler: query active categories with their items
   ordered by sort_order; respond { categories:[{id,name,sort_order,items:[{id,name,
   description,price,is_veg,is_available,image_url}]}] }; set Cache-Control public,max-age=60.
6. src/routes/restaurant.js — GET /status proxying petpooja.getRestaurantStatus().
7. Mount in app.js under /api/menu and /api/restaurant (after express.json, before errorHandler).
8. Integration test: boots app with mocked supabase OR (preferred) hits real dev Supabase if
   env present — keep test resilient: assert 200 + shape only.

Constraints: node-cron is the only new dependency. No admin endpoints. No add-on syncing.

Definition of done: fresh boot syncs fixtures into Supabase exactly once-idempotently;
curl /api/menu returns grouped menu; npm test green.
```

---

## Session 5 — Menu Frontend (Layout, Menu Page, Cart Store)

**Objective**
Customer-facing menu: app shell (header with cart badge + open/closed banner), menu page with category navigation and item cards, and a persisted Zustand cart with a slide-in cart drawer. Data from `NEXT_PUBLIC_BACKEND_URL`.

**Why This Session Exists**
First visible product. Locks the API contract from the consumer side and creates the cart state that checkout (S8) builds on.

**Pre-Session Prerequisites (manual, by you)**
- `apps/web/.env.local` has `NEXT_PUBLIC_BACKEND_URL=http://localhost:4000`.

**Scope**
- `src/lib/api.ts`: tiny fetch wrapper using the env var (no hardcoded URLs anywhere).
- `src/stores/cartStore.ts`: per architecture §19 / Anudeep doc — items, order_type ('delivery' default), table_id, scheduled_at, delivery_address, loyalty_points_to_redeem; actions add/remove/updateQuantity/clear/getTotal/getItemCount; `persist` to localStorage with a `version` and migrate-on-mismatch (clear).
- Header: brand, open/closed pill (from /api/restaurant/status), cart icon with live count → opens drawer.
- Menu page `/`: fetch /api/menu (server component fetch with revalidate 60 or client SWR-style — pick server fetch + client interactivity islands), category tab strip (scroll or anchor), item cards (name, desc, price ₹, veg dot, qty stepper Add/−/+), unavailable items visibly disabled.
- CartDrawer: line items with qty edit, subtotal, "Checkout" button → routes to `/cart` (page exists as a stub this session: shows items + "checkout coming next").
- Mobile-first: verified at 375px; Tailwind theme tokens primary `#E8613C`, dark `#0F1923`.

**Out of Scope**
- No auth, no payment, no address forms, no loyalty UI, no dine-in mode.

**Files Expected**
```
apps/web/src/lib/api.ts
apps/web/src/stores/cartStore.ts
apps/web/src/components/Header.tsx
apps/web/src/components/CategoryTabs.tsx
apps/web/src/components/ItemCard.tsx
apps/web/src/components/CartDrawer.tsx
apps/web/src/app/layout.tsx        (header + Toaster)
apps/web/src/app/page.tsx          (menu)
apps/web/src/app/cart/page.tsx     (stub)
apps/web/tailwind config touch     (theme colors)
```

**Deliverables**
- Browsable menu against the live local API; cart survives refresh.

**Manual Testing Checklist**
1. Both servers up → `/` renders all fixture categories/items.
2. Add 3 items, vary quantities → badge count and drawer subtotal correct (hand-check math).
3. Refresh → cart intact (localStorage persist).
4. Stop API → page shows a graceful error state, not a crash.
5. 375px viewport: no horizontal scroll; tap targets usable.
6. Unavailable item: Add disabled + label.
7. `npm run build` in apps/web passes with zero TS errors.

**Failure Conditions**
- Any hardcoded backend URL. Cart math drifts from later server math (prices must come from API payload only). Build fails.

**Acceptance Criteria**
- [ ] Menu renders from API; status banner reflects /api/restaurant/status.
- [ ] Cart persisted, versioned, accurate counts/subtotal.
- [ ] Mobile 375px clean; production build green.

**Git Commit Message**
```
feat(web): menu page with category nav, persisted zustand cart, cart drawer, app shell
```

**Claude Context Update**
```markdown
### Session 5 complete — Menu frontend
- App shell: Header (cart badge, open/closed pill), react-hot-toast mounted in layout.
- Cart: zustand persisted store v1 at src/stores/cartStore.ts — single source of cart truth;
  prices stored from API payload, never typed in UI.
- All API calls go through src/lib/api.ts using NEXT_PUBLIC_BACKEND_URL.
- /cart exists as stub; checkout lands in Session 8.
```

**Claude Code Prompt**
```
You are in apps/web (Next.js 14 App Router, TS, Tailwind) of YumYumTree. Read claude.md and
architecture §19. Backend contract: GET /api/menu → {categories:[{id,name,sort_order,
items:[{id,name,description,price,is_veg,is_available,image_url}]}]}; GET
/api/restaurant/status → {is_open,opens_at,closes_at}.

Build the menu slice ONLY:
1. src/lib/api.ts — fetch wrapper reading process.env.NEXT_PUBLIC_BACKEND_URL; throws typed
   error on !ok; no hardcoded URLs anywhere in the app.
2. src/stores/cartStore.ts — zustand + persist middleware (name 'yyt-cart', version 1, on
   version mismatch reset): state {items:[{item_id,name,price,quantity,addons:[]}],
   order_type:'delivery', table_id:null, scheduled_at:null, delivery_address:null,
   loyalty_points_to_redeem:0}; actions addItem,removeItem,updateQuantity,clearCart,
   getTotal,getItemCount.
3. Components: Header (brand 'YumYumTree', status pill fetched client-side, cart button with
   count opening CartDrawer), CategoryTabs (horizontal scroll, anchors to sections),
   ItemCard (veg/non-veg dot, price with ₹, qty stepper; disabled state when
   !is_available), CartDrawer (right slide-over: line items with qty edit, subtotal,
   Checkout → router.push('/cart')).
4. app/page.tsx — server component fetching /api/menu with { next:{ revalidate:60 } },
   rendering sections per category; graceful error state if fetch fails.
5. app/cart/page.tsx — stub listing cart items + note 'Checkout arrives in a later session'.
6. Tailwind theme: primary #E8613C, dark #0F1923. Mobile-first; verify nothing overflows at
   375px.

Constraints: no auth, no payment libs, no address inputs, no extra deps beyond what's
installed (zustand, react-hot-toast, lucide-react). TypeScript strict; npm run build must pass.
```

---

# PHASE C — IDENTITY

---

## Session 6 — Auth End-to-End (Supabase)

**Objective**
Customers can sign in (Google OAuth verified path; phone-OTP UI present behind provider config), sessions persist ~60 days, the backend verifies Supabase JWTs, and a `customers` row is upserted on first authenticated call. Protected-route plumbing exists on both sides.

**Why This Session Exists**
Order creation (S7) requires an authenticated customer identity. Doing auth now keeps the money path session focused purely on money.

**Pre-Session Prerequisites (manual, by you)**
- Supabase Dashboard → Auth → Providers: enable Google (create OAuth client in Google Cloud Console; set redirect). Note: **phone OTP requires a paid SMS provider** (Twilio etc.) — do NOT configure now; UI ships disabled-with-tooltip until provider exists.
- Add `http://localhost:3000` to Supabase Auth redirect allowlist.

**Scope**
- Web: `src/lib/supabase/client.ts` (+ server helpers via @supabase/ssr), `/login` page: "Continue with Google" (working) + phone OTP form rendered but disabled with explanatory note (env flag `NEXT_PUBLIC_PHONE_OTP_ENABLED`); auth callback route; Header shows avatar/initial + sign-out when logged in; `ProtectedRoute` wrapper (client) redirecting to `/login?next=...`; wrap `/cart`.
- API: `src/middleware/auth.js` — extracts Bearer token, `supabase.auth.getUser(token)` via service client; attaches `req.user {id, phone, email}`; 401 contract `{error,code:'UNAUTHORIZED'}`. `ensureCustomer` helper: upsert into `customers` on conflict (id) — using auth user id as customers.id (adjust: customers.id is uuid PK; use auth uid as the row id) with phone/email/name from token metadata. A temporary `GET /api/me` (auth) returning the customer row to prove the loop.
- Decision recorded: `customers.id === supabase auth uid`.

**Out of Scope**
- No admin auth (S18). No order routes. No rate limiting. No SMS provider setup.

**Files Expected**
```
apps/web/src/lib/supabase/client.ts
apps/web/src/lib/supabase/server.ts
apps/web/src/app/login/page.tsx
apps/web/src/app/auth/callback/route.ts
apps/web/src/components/ProtectedRoute.tsx
apps/web/src/components/Header.tsx        (auth state)
apps/api/src/middleware/auth.js
apps/api/src/services/customers.js        (ensureCustomer)
apps/api/src/routes/me.js                 (GET /api/me)
apps/api/src/__tests__/integration/auth.test.js  (401 without token)
```

**Deliverables**
- Google sign-in round-trip works locally; `/api/me` returns a customers row; `/cart` gated.

**Manual Testing Checklist**
1. `/login` → Continue with Google → land back signed in; header shows identity.
2. DevTools: grab access token; `curl -H "Authorization: Bearer <t>" localhost:4000/api/me` → 200 with customer row; Supabase shows the upserted `customers` record with id = auth uid.
3. Same curl without token → 401 `{code:'UNAUTHORIZED'}`.
4. Visit `/cart` logged out → redirected to /login and back after login (next param honored).
5. Sign out → header reverts; /api/me with old token after expiry behaves 401 (or note token TTL).
6. Phone OTP block visible, disabled, with provider note.

**Failure Conditions**
- Service role key referenced anywhere in apps/web. Auth middleware trusts unverified JWT decode. Customer row duplicated on repeat logins.

**Acceptance Criteria**
- [ ] Google login E2E locally; session survives refresh.
- [ ] Backend verifies tokens via Supabase (no naive jwt.decode).
- [ ] customers upsert idempotent; id strategy documented.
- [ ] /cart protected; 401 contract consistent.

**Git Commit Message**
```
feat(auth): supabase google sign-in, jwt-verified api middleware, customer upsert, protected routes
```

**Claude Context Update**
```markdown
### Session 6 complete — Auth
- Identity: Supabase Auth. customers.id == auth uid (decision locked).
- Web: /login (Google live; phone-OTP UI behind NEXT_PUBLIC_PHONE_OTP_ENABLED, provider not
  configured), @supabase/ssr helpers, ProtectedRoute wraps /cart.
- API: middleware/auth.js verifies via supabase.auth.getUser(token); req.user populated;
  ensureCustomer upserts on every first-auth touch; GET /api/me proves loop.
- 401 contract: {error,code:'UNAUTHORIZED'}.
- NOTE: phone OTP blocked on choosing/funding an SMS provider — revisit pre-launch.
```

**Claude Code Prompt**
```
You are in the YumYumTree monorepo (apps/web + apps/api). Read claude.md; architecture §19
(auth rows), §20 (60-day session), §25.5 (service key never in frontend).

Build auth end-to-end:
WEB (apps/web):
1. src/lib/supabase/client.ts + server.ts using @supabase/ssr with NEXT_PUBLIC_SUPABASE_URL
   and NEXT_PUBLIC_SUPABASE_ANON_KEY.
2. app/login/page.tsx — primary: signInWithOAuth({provider:'google',
   options:{redirectTo: origin + '/auth/callback?next=...'}}). Secondary: phone OTP UI
   (input + button) rendered DISABLED unless NEXT_PUBLIC_PHONE_OTP_ENABLED==='true', with a
   small note that SMS provider setup is pending.
3. app/auth/callback/route.ts — exchange code for session, redirect to next||'/'.
4. components/ProtectedRoute.tsx — client guard: while session loading show skeleton; if no
   session router.replace('/login?next='+path). Wrap /cart page content.
5. Header: show user initial + Sign out when session exists.
API (apps/api):
6. middleware/auth.js — read Bearer token; const {data,error}=await supabase.auth.getUser(
   token); on error/no user → 401 {error:'Unauthorized',code:'UNAUTHORIZED'}; else
   req.user={id:data.user.id,email,phone}.
7. services/customers.js — ensureCustomer(user): upsert customers {id:user.id, email, phone,
   name:user.user_metadata?.full_name||null} onConflict id. Call it inside auth middleware
   after verification (await, but tolerate failure with logged warn — do not 500 login).
8. routes/me.js — GET /api/me (auth) returning the customers row. Mount at /api/me.
9. Integration test: /api/me without token → 401.

Constraints: never import SUPABASE_SERVICE_ROLE_KEY in apps/web; no admin auth; no rate
limiting; no SMS provider code.

Definition of done: Google round-trip works locally; curl with a real token returns the
customer row; /cart redirects when logged out; web build + api tests green.
```

---

# PHASE D — MONEY PATH

---

## Session 7 — Order Creation API (Idempotent + Razorpay Test Order)

**Objective**
`POST /api/orders`: authenticated, Zod-validated, prices recomputed server-side, order + items written atomically via a new `create_order_with_items` RPC with idempotency-key safety, a Razorpay **test-mode** order created and linked, plus a basic `GET /api/orders/:id` (owner-only) so the frontend has something to land on after payment.

**Why This Session Exists**
This is the foundation of the money path (§21 build order #2). Everything money-related downstream (checkout, webhook, queue) assumes orders are created exactly once and priced only by the server.

**Pre-Session Prerequisites (manual, by you)**
- Create a Razorpay account → Test Mode → generate Key ID + Key Secret → put `RAZORPAY_KEY_ID` (also as `NEXT_PUBLIC_RAZORPAY_KEY_ID` in web) and `RAZORPAY_KEY_SECRET` in apps/api/.env.
- Run new migration 005 in Supabase when generated.

**Scope**
- Migration `005_create_order_rpc.sql`: `create_order_with_items(p_idempotency_key, p_customer_id, p_channel, p_order_type, p_table_id, p_delivery_address jsonb, p_scheduled_at, p_subtotal, p_discount, p_total, p_items jsonb)` → inserts `orders` (status `pending_payment`) + `order_items` from the jsonb array in one transaction; `ON CONFLICT (idempotency_key) DO NOTHING`; always `RETURNS` the order row (existing one on conflict, via select).
- `src/services/orders.js`: `createOrder({ user, payload })` — computeTotals (S3), **reject `loyalty_points_to_redeem > 0` with 422 `LOYALTY_NOT_AVAILABLE`** (arrives S17; future feature must not leak), optional 10km haversine check against `SHADOWFAX_PICKUP_LAT/LNG` when set (else single boot-time warn), call RPC, then Razorpay `orders.create({ amount: total*100, currency:'INR', receipt: order.id })`, persist `razorpay_order_id`; **idempotent retry rule**: if returned existing order already has `razorpay_order_id`, reuse it; if not (previous attempt died mid-way), create now and update.
- `routes/orders.js`: `POST /` (auth → validate(CreateOrderSchema) → service) responding `{ order_id, razorpay_order_id, amount, currency:'INR', key_id }`; `GET /:id` (auth, 404-as-403-safe: only return when `customer_id === req.user.id`, response includes status, totals, items, order_type, created_at).
- Tests: duplicate idempotency_key returns same order_id (integration with test Supabase or mocked rpc), wrong-owner GET → 404, loyalty>0 → 422, client-sent rogue price ignored (asserted via mocked pricing already; add route-level test).

**Out of Scope**
- No webhook handling (S9). No queue (S10). No loyalty math (S17). No dine-in UI (S16) — but `order_type='dine_in'` payloads are accepted if schema-valid (table verified to exist).

**Files Expected**
```
apps/api/db/migrations/005_create_order_rpc.sql
apps/api/src/services/orders.js
apps/api/src/services/geo.js                 (haversineKm)
apps/api/src/routes/orders.js
apps/api/src/app.js                          (mount /api/orders)
apps/api/src/__tests__/integration/orders.test.js
```

**Deliverables**
- A curl with a valid token + payload yields a real Razorpay test order id; rows in `orders` + `order_items` with snapshot names/prices.

**Manual Testing Checklist**
1. Run migration 005; call the RPC twice with same key in SQL editor → one order row.
2. curl POST /api/orders with token + 2-item payload → 201 with razorpay_order_id starting `order_`; verify in Razorpay test dashboard.
3. Re-send the exact same payload (same idempotency_key) → same order_id + same razorpay_order_id.
4. Tamper item price in payload → response amount still matches DB prices.
5. Payload with `loyalty_points_to_redeem: 5` → 422 LOYALTY_NOT_AVAILABLE.
6. GET /api/orders/:id with the owner token → 200; with another user's token → 404.
7. `npm test` green.

**Failure Conditions**
- Two orders from one idempotency_key. Total computed from client numbers. Razorpay secret logged anywhere. GET leaks others' orders.

**Acceptance Criteria**
- [ ] Exactly-once order creation under retries (proven by checklist 3).
- [ ] Server-side pricing authoritative end-to-end.
- [ ] Razorpay test order linked; amount in paise correct.
- [ ] Owner-only read enforced.

**Git Commit Message**
```
feat(orders): idempotent order creation via RPC with server pricing and razorpay test orders
```

**Claude Context Update**
```markdown
### Session 7 complete — Order creation
- POST /api/orders live: auth + CreateOrderSchema + computeTotals; totals ALWAYS server-side.
- create_order_with_items RPC (migration 005): atomic orders+order_items, ON CONFLICT
  idempotency_key returns existing — exactly-once under client retries.
- Razorpay test mode wired (orders.create, amount in paise, receipt=order.id). Retry rule:
  reuse existing razorpay_order_id; create-and-attach if a prior attempt died pre-Razorpay.
- GET /api/orders/:id (owner-only, 404 on foreign orders).
- Loyalty redemption intentionally 422 LOYALTY_NOT_AVAILABLE until Session 17.
- 10km radius: haversine vs SHADOWFAX_PICKUP_* when env present; warn-and-allow otherwise.
```

**Claude Code Prompt**
```
You are in the YumYumTree monorepo. Read claude.md; architecture §6 (orders), §8 (idempotency
layer 3), §12, §13 step 2, §27, §20 (10km server-side) are authoritative.

Build order creation:
1. apps/api/db/migrations/005_create_order_rpc.sql — create_order_with_items(...) exactly as
   scoped: single transaction inserting orders (status 'pending_payment', channel/order_type/
   table_id/delivery_address/scheduled_at/subtotal/discount/total/idempotency_key) and
   unnesting p_items jsonb into order_items (item_id,name,price,quantity,addons). ON CONFLICT
   (idempotency_key) DO NOTHING; function then SELECTs and RETURNS the row for that key
   regardless. Idempotent CREATE OR REPLACE.
2. apps/api/src/services/geo.js — haversineKm(lat1,lng1,lat2,lng2).
3. apps/api/src/services/orders.js — createOrder({user,payload}):
   a. if payload.loyalty_points_to_redeem>0 → throw {status:422,code:'LOYALTY_NOT_AVAILABLE'}.
   b. const {subtotal,lineItems}=await pricing.computeTotals(...); discount=0; total=subtotal.
   c. delivery: if config has SHADOWFAX_PICKUP_LAT/LNG → haversine vs payload address lat/lng;
      >10 → throw {status:422,code:'OUT_OF_DELIVERY_RADIUS'}; if env absent log single warn.
   d. supabase.rpc('create_order_with_items', {...lineItems as jsonb...}).
   e. if !order.razorpay_order_id → razorpay.orders.create({amount: Math.round(total*100),
      currency:'INR', receipt: order.id}) then UPDATE orders SET razorpay_order_id; else reuse.
   f. return {order_id, razorpay_order_id, amount: total*100, currency:'INR',
      key_id: config.RAZORPAY_KEY_ID}.
   Also export getOrderForCustomer(id, customerId) → row+items or null.
4. apps/api/src/routes/orders.js — POST '/' [auth, validate(CreateOrderSchema)] → 201 service
   result; GET '/:id' [auth] → 404 {code:'NOT_FOUND'} when null. Mount at /api/orders.
5. Tests in __tests__/integration/orders.test.js: idempotent double-post same key → same
   order_id; loyalty>0 → 422; foreign GET → 404; rogue client price ignored.
Add dependency: razorpay. Config: RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET required when
NODE_ENV!=='test' (extend config.js required-set conditionally; warn in test).

Constraints: no webhook code, no pg-boss, no loyalty math, no frontend changes.
Definition of done: checklist behaviors reproducible via curl; npm test green.
```

---

## Session 8 — Checkout Frontend (Razorpay Checkout)

**Objective**
Full `/cart` checkout: editable items, delivery address (geolocation-assisted to satisfy lat/lng schema), ASAP/same-day schedule, Pay button driving Razorpay Checkout (test mode), success → redirect to a minimal `/track/[orderId]` landing (status fetch only; full tracking UX in S11).

**Why This Session Exists**
Closes the customer-visible half of the money path so S9's webhook can be exercised against real Razorpay test events end to end.

**Pre-Session Prerequisites (manual, by you)**
- `NEXT_PUBLIC_RAZORPAY_KEY_ID` in apps/web/.env.local.

**Scope**
- `src/lib/api.ts` gains `authedFetch` attaching the Supabase access token.
- `/cart` page (replaces stub): line items (qty edit/remove), order-type control showing Delivery active and **Dine-in visibly disabled “(QR ordering coming soon)”**, AddressForm (line1, city, pincode + “Use my location” → navigator.geolocation fills hidden lat/lng; clear blocking error if permission denied — document as known UX gap until geocoding), SchedulePicker (ASAP | later-today time input), summary (subtotal/total from store; final authority is API response), Pay Now → POST /api/orders (idempotency_key: crypto.randomUUID() memoized per cart attempt; regenerate after success/clear).
- Razorpay: load `https://checkout.razorpay.com/v1/checkout.js` via next/script; open with key/order_id/amount; `handler` → clearCart + router.push(`/track/${order_id}`); `modal.ondismiss` → toast “payment cancelled”, keep cart.
- Minimal `/track/[orderId]/page.tsx`: authed fetch GET /api/orders/:id, render status text + items + total + note “Live tracking arrives soon”; 404 → friendly not-found.
- Error surfaces: 422 codes mapped to human messages (OUT_OF_DELIVERY_RADIUS, ITEM_UNAVAILABLE…).

**Out of Scope**
- No Realtime, no stepper (S11). No dine-in flow (S16). No loyalty widget (S17). No COD ever.

**Files Expected**
```
apps/web/src/lib/api.ts                    (authedFetch)
apps/web/src/components/AddressForm.tsx
apps/web/src/components/SchedulePicker.tsx
apps/web/src/app/cart/page.tsx             (full checkout)
apps/web/src/app/track/[orderId]/page.tsx  (minimal)
```

**Deliverables**
- A real test payment completes locally; user lands on /track with `pending_payment` (webhook not built yet — expected).

**Manual Testing Checklist**
1. Logged-out /cart → redirected to login (S6 guard intact).
2. Add items → /cart math matches drawer; edit qty works.
3. Deny geolocation → blocking, explanatory error; allow → lat/lng captured (inspect request payload).
4. Schedule “later today” past time → server 422 surfaces readable message.
5. Pay Now → Razorpay test modal; card 4111 1111 1111 1111 any future expiry/CVV → success → cart cleared → /track shows order with status pending_payment.
6. Dismiss modal instead → cart intact, toast shown, same idempotency_key reused on retry (verify only one order row after pay).
7. `npm run build` green.

**Failure Conditions**
- Cart cleared on dismissed/failed payment. New order row per retry. Any total displayed that contradicts API amount.

**Acceptance Criteria**
- [ ] Successful test payment end-to-end to /track landing.
- [ ] Retry-after-dismiss creates zero duplicate orders.
- [ ] Address schema satisfied via geolocation path; failures readable.
- [ ] Dine-in visibly deferred, not hidden.

**Git Commit Message**
```
feat(web): full checkout with razorpay test payments, geolocation address, minimal track page
```

**Claude Context Update**
```markdown
### Session 8 complete — Checkout
- /cart is full checkout (delivery only; dine-in disabled pending S16). Idempotency key is
  generated per cart attempt and reused across payment retries — duplicate-order safe.
- Razorpay Checkout test mode integrated; success → clearCart → /track/[orderId] (minimal
  status page; Realtime/stepper land in S11). Dismiss keeps cart + key.
- Address lat/lng via browser geolocation (known gap: no geocoding fallback yet).
- authedFetch attaches Supabase token for all customer API calls.
```

**Claude Code Prompt**
```
You are in apps/web of YumYumTree. Read claude.md; backend contract from Session 7:
POST /api/orders → {order_id,razorpay_order_id,amount,currency,key_id}; GET /api/orders/:id
→ order with status/items/totals. CreateOrderSchema requires delivery_address
{line1,city,pincode(6),lat,lng} for delivery and same-day scheduled_at.

Build checkout:
1. Extend src/lib/api.ts with authedFetch(path, init): pulls supabase session access_token,
   sets Authorization Bearer; 401 → redirect to /login?next=current.
2. components/AddressForm.tsx — controlled fields line1/city/pincode; “Use my location”
   button using navigator.geolocation to set lat/lng state (show captured ✓); if permission
   denied render blocking inline error explaining delivery radius requirement.
3. components/SchedulePicker.tsx — radio ASAP | Later today (time input min=now, same-day);
   emits ISO string or null.
4. app/cart/page.tsx — wrap in ProtectedRoute. Sections: items (qty stepper/remove), order
   type segmented control (Delivery active; Dine-in disabled with “QR ordering coming soon”),
   AddressForm, SchedulePicker, summary, Pay Now. Maintain idempotencyKey in a ref/state:
   create once per cart “attempt”; reuse on retries; rotate only after successful payment or
   clearCart. On Pay: authedFetch POST /api/orders with store payload (+addons as-is); map
   422 codes {OUT_OF_DELIVERY_RADIUS, ITEM_UNAVAILABLE, ITEM_NOT_FOUND, LOYALTY_NOT_AVAILABLE,
   VALIDATION} to toasts/inline messages; then open Razorpay (script via next/script
   lazyOnload) with {key:key_id, order_id, amount, currency, name:'YumYumTree',
   prefill:{email}, handler: clearCart→push /track/<order_id>, modal:{ondismiss: toast}}.
5. app/track/[orderId]/page.tsx — client component: authedFetch order; render status badge,
   items, total, “Live tracking coming soon”; 404 → friendly message + link home.

Constraints: no new deps; TypeScript strict; no COD UI anywhere; build must pass.
```

---

## Session 9 — Payment Webhook (Signature → Idempotency → confirm_order)

**Objective**
`POST /payments/webhook` done right: raw-body HMAC verification, `processed_webhooks` dedupe, amount-vs-order verification, `confirm_order` RPC on `payment.captured`, `payment_failed` transition on `payment.failed`, sub-2s 200s — plus a local signature-simulating script and integration tests proving rejection + idempotency.

**Why This Session Exists**
The webhook is the single source of truth for money (§4.1). It must exist — verified and idempotent — before any side-effect machinery (queue, KOT, delivery) is attached in S10+.

**Pre-Session Prerequisites (manual, by you)**
- Set `RAZORPAY_WEBHOOK_SECRET` in apps/api/.env (any strong string for local simulation; later mirrored in Razorpay dashboard at deploy).

**Scope**
- Uncomment/realize the reserved mounting: `app.use('/payments/webhook', express.raw({type:'application/json'}), paymentsRouter)` **before** `express.json()`.
- `routes/payments.js`: compute HMAC SHA256 of the raw buffer with the secret, timing-safe compare to `x-razorpay-signature` → mismatch 400 (log warn `webhook_signature_failed`). Parse JSON only after verification. Handle:
  - `payment.captured`: locate order by `razorpay_order_id` (fallback: `payment.notes.order_id` — forward-compat for S24 payment links). Missing order → 200 + `order_events {order_id:null, event:'orphan_payment_detected'}`. Amount mismatch (`payment.amount !== round(total*100)`) → 200 + event `payment_amount_mismatch` + do **not** confirm. Else `supabase.rpc('confirm_order', …)` with source 'razorpay', event_id = payment id, event_type = 'payment.captured'.
  - `payment.failed`: transition `pending_payment → payment_failed` via state machine (tolerate already-moved with logged skip).
  - anything else: 200 ack + debug log.
- `scripts/simulate-razorpay-webhook.js`: given `--order <id> [--event captured|failed] [--amount paise]`, fetches order, builds a realistic payload, signs with the env secret, POSTs to local server.
- Integration tests (Supertest, app booted with raw mounting): invalid signature → 400; valid captured → order `placed` + outbox row exists; identical replay → 200 `{status:'already_processed'}` and no second event/outbox row; amount mismatch → order untouched + mismatch event.

**Out of Scope**
- No outbox draining/queue (S10) — rows may accumulate. No refunds. No Shadowfax webhook (S13).

**Files Expected**
```
apps/api/src/routes/payments.js
apps/api/src/app.js                         (raw mount realized)
apps/api/scripts/simulate-razorpay-webhook.js
apps/api/src/__tests__/integration/webhook.test.js
```

**Deliverables**
- Local loop: pay (S8) or simulate → order flips to `placed`; replay-safe; outbox populated.

**Manual Testing Checklist**
1. Create an order via UI (leave modal open / or skip paying). Run simulator `--event captured` → order `placed`; `order_events` has `payment_confirmed`; one `outbox` row `order.placed`; one `processed_webhooks` row.
2. Run the simulator again identically → 200 already_processed; counts unchanged.
3. Simulator with `--amount` off by 100 paise on a fresh order → stays `pending_payment`; `payment_amount_mismatch` event present.
4. Simulator with a wrong secret env override → 400.
5. `--event failed` on a fresh pending order → `payment_failed`.
6. Confirm response timing in logs well under 2s.
7. `npm test` green (new webhook suite included).

**Failure Conditions**
- Signature checked on parsed (non-raw) body. Any path that confirms before verification. Replay causes a second outbox/event. Mismatched amount confirms.

**Acceptance Criteria**
- [ ] Raw-before-json mounting verified in code review.
- [ ] All four behaviors (verify / dedupe / amount-guard / confirm) covered by passing tests.
- [ ] Orphan + mismatch paths produce flag events, never confirmations.

**Git Commit Message**
```
feat(payments): verified idempotent razorpay webhook with confirm_order pipeline + simulator
```

**Claude Context Update**
```markdown
### Session 9 complete — Payment webhook
- /payments/webhook mounted with express.raw BEFORE express.json (architecture §8 honored).
- Flow: timing-safe HMAC on raw body → processed_webhooks dedupe (inside confirm_order) →
  amount==total guard → confirm_order RPC. payment.failed → payment_failed transition.
- Order resolution: razorpay_order_id, fallback payment.notes.order_id (ready for S24 links).
- Orphan payments and amount mismatches are FLAGGED via order_events, never auto-handled.
- scripts/simulate-razorpay-webhook.js signs and posts realistic payloads for local testing.
- Outbox rows now accumulate by design; S10 drains them.
```

**Claude Code Prompt**
```
You are in apps/api of YumYumTree. Architecture §8 (raw body + 3-layer idempotency), §13
step 5, §26 (confirm_order), §30 (no auto-refund) are authoritative. Session 1’s
confirm_order RPC and Session 7’s orders exist.

Build the Razorpay webhook exactly:
1. app.js — replace the reserved comment with a real mount:
   app.use('/payments/webhook', express.raw({type:'application/json'}), require('./routes/payments'));
   This line MUST precede express.json(). Add an inline comment citing §8.
2. routes/payments.js — POST '/':
   a. sig=req.header('x-razorpay-signature'); expected=crypto.createHmac('sha256',
      config.RAZORPAY_WEBHOOK_SECRET).update(req.body /*Buffer*/).digest('hex');
      use crypto.timingSafeEqual on hex buffers; mismatch → 400 {code:'BAD_SIGNATURE'} +
      logger.warn('webhook_signature_failed').
   b. const evt=JSON.parse(req.body.toString()); switch evt.event:
      'payment.captured': p=evt.payload.payment.entity; find order by razorpay_order_id
        eq p.order_id, else by id == p.notes?.order_id. If none → insert order_events
        {order_id:null,event:'orphan_payment_detected',actor:'system',payload:{payment_id:
        p.id,amount:p.amount}} and 200. If Math.round(order.total*100)!==p.amount → insert
        'payment_amount_mismatch' event and 200 (do NOT confirm). Else await supabase.rpc(
        'confirm_order',{p_order_id:order.id,p_payment_id:p.id,p_webhook_source:'razorpay',
        p_webhook_event:'payment.captured',p_raw_payload:evt}); 200 {status:'ok'} (RPC is
        a no-op on duplicates → respond {status:'already_processed'} when order was already
        non-pending before call — detect by reading status first).
      'payment.failed': transition via orderStateMachine.transition(...,'payment_failed',
        'system',{payment_id}); tolerate Invalid-transition by logging skip; 200.
      default: 200 {status:'ignored'}.
   Entire handler wrapped to ALWAYS 200 on internal non-verification errors after logging
   (Razorpay retries otherwise) EXCEPT signature failures (400).
3. scripts/simulate-razorpay-webhook.js — node script: args --order --event captured|failed
   --amount(optional paise) --url(default http://localhost:4000/payments/webhook); loads
   dotenv, fetches order via supabase service client to get razorpay_order_id+total, builds
   payload {event, payload:{payment:{entity:{id:'pay_sim_'+Date.now(), order_id, amount,
   notes:{order_id}}}}}, signs raw JSON string with RAZORPAY_WEBHOOK_SECRET, POSTs with the
   signature header, prints status+body.
4. __tests__/integration/webhook.test.js — boot app; cases: bad signature 400; happy captured
   → order placed + 1 outbox row; exact replay → already_processed + still 1 outbox row;
   amount mismatch → pending_payment + mismatch event. Use a seeded test order (insert via
   service client in beforeAll; cleanup after).

Constraints: no pg-boss, no draining, no refunds, no Shadowfax. No console.log.
Definition of done: simulator round-trips locally per the manual checklist; npm test green.
```

---

## Session 10 — pg-boss Queue + Outbox Drain + Stub Workers

**Objective**
Asynchronous side-effect machinery: pg-boss on the **direct** Supabase connection, an outbox drain loop fanning `order.placed` into jobs, and four registered workers as visible stubs (`pos.pushKot`, `delivery.dispatch`, `notify.statusChanged`, `loyalty.award`) that write traceable `order_events`. Graceful shutdown included.

**Why This Session Exists**
§4.2: every side effect goes through the queue. The webhook (S9) already writes outbox rows; this session makes them move. Stubs let S12/S13 swap in real job bodies without touching plumbing.

**Pre-Session Prerequisites (manual, by you)**
- Add `DATABASE_URL` to apps/api/.env using the Supabase **direct connection string (port 5432)** — NOT the pooled 6543 URL (pg-boss needs DDL + steady sessions).

**Scope**
- Dependency `pg-boss`. `queue/boss.js` (singleton, error listener → logger). `queue/workers.js startWorkers()` registering per §9 retry policies; each stub job: log + `order_events {event:'<queue>.stub_executed'}` (with orderId). `queue/outboxDrain.js start()`: every 2s select unprocessed (limit 50) → for `order.placed`: fetch order, `boss.send('pos.pushKot',{orderId})`, `boss.send('notify.statusChanged',{orderId,status:'placed'})`, `+ delivery.dispatch` when `order_type='delivery'`; mark `processed_at`; per-row try/catch so one poison row can’t stall the batch (log + leave unprocessed for retry).
- `server.js`: `await boss.start(); startWorkers(); outboxDrain.start();` after listen; SIGINT/SIGTERM → stop drain interval + `boss.stop({graceful:true})`.
- `/readyz` enriched: `outbox_unprocessed` count + `boss_started` boolean (503 if boss failed to start).
- Helper `queue/dlq.js getFailedCounts()` querying pg-boss job storage for failed jobs (admin uses it in S19).
- Test: unit-ish drain test with mocked boss capturing sends for a fabricated outbox row set (delivery vs dine_in fan-out correctness).

**Out of Scope**
- Real job bodies (S12/S13/S17). No reconciliation schedule yet (S14 owns its cron). No admin retry endpoints (S19).

**Files Expected**
```
apps/api/src/queue/boss.js
apps/api/src/queue/workers.js
apps/api/src/queue/outboxDrain.js
apps/api/src/queue/dlq.js
apps/api/src/queue/jobs/pushKot.js            (stub)
apps/api/src/queue/jobs/dispatchDelivery.js   (stub)
apps/api/src/queue/jobs/sendNotification.js   (stub)
apps/api/src/queue/jobs/awardLoyalty.js       (stub)
apps/api/src/server.js                        (lifecycle)
apps/api/src/app.js                           (/readyz enrich)
apps/api/src/__tests__/unit/outboxDrain.test.js
```

**Deliverables**
- Simulated payment → within ~4s the order’s `order_events` show stub executions for kot/notify (+dispatch for delivery); outbox row `processed_at` set.

**Manual Testing Checklist**
1. Boot → log “pg-boss workers started”; Supabase now has a `pgboss` schema.
2. Simulate captured webhook on a fresh delivery order → watch logs: drain picks row → three stub events appear in `order_events`; outbox row marked processed.
3. Repeat with a dine_in-type order (create via curl) → exactly two stub events (no dispatch).
4. Kill server mid-flow (Ctrl+C) → clean shutdown logs; reboot → unprocessed rows (if any) drain; no duplicate stub events for already-processed rows.
5. `/readyz` shows outbox_unprocessed:0 and boss_started:true; break DATABASE_URL → boot fails fast with clear message.
6. `npm test` green.

**Failure Conditions**
- pg-boss pointed at the 6543 pooler. Drain double-sends on restart. One bad outbox row halts all draining. Boss errors silently swallowed.

**Acceptance Criteria**
- [ ] order.placed fan-out exactly matches order_type.
- [ ] Drain idempotent across restarts (processed_at honored).
- [ ] Graceful shutdown; /readyz reflects queue health.

**Git Commit Message**
```
feat(queue): pg-boss workers, transactional outbox drain, stub jobs with event tracing
```

**Claude Context Update**
```markdown
### Session 10 complete — Queue + outbox
- pg-boss live on DATABASE_URL (DIRECT 5432 connection — never the 6543 pooler).
- Outbox drain every 2s: order.placed → pos.pushKot + notify.statusChanged
  (+ delivery.dispatch for delivery orders). Per-row isolation; processed_at marks done.
- Jobs are STUBS writing '<queue>.stub_executed' order_events — replaced in S12/S13/S17.
- Retry policies per §9 (pushKot 5×backoff, dispatch 3×backoff, others 3).
- Graceful shutdown wired; /readyz now reports outbox depth + boss_started.
- queue/dlq.getFailedCounts() exists for the future admin health card.
```

**Claude Code Prompt**
```
You are in apps/api of YumYumTree. Architecture §9 (pg-boss) and §10 (outbox) are
authoritative. confirm_order already writes outbox rows {event_type:'order.placed',
payload:{orderId}}.

Build queue infrastructure:
1. Add dependency pg-boss. Extend config.js: DATABASE_URL required (refuse URLs containing
   ':6543' with an explicit error telling the developer to use the direct 5432 string).
2. queue/boss.js — singleton new PgBoss(config.DATABASE_URL); boss.on('error', logger.error);
   export.
3. queue/jobs/*.js — four stub modules: async ({orderId,...data}) → logger.info(jobName,
   {orderId}) + insert order_events {order_id:orderId,event:`${queueName}.stub_executed`,
   actor:'system',payload:data}.
4. queue/workers.js — startWorkers(): await boss.start(); boss.work registrations with §9
   options: 'pos.pushKot' {retryLimit:5,retryBackoff:true}; 'delivery.dispatch'
   {retryLimit:3,retryBackoff:true}; 'notify.statusChanged' {retryLimit:3}; 'loyalty.award'
   {retryLimit:3}; each delegating to its job module; log 'pg-boss workers started'.
5. queue/outboxDrain.js — start(): setInterval 2000ms guarded against overlap (in-flight
   flag): select * from outbox where processed_at is null order by created_at limit 50; for
   each row try{ if event_type==='order.placed'{ fetch order (id,order_type); send pushKot +
   notify (+dispatch when delivery);} else logger.warn('unknown outbox event'); update
   processed_at=now }catch(e){logger.error(...) /* leave row for retry */}. Export stop().
6. queue/dlq.js — getFailedCounts(): query pg-boss storage for jobs in failed state grouped
   by name (use boss API if available, else SQL against pgboss schema; verify against the
   installed pg-boss version and comment the choice).
7. server.js — after app.listen: await startWorkers(); outboxDrain.start(); handle SIGINT/
   SIGTERM: outboxDrain.stop(); await boss.stop({graceful:true}); process.exit(0).
8. /readyz — add {outbox_unprocessed:<count>, boss_started:<bool>}; 503 if boss not started.
9. __tests__/unit/outboxDrain.test.js — inject mocked boss + supabase into a testable drain
   function (refactor drain core to accept deps): delivery row → 3 sends; dine_in → 2 sends;
   thrown send on row A doesn’t block row B.

Constraints: no real job logic; no admin endpoints; no schedules other than the 2s interval.
Definition of done: manual checklist behaviors observable; npm test green.
```

---

# PHASE E — FULFILMENT (MOCKED)

---

## Session 11 — Order Tracking (RLS + Realtime UI + Polling Fallback)

**Objective**
Customers watch their order live: Row-Level Security policies that make direct Supabase reads safe, a Realtime subscription on the order row, a 15s polling fallback, and a proper status stepper for both delivery and dine-in variants on `/track/[orderId]`.

**Why This Session Exists**
First moment the frontend touches the database directly (Realtime uses the anon key), so RLS must land here or never. Proves the §13 loop visually: webhook → status change → screen updates with no refresh.

**Pre-Session Prerequisites (manual, by you)**
- Run migration 006 when generated. Re-confirm Realtime is enabled on `orders`.

**Scope**
- Migration `006_rls.sql`: enable RLS on **all** tables. Policies: `menu_categories`/`menu_items` SELECT for `anon, authenticated`; `orders` SELECT where `customer_id = auth.uid()`; `order_items` SELECT via `EXISTS` join to owned order; `order_events` SELECT via same join (timeline later); no anon policies anywhere else (service role bypasses RLS — backend unaffected).
- Web `/track/[orderId]` upgrade: initial authed API fetch; `supabase.channel('order-<id>').on('postgres_changes',{event:'UPDATE',schema:'public',table:'orders',filter:'id=eq.<id>'},cb)`; on channel error/closed → start 15s polling of GET /api/orders/:id (stop when channel resubscribes); `StatusStepper` component — delivery: Placed→Confirmed→Preparing→Ready→Out for delivery→Delivered; dine-in: Placed→Confirmed→Preparing→Ready→Served; terminal screens for cancelled/rejected/payment_failed/expired with appropriate copy; connection indicator (live dot vs “refreshing periodically”).
- Backend: none beyond what exists (GET by id from S7).

**Out of Scope**
- No order_events timeline UI (admin gets it in S20). No push/SMS notifications. No map view.

**Files Expected**
```
apps/api/db/migrations/006_rls.sql
apps/web/src/components/StatusStepper.tsx
apps/web/src/app/track/[orderId]/page.tsx   (full)
apps/web/src/lib/realtime.ts                (subscribe helper w/ fallback hooks)
```

**Deliverables**
- Two-window demo: simulate webhook / dev transition in one terminal → stepper advances live in the browser.

**Manual Testing Checklist**
1. Run 006. With anon key in a REST client, select orders → only own rows when JWT attached; zero rows anonymous. menu_items still publicly selectable.
2. Pay (or simulate captured) → /track shows Placed highlighted within ~1s without refresh.
3. (Dev transition route arrives S12 — for now) update status in SQL editor pending→… not allowed by RPC path; instead run `transition_order` calls confirmed→preparing→ready in SQL → each advances the stepper live.
4. Kill network briefly (devtools offline) → indicator flips to polling; restore → returns to live.
5. Open a foreign order URL → friendly 404 (API) and Realtime delivers nothing (RLS).
6. Dine-in order (curl-created) shows the served-variant stepper labels.
7. Web build green.

**Failure Conditions**
- RLS missing on any table. Foreign order observable via Realtime. Stepper desyncs from status enum (§6).

**Acceptance Criteria**
- [ ] RLS verified table-by-table (checklist 1 + 5).
- [ ] Live update <2s; polling fallback demonstrably engages and recovers.
- [ ] Both stepper variants and all terminal screens correct.

**Git Commit Message**
```
feat(tracking): rls policies + realtime order tracking with polling fallback and status stepper
```

**Claude Context Update**
```markdown
### Session 11 complete — Tracking + RLS
- RLS enabled on ALL tables (migration 006). Anon may read menu only; customers read own
  orders/order_items/order_events; everything else service-role-only.
- /track/[orderId]: Realtime postgres_changes on the order row; 15s polling fallback with
  visible connection state; StatusStepper covers delivery + dine_in + all terminal states.
- Pattern locked: frontend NEVER writes to DB directly — reads via RLS, writes via API only.
```

**Claude Code Prompt**
```
You are in the YumYumTree monorepo. Architecture §6 status enum, §13 step 7, §14 (Realtime
fallback) authoritative. Realtime is enabled on orders.

Build:
1. apps/api/db/migrations/006_rls.sql — ALTER TABLE ... ENABLE ROW LEVEL SECURITY for every
   public table from §6. Policies (idempotent DO $$ guards):
   - menu_categories/menu_items: CREATE POLICY select_all FOR SELECT TO anon, authenticated
     USING (true).
   - orders: FOR SELECT TO authenticated USING (customer_id = auth.uid()).
   - order_items + order_events: FOR SELECT TO authenticated USING (EXISTS(SELECT 1 FROM
     orders o WHERE o.id = order_id AND o.customer_id = auth.uid())).
   - No INSERT/UPDATE/DELETE policies anywhere (service role bypasses RLS).
2. apps/web/src/lib/realtime.ts — subscribeToOrder(id,{onUpdate,onDegraded,onRestored}):
   builds the channel with filter id=eq.<id>; maps SUBSCRIBED→onRestored, CHANNEL_ERROR/
   TIMED_OUT/CLOSED→onDegraded; returns unsubscribe.
3. apps/web/src/components/StatusStepper.tsx — props {status, orderType}; ordered steps per
   variant exactly: delivery [placed,confirmed,preparing,ready,dispatched,delivered] labels
   [Placed,Confirmed,Preparing,Ready,Out for delivery,Delivered]; dine_in [...,served →
   Served]; render check/current/upcoming states; export TERMINALS map with copy for
   cancelled/rejected/payment_failed/expired.
4. app/track/[orderId]/page.tsx — initial authedFetch; hold order in state; subscribeToOrder
   merging payload.new; degraded → setInterval 15000 re-fetch (clear on restore/unmount);
   small status pill “Live” / “Refreshing periodically”; terminal statuses render TERMINALS
   screen; cleanup on unmount.

Constraints: zero backend route changes; no notifications; TS strict; build green.
Definition of done: SQL-driven transition_order calls visibly advance the UI without refresh;
RLS checklist passes.
```

---

## Session 12 — KOT Push Job vs Mock PetPooja (+ Dev Transition Tool)

**Objective**
Replace the `pos.pushKot` stub with the real job against the **mock** PetPooja: §17 payload mapping, success → store `petpooja_order_id` + `kot_sent` event + auto-transition `placed→confirmed`; failure-injection env exercises retries → DLQ → `kot_failed` event. Plus a dev-only transition endpoint so the kitchen lifecycle is drivable locally until admin exists.

**Why This Session Exists**
First real consumer of the queue, in the order §21 prescribes (#4) — proves retry/backoff/DLQ semantics on the most failure-prone integration while it is still a harmless mock.

**Pre-Session Prerequisites (manual, by you)**
- None.

**Scope**
- Extend `services/petpooja.js` mock: `sendOrder(payload)` / `sendDineInOrder(payload)` → `{success:true, petpooja_order_id:'pp_mock_'+ts}` with 150–400ms jitter; when `MOCK_PETPOOJA_FAIL==='true'` throw `{code:'PETPOOJA_DOWN'}` (live mode still NOT_IMPLEMENTED).
- `queue/jobs/pushKot.js` real body: load order + items (+ customer phone/name; + table_number via join when dine_in); build §17-shaped payload (items with name/price/qty/addons, payment ref, address or table); call the right mock fn by `order_type`; success → `UPDATE orders SET petpooja_order_id` + event `kot_sent` + `transition(placed→confirmed)` (**documented mock-phase assumption**: real acceptance comes from PetPooja callback in S21 — tolerate already-confirmed); catch → event `kot_attempt_failed {attempt: job.retrycount+1, error}`; when `job.retrycount >= retryLimit-1` also event `kot_failed {final:true}`; rethrow so pg-boss retries/archives.
- `routes/dev.js`: `POST /dev/orders/:id/transition {to}` — registered **only when** `NODE_ENV !== 'production'`; uses the state machine; marked for deletion in S19.
- Tests: payload-mapping unit test (fixture order → exact expected payload shape, both order types); failure path unit test (mock throws → events written, error rethrown).

**Out of Scope**
- No live PetPooja HTTP. No Shadowfax (S13). No admin retry endpoint (S19). No menu changes.

**Files Expected**
```
apps/api/src/services/petpooja.js            (sendOrder/sendDineInOrder mock)
apps/api/src/queue/jobs/pushKot.js           (real)
apps/api/src/routes/dev.js
apps/api/src/app.js                          (conditional dev mount)
apps/api/src/__tests__/unit/pushKot.test.js
```

**Deliverables**
- Paid order auto-lands at `confirmed` with a mock KOT id; with failure injection, DLQ + `kot_failed` observable.

**Manual Testing Checklist**
1. Simulate captured on a delivery order → within seconds: `petpooja_order_id` populated, events `kot_sent` then status `confirmed`; /track stepper at Confirmed.
2. `MOCK_PETPOOJA_FAIL=true npm run dev`, pay again → 5 spaced `kot_attempt_failed` events → final `kot_failed`; `dlq.getFailedCounts()` (node REPL) shows pos.pushKot:1; order remains `placed`.
3. Unset flag; (manual requeue arrives S19 — note gap) → acceptable checkpoint.
4. Dev route drives confirmed→preparing→ready; each step live on /track; invalid jump (preparing→delivered) → 422 from state machine.
5. Dine-in curl order → payload includes table_number (assert via test + log).
6. `npm test` green.

**Failure Conditions**
- KOT failure blocks/aborts order confirmation pipeline for OTHER jobs. Status mutated by raw UPDATE anywhere. Dev route reachable with NODE_ENV=production.

**Acceptance Criteria**
- [ ] Success and final-failure paths both leave complete audit trails in order_events.
- [ ] Retries follow §9 policy (5 × backoff) observably.
- [ ] placed→confirmed only via state machine; assumption documented in code comment.

**Git Commit Message**
```
feat(jobs): real KOT push against mock petpooja with retry/DLQ audit trail + dev transition tool
```

**Claude Context Update**
```markdown
### Session 12 complete — KOT job (mock)
- pos.pushKot is real: §17 payload (sendOrder vs sendDineInOrder by order_type, table_number
  joined for dine-in); success stores petpooja_order_id, writes kot_sent, transitions
  placed→confirmed (MOCK-PHASE ASSUMPTION — S21 swaps to PetPooja-callback-driven acceptance).
- Failure injection: MOCK_PETPOOJA_FAIL=true → kot_attempt_failed ×5 → kot_failed(final) →
  DLQ. Order pipeline elsewhere unaffected.
- Dev-only POST /dev/orders/:id/transition (non-production) drives kitchen states until the
  admin panel exists — REMOVE in Session 19.
```

**Claude Code Prompt**
```
You are in apps/api of YumYumTree. Architecture §17 (payload + never-block rule), §9 (retry
policy), §7 (transitions) authoritative.

Build:
1. services/petpooja.js — add to MOCK mode: async sendOrder(p) and sendDineInOrder(p):
   await jitter(150–400ms); if process.env.MOCK_PETPOOJA_FAIL==='true' throw
   Object.assign(new Error('mock petpooja down'),{code:'PETPOOJA_DOWN'}); return
   {success:true, petpooja_order_id:'pp_mock_'+Date.now()}. Live mode unchanged
   (NOT_IMPLEMENTED).
2. queue/jobs/pushKot.js — async (job)=>{ const {orderId}=job.data; load order + order_items
   (+ customers.name/phone; + tables.table_number when order_type==='dine_in'); guard: if
   order.petpooja_order_id already set → log idempotent-skip + return. Build payload:
   {order_ref:order.id, order_type, payment:{method:'prepaid',
   razorpay_payment_id:order.razorpay_payment_id, amount:order.total}, customer:{name,phone},
   delivery_address (delivery) | table_number (dine_in), items:[{name,price,quantity,
   addons}] }. Call matching mock fn. Success: UPDATE orders SET petpooja_order_id; insert
   order_events 'kot_sent' {petpooja_order_id}; try transition(supabase, orderId,
   'confirmed','system',{via:'kot_sent'}) catching Invalid-transition with a logged skip
   (comment: mock-phase auto-accept; replaced by PetPooja callback in S21). Failure: insert
   'kot_attempt_failed' {attempt: (job.retrycount??0)+1, error:String(err)}; if
   (job.retrycount??0) >= 4 also insert 'kot_failed' {final:true}; rethrow. }
3. routes/dev.js — POST '/orders/:id/transition' body {to} → transition(...,'staff',
   {via:'dev_route'}); errors mapped (Invalid transition → 422). In app.js mount ONLY when
   config.NODE_ENV!=='production', with a loud boot log 'DEV ROUTES ENABLED' and a TODO(S19)
   removal comment.
4. __tests__/unit/pushKot.test.js — with hand-mocked supabase + petpooja: (a) delivery order
   → sendOrder called with exact expected payload (snapshot the object literally), events +
   update + transition invoked; (b) dine_in → sendDineInOrder + table_number present; (c)
   throw path at retrycount 4 → both failure events written and error rethrown; (d)
   petpooja_order_id pre-set → no-op skip.

Constraints: never block or modify the webhook path; no Shadowfax; no admin endpoints.
Definition of done: manual checklist 1–2 reproducible; npm test green.
```

---

## Session 13 — Shadowfax Mock Dispatch + Delivery Webhook

**Objective**
Delivery orchestration on mocks: `delivery.dispatch` job creating a mock Shadowfax task and storing its id, plus `POST /delivery/webhook` (token-authenticated, deduped) mapping rider statuses to state-machine transitions — with a simulator script to drive the full ride locally.

**Why This Session Exists**
Completes the §13 lifecycle to `delivered` entirely on mocks (§21 #5), so deployment in S15 demos the whole loop and S22 only swaps the client + auth scheme.

**Pre-Session Prerequisites (manual, by you)**
- Add `SHADOWFAX_MODE=mock`, `SHADOWFAX_WEBHOOK_TOKEN=<random>`, and pickup lat/lng to .env.

**Scope**
- `services/shadowfax.js`: mock `createDelivery({order, pickup, drop})` → `{shadowfax_order_id:'sfx_mock_'+ts}` (+ `MOCK_SHADOWFAX_FAIL` injection); live → NOT_IMPLEMENTED.
- `queue/jobs/dispatchDelivery.js` real: delivery orders only (idempotent skip if id present); pickup from env config, drop from `delivery_address`; success → store id + event `delivery_dispatch_requested`; final failure → `delivery_dispatch_failed {final:true}` (admin alert surface in S19/20).
- `routes/delivery.js` mounted with `express.raw` before json (second reserved slot): auth = `x-shadowfax-token` constant-time compare vs env (mock-phase scheme; S22 replaces per real docs — comment it); dedupe via `processed_webhooks` (source `shadowfax`, event_id task/payload id, event_type status); status map per §13/§14: `ALLOCATED→dispatched` (precondition `ready`; earlier → event `rider_assigned_early`, no transition), `DELIVERED→delivered`, `CANCELLED→` event `delivery_cancelled_by_partner` + transition `dispatched→cancelled` when applicable; every accepted hook writes an `order_events` row; invalid transitions are caught → `webhook_transition_skipped` event (never 5xx).
- `scripts/simulate-shadowfax-webhook.js --order <id> --status ALLOCATED|DELIVERED|CANCELLED`.
- Tests: bad token 401; duplicate hook no-ops; ALLOCATED-before-ready records early event without transition; happy ready→dispatched→delivered path transitions.

**Out of Scope**
- No live Shadowfax HTTP. No Porter fallback automation (alert-only philosophy per §14). No customer notifications.

**Files Expected**
```
apps/api/src/services/shadowfax.js
apps/api/src/queue/jobs/dispatchDelivery.js   (real)
apps/api/src/routes/delivery.js
apps/api/src/app.js                           (raw mount realized)
apps/api/scripts/simulate-shadowfax-webhook.js
apps/api/src/__tests__/integration/deliveryWebhook.test.js
```

**Deliverables**
- Full local ride: pay → confirmed (S12) → dev preparing/ready → simulate ALLOCATED → dispatched → simulate DELIVERED → delivered, all live on /track.

**Manual Testing Checklist**
1. Pay on a delivery order → `delivery_dispatch_requested` event + `shadowfax_order_id` populated (drain fan-out from S10 working end-to-end).
2. Dev route → preparing → ready. Simulator ALLOCATED → status `dispatched`; /track jumps to “Out for delivery”.
3. Simulator DELIVERED → `delivered`; terminal screen renders; replay DELIVERED → already-processed, no duplicate events.
4. Fresh order: ALLOCATED while still `preparing` → `rider_assigned_early` event, status unchanged.
5. Wrong token → 401; `MOCK_SHADOWFAX_FAIL=true` run → 3 retries → `delivery_dispatch_failed` final event.
6. `npm test` green.

**Failure Conditions**
- Webhook 5xxs on out-of-order statuses. Dispatch fires for dine-in. Duplicate hooks double-transition.

**Acceptance Criteria**
- [ ] Entire lifecycle to delivered reproducible by scripts alone.
- [ ] Out-of-order and duplicate webhooks are absorbed as events, never errors.
- [ ] Mock auth scheme isolated + commented for S22 swap.

**Git Commit Message**
```
feat(delivery): mock shadowfax dispatch job and deduped status webhook completing the order lifecycle
```

**Claude Context Update**
```markdown
### Session 13 complete — Delivery (mock)
- delivery.dispatch real vs mock Shadowfax; idempotent; pickup from env, drop from order.
- /delivery/webhook: raw-mounted, x-shadowfax-token (MOCK scheme — replace in S22),
  processed_webhooks dedupe, mapping ALLOCATED→dispatched (requires ready; early riders
  logged not transitioned), DELIVERED→delivered, CANCELLED→cancelled(when dispatched).
- Out-of-order/duplicate hooks become order_events, never 5xx — Shadowfax retries safely.
- Lifecycle to delivered fully drivable via simulate-razorpay + dev route + simulate-shadowfax.
```

**Claude Code Prompt**
```
You are in apps/api of YumYumTree. Architecture §11 (env), §13 steps 9–10, §14 (fallbacks)
authoritative. Mirror Session 9's webhook discipline.

Build:
1. services/shadowfax.js — SHADOWFAX_MODE switch; mock createDelivery({orderId,pickup,drop,
   items}) → jitter + (MOCK_SHADOWFAX_FAIL==='true' ? throw {code:'SHADOWFAX_DOWN'} :
   {shadowfax_order_id:'sfx_mock_'+Date.now()}); live throws NOT_IMPLEMENTED.
2. queue/jobs/dispatchDelivery.js — load order; assert order_type==='delivery' else log+
   return; skip if shadowfax_order_id set; call createDelivery with pickup
   {lat:config.SHADOWFAX_PICKUP_LAT,lng:...} and drop from delivery_address; success →
   UPDATE orders.shadowfax_order_id + event 'delivery_dispatch_requested'; catch → event
   'delivery_dispatch_attempt_failed'{attempt}; retrycount>=2 → also
   'delivery_dispatch_failed'{final:true}; rethrow.
3. app.js — realize second raw mount before express.json:
   app.use('/delivery/webhook', express.raw({type:'application/json'}), deliveryRouter).
4. routes/delivery.js — POST '/': timingSafeEqual token check vs config.SHADOWFAX_WEBHOOK_TOKEN
   → 401 on mismatch; parse {order_id /*ours*/, task_id, status}; dedupe insert
   processed_webhooks(source:'shadowfax',event_id:task_id||`${order_id}:${status}`,
   event_type:status) — on unique violation respond 200 already_processed; always insert
   order_events `sfx_${status.toLowerCase()}` with payload; switch(status):
   ALLOCATED: if current==='ready' transition→'dispatched' else event 'rider_assigned_early';
   DELIVERED: transition→'delivered' (catch invalid → 'webhook_transition_skipped');
   CANCELLED: event 'delivery_cancelled_by_partner' + if current==='dispatched'
   transition→'cancelled'; default 200 ignored. Internal errors after auth → log + 200.
5. scripts/simulate-shadowfax-webhook.js — args --order --status --url; posts JSON with the
   token header; prints result.
6. __tests__/integration/deliveryWebhook.test.js — token 401; duplicate no-op; early
   ALLOCATED no transition; ready→ALLOCATED→dispatched; DELIVERED→delivered.

Constraints: no live HTTP, no Porter automation, no notifications, dine-in untouched.
Definition of done: manual ride checklist passes end-to-end locally; npm test green.
```

---

# PHASE F — HARDENING + DEPLOY

---

## Session 14 — Lifecycle Hardening (Expire, Cancel, Reconcile-Flag)

**Objective**
Close the lifecycle leaks: a cron expiring stale `pending_payment` orders (with idempotency-key rotation acknowledged client-side later), a customer cancel endpoint with strict rules, and the §30 **flag-only** payment reconciliation cron.

**Why This Session Exists**
Before deploying publicly (S15), the system must self-clean abandoned checkouts and surface lost-webhook money problems — without ever auto-refunding.

**Pre-Session Prerequisites (manual, by you)**
- None (Razorpay keys already present; reconcile no-ops gracefully if absent).

**Scope**
- `cron/expireOrders.js`: every 5 min, `pending_payment` older than 30 min → `transition→expired` + event `order_expired {reason:'payment_timeout'}`; per-row isolation.
- `POST /api/orders/:id/cancel` (auth, owner): allowed from `placed|confirmed` only (§12 “before preparing”); transition→cancelled + event `cancelled_by_customer`; if `razorpay_payment_id` present → additional event `refund_required_manual {amount}` (NO refund call — S19 owns refunds); 409 `{code:'CANNOT_CANCEL'}` otherwise.
- `cron/reconcilePayments.js` per §30 verbatim philosophy: every 15 min via pg-boss schedule (`payment.reconcile` queue + worker), fetch last-30-min captured payments, orphan → `orphan_payment_detected` event + error-level log; **zero refund codepaths**; skip-with-warn when keys absent.
- Frontend: /track terminal copy for `expired`; cancel button on /track when status ∈ {placed, confirmed} → confirm dialog → endpoint → UI follows Realtime.
- Tests: expire boundary (29 vs 31 min, fake timers/mocked now), cancel matrix (owner/foreigner × each status), reconcile orphan flag with mocked razorpay list.

**Out of Scope**
- No refund execution. No admin alerts UI (S20 reads the events). No loyalty restore (orders here are pre-loyalty; S17 extends expiry handling).

**Files Expected**
```
apps/api/src/cron/expireOrders.js
apps/api/src/queue/jobs/reconcilePayments.js
apps/api/src/queue/workers.js               (schedule + worker)
apps/api/src/routes/orders.js               (cancel)
apps/api/src/server.js                      (expire cron start)
apps/web/src/app/track/[orderId]/page.tsx   (cancel button + expired copy)
apps/api/src/__tests__/unit/expireOrders.test.js
apps/api/src/__tests__/integration/cancel.test.js
```

**Deliverables**
- Abandoned checkouts visibly expire; cancellable window enforced; orphan payments produce loud flags.

**Manual Testing Checklist**
1. Create order, don’t pay; SQL-backdate created_at 31 min; wait a cycle (or invoke job) → `expired` + event; /track shows expired screen.
2. Pay another → cancel from /track at `placed` → cancelled + `refund_required_manual` event (since paid).
3. Dev-route an order to `preparing` → cancel → 409 CANNOT_CANCEL.
4. Foreign token cancel → 404.
5. Insert a fake captured payment via simulator on a NONEXISTENT order id → reconcile run flags `orphan_payment_detected`.
6. `npm test` green.

**Failure Conditions**
- Anything auto-refunds. Expire touches non-pending statuses. Cancel possible after preparing.

**Acceptance Criteria**
- [ ] §12 cancel rule + §30 flag-only rule enforced and tested.
- [ ] Expire idempotent and bounded to pending_payment.
- [ ] Paid-cancel always leaves a refund_required_manual trail.

**Git Commit Message**
```
feat(lifecycle): order expiry cron, guarded customer cancel, flag-only payment reconciliation
```

**Claude Context Update**
```markdown
### Session 14 complete — Lifecycle hardening
- pending_payment >30min → expired (cron, 5-min sweep). /track has expired + cancel UX.
- POST /api/orders/:id/cancel: owner-only, placed|confirmed only; paid cancels emit
  refund_required_manual — refunds are ALWAYS manual (admin, S19).
- payment.reconcile (pg-boss schedule, 15 min): orphan captured payments → flagged via
  order_events + error log. NO auto-refund codepath exists anywhere.
```

**Claude Code Prompt**
```
You are in the YumYumTree monorepo. Architecture §12 (cancel row), §13 step 12, §30 (safe
reconcile — flag only) authoritative.

Build:
1. apps/api/src/cron/expireOrders.js — node-cron '*/5 * * * *': select id from orders where
   status='pending_payment' and created_at < now()-interval '30 minutes'; for each
   transition(...,'expired','system',{reason:'payment_timeout'}) in try/catch per row.
   Export start(); call from server.js.
2. Cancel: in routes/orders.js add POST '/:id/cancel' [auth] → load own order (404 pattern
   from S7); if !['placed','confirmed'].includes(status) → 409 {code:'CANNOT_CANCEL'};
   transition→'cancelled' actor 'customer'; insert 'cancelled_by_customer'; if
   razorpay_payment_id insert 'refund_required_manual'{amount:total}; return {ok:true}.
3. Reconcile as a queue job: queue/jobs/reconcilePayments.js implementing §30’s loop with the
   razorpay SDK (payments.all from last 30 min) — if !config.RAZORPAY_KEY_SECRET log warn +
   return. Orphan → insert order_events(order_id:null,'orphan_payment_detected', payload per
   §30) + logger.error. In workers.js: boss.work('payment.reconcile',{retryLimit:1},job) and
   boss.schedule('payment.reconcile','*/15 * * * *').
4. Web /track: when status placed|confirmed show Cancel order (confirm dialog → authedFetch
   cancel → rely on Realtime for UI change; surface 409 toast); add expired terminal copy.
5. Tests: unit expire boundary with injectable now(); integration cancel matrix; unit
   reconcile with mocked razorpay returning one matched + one orphan payment → exactly one
   flag event.

Constraints: zero refund API calls anywhere; no admin UI; no loyalty.
Definition of done: manual checklist 1–5 pass; npm test green.
```

---

## Session 15 — Deployment (Railway + Vercel) + Sentry + Real Test-Mode E2E  [L]

**Objective**
The system goes public: backend on Railway, frontend on Vercel, real Razorpay **test-mode** webhooks hitting the deployed URL, Sentry on both apps, enriched `/readyz`, production CORS, keep-alive strategy, and a written `DEPLOY.md` runbook. Exit proof: a complete order lifecycle executed on the deployed stack.

**Why This Session Exists**
Every remaining phase (QR printing, admin, real integrations, WhatsApp) needs stable public URLs. Doing it now, mid-project, also de-risks environment drift early.

**Pre-Session Prerequisites (manual, by you)**
- Railway + Vercel accounts linked to the GitHub repo. Sentry account → two DSNs. Domain optional at this step (Vercel/Railway URLs fine).
- You will click through dashboards; Claude Code only writes code + docs.

**Scope (code/docs Claude writes)**
- Sentry: `@sentry/node` init (first import in server.js, env-gated by `SENTRY_DSN`) capturing unhandled + errorHandler hook + explicit captures for: signature failures, amount mismatches, orphan flags, kot/delivery final failures, illegal transitions. `@sentry/nextjs` standard config files (DSN env-gated).
- `/readyz` final form: db ping, `boss_started`, `outbox_unprocessed`, `last_webhook_age_seconds` (max processed_at from processed_webhooks), `last_menu_sync_age_seconds`; 503 rules documented.
- CORS: comma-separated `FRONTEND_URLS` allowlist replacing single origin.
- `DEPLOY.md`: Railway service config (root `apps/api`, start command, every env var from §11 + DATABASE_URL/SENTRY/ADMIN placeholders), Vercel config (root `apps/web`, env list), Razorpay dashboard webhook setup (URL `/payments/webhook`, secret = env value, events captured+failed), Supabase keep-alive (UptimeRobot 5-min /health monitor doubles as it), UptimeRobot monitors (/health, /readyz), redeploy + rollback steps, smoke-test script of curls.
- `scripts/smoke.js`: hits /health, /readyz, /api/menu on a given BASE_URL, exits non-zero on failure.

**Out of Scope**
- No custom domain mandatory. No live-mode payments. No admin/2FA (S18). No autoscaling work.

**Files Expected**
```
apps/api/src/lib/sentry.js + server.js/errorHandler touches
apps/web/sentry.client.config.ts / sentry.server.config.ts / next.config wrapper
apps/api/src/app.js                 (CORS allowlist, /readyz final)
apps/api/scripts/smoke.js
DEPLOY.md
```

**Deliverables**
- Public URLs; Razorpay test webhook verified delivered (dashboard shows 200s); Sentry receives a forced test error from each app.

**Manual Testing Checklist**
1. Deploy api → Railway logs show boot, workers started, menu sync ran; `node scripts/smoke.js` against the public URL passes.
2. Deploy web with `NEXT_PUBLIC_BACKEND_URL` = Railway URL → menu loads publicly; login works (add Vercel URL to Supabase redirect allowlist).
3. Configure Razorpay test webhook → place a REAL test payment on the deployed site → order `placed` via genuine webhook (check processed_webhooks) → stub/real jobs fire → drive to delivered with simulators pointed at the public URL.
4. Force an error (`/dev` removed? dev routes are off in production — use a temporary thrown route locally? No: trigger amount-mismatch via simulator) → event + Sentry issue appears for api; throw a test error in a hidden web page → Sentry web issue.
5. UptimeRobot green on both monitors; pause Railway briefly → alert fires (then restore).
6. /readyz JSON shows sane ages/counts in production.

**Failure Conditions**
- Any secret committed. Dev routes reachable in production. Webhook 4xx/5xx in Razorpay dashboard. CORS blocks the Vercel origin.

**Acceptance Criteria**
- [ ] Full lifecycle on deployed stack with a genuine Razorpay test webhook.
- [ ] Sentry capturing from both apps; the five critical capture points wired.
- [ ] DEPLOY.md sufficient for a from-scratch redeploy by you alone.

**Git Commit Message**
```
feat(ops): railway/vercel deployment hardening, sentry instrumentation, readyz depth, deploy runbook
```

**Claude Context Update**
```markdown
### Session 15 complete — Deployed
- LIVE (test-mode): api on Railway <url>, web on Vercel <url>. Real Razorpay test webhooks
  verified against the public endpoint.
- Sentry on both apps (env-gated). Critical captures: signature fail, amount mismatch,
  orphan payment, kot_failed(final), dispatch_failed(final), illegal transitions.
- /readyz reports db, boss_started, outbox depth, last webhook + menu-sync ages.
- CORS via FRONTEND_URLS allowlist. Keep-alive + monitors via UptimeRobot per DEPLOY.md.
- Dev routes confirmed absent in production. DEPLOY.md is the redeploy/rollback runbook.
```

**Claude Code Prompt**
```
You are in the YumYumTree monorepo. This session is instrumentation + ops docs; you do NOT
have dashboard access — produce code and a precise runbook the developer executes.

Build:
1. apps/api/src/lib/sentry.js — init @sentry/node when config.SENTRY_DSN set (tracesSampleRate
   0.1); export capture helpers. Import FIRST in server.js. errorHandler: Sentry.captureException
   before responding. Add explicit Sentry.captureMessage at: webhook_signature_failed,
   payment_amount_mismatch, orphan_payment_detected, kot_failed(final),
   delivery_dispatch_failed(final), Invalid-transition throws in routes.
2. apps/web — standard @sentry/nextjs setup (client+server configs, next.config wrapped),
   entirely no-op without NEXT_PUBLIC_SENTRY_DSN/SENTRY_DSN.
3. app.js — CORS: origins from config.FRONTEND_URLS (comma list; keep FRONTEND_URL fallback).
   /readyz final: {db:'ok', boss_started, outbox_unprocessed, last_webhook_age_seconds,
   last_menu_sync_age_seconds}; 503 when db fails or boss not started.
4. scripts/smoke.js — BASE_URL arg; GET /health,/readyz,/api/menu; non-zero exit on any !=200
   with printed diagnostics.
5. DEPLOY.md — exact, copy-pasteable: Railway service (root apps/api, build npm install,
   start node src/server.js, full env table incl. DATABASE_URL direct-5432 note), Vercel
   (root apps/web, env table), Supabase auth redirect additions, Razorpay test-mode webhook
   setup (URL, secret, events payment.captured + payment.failed), UptimeRobot monitor specs
   (/health 5-min — doubles as Supabase keep-alive — and /readyz keyword check), rollback:
   Railway redeploy previous build + Vercel instant rollback, smoke procedure.

Constraints: no behavioral feature changes; everything env-gated; never print secrets in logs.
Definition of done: smoke passes locally; runbook reviewed line-by-line by the developer.
```

---

# PHASE G — DINE-IN

---

## Session 16 — QR Dine-In Vertical Slice

**Objective**
Table ordering end-to-end: seeded `tables` rows, public token verification endpoint, a `/dine` entry that locks the cart to that table, dine-in checkout (no address/schedule), dine-in KOT with `table_number`, `ready→served` completion, and a QR generation script producing printable PNGs.

**Why This Session Exists**
§21 #6 — trivially layered on a proven pipeline. Only now is it cheap, because payment, KOT, tracking, and state machine all exist.

**Pre-Session Prerequisites (manual, by you)**
- Confirm final table count with the owner (default 18). Run migration 007.

**Scope**
- Migration `007_seed_tables.sql`: idempotent insert of tables 1..18 (`label 'Table N'`, default-generated `qr_token`); outdoor 16–18 labeled “Outdoor N”.
- API: `GET /api/tables/verify?token=` (public) → `{table_id, table_number, label}` or 404; (rate limiting arrives S18 — note).
- Web: `/dine` reads `?table=`, verifies, on success stores `{order_type:'dine_in', table_id}` in cart + persistent “Ordering for Table N” banner, renders the menu (reuse components); invalid/missing token → friendly error.
- `/cart` dine-in path: enabled segmented control auto-locked when table_id present; hides AddressForm + SchedulePicker (ASAP implied); pay flow identical.
- Stepper dine-in variant already exists (S11); ensure `served` reachable: dev route allows `ready→served` (and S19 admin later).
- KOT: pushKot already branches on order_type (S12) — verify table_number flows.
- `scripts/generate-qr.js`: dependency `qrcode`; reads tables via service client; writes `qr-output/table-<n>.png` encoding `FRONTEND_URL/dine?table=<qr_token>` + a `manifest.csv` (table_number, url) for print vendor.

**Out of Scope**
- No call-waiter / request-bill buttons (post-launch backlog). No per-table sessions/multi-cart merging. No admin table CRUD.

**Files Expected**
```
apps/api/db/migrations/007_seed_tables.sql
apps/api/src/routes/tables.js
apps/web/src/app/dine/page.tsx
apps/web/src/app/cart/page.tsx           (dine-in branch)
apps/api/scripts/generate-qr.js
apps/api/src/__tests__/integration/tables.test.js
```

**Deliverables**
- Phone-scannable QR (local print or screen) → table-locked menu → paid dine-in order → KOT payload carries table → `served` reachable; PNGs ready for lamination.

**Manual Testing Checklist**
1. Run 007 → 18 rows, unique tokens. Verify endpoint: good token 200, garbage 404.
2. `node scripts/generate-qr.js` → 18 PNGs + manifest; scan one with your phone (deployed URL) → /dine shows correct table banner.
3. Order from /dine: cart shows Table N, no address/schedule fields; pay (test) → webhook → KOT event payload includes table_number (check order_events / test).
4. Drive confirmed→preparing→ready→served via dev route → stepper completes on dine-in labels.
5. Tamper token mid-session (edit localStorage table_id) → order creation 422 (schema/table existence) — verify server rejects unknown table_id.
6. Delivery flow regression: unchanged.

**Failure Conditions**
- Order accepted with nonexistent table_id. Address demanded for dine-in. QR URLs hardcode localhost.

**Acceptance Criteria**
- [ ] Scan→order→served loop complete on the deployed stack.
- [ ] Server-side table validation (not trusting client banner).
- [ ] Printable assets generated with correct production URLs.

**Git Commit Message**
```
feat(dinein): qr table verification, table-locked checkout, dine-in kot + served flow, qr asset generator
```

**Claude Context Update**
```markdown
### Session 16 complete — QR dine-in
- tables seeded (1–15 indoor, 16–18 outdoor); /dine?table=<qr_token> verifies via
  GET /api/tables/verify and locks cart {order_type:'dine_in', table_id}.
- Dine-in checkout: no address/schedule; same payment+webhook+KOT pipeline; table_number on
  KOT verified. ready→served completes the dine-in stepper.
- scripts/generate-qr.js outputs print-ready PNGs + manifest.csv using FRONTEND_URL.
- Backlog (explicitly deferred): call-waiter / request-bill buttons.
```

**Claude Code Prompt**
```
You are in the YumYumTree monorepo. Architecture §6 (tables), §19 (/dine), §20 (QR URL
format), §17 (sendDineInOrder) authoritative. Pipeline from S7–S13 must be reused, not forked.

Build:
1. apps/api/db/migrations/007_seed_tables.sql — idempotent: insert table_number 1..18
   (label 'Table N'; 16–18 'Outdoor N') ON CONFLICT (table_number) DO NOTHING (qr_token via
   column default).
2. apps/api/src/routes/tables.js — GET '/verify' ?token= → select id,table_number,label by
   qr_token; 404 {code:'INVALID_TABLE'} otherwise. Mount /api/tables. Add a TODO(S18) rate-
   limit comment.
3. Server-side guard: in services/orders.createOrder, when order_type==='dine_in' verify
   table_id exists (single select) else 422 {code:'INVALID_TABLE'} — never trust the client.
4. apps/web/src/app/dine/page.tsx — read searchParams.table; verify via api; success: set
   cart order_type='dine_in', table_id, show sticky banner 'Ordering for {label}', render the
   existing menu components; failure: error card with link to '/'.
5. /cart dine-in branch: when table_id set, segmented control locked to Dine-in (delivery
   disabled w/ hint 'clear table to order delivery' + a Clear-table action resetting to
   delivery); hide AddressForm + SchedulePicker; payload includes table_id, omits address/
   scheduled_at.
6. apps/api/scripts/generate-qr.js — dep 'qrcode'; for each table render PNG of
   `${process.env.FRONTEND_URL}/dine?table=${qr_token}` at 1024px into ./qr-output/ +
   manifest.csv (table_number,label,url). Refuse to run if FRONTEND_URL looks like localhost
   unless --allow-local flag passed.
7. Tests: tables verify 200/404; createOrder dine_in with bogus table_id → 422.

Constraints: no waiter/bill buttons; no admin; do not duplicate menu/cart components.
Definition of done: full scan→served loop demonstrated; delivery regression untouched;
tests green.
```

---

# PHASE H — LOYALTY

---

## Session 17 — Loyalty: Award, Reserve-on-Redeem, Restore, Profile  [L]

**Objective**
The points lifecycle done correctly under failure: idempotent award on completion (1 pt / ₹100), **reserve-at-creation** redemption (₹1/pt) inside the order RPC, automatic restore when reserved orders die (expired / payment_failed / cancelled-unpaid), customer loyalty API, cart redemption widget, and a `/profile` page (balance, history, order list with reorder).

**Why This Session Exists**
§21 phase 4 feature, deliberately after the lifecycle is trustworthy — because every loyalty bug is a money bug. The ledger design (one row per order carrying both earned and redeemed) is locked here.

**Pre-Session Prerequisites (manual, by you)**
- Run migration 008.

**Scope**
- Migration `008_loyalty.sql`:
  - `create_order_with_items` **v2** (CREATE OR REPLACE): new `p_points_redeem int`; inside the same transaction: lock customer row `FOR UPDATE`, validate `loyalty_points >= p_points_redeem` (else `RAISE EXCEPTION 'INSUFFICIENT_POINTS'`), decrement balance, insert `loyalty_transactions {order_id, points_redeemed}` (the order’s single ledger row), `discount = p_points_redeem`, `total = subtotal - discount`. Zero-points path unchanged.
  - `award_loyalty(p_order_id)`: only when order status ∈ (delivered, served); points = `floor(total/100)`; upsert ledger row `ON CONFLICT (order_id) DO UPDATE SET points_earned = EXCLUDED.points_earned` **only if currently 0** (idempotent); increment customer balance only on first award (guard via returning/row check).
  - `restore_loyalty(p_order_id)`: if ledger row has `points_redeemed > 0` and order status ∈ (expired, payment_failed, cancelled) → set `points_redeemed = 0`, refund balance, event `loyalty_restored`; idempotent.
- Backend: `loyalty.award` job real (calls award RPC + event `loyalty_awarded {points}`); enqueue `loyalty.award` at the two completion points (delivery webhook DELIVERED handler; served transition path — dev/admin route hook → simplest: after any successful transition to delivered/served in route/webhook code, `boss.send('loyalty.award')`); restore hooks: expire cron, payment.failed webhook branch, customer cancel (unpaid) → call restore RPC + event. Remove the S7 `LOYALTY_NOT_AVAILABLE` guard; pass `loyalty_points_to_redeem` through service → RPC; map `INSUFFICIENT_POINTS` → 422. `GET /api/loyalty/me` (auth) → `{balance, history[]}` (join ledger+orders). `GET /api/orders` (auth) own orders paginated (limit/offset, newest first) — powers profile.
- Web: `LoyaltyWidget` in /cart (fetch balance; numeric input/slider capped at min(balance, floor(subtotal)); live total preview; server remains authority); `/profile` (protected): balance card, points history, order list with status badges + Reorder (re-adds available items via current menu fetch, toasts removed/changed items).
- Tests: SQL-level (run via service client in integration tests): insufficient points rejects atomically (balance unchanged); double award no double credit; restore idempotent; award-after-restore on a revived edge documented as impossible (terminal states).

**Out of Scope**
- No promo codes, tiers, expiring points, or referral. No admin loyalty editing (S19 may read).

**Files Expected**
```
apps/api/db/migrations/008_loyalty.sql
apps/api/src/queue/jobs/awardLoyalty.js     (real)
apps/api/src/services/orders.js             (redeem passthrough, list)
apps/api/src/routes/loyalty.js              (GET /api/loyalty/me)
apps/api/src/routes/orders.js               (GET / list, award/restore hooks)
apps/api/src/routes/delivery.js             (award enqueue on DELIVERED)
apps/web/src/components/LoyaltyWidget.tsx
apps/web/src/app/profile/page.tsx
apps/api/src/__tests__/integration/loyalty.test.js
```

**Deliverables**
- Earn→see→redeem→(kill order)→restored, fully observable in ledger + events.

**Manual Testing Checklist**
1. Complete a ₹450 delivery order → ledger row `points_earned=4`; balance +4; replay DELIVERED webhook → still 4 (idempotent).
2. /cart shows balance 4; redeem 3 on a ₹300 order → server amount ₹297 (Razorpay paise matches); pay → ledger row for new order `points_redeemed=3`; balance 1.
3. New order redeeming 2, abandon → backdate → expire → `loyalty_restored`, balance back; ledger row shows redeemed 0.
4. Attempt redeem 999 → 422 INSUFFICIENT_POINTS; balance untouched (verify after a parallel double-submit attempt too — FOR UPDATE holds).
5. /profile: balance, history rows (earn + redeem + restore), order list; Reorder rebuilds cart, flags an item you disabled in fixtures.
6. `npm test` green.

**Failure Conditions**
- Any path where balance and ledger disagree. Double award. Redeemed points lost on expiry. Client-computed discount trusted.

**Acceptance Criteria**
- [ ] Reserve/award/restore all idempotent and atomic (DB-proven).
- [ ] ₹1-per-point discount only ever computed in the RPC.
- [ ] Profile reflects ledger truth; reorder degrades gracefully.

**Git Commit Message**
```
feat(loyalty): atomic reserve-on-redeem, idempotent award/restore RPCs, loyalty API, cart widget, profile
```

**Claude Context Update**
```markdown
### Session 17 complete — Loyalty
- Ledger: ONE loyalty_transactions row per order (points_earned + points_redeemed columns).
- Redemption is RESERVED at creation inside create_order_with_items v2 (FOR UPDATE on
  customer, INSUFFICIENT_POINTS on shortfall, discount=points, ₹1/pt).
- award_loyalty on delivered/served (floor(total/100)), idempotent; enqueued from the two
  completion paths. restore_loyalty refunds reservations on expired/payment_failed/
  cancelled-unpaid; wired into expire cron, failed-payment branch, customer cancel.
- New: GET /api/loyalty/me, GET /api/orders (own, paginated); /profile + cart LoyaltyWidget.
- S7's LOYALTY_NOT_AVAILABLE guard removed.
```

**Claude Code Prompt**
```
You are in the YumYumTree monorepo. Architecture §6 (loyalty_transactions UNIQUE(order_id)),
§20 (1pt/₹100, ₹1/pt), §26 (atomicity) authoritative. The ledger is ONE row per order with
both earned and redeemed columns — implement exactly the reserve/award/restore semantics
in this roadmap's Session 17 scope, including FOR UPDATE customer locking, idempotent award
via conditional upsert, and idempotent restore.

Deliver: migration 008 (RPC v2 + award_loyalty + restore_loyalty), real awardLoyalty job,
enqueue hooks at both completion paths (delivery webhook DELIVERED; served transitions),
restore hooks (expire cron, payment.failed branch, unpaid customer cancel), removal of the
S7 loyalty guard with passthrough of loyalty_points_to_redeem → RPC and INSUFFICIENT_POINTS
→ 422, GET /api/loyalty/me, GET /api/orders (auth, paginated own orders), LoyaltyWidget in
/cart (cap min(balance, floor(subtotal)); preview only — server total is authority), and
/profile (balance, history, orders with Reorder that revalidates items against current menu).

Tests (integration with service client): insufficient-points atomic rejection, double-award
idempotency, restore idempotency, redeem→expire→restore balance round-trip.

Constraints: no promos/tiers/expiry; no admin mutation endpoints; discounts never computed
client-side.
Definition of done: manual checklist 1–5 reproducible; npm test green.
```

---

# PHASE I — ADMIN & SECURITY

---

## Session 18 — Security Layer: Admin Auth + TOTP + Rate Limiting + Audit

**Objective**
Owner-grade access control before any operational power exists: bcrypt-verified admin login with mandatory-when-configured TOTP, a separate 8-hour admin JWT, the `admin_audit_log` table + helper, §28 rate limiting across login/orders/webhooks/whatsapp/admin, and a credential-bootstrap script.

**Why This Session Exists**
S19’s endpoints move money and expose PII (§32). Auth, throttling, and auditing must exist **before** those endpoints, not after.

**Pre-Session Prerequisites (manual, by you)**
- Run migration 009. Run the credential script; place `ADMIN_EMAIL`, `ADMIN_PASSWORD_HASH`, `ADMIN_JWT_SECRET`, `ADMIN_TOTP_SECRET` into Railway/.env; scan the printed QR with an authenticator app.

**Scope**
- Migration `009_admin_audit.sql` per §32 (`admin_audit_log`).
- `scripts/generate-admin-credentials.js`: prompts/args for email+password → prints bcrypt hash (cost 12), random `ADMIN_JWT_SECRET`, speakeasy TOTP secret + otpauth URL + terminal QR (qrcode lib). Never writes files.
- `routes/adminAuth.js`: `POST /admin/auth/login {email,password}` → constant-time-ish bcrypt compare vs env; if `ADMIN_TOTP_SECRET` set → `{requires_totp:true, temp_token}` (2-min JWT, purpose-claimed) else issue admin JWT; `POST /admin/auth/totp {temp_token, code}` → speakeasy verify (window 1) → admin JWT (8h, `role:'admin'`, signed with ADMIN_JWT_SECRET). Failed attempts → audit rows `login_failed`.
- `middleware/adminAuth.js` (§32) + `lib/audit.js audit(req, action, target_id, payload)` capturing `req.ip`.
- `middleware/rateLimiter.js` per §28 verbatim numbers; mounted per §28 ordering (webhook limiters on raw mounts, login/order/admin groups); `/api/tables/verify` added to a public 60/min limiter (S16 TODO resolved).
- Tests: 6th login attempt 429; bad TOTP 401; adminAuth rejects customer Supabase tokens; audit rows written on login success/failure.

**Out of Scope**
- No admin business endpoints (S19). No admin UI (S20). No IP allowlist (optional §32 — backlog note). No multi-admin.

**Files Expected**
```
apps/api/db/migrations/009_admin_audit.sql
apps/api/scripts/generate-admin-credentials.js
apps/api/src/routes/adminAuth.js
apps/api/src/middleware/adminAuth.js
apps/api/src/lib/audit.js
apps/api/src/middleware/rateLimiter.js
apps/api/src/app.js                       (limiter mounts + /admin/auth)
apps/api/src/__tests__/integration/adminAuth.test.js
```

**Deliverables**
- You can mint an admin JWT via password+TOTP; brute force is throttled; every auth event audited.

**Manual Testing Checklist**
1. Script → envs set → login with password → requires_totp → app code → JWT returned; decode shows role admin, 8h exp.
2. Wrong password ×5 → audit rows; ×6 → 429 for 15 min.
3. Wrong/old TOTP → 401; reused temp_token after success → rejected.
4. Hit a placeholder admin-protected probe (temporary GET /admin/ping in this session) with customer token → 401; with admin JWT → 200 + nothing audited (read).
5. Burst /api/orders 21× in a minute → 429 on 21st; webhooks limiter sane via simulator loop.
6. `npm test` green.

**Failure Conditions**
- Admin JWT verifiable by customer secret or vice versa. TOTP optional when secret configured. Limits diverge from §28.

**Acceptance Criteria**
- [ ] Password+TOTP → 8h admin JWT, separate secret, role claim enforced.
- [ ] §28 limiter matrix live on the exact route groups.
- [ ] Audit trail for every auth success/failure with IP.

**Git Commit Message**
```
feat(security): admin login with totp, separate admin jwt, audit log, full rate limiting per spec
```

**Claude Context Update**
```markdown
### Session 18 complete — Security layer
- Admin auth: env-credentialed single admin; bcrypt + mandatory TOTP (speakeasy) when
  ADMIN_TOTP_SECRET present; 8h JWT signed by ADMIN_JWT_SECRET (role:'admin').
- admin_audit_log live; lib/audit.js helper records action/target/payload/ip.
- Rate limits per §28 mounted: login 5/15min, orders 20/min, payments-webhook 100/min,
  whatsapp 200/min, admin 60/min, tables/verify 60/min.
- Backlog noted: optional admin IP allowlist (§32).
```

**Claude Code Prompt**
```
You are in apps/api of YumYumTree. Architecture §28 (exact limiter numbers/mounting) and §32
(admin auth, audit, TOTP) are authoritative.

Build: migration 009 (admin_audit_log per §32); scripts/generate-admin-credentials.js
(bcryptjs cost 12, crypto-random ADMIN_JWT_SECRET, speakeasy.generateSecret, print otpauth
URL + qrcode.toString terminal QR; print-only); routes/adminAuth.js implementing the
two-step login from this session's scope (temp_token = 2-min JWT with purpose:'totp';
speakeasy.totp.verify window 1; audit login_success/login_failed/totp_failed);
middleware/adminAuth.js verifying Bearer with ADMIN_JWT_SECRET and role==='admin';
lib/audit.js; middleware/rateLimiter.js with §28 limiters verbatim; mount order in app.js:
raw webhook mounts get webhookLimiter/whatsappLimiter placeholders correctly BEFORE json,
then loginLimiter on /admin/auth, orderLimiter on /api/orders, adminLimiter on /admin,
public 60/min on /api/tables/verify. Add temporary GET /admin/ping behind adminAuth (removed
in S19). Deps: bcryptjs, jsonwebtoken, speakeasy, qrcode, express-rate-limit. Config: new
admin vars required only when NODE_ENV==='production' (warn otherwise).

Tests: 429 on 6th login; TOTP wrong 401; customer token on /admin/ping 401; audit rows
asserted.

Constraints: no admin business routes, no UI, single admin only, no IP allowlist.
Definition of done: manual two-step login works locally with a real authenticator; tests green.
```

---

## Session 19 — Admin Operations API  [L]

**Objective**
Everything the owner’s dashboard needs, audited end-to-end: order listing/detail with the event timeline, revenue + customer aggregates, system health (DLQ/outbox/sync/webhook/orphan signals), one-click KOT/delivery retries, reasoned force-transitions, and the §30 manual refund. The dev transition route dies here.

**Why This Session Exists**
Operational tooling (§16, §21 #7) on top of real lifecycle data — and the prerequisite for S20’s UI being purely presentational.

**Pre-Session Prerequisites (manual, by you)**
- Admin JWT mintable (S18).

**Scope** (all under `adminAuth` + `adminLimiter`; every mutation calls `audit()`)
- `GET /admin/orders` — pagination (limit≤100/offset) + filters status/order_type/channel/date-range; returns rows + total.
- `GET /admin/orders/:id` — order + items + full `order_events` timeline (asc).
- `GET /admin/revenue` — `{today, week, month, by_day:[{date, revenue, orders}] (30d)}` counting only revenue-real statuses (placed→delivered/served; exclude payment_failed/expired/pending; cancelled-paid included with flag) — document the rule in code.
- `GET /admin/customers` — list + order_count + total_spent + loyalty_points (paginated).
- `GET /admin/system-health` — `{outbox_unprocessed, dlq: getFailedCounts(), last_menu_sync, webhook_failure_events_last_hour, orphan_payments_open, kot_failed_open, dispatch_failed_open}` (opens = flagged events lacking a follow-up resolution event).
- `POST /admin/orders/:id/retry-kot` / `retry-delivery` — §16 verbatim (boss.send + event + audit).
- `POST /admin/orders/:id/transition` — `validate(AdminTransitionSchema)`; state machine with actor `admin` + reason; audit.
- `POST /admin/payments/:paymentId/refund` — §30 verbatim (intent event → razorpay refund → completion event → audit); also auto-append resolution to any matching `refund_required_manual`.
- Remove `routes/dev.js` + ping; admin transition supersedes.
- Tests: foreign/none token 401s across the board; retry endpoints enqueue (mock boss) + audit; transition invalid → 422; refund happy-path with mocked razorpay writes both events.

**Out of Scope**
- No UI. No menu editing (sync-only per §20). No customer messaging. No exports.

**Files Expected**
```
apps/api/src/routes/admin.js            (+ split files if cleaner: adminOrders/adminStats/adminOps)
apps/api/src/services/adminStats.js
apps/api/src/app.js                     (mount /admin/*, remove dev)
apps/api/src/__tests__/integration/admin.test.js
```

**Deliverables**
- Postman-driven operations: find a stuck order, read its timeline, retry KOT, force a state with reason, issue a test-mode refund — all leaving audit + event trails.

**Manual Testing Checklist**
1. List + filters return sane data against your accumulated local orders; pagination totals correct.
2. Order detail timeline shows the full life story incl. failures.
3. Revenue numbers hand-verified against 3 known orders; by_day length 30.
4. Break KOT (MOCK_PETPOOJA_FAIL) on a payment → kot_failed → system-health `kot_failed_open ≥1` + DLQ count → unset flag → retry-kot → kot_sent → health open-count drops.
5. Force transition with reason → event payload carries reason + actor admin; invalid jump 422.
6. Refund a paid test order partially → Razorpay test dashboard shows refund; both events + audit row exist; linked refund_required_manual marked resolved.
7. /dev/* gone (404). `npm test` green.

**Failure Conditions**
- Any mutation without an audit row. Refund without prior intent event. Revenue counts dead orders. Dev route survives.

**Acceptance Criteria**
- [ ] All eight read/write capabilities behave per spec with audit coverage.
- [ ] System-health numbers actionable and consistent with DLQ reality.
- [ ] §30 refund ordering (intent→execute→complete) enforced.

**Git Commit Message**
```
feat(admin): operations api — orders/timeline, revenue, customers, system health, retries, transitions, manual refunds
```

**Claude Context Update**
```markdown
### Session 19 complete — Admin API
- /admin/* live under adminAuth+limiter: orders(list/detail+timeline), revenue (rule: only
  placed..delivered/served count; cancelled-paid flagged), customers, system-health
  (outbox, DLQ, sync age, webhook failures 1h, OPEN orphan/kot/dispatch flags).
- Ops: retry-kot, retry-delivery, force transition (reason mandatory), manual refund per §30
  (intent→refund→complete; resolves refund_required_manual). EVERY mutation audited.
- Dev transition route removed — admin transition is the only manual lever now.
```

**Claude Code Prompt**
```
You are in apps/api of YumYumTree. Architecture §16 (retry endpoints verbatim), §30 (manual
refund verbatim), §32 (audit duty) authoritative. All routes behind adminAuth + adminLimiter;
every mutating route MUST call audit(req, action, target_id, payload).

Implement the eight capabilities exactly as scoped in Session 19 of the roadmap, including:
filterable paginated orders, detail with order_events asc, revenue with the documented
status-inclusion rule and 30-day by_day series, customers aggregate, system-health composing
outbox count + queue/dlq.getFailedCounts() + last menu_sync_log + count of
webhook_signature_failed/payment_amount_mismatch events in the last hour + OPEN flag counts
(orphan_payment_detected / kot_failed final / delivery_dispatch_failed final without a
matching *_resolved or successful follow-up event — implement a pragmatic open-flag query
and comment its definition), retry-kot/retry-delivery via boss.send with isRetry:true +
events, force transition via validate(AdminTransitionSchema) + state machine actor 'admin',
and refund per §30 (paise conversion; notes initiated_by from admin token; afterwards insert
'refund_required_manual_resolved' event referencing the payment). Delete routes/dev.js and
the S18 ping. Tests: authz wall, retry enqueues+audits (mock boss), invalid transition 422,
refund event ordering with mocked razorpay.

Constraints: no UI, no menu mutation, no exports, no notification sending.
Definition of done: manual checklist 1–7 reproducible; npm test green.
```

---

## Session 20 — Admin Dashboard Frontend  [L]

**Objective**
The owner’s cockpit at `/admin`: TOTP-aware login, stat cards, a 10s-polling live orders board with filters and a detail drawer (timeline + retry/transition/refund actions), the System Health card with one-click retries, a 30-day revenue chart, and the customers table.

**Why This Session Exists**
§21 #7 closes the operational loop: every S19 capability becomes a button the owner can actually use during service hours.

**Pre-Session Prerequisites (manual, by you)**
- Admin creds working against the deployed API.

**Scope**
- `src/lib/adminApi.ts`: separate token store (`yyt-admin-jwt`, memory+localStorage), 401 → admin login redirect; never mixes with Supabase session.
- `/admin/login`: password step → conditional TOTP step → dashboard.
- `AdminGuard` layout for `/admin/*`.
- Dashboard `/admin`: stat cards (today orders/revenue, week, month) from /admin/revenue; SystemHealth card (badges for outbox/dlq/open flags; red when nonzero; Retry buttons per failed order via a stuck-orders list derived from open flags → calls retry endpoints); OrdersBoard: filters (status/type/date), 10s polling (admin JWT can’t use RLS Realtime — comment why), row click → Drawer: items, totals, channel, **timeline** (event list w/ actor + payload peek), actions: Retry KOT / Retry delivery (contextual), Force transition (modal: allowed next-states from the §7 map + mandatory reason), Refund (modal: amount default full, reason; double-confirm).
- `/admin/revenue` section or tab: recharts 30-day bar (dep added to web).
- `/admin/customers`: paginated table.
- Mobile-usable (owner’s phone): board collapses to cards at <640px.

**Out of Scope**
- No menu management, no exports, no push notifications, no multi-admin.

**Files Expected**
```
apps/web/src/lib/adminApi.ts
apps/web/src/app/admin/login/page.tsx
apps/web/src/app/admin/layout.tsx          (AdminGuard)
apps/web/src/app/admin/page.tsx            (stats + health + orders board)
apps/web/src/components/admin/*.tsx        (StatCards, SystemHealth, OrdersBoard,
                                            OrderDrawer, TransitionModal, RefundModal,
                                            RevenueChart, CustomersTable)
```

**Deliverables**
- Owner can run a service shift from a phone: watch orders land, unstick a KOT, advance a state with reason, refund a complaint — all without you.

**Manual Testing Checklist**
1. Login incl. TOTP on the deployed stack; refresh keeps session; logout clears only admin token (customer session unaffected in another tab).
2. Place a live test order in another browser → appears on the board within 10s; drawer timeline matches order_events.
3. Break KOT → health card reddens with count → drawer Retry KOT → green within a poll cycle.
4. Force transition preparing→ready via modal (reason required; empty reason blocked) → customer /track updates live.
5. Refund modal partial ₹50 on a paid order → success toast → timeline shows intent+complete.
6. Revenue chart matches /admin/revenue numbers; customers table paginates.
7. 375px width: board usable as cards; `npm run build` green.

**Failure Conditions**
- Admin token sent to non-admin endpoints or vice versa. Actions without confirmation. Timeline truncates failures.

**Acceptance Criteria**
- [ ] Every S19 capability reachable through UI with confirmations + reasons where required.
- [ ] Health card reflects and resolves real DLQ situations.
- [ ] Phone-usable; build green.

**Git Commit Message**
```
feat(admin-ui): full owner dashboard — live board, timeline drawer with ops actions, health card, revenue, customers
```

**Claude Context Update**
```markdown
### Session 20 complete — Admin dashboard
- /admin live: TOTP login, AdminGuard, stat cards, SystemHealth (open flags + DLQ with
  one-click retries), 10s-polling OrdersBoard + filters, OrderDrawer with full event
  timeline and ops actions (retry KOT/delivery, reasoned force-transition from the §7 map,
  double-confirmed refunds), 30-day recharts revenue, customers table. Mobile-first.
- Admin JWT isolated in lib/adminApi.ts (yyt-admin-jwt) — never mixed with Supabase auth.
- Owner can operate a full service shift without developer involvement.
```

**Claude Code Prompt**
```
You are in apps/web of YumYumTree. Backend contracts are the Session 19 admin API. Admin
auth: POST /admin/auth/login → {requires_totp,temp_token}|{token}; POST /admin/auth/totp →
{token}; JWT 8h.

Build the dashboard exactly as scoped in Session 20 of the roadmap: adminApi wrapper with
isolated token storage + 401 redirect; two-step login; AdminGuard layout; dashboard
composing StatCards, SystemHealth (red badges when outbox/dlq/open-flags nonzero; stuck
list rows expose Retry buttons calling retry endpoints), OrdersBoard (status/type/date
filters, 10s polling — include a code comment explaining admin JWT cannot use RLS Realtime),
OrderDrawer (items, totals, channel badge, chronological event timeline showing event/actor/
key payload fields incl. failures, contextual Retry KOT / Retry delivery, TransitionModal
deriving allowed targets from a local copy of the §7 transition map with mandatory reason,
RefundModal with amount default=total and double confirm), RevenueChart (add recharts; 30-day
bars), CustomersTable (paginated). Tailwind, mobile-first (<640px board→cards). TS strict.

Constraints: no menu editing, no exports, no Realtime for admin, no new state libs.
Definition of done: manual checklist 1–7 on the deployed stack; npm run build green.
```

---

# PHASE J — REAL INTEGRATIONS (EXTERNALLY BLOCKED — SLOT IN WHEN UNBLOCKED)

---

## Session 21 — Real PetPooja Integration  [BLOCKED: API credentials]

**Objective**
Swap the mock for the real PetPooja client behind `PETPOOJA_MODE=live`: real menu sync verified against the fixture contract, real KOT push printing in the actual kitchen, and (if their account supports it) the order-status callback replacing the S12 auto-confirm assumption.

**Why This Session Exists**
The entire system was built against a mock that mirrors PetPooja's documented shape. This session is deliberately small: verify the real world matches the contract, adapt mappings where it doesn't, flip the flag.

**Pre-Session Prerequisites (manual, by you)**
- PetPooja has enabled API access; you hold app-key, access-token, app-secret, restaurant-id (collected via the Info Collection Form).
- You have read their actual docs/Postman collection in a browser (Apiary requires JS — cannot be fetched programmatically).
- Owner informed: a few test KOTs will print in the kitchen at an agreed quiet hour.
- Set all four `PETPOOJA_*` env vars locally (and Railway later), keep `PETPOOJA_MODE=mock` until verification passes.

**Scope**
- `services/petpooja.js` live mode: axios client with base URL + §17 auth headers (`app-key`, `access-token`), 10s timeout, typed error wrapping `{code:'PETPOOJA_HTTP', status, body}`; implement live `getCategories`, `getItems`, `getRestaurantStatus`, `sendOrder`, `sendDineInOrder` mapping real request/response fields to the internal shapes the rest of the system already consumes (the mock fixtures define that internal contract — adapters live ONLY inside this file).
- `scripts/verify-petpooja-mapping.js`: with live creds, fetch real categories/items/status, validate every field the sync + KOT paths consume (presence + type), print a PASS/FAIL diff report vs the fixture contract; exit non-zero on FAIL. **No DB writes.**
- Callback (only if their plan provides it): `POST /petpooja/callback` raw-mounted + token/secret check per their scheme, `processed_webhooks` dedupe (source `petpooja`), mapping accepted→`confirmed`, rejected→`rejected`, food-ready→`ready` via the state machine; when callback is live, gate the S12 auto-confirm behind `PETPOOJA_AUTOCONFIRM=false` (env, default true) instead of deleting it — fallback safety per §14.
- `DEPLOY.md` addendum: registering the callback URL with PetPooja support; staged rollout: verify script → staging sync → one live test KOT → flip Railway env.

**Out of Scope**
- No add-on syncing (manual table is permanent per §17/§25.2). No menu-write APIs. No retry-policy changes. No Shadowfax work.

**Files Expected**
```
apps/api/src/services/petpooja.js              (live implemented)
apps/api/scripts/verify-petpooja-mapping.js
apps/api/src/routes/petpoojaCallback.js        (if supported)
apps/api/src/app.js                            (conditional callback mount)
DEPLOY.md                                      (addendum)
```

**Deliverables**
- Real menu in Supabase via live sync; a real KOT printed in the kitchen from a test order; auto-confirm policy documented per callback availability.

**Manual Testing Checklist**
1. `node scripts/verify-petpooja-mapping.js` → PASS report (or a FAIL list you adapt mappings for, then PASS).
2. `PETPOOJA_MODE=live` locally → boot sync → Supabase rows match the real menu; spot-check 5 prices vs the PetPooja dashboard; `menu_sync_log` success row.
3. Change one item's price in PetPooja → within 15 min (or restart) DB + /api/menu reflect it.
4. Quiet-hour live test: pay a ₹1-class test order (test-mode Razorpay still fine — KOT push is independent of payment rails) → KOT physically prints; `petpooja_order_id` is a real id; kitchen confirms ticket contents (items, qty, table/address block).
5. If callback live: mark accepted in PetPooja → order `confirmed` via callback event (auto-confirm flag off); duplicate callback → deduped.
6. Failure drill: temporarily wrong access-token → sync writes failed `menu_sync_log`, boot survives, Sentry captures; KOT job retries then DLQ per §9 — restore token, admin Retry KOT succeeds.
7. Flip Railway env; repeat 2–4 on deployed stack.

**Failure Conditions**
- Adapter logic leaking outside `petpooja.js`. Live mode enabled before the verify script passes. Auto-confirm removed (not flag-gated) while callback unproven. Real KOT test skipped.

**Acceptance Criteria**
- [ ] Verify script PASS against live data.
- [ ] Live sync + live KOT proven end-to-end (photo of the printed KOT in your notes).
- [ ] Mock mode still works by flipping one env (rollback path intact).
- [ ] Callback (if any) deduped + state-machine routed; otherwise auto-confirm assumption explicitly retained and documented.

**Git Commit Message**
```
feat(petpooja): live client behind mode flag, mapping verification script, optional status callback
```

**Claude Context Update**
```markdown
### Session 21 complete — PetPooja LIVE
- PETPOOJA_MODE=live in production; adapters isolated in services/petpooja.js; fixtures
  remain the internal contract + mock rollback path.
- verify-petpooja-mapping.js is the mandatory gate before any live flip.
- Real KOT printing confirmed in-kitchen on <date>. petpooja_order_id real.
- Callback: <supported|not supported>. Auto-confirm flag PETPOOJA_AUTOCONFIRM=<true|false>.
- Add-ons remain manual in menu_addons (API limitation, permanent).
```

**Claude Code Prompt**
```
You are in apps/api of YumYumTree. Architecture §17 and §25(2,9) authoritative. The mock
fixtures in src/mocks/petpooja/ define the INTERNAL contract — live responses must be
adapted to that shape inside services/petpooja.js only. I will paste the real PetPooja
request/response examples from their docs below this prompt; treat those as the external
contract. [PASTE REAL DOC EXCERPTS HERE BEFORE RUNNING]

Build: live mode in services/petpooja.js (axios instance, base URL from docs, headers
app-key/access-token, 10s timeout, typed PETPOOJA_HTTP errors) for getCategories, getItems,
getRestaurantStatus, sendOrder, sendDineInOrder with field adapters to the internal shapes;
scripts/verify-petpooja-mapping.js performing read-only live fetches and printing a field-by-
field PASS/FAIL contract report (non-zero exit on FAIL, no DB writes); if the pasted docs
include an order-status callback: routes/petpoojaCallback.js (raw mount before json, their
auth scheme, processed_webhooks dedupe source 'petpooja', accepted→confirmed/
rejected→rejected/ready→ready via the state machine) and gate S12's auto-confirm behind new
env PETPOOJA_AUTOCONFIRM (default 'true'); DEPLOY.md addendum for callback registration and
the staged rollout (verify → staging sync → quiet-hour KOT → env flip).

Constraints: zero changes outside petpooja.js/new callback/script/docs; mock mode must keep
working; no add-on syncing; do not weaken retries.
Definition of done: verify script PASS, live sync correct, real KOT printed, rollback via
env flip demonstrated.
```

---

## Session 22 — Real Shadowfax Integration  [BLOCKED: onboarding]

**Objective**
Replace the delivery mock with Shadowfax's real API: sandbox-first `createDelivery`, pre-dispatch serviceability check (their answer supersedes our haversine), real webhook auth + status vocabulary mapped into the existing handler, and a verified manual-fallback drill.

**Why This Session Exists**
Same contract-swap pattern as S21 — the dispatch job, webhook dedupe, transitions, tracking UI, and admin retries all exist; only the client and the webhook's auth/status dialect change.

**Pre-Session Prerequisites (manual, by you)**
- Shadowfax onboarding complete: client code + API key (+ sandbox credentials) in hand; their actual API docs read; webhook URL `<railway>/delivery/webhook` registered with them (or self-serve configured).
- Exact pickup GPS confirmed (restaurant entrance pin).
- Owner briefed: 1–2 real test deliveries to a nearby address will be booked (small real cost ₹35–65 each).

**Scope**
- `services/shadowfax.js` live mode: axios + their auth scheme; `checkServiceability(drop)` (if offered) and `createDelivery` mapped from internal order shape to their payload (pickup env coords, drop from `delivery_address`, items summary, `cod_amount: 0` always per §11/§20); typed `SHADOWFAX_HTTP` errors; `SHADOWFAX_MODE=sandbox|live|mock` tri-state.
- `dispatchDelivery` job: call serviceability first when available → not serviceable → event `delivery_not_serviceable` + final-fail (admin alert path) without burning retries.
- `routes/delivery.js`: replace the mock token check with their real webhook auth (HMAC/token per docs) behind `SHADOWFAX_MODE!=='mock'`, keep mock token path for mock mode; extend the status map with their real vocabulary (rider statuses → ALLOCATED/DELIVERED/CANCELLED equivalents + intermediate statuses logged as events only); simulator script gains `--dialect real`.
- Fallback drill procedure documented in `DEPLOY.md`: kill-switch test (`SHADOWFAX_MODE=mock` flip), and the §14 manual path (dispatch_failed → admin sees alert → staff books own rider → admin force-transitions ready→dispatched with reason `manual_rider`).

**Out of Scope**
- No Porter integration (alert-only fallback stands, §14). No rider-location map UI. No COD ever. No pricing/serviceability caching.

**Files Expected**
```
apps/api/src/services/shadowfax.js             (live + sandbox)
apps/api/src/queue/jobs/dispatchDelivery.js    (serviceability gate)
apps/api/src/routes/delivery.js                (real auth + status dialect)
apps/api/scripts/simulate-shadowfax-webhook.js (--dialect real)
DEPLOY.md                                      (fallback drill + webhook registration)
```

**Deliverables**
- A real rider picks up a real test order and their webhooks drive the existing stepper to `delivered` untouched.

**Manual Testing Checklist**
1. Sandbox: dispatch a test order → sandbox task id stored; sandbox status pushes (or simulator `--dialect real`) walk ready→dispatched→delivered.
2. Serviceability: drop address ~15km out → `delivery_not_serviceable` event + admin alert, no retry burn.
3. Live small-radius test ×1–2: pay → KOT → ready → real rider allocated → /track shows Out for delivery from THEIR webhook (verify `processed_webhooks` source rows) → delivered on handoff.
4. Webhook auth: forged request without their signature/token → 401; duplicate real webhook → deduped.
5. Fallback drill: `MOCK_SHADOWFAX_FAIL`-style live outage simulation (wrong key for one run) → dispatch_failed final → admin health shows it → manual rider procedure executed via force-transition with reason → audit trail complete.
6. Rollback: env back to mock → simulators still drive the loop (CI/dev unaffected).

**Failure Conditions**
- COD field anything but 0/prepaid. Real statuses 5xx the webhook. Serviceability failure consumes the retry budget. Mock mode broken by the live work.

**Acceptance Criteria**
- [ ] Real delivery completed end-to-end with their webhooks (screenshot/ids logged).
- [ ] Auth + dedupe verified against forged/duplicate requests.
- [ ] Manual fallback drill executed once for real and documented.
- [ ] Tri-state mode flips cleanly: mock / sandbox / live.

**Git Commit Message**
```
feat(shadowfax): live client with serviceability gate, real webhook auth/status mapping, fallback drill
```

**Claude Context Update**
```markdown
### Session 22 complete — Shadowfax LIVE
- SHADOWFAX_MODE tri-state (mock|sandbox|live); production on live. Real webhook auth +
  status dialect mapped into the existing handler; intermediates logged as events.
- Serviceability checked pre-dispatch when available — their verdict supersedes haversine;
  not-serviceable short-circuits to admin alert without retries.
- COD permanently 0/prepaid. Porter remains a manual fallback only (§14).
- Real test delivery completed on <date>; manual-rider drill rehearsed (force-transition
  reason 'manual_rider').
```

**Claude Code Prompt**
```
You are in apps/api of YumYumTree. Architecture §11, §13 (9–10), §14 (fallbacks), §20
(no COD) authoritative. I will paste Shadowfax's real API + webhook documentation excerpts
below. [PASTE REAL DOC EXCERPTS HERE BEFORE RUNNING]

Build: tri-state services/shadowfax.js (mock untouched; sandbox/live via their base URLs +
auth from the pasted docs) exposing checkServiceability (if documented) and createDelivery
adapted from internal order shape (cod_amount hardcoded 0); dispatchDelivery gains the
serviceability gate (not serviceable → 'delivery_not_serviceable' event + final-fail
without rethrow-retries); routes/delivery.js: when mode!=='mock' verify their real auth
(timing-safe) else keep mock token, translate their documented status names into the
existing ALLOCATED/DELIVERED/CANCELLED handling with unknown/intermediate statuses recorded
as order_events only (never 5xx); simulator --dialect real producing their payload shape;
DEPLOY.md addendum: webhook registration steps, mode-flip rollback, and the manual-rider
fallback drill script.

Constraints: existing transition logic, dedupe, retries, and mock mode must remain intact;
no Porter code; no map UI.
Definition of done: sandbox loop green, forged-auth 401, real-dialect simulator drives the
stepper, rollback to mock verified.
```

---

# PHASE K — WHATSAPP + GO-LIVE

---

## Session 23 — WhatsApp Plumbing (Verify / Receive / Send)  [BLOCKED: Meta approval]

**Objective**
Reliable Meta Cloud API transport with zero intelligence: GET verification handshake, signed+deduped inbound POST, a send service (text + interactive list/buttons), `whatsapp_sessions` persistence, and an echo mode proving the loop — the S24 brain plugs into this unchanged.

**Why This Session Exists**
Transport bugs (signature, dedupe, 24-hour window, template rules) must be isolated from conversation logic. §21 #8 starts here only because S15 gave us the public URL Meta requires.

**Pre-Session Prerequisites (manual, by you)**
- Facebook Business Manager + Meta app created; WhatsApp product added; dedicated number (never on WhatsApp before — §25.4) registered; `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_ACCESS_TOKEN` (permanent), `WHATSAPP_APP_SECRET`, and your chosen `WHATSAPP_VERIFY_TOKEN` in env.
- Webhook URL `<railway>/whatsapp/webhook` entered in Meta console (verification will hit it once this session's GET handler deploys); subscribe to `messages`.
- Your personal number added as a tester recipient (pre-approval sandbox rules).

**Scope**
- `routes/whatsapp.js`:
  - `GET /` — Meta handshake: `hub.mode==='subscribe' && hub.verify_token===env` → echo `hub.challenge` (200 plain text), else 403.
  - `POST /` — raw-mounted before json (third raw slot); validate `X-Hub-Signature-256` = HMAC-SHA256(raw, `WHATSAPP_APP_SECRET`) timing-safe → 403 on mismatch; parse; iterate `entry[].changes[].value.messages[]`; dedupe each via `processed_webhooks` (source `whatsapp`, event_id = message id, event_type = message type); upsert `whatsapp_sessions` by phone (`updated_at=now`); hand off to `whatsappBot.handleMessage` (this session: echo implementation); ignore non-message events (statuses) with debug log; **always 200 fast** (work is fire-and-forget after ack — log failures, Meta retries are dedupe-safe).
- `services/whatsapp.js`: Graph API v-current axios client; `sendText(to, body)`, `sendInteractiveList(to, {header, body, sections})` (≤10 rows/section per Meta), `sendButtons(to, body, buttons≤3)`; typed `WHATSAPP_HTTP` errors incl. surfacing Meta's error payloads (notably 24-hour-window 131047) as warnings, never crashes.
- `services/whatsappBot.js`: `handleMessage({session, message})` — `WHATSAPP_BOT_MODE=echo`: text → `Echo: <text>`; non-text → friendly "send text for now". Structure ready for S24 replacement.
- whatsappLimiter (S18) confirmed mounted on this path.
- Tests: GET verify good/bad token; POST bad signature 403; duplicate message id processed once (mock bot counts calls); echo path invokes sendText (mocked axios).

**Out of Scope**
- No NLU/Claude, no menus, no orders, no payment links (S24). No outbound templates/marketing. No notify.statusChanged upgrade (stays a stub until a deliberate post-launch decision — messaging customers proactively has Meta policy + cost implications; record as backlog).

**Files Expected**
```
apps/api/src/routes/whatsapp.js
apps/api/src/services/whatsapp.js
apps/api/src/services/whatsappBot.js        (echo)
apps/api/src/app.js                         (raw mount + limiter)
apps/api/src/__tests__/integration/whatsappWebhook.test.js
```

**Deliverables**
- From your phone: message the business number → instant echo reply; sessions row exists; replays deduped.

**Manual Testing Checklist**
1. Deploy → Meta console "Verify and save" succeeds (GET handshake) — screenshot.
2. Send "hello" from your tester number → `Echo: hello` arrives; `whatsapp_sessions` row with your phone; `processed_webhooks` row source whatsapp.
3. Send an image → friendly fallback text.
4. Re-deliver (Meta retry simulation: temporarily make handler sleep>?) — simpler: POST the captured payload twice via curl with computed signature → second is already_processed; only one echo went out.
5. curl with wrong signature → 403; Sentry/log warn.
6. Burst 10 quick messages → all echoed, limiter not tripped at normal volume.
7. `npm test` green.

**Failure Conditions**
- Challenge echoed without token check. Parsed-body signature validation. Double replies on Meta retries. Handler latency >2s before ack.

**Acceptance Criteria**
- [ ] Meta verification green; signed inbound only.
- [ ] Exactly-once processing per message id proven.
- [ ] Echo round-trip <3s perceived on a real phone.
- [ ] Bot interface seam clean for S24 (one function swap).

**Git Commit Message**
```
feat(whatsapp): meta cloud transport — verified webhook, signed+deduped inbound, send service, echo bot
```

**Claude Context Update**
```markdown
### Session 23 complete — WhatsApp transport
- /whatsapp/webhook live: GET handshake (verify token), POST raw-mounted with
  X-Hub-Signature-256 HMAC validation, per-message-id dedupe via processed_webhooks,
  always-200 fast-ack with fire-and-forget processing.
- services/whatsapp.js: sendText / sendInteractiveList(≤10 rows) / sendButtons(≤3);
  Meta errors surfaced as typed warnings (24h-window 131047 noted).
- whatsappBot.handleMessage seam established; WHATSAPP_BOT_MODE=echo proven on a real phone.
- Backlog (deliberate): proactive order-status WhatsApp notifications (policy/cost review).
```

**Claude Code Prompt**
```
You are in apps/api of YumYumTree. Architecture §12 (whatsapp routes), §6 (whatsapp_sessions),
§25(4) authoritative; mirror the webhook discipline of Sessions 9/13 exactly (raw mount,
timing-safe HMAC, processed_webhooks dedupe, fast 200).

Build the transport layer precisely as scoped in Session 23 of the roadmap: GET handshake
(hub.mode/verify_token/challenge), raw-mounted POST validating X-Hub-Signature-256 with
WHATSAPP_APP_SECRET over the raw buffer, iterate entry/changes/value.messages with per-id
dedupe (source 'whatsapp'), upsert whatsapp_sessions by phone, fire-and-forget into
whatsappBot.handleMessage after responding 200, statuses ignored at debug level;
services/whatsapp.js Graph client (PHONE_NUMBER_ID path, Bearer ACCESS_TOKEN) with sendText,
sendInteractiveList (enforce ≤10 rows/section, ≤24-char row titles — truncate with …),
sendButtons (≤3); echo whatsappBot; mount with whatsappLimiter, raw BEFORE express.json;
extend config (the four WHATSAPP_* vars required in production, warn otherwise); integration
tests per the session's test list using captured-payload fixtures.

Constraints: no NLU, no menu/order/payment logic, no outbound except echo replies, no
template messages.
Definition of done: Meta console verification passes against the deployed URL; real-phone
echo round-trip; duplicate-delivery test shows single reply; npm test green.
```

---

## Session 24 — Bot Brain: State Machine + Claude NLU + Payment Links  [L]

**Objective**
The §18 conversation engine: deterministic state machine over `whatsapp_sessions`, Claude API strictly as an intent parser (never authority over money/state), interactive menu browsing, draft building, WhatsApp-location-pin address capture, order creation through the **same** internal service (`channel='whatsapp'`), Razorpay **payment links**, and confirmation driven by the existing webhook pipeline.

**Why This Session Exists**
Last feature (§21 #8) because it is pure reuse: every rupee and state mutation flows through machinery hardened in S7–S17. Only conversation glue is new.

**Pre-Session Prerequisites (manual, by you)**
- `ANTHROPIC_API_KEY` in env. S23 echo verified in production. Razorpay test mode still active for development.

**Scope**
- State machine per §18 (`idle → greeting_sent → browsing_menu → item_selected → address_collection → payment_link_sent → order_confirmed`) implemented in `whatsappBot.js`: transitions only by code; `order_draft` jsonb accumulates `{items:[{item_id,quantity}], address?, lat?, lng?}`; 24h-idle sessions reset to idle (checked on entry); global commands at any state: `menu`, `cart`, `clear`, `help`.
- `services/botNlu.js`: Claude API (model from env `BOT_NLU_MODEL`, default a current small model) — input: user text + current state + compact menu index (id|name|price lines) + draft summary; **forced-JSON contract** `{intent: 'browse'|'add_item'|'remove_item'|'view_cart'|'checkout'|'set_quantity'|'smalltalk'|'help'|'unknown', item_id?, quantity?, reply_hint?}`; strict parse with one retry on malformed JSON then fallback `unknown`; 3s timeout → `unknown`; NLU **suggests**, code validates (item_id must exist in menu cache; quantities 1–50).
- Flows: greeting (first contact → welcome + top categories as interactive list); browsing (category → ≤10-row item lists, paginated "More…" row); add/confirm with qty buttons (1/2/Custom); cart review (itemized + total from a server-side price echo — display only); checkout → request WhatsApp **location pin** (Meta location message) for delivery address (lat/lng straight into the §27-shaped address; line1 prompted as text; pincode prompted, validated 6 digits) → radius check happens server-side in createOrder as always; create order via `orders.createOrder` with `channel:'whatsapp'` and a bot-generated `idempotency_key` stored on the draft (retry-safe); Razorpay **Payment Link** (`payment_links.create` with `reference_id: order.id`, `notes:{order_id}`, amount from the order, `callback_url` to `/track/<id>`) → send link + summary → `payment_link_sent`.
- Confirmation loop: S9's webhook already resolves orders via `notes.order_id` → on `placed`, the **bot is notified** by extending `notify.statusChanged` job ONLY for `channel==='whatsapp'` orders: send "Order confirmed ✅ track: <link>" + set session `order_confirmed` then `idle` (this is transactional-not-marketing → inside the 24h customer-care window, policy-safe; the general proactive-notifications backlog stands for other channels/statuses).
- Tests: state-transition matrix unit tests (every state × intent); NLU adapter tests with canned Claude responses incl. malformed-JSON retry; draft→createOrder payload mapping; payment-link payload shape (mocked razorpay); webhook-driven confirm message (mocked send).

**Out of Scope**
- No dine-in via WhatsApp. No loyalty redemption in chat (view-only balance line allowed in cart message). No voice/media understanding. No multilingual beyond echoing the user's script in templates you write (keep copy English+Telugu-friendly plain text).

**Files Expected**
```
apps/api/src/services/whatsappBot.js        (full engine)
apps/api/src/services/botNlu.js
apps/api/src/queue/jobs/sendNotification.js (whatsapp-channel confirm only)
apps/api/src/services/orders.js             (no change expected — verify reuse)
apps/api/src/__tests__/unit/whatsappBot.test.js
apps/api/src/__tests__/unit/botNlu.test.js
```

**Deliverables**
- A complete real-phone order: "hi" → browse → add 2 items → location pin → pay the link → "Order confirmed ✅" → KOT fires — zero new money paths.

**Manual Testing Checklist**
1. Fresh number: "hi" → greeting + category list; pick category → items list; "2 chicken mandi" free-text → NLU adds correct item qty 2 (verify draft).
2. "cart" → itemized summary with correct server-echo total; "remove mandi" works.
3. "checkout" → location request → share pin + line1 + pincode → payment link arrives; Razorpay test-pay it → webhook confirms → WhatsApp "confirmed" message + /track link live; session back to idle.
4. Out-of-radius pin → bot relays OUT_OF_DELIVERY_RADIUS politely, stays in address_collection.
5. Gibberish ×3 → graceful unknown-intent help, never a crash; Claude timeout (kill key) → fallback help path.
6. Duplicate "pay link" requests → same idempotency_key → single order (verify DB).
7. 25h-old session sends "hi" → clean reset greeting.
8. `npm test` green.

**Failure Conditions**
- Claude output ever directly mutates state/money. A second order from chat retries. Payment confirmed by anything except the S9 webhook. >10-row Meta list errors.

**Acceptance Criteria**
- [ ] Full conversational order on a real device through the unmodified S7/S9 pipeline.
- [ ] NLU strictly advisory (provable: tests inject hostile NLU output → code rejects).
- [ ] Idle-expiry, global commands, and failure fallbacks all behave.

**Git Commit Message**
```
feat(bot): whatsapp ordering engine — deterministic state machine, claude intent parsing, razorpay payment links
```

**Claude Context Update**
```markdown
### Session 24 complete — WhatsApp bot
- Full §18 engine live: deterministic state machine in whatsappBot.js; Claude (botNlu.js)
  parses intent ONLY — every suggestion validated against menu cache; hostile/malformed NLU
  output is inert by construction.
- Orders flow through orders.createOrder (channel='whatsapp', bot-held idempotency_key) —
  zero new money paths. Payment via Razorpay Payment Links (reference_id+notes.order_id);
  confirmation arrives through the standard S9 webhook; bot's confirm message rides
  notify.statusChanged for whatsapp-channel orders (24h-window transactional — policy-safe).
- Address = WhatsApp location pin + line1 + pincode; radius enforced server-side as always.
- Sessions reset after 24h idle; global commands: menu/cart/clear/help.
```

**Claude Code Prompt**
```
You are in apps/api of YumYumTree. Architecture §18 (states; "Claude never owns money or
state transitions"), §12, §27 authoritative. Transport (S23) and orders/webhook (S7/S9)
must be REUSED untouched except the single notify.statusChanged extension scoped here.

Implement Session 24 of the roadmap exactly: the deterministic state machine over
whatsapp_sessions with 24h-idle reset and global commands; botNlu.js calling the Anthropic
API (model env BOT_NLU_MODEL) with a forced-JSON intent contract, strict parsing + one
retry + 3s timeout fallback to 'unknown', and validation of every suggested item_id/quantity
against the menu cache; interactive browsing within Meta's 10-row limit with pagination;
draft management; checkout collecting WhatsApp location pin + line1 + 6-digit pincode into
the §27 address shape; order creation via orders.createOrder with channel 'whatsapp' and a
draft-persisted idempotency_key; razorpay.paymentLink.create with reference_id=order.id,
notes.order_id, callback_url '<FRONTEND_URLS[0]>/track/<id>'; payment_link_sent state; and
the whatsapp-only branch in queue/jobs/sendNotification.js sending the confirmation +
track link on status 'placed' then resetting the session. Unit tests: full state×intent
matrix, malformed-NLU retry/fallback, hostile NLU (nonexistent item_id, qty 999) rejected,
payment-link payload, confirm-message flow with mocked send.

Constraints: no dine-in, no loyalty mutation, no template/marketing messages, no new
endpoints, Anthropic SDK is the only new dependency.
Definition of done: manual checklist 1–7 on a real phone against test-mode Razorpay;
npm test green.
```

---

## Session 25 — Go-Live: Checklist Execution + Owner UAT + Runbook

**Objective**
Launch, executed like an operation, not an event: the architecture §33 checklist run item-by-item with evidence, a scripted owner UAT, live-mode credential cutover (Razorpay live keys + KYC done), secret rotation of anything ever shared insecurely, a written `GO_LIVE.md` runbook with rollback, and the Tuesday/Wednesday-morning launch itself (§25.10).

**Why This Session Exists**
Every prior session produced capabilities; this one produces *confidence* — and a paper trail proving the system was verified before real customers and real money arrived.

**Pre-Session Prerequisites (manual, by you)**
- Razorpay KYC approved; live Key ID/Secret + live webhook secret available (do NOT install yet).
- S21/S22 complete (real KOT + real delivery proven). Owner has 2 hours for UAT + agreed launch morning. Domain (yumyumtree.in) connected on Vercel if purchased.

**Scope**
- `GO_LIVE.md` runbook authored by Claude Code: §33 checklist rendered as a table with Evidence/Date/Initials columns; live-cutover procedure (swap Razorpay live keys + webhook secret in Railway, re-register live webhook, smoke ₹1-class real payment + immediate manual refund via admin); secret-rotation list (anything shared on WhatsApp/screenshots during dev → rotate per §29); launch-morning timeline (T-60min smoke, T-0 announce, on-site 2h per §25.10, hourly health checks day 1); rollback tree (payment issues → revert to test keys+banner; KOT issues → PETPOOJA_AUTOCONFIRM/mode flags + manual punching per §14; full outage → Railway/Vercel rollback per DEPLOY.md); owner UAT script (10 scenarios: web delivery order, schedule order, cancel, QR dine-in, WhatsApp order, admin board, retry drill, force transition, refund drill, tracking on owner's phone) with pass/fail boxes.
- Code touches limited to: any §33 gaps discovered (each fixed as a micro-task within this session, logged), production log-level sweep, `NEXT_PUBLIC_*` final values, and removal of any lingering test fixtures from production paths.
- Execute: you + owner run UAT on staging-config; then cutover; then launch.

**Out of Scope**
- No new features of any kind. Feature freeze is the point.

**Files Expected**
```
GO_LIVE.md
(plus micro-fix commits individually justified against §33 items)
```

**Deliverables**
- §33 fully evidenced; UAT signed by owner; live keys cut over with a verified ₹-real payment+refund; launch executed on schedule; day-1 health log clean.

**Manual Testing Checklist**
1. Walk §33 top-to-bottom — every box gets evidence (test name, screenshot ref, or command output), not just a tick. Security greps (§33: env in git history) actually run.
2. Owner UAT: all 10 scenarios pass on owner's own phone; owner independently retries a (staged) stuck KOT from the dashboard.
3. Cutover: live keys in → live webhook re-verified → ₹10 real payment by you → order placed → KOT printed → immediate admin refund → refund visible in bank-side dashboard. Test keys archived.
4. Launch morning: T-60 smoke green; announce; first real customer order observed end-to-end on-site; hourly /readyz + Sentry + admin health checks logged for the day.
5. Rotation list executed; Bitwarden updated.

**Failure Conditions**
- Any §33 item skipped or evidence-free. Live cutover before UAT sign-off. Launch on a Fri/Sat evening. Unrotated shared secrets.

**Acceptance Criteria**
- [ ] §33: 100% evidenced. UAT: 10/10 owner-signed.
- [ ] Live payment + live refund round-trip proven pre-announcement.
- [ ] Day-1 log: zero unresolved Sentry criticals, zero open DLQ at close.

**Git Commit Message**
```
chore(launch): go-live runbook, §33 evidence pass, live cutover — YumYumTree in production
```

**Claude Context Update**
```markdown
### Session 25 complete — LIVE IN PRODUCTION (<date>)
- §33 checklist fully evidenced in GO_LIVE.md; owner UAT 10/10 signed.
- Razorpay LIVE mode active (live webhook verified; real payment+refund round-trip proven).
- All dev-shared secrets rotated per §29. Feature freeze lifted post day-3 review.
- Operating posture: UptimeRobot + Sentry + admin System Health are the daily triad;
  reconcile cron and DLQ are the immune system (§4.7) — never disabled.
- Backlog seeded: call-waiter/request-bill, proactive status notifications, phone-OTP
  provider, admin IP allowlist, Porter automation review.
```

**Claude Code Prompt**
```
You are in the YumYumTree monorepo. Architecture §33 (pre-production checklist), §29
(rotation), §25(10) (launch timing), §14 (fallbacks) authoritative. This session produces
documentation + micro-fixes only — absolute feature freeze.

Author GO_LIVE.md exactly as scoped in Session 25 of the roadmap: the §33 checklist as an
evidence table; the live-cutover procedure (Razorpay live keys/webhook swap + ₹-real
payment-and-refund smoke); the secret-rotation worksheet per §29; the launch-morning
timeline honoring §25(10); the rollback decision tree referencing DEPLOY.md and the §14
manual fallbacks; and the 10-scenario owner UAT script with sign-off boxes. Then audit the
codebase strictly against §33 and produce a numbered gap list; implement ONLY items I
approve, one commit each, referencing the §33 line. Finally sweep: production log levels,
no test fixtures reachable in production paths, no TODO(S19)/dev remnants.

Constraints: no features, no refactors, no dependency bumps. Anything ambiguous → ask, don't
build.
Definition of done: GO_LIVE.md complete and executable by the developer alone; gap list
resolved or explicitly accepted; repo tagged v1.0.0.
```

---

# APPENDIX

## A. Blocked-Session Policy
- S21 (PetPooja), S22 (Shadowfax), S23 (Meta) depend on third parties. **Never idle on a blocker**: the dependency graph lets you run S16–S20 while waiting. Re-order freely within a phase row of the graph; never across an arrow.
- When a blocker clears mid-phase: finish the current session to its checkpoint first. No half-sessions.

## B. Session Ritual (print this)
1. Read prerequisites → do the manual parts.
2. Paste the prompt into Claude Code. For S21/S22: paste the real third-party doc excerpts where marked **before** running.
3. Review the diff file-by-file. Delete anything out of scope without mercy.
4. Run the Manual Testing Checklist literally — every step, in order.
5. All acceptance boxes ticked → commit → append the Context Update to `claude.md` → push.
6. Anything red → fix now or `git reset --hard` to the last checkpoint. The repo is never left broken overnight.

## C. Standing Prompt Header (prepend if Claude Code ever loses context)
```
Project: YumYumTree. Source of truth: YumYumTree_Full_Context.md (architecture v3) +
claude.md session log. Rules: scope of the current session only; mocks behind env flags
until the real-integration session; server-side pricing always; state changes only via
transition_order; webhooks raw-mounted, signed, deduped; repo deployable at session end;
no console.log; no secrets in code.
```

## D. Estimated Calendar (part-time, ~5 blocks/week, two devs splitting front/back where slices allow)
- Phase A–B: weeks 1–3 · C–D: weeks 3–6 · E–F: weeks 6–9 · G–H: weeks 9–11 ·
  I: weeks 11–14 · J: as unblocked (target ≤ week 16) · K: weeks 15–18 → launch window weeks 18–20.
- Buffer already assumed inside [L] sessions; external blockers are the only credible slip source — chase PetPooja/Shadowfax/Meta from week 1.

— End of roadmap —
