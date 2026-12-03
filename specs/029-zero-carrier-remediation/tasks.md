# Tasks: Remediation Path for Permanently-Contained Zero-Carrier Ambiguity

**Input**: Design documents from `specs/029-zero-carrier-remediation/`

**Prerequisites**: plan.md, spec.md, research.md (D1–D9), data-model.md (§1–§7), contracts/ (C12 ledger, C13 report/CI, C14 triggers/release), quickstart.md

**Tests**: REQUIRED — FR-015 mandates the deterministic hermetic repro and that "every acceptance criterion in this spec MUST be enforced by at least one automated test"; quickstart.md mandates red-first reproductions (Principle VI). Test tasks precede implementation within each story.

**Organization**: Tasks are grouped by user story so each story can be implemented, tested, and delivered independently.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story the task belongs to (US1–US4)
- All reproductions are hermetic against the injected fake `Linear_Port` (`src/tracker/testing/fake-port.ts`) — zero real tracker requests (Principle VI)
- Tests run against compiled `.js` via `node scripts/run-tests.mjs` (build first: `npm run build`)

## Path Conventions

Single package at repository root: `src/`, `tests/`, `docs/` — per plan.md "Project Structure". No new top-level directories, no new package, no new `Linear_Port` member.

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Test-tier scaffolding only — the package exists (0.12.0 / feature-028 base per research D1); zero new runtime dependencies

