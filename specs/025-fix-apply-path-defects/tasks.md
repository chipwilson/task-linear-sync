# Tasks: Fix Apply-Path Defects — Silent Create-Loss, Dropped Title Updates, and Run-Outcome Honesty

**Input**: Design documents from `specs/025-fix-apply-path-defects/`

**Prerequisites**: [plan.md](./plan.md), [spec.md](./spec.md), [research.md](./research.md), [data-model.md](./data-model.md), [contracts/](./contracts/), [quickstart.md](./quickstart.md)

**Tests**: INCLUDED — required by spec FR-012 and Constitution VI (NON-NEGOTIABLE test-first): write each story's tests first and confirm they fail before implementing. All tests hermetic over the fake `Linear_Port` (helpers: `tests/helpers/engine-harness.ts`, `tests/helpers/tracker-harness.ts`); zero real Linear calls.

**Organization**: US1 = P1 checked-create reliability (TLF-001) 🎯 MVP; US2 = P1 title/body convergence (TLF-002); US3 = P2 run-outcome honesty. Contracts mapping: `create-state-resolution.md` → US1; `plan-entry-title-consistency.md` → US2 (plan side) + US3 (apply-side honesty C3); `run-verdict-and-exit.md` → US3.

**File-conflict warning**: `src/engine/apply.ts` is touched by US1 (T013/T014) and US3 (T022/T023/T024) — tasks in that file are strictly sequential, never [P] across stories in the same file.

## Phase 1: Setup

**Purpose**: Worktree + verified baseline

- [X] T001 Create and check out branch `025-fix-apply-path-defects` from `main` (repo root)
- [X] T002 Run `npm test` and confirm a fully green baseline; record the two defect signatures as the starting pins in the commit message body of the baseline commit or a scratch note: hard-coded `stateType: "done"` near `src/engine/apply.ts:983` and the exclusive title push at `src/engine/build.ts:421`

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Additive type/union extensions only — zero behavior change. **CRITICAL**: blocks all user stories (their tests reference these types).

- [ ] T003 Extend `CreateIntentStatus` in `src/domain/run-records.ts:43` with `"failed"` and flow it through `src/state/intent.ts` — per data-model.md §1 verbatim: `failed` is "terminal, audit-retained, **not** replay-blocking"; transition rule verbatim: "ONLY when the create call threw an error recognized by name as `TrackerConfigError` (pre-dispatch identity failure)… MUST NOT run carrier reconcile; MUST NOT block replay (replay guard consults `pending`/`indeterminate` only)… the row is never deleted"; fix any exhaustive-switch compile sites
- [ ] T004 [P] Add the `DegradationFinding` interface to `src/ports/engine.ts` and extend `ApplyResult.status` to `"applied" | "degraded" | "aborted" | "refused"` — per data-model.md §3/§4 verbatim: `kind` = `"create-lost" | "create-indeterminate" | "channel-not-applied"`; `field` = `"title" | "description" | "state" | null` ("set only for `channel-not-applied`"); `cause` is "sanitized + screened"; status `degraded` = "completed ∧ ≥1 DegradationFinding"
- [ ] T005 [P] Add `RUN_DEGRADED = 9` to the `ExitCode` enum in `src/cli/exit-codes.ts` and update `tests/unit/cli-exit-codes.test.ts` — per contracts/run-verdict-and-exit.md §C3 verbatim: `9 | RUN_DEGRADED | applying run COMPLETED but ≥1 degradation: failed/indeterminate creates or a planned, not-applied channel`; `exitCodeForError` stays total and unchanged (degraded is a status, never a thrown error); codes 0–8 semantics byte-identical

**Checkpoint**: Types compile repo-wide; behavior unchanged (`npm test` still green). User stories can begin.

## Phase 3: User Story 1 — Checked tasks create reliably (Priority: P1) 🎯 MVP

**Goal**: Every checked task creates — completion state resolved through the live-snapshot, name-based path before the intent; pre-dispatch failures fail loudly without terminal `indeterminate`; no create is silently lost (spec US1, FR-001…FR-003).

**Independent Test**: Bootstrap a 13×`- [x]` + 1 open fixture over the fake port with team workflow `{ type: "completed", name: "Done" }` (fleet signature): 14 issues land in one apply, checked issues carry the completion state, **zero** indeterminate intents (quickstart scenario 1). Testable without US2/US3.

