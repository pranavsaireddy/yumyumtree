# CLAUDE.md — YumYumTree Working Set
> Auto-read by Claude Code on every invocation. This file is a CACHE of
> MASTER_EXECUTION_CONTEXT.md — when they disagree, MASTER wins.
> Sources of truth: docs/YumYumTree_Full_Context.md (architecture v3),
> docs/YumYumTree_Implementation_Roadmap.md + docs/YumYumTree_Roadmap_V2_Patch.md
> (the patch IS IN FORCE — lettered sessions S2A/S11A/S14A/S14B/S15A/S24A exist;
> session prompts = v1 prompt + patch diff line).
> NOTE: §12, §17, §9 and §7 of Full_Context were CORRECTED on 2026-08-08 against the
> implementation and the real PetPooja docs. Read them, not older summaries.

---

## NORTH STAR
YumYumTree is a direct ordering platform (web, QR dine-in, WhatsApp) for one mandi
restaurant in Hyderabad, replacing Swiggy/Zomato commissions with a system the owner
runs himself. The owner is the paying client; 300–400 orders/day is the design target.
Done = the restaurant takes real paid orders end-to-end (menu→pay→KOT→delivery/serve)
with the owner operating it from the admin dashboard without developer help.

---

## INVARIANTS (violation = the session fails review)
- orders.status changes ONLY via transition_order RPC. Never a raw UPDATE.
- Prices/totals computed ONLY from DB rows. Client numbers are display hints.
- Every webhook route: express.raw mount BEFORE express.json, HMAC timing-safe verify,
  processed_webhooks dedupe, fast 200.
