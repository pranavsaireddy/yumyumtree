# YumYumTree — Execution Handbook
> How one developer, Fable, and Claude Code ship a production system to a paying restaurant.
> Companion to: Architecture v3 · Roadmap v1 · Roadmap V2 Patch (all frozen).
> This document governs **process only**. It never overrides the architecture or roadmap.
 
**The trio:**
- **Pranav (Human)** — product owner, reviewer, approver, manual tester, deployer, keeper of secrets and the owner relationship.
- **Fable (this chat)** — planner and technical lead: session prompts, design rulings, debugging escalation, review second-opinions, post-mortems, memory curation.
- **Claude Code (terminal)** — implementation engineer: writes code strictly inside one session's scope, tests it, self-reviews it, and stops.
**Prime directive:** *Claude Code's output is a proposal until the human has reviewed the diff, run the tests, and executed the manual checklist. Nothing is real until then.*
 
---
 
# PART 1 — HIGH-LEVEL EXECUTION STRATEGY
 
## 1.1 How the three collaborate
 
The shape is a triangle with the human at the top:
 
```
                 HUMAN (decides, approves, tests, deploys)
                /                                  \
        plans with                            implements for
              /                                      \
        FABLE (chat) ── session prompts/diffs ──► CLAUDE CODE (terminal)
        thinks in months                          thinks in one session
```
 
- **Fable ↔ Human:** before every session (prompt + ambiguity resolution), after every session (context curation), and on demand (design rulings, stuck debugging, review second-opinion on pasted diffs). Fable holds the *why* across months.
- **Human ↔ Claude Code:** one fresh Claude Code conversation per session. The human pastes the prompt, supervises checkpoints, reviews the diff, and closes the conversation. Claude Code holds the *how* for one session only.
- **Fable ↔ Claude Code:** never directly. All transfer goes through files the human controls — `CLAUDE.md`, `MASTER_EXECUTION_CONTEXT.md`, and the session prompt. This indirection is a feature: the human sees every instruction the implementer receives.
## 1.2 Responsibility matrix
 
| Concern | Human | Fable | Claude Code |
|---|---|---|---|
| Product decisions, cuts, owner sign-offs | **Owns** | Advises | Never |
| Session sequencing & re-planning | Approves | **Owns** | Never |
| Session prompts | Pastes & supervises | **Drafts** | Consumes |
| Implementation within scope | Reviews | — | **Owns** |
| Test authorship | Verifies tests can fail | Specifies coverage | **Writes** |
| Manual testing | **Owns (100%)** | Writes checklists | Never claims it |
| Code review | **Owns final** | Second opinion on demand | Self-review first pass |
| Merges & deploys | **Owns** | — | Never |
| Secrets, env values, dashboards | **Owns exclusively** | Never sees values | Never sees values |
| Memory files | Approves edits | **Curates** | Reads; proposes session-history block only |
| Debugging | Reproduces & decides | Diagnoses hard cases | Instruments & fixes minimally |
 
## 1.3 Decisions NEVER delegated to Claude Code
 
1. Anything that moves or refunds **money** (flows may be implemented; the *rules* are frozen by architecture + roadmap).
2. **Schema or migration changes** beyond the current session's explicitly listed migrations; touching any migration already applied to prod.
3. **State machine** edits (the §7 whitelist is law; changing it is a Fable+human decision recorded in the Decisions Register).
4. **New dependencies.** A dependency exists only if the session prompt contains the literal line `DEPENDENCY APPROVED: <name>@<range>`.
5. **Security posture:** auth flows, RLS policies, CORS origins, rate-limit numbers, webhook verification logic — implement to spec, never "improve".
6. **Deleting or weakening tests**, skipping CI, or marking tests `.skip` to get green.
7. **Anything touching production**: env values, dashboards, live keys, the migration runner against prod.
8. Product scope: features, cuts, copy that makes promises (refund timelines, delivery radius).
9. **Version upgrades** of Node, Next, Supabase client, pg-boss, Razorpay SDK.
10. Rewriting files outside the session's Files-Expected list "while I was in there".
## 1.4 Decisions Claude Code may make freely
 
Variable/function naming · file organization *within* the prescribed structure · error-message and log-message copy (matching the established contract) · test-case enumeration beyond the required minimum · choice of loop/map/reduce style · extracting a private helper used ≥2 times *within the same module* · TypeScript type refinements · comment placement · ordering of pure functions in a file. Rule of thumb: **reversible in five minutes, invisible at the API boundary, costs nothing to undo → Claude decides. Everything else → stop and ask.**
 
## 1.5 What must always live in project memory
 
(Full spec in Part 4.) Non-negotiable contents: the invariants list · every decision with its *why* · every session's outcome block · the two owner-signed cuts · environment model & key placement · external-integration status (PetPooja/Shadowfax/Meta/Razorpay) · open risks · known debt · deployment history · the conventions Claude must obey. **If it isn't in memory, it doesn't exist** — chat history (this conversation included) is not memory; anything worth keeping gets written into the files.
 
## 1.6 How context evolves
 
Three rhythms:
- **Per session (append):** one Session History block + Current State rewrite + any new decision/debt/risk entries. ≤10 minutes, done before the next session may start.
- **Weekly (curate, with Fable):** prune Current State, close resolved risks (marked, never deleted), verify `CLAUDE.md` is still ≤ ~400 lines and still true, groom the debt list.
- **Per phase (snapshot):** at each roadmap phase boundary, a one-paragraph "Phase X retrospective" in MASTER — what surprised us, what the next phase should fear.
Context grows by **appending facts and rewriting only the Current State**. History is immutable.
 