### Tests for User Story 1 ⚠️ (write FIRST, confirm they fail)

- [ ] T006 [P] [US1] Unit tests in `tests/unit/engine-completion-resolution.test.ts`: `resolveCompletionState` truth table — configured name → snapshot record → `{stateId, stateName, stateType}`; fleet signature case `{type: "completed", name: "Done"}` yields `stateType: "completed"`; unknown team / missing state ⇒ sanitized `EngineError` naming only team+state identities; pin (contract C1.4) that no engine create path passes the literal `"done"`
- [ ] T007 [P] [US1] Unit tests in `tests/unit/tracker-create-state-resolution.test.ts` (via `tests/helpers/tracker-harness.ts` discovery records): resolution order id → type → name → `TrackerConfigError` for both `createIssueImpl` and `resolveStateIdentity`; precedence non-regression — a state whose NAME equals another state's TYPE still resolves by the earlier pass, and every id/type hit produces bit-identical dispatch payloads (contract C2)
- [ ] T008 [US1] Integration test in `tests/integration/checked-create-bootstrap.test.ts` (via `tests/helpers/engine-harness.ts`): bootstrap 13 checked + 1 open ⇒ 14 created, checked issues dispatch the resolved real state, zero indeterminate intents, run verdict `applied`; mixed checked/unchecked file lands 100% of tasks; unchecked and lane-labeled creates send payloads bit-identical to pre-feature pins (FR-009)
- [ ] T009 [P] [US1] Integration test in `tests/integration/create-predirective-failure.test.ts`: injected pre-dispatch `TrackerConfigError` ⇒ cell outcome `failed`, intent terminal `failed` (NOT `indeterminate`), **zero** `findIssuesByAttachmentUrl` reconcile calls, subtree skipped, next run re-attempts and lands (replay guard ignores `failed`); genuine crash-window case (dropped `issueCreate` response, zero carriers) keeps the indeterminate containment posture byte-identical (contract C3)
- [ ] T010 [P] [US1] Contract test in `tests/contract/create-state-resolution-parity.test.ts`: fake-vs-real `Linear_Port` parity of the id→type→name resolution table (Constitution VI contract type; pattern of `tests/contract/adapter-contract.test.ts`)

### Implementation for User Story 1

- [ ] T011 [P] [US1] Add `resolveCompletionState(config, snapshot, teamKey, checked): LaneState` to `src/engine/completion.ts` — research R1: composition of existing `desiredCompletionStateName` + live-snapshot record lookup, returning the same `{stateId, stateName, stateType}` shape as `resolveLaneState`; error posture identical to `resolveLaneState` (sanitized `EngineError`, identities only, no default-team fallback)
- [ ] T012 [P] [US1] Add the name-fallback pass to `src/tracker/operations/mutations.ts`: `createIssueImpl` (~line 60) and `resolveStateIdentity` (~lines 23–33) resolve id → type → **name** before rejecting; `TrackerConfigError` thrown ONLY after all three passes miss, message posture unchanged ("so it is not indeterminate" pre-dispatch contract in the module header stays true)
- [ ] T013 [US1] Rewrite the checked-create state input in `runCreateFlow`, `src/engine/apply.ts` (~946–985): resolve via T011 BEFORE `writeCreateIntentBeforeAttempt`, mirroring the lane-create block shape (~946–963) — pass the resolved state's real `stateType` when `stateMappingActive`, omit `stateType` when mapping inactive (C3.2 parity), unresolvable ⇒ cell `failed` with sanitized `completion mapping:` detail + NO intent + zero port calls; DELETE the hard-coded `stateType: "done"` literal (~983)
- [ ] T014 [US1] Replace the bare catch in `runCreateFlow` (`src/engine/apply.ts` ~986–988) with classified handling (research R3): match `TrackerConfigError` by stable error `name` (convention of `src/cli/exit-codes.ts` — engine does not import tracker classes) ⇒ `updateCreateIntentStatus(..., "failed")`, cell outcome `failed` naming the config failure, skip reconcile entirely; every other error keeps the existing crash-window path verbatim (reconcile once → adopt 1 carrier → else terminal `indeterminate`)

