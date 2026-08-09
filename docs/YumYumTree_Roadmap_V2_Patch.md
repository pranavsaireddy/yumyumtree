# YumYumTree — Roadmap V2 Patch
> Surgical amendments resolving the Principal Engineer review. Base document:
> `YumYumTree_Implementation_Roadmap.md` (v1, 25 sessions). Architecture remains
> `YumYumTree_Full_Context.md` (v3). This patch modifies session scopes and inserts
> **six lettered micro-sessions**. Nothing is redesigned.
>
> **Applicability assumption:** no roadmap session has been executed yet (repo state =
> S1 preconditions: 3 tables exist, both servers boot). Every change below is therefore a
> pre-execution scope patch, not retrofit work. If that changes, each item converts to a
> follow-up micro-task against the affected session.

---

# Executive Summary

The review returned **APPROVED WITH CONDITIONS**. This patch accepts **21 of 22 finding
recommendations** (several with reduced scope) and rejects **4 sub-recommendations** on
cost/leanness grounds, each with justification.

Shape of the patch:

- **6 new micro-sessions** (lettered, no renumbering): `S2A` CI, `S11A` critical-path E2E,
  `S14A` environment separation + migration runner, `S14B` backups + restore drill,
  `S15A` legal pages + Razorpay live KYC, `S24A` load & burst validation.
- **13 existing sessions modified** (S1, S2, S3, S5, S6, S8, S12, S15, S16, S17, S18, S19, S20, S21 — scope-line edits only).
- **2 formal product cuts, owner-signed:** proactive customer notifications (v1.1) and the
  add-on machinery (replaced by "extras as standalone PetPooja menu items").
- **Environment model locked:** DEV = local backend + existing dev Supabase; PROD = Railway +
  new prod Supabase. No third environment; pre-cutover prod plays the staging role.
- Total sessions: 25 → **31**. Philosophy (vertical slices, mock-first, webhook-before-queue,
  mid-project deploy, evidence-based launch) untouched.

---

# Accepted Findings

> Format per finding: **Decision · Exact modification · Session(s) changed · New session ·
> New acceptance criteria · New manual testing · New Claude context update.** Where a new
> session carries the detail, the finding block references its spec in
> *New Sessions Added* to avoid duplication.

---

### C1 — Dev/Prod environment separation
- **Decision:** ACCEPT, reduced scope. Two environments only — **DEV** (local Express +
  existing dev Supabase) and **PROD** (Railway + **new** prod Supabase project). Dedicated
  dev Railway and a third staging project **rejected** (see R1/R2). Vercel previews accepted
  as zero-cost config: Preview env points at prod for reads with
  `NEXT_PUBLIC_DISABLE_CHECKOUT=true` (S8 honors the flag with a 2-line guard).
- **Exact modification:** insert **S14A** before S15; S15's DEPLOY.md consumes S14A's
  `ENVIRONMENTS.md` and prod project values; simulators (S9, S13) and integration test setup
  (S2) call the S14A prod-guard before any write.
- **Sessions changed:** S2, S8, S9, S13 (guard hook lines), S15 (consumes).
- **New session:** **S14A** (full spec below).
- **New acceptance criteria:** prod Supabase exists with migrations applied via the runner;
  any simulator pointed at the prod URL refuses with a named error; Vercel Preview cannot
  open Razorpay checkout.
- **New manual testing:** run `simulate-razorpay-webhook.js` with prod `SUPABASE_URL` → hard
  refusal; open a Vercel preview → menu renders, Pay Now disabled with banner.
- **Claude context update:** appended via S14A's block.

### C2 — NODE_ENV / dev-route enforcement
- **Decision:** ACCEPT.
- **Exact modification:** **S2 scope +**: `config.js` requires explicit
  `APP_ENV ∈ {development, test, production}`; boot refuses when `APP_ENV==='production'`
  and `NODE_ENV!=='production'`; dev routes (S12) mount only when
  `APP_ENV==='development'` (replaces the NODE_ENV check). **S15 scope +**: DEPLOY.md env
  table lists `NODE_ENV=production` **and** `APP_ENV=production` as required Railway rows;
  manual checklist adds `curl <prod>/dev/orders/x/transition → expect 404` and boot-log
  shows `mode=production`.
- **Sessions changed:** S2, S12 (mount condition wording), S15.
- **New session:** none.
- **New acceptance criteria (S2):** boot matrix test — missing APP_ENV → exit; prod/dev
  mismatch → exit. **(S15):** dev route 404 on prod verified and screenshotted.