---
 
# PART 2 — SESSION EXECUTION FRAMEWORK
 
The same seven stages for all 31 sessions. Total wall-clock per median session: **one focused block (3–4h)** — roughly 30m prep · 60–120m implementation · 30–45m review · 30–60m testing · 15m closeout.
 
## Stage 1 — BEFORE Claude Code is invoked (≈30 min, human + Fable)
1. Read the session in Roadmap v1 **plus** its diff line in the V2 Patch's Session Modifications table.
2. Complete every **Pre-Session Prerequisite** yourself (SQL runs, dashboard clicks, accounts, env vars). Claude Code never does these and must never be asked to.
3. Verify the previous checkpoint: `git status` clean on `main`, CI green, both servers boot.
4. Assemble the prompt: v1 session prompt + patch diff line + the Standing Header (Part 3). If *anything* is ambiguous, resolve it with Fable **now** — ambiguity sent to Claude Code becomes invented requirements.
5. Create the branch: `git checkout -b s<NN>-<slug>`.
6. Open a **fresh** Claude Code conversation. Never reuse yesterday's.
## Stage 2 — DURING implementation (Claude Code works, human supervises)
- Paste the prompt. Let Claude work in natural units (a migration, a service, a route + its test).
- **Checkpoint discipline:** at each natural pause, skim what was just produced. Catch scope drift at minute 15, not minute 90.
- If Claude asks a question → answer factually or say "out of scope, proceed without it". If Claude *announces* it's adding something unrequested → "Stop. Out of scope. List it under PARKED instead."
- Never debug by letting Claude rewrite wholesale mid-session. A stuck implementation pauses for the Debugging Template (Part 3), or escalates to Fable with the exact error + relevant file.
- Claude finishes by running the full test suite and the build, then executes the **Self-Review Template** and prints its report.
## Stage 3 — AFTER implementation (gate before human review)
Claude Code's exit announcement must contain: files created/modified list vs Files-Expected · test results (names, counts, failures=0) · the self-review report · a PARKED list (out-of-scope items it noticed but did not build) · proposed commit message. Missing any of these → not done.
 
## Stage 4 — REVIEW (human, 30–45 min, the Review Checklist in Part 3)
- Review the **diff**, not the files: `git diff main --stat` then file-by-file in this order: **migrations → services → routes/webhooks → queue/jobs → tests → frontend**.
- Line-by-line where money/state/auth/crypto live. Skim where markup lives.
- Reject ruthlessly: anything outside Files-Expected, any unapproved dependency, any invariant violation → Claude removes it (or it moves to PARKED) before anything else proceeds.
- Unsure about a chunk? Paste it to **Fable** with "review this against architecture §X" before approving. The explain-back rule applies: *if you cannot explain a file you're about to merge, you don't merge it yet.*
## Stage 5 — TESTING (human, the session's Manual Testing Checklist, literally)
- Run automated first: `npm test` (api), build (web), CI on the pushed branch.
- Then execute every manual step **in order, exactly as written**, including the destructive/negative ones (wrong signature, replay, foreign token). Manual checklists exist because these are the steps automation can't be trusted to mean.
- Any failure → Stage 6-fix loop, not a shrug.
## Stage 6 — FIX LOOP & BEFORE MERGE
- Failures go back to the **same** Claude Code conversation with the Debugging Template — minimal fix + a regression test, never a rewrite.
- Merge gate (all true): every Acceptance Criterion ticked · manual checklist 100% · CI green on the branch · self-review + human review done · no PARKED item silently implemented · context-update block drafted.
- Squash-merge to `main` with the roadmap's commit message. `main` is now the new checkpoint and is deployable by definition.
## Stage 7 — BEFORE THE NEXT SESSION (≈15 min)
1. Append the Session History block to `MASTER_EXECUTION_CONTEXT.md`; rewrite **Current State**; add any Decisions/Debt/Risks born this session; copy the slim version into `CLAUDE.md`'s recent-sessions window.
2. Push; verify CI + (post-S15) the auto-deploy + smoke.
3. Close the Claude Code conversation. It is never reopened.
4. File PARKED items: each becomes a Debt entry, a future-session note, or is explicitly discarded — never an unwritten memory.
5. Decide the next session (dependency graph) — or stop for the day. **Two sessions per day is the hard cap**; review quality dies on the third.
**Failed-session rule:** if the merge gate cannot be met inside the block + one fix loop, `git checkout main && git branch -D s<NN>-…` (or park the branch as `wip/s<NN>` untouched), write a Session History block stating *failed + why*, and bring the failure to Fable before retrying. A failed session that's documented costs a day; a half-merged one costs a month.
 
---
 
# PART 3 — CLAUDE CODE MANAGEMENT
 
## 3.1 Preventing scope creep
- Every prompt carries explicit **Out of Scope** + the Standing Header's stop-rule: *"If you believe something outside scope is required, STOP and list it under PARKED. Building it is failure."*
- Files-Expected is a contract: diffs touching unlisted files need a one-line justification in the exit announcement or they're reverted.
- The human's checkpoint skims (Stage 2) catch drift early; the diff review (Stage 4) catches the rest. Creep that survives both becomes a PARKED/Debt entry — visible, decided, never accidental.
## 3.2 Preventing architectural drift
- The **Invariants** block in `CLAUDE.md` (Part 4) is in every Claude Code context window by default. It is short, grep-enforceable, and law.
- Weekly **invariant audit** (human, 5 min) — examples:
  `grep -rn "console.log" apps/api/src` → must be empty;
  `grep -rn "status *= *'" apps/api/src --include="*.js" | grep -v transition` → orders.status mutations outside the RPC path;
  `grep -rn "addons" apps/api/src packages` → the v1 cut stays cut.