**Checkpoint**: US1 independently functional — quickstart scenario 1 green; checked-task create-loss structurally impossible; genuine indeterminate untouched.

## Phase 4: User Story 2 — Title and body changes converge together (Priority: P1)

**Goal**: A description conflict never freezes the title channel; plan entries with `title-changed` carry `title` or an explicit deferral label; an adjacent-pair reorder converges ≤ 2 rounds with report-visible title mutations (spec US2, FR-005/FR-006).

**Independent Test**: Swap two adjacent synced task blocks; re-plan/apply; ≤ 2 rounds to both issues carrying NEW title + NEW body, run report shows a `title` mutation for re-keyed cells (quickstart scenario 2). Testable without US1/US3 changes.

### Tests for User Story 2 ⚠️ (write FIRST, confirm they fail)

- [ ] T015 [P] [US2] Unit tests in `tests/unit/build-title-channel.test.ts`: the title-channel matrix of contracts/plan-entry-title-consistency.md C1 — {drift update, drift no-change, conflict-push, conflict-skip, conflict-render-file, skip-unresolved} × {titleChanged, not}: mutable cells gain `"title"` in `changedFields` (with `no-change → update` promotion); frozen cells gain exactly one verbatim label `title-deferred:frozen-unresolved-block` / `title-deferred:conflict-render-file` / `title-deferred:conflict-skip`; assert invariants verbatim — I-T1: `"title-changed" ∈ reasons ⇒ "title" ∈ changedFields ∨ ∃ label starting "title-deferred:"`; I-T2: a conflict NEVER removes the title channel from a mutable cell; the 473-row class (drift asserted, no channel, no label) ⇒ zero occurrences
- [ ] T016 [P] [US2] Integration test in `tests/integration/reorder-title-convergence.test.ts`: adjacent-pair block swap re-keys identity (title AND body change together — fleet signature shape `efcfcc6a+d5c1bcd0`); conflict-push cell carries title+description in ONE `updateIssue` patch; ≤ 2 apply rounds to zero-diff; report/journal shows the title mutation op; description-only drift never gains a title channel or deferral label (FR-009)

### Implementation for User Story 2

- [ ] T017 [US2] Add the post-branch title-channel pass in `buildEntry`, `src/engine/build.ts` (placed next to the lane-state block ~456–498, the shipped "add a channel to mutable cells" precedent): for matched cells with `outcome.titleChanged`, push `"title"` into `changedFields` (dedup vs the existing ~421 drift-branch push) for decision `update`/`no-change` (promote to `update` when mutating) and for decision `conflict` whose resolved action pushes to the issue (`resolved.effect !== "render-file"` ∧ action ≠ `skip`); frozen cells (`skip-unresolved`, action `skip`, plan-time render-file) gain the matching `title-deferred:*` label instead — never silent (research R6)
- [ ] T018 [US2] Add the `title-channel-consistency` plan-report assertion in `src/engine/build.ts` mirroring the `completion-state-validation` pattern (~446–450): aggregate per plan — `pass` with cause detail when deferrals exist, `fail` when any entry asserts `title-changed` without a `title` channel or deferral label (by-construction unreachable; guards future branch edits) (contracts/plan-entry-title-consistency.md C2)

**Checkpoint**: US2 independently functional — quickstart scenario 2 green; "description-pair swap" signature eliminated.

## Phase 5: User Story 3 — Runs report what actually happened (Priority: P2)

**Goal**: A completed run with lost/indeterminate creates or planned-but-unapplied channels reports `degraded` with per-field Degradations in the report and exits non-zero; clean runs keep plain `applied`/exit 0 (spec US3, FR-004/FR-007/FR-008). Consumes T004/T005 types; covers contracts/run-verdict-and-exit.md fully and contracts/plan-entry-title-consistency.md C3 (apply-side contradiction surfacing).

**Independent Test**: Inject a lost create and a bounded-out title channel; assert degraded report + exit 9 + named per-field findings; clean control stays byte-identical applied/exit 0 (quickstart scenario 3).

### Tests for User Story 3 ⚠️ (write FIRST, confirm they fail)