- **New manual testing:** the two curls/boots above.
- **Claude context update (append to S2's block):**
  `- APP_ENV is mandatory; production asserts NODE_ENV; dev-only routes mount solely under APP_ENV=development.`

### C3 — Razorpay live-activation prerequisites
- **Decision:** ACCEPT.
- **Exact modification:** insert **S15A** immediately after S15 (needs the live URL);
  Razorpay KYC submission happens inside S15A so the activation review runs in parallel
  with S16–S20. **S25 prerequisite** edited from "KYC approved" to "S15A complete **and**
  activation approved".
- **Sessions changed:** S25 (prerequisite line).
- **New session:** **S15A** (spec below).
- **AC / manual / context:** in S15A spec.

### M1 — Customer notifications decision
- **Decision:** ACCEPT the demand for an explicit decision. **Product call: CUT proactive
  web/QR notifications from v1**, owner-signed. Rationale: live tracking page covers the
  open-tab case; WhatsApp-channel orders already get a confirmation (S24, policy-safe
  inside the 24h window); proactive WhatsApp utility templates to web customers carry Meta
  policy + per-message cost and a template-approval cycle — a contained v1.1 feature.
- **Exact modification:** roadmap **Appendix gains a "v1 Cuts Register (owner-signed)"**
  with this entry + revisit date; **S8 scope +**: post-payment screen copy "Save this link
  to track your order" + a copy-link button; **Pre-Launch Checklist** gains the sign-off
  line. `notify.statusChanged` stub language changed from "backlog" to "v1 cut — register
  entry #1".
- **Sessions changed:** S8 (copy/button), S10 (stub comment wording), Appendix.
- **New session:** none.
- **New acceptance criteria:** register entry exists with owner initials before S15.
- **New manual testing:** post-payment screen shows the save-link affordance.
- **Claude context update (S8 block +):**
  `- v1 CUT (owner-signed): no proactive status notifications for web/QR; tracking link is the contract. Revisit v1.1.`

### M2 — Add-ons decision
- **Decision:** ACCEPT the demand. **Product call: REMOVE add-on machinery from the v1
  order path entirely.** Rationale: PetPooja cannot sync add-ons (permanent manual ops
  burden), and the same outcome is achieved with **zero custom machinery** by listing
  extras ("Extra Raita ₹30", "Extra Khubz ₹20") as standalone PetPooja menu items — which
  sync automatically and need no new UI, pricing, or admin surface. `menu_addons` table
  stays dormant for a possible v1.1.
- **Exact modification:** **S3**: `OrderItemSchema` drops `addons`; pricing drops addon
  math + `ADDON_MISMATCH`; tests updated. **S5**: cartStore drops the `addons` field;
  ItemCard confirmed picker-free. **S8**: payload omits addons. **S12**: KOT payload omits
  addons. **S17/S19/S20**: no change (never touched addons). Owner guidance line added to
  S4 fixtures note + Cuts Register entry #2 with the extras-as-items instruction.
- **Sessions changed:** S3, S4 (note), S5, S8, S12.
- **New session:** none.
- **New acceptance criteria (S3):** schema rejects any payload containing `addons`
  (`unknown key` strict mode) — half-implementation impossible.
- **New manual testing:** POST /api/orders with an addons array → 422.
- **Claude context update (S3 block +):**
  `- v1 CUT (owner-signed): add-on machinery removed from order path; extras are modeled as standalone PetPooja menu items. menu_addons dormant.`

### M3 — Backups
- **Decision:** ACCEPT.
- **Exact modification:** insert **S14B** after S14A (needs the prod project), before S15.
- **Sessions changed:** S25 pre-launch checklist gains "restore drill evidence ≤30 days old".
- **New session:** **S14B** (spec below).

### M4 — CI
- **Decision:** ACCEPT (checks-only; see R3 for the CD rejection).
- **Exact modification:** insert **S2A** after S2.
- **Sessions changed:** Session Ritual (Appendix B) step 5 gains "CI green on the branch".
- **New session:** **S2A** (spec below).

### M5 — Load validation
- **Decision:** ACCEPT, minimal scope (smoke, not performance engineering).
- **Exact modification:** insert **S24A** before S25; runs against the **pre-cutover prod
  stack** (test Razorpay keys still active, partner modes flipped to `mock` for the run —
  never load-test PetPooja/Shadowfax).
- **Sessions changed:** S25 prerequisite gains "S24A pass".
- **New session:** **S24A** (spec below).

### O1 — RLS deny-all earlier
- **Decision:** ACCEPT.
- **Exact modification:** **S1 migration set gains** `00X_rls_enable.sql`: `ENABLE ROW LEVEL
  SECURITY` on **every** table, zero policies (deny-all to anon/authenticated; service role
  unaffected). **S11's migration 006 becomes policies-only** (menu read-all; owner-scoped
  orders/order_items/order_events) — scope text edited accordingly.
- **Sessions changed:** S1, S5, S6 (checklist additions), S11 (migration retitled).
- **New session:** none.
- **New acceptance criteria (S1):** PostgREST with the anon key returns zero rows from every
  table. **(S5/S6 checklists +):** repeat the anon-key probe — still zero rows; app
  unaffected (menu flows through the API/service role).
- **New manual testing:** `curl <supabase>/rest/v1/orders -H "apikey: <anon>"` → `[]`/401
  at S1, S5, S6 checkpoints.
- **Claude context update (S1 block +):**
  `- RLS enabled deny-all on ALL tables from day one; S11 adds the only read policies. Frontend DB access is impossible until then by design.`

### O2 — Critical rate limits before public deploy
- **Decision:** ACCEPT.
- **Exact modification:** `express-rate-limit` dependency and the **webhook, whatsapp-path
  placeholder, order-creation, and tables/verify limiters move into S15 scope** (mounted
  exactly per §28 ordering). **S18 retains** login + admin limiters and consolidates the
  §28 matrix.
- **Sessions changed:** S15 (+scope, +tests), S18 (−scope, wording).
- **New acceptance criteria (S15):** 21st order-create in a minute → 429; webhook simulator
  loop at 101/min → 429 without affecting verified-and-deduped earlier deliveries.
- **New manual testing:** the two burst loops above against the deployed URL.
- **Claude context update (S15 block +):**
  `- Public-surface rate limits live from first deploy: orders 20/min, webhooks 100/min, whatsapp 200/min, tables/verify 60/min. Login/admin limiters arrive with admin (S18).`

### O3 — QR ↔ final domain dependency
- **Decision:** ACCEPT.
- **Exact modification:** **S16 prerequisites** gain a hard gate: production domain
  purchased, attached to Vercel, HTTPS live. `generate-qr.js` spec amended: refuses unless
  `FRONTEND_URL` host equals new env `FINAL_DOMAIN` (the `--allow-local` flag remains for
  on-screen dev tests only — never for print files).
- **Sessions changed:** S15 (domain step moves from "optional" to "required before S16"), S16.
- **New acceptance criteria (S16):** a physically scanned print-file QR resolves on the
  final domain over HTTPS.