- Any drift found → fixed via a hotfix mini-ritual (Part 6) and, if Claude caused it, the invariant's wording gets sharpened.
## 3.3 Preventing overengineering
Standing rules (in the header): **boring code wins** · no abstraction before the third concrete use · no config systems, plugin patterns, generics, or "future-proofing" unless the roadmap says so · functions over classes unless state demands otherwise · if a junior couldn't follow the file in five minutes, simplify it. Review heuristic: *every layer of indirection must name the session that needed it.*
 
## 3.4 Preventing duplicate abstractions
- Prompt rule: *"Before creating any helper/util/service, search `src/lib`, `src/services`, `packages/` for an existing one and reuse or extend it. State in your exit report which existing helpers you reused."*
- Review checklist item: new helper? → 30-second grep for a twin.
- Phase-boundary dedup sweep (15 min with Fable): list `lib/` + `utils` exports, merge twins as a hotfix.
## 3.5 Keeping Claude on the current session only
- **One session = one conversation = one branch = one prompt.** No "while we're here", no carrying context between sessions — `CLAUDE.md` is the only bridge.
- Future-feature mentions in prompts are forbidden except as Out-of-Scope lines. Claude builds toward what exists, not what's coming.
## 3.6 Quality consistency across months
Consistency comes from **written conventions + CI + templates**, not memory: the error contract, logging rules, test style, and file-structure rules live in `CLAUDE.md` Conventions; CI enforces tests/lint/build identically in month one and month six; the same five templates wrap every interaction. When a convention changes (rare, Fable+human decision), it changes in the file first, and the next session inherits it automatically.
 
## 3.7 Reviewing Claude-generated code efficiently
- **Diff-first, ordered, time-boxed (45 min cap).** Order: migrations → services → routes/webhooks → jobs → tests → frontend.
- **Read line-by-line:** anything with `crypto`, money math, `status`, auth middleware, RLS SQL, webhook handlers, RPC bodies, idempotency logic.
- **Skim:** JSX markup, Tailwind classes, copy strings, test fixtures.
- **Tests are first-class review targets:** for each test ask *"can this fail?"* Spot-check one per session by deliberately breaking the code it covers — the test must go red (the mutation check, 3 minutes, kills test-theater).
- When uncertain, paste the chunk to Fable — a second model reviewing the first is cheap and catches plausible-but-wrong code the author-model is blind to.
## 3.8 Templates
 
### T1 — Standing Session Header (prepend to every implementation prompt)
```
Project: YumYumTree. Read CLAUDE.md fully before anything else; obey its INVARIANTS and
CONVENTIONS absolutely. Sources of truth: YumYumTree_Full_Context.md (architecture v3),
YumYumTree_Implementation_Roadmap.md + YumYumTree_Roadmap_V2_Patch.md (this session's spec).
 
Rules of engagement:
1. Build ONLY this session's scope. If anything outside scope seems necessary, STOP and
   record it under a PARKED heading — building it is failure.
2. Touch only the Files Expected; justify any other file in your exit report.
3. New dependencies exist only via a literal "DEPENDENCY APPROVED:" line below. None? None.
4. Boring code wins: no abstraction before third use, no config/plugin/generic machinery,
   reuse existing helpers (search src/lib, src/services, packages/ first and report reuse).
5. Never: console.log · raw orders.status writes (transition_order only) · client-trusted
   prices · secrets or env values in code/logs · weakening or skipping tests.
6. Ask at most clarifying questions that block progress; otherwise proceed with the spec.
7. Finish = full test suite run + build + Self-Review (T2) + exit report
   (files vs expected · test results · self-review · PARKED · proposed commit message).
```
 
### T2 — Self-Review Template (Claude runs after implementing, before the human looks)
```
Self-review your diff against these gates and print a table of PASS/FAIL with one line each:
1. Scope: every changed file is in Files Expected (or justified). No PARKED item was built.
2. Invariants: grep your own diff for console.log, direct status writes, client price use,
   hardcoded URLs/secrets, addons — all absent.
3. Error contract: every thrown/returned error matches { error, code } with correct status.
4. Tests: every new behavior has a test that FAILS if the behavior breaks (name the test ↔
   behavior pairs). Full suite green. No .skip/.only.
5. Idempotency/atomicity: any DB write path re-runnable safely? Multi-table writes via RPC?
6. Security: inputs validated at the boundary; auth on every non-public route you touched;
   nothing logged that contains tokens, signatures, or PII beyond convention.
7. Simplicity: name any abstraction you added and the THREE uses that justify it, or inline it.
Fix every FAIL before reporting. Then produce the exit report.
```
 
### T3 — Human Review Checklist (paper copy at the desk)
```
□ Branch correct; diff --stat matches Files Expected; nothing mysterious.
□ Migrations: idempotent, match architecture §6/§26 column-for-column, runner-compatible.
□ Money/state/auth/webhook code read LINE BY LINE; everything else skimmed.
□ Invariant greps on the diff: console.log / status= / addons / hardcoded URL / secret-like.
□ New deps == approved deps. package-lock diff sane.
□ Tests: ran them myself; mutation-checked one (broke code → test went red).
□ Exit report complete: PARKED list reviewed; each item filed or discarded deliberately.
□ I can explain every file I'm merging. (Can't? → Fable walk-through first.)
□ Acceptance criteria all tickable after manual testing — else back to fix loop.
```
 