- [ ] T019 [P] [US3] Unit tests in `tests/unit/run-verdict-derivation.test.ts` (pure derivation): clean ⇒ `applied`; failed create / indeterminate containment / channel-not-applied ⇒ `degraded`; mixed converged+degraded run ⇒ worst cell wins; live-already-equal channel ⇒ converged, NO finding (data-model §3 rule verbatim: "every planned channel … that neither wrote nor converged at apply time yields one `channel-not-applied` finding (already-live-equal counts as converged — no finding, no degradation)")
- [ ] T020 [P] [US3] Integration test in `tests/integration/degraded-run-reporting.test.ts`: lost create ⇒ verdict `degraded`, markdown `Outcome: **degraded**` + Degradations bullet (`create-lost`, taskUuid, cause), `convergence-honesty` assertion `fail`; prefer-newer tracker-newer cell with planned `title` ⇒ `channel-not-applied:title` finding + outcome detail `title: planned, not applied (…)` while conflict markers still render (NO new failure mode); crash-window indeterminate run now reports degraded; clean control byte-identical (no Degradations section, `Outcome: applied`)
- [ ] T021 [P] [US3] e2e CLI test in `tests/e2e/cli-apply-exit-codes.test.ts` (via `tests/helpers/cli-harness.ts`): apply exit matrix 0 (clean) / 4 (gate refusal) / 5 (aborted) / 9 (degraded — after counters + report paths still printed); `CHECK_FINDINGS = 8` stays read-only-lane-only; read-only commands never emit 9

### Implementation for User Story 3

- [ ] T022 [US3] Add the degradation collection to `RunContext` in `src/engine/apply.ts` (~187 area): seed `DegradationFinding` entries from cell outcomes per data-model §3 — every outcome `status: "failed"` ⇒ `create-lost` (or generic failed-create) finding; every indeterminate-containment outcome ⇒ `create-indeterminate` finding; findings screen-sanitized (R12 posture)
- [ ] T023 [US3] Add apply-time channel-outcome tracking in `runUpdateFlow`/`renderConflictFile`, `src/engine/apply.ts` (~1154–1290, incl. the prefer-newer tracker-newer early return ~1181–1188): compare `flow.entry.changedFields` against actually-written patch keys and live-already-equal convergence; a planned channel that neither wrote nor converged ⇒ outcome detail `"<field>: planned, not applied (<cause>)"` + `channel-not-applied` finding; the R7 bound (`changed.includes(...)` ~1192–1204) and journal op planning (~1774–1812) stay byte-identical — reporting only (FR-007, research R7)
- [ ] T024 [US3] Derive the verdict and surface it: `ApplyResult.status = findings.isEmpty ? "applied" : "degraded"`; run markdown verdict line + `## Degradations` section in `renderRunMarkdown` (`src/engine/apply.ts` ~1947–1963, replacing the `aborted ? "aborted" : "applied"` literal ~1952); `degradations: { count, byKind, entries }` JSON projection via `buildPlanReportJson` in `src/engine/report.ts` (apply-only field, plan reports unchanged); `convergence-honesty` security assertion in `runSecurityAssertions` (`pass`/`fail` with per-kind counts, pattern of `run-abort`/`screening`)
- [ ] T025 [US3] Return `ExitCode.RUN_DEGRADED` from the apply handler in `src/cli/commands/apply.ts` when `result.status === "degraded"` — after the existing counters and report-path lines print unchanged (~84 area); `refused`/`aborted` lanes untouched
- [ ] T026 [P] [US3] Update the published exit table: add the `9 | RUN_DEGRADED` row to the table in `docs/cli.md` and the §3 exit-code table in `specs/009-operator-cli-plan-report/contracts/command-surface.md` (Documentation duty — same change as the code; docs are the "reproduces verbatim" source per `src/cli/exit-codes.ts` header)

**Checkpoint**: US3 independently functional — quickstart scenario 3 green; containment runs can never masquerade as converged success.

## Phase 6: Polish & Cross-Cutting Concerns