- [ ] T001 Add the `property` test tier: create `tests/property/`; in `scripts/run-tests.mjs` confirm the tier root resolves as `build/tests/property` (update the usage docstring's tier list if it enumerates tiers and ensure `--all` sweeps the new tier if it uses a fixed list); add a `test:property` script in `package.json` mirroring the existing `test:unit`/`test:contract`/`test:integration`/`test:e2e` pattern

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Additive ledger shapes (contract C12.1) and structured containment evidence (research D2/D8) that EVERY story builds on: US1 escalation names stored titles, US2 compares the recorded collision set, US3 counts by class, US4 validates the post-029 era marker

**⚠️ CRITICAL**: No user story work can begin until this phase is complete

- [ ] T002 [P] Write the failing ledger-shape contract test in `tests/contract/intent-containment-ledger.test.ts`: assert additive-optional `containment?: ContainmentEvidence` on `CreateIntent` with fields verbatim from data-model §2 — `class: "zero-carrier"`, `dispatchedTitle: string`, `collisionTitles: string[]` (normalized, stable-sorted), `planRef: { taskUuid: string, file?: string, line?: number }`, `containedAt: string` (ISO-8601, injected clock), `containedRunId: string`; assert the five new append-only trail entry kinds `release-recorded`, `release-consumed`, `uncontained`, `retry-cycle-landed`, `retry-cycle-recontained` (data-model §3); assert V1 (`containment.class` is always `"zero-carrier"` — multi-carrier/search-failure rows never gain the block) and C12.5.3 (a pre-029 fixture row round-trips through 029 readers and re-serializes byte-identically — absent ⇒ byte-identical discipline)
- [ ] T003 Implement the additive types in `src/domain/run-records.ts`: `ContainmentEvidence` interface exactly per data-model §2; `containment?: ContainmentEvidence` on the create-intent row; the five new trail entry kind types (§3) appended to the existing `trail[]` vocabulary with `seq`/`at` discipline; existing `ReAmbiguityTrailEntry` shape unchanged; serialization omits absent fields so pre-029 rows byte-round-trip (C12.1.1)
- [ ] T004 [P] Write the failing evidence-capture unit test in `tests/unit/containment-evidence-capture.test.ts` driving `recognizeGuardedAmbiguity` (`src/engine/reambiguity.ts`) with fake deps: a zero-carrier termination writes the `containment` block EXACTLY ONCE (first containment only, never re-pointed — C12.1.1), with `collisionTitles` stable-sorted and `planRef.taskUuid` equal to the row's `taskUuid` (data-model §2); `ambiguityCause` prose stays exactly as 028 wrote it (research D2); absence of the block on non-zero-carrier terminations (V1)
- [ ] T005 Implement containment-evidence capture at the `recognizeGuardedAmbiguity` "terminated" path in `src/engine/reambiguity.ts` (~line 317, the `terminal: "contained-reambiguated"` write): record the additive `containment` block per D2 — the normalized titles observed in collision plus the plan location known at that moment; block presence is the post-029 era marker, no timestamp or feature-version field is consulted anywhere (D8, C12.1.3); written via the existing recorder atomic write, never rewritten once written

**Checkpoint**: Ledger can record and round-trip containment evidence — user stories can now proceed (in parallel if staffed)

---

## Phase 3: User Story 1 - Containment is loud and actionable in every run (Priority: P1) 🎯 MVP

**Goal**: Every permanently-contained zero-carrier intent surfaces in every applicable run report as a first-class escalation clause naming the plan task (identity + source location), the conflicting title(s), and both remediation paths; re-surfaces every run while contained; `check` and CI surface it read-only; exit codes unchanged (FR-001/FR-002, clarification Q4).

**Independent Test**: With the fake tracker port, drive a deterministic spec whose colliding normalized titles yield zero-carrier containment on gated apply. Assert: report carries the escalation clause (task + conflicting titles + remediation), run exits 9, unchanged re-runs reproduce identical clause bytes with ZERO create dispatches, a report-only reader can identify the task and both remediation paths (spec US1 Independent Test).

### Tests for User Story 1 (red-first) ⚠️

- [ ] T006 [P] [US1] Write the failing deterministic-repro integration test in `tests/integration/zero-carrier-escalation.test.ts` (FR-015, quickstart Scenario 1): fixture spec with ≥2 tasks whose normalized derived titles collide; fake port scripts the create to end ambiguous with zero identity carriers AND zero alternate-channel candidates. Assert: run exits 9; `report.json` carries the `containments` projection entry for the contained task with conflicting titles named and BOTH remediation paths (`source-title-fix`, `intent-release`) listed (C13.1); the human report shows the "Contained — remediation required" clause naming task + location (C13.2); re-running unchanged N times yields identical clause bytes and ZERO create/channel requests for the intent in the request log; `check` output carries the clause; CI evaluation triggers condition (d) with `failOnContained` default true (C13.4)
- [ ] T007 [P] [US1] Write the failing pure condition-(d) unit test in `tests/unit/ci-contained-condition.test.ts` (mirrors `tests/unit/ci-evaluate.test.ts` style): `contained-zero-carrier` triggers iff enabled AND `containments.byClass["zero-carrier"] > containedThreshold`; `counts` always reports condition (d) enabled or not (C13.4.2); `triggered` gains (d) only when enabled (C13.4.4); no report ⇒ no trigger; pre-029 settings shape still evaluates (a)(b)(c) unchanged

### Implementation for User Story 1

- [ ] T008 [US1] Add the additive-optional top-level `containments` projection to `src/engine/report.ts` — shape verbatim from data-model §6 (`count`, `byClass`, `entries[]` with `intentId`, `taskUuid`, `class`, `terminal?`, `conflictingTitles?`, `planRef?`, `remediation`, `reAmbiguityCount?`); PRESENT iff ≥1 contained intent is observable this run, ABSENT (not empty) otherwise (C13.1.1); populate `conflictingTitles`/`planRef` from the row's stored evidence — newest trail snapshot wins, legacy rows omit where unstored — with ZERO tracker reads (C13.1.3); `remediation: ["source-title-fix","intent-release"]` for post-029 zero-carrier rows, `[]` plus machine-readable `note: "legacy-contained"` for pre-029 rows (C13.1.4)
- [ ] T009 [US1] Render the human "Contained — remediation required" clause section in `src/engine/report.ts` alongside the existing reproducible-condition clauses: one clause per zero-carrier entry naming the plan task (title/location from the current plan, falling back to `taskUuid`/`intentId` when the task left the plan), the conflicting title(s) where stored, and both remediation steps (C13.2.1); persisting containment keeps the run honestly degraded — existing exit 9 (`RUN_DEGRADED`), `exitCodeForError` untouched, no new exit code (C13.2.2, FR-002)
- [ ] T010 [US1] Collect persisting contained zero-carrier rows for the projection in `src/engine/apply.ts`: rows with `terminal === "contained-reambiguated"` / `resolution: "permanently-contained"` (post-029 rows with the `containment` block AND legacy rows without it, escalated per spec US1 AC4) are gathered from durable state + the current plan only — zero tracker reads, zero state transitions, unchanged frozen-row posture (FR-001, D7); feed the join into the T008 projection
- [ ] T011 [US1] Surface the containment clauses and the `containments` projection read-only in the `check` output lane (registered in `src/cli/commands.ts`, rendering in `src/engine/report.ts` / `src/cli/io.ts`): additive information only, zero state transitions, `check`'s own exit semantics unchanged — no new codes (C13.4.1, FR-001 clarification Q4, spec Edge Case "Read-only surfaces")
- [ ] T012 [US1] Add ConditionId `"contained-zero-carrier"` to `src/ci/evaluate.ts`: extend the `ConditionId` union and `CONDITION_IDS` so it joins the stable condition order as (d); evaluate purely from the report's `containments` projection — triggered when enabled and `byClass["zero-carrier"] > containedThreshold`; `counts` ALWAYS reports it (C13.4.2); pure function, no new imports
- [ ] T013 [US1] Add settings `failOnContained` (default TRUE — the omission must gate merges by default, research D7) and `containedThreshold` (default 0) to `src/ci/settings.ts` via the existing parse pattern (`parseBool`/`parseIntGE0`, flags/env/config deep-merge precedence, Principle III); platform-generic, zero organization-specific literals; explicit opt-out documented

**Checkpoint**: US1 fully functional — contained zero-carrier intents are loud, actionable, CI-gateable, and re-surface every run; nothing converges yet

---

## Phase 4: User Story 2 - A source title fix converges on the next sync (Priority: P2)

**Goal**: The evidence-change trigger (contained task OR any sibling in the recorded collision set renamed so the row's current derived title collides with nothing — clarification Q1) un-contains a post-029 zero-carrier row via one era-gated writer; the next gated apply retries it exactly once through the 027 pipeline; the task lands under its unchanged stable identity and the clause disappears. Re-collision re-contains and re-escalates, bounded (FR-003–FR-005, FR-009, FR-012).

**Independent Test**: Fake port: produce the deterministic containment, edit the conflicting title in the spec, re-apply → exactly one create dispatch in the request log, lands under the same `taskUuid`, clause gone, report reconciles, exit 0. Negatives: unchanged spec → zero dispatches across unlimited runs; still-colliding edit → re-contains, re-escalates naming the new titles, channel ≤ 1/row/run (spec US2 Independent Test).

### Tests for User Story 2 (red-first) ⚠️

- [ ] T014 [P] [US2] Write the failing trigger-truth-table unit test in `tests/unit/containment-trigger.test.ts` covering data-model §4 verbatim: row title collides + no release ⇒ remain contained; collides + pending release ⇒ un-contain via `operator-release`; collides with nothing (self OR sibling renamed) + no release ⇒ un-contain via `evidence-change`; collides with nothing + pending release ⇒ `operator-release` (release consumed anyway); unrelated content edits only ⇒ remain contained; legacy rows (no `containment` block) ALWAYS decide "remain contained" (C14.1.5); multi-carrier rows never evaluated (FR-010)
- [ ] T015 [P] [US2] Write the failing property test in `tests/property/uncontainment-determinism.test.ts`: same row + same plan bytes ⇒ same decision (permutation-invariant `collisionTitles` ordering, clock-independent — FR-012, C14.1.4); reports for identical inputs/durable state are byte-identical including clause text and counts (C13.5.3); no ordering or timing sensitivity anywhere
- [ ] T016 [P] [US2] Write the failing convergence integration test in `tests/integration/zero-carrier-convergence.test.ts` (quickstart Scenario 2): self-rename AND sibling-rename (clarification Q1) each converge — next apply issues exactly ONE dispatch for the intent (request log), it lands under the SAME `taskUuid`, the clause disappears, decomposition fully reconciles, run exits 0; unchanged spec across N runs ⇒ zero dispatches and identical clause bytes (US2 AC2); descendants of the landed parent become eligible in the same applying run (spec Edge Case "Contained parents and subtrees")
- [ ] T017 [P] [US2] Write the failing re-collision integration test in `tests/integration/zero-carrier-recollision.test.ts`: an edit whose replacement title still collides → the released retry re-contains with a FRESH trail evidence snapshot, escalation re-appears naming the CURRENT conflicting titles (FR-005, US2 AC3); alternate-channel attempts ≤ 1 per row per run and ≤ 1 per human-driven retry cycle in the request log (Q2, SC-004); zero engine-driven repeat dispatches
- [ ] T018 [P] [US2] Write the failing legacy-immutability integration test in `tests/integration/legacy-contained-records.test.ts` (quickstart Scenario 4): fixture ledger rows in 027-era and 028-era contained shapes (NO `containment` block) — both escalate (titles named where stored) and appear in contained accounting; neither ever un-contains — `uncontainCreateIntent` throws by precondition, the trigger evaluator decides "remain contained", and the rows re-serialize byte-identically (C12.2.3, clarification Q3)
- [ ] T019 [P] [US2] Write the failing un-containment-writer unit test in `tests/unit/intent-uncontain-writer.test.ts`: the writer throws unless ALL hold — `resolution === "permanently-contained"` ∧ `ambiguityClass === "zero-carrier"` ∧ `containment` block present ∧ a valid same-run trigger proof (C12.2.2); success applies `{ resolution: "re-resolvable", status: "indeterminate" }`, clears `terminal`, appends `uncontained` trail + `transitions` audit in ONE atomic write (D4); trail/`transitions` arrays only grow, monotonic `seq`, injected clock only (C12.5.2); `transitionCreateIntent`/`recordReAmbiguityObservation` guards UNCHANGED — state-changing patches against terminal rows still throw (C12.2.1); release pairing: pending ⇔ `release-recorded` key with no matching `release-consumed`; a consumed release is never re-honored (C12.3.2)

### Implementation for User Story 2

- [ ] T020 [US2] Create the pure evaluator `src/engine/containment.ts`: `evaluateUncontainment(row, currentPlanDerivedTitles, runId)` → `UncontainmentDecision { uncontain, trigger?, proof: { currentTitle, stillColliding, pendingReleaseKey? } }` (data-model §4); evidence = the NEWEST recorded collision snapshot (top-level block or trail snapshot); un-contain iff the row's current derived title collides with NO other planned derived title using the exact normalization profile of title matching (C14.1.1); release wins when both triggers hold (C14.1.3); no tracker access, no clock, no environment (FR-012)
- [ ] T021 [US2] Surface the current plan's derived/normalized titles to the trigger evaluator in `src/engine/create.ts` / `src/engine/build.ts` (the plan already derives them for title matching — expose that exact derivation, no new comparison rule) so the gated apply can call `evaluateUncontainment` with plan-content inputs (C14.1.1, plan.md structure note)
- [ ] T022 [US2] Implement `uncontainCreateIntent(store, intentId, triggerProof)` in `src/state/intent.ts` — the ONLY writer permitted to move a terminal zero-carrier row (C12.2.2): precondition chain per C12.2.2/D4 (throws like today otherwise), applies the re-resolvable patch, clears `terminal`, appends the `uncontained` trail entry (trigger kind + evidence audit snapshot `{ currentTitle, collisionTitlesAtDecision }`, data-model §3) + a `transitions` audit entry in ONE read-modify-atomic-write via `StateStore` (C12.5.1); legacy rows and multi-carrier rows can NEVER satisfy the precondition (C12.2.3, FR-010); do NOT touch `TERMINAL_RESOLUTIONS` or relax any existing guard
- [ ] T023 [US2] Wire the un-containment check into `src/engine/apply.ts` immediately BEFORE the frozen `contained-reambiguated` short-circuit (~line 1470): evaluate triggers; if un-contained, call `uncontainCreateIntent` and enter the retry cycle in the SAME apply via the 027 guarded-spawn pattern — probe → exactly-one carrier adopts / ≥2 carriers contain / zero → ONE absence-proof-guarded re-dispatch spawned as a new attempt row with `spawnedFromIntentId` lineage tagged in its trail with the trigger kind (C14.2.1, D5); one trigger authorizes exactly one retry cycle per run; no trigger persists into a later run (C14.2.2); absent a trigger the frozen short-circuit behaves exactly as 028 — zero tracker reads, clause persists (C14.2.4)
- [ ] T024 [US2] Enforce the Q2 channel bound in `src/engine/reambiguity.ts`: add `channelSpent: Set<intentId>` to `ReAmbiguityRunState` so the alternate channel is re-granted per ambiguity-termination event while at most ONE channel attempt per intent per run holds under ALL paths including retry cycles (C12.4.3, C14.2.3); the channel ladder, caps (`SEARCH_LIMIT`, `CANDIDATE_CAP`, `CONFIRM_PAGE_CAP`, enumeration cap), and the identity-confirmation rule (candidates only propose; carrier confirms) are UNTOUCHED (FR-009)
- [ ] T025 [US2] Record retry-cycle outcomes append-only: in `src/engine/apply.ts` / `src/state/intent.ts` append `retry-cycle-landed` or `retry-cycle-recontained` trail entries (FR-014); re-containment after a failed retry appends a trail evidence snapshot with the CURRENT `collisionTitles` while the top-level `containment` block keeps the FIRST containment, so escalation always names the newest snapshot (C12.4.1–C12.4.2, FR-005); retry landings reuse the existing reconciliation modes (`carrier-adopted` | `guarded-re-dispatch-landed`) with `spawnedFromIntentId` lineage (C13.3.3); un-containment/retry participates in the normal journal/rollback posture (spec Edge Case "Rollback")

**Checkpoint**: US1 + US2 both functional — a source title fix (self or sibling) converges in exactly one bounded retry cycle; legacy rows stay frozen

---

## Phase 5: User Story 3 - Contained intents are accounted for from the report alone (Priority: P3)

**Goal**: EVERY intent terminating contained — zero-carrier, multi-carrier, search-failure, re-ambiguated — gains a projection entry with its class, per-class contained counts are reported, and the planned total decomposes completely through the report alone (FR-007/FR-008). Additive-only: converged runs report byte-identically to 0.12.0 (FR-011).

**Independent Test**: Run with a zero-carrier contained intent AND a multi-carrier contained intent whose parent containment skipped descendants. From the report alone: contained counts by class correct, each contained intent has an entry, planned totals decompose with zero unexplained tasks; a fully converged run's report is unchanged vs the previous release (spec US3 Independent Test).

### Tests for User Story 3 (red-first) ⚠️

- [ ] T026 [P] [US3] Write the failing projection-arithmetic unit test in `tests/unit/containment-projection.test.ts`: `byClass` counts correct across classes (`zero-carrier`, `multi-carrier`, `search-failure`, re-ambiguated counted under its ambiguity class — C13.1.2); decomposition arithmetic `planned = landed + reconciled + containments.count + failed/degraded + excluded-by-documented-rule` balances for hand-built runs (C13.3.1); contained `degradations` entries gain ONLY `contained?: true` and `containmentClass?` — `kind` enum gains no value, `count`/`byKind` meanings unchanged (C13.3.2)
- [ ] T027 [P] [US3] Write the failing decomposition property test in `tests/property/report-decomposition.test.ts`: over randomized plans/run shapes, zero unexplained planned tasks (C13.3.1); projection ABSENT (not empty) when nothing is contained (C13.1.1); reports byte-identical across two runs of identical inputs (determinism, Principle IV)

### Implementation for User Story 3

- [ ] T028 [US3] Generalize the `containments` projection in `src/engine/report.ts` to ALL contained classes (C13.1.2): entries for every intent terminating OR persisting contained in the run's scope — including legacy-era rows and re-ambiguated rows counted under their ambiguity class; `byClass` breakdown per class; contained rows also gain entries in the existing `degradations` vocabulary with ONLY the additive attributes `contained?: true` and `containmentClass?` on the existing `create-indeterminate` entries — no new `kind` value, existing entries keep 025/028 shapes (C13.3.2, FR-007/FR-011)
- [ ] T029 [US3] Complete the planned-total decomposition in `src/engine/apply.ts` / `src/engine/report.ts`: every planned task is exactly one of landed (created/updated/no-op), reconciled, contained (with class), failed/degraded, or excluded-by-documented-rule — subtrees skipped under a contained parent surface as excluded WITH a cause (spec Edge Case "Contained parents and subtrees"); the human report gains contained counts by class and the arithmetic line so "planned N, synced N" reconciles from the report alone (FR-008, SC-003); a fully converged run's report stays byte-identical to 0.12.0 (C13.2.3)

**Checkpoint**: US1–US3 functional — every contained intent (all classes) is visible and the arithmetic closes; multi-carrier stays frozen (FR-010)

---

## Phase 6: User Story 4 - An operator can declare a containment resolvable (Priority: P4)

**Goal**: `intent-release <intentId|taskUuid>` records a durable, identity-keyed, append-only operator release; the next gated apply honors it as the `operator-release` un-containment trigger for exactly ONE retry cycle, never self-renewing; releases survive aborts and machines (FR-006, contract C14.3).

**Independent Test**: Fake port: contain an intent, run `intent-release`, re-apply → exactly one retry cycle (bounded dispatches per the existing lifecycle), outcome (landed OR re-contained with fresh clause) reported honestly; release durable across runs and recorded in the trail; abort-before-dispatch → the pending release is still honored once, never twice (spec US4 Independent Test, AC2/AC3).

### Tests for User Story 4 (red-first) ⚠️

- [ ] T030 [P] [US4] Write the failing e2e CLI test in `tests/e2e/cli-intent-release.test.ts` (compiled CLI + fake port, quickstart Scenario 3): `intent-release <taskUuid> --reason "..." --json` prints the durable `intentId` + release key and the "next applying run will retry once" statement; the next gated apply consumes it ONCE (`release-consumed` same idempotencyKey in the trail) and reports the outcome honestly (landed, or re-contained with fresh escalation); abort the apply before dispatch and re-apply later → the pending release is still honored exactly once, never twice (US4 AC2/AC3); releasing a legacy (no `containment` block) or multi-carrier row fails with the clean precondition diagnostic and ZERO writes (C14.3.2); `taskUuid` matching multiple rows selects the newest by the existing `listIntentsByTask` order and prints the resolved `intentId` (C14.3.1); repeated calls with the same idempotencyKey append nothing; distinct explicit invocations create distinct keys, each granting one cycle (C12.3.3)

### Implementation for User Story 4

- [ ] T031 [US4] Implement `appendReleaseRecord(store, intentId, actor, reason?)` in `src/state/intent.ts`: terminal-safe append-only `release-recorded` trail entry that NEVER changes `status`/`resolution`/`terminal` (mirrors the 028 evidence-only append posture, C12.3.1); idempotency key `${intentId}|${releasedRunTokenOrCommandId}` — replay with the same key appends nothing, distinct invocations get distinct keys (C12.3.3); `actor`/`reason` pass the `Security_Screener`, credentials never appear (C12.3.4); atomic out-of-tree owner-only write (FR-013)
- [ ] T032 [US4] Implement the programmatic API `releaseContainedIntent(deps, target, options)` in a new `src/engine/release.ts`, re-exported from `src/engine/index.ts`: resolve `intentId`/`taskUuid` (multi-row → newest via `listIntentsByTask`, C14.3.1), validate preconditions with clean diagnostics — row exists, post-029 era (`containment` present), `ambiguityClass === "zero-carrier"`, `resolution === "permanently-contained"` (C14.3.2) — then call `appendReleaseRecord`; ZERO tracker mutations, zero repository writes (C14.3.3); the apply lane records `release-consumed` with the same idempotencyKey in stable `seq` order when it honors a pending release (consumption wiring alongside the T023 retry entry — C12.3.2); an un-honored release remains pending for the NEXT gated apply (C14.2.2) and a consumed release is never re-honored — one recorded release authorizes exactly one cycle, never self-renewing (FR-006)
- [ ] T033 [US4] Create the thin CLI adapter `src/cli/commands/intent-release.ts` and register the mutating command in `src/cli/commands.ts` alongside `apply`: usage `task-linear-sync intent-release <intentId|taskUuid> [--reason <text>] [--json]`; delegates ALL validation to `releaseContainedIntent` — no divergent logic (Principle V, C14.3.4); preconditions fail with existing CLI usage/operational exit codes (2/…); the exit-code table is unchanged end to end (C14.4.3); exempt the command from the read-only guard exactly like `apply` (it is a durable-state write, not a tracker mutation — spec Edge Case "Read-only surfaces")

**Checkpoint**: All four stories functional — escalation, source-fix convergence, full accounting, and operator release

---

## Phase 7: Polish & Cross-Cutting Concerns

**Purpose**: Additive-only enforcement, documentation (FR-016), amendment record, and full non-regression (FR-017)

- [ ] T034 [P] Write the additive-only contract test in `tests/contract/report-029-additivity.test.ts` (mirrors `tests/contract/report-028-additivity.test.ts`): every pre-029 field of `report.json` byte-identical vs retained 0.12.0 fixtures for equivalent scenarios (C13.5.1, SC-005); a pre-029 consumer round-trips post-029 reports — unknown-field tolerance (C13.5.2); a fully converged run's report byte-identical to the 0.12.0 fixture (FR-011)
- [ ] T035 [P] Update documentation in the same change (FR-016): run-report schema notes for the `containments` projection, the "Contained — remediation required" clause, and contained-accounting fields in `docs/engine.md` + `docs/cli.md`; intent-lifecycle vocabulary — what un-contains a post-029 zero-carrier containment (evidence-change, operator-release) and what NEVER lifts (multi-carrier permanently frozen, legacy rows permanently frozen, elapsed time/engine probing/similarity never) in `docs/engine.md`; the `intent-release` operator procedure in `docs/cli.md`; CI condition (d) + `failOnContained`/`containedThreshold` in `docs/ci-enforcement.md`; exit-code table note that codes are UNCHANGED; `CHANGELOG.md` entry positioned as a remediation follow-up to 0.12.0 that changes no honesty semantics
- [ ] T036 [P] Record the amendment in `docs/contract-amendments.md`: the 028 clarification "terminal rows never reopened" is narrowed for post-029 zero-carrier containments by contract C12 alone (multi-carrier and pre-029 rows unchanged), plus the ledger and report contract addenda — no silent deviation (C12.2.4, Governance)
- [ ] T037 Run the full quickstart.md validation: all five scenarios via `node scripts/run-tests.mjs <tier>` plus `npm test` — 025/026/027/028 suites green UNMODIFIED, converged reports byte-identical, zero duplicate issues in any reproduction history, exit-code table matches the published table unchanged (FR-015/FR-017, SC-001–SC-006)

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: No dependencies — start immediately
- **Foundational (Phase 2)**: Depends on Setup; BLOCKS all user stories (ledger shapes + evidence capture + era marker)
- **User Stories (Phases 3–6)**: All depend on Foundational completion
  - **US1 (P1)**: No dependencies on other stories — the MVP
  - **US2 (P2)**: Builds on the Foundational `containment` block; its escalation-on-recontain assertions ride US1's clause rendering (T008/T009) — deliver after US1 or land together
  - **US3 (P3)**: Generalizes US1's `containments` projection (T008) — sequence after US1
  - **US4 (P4)**: Reuses US2's evaluator/writer/retry entry (T020/T022/T023) — sequence after US2; strictly optional on top of US2
- **Polish (Phase 7)**: Depends on all delivered stories

### Within Each User Story

- Tests written FIRST and RED before implementation (Principle VI, quickstart red-first mandate)
- Types/ledger writers before engine wiring before surfaces
- Story complete and green before starting the next priority

### Parallel Opportunities

- T002 ∥ T004 (different test files, Foundational)
- T006 ∥ T007 (US1 tests); T014 ∥ T015 ∥ T016 ∥ T017 ∥ T018 ∥ T019 (US2 tests — six files); T026 ∥ T027 (US3 tests)
- After Foundational: US1 and US2's pure/ledger units (T020, T022) can be built concurrently; US3 and US4 touch different surfaces (report vs release) once US1/US2 land
- T034 ∥ T035 ∥ T036 (Polish — different files)
- File-conflict serial groups (do NOT parallelize within a group): report.ts {T008, T009, T028, T029}; apply.ts {T010, T023, T025, T029}; intent.ts {T022, T031}; ci files {T012, T013}; evaluate/report of US1 clause {T009, T011}

---

## Parallel Example: User Story 2

```bash
# Launch all six US2 tests together (all red first):
Task: "Trigger truth-table unit test in tests/unit/containment-trigger.test.ts"
Task: "Determinism property test in tests/property/uncontainment-determinism.test.ts"
Task: "Convergence integration test in tests/integration/zero-carrier-convergence.test.ts"
Task: "Re-collision integration test in tests/integration/zero-carrier-recollision.test.ts"
Task: "Legacy-immutability integration test in tests/integration/legacy-contained-records.test.ts"
Task: "Un-containment-writer unit test in tests/unit/intent-uncontain-writer.test.ts"

# Then implement: pure evaluator ∥ writer (different files):
Task: "evaluateUncontainment in src/engine/containment.ts"
Task: "uncontainCreateIntent in src/state/intent.ts"
# Then wire apply.ts (single lane, ordered): T021 → T023 → T024 → T025
```

---

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Complete Phase 1: Setup (property tier scaffolding)
2. Complete Phase 2: Foundational (ledger shapes, evidence capture) — CRITICAL
3. Complete Phase 3: US1 escalation (report clause + check/CI surfacing)
4. **STOP and VALIDATE**: `node scripts/run-tests.mjs integration --grep zero-carrier-escalation`; the omitted task is loud and actionable from the report alone
5. Ship: the honesty contract is restored with zero mutation risk (report-side only)

### Incremental Delivery

1. Setup + Foundational → ledger can record containment evidence
2. Add US1 → escalation loud in every report, `check`, CI (MVP — closes SC-001/SC-006)
3. Add US2 → source title fix converges in one bounded retry cycle (SC-002)
4. Add US3 → planned-to-synced arithmetic closes for ALL contained classes (SC-003)
5. Add US4 → `intent-release` for the no-source-edit case, one cycle per release
6. Polish → additive-only byte-identity proof, docs, amendment record, full green (SC-005)

---

## Notes

- [P] tasks = different files, no dependencies; respect the serial file groups above
- Every task quotes the binding constraint (contract clause / clarification) so implementation needs no extra context
- Hard invariants to hold in EVERY task: no guessing-based disambiguation (FR-009); multi-carrier stays permanently frozen (FR-010); additive-only report schema — no new `kind`, no new exit code (FR-011); hermetic fake-port tests only, zero real tracker requests (Principle VI); commit after each task or logical group
- Stop at any checkpoint to validate the delivered stories independently