### T4 — Debugging Template (for any failure, in the same session conversation)
```
BUG. Do not refactor. Do not rewrite. Follow exactly:
1. REPRODUCE: state the failing command/test and paste the exact error/output.
2. HYPOTHESIZE: list the 2–3 most likely causes, ranked, citing specific lines.
3. VERIFY: add temporary instrumentation or a focused test to confirm ONE hypothesis.
   Show the evidence.
4. FIX: the minimal change that addresses the confirmed cause. Diff should be small.
5. REGRESSION-PROOF: add/extend a test that fails on the old code, passes now. Name it.
6. CLEAN: remove instrumentation. Run the FULL suite. Report: cause → fix → test.
If two fix attempts fail, STOP and produce a diagnosis report instead (symptoms, evidence,
ruled-out causes, files involved) — escalation to the tech lead happens outside this chat.
```
 
### T5 — Refactoring Template (rare; only as its own mini-session)
```
REFACTOR: <one-sentence goal>. Behavior-preserving — zero functional change.
Locks: run the full suite BEFORE touching anything and paste the green summary; the same
suite must be green AFTER with zero test edits (test changes = you changed behavior = abort).
Scope: only <files>. Out of scope: everything else, all renames beyond <list>, any new deps.
Method: smallest possible steps; after each step run the affected tests.
Exit: before/after suite summaries, diff --stat, one paragraph on what got simpler and why
this was worth a session. If it didn't get simpler, say so and we revert.
```
 
---
 
# PART 4 — PROJECT MEMORY SYSTEM
 
Two files, two jobs:
 
| File | Job | Size discipline | Who auto-reads it |
|---|---|---|---|
| `CLAUDE.md` | The working set: what Claude Code must know on every single invocation | **≤ ~400 lines, curated** | Claude Code (automatic) |
| `MASTER_EXECUTION_CONTEXT.md` | The archive: everything that has ever been true, decided, broken, or shipped | Unbounded, append-mostly | Claude Code only when the prompt says "read section X"; Fable + human always |
 
`CLAUDE.md` is a *cache* of MASTER. When they disagree, MASTER wins and `CLAUDE.md` gets fixed.
 
## 4.1 MASTER_EXECUTION_CONTEXT.md — section spec
 
```
1. NORTH STAR                  (frozen)
2. ARCHITECTURE MEMORY         (pointers + invariants, never duplication)
3. CONVENTIONS & INVARIANTS    (the enforceable law)
4. DECISIONS REGISTER          (append-only)
5. CUTS REGISTER               (append-only, owner-signed)
6. CURRENT STATE               (rewritten every session)
7. SESSION HISTORY             (append-only)
8. OPEN RISKS                  (live list; closed ≠ deleted)
9. KNOWN TECHNICAL DEBT        (live list; resolved ≠ deleted)
10. ENVIRONMENT MODEL          (rewritten on change)
11. EXTERNAL INTEGRATION STATUS (rewritten on change)
12. DEPLOYMENT HISTORY         (append-only)
13. PHASE RETROSPECTIVES       (append-only, one paragraph each)
```
 
**1. North Star** — three sentences: what YumYumTree is, who pays for it, what done means. Written once. Never edited. Its job is to stop month-four drift toward building a platform instead of a restaurant's ordering system.
 
**2. Architecture Memory** — NOT a copy of the architecture. Pointers ("orders schema: arch §6 · transitions: §7 · idempotency: §8") plus the short list of *load-bearing facts* that bite when forgotten: webhook-raw-before-json, pg-boss needs the 5432 direct string, PetPooja can't sync add-ons, Supabase free tier pauses after 7 idle days, Realtime respects RLS. If a fact has caused or will cause a 2am incident, it lives here.
 
**3. Conventions & Invariants** — the law Claude obeys, written grep-enforceable:
```
INVARIANTS (violation = the session fails review)
- orders.status changes ONLY via transition_order RPC. Never a raw UPDATE.
- Prices/totals computed ONLY from DB rows. Client numbers are display hints.
- Every webhook route: express.raw mount BEFORE express.json, HMAC timing-safe verify,
  processed_webhooks dedupe, fast 200.
- Multi-table writes go through a Postgres RPC. No client-side "transactions".
- No console.log (pino only). No secrets/env values in code, logs, or tests.
- No new dependency without "DEPENDENCY APPROVED:" in the session prompt.
- addons are CUT (Register #2): the word appearing in new order-path code is a bug.
- Dev-only routes mount solely under APP_ENV==='development'.
- Tests must be able to fail; .skip/.only never merge.
CONVENTIONS
- Errors: { error, code } + correct HTTP status, thrown via asyncHandler.
- IDs are uuids; money in rupees (numeric) in DB, paise (int) only at the Razorpay edge.
- File layout per arch §5; tests mirror src; fixtures under src/mocks.
```
 
**4. Decisions Register** — append-only, numbered, four lines each:
```
D-014 · 2026-06-20 · pg-boss over Redis/BullMQ
Why: same-transaction enqueue kills lost-job class; zero new infra at 400 orders/day.
Revisit-if: sustained >50 jobs/sec.
Decided-by: Fable proposal, human approved.
```
Every "why did we…?" six months from now is answered here or it's answered by archaeology.
 