- **New manual testing:** phone-scan the printed PNG (not the screen) → correct table banner
  on `https://<final-domain>/dine?...`.
- **Claude context update (S16 block +):**
  `- QR print assets are domain-locked via FINAL_DOMAIN; lamination only after a physical scan test on the production domain.`

### O4 — Loyalty restore on paid-cancel refunds
- **Decision:** ACCEPT.
- **Exact modification:** **S19 refund endpoint scope +**: after `refund_completed`, if the
  order's ledger row has `points_redeemed > 0` → call `restore_loyalty(order_id)` + event.
  **S17 spec note +**: `restore_loyalty` is also S19's obligation (documented seam, both
  sides now know).
- **Sessions changed:** S17 (note), S19 (scope, test, AC).
- **New acceptance criteria (S19):** refund of a points-redeemed order restores the exact
  reserved points (integration test).
- **New manual testing:** redeem 3 pts → pay → admin refund → balance +3, ledger row
  `points_redeemed=0`, `loyalty_restored` event present.
- **Claude context update (S19 block +):**
  `- Manual refunds restore reserved loyalty points automatically (restore_loyalty hook).`

### S1 — Helmet / security headers / basic CSP
- **Decision:** ACCEPT (basic CSP; strict-CSP-with-nonces rejected — R4).
- **Exact modification:** **S15 scope +**: API gets `helmet()` defaults; web gets
  `next.config` security headers — `X-Frame-Options DENY`, `X-Content-Type-Options`,
  `Referrer-Policy`, and a basic CSP allowlisting self, `checkout.razorpay.com`,
  `*.supabase.co`, Sentry ingest. **S20 scope +**: code comment + GO_LIVE.md note recording
  the admin-JWT-in-localStorage ⇄ XSS tradeoff that these headers mitigate.
- **Sessions changed:** S15, S20, S25 (GO_LIVE note).
- **New acceptance criteria (S15):** `curl -I` on both apps shows the header set; Razorpay
  checkout still opens (CSP not over-tight).
- **New manual testing:** header curl + one full test payment post-headers.
- **Claude context update (S15 block +):**
  `- helmet + security headers + basic CSP live on both apps (Razorpay/Supabase/Sentry allowlisted). Strict CSP deferred to v1.1.`

### S2 — Refund-pending visibility
- **Decision:** ACCEPT.
- **Exact modification:** **S19** system-health open-flags adds
  `refund_required_manual`-without-`refund_required_manual_resolved` count; **S20** health
  card renders a red "Refunds pending: N" badge linking to the filtered orders board.
- **Sessions changed:** S19, S20.
- **New acceptance criteria:** cancel a paid order → badge increments within a poll; execute
  the refund → badge clears.
- **New manual testing:** the loop above on the dashboard.
- **Claude context update (S19 block +):**
  `- Pending manual refunds are a first-class open flag in /admin/system-health.`

