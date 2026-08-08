# PROJECT_BOOTSTRAP.md — YumYumTree Constitution
> The canonical entry point for any new contributor — AI or human.
> This document explains **what YumYumTree is and how we work on it.** It is deliberately STABLE:
> it changes maybe once per phase, never per session. It contains no current state, no active
> blockers, no "next session" — those are volatile and live in CLAUDE.md and MASTER_EXECUTION_
> CONTEXT.md. When this document and the living files disagree on a *fact about the system's
> current state*, the living files win. This document is the philosophy and the process; they are
> the memory.

---

## 1. PURPOSE OF THIS DOCUMENT

If you are a new conversation, a new AI assistant, or a new human developer, read this first. Its
job is to make you productive in 5–10 minutes without hallucinating decisions or rediscovering
things the team already settled. It teaches you the *system* and the *way we work*. It then points
you to the living documents for everything that changes.

**Do not start proposing or implementing anything until you have followed the Reading Order in §12.**

---

## 2. PROJECT VISION

YumYumTree is a **direct food-ordering platform for one mandi restaurant in Hyderabad** ("Yum Yum
Tree — Arabian Food Court"), across three channels: **web, QR dine-in, and WhatsApp**. It exists to
**replace Swiggy/Zomato's 25–30% commissions** with a system the restaurant **owner runs himself.**

- The owner is the paying client. **300–400 orders/day** is the design target.
- **Done =** the restaurant takes real paid orders end-to-end (menu → pay → kitchen ticket →
  delivery/serve), with the owner operating the admin dashboard **without developer help.**
- This is a **solo build.** One developer (Pranav) owns backend and frontend. Any older reference
  to a second developer is superseded.

The vision is not "build a food-delivery platform." It is "give this one restaurant a system it
owns, that keeps serving food even when every third-party API is down." Every architectural choice
serves that.

---

## 3. ARCHITECTURE OVERVIEW (philosophy + shape only)

> This section gives the *shape and philosophy*. The full technical specification — schema, RPCs,
> endpoints, payloads — lives in **YumYumTree_Full_Context.md**. When you need detail, go there.
> Do not treat this overview as the spec; treat it as the map.

```
        Customer (web / QR / WhatsApp)
                 │
        Next.js frontend (Vercel)
                 │  REST + Supabase browser client (RLS reads)
                 ▼
        Express API (Railway)  ── business logic, server-side pricing, webhook verification
                 │
                 ▼
        Supabase PostgreSQL  ── data + Auth + Realtime + RLS + RPCs (atomic multi-table writes)
                 │
                 ▼
        pg-boss (inside Postgres)  ── async job queue, fed by a transactional outbox
                 │
                 ▼
        External systems (all assumed UNRELIABLE, each with a manual fallback):
          ├── Razorpay    (payments — webhook is truth, UI is decoration)
          ├── PetPooja    (POS / kitchen ticket — KOT push + status callback)
          ├── Shadowfax   (delivery dispatch)
          └── Meta WhatsApp (Phase 2/3 ordering channel)
```

**The reliability philosophy — the load-bearing idea of the whole system:**
External systems are assumed to fail. The restaurant must keep serving food when they do. Therefore:
the webhook is truth (not the browser); every side effect goes through the queue, enqueued in the
same DB transaction as the order write (transactional outbox), so "paid but no kitchen ticket" is
structurally impossible; idempotency is enforced by database constraints, not application code;
every external partner has a manual fallback so a down API degrades gracefully instead of stopping
the kitchen; prices are always computed server-side; order-state transitions are whitelisted and
enforced *in the database*; and reconciliation jobs are the immune system that catches lost
webhooks — never disabled.

**The tech stack (frozen):** Next.js 16 / React 19 / TypeScript / Tailwind / Zustand (web, Vercel);
Node + Express, CommonJS (api, Railway); Supabase Postgres + Auth + Realtime + RLS; pg-boss queue;
Razorpay; PetPooja; Shadowfax; Meta WhatsApp; GitHub Actions CI (api / web / e2e jobs).

---

## 4. CORE PRINCIPLES (why the system is built the way it is)

These explain the *reasoning* behind the design. They are stable. A new contributor who internalizes
these will make choices consistent with the project's direction.

1. **Webhook is truth; the UI is decoration.** Payment is confirmed by the verified Razorpay
   webhook, never by a browser callback. The browser can lie, drop, or be closed.
2. **Every side effect goes through the queue, in the same transaction as the write.** The outbox
   pattern means a committed order *cannot* fail to enqueue its downstream work.
3. **Idempotency by database constraint, not by code.** At-least-once delivery is assumed
   everywhere; UNIQUE constraints make duplicates impossible rather than merely unlikely.
4. **Every external partner has a manual fallback.** A down API produces an admin alert
   ("punch KOT manually", "assign rider manually"), not a stopped kitchen.
5. **Server computes money; the client never does.** Totals/prices come only from DB rows.
6. **State transitions are law, enforced in the database.** Illegal order transitions are rejected
   by Postgres (the `transition_order` RPC), not merely by app code.
7. **Reconciliation is the immune system.** A cron catches payments whose webhook was lost. It is
   never disabled, and it never auto-refunds — it flags for manual review.
8. **One source of truth per fact.** Every fact lives in exactly one authoritative place. Duplication
   is how documentation lies.

---

## 5. SYSTEM INVARIANTS (never allowed to change without an explicit, recorded decision)

These are law. Violating any of them means a session fails review. They are mirrored in CLAUDE.md so
the implementer sees them on every invocation.

- `orders.status` changes **ONLY** via the `transition_order` RPC. Never a raw UPDATE.
- Prices/totals are computed **ONLY** from DB rows. Client numbers are display hints, never trusted.
- Every webhook route: `express.raw` **before** `express.json`, HMAC timing-safe verify on the raw
  bytes, `processed_webhooks` dedupe, fast 200.
- Multi-table writes go through a Postgres RPC. No client-side "transactions."
- No `console.log` (structured logger only). **No secrets/env values in code, logs, or tests, or
  ever pasted into chat.**
- No new dependency without a literal `DEPENDENCY APPROVED:` line in the session prompt.
- Dev-only routes mount solely under `APP_ENV==='development'`.
- Tests must be able to fail. `.skip`/`.only` never merge.
- RLS is deny-all by default; read access is granted only by explicit, reviewed policies.
- Reconciliation **never auto-refunds** — it flags for manual review.

*(The authoritative, current invariant list lives in CLAUDE.md §INVARIANTS. If this list and
CLAUDE.md ever diverge, CLAUDE.md wins and this section gets corrected.)*

---

## 6. REPOSITORY LAYOUT

```
yumyumtree/                       github.com/pranavsaireddy/yumyumtree  (branch: main)
├── apps/
│   ├── api/                      Express backend (CommonJS) — Railway, port 4000
│   │   ├── src/
│   │   │   ├── routes/           HTTP routes (menu, orders, payments, admin, webhooks)
│   │   │   ├── services/         integrations + domain logic (razorpay, petpooja, pricing…)
│   │   │   ├── domain/           pure logic (orderStateMachine…)
│   │   │   ├── queue/            pg-boss: boss, workers, outboxDrain, jobs/*, dlq
│   │   │   ├── middleware/       asyncHandler, errorHandler, auth, validate, rateLimiter
│   │   │   ├── lib/              supabase client, logger, shared helpers
│   │   │   ├── schemas/          Zod request schemas
│   │   │   ├── mocks/            partner mocks (used until real integration + in CI)
│   │   │   └── __tests__/        unit + integration (mirror src; fixtures in mocks)
│   │   ├── scripts/              CLI tools (seedMenu, webhook simulator, seed/cleanup e2e)
│   │   └── db/migrations/        numbered idempotent SQL (applied via SQL editor pre-S14A)
│   └── web/                      Next.js frontend (TS strict) — Vercel, port 3000
│       ├── src/app/              App Router pages (/, /checkout, /track/[orderId]…)
│       ├── src/components/       React components
│       ├── src/lib/              supabase clients, realtime, menu helpers
│       ├── src/store/            Zustand (cart, cart-ui)
│       └── e2e/                  Playwright critical-path tests + helpers
├── packages/types/              shared TS interfaces + Zod schemas
├── packages/utils/              shared helpers
├── CLAUDE.md                    working memory (see §13)
├── MASTER_EXECUTION_CONTEXT.md  historical record (see §13)
└── PROJECT_BOOTSTRAP.md         this file
```

---

## 7. DEVELOPMENT WORKFLOW (how a session runs)

The full detail is in **YumYumTree_Execution_Handbook.md.** The essential loop:

```
0. ORIENT    — read CLAUDE.md current state; confirm main clean + CI green; pick the session.
1. PREP      — read the roadmap session + its V2-patch line. Do every manual prerequisite
               yourself. Resolve ALL ambiguity NOW. Create the branch. Open a FRESH Claude Code
               conversation.
2. PROMPT    — Standing Header + roadmap prompt, corrected for any false premises found in prep.
3. IMPLEMENT — Claude Code builds in natural units; human checkpoint-skims each.
4. SELF-REVIEW — Claude Code runs its self-review + full suite + build; prints an exit report.
5. REVIEW    — human reviews the DIFF, ordered migrations→services→routes→jobs→tests→frontend;
               line-by-line on money/state/auth/crypto; mutation-checks one test.
6. TEST      — human runs the manual checklist LITERALLY, every negative case, on real devices;
               verifies the DB ROW (not the UI) for money paths.
7. FIX LOOP  — failures → same conversation, minimal fix + regression test; diagnose before fixing.
8. GATE      — acceptance criteria 100% · manual checklist 100% · CI GREEN ON THE BRANCH ·
               invariant greps clean · PARKED filed. Binary; no partials.
9. MERGE     — squash-merge to main ONLY after the branch's CI is green.
10. MEMORY   — append a Session History block; rewrite CLAUDE.md current state; log new
               Decisions/Debt/Risks. Committed on a CLEAN tree.
11. CLOSE    — kill the Claude Code conversation (never reopened). Push.
```

**The merge gate is sacred: branch-CI-green is the gate.** Push the branch, watch the *branch's* CI
go green, then squash to main. Skipping this once turned main red; honoring it kept main green
through long, ugly CI fights. If main is ever red, fixing it outranks everything. **Cap: two
sessions per day.** Failed sessions die honestly (branch deleted or frozen `wip/`, failure recorded)
— main never carries half-merged work.

---

## 8. AI COLLABORATION RULES (the methodology — the most valuable artifact here)

This is bigger than YumYumTree; it is the engineering methodology refined over dozens of sessions.
Any AI assistant working on this project follows it:

```
NEVER implement first. Always ground first.

Before producing any plan or prompt:
  1. Read the roadmap session for what's next.
  2. Read the V2 patch line for it (the roadmap alone is not enough — the patch corrects it).
  3. Read the current implementation / actual code — do routes/tables/fields ACTUALLY exist?
  4. Read the memory (CLAUDE.md + MASTER) for prior decisions and debt.
  5. Look for contradictions between the roadmap's assumptions and reality.
  6. Challenge assumptions — if the prompt says "X already exists," verify it does.
  7. ONLY THEN design the session and write the prompt.

Then:
  8. Claude Code implements strictly within scope.
  9. Human reviews the diff (line-by-line on money/state/auth/crypto).
  10. Human tests manually (every negative case; DB row for money).
  11. Push the branch; wait for CI.
  12. Merge ONLY when the branch CI is green.
  13. Update the memory files before the session is "done."
```

The roles: **the human decides, approves, tests, commits, deploys, and holds all secrets.** **The
planning AI (Fable) grounds, plans, writes prompts, reviews on demand, and curates memory** — it
never implements. **Claude Code implements one scoped session, tests, self-reviews, and stops** — a
fresh conversation each time, never talking to Fable directly (everything passes through files the
human controls). **Decisions never delegated to Claude Code:** anything moving/refunding money;
schema changes beyond the session's listed migrations; state-machine edits; new dependencies;
security posture; deleting/weakening tests; anything touching production.

---

## 9. TESTING PHILOSOPHY

- **A test that cannot fail is theater.** Prove tests CAN fail — break the code they cover, kill the
  api mid-E2E — and watch them go red. A green suite that protects nothing is worse than no suite.
- **Layers:** unit (state machine, schemas, pricing — pure logic) · integration (routes, webhooks,
  RPCs against the real dev DB) · E2E (Playwright, the critical money path, in CI on every push) ·
  manual (the human, 100%, every session).
- **Money paths are never trusted without manual verification.** Payment/refund/reconciliation get
  eyes on the DB row and order_events, simulator-driven replay/mismatch/duplicate tests, every time
  they change.
- **Simulators are reusable power tools** (e.g. the Razorpay webhook simulator) — built cleanly,
  prod-fenced with `assertSafeTestDb`, used for manual money-path testing.
- **E2E acceptance = 3 consecutive green local runs** (flakiness hides in the 1-in-3) **plus** green
  in CI.
- **CI is the source of truth.** Local green is a hint; the branch's CI is the arbiter.

---

## 10. DEPLOYMENT PHILOSOPHY

- **Two environments only:** local dev, and (from S14A onward) production on Railway/Vercel. No
  separate staging box — pre-cutover prod with test keys and partner mocks is the rehearsal theater.
- **From S15, merge = deploy.** The merge gate therefore *is* the release gate. One session per
  deploy keeps "what changed?" answerable in one line.
- **Schema is forward-only.** Rollback is a new migration that undoes, never editing an applied one.
- **Rollback app = one-click redeploy of the previous build** (Railway/Vercel), rehearsed.
- **Never test live keys against anything but the production stack, and never before go-live.**

---

## 11. COMMON PITFALLS (every one of these was paid for in real debugging time)

- **Don't use the transaction pooler (`:6543`) with pg-boss** — transaction mode breaks
  LISTEN/NOTIFY + advisory locks. Use the **session pooler (`:5432`)**.
- **CI runners (and IPv4-only home networks) cannot reach Supabase's direct DB host** — it's
  IPv6-only. Use the **session pooler** everywhere for `DATABASE_URL`.
- **Never trust the roadmap without the V2 patch** — the patch corrects real errors in it.
- **Don't assume an endpoint/route/table/field exists** — verify against the actual code before
  writing a prompt that references it. ("No GET route," "no /login redirect," "no simulator" were
  all caught this way; assuming they existed would have produced broken work.)
- **Ground against implementation, not memory.** Memory tells you what *was*; the code tells you
  what *is*.
- **Don't skip manual money-path verification.** Automated green is necessary, not sufficient, for
  anything touching money. Verify the DB row.
- **Never expose secrets in chat or shell commands.** Rotate on any exposure, rotate-first.
- **Sign and send the exact byte-string for webhooks** — never re-serialize (re-serialization
  corrupts signed bytes).
- **Do memory-file commits on a clean tree** — uncommitted memory edits cause merge tangles.
- **When git goes sideways, STOP and read the actual state** (`git branch -a`, `git log`, `reflog`,
  `git ls-files`) before running more commands. The reflog means nothing is truly lost.
- **Make failures legible before fixing them** — dump logs on CI failure; an opaque timeout becomes
  a one-line diagnosis once you can see the boot error.

---

## 12. READING ORDER (every new conversation follows this literally)

```
1. PROJECT_BOOTSTRAP.md        (this file — what the project is + how we work)
2. CLAUDE.md                   (working memory — where we are RIGHT NOW)
3. MASTER_EXECUTION_CONTEXT.md (historical record — decisions, debt, risks, session history)
4. YumYumTree_Full_Context.md  (the technical architecture specification)
5. YumYumTree_Execution_Handbook.md (execution detail — templates, review checklists)
6. The relevant Roadmap session (Implementation_Roadmap.md)
7. The relevant V2 Patch line  (Roadmap_V2_Patch.md — corrects the roadmap)
8. The current implementation  (the actual code for the area you're about to touch)
9. ONLY THEN produce a plan.
```

Step 8 — reading the current implementation — is not optional. It is the step that prevents the
majority of hallucinated assumptions and repeated mistakes. Verify reality before you plan against it.

---

## 13. THE DOCUMENT SYSTEM (which file holds what, and why)

Three kinds of knowledge, three homes, sorted by how often they change:

| Document | Kind of knowledge | Change frequency | Rule |
|---|---|---|---|
| **PROJECT_BOOTSTRAP.md** (this) | Stable philosophy + process | ~once per phase | Explains system + methodology. No current state, no blockers, no "next session." |
| **CLAUDE.md** | Working memory | Every session | Current phase, branch, blockers, focus, integrations, immediate next step. Small, fast, read first for "where are we." |
| **MASTER_EXECUTION_CONTEXT.md** | Historical record | Append-only | Decision / Debt / Risk / Cut registers; session summaries; timeline. The engineering notebook. Never rewritten, never deleted (except Current State, the one rewritten section). |
| **YumYumTree_Full_Context.md** | Technical specification | On architecture change | Schema, RPCs, endpoints, payloads. The spec — not project management, not memory. |
| **YumYumTree_Implementation_Roadmap.md** + **Roadmap_V2_Patch.md** | The plan | On re-planning | "What are we building next?" The patch corrects the roadmap. |
| **YumYumTree_Execution_Handbook.md** | Execution methodology | Rarely | "How do we execute?" Templates, checklists, the session framework. |

**One source of truth per fact.** If two documents state the same fact and drift, that is a bug.
The living files (CLAUDE.md, MASTER) win over this constitution for anything about *current state*;
this constitution and the handbook win for *philosophy and process*; the architecture doc wins for
*technical spec*. When you find a duplication, collapse it to one home and point the others there.

---

## 14. ENGINEERING PHILOSOPHY (the principles behind the principles)

Not architecture. Not process. The values that make the above coherent:

- **One source of truth per fact.** Duplication is how documentation starts lying.
- **Verify before changing.** Read the actual state — code, DB row, git log — before you act on it.
- **Ground against implementation, not memory.** Memory is what was; code is what is.
- **Prefer explicit over clever.** Boring, followable code beats impressive code. If a junior can't
  follow it in five minutes, simplify it.
- **Money-path code requires manual, human verification** — every time it changes, no exceptions.
- **CI should fail loudly, never silently skip.** A test that can't fail, or a skip that hides a
  gap, is a lie told in green.
- **Every significant decision is recorded** — with its *why* and the alternatives rejected — so it
  is never silently re-litigated months later.
- **Every session ends with memory updates.** If it isn't written down, it didn't happen — chat
  history is not memory.
- **Preserve what works unless you intentionally, explicitly break it** — and when you do, record
  the decision.
- **Diagnose before fixing.** Reproduce, hypothesize, verify the cause with evidence, then make the
  minimal change. Never fix by guessing.

These are why YumYumTree is built the way it is. A contributor — human or AI — who holds these will
make decisions that stay consistent with the project's direction, even in situations no document
anticipated.

---

## 15. REFERENCES

- **Current state / where we are now** → `CLAUDE.md`
- **Decisions, debt, risks, cuts, session history** → `MASTER_EXECUTION_CONTEXT.md`
- **Technical architecture (schema, RPCs, endpoints)** → `YumYumTree_Full_Context.md`
- **Execution methodology (templates, checklists)** → `YumYumTree_Execution_Handbook.md`
- **The plan (what's next)** → `YumYumTree_Implementation_Roadmap.md` + `Roadmap_V2_Patch.md`

*This constitution is stable by design. If you are updating it more than once a phase, something
that belongs in the living files has leaked in — move it back out.*