- [ ] T027 [P] Documentation sweep for the degraded verdict and honest run outcome in `README.md` and `docs/` (apply-usage, exit-code, and reporting sections; replace any "applied = success" wording that ignores degraded)
- [ ] T028 [P] Add the feature-025 **minor** entry to `CHANGELOG.md` (both defect fixes + honesty change, fleet finding IDs TLF-001/TLF-002) and bump the version in `package.json` (FR-011 release-publishable as minor)
- [ ] T029 Run the full quickstart.md validation (scenarios 1–4) and the complete `npm test` gate (unit + integration + contract + e2e + coverage minimum)

## Dependencies & Execution Order

### Phase Dependencies

- **Phase 1 (Setup)**: none — start immediately
- **Phase 2 (Foundational)**: after T002; **BLOCKS all user stories** (T006–T021 reference the `failed` intent status, `DegradationFinding`, `degraded` status, `RUN_DEGRADED`)
- **Phases 3–5 (Stories)**: after Phase 2. US1 and US2 are mutually independent (disjoint files: `apply.ts`+`completion.ts`+`mutations.ts` vs `build.ts`). US3's own behavior is independent, but its integration tests (T020 degraded-on-lost-create) read most natural after US1's `failed`-cell behavior — sequencing US1 → US2 → US3 keeps every checkpoint green; parallel staffing of US1/US2 is also valid.
- **Phase 6 (Polish)**: after all delivered stories.

### Within Each User Story

- Tests written FIRST and confirmed failing (Constitution VI)
- Within `src/engine/apply.ts`: T013 → T014 (US1), T022 → T023 → T024 (US3) — same-file, strictly sequential, never parallel
- Story checkpoint before the next story

### Parallel Opportunities

- T004 ∥ T005 (different files; T003 first if the same contributor also touches run-records — actually all three are disjoint files: T003 ∥ T004 ∥ T005)
- US1 tests: T006 ∥ T007 ∥ T008 ∥ T009 ∥ T010 (five distinct files)
- US1 impl: T011 ∥ T012 (completion.ts vs mutations.ts); T013 → T014 sequential after T011
- US2 tests: T015 ∥ T016; US2 impl: T017 → T018 (same file)
- US3 tests: T019 ∥ T020 ∥ T021; US3 impl T022 → T023 → T024 sequential (same file), T025 and T026 [P] after T024
- After Phase 2: US1 and US2 concurrently (disjoint files)
- Polish: T027 ∥ T028

## Parallel Example: User Story 1

```bash
# Tests first, all five files together:
Task: "Unit resolution table in tests/unit/engine-completion-resolution.test.ts"
Task: "Unit tracker precedence in tests/unit/tracker-create-state-resolution.test.ts"
Task: "Integration bootstrap in tests/integration/checked-create-bootstrap.test.ts"
Task: "Integration pre-dispatch posture in tests/integration/create-predirective-failure.test.ts"
Task: "Contract parity in tests/contract/create-state-resolution-parity.test.ts"

# Then the two disjoint implementation files together:
Task: "resolveCompletionState in src/engine/completion.ts"
Task: "name fallback in src/tracker/operations/mutations.ts"
# Then apply.ts sequentially: T013, then T014
```

## Implementation Strategy

### MVP First (User Story 1 only)

1. Phase 1 → Phase 2 (types green, behavior unchanged)
2. Phase 3: US1 tests fail → implement T011–T014 → checkpoint
3. **STOP and VALIDATE**: quickstart scenario 1 + `npm test`; the fleet's three create-loss repos would land every task. Ship-able containment of TLF-001 alone.

### Incremental Delivery

1. MVP (US1) → validated → the dominant silent data loss is gone
2. US2 → reorder convergence + plan self-consistency validated (scenario 2) → the description-swap signature is gone
3. US3 → honesty validated (scenario 3) → any residual/future regression is loud (report + exit 9)
4. Phase 6 → docs/CHANGELOG/minor version → fleet re-pins per quickstart fleet section; lanes green with zero expectation changes

## Notes

- [P] = different files, no incomplete dependency; tasks in `src/engine/apply.ts` never run in parallel with each other
- Quoted verbatim constraint text in task descriptions traces to data-model.md §1/§3/§4 and the contracts — implementation must not treat them as discretionary
- Commit after each task or logical group; commit messages carry no AI self-attribution (repo AGENTS.md)
- Avoid: touching the R7 bound, `retryClass: "never"`, or the indeterminate replay-prohibition — all are explicit non-regression targets (FR-009)