**5. Cuts Register** — the owner-signed product cuts (#1 notifications, #2 add-ons, #3 kitchen-progression model when D2 resolves). Each entry: what was cut, the v1 substitute, revisit date, owner initials + date. **A cut without a signature line is not a cut; it's a forgotten feature.**
 
**6. Current State** — the only fully-rewritten section. Ten lines max: phase, last session merged, next session, branch state, CI state, external blockers with last-chased date, anything broken-but-known. This is what Stage 1 reads to orient.
 
**7. Session History** — the append-only spine: every session's context-update block (the roadmap pre-writes these), including **failed sessions** with their why. Immutable. This section *is* the project's memory of itself.
 
**8. Open Risks** — `R-### · risk · likelihood/impact · trigger-to-watch · owner · status`. Closing a risk = status→closed + one line of how. Deleting a risk line is forbidden — closed risks are how you learn your own false alarms.
 
**9. Known Technical Debt** — every PARKED item, every "good enough for v1", every TODO that survived a merge: `T-### · what · where · cost-of-ignoring · planned-repayment (session/phase/never)`. Resolved items get struck through with the resolving session number, never deleted.
 
**10. Environment Model** — the live truth of `ENVIRONMENTS.md` summarized: which Supabase/Railway/Vercel env exists, which keys live where, PROD_DB_HOST value, migration ledger state per env. Rewritten on change, change noted in Deployment History.
 
**11. External Integration Status** — one block per partner (PetPooja, Shadowfax, Meta, Razorpay, domain): status, credentials held y/n, mode flag value per env, last contact date, next chase date. This section is why blockers get chased instead of remembered.
 
**12. Deployment History** — append-only: `date · git sha · sessions included · migrations applied · smoke result · rollbacks (why)`. The first question in any incident is "what changed?" — this section is the answer in ten seconds.
 
**13. Phase Retrospectives** — one paragraph at each phase boundary (Part 1.6).
 
## 4.2 Update protocol
 
| Section | Writer | When | Mutation rule |
|---|---|---|---|
| North Star | human, once | day 0 | frozen |
| Arch Memory / Conventions | Fable drafts, human approves | when a fact earns its place | edit allowed, additions logged |
| Decisions / Cuts / Session History / Deploy History / Retros | Fable drafts, human pastes | at the moment of the event | **append-only** |
| Current State | human (30 sec) | Stage 7, every session | full rewrite |
| Risks / Debt | either | as discovered / resolved | append; status edits; never delete |
| Environment / Integration Status | human | on any real-world change | rewrite + Deploy History note |
 
**Never removed, ever:** decisions, cuts, session history, deployment history, security incidents, debt entries. The archive's value is that it cannot lie by omission.
 
## 4.3 How Claude Code consumes memory
 
- `CLAUDE.md` (auto-read) contains: North Star · Invariants & Conventions (full) · Current State · the last 3 session blocks · a pointer index into MASTER. That's the whole working set — small enough to never fall out of context, true enough to never mislead.
- Session prompts add targeted pulls: *"Read MASTER_EXECUTION_CONTEXT.md → Decisions D-009/D-014 and Integration Status → PetPooja before starting."* Claude reads archives on demand, not by default.
- Claude Code **proposes** memory (its exit report's context block); only the human commits it. Claude never edits MASTER directly — the implementer does not write its own history.
---
 
# PART 5 — TESTING STRATEGY
 
## 5.1 Division of labor
 
| Layer | Authored by | Executed by | Trust level |
|---|---|---|---|
| Unit (state machine, schemas, pricing, jobs) | Claude Code | CI + Claude, every session | Trust after mutation spot-check |
| Integration (routes, webhooks, RPCs vs dev DB) | Claude Code | CI (gated) + human locally | Trust after reading the assertions |
| E2E (S11A critical path) | Claude Code | CI + human (headed, occasionally) | Trust the red, verify the green pre-launch |
| Simulators (razorpay/shadowfax scripts) | Claude Code | **Human only** | These are manual-testing power tools |
| Manual checklists | Roadmap (Fable) | **Human only, 100%** | The ground truth |
 
## 5.2 What Claude tests automatically (every session, no exceptions)
The session's specified suites · the **full** existing suite (regression) · the build · its own diff via T2 self-review greps. Claude reports names and counts, never just "tests pass".
 
## 5.3 What the human tests manually
Every Manual Testing Checklist step, literally — and always personally for: any flow where **money moves or is promised** · webhook behavior via simulators (signature reject, replay, mismatch) · RLS/auth boundaries (the foreign-token and anon-key probes) · anything **irreversible** (migrations on real envs, refunds, QR print files, go-live steps) · real-device UX at 375px · the physical world (KOT printing, QR scanning, rider handoff).
 
## 5.4 Never trusted without manual verification
1. "All tests pass" — run them yourself; CI is the arbiter, Claude's claim is a hint.
2. Payment confirmation, refund, and cancellation paths — simulator-driven, eyes on order_events.
3. State-machine enforcement — attempt the illegal transition yourself once per phase.
4. RLS — the anon-key zero-rows probe at S1/S5/S6/S11 checkpoints.
5. Idempotency — fire the duplicate (webhook replay, double-submit) with your own hands.
6. Anything Claude says about an **external API's** behavior — verify against real docs or the real sandbox.
7. Destructive operations: migration runner against prod, backup restore, rate-limit lockouts.
## 5.5 Integration-test-required features
Payment webhook (sig/replay/mismatch/confirm) · delivery webhook (dedupe, out-of-order) · order creation (idempotency key, rogue prices, loyalty reserve) · RPCs at the SQL layer (confirm_order double-call, illegal transition, loyalty award/restore — T3 finding) · auth + adminAuth walls · rate limiters · outbox drain fan-out.
 
## 5.6 E2E-required features
S11A's money path (continuous, in CI) · pre-launch one-time headed runs: QR dine-in scan→served · loyalty earn→redeem→restore · admin retry-KOT drill · WhatsApp order (if launching with S24). E2E is for *journeys*; everything narrower belongs to integration tests.
 
## 5.7 Bug documentation & tracking
GitHub Issues, three labels: `severity/{blocker,major,minor}`, `area/<module>`, `session/S<NN>`. Template:
```
WHAT: one sentence.  FOUND: session/checklist step.  REPRO: exact commands/clicks.
EXPECTED vs ACTUAL.  EVIDENCE: error text, order_id, event rows.
FIX: (filled at close) cause → change → REGRESSION TEST NAME.
```
**Iron rule:** a bug found after merge closes only with a named regression test. In-session failures aren't bugs — they're Stage 6; only escapes earn an issue. Recurring areas (2+ escapes) get a risk entry and a Fable design review.
 
## 5.8 Standing checklists
 
**Pre-merge gate (every session)** — CI green · full suite locally green · acceptance criteria 100% · manual checklist 100% · mutation spot-check done · invariant greps clean on the diff · PARKED filed · context block drafted.
 
**Money-path deep check (S7–S10, S14, S17, S19, S24, and any session touching them)** — duplicate idempotency key → one order · simulator replay → one effect set · amount mismatch → flagged not confirmed · totals recomputed server-side (tamper test) · refund/restore leaves ledger == balance · order_events tells the whole story afterward.
 
---
 
# PART 6 — RELEASE STRATEGY
 
## 6.1 Cadence
- **Before S15:** nothing deploys; main is "deployable" in the sense of *boots clean + CI green* after every session.
- **S15 onward: merge = deploy.** Railway/Vercel auto-deploy `main`; therefore the merge gate *is* the release gate. One session per deploy keeps "what changed?" answerable in one line.
- Production "updates" = every merged session. Risky surface ships dark behind the existing env flags (`*_MODE`, `PETPOOJA_AUTOCONFIRM`, `NEXT_PUBLIC_DISABLE_CHECKOUT`) rather than long-lived feature branches.
## 6.2 Staging
Per Patch R2 there is no third environment: **local dev** is where sessions prove themselves; **pre-cutover prod** (test Razorpay keys, partner mocks) is the staging theater for S15–S24A; after cutover, the mock-mode flags remain the rehearsal mechanism for partner changes. Never test live keys against anything but the production stack, and never before S25.
 
## 6.3 Rollback
- **App:** Railway → redeploy previous build; Vercel → instant rollback. Both are one click and rehearsed in DEPLOY.md. Target: <5 minutes.
- **Schema:** forward-only. Rollback = a new migration that undoes, never editing applied files (checksums forbid it anyway). **Destructive migrations** (drop/alter-narrowing) require: fresh S14B backup verified *that day* + their own session + a written down-path before the up-path runs.
- **Data:** S14B restore drill is the floor. An incident that needs data rollback triggers the BACKUPS.md runbook, not improvisation.
- Every rollback gets a Deployment History line + a Fable post-mortem paragraph.
## 6.4 Failed sessions & partial work
- Merge gate unreachable → branch dies (`git branch -D`) or parks as `wip/s<NN>` **frozen**, main untouched, Session History records the failure honestly, Fable hears about it before any retry. Retry = fresh branch, fresh conversation, revised prompt.
- `wip/` branches expire in 7 days: finish, fold into a future session, or delete. Main never waits for anyone.
- **Hotfix mini-ritual** (for escapes between sessions): branch `hotfix/<slug>` → T4 debugging template → regression test → human review of the (small) diff → manual verify of the one behavior → merge → Deployment History + Debt/Decision note if relevant. A hotfix that exceeds ~50 lines or touches money/state is not a hotfix — it's an unplanned session and gets the full ritual.
## 6.5 Keeping main deployable
The mechanisms, in order of force: the Stage-6 merge gate (human) · CI required check (machine) · squash merges only (one session = one revertible commit) · post-deploy smoke (`scripts/smoke.js`) immediately after every auto-deploy · the failed-session rule (broken work cannot reach main by construction). If main is ever red, fixing main outranks every session, every feature, every deadline.
 
---
 
# PART 7 — AI-ASSISTED DEVELOPMENT RISKS
 
Ten risks, each with detection · prevention · mitigation. The first two are the ones that sink projects like this.
 
**R1 — Plausible-but-wrong code in critical paths** (HMAC verification, money math, SQL transactions, idempotency). The code reads perfectly, reviews well at a skim, and is subtly wrong.
- *Detect:* line-by-line review of crypto/money/state files (T3); negative-path manual tests (wrong signature, replay, tampered amount) every time those files change; Fable second-opinion on any pasted critical chunk.
- *Prevent:* architecture pins the exact patterns (timing-safe compare, raw-body, RPC atomicity) so Claude copies law instead of inventing; tests asserting *behavior* (replay ⇒ one effect set) not implementation.
- *Mitigate:* simulators make the wrongness reproducible in minutes; reconcile cron + order_events catch money drift in production; hotfix ritual + regression test close the hole permanently.
**R2 — Test theater.** Suites that mock everything, assert mocks, and cannot fail — green forever, protecting nothing.
- *Detect:* the mutation spot-check (break the code, demand red) every session; review asks "can this fail?" per test; coverage of *negative* paths reviewed explicitly.
- *Prevent:* T2 forces Claude to name test ↔ behavior pairs; integration tests run against the real dev DB, not a mocked client; `.skip/.only` ban.
- *Mitigate:* any escape (R5.7) closes with a real regression test, ratcheting the suite toward honesty.
**R3 — Silent scope expansion.** "While I was in there" — extra endpoints, extra options, refactors nobody asked for.
- *Detect:* `diff --stat` vs Files-Expected; checkpoint skims at minute 15.
- *Prevent:* Out-of-Scope lists + PARKED stop-rule in every prompt; one-session-one-conversation.
- *Mitigate:* revert unrequested files without debate; PARKED → Debt register, decided deliberately later.
**R4 — Hallucinated APIs & version drift.** Claude "remembers" a pg-boss/Supabase/Meta API that doesn't exist in the installed version, or codes against last year's Razorpay payload.
- *Detect:* it fails at runtime in Stage 5, not in production — because manual checklists exercise the real integration; unfamiliar API in review → 60-second docs check.
- *Prevent:* versions pinned in lockfile; prompts say "verify against the installed version / the pasted real docs"; S21/S22 prompts literally require pasted vendor docs before running.
- *Mitigate:* typed error wrappers per partner make API mismatches loud; mock-mode flags keep a working fallback while the live adapter is corrected.
**R5 — Convention & context drift across months.** Month-five Claude sessions slowly diverge: new error shapes, parallel helpers, fading invariants.
- *Detect:* weekly invariant greps; phase-boundary dedup sweep; review checklist's "new helper? grep for a twin".
- *Prevent:* CLAUDE.md is small enough to stay fully in context; conventions live in one place and prompts never restate (and thus never fork) them.
- *Mitigate:* drift found → fix as hotfix + sharpen the invariant's wording so the same drift can't recur unnamed.
**R6 — Security regressions to "make it work."** Loosened CORS, broadened RLS, auth shortcuts in tests that leak into src, secrets pasted into code or logs.
- *Detect:* secret-pattern grep + detect-secrets pre-commit; review reads every auth/RLS/CORS diff line; anon-key probes at checkpoints.
- *Prevent:* never-delegate list item 5; secrets exist only in env panels the human controls — Claude has literally nothing to leak; security-relevant numbers (limits, origins) are spec, not knobs.
- *Mitigate:* rotation checklist (arch §29) executed the moment exposure is suspected; Sentry alert on signature-failure spikes.
**R7 — Dependency sprawl.** Each session adds "just one" package; month six has 40 transitive worlds to patch.
- *Detect:* package-lock diff reviewed every session; quarterly `npm audit` + dependency count in the phase retro.
- *Prevent:* the `DEPENDENCY APPROVED:` literal; default answer is no — the stack was chosen to be sufficient.
- *Mitigate:* unapproved deps reverted on sight; approved-but-regretted ones get a Debt entry with a removal plan.
**R8 — Velocity addiction.** The ritual works, confidence grows, steps start getting skipped — usually manual testing first, then review depth. The system fails exactly where verification stopped.
- *Detect:* honesty in Session History (was the checklist 100%?); escapes clustering (2+ bugs from one session = a skipped step somewhere).
- *Prevent:* the 2-sessions/day hard cap; merge gate is binary, not vibes; checklists on paper, ticked with a pen.
- *Mitigate:* after any escape, the next session runs at deliberately reduced pace with full ceremony; Fable retro names which step was thinned.
**R9 — Team-of-one risks.** Bus factor of one; no second reviewer; burnout; knowledge living in chat scrollback and one human head.
- *Detect:* the explain-back rule failing ("I can't explain this file") is the early alarm; Current State going stale >3 days signals overload.
- *Prevent:* MASTER + runbooks (DEPLOY/BACKUPS/GO_LIVE/ENVIRONMENTS) are written so Anudeep-level context could operate the system; Fable serves as the standing second reviewer for anything critical; the cap protects the human as much as the code.
- *Mitigate:* everything needed to run prod for a week without the developer exists in the repo; weekly curation keeps it current; owner has the admin runbook for service-hours incidents.
**R10 — A codebase only Claude understands.** Long-term maintainability dies if the human becomes a merge operator instead of an engineer.
- *Detect:* explain-back failures; reviews finishing suspiciously fast; dread when opening a module.
- *Prevent:* boring-code rules keep the bar at "junior follows it in five minutes"; the human walks one full vertical slice with Fable at every phase boundary; file-top comments must say *why*, and review checks them.
- *Mitigate:* any opaque module gets a dedicated Fable walk-through session and, if needed, a T5 simplification mini-session — treated as debt repayment, not vanity.
---
 
# PART 8 — THE IDEAL EXECUTION LOOP
 
The refined loop, one cycle per session, all 31 sessions. Times are medians; [L] sessions stretch implementation, never the gates.
 
```
 0. ORIENT (5m) ······· Read MASTER → Current State. Confirm CI green, main clean,
                         yesterday's context committed. Pick the session per the graph.
 1. PREP (25m) ········· Roadmap session + V2 patch diff line. Do every manual
                         prerequisite yourself. Resolve ANY ambiguity with Fable now.
 2. PROMPT (5m) ········ T1 Standing Header + v1 prompt + patch line (+ targeted MASTER
                         reads, + pasted vendor docs for S21/S22). Branch s<NN>-<slug>.
                         Fresh Claude Code conversation.
 3. IMPLEMENT (60–120m)· Claude builds in natural units. You checkpoint-skim each unit.
                         Drift → "Stop. PARKED." Stuck → T4, never rewrites.
 4. SELF-REVIEW (10m) ·· Claude runs T2, full suite, build → exit report
                         (files/tests/PARKED/commit msg). Missing pieces = not done.
 5. HUMAN REVIEW (30–45m) T3 checklist. Diff-first, migrations→money→tests→UI order.
                         Line-by-line where it's dangerous. Mutation-check one test.
                         Unsure → paste to Fable. Can't explain it → don't merge it.
 6. MANUAL TEST (30–60m) Automated suites yourself first, then the session's checklist
                         LITERALLY — every negative case, every replay, on a real phone
                         where it says phone.
 7. FIX LOOP (0–45m) ··· Failures → same conversation, T4 template, minimal fix +
                         regression test. Two failed fixes → stop, diagnose with Fable.
 8. GATE (5m) ·········· Acceptance criteria 100% · checklist 100% · CI green ·
                         invariant greps clean · PARKED filed. Binary. No partials.
 9. MERGE (5m) ········· Squash to main, roadmap commit message. Post-S15: watch the
                         auto-deploy, run scripts/smoke.js, eyes on Sentry for 10 min.
10. MEMORY (10m) ······· Append Session History block · rewrite Current State · file
                         Decisions/Debt/Risks born today · sync CLAUDE.md's window.
11. CLOSE (2m) ········· Kill the Claude Code conversation forever. Push everything.
12. NEXT ·············· Continue only if this is the day's first session and energy is
                         real. Otherwise stop. The loop's power is that it repeats;
                         protect its repeatability over any single day's output.
```
 
Failed gate at step 8 → the failed-session rule (Part 6.4): branch dies or freezes as wip/, history records it, Fable hears why, main never notices.
 
---
 
# PART 9 — FINAL RECOMMENDATION
 
If I personally owned delivery of YumYumTree to this restaurant with this exact toolkit, here is the operating model — no hedging.
 
## 9.1 The model in one paragraph
Run the Part-8 loop at a sustainable cadence — **5 session-blocks per week, hard cap 2/day** — with Fable in the loop *before* every session (ambiguity dies in planning, not in code) and *after* every session (memory curation). Claude Code is a brilliant, tireless, literal-minded contractor: give it frozen specs, small scopes, fresh conversations, and an environment where its mistakes are loud (simulators, negative tests, invariant greps) and cheap (branches, squash merges, instant rollback). The human's irreplaceable jobs are judgment, verification, and memory — spend your hours there and nowhere else.
 
## 9.2 What I would do
- Treat **Gate 0 this week**: both owner sign-offs, the PetPooja callback email, the patch applied to the roadmap text — before Session 1 runs.
- Chase all four external blockers (PetPooja, Shadowfax, Meta, Razorpay activation) **from week one**, on a calendar, with next-chase dates in Integration Status. The calendar risk is them, not you.
- Keep S16–S20 as the planned filler whenever an external blocker stalls the spine. Never idle, never improvise unplanned work.
- Do the weekly 30-minute Fable curation religiously: prune Current State, groom risks/debt, run the invariant greps, sanity-check CLAUDE.md size.
- Walk one full vertical slice with Fable at every phase boundary until I could rebuild it from memory.
- Put real reverence into S9, S14, S17, S19 reviews — those four sessions hold every rupee.
- Launch exactly as S25 says: Tuesday/Wednesday morning, on-site, checklist on paper.
## 9.3 What I would avoid
- Parallel sessions or parallel Claude conversations — context contamination for zero real speed.
- "Quick" changes outside the hotfix ritual. There is no such thing as a quick change to a money system.
- Letting Claude debug by rewriting, "improve" security, or choose dependencies. Ever.
- Big-bang refactors. T5 mini-sessions only, justified by named pain.
- Trusting any green I didn't run, any claim I didn't verify, any file I can't explain.
- Schedule pressure deciding anything. The roadmap already contains the buffer; the gates are the schedule.
## 9.4 Non-negotiable rules (print these)
1. **Nothing merges red.** CI, checklist, acceptance criteria — binary, every session.
2. **No human verification, no money path.** Payments, refunds, transitions: manually exercised every time they change.
3. **One session = one conversation = one branch = one squash commit.**
4. **Claude never touches:** secrets, prod, applied migrations, the state-machine whitelist, dependency choices, security posture.
5. **Memory before momentum.** The session isn't over until MASTER and CLAUDE.md say it happened.
6. **Failed sessions die honestly.** Documented, reverted, retried fresh — never half-merged.
7. **The cap is the cap.** Two sessions a day, five blocks a week. Tired review is no review.
8. **Cuts carry signatures.** No feature is "later" without the owner's initials and a revisit date.
9. **Main is sacred.** If it's ever broken, fixing it outranks everything.
10. **When in doubt — Fable first, Claude second, merge last.**
Follow this and the probability of shipping a production-grade YumYumTree isn't luck — it's the residue of 31 small, boring, verified victories.
 
— End of Execution Handbook —