### T1 — Critical-path E2E
- **Decision:** ACCEPT.
- **Exact modification:** insert **S11A** after S11 (needs tracking + S2A's CI).
- **New session:** **S11A** (spec below).

### T2 — Test environment isolation
- **Decision:** ACCEPT, lean form (no third Supabase project — free-tier cap; see R2).
- **Exact modification:** **S2 scope +**: `src/__tests__/setup.js` exposes
  `assertSafeTestDb()` — refuses to run when `SUPABASE_URL` host matches
  `PROD_DB_HOST` (env written by S14A) or when `APP_ENV==='production'`; integration tests
  tag their rows (`idempotency_key`/emails prefixed `test_`) and truncate-by-prefix in
  `afterAll`. **S9/S13 simulators** call the same guard. Strategy documented in
  `apps/api/src/__tests__/README.md`.
- **Sessions changed:** S2, S9, S13, S14A (writes `PROD_DB_HOST`).
- **New acceptance criteria (S2):** test run with prod host env → suite aborts before any
  query.
- **New manual testing:** set fake prod host → `npm test` exits with the named refusal.
- **Claude context update (S2 block +):**
  `- Integration tests + simulators are prod-fenced via assertSafeTestDb() and test_-prefixed data with afterAll cleanup. Tests run against the DEV project only.`

### T3 — SQL function regression coverage
- **Decision:** ACCEPT.
- **Exact modification:** **S17 test scope +** (it already runs SQL-level integration
  tests): assert at the database layer that (a) double `confirm_order` ⇒ single effect set,
  (b) an illegal `transition_order` raises — re-run automatically after migrations 005/008
  `CREATE OR REPLACE` around the functions.
- **Sessions changed:** S17 (test list + AC line).
- **New acceptance criteria:** the two SQL-layer assertions green in the S17 suite (and
  thereafter in CI).
- **New manual testing:** none beyond `npm test`.
- **Claude context update (S17 block +):**
  `- SQL regression guard: confirm_order idempotency + transition whitelist asserted at the DB layer in CI.`

### D1 — Health/keep-alive assumptions
- **Decision:** ACCEPT.
- **Exact modification:** **S15 DEPLOY.md corrected**: UptimeRobot's primary 5-minute
  monitor is **`/readyz`** (DB-touching → real keep-alive + health); `/health` demoted to a
  secondary liveness probe; the runbook states the actual chain — *Railway's menu-sync cron
  keeps Supabase active; a Railway outage >7 days risks a Supabase pause; restore steps
  follow*.
- **Sessions changed:** S15 (DEPLOY.md wording + monitor spec), S25 (day-1 checks reference
  /readyz).
- **New acceptance criteria:** UptimeRobot config screenshot shows /readyz primary.
- **New manual testing:** pause the API briefly → /readyz monitor alerts.
- **Claude context update (S15 block edit):** replace the keep-alive line with:
  `- Keep-alive truth: /readyz (DB ping) is the monitored endpoint; Supabase activity rides the menu-sync cron — Railway downtime >7d risks DB pause (runbook covers restore).`

### D2 — PetPooja callback dependency
- **Decision:** ACCEPT.
- **Exact modification:** **Immediate external action (today, outside any session):** reply
  on the open support@petpooja.com thread asking explicitly whether the plan includes an
  order-status callback/webhook. **S21 prerequisites +**: "callback support confirmed in
  writing". **S21 contingency formalized:** if absent, the owner signs the operating model
  — *admin orders board on a kitchen tablet is the KDS; staff drive preparing→ready there*
  — recorded in the Cuts/Decisions register; `PETPOOJA_AUTOCONFIRM` default stays `true`.
- **Sessions changed:** S21 (prereqs + contingency), Appendix register.
- **New acceptance criteria (S21):** written answer attached; if "no callback", signed KDS
  decision attached before the session runs.
- **New manual testing:** n/a (documentary gate).
- **Claude context update (S21 block +):**
  `- Kitchen progression model decided pre-session: <callback | KDS-tablet (owner-signed)>.`

### D3 — Migration tracking
- **Decision:** ACCEPT — folded into **S14A** (runner + `schema_migrations` ledger),
  retro-applying 001+ with checksums; the "run manually in SQL editor" instruction in S1's
  README is superseded by the runner from S14A onward (S1 text gains a forward note).
- **Sessions changed:** S1 (README forward note), S14A (owner), S15 (DEPLOY.md uses runner).
- **AC / manual / context:** in S14A spec.

---

# Rejected Findings

| ID | Rejected element | Justification |
|---|---|---|
| **R1** (C1 sub-scope) | Dedicated **dev Railway** instance | Doubles fixed infra (₹850→₹1,700/mo) to replicate what `npm run dev` already provides better for a 2-developer team (instant logs, breakpoints, zero deploy latency). Local backend **is** the dev backend. |
| **R2** (C1 sub-scope) | Third **staging** environment / Supabase project | Supabase free tier caps at 2 projects; a third forces paid tier pre-revenue. The pre-cutover production stack (test Razorpay keys, partner mocks) is a faithful staging substitute for S24A/S25 — accepted explicitly as the operating model. |
| **R3** (M4 sub-scope) | Gated CD pipeline (manual-approval deploys, environments protection) | Railway/Vercel git-push deploys already are the CD layer; adding approval gates is pure process overhead for two developers. CI = checks only (S2A). Revisit at team growth. |
| **R4** (S1 sub-scope) | Strict CSP (nonces/hashes, no `unsafe-inline`) | Razorpay Checkout + Next.js inline bootstrapping make strict CSP a multi-day project with real breakage risk for marginal v1 gain. Basic CSP + helmet defaults accepted now; strict CSP logged for v1.1. |

No finding was rejected in full.

---

# Session Modifications

> Consolidated per-session diff. Apply these as edits to the v1 roadmap text. Sessions not
> listed are untouched.

| Session | Modification (scope ± / checklist + / prereq +) | Findings |
|---|---|---|
| **S1** | + migration `00X_rls_enable.sql`: RLS **enabled, zero policies, every table**; + AC/manual: anon-key PostgREST probe returns zero rows on all tables; README forward-note: manual SQL-editor application is superseded by the S14A runner from S14A onward | O1, D3 |
| **S2** | + `APP_ENV ∈ {development,test,production}` mandatory; boot refuses `APP_ENV=production && NODE_ENV!=='production'`; + `assertSafeTestDb()` guard, `test_`-prefixed data + `afterAll` cleanup, `__tests__/README.md` strategy; + boot-matrix tests | C2, T2 |
| **S3** | − `addons` from `OrderItemSchema` (strict mode: unknown key ⇒ 422); − addon pricing + `ADDON_MISMATCH`; tests updated accordingly | M2 |
| **S4** | + fixtures/owner note: extras are modeled as standalone PetPooja menu items ("Extra Raita ₹30") — they sync automatically | M2 |
| **S5** | − `addons` field from cartStore; ItemCard confirmed picker-free; + anon-key zero-rows probe in checklist | M2, O1 |
| **S6** | + anon-key zero-rows probe in checklist (post-auth) | O1 |
| **S8** | − addons from order payload; + post-payment "Save this link to track your order" copy + copy-link button; + `NEXT_PUBLIC_DISABLE_CHECKOUT==='true'` hard-disables Pay with banner (Vercel Preview) | M2, M1, C1 |
| **S9** | + simulator calls `assertSafeTestDb()` before any write | T2, C1 |
| **S12** | − addons from KOT payload; dev-route mount condition changed to `APP_ENV==='development'` | M2, C2 |
| **S13** | + simulator prod-guard (same as S9) | T2, C1 |
| **S15** | + four public limiters (orders 20/min, payments-webhook 100/min, whatsapp 200/min, tables/verify 60/min) with burst tests; + `helmet()` on API + Next security headers + basic CSP (self, checkout.razorpay.com, *.supabase.co, Sentry); + `NODE_ENV=production` **and** `APP_ENV=production` required Railway rows + `curl /dev/... → 404` checklist step; DEPLOY.md keep-alive corrected: **/readyz** is the primary UptimeRobot monitor (DB-touching), /health demoted to liveness, dependency chain documented; **domain purchase upgraded from optional to required before S16**; consumes S14A's ENVIRONMENTS.md + migration runner for prod schema | O2, S1, C2, D1, O3, C1/D3 |
| **S16** | + hard prerequisite: final domain live on Vercel over HTTPS; `generate-qr.js` refuses unless `FRONTEND_URL` host === `FINAL_DOMAIN` (`--allow-local` = screen tests only, never print); + AC: physically scanned print-file QR resolves on the final domain | O3 |
| **S17** | + seam note: `restore_loyalty` is also S19's refund obligation; + SQL-layer regression asserts: double `confirm_order` ⇒ single effect set; illegal `transition_order` raises (re-run after 005/008 replace functions) | O4, T3 |
| **S18** | − the four limiters moved to S15; retains login (5/15min) + admin (60/min); consolidates the §28 matrix note | O2 |
| **S19** | + refund flow: when ledger `points_redeemed>0` → `restore_loyalty` + event, with integration test; + system-health open-flag: `refund_required_manual` without `..._resolved` | O4, S2 |
| **S20** | + red "Refunds pending: N" badge on health card → filtered board; + code comment + GO_LIVE note: admin-JWT-in-localStorage ⇄ XSS tradeoff (mitigated by S15 headers) | S2, S1 |
| **S21** | + prerequisite: callback support **confirmed in writing**; + contingency: no callback ⇒ owner signs the KDS model (admin board on a kitchen tablet drives preparing→ready) before the session runs | D2 |
| **S25** | prerequisites edited: S15A complete **and Razorpay live activation approved**; S24A pass report; restore-drill evidence ≤30 days old; Cuts/Decisions Register fully signed; day-1 checks reference /readyz | C3, M5, M3, M1/M2/D2, D1 |
| **Appendix** | + **"v1 Cuts & Decisions Register (owner-signed)"**: #1 notifications cut (revisit v1.1) · #2 add-ons cut / extras-as-items guidance · #3 kitchen progression model (callback or KDS — filled at S21); Session Ritual step 5 + "CI green on the branch" | M1, M2, D2, M4 |

---

# New Sessions Added

> Six lettered micro-sessions. Same execution ritual as v1 sessions. Condensed Claude Code
> prompts included so the program stays self-executing.

---

## Session 2A — CI Pipeline  [resolves M4]
**Position:** after S2 (test harness exists). **Effort:** S.
**Objective:** Every push/PR is machine-checked: api tests, web lint + build, workspace install — red CI blocks the ritual's commit step.
**Pre-reqs (manual):** GitHub repo admin access; after merge, enable branch protection on `main` requiring the CI check.
**Scope:** `.github/workflows/ci.yml` — on push + PR to main: checkout, Node 20, cached `npm ci` at root (workspaces); job `api`: `npm test -w apps/api` (dummy env vars; unit suites must not need live DB — integration tests gated behind a `CI_HAS_DEV_DB` secret flag and skipped otherwise); job `web`: `npm run lint -w apps/web` + `npm run build -w apps/web` with placeholder `NEXT_PUBLIC_*`. README badge.
**Out of scope:** deploy gating (R3), e2e (S11A adds its own job), coverage thresholds.
**Acceptance criteria:** CI green on a no-op PR; a deliberately broken test on a branch turns it red; main is protected.
**Manual testing:** open the two PRs above; verify required-check blocks merge.
**Commit:** `chore(ci): github actions — workspace install, api tests, web lint+build`
**Context update:**
```markdown
### Session 2A complete — CI
- GitHub Actions on push/PR: api unit tests + web lint/build; main branch-protected on CI.
- Integration tests run in CI only when CI_HAS_DEV_DB secrets are configured; otherwise skipped, never faked.
```
**Claude Code Prompt (condensed):**
```
Create .github/workflows/ci.yml per Session 2A scope: Node 20, npm cache, root npm ci
(workspaces), parallel jobs api (npm test -w apps/api, env: dummy required vars per
src/config.js test mode) and web (lint + build -w apps/web with placeholder NEXT_PUBLIC_*).
Gate any DB-touching test behind process.env.CI_HAS_DEV_DB using the existing vitest skip
mechanics. Add a README badge. No deploy steps, no coverage gates.
```

---

## Session 11A — Critical-Path E2E (Playwright)  [resolves T1]
**Position:** after S11 (tracking exists) and S2A (CI exists). **Effort:** M.
**Objective:** One automated proof of the money path: menu → cart → checkout → simulated payment webhook → tracking reaches `placed/confirmed` — headless, locally and in CI, forever guarding S5/S8/S11/S16/S17's shared surfaces.
**Pre-reqs (manual):** enable the email provider in the **dev** Supabase project; add dev Supabase secrets to GitHub (`CI_HAS_DEV_DB=true` flow).
**Scope:** Playwright in `apps/web` (chromium only). `apps/api/scripts/seed-test-user.js`: service-role creates/refreshes `test_e2e@yumyumtree.local` with a password (dev project only; guarded by `assertSafeTestDb`). E2E auth helper signs in via supabase-js (no OAuth UI) and injects the session. Spec `checkout.spec.ts`: load `/` → add 2 known fixture items → `/cart` → grant geolocation + `setGeolocation` (Hyderabad coords) → fill address → stub `window.Razorpay` to capture options and no-op `open()` → click Pay → read `order_id` from the intercepted POST response → shell out to `simulate-razorpay-webhook.js --order <id>` → expect `/track/<id>` stepper to reach Placed/Confirmed ≤15s. Second tiny spec: logged-out `/cart` redirects to `/login`. CI: new `e2e` job — boot api + web dev servers, wait-on ports, run Playwright; artifacts on failure (trace+screenshot).
**Out of scope:** OAuth automation, Razorpay iframe automation, dine-in/loyalty paths, cross-browser, visual regression.
**Acceptance criteria:** suite green 3 consecutive local runs and in CI; `test_` rows cleaned after run.
**Manual testing:** run headed once (`--headed`) and watch the full flow; kill the api mid-run → suite fails loudly (no false greens).
**Commit:** `test(e2e): playwright critical-path — checkout to tracked order via simulated webhook`
**Context update:**
```markdown
### Session 11A complete — Critical-path E2E
- Playwright guards menu→cart→pay(stubbed Razorpay)→simulated webhook→/track placed.
- Dev-only seeded email/password test user; suite prod-fenced via assertSafeTestDb; runs in CI (e2e job) with trace artifacts on failure.
```
**Claude Code Prompt (condensed):**
```
Add Playwright (chromium) to apps/web per Session 11A scope. Build seed-test-user.js
(service role, dev-guarded), an auth helper that signs in via supabase-js and injects the
session into browser storage, checkout.spec.ts exactly as scoped (geolocation stub, Razorpay
window stub capturing options, order_id from response, child_process call to the existing
razorpay simulator, /track assertion ≤15s), the logged-out redirect spec, afterAll cleanup
of test_-prefixed rows, and the CI e2e job booting both dev servers with wait-on. No OAuth
UI automation; no extra browsers.
```

---

## Session 14A — Environment Separation + Migration Runner  [resolves C1, D3; enables T2 guard]
**Position:** after S14, before S14B/S15. **Effort:** M.
**Objective:** Two real environments and one disciplined schema pipeline: a fresh **prod** Supabase project, a checksummed `schema_migrations` runner replacing SQL-editor copy/paste, environment matrix documentation, and prod-fencing values for every guard.
**Pre-reqs (manual):** create the prod Supabase project (Mumbai) — this consumes the second free-tier slot; record its direct (5432) connection string + URL + service key; enable Realtime on `orders` + `menu_items` there.
**Scope:** `scripts/migrate.js` — orders `apps/api/db/migrations/*.sql`; `schema_migrations(filename, checksum, applied_at)`; applies pending against `--env dev|prod` (resolving `DATABASE_URL_DEV` / `DATABASE_URL_PROD`); prod requires typing the project ref to confirm; checksum drift on an applied file ⇒ hard error; `--baseline` records already-applied files (run once on dev). `ENVIRONMENTS.md`: full matrix — local `.env` = dev; Railway = prod; Vercel Production env = prod; Vercel Preview env = prod URL **+ `NEXT_PUBLIC_DISABLE_CHECKOUT=true`**; `PROD_DB_HOST` defined in both `.env`s for the T2/simulator guards; key-by-key table of which secret lives where. Wire `assertSafeTestDb` to `PROD_DB_HOST`. Apply the full migration set to prod via the runner.
**Out of scope:** dev Railway (R1), third environment (R2), data sync tooling between envs, RLS changes.
**Acceptance criteria:** fresh prod schema == dev schema (table/function diff clean); runner re-run = no-op; tampering an applied file ⇒ checksum error; simulator vs prod host ⇒ named refusal; `--baseline` recorded dev history.
**Manual testing:** run the five behaviors above; screenshot prod Table Editor showing the ledger.
**Commit:** `feat(ops): prod environment, checksummed migration runner, environment matrix + prod fencing`
**Context update:**
```markdown
### Session 14A complete — Environments + migrations
- Two environments: DEV (local api + dev Supabase) / PROD (Railway + prod Supabase). No third env — pre-cutover prod doubles as staging (decision R2).
- scripts/migrate.js with schema_migrations ledger + checksums is now the ONLY way schema reaches any environment; SQL-editor era closed (dev baselined).
- ENVIRONMENTS.md is the key-placement source of truth; Vercel Previews read prod with checkout hard-disabled.
- PROD_DB_HOST powers assertSafeTestDb — tests and simulators physically cannot write to prod.
```
**Claude Code Prompt (condensed):**
```
Build scripts/migrate.js and ENVIRONMENTS.md per Session 14A scope: pg client against
DATABASE_URL_<ENV>, schema_migrations ledger with sha256 checksums, ordered pending-apply,
prod interactive confirmation (type the project ref), --baseline mode, drift = hard error.
Update assertSafeTestDb to compare against PROD_DB_HOST. Update both .env.example files and
DEPLOY.md references. No data migration, no third environment, no RLS edits.
```

---

## Session 14B — Backups & Restore Drill  [resolves M3]
**Position:** after S14A, before S15. **Effort:** S.
**Objective:** The restaurant's history survives a bad day: nightly prod `pg_dump` to off-DB storage with retention, and a **rehearsed, evidenced restore**.
**Pre-reqs (manual):** create a private `prod-backups` bucket in the **dev** project's Storage (off the database being protected); add `DATABASE_URL_PROD` + dev storage credentials as GitHub Actions secrets; Docker available locally for the drill.
**Scope:** `.github/workflows/backup.yml` — schedule 03:30 IST daily + `workflow_dispatch`: ubuntu runner (`postgresql-client` present) runs `pg_dump --no-owner` → gzip → upload to the bucket via Supabase Storage REST; prune objects >14 days. `scripts/restore-verify.sh`: download latest dump → restore into a local Docker postgres → run sanity queries (row counts for orders/customers/order_events; one `transition_order` smoke call). `BACKUPS.md`: schedule, retention, restore runbook, drill-evidence template (date, dump file, row counts, operator).
**Out of scope:** PITR, cross-region replicas, automated restore testing in CI.
**Acceptance criteria:** one real prod dump in the bucket via manual dispatch; restore drill completed once with evidence recorded; prune verified against a planted old object.
**Manual testing:** dispatch the workflow; run the drill end-to-end; delete-check the planted stale object.
**Commit:** `feat(ops): nightly prod pg_dump to off-db storage with retention + rehearsed restore drill`
**Context update:**
```markdown
### Session 14B complete — Backups
- Nightly prod pg_dump (GH Actions 03:30 IST) → dev-project Storage bucket 'prod-backups', 14-day retention.
- Restore is REHEARSED, not theoretical: scripts/restore-verify.sh + BACKUPS.md evidence log (latest drill <date>). Pre-launch gate: drill evidence ≤30 days old.
```
**Claude Code Prompt (condensed):**
```
Create backup.yml, scripts/restore-verify.sh, and BACKUPS.md per Session 14B scope. The
workflow must fail loudly on dump or upload errors (no silent greens), name files
yumyumtree_prod_<ISO>.sql.gz, and prune >14d via the Storage list API. The restore script
targets a throwaway docker postgres:15 and prints the sanity-query table for the evidence
log. No PITR, no replicas.
```

---

## Session 15A — Legal Pages + Razorpay Live KYC Submission  [resolves C3]
**Position:** immediately after S15 (needs the live URL). **Effort:** S.
**Objective:** The four pages Razorpay's activation review requires — privacy, terms, refund/cancellation, contact — live on the production domain, footer-linked, owner-approved; live KYC submitted so the review clock runs in parallel with S16–S20.
**Pre-reqs (manual):** owner supplies legal name, FSSAI, GST, address, support phone/email; owner reviews and approves all copy (this is owner-owned content, not legal advice); Razorpay live KYC documents ready.
**Scope:** static routes `/privacy-policy`, `/terms`, `/refund-policy`, `/contact` with real operational content (prepaid-only, cancel-before-preparing, manual refunds 5–7 working days to source, 10km delivery area, support hours); global footer with the four links; sitemap touch. Then (manual) submit Razorpay live activation citing the URLs; record submission date in the Decisions Register.
**Out of scope:** cookie banners, GDPR tooling, multilingual copy.
**Acceptance criteria:** all four pages reachable on `https://<final-domain>/…`, zero placeholder text, owner sign-off recorded; KYC submission evidence attached; **S25 remains gated on activation approval, not submission**.
**Manual testing:** click every footer link on phone + desktop; confirm refund copy matches the S14/S19 actual behavior word-for-word.
**Commit:** `feat(web): legal & compliance pages + footer — razorpay live activation submitted`
**Context update:**
```markdown
### Session 15A complete — Compliance pages
- /privacy-policy /terms /refund-policy /contact live on the final domain, owner-approved, footer-linked; copy mirrors real system behavior (prepaid, cancel-before-preparing, manual refunds).
- Razorpay live KYC submitted <date>; activation approval is a hard S25 gate.
```
**Claude Code Prompt (condensed):**
```
Build the four static pages and global footer per Session 15A scope in apps/web (server
components, shared Legal layout, last-updated stamps). Copy must describe the ACTUAL
implemented policies from the architecture/roadmap (no boilerplate that contradicts the
system: no COD, same-day scheduling, cancel only before preparing, manual refunds 5–7 days).
Mark every owner-specific field with a visible TODO-OWNER token I can grep for; the session
fails if any token survives owner review.
```

---

## Session 24A — Load & Burst Validation  [resolves M5]
**Position:** after S20 (and S24 if WhatsApp is in scope for launch), before S25. **Effort:** M.
**Objective:** Evidence the stack holds a dinner rush **before** real customers do: concurrent checkouts, webhook bursts, tracking polls — against the pre-cutover prod stack with partner mocks, ending in a committed pass/fail report.
**Pre-reqs (manual):** prod still on **test** Razorpay keys (pre-S25 by definition); flip `PETPOOJA_MODE`/`SHADOWFAX_MODE` to `mock` on Railway for the window (revert after); Supabase dashboard open to watch connections.
**Scope:** k6 scripts in `apps/api/load/`: `seed-load-users.js` (20 `test_` users + tokens via service role, prod-guard aware — explicit `--allow-prod-loadtest` flag required, refuses if live Razorpay keys detected); scenario A: 25 VUs × 4 min mixed `GET /api/menu` + `POST /api/orders` (unique idempotency keys); scenario B: signed webhook bursts 100/min × 5 min; scenario C: 50 VUs polling `GET /api/orders/:id`. Thresholds asserted in-script: p95 create <800ms, p95 webhook <400ms, error rate (non-429) <0.5%, 429s only at the configured limiter boundary (document the temporary `ORDER_RATE_MAX` override used). Post-run checks scripted: outbox drains to 0 ≤60s, DLQ empty, no Sentry criticals, Supabase connection peak recorded. `load/REPORT.md` template + cleanup script purging `test_` rows.
**Out of scope:** soak/endurance, partner-API load, autoscaling changes, frontend rendering perf.
**Acceptance criteria:** all thresholds green in the committed REPORT.md (numbers, graphs optional); cleanup leaves zero `test_` rows; modes + limiter overrides reverted (checklist line).
**Manual testing:** run the suite once end-to-end; manually verify the four post-run checks; revert envs and re-run a single normal checkout to confirm.
**Commit:** `test(load): k6 dinner-rush validation — checkout, webhook burst, tracking; pass report committed`
**Context update:**
```markdown
### Session 24A complete — Load validated
- Pre-cutover prod survived: 25-VU checkout + 100/min webhook burst + 50-VU tracking; p95s and error budget in load/REPORT.md; outbox drained ≤60s, DLQ clean, connection peak <limit>.
- Loadtest tooling is prod-guarded (--allow-prod-loadtest + live-key refusal); partner modes were mocked and reverted.
```
**Claude Code Prompt (condensed):**
```
Build the k6 suite per Session 24A scope: three scenarios with in-script thresholds, a
service-role user/token seeder with the double prod-guard (explicit flag AND refuse when a
live rzp_live_ key is configured), signed webhook payload generation reusing the simulator's
HMAC logic, post-run verification script (outbox count, DLQ via queue/dlq.js, test-row
purge), and load/REPORT.md template. No soak tests, no partner endpoints, no infra changes.
```

---

# Updated Dependency Graph

```
S1 ─► S2 ─► S2A ─► S3 ─► S4 ─► S5
              │            └────────────┐
              └──────► S6 ──────────────┤
                                        ▼
                                 S7 ─► S8
                                 │
                                 ▼
                                 S9 ─► S10 ─► S11 ─► S11A
                                        │
                                        ▼
                                       S12 ─► S13 ─► S14 ─► S14A ─► S14B ─► S15 ─► S15A‡
                                                                             │
                        ┌──────────────┬───────────────┬────────────────────┤
                        ▼              ▼               ▼                    ▼
                       S16 ─► S17     S21*            S22*                 S23 ─► S24
                               │    (needs S12,S15) (needs S13,S15)                │
                               ▼                                                   │
                              S18 ─► S19 ─► S20 ──────────► S24A ◄─────────────────┘
                                                              │
                              S15A‡ ─────────────────────────►│   (activation approved)
                              S21*/S22* ─────────────────────►│
                                                              ▼
                                                             S25

*  externally blocked (slot in when unblocked, after S15)
‡  S15A runs immediately after S15; only its APPROVAL gates S25 (review runs in parallel)
```

---

# Updated Critical Path

Serial spine (everything else parallelizes around it):

```
S1 → S2 → S2A → S3 → S4 → S6 → S7 → S9 → S10 → S12 → S13 → S14
   → S14A → S14B → S15 → S16 → S17 → S18 → S19 → S20 → S24A → S25
```

- **S15A, S21, S22, S23/S24, S11A** sit off-spine; the calendar driver is the S16–S20 lane
  **plus whichever external (PetPooja keys, Shadowfax onboarding, Meta approval, Razorpay
  activation) clears last** — chase all four from week 1.
- Net spine growth vs v1: **+5 sessions** (S2A, S14A, S14B, S24A on-spine; S11A/S15A off-spine),
  ≈ 1.5–2 calendar weeks at the stated pace — the price of not rebuilding prod data, not
  leaking dev routes, and not stalling launch on Razorpay review.

---

# New Pre-Deployment Checklist

**Gate 0 — before Session 1 runs** *(blockers before Session 1)*
- [ ] Owner signs Cuts & Decisions Register #1 (notifications cut, revisit v1.1).
- [ ] Owner signs Register #2 (add-on machinery cut; extras listed as standalone PetPooja items).
- [ ] D2 question sent on the open support@petpooja.com thread: "Does our plan include an order-status callback/webhook?"
- [ ] v1 roadmap text patched per **Session Modifications** (at minimum S1, S2, S3, S4, S5, S6, S8, S12).
- [ ] `claude.md` header notes: "Roadmap V2 Patch in force — lettered sessions S2A/S11A/S14A/S14B/S15A/S24A exist."

**Gate 1 — before first deployment (executing S15)** *(blockers before first deployment)*
- [ ] S2A complete: CI green on `main`, branch protection on.
- [ ] S14A complete: prod Supabase live, schema via runner (ledger screenshot), ENVIRONMENTS.md final, `PROD_DB_HOST` guards verified (simulator refusal demonstrated).
- [ ] S14B complete: first real prod dump in bucket; restore drill evidence recorded.
- [ ] S15 expanded scope confirmed in the prompt before running: O2 limiters · helmet/headers/CSP · `NODE_ENV`+`APP_ENV` required rows + dev-route-404 check · /readyz-primary monitoring · domain marked required-before-S16.
- [ ] Razorpay test webhook secret ready to mirror; Sentry DSNs ready.

---

# New Pre-Launch Checklist

**Gate 2 — before Session 25 (production launch)** *(blockers before production launch)*
- [ ] S15A complete **and Razorpay live activation APPROVED** (submission alone does not pass).
- [ ] S24A pass: `load/REPORT.md` committed, thresholds green, envs reverted, cleanup verified.
- [ ] Restore-drill evidence ≤30 days old (re-run S14B's drill if stale).
- [ ] O3 verified: physically scanned **printed** QR resolves on the final domain (HTTPS).
- [ ] O4 verified: refund-restores-points integration test green; one manual drill performed.
- [ ] S21 complete with D2 closed: written callback answer attached, or signed KDS operating model.
- [ ] S22 complete: real delivery round-trip evidenced; fallback drill rehearsed.
- [ ] S11A E2E green in CI on `main` at HEAD.
- [ ] Refunds-pending badge demonstrated live (S2 finding) — owner shown where money-waiting lives.
- [ ] Cuts & Decisions Register fully signed (entries #1, #2, #3).
- [ ] All v1 §33 items remain in force — this checklist **adds to**, never replaces, GO_LIVE.md's evidence table.

---

# Roadmap V2 Patch Summary

| Metric | v1 | v2 |
|---|---|---|
| Sessions | 25 | **31** (+S2A, S11A, S14A, S14B, S15A, S24A) |
| Modified sessions | — | 18 + Appendix (scope-line edits only) |
| Findings accepted | — | 21 of 22 recommendations (4 sub-scopes reduced) |
| Findings rejected | — | 4 sub-recommendations (R1–R4), each justified |
| Formal product cuts | 0 | 2, owner-signed (notifications · add-ons→extras-as-items) |
| Environments | implicit 1 | **2 explicit** (DEV local+dev-Supabase / PROD Railway+prod-Supabase) |
| New hard gates | 0 | 3 (Gate 0 / Gate 1 / Gate 2) |

**What did not change:** the architecture, the vertical-slice order, mock-first, webhook-before-
queue, mid-project deployment, the evidence-based launch, and all 25 original session
identities. Every v1 Claude Code prompt remains valid once its session's diff line from
**Session Modifications** is appended to it.

**Operating instruction:** keep this file beside `YumYumTree_Implementation_Roadmap.md`;
when running any modified session, paste its v1 prompt **plus** the corresponding diff line.
The six new sessions run exactly like v1 sessions, using the condensed prompts above.

— End of Roadmap V2 Patch —