- Multi-table writes go through a Postgres RPC. No client-side "transactions".
- No console.log (pino only). No secrets/env values in code, logs, or tests.
- No new dependency without a literal "DEPENDENCY APPROVED:" line in the session prompt.
- addons are CUT (Cuts Register #2): the word appearing in new order-path code is a bug.
- Dev-only routes mount solely under APP_ENV==='development'.
- Tests must be able to fail; .skip/.only never merge.
- RLS is deny-all from Session 1; only Session 11 adds read policies.
- Build ONLY the current session's scope. Out-of-scope needs go under a PARKED heading.
- Claude Code never runs git (no branch/commit/merge); the human owns all git. The
  session branch is created BEFORE the conversation opens.

## CONVENTIONS
- Errors: { error, code } + correct HTTP status, thrown via asyncHandler.
- IDs are uuids; money in rupees (numeric) in DB, paise (int) only at the Razorpay edge.
- File layout per architecture §5; tests mirror src; fixtures under src/mocks.
- apps/api is CommonJS; apps/web is TypeScript strict.
- Migrations: numbered SQL files in apps/api/db/migrations/, idempotent, applied via
  SQL editor until S14A introduces the runner. 001–009 are used; next free integer is 010
  (v1 roadmap numbers are nominal, not literal).
- External partners live behind *_MODE env flags: mock until their real-integration session.

---

## LOCAL ENV / CONNECTIVITY (load-bearing — bites at boot)
- TOOLCHAIN (macOS, installed 2026-08-08): Node 22.23.2 + npm 10.9.8 via Homebrew node@22 —
  keg-only, so PATH is set in ~/.zprofile: export PATH="/opt/homebrew/opt/node@22/bin:$PATH".
  Node 22 matches CI. Deps installed in apps/api and apps/web; Playwright chromium in
  ~/Library/Caches/ms-playwright. apps/api/.env exists (session pooler DATABASE_URL).
- pg-boss needs a direct Postgres session (port 5432, session mode — LISTEN/NOTIFY + advisory
  locks). Two ways to reach it, and the WHY behind the rule:
  - Supabase DIRECT host (db.<ref>.supabase.co:5432) is IPv6-ONLY (AAAA only). IPv4-only networks
    can't reach it → connect ENETUNREACH / connection timeout → server.js process.exit(1) on boot
    (startWorkers fails). This bit BOTH the dev's home ethernet (Airtel Xtream, no IPv6) AND the
    GitHub CI runners (IPv4-only) — proven at S11A with `connect ENETUNREACH 2406:da1a:...:5432`.
  - SOLUTION (in force since S11A): use the Supabase SESSION POOLER everywhere —
    aws-0-<region>.pooler.supabase.com:5432, user postgres.<ref>. It is IPv4-reachable AND
    session-mode (pg-boss-compatible), and :5432 passes config.js's guard. DATABASE_URL = the
    session-pooler string in: local apps/api/.env AND the GitHub DATABASE_URL secret.
- RESULT: ethernet works everywhere now — NO mobile hotspot needed (the old hotspot workaround is
  retired; it was only ever a way to get IPv6, which the pooler makes unnecessary).
- NEVER the TRANSACTION pooler (:6543) — transaction mode breaks pg-boss (no session LISTEN/locks),
  and config.js refuses :6543 anyway. Session pooler = :5432; transaction pooler = :6543.
- Pooler has a free-tier connection cap; fine for 1 dev + E2E. "too many connections" = pooler
  limit, not a code bug.
- Do NOT "fix" a connection failure with a local/Docker Postgres standing in for pg-boss — that
  makes tests pass against a FAKE DB. Tests run against the real Supabase DB via the pooler.
- REST/PostgREST-over-HTTPS (menu, raw RLS probes) never needed any of this — works on any network.
- Prod (S14A, Railway) has IPv6, so it MAY use the direct host — but the pooler works there too and
  is the simpler single-string-everywhere choice.

## PG-BOSS FACTS (verified against installed 12.19.1 — S12)
- Retry metadata is NOT on a plain job. work(name, handler) yields `Job` (id/name/data/
  expireInSeconds/heartbeatSeconds/signal only). retryCount/retryLimit live on `JobWithMetadata`
  and arrive ONLY via work(name, { includeMetadata: true }, handler)
  (dist/types.d.ts:351-365, dist/plans.js:315/882).
- Finality is retryCount >= retryLimit (plans.js:1136 — retry_count < retry_limit ? retry : failed),
  so retryLimit 5 means SIX attempts, not five.
- Queue options are IMMUTABLE after creation: create_queue ends ON CONFLICT DO NOTHING
  (plans.js:407). Editing options in workers.js does NOT change an existing queue —
  that needs boss.updateQueue (or deleting the queue). See T-020.

---

## CURRENT STATE (rewritten every session)
- Phase E (fulfilment). S1–S12 MERGED + main green. A paid order now reaches the kitchen path
  end-to-end against the MOCK provider: webhook → outbox → drain → pushKot → record_kot_sent (009)
  → confirmed, with a full order_events trail. Dev route drives confirmed→preparing→ready.
- 135 tests green. CI = 3 jobs; the e2e job now sets PETPOOJA_AUTOCONFIRM='false' (S11A asserts
  "Placed" is the CURRENT step). ⚠️ That E2E only asserts Placed — GREEN CI SAYS NOTHING ABOUT THE
  KOT PATH. It passes identically whether pushKot works or dead-letters on every order.
- PATTERN LOCKED: reads via RLS, writes via API (D-008). DB connectivity = session pooler
  everywhere (D-009). KOT payload stays INTERNAL, adapted only in services/petpooja.js (D-010).
  §7 whitelist NOT changed for PetPooja callback codes — deferred to S21 (D-011).
- ⚠️ BEFORE-LAUNCH debts: T-014 (reconcile cron), T-015 (dispatch/notify/loyalty still STUBS),
  T-016 (residual duplicate-send window; closes only with provider idempotency at S21),
  T-020 (pg-boss backoff inert), T-017 (dead localStorage), T-019 (sandbox password).
- NEXT: S13 (Shadowfax mock dispatch) per the graph. TWO INSERTS REQUIRED BEFORE S21:
  (a) DOC-INTEGRITY FIX — DONE 2026-08-09 except one file. Roadmap + V2 Patch now in docs/;
      Full_Context §12 (D-008 route), §17 (real PetPooja contract), §9 (pg-boss/T-020) and §7
      (transition path + payload) all corrected. ⚠️ STILL MISSING:
      docs/YumYumTree_Execution_Handbook.md — add it by hand from the Claude.ai project.
  (b) PETPOOJA MENU-IDENTITY + TAX SESSION — menu_items.petpooja_id holds hand-written slugs, not
      PetPooja ids, and there is NO tax model at all. Both are hard blockers for a real relay.
- S21 (real PetPooja) depends on S12 AND S15 — S15 is what provides the public callback URL.
- Blockers: PetPooja sandbox access granted (creds in .env, IP-allowlisted; CI can never be
  allowlisted → PETPOOJA_MODE=mock in CI permanently). Shadowfax/Meta not started. Domain (S16).
  Razorpay test keys held; no frontend Razorpay modal yet (no session owns it).
- TEAM: SOLO build — Pranav owns backend and frontend.
- Gate 0 COMPLETE. Debt T-006..T-020 (T-004, T-009, T-018 resolved). Risk R-005. D-007..D-011.
- PROCESS: branch-CI-green is the MERGE GATE. Memory-file commits on a CLEAN tree. NEVER print
  secrets in shell. On the money path verify the DB ROW. CI is the source of truth — but only for
  what it actually covers (see the E2E caveat above).
---

## RECENT SESSIONS (last 3 — full history in MASTER §7)
- S12 (MERGED 2026-08-08): Real KOT push vs MOCK PetPooja + dev transition tool. pushKot real body;
  ONE petpooja.sendOrder (the real API is a single save_order with order_type H/P/D, not §17's
  sendOrder/sendDineInOrder); buildKotPayload emits an INTERNAL shape (D-010 — no tax model exists,
  ids are placeholders); transition() finally built (architecture §7 specified it, nobody had built
  it — S12 is the FIRST JS caller of transition_order); dev route under APP_ENV==='development';
  PETPOOJA_AUTOCONFIRM (opt-out, default true). Migrations 008 (partial UNIQUE on
  petpooja_order_id) + 009 (record_kot_sent — atomic id-store + kot_sent, re-entrant). FOUR roadmap
  corrections caught pre-code; THREE defects caught in review post-delivery (CJS module cache;
  missing includeMetadata → kot_failed could never fire; early-return guard stranding orders at
  'placed' forever). 96 → 135 tests. T-020 added. Acceptance criterion 2 AMENDED, not ticked.
- S11A (MERGED 2026-06-17): FIRST E2E — Playwright critical-path + reusable webhook simulator.
  menu→cart→checkout→simulated payment.captured→/track Placed, headless in CI on every push.
  3 DEV-only scripts (assertSafeTestDb-guarded), @supabase/ssr cookie-injection auth, anti-false-
  green proven. Caught 3 naive-spec errors. CI fight: D-009 session-pooler + web -p 3000.
  T-018 (rotate exposed service_role key). Messy merge but content correct. Hotspot retired.
- S11 (MERGED 2026-06-16): Order tracking — RLS read policies (007, policies-only) + Realtime UI +
  poll fallback. orders owner-scoped (customer_id=auth.uid()); menu public. /track reads via RLS
  (D-008: no GET route). Verified: anon→0, own→own 3 orders, live advance, offline→poll→restore.
  T-004 resolved, T-017 added.

## POINTER INDEX
- Schema: arch §6 · State machine: §7 · Idempotency: §8 · Queue: §9 · Outbox: §10
- Env vars: §11 · Endpoints: §12 · Order flow: §13 · Fallbacks: §14 · PetPooja: §17
- Transactions/RPCs: §26 · Zod: §27 · Rate limits: §28 · Reconcile: §30 · Admin sec: §32
- Decisions: MASTER §4 · Cuts: MASTER §5 · Risks: MASTER §8 · Debt: MASTER §9
- Environments: MASTER §10 (+ ENVIRONMENTS.md after S14A) · Integrations: MASTER §11
