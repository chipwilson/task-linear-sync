# Tasks: Accepted-Create Receipts with Absence Attribution

**Input**: Design documents from `specs/032-accepted-create-receipts/`

**Prerequisites**: plan.md (required), spec.md (required), research.md, data-model.md, contracts/ (C1–C4), quickstart.md

**Tests**: INCLUDED — constitution Principle VI (NON-NEGOTIABLE) requires every acceptance criterion enforced by at least one automated test, written before (or alongside) the implementation it covers. Write each story's tests first and confirm they FAIL before implementing.

**Organization**: Tasks grouped by user story; each story is an independently implementable and testable increment.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: US1…US4 map to spec.md user stories 1–4
- Exact file paths included per task

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Baseline + fixture scaffolding (no new dependencies — Node built-ins only, per constitution)

- [X] 01 Run the full baseline suite and record the pre-change green state (run `npm test` from repo root; every suite must pass BEFORE any 032 change — the byte-identity and frozen-surface claims depend on a clean baseline)
- [X] 02 [P] Scaffold test fixture directories per quickstart.md and the existing layout of `tests/fixtures/engine/worlds/indeterminate-create/` (world definition + `expected/` docs): create `tests/fixtures/engine/worlds/accepted-create-lost/`, `tests/fixtures/engine/worlds/delayed-visibility/`, `tests/fixtures/engine/worlds/read-outage-readback/`, `tests/fixtures/engine/worlds/receipt-write-failure/`, `tests/fixtures/engine/worlds/interrupted-readback/`, and the retained-document dir `tests/fixtures/reports/032-additivity/` (fixture report docs are captured in T025)

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: The receipt ledger — record shapes + durable writers every story depends on (contracts/create-receipt-ledger.md C1)

**⚠️ CRITICAL**: No user story work can begin until this phase is complete

- [X] 03 [P] Add `CreateReceipt` and `ReceiptAttestation` record shapes to `src/domain/run-records.ts` exactly per data-model.md §1–§2 — constraints verbatim: `schemaVersion: 1`; `attestations[]` only grows with `seq` = "1-based append order"; attestation `idempotencyKey = intentId|runId|trigger` and must appear "at most once per row" (replayed runs observe without double-counting); `notFound: true` present ⇔ `outcome === "absent"`; `failureDetail` present ⇔ `outcome === "read-failed"` and is sanitized + screened; `delayedVisibility: true` present ⇔ the observation turned a PREVIOUS latest-outcome `absent` into `present`; `issueId`/`issueKey`/`serverObservedAt` honest-optional ("ABSENT only when the response lacked it"); `serverObservedAt` = response `view.updatedAt` — never a fabricated createdAt (research R7); row never carries credential material
- [X] 04 [P] Add the `receipts` entry (`receipts/`) to `StateStorePaths` and `createStateStore` in `src/state/paths.ts` (additive path entry beside `intents`; same root, same owner-only posture)
- [X] 05 Implement `src/state/receipts.ts` (depends on T003, T004): `writeCreateReceipt` (row key `receipts/<intentId>.json`; idempotent — a re-write of identical acceptance content for the same `intentId` is a no-op and NEVER clobbers `attestations`; resolves only after the atomic rename completes, mirroring `writeCreateIntentBeforeAttempt` intent.ts:58–66), `appendAttestation` (rejects duplicate `idempotencyKey` by appending nothing, enforces monotonic `seq`, refreshes `updatedAt` from `store.clock`, writes via `atomicWriteJson`, screens `failureDetail` through the screener posture of `sanitizeProbeFailure`), `readReceipt`, `listAllReceipts` (sorted `(createdAt, intentId)` — the `listAllIntents` precedent), `latestOutcome` (last attestation outcome; empty ⇒ `"unobserved"`), `listUnresolvedReceipts` (latest outcome ∈ {`absent`, `read-failed`, `unobserved`}); rows are NEVER deleted by any writer
- [X] 06 [P] Unit tests `tests/unit/state-receipts.test.ts` (mirror `tests/unit/state-intent-transitions.test.ts` + `tests/unit/state-fs.test.ts` style): writer idempotency (replay appends nothing), append-only growth (arrays never shrink, `seq` monotonic), replay-stable `idempotencyKey`, screened `failureDetail`, `listUnresolvedReceipts` set membership incl. `unobserved`, owner-only atomic write posture, no-delete across repeated open/write/read cycles (C1.5)

**Checkpoint**: Foundation ready — receipt rows can be written, attested, and enumerated; user stories can begin.

---

## Phase 3: User Story 1 - A tracker-lost accepted create is provable server loss (Priority: P1) 🎯 MVP

**Goal**: Receipt-before-claim on the create commit path; same-run `getIssue` read-back with the honest tri-state; `create-accepted-then-absent` finding with BOTH evidence halves; `acceptedCreateLosses` report projection; exit 9; CI condition (f) (spec US1 AC1–AC6)

**Independent Test**: Fake-port run whose create succeeds (id/key returned) then becomes absent to the read-back → receipt + absent attestation durable; report carries the projection with both halves; exit 9; CI evaluator fails (f); zero further create requests in the whole history (quickstart Scenario 1 + 6)

### Tests for User Story 1 (write FIRST, ensure they FAIL) ⚠️

- [X] 07 [P] [US1] Integration test `tests/integration/accepted-create-loss.test.ts` over world `tests/fixtures/engine/worlds/accepted-create-lost/` (fake `Linear_Port`: create returns a view; the world then deletes the issue so `getIssue` ⇒ null): assert receipt row exists BEFORE `confirmed-created` (acceptance block complete: `issueId`, `issueKey`, `serverObservedAt`, `requestedAt` ≤ `respondedAt`, `stepIndex`, `attempt: 1`, team/project, `runId`); one `absent` attestation with `notFound: true` + read timestamp; `report.json` has `acceptedCreateLosses` `count: 1` and the entry carries intent id, task uuid, id/key, step/attempt, `acceptedAt`, `attestedAbsentAt` (1 stamp); run exit status degraded; request log shows ZERO create/retry/replay from the read-back (contracts/receipt-readback-resolution.md C2.1/C2.5, quickstart Scenario 1)
- [X] 08 [P] [US1] "No record, no claim" test `tests/unit/create-receipt-commit-gate.test.ts`: inject a `receipts/` write failure on the commit path → intent ends `indeterminate` UNCLASSIFIED (no `ambiguityClass`, no `resolution`) with an audit transition entry naming the receipt-write failure, NEVER `confirmed-created`; the cell is a failed outcome whose detail CONTAINS the `"outcome indeterminate"` discriminator (so today's `create-indeterminate` degradation posture applies); three further applying runs dispatch ZERO creates for the task (permanent containment, research R4; spec US1 AC1, FR-002, C1.2.3)
- [X] 09 [P] [US1] Contract-test additions for the new report shape in `tests/contract/report-schema.test.ts` and `tests/contract/engine-plan-report-schema.test.ts`: `acceptedCreateLosses` valid-present shape, `count: 0` + `unverifiedCount: n` legal shape, unknown entry keys REJECTED (`additionalProperties: false`), and ABSENT-field shape still validating (C3.1; fails until T014 lands)

### Implementation for User Story 1

- [X] 10 [US1] Commit-path receipting in `src/engine/apply.ts` `dispatchCreateAttempt`: bracket the single `port.createIssue` call (:1456) with injected-clock reads (`requestedAt` before, `respondedAt` after — none exist today); in the success branch (:1494–1498) call `writeCreateReceipt` (T005) BEFORE `updateCreateIntentStatus(..., "confirmed-created")` with `stepIndex` = the op's position in the run's mutation emission order and `attempt` = intent-chain dispatch ordinal (1 fresh / 2 guarded via `bornOfGuardedAttempt` / retry-cycle n+1 via `retryCycleIndex`); on receipt-write failure take the T008 posture (indeterminate unclassified, no landing, screened failed-cell detail containing "outcome indeterminate"); adoption `confirmed-created` sites (:1368, :1551, :1768) produce NO receipt (C1.2, C1.3, research R6)
- [X] 11 [US1] Post-apply read-back pass in `src/engine/apply.ts` `runUnderLock` (insert AFTER the checkpoint advance ~:498–500, BEFORE `writeRunReport` :502): for each receipt written THIS run, sequentially `context.deps.port.getIssue(issueId)` (≤ 1 call per receipt; `trackerDrift` :565–578 sequential precedent; rate-limit posture comes from the port layer); resolve view ⇒ `present`, null ⇒ `absent` (`notFound: true`), throw ⇒ `read-failed` (screened `failureDetail`) and append the `same-run-readback` attestation; each receipt resolves ONLY from its own read evidence (never inherited from a sibling); receipts with no usable `issueId`/`issueKey` are NOT read and resolve unverified (C1.3.2); the pass performs ZERO tracker mutations (C2.1)
- [X] 12 [US1] Report projection in `src/engine/report.ts`: `AcceptedCreateLossEntry` + `AcceptedCreateLosses` types per data-model §5 and a new optional top-level `acceptedCreateLosses?` on `PlanReportJson` assembled via the `...(x !== undefined ? {x} : {})` pattern (:414–420) so the key is ABSENT (never empty) on runs with zero loss AND zero unverified content, incl. ALL read-only surfaces; `count === entries.length`; entries ordered by receipt `(createdAt, intentId)`; `## Accepted-Create Losses` markdown section rendering iff present, after `## Degradations`, one bullet per entry + unverified-count line when `unverifiedCount > 0` (C3.1, C3.3)
- [X] 13 [US1] Verdict widening in `src/engine/apply.ts` `deriveRunVerdict` (:3660): `degraded` when ≥1 `DegradationFinding` OR ≥1 loss entry; `create-unverified` and `create-delayed-visibility` NEVER degrade; leave `src/cli/exit-codes.ts` and `src/cli/commands/apply.ts:87` untouched (degraded ⇒ exit 9 through the existing single mapping; FR-012, research R9)
- [X] 14 [US1] Schema amendment A-032-1: add the optional `acceptedCreateLosses` property to `specs/002-core-domain-contracts/contracts/plan-report.schema.json` (top-level `additionalProperties: false` preserved; projection + entry objects reject unknown keys; description cites `specs/032-accepted-create-receipts/contracts/run-report-accepted-create-losses.md`) — makes T009 pass
- [X] 15 [US1] CI count extraction + predicate: `src/ci/report-input.ts` read optional `acceptedCreateLosses.count` (absent ⇒ 0; `containedZeroCarrier` precedent at :151–183) onto `ParsedReport`; `src/ci/evaluate.ts` add `ConditionId` `"f"` to `CONDITION_IDS` (order a…f), `ConditionCounts.acceptedCreateLoss` (always computed), and predicate `(failOnAcceptedCreateLoss ?? true) && acceptedCreateLoss > (acceptedCreateLossThreshold ?? 0)` — the condition-(e) shape at :132 verbatim (C4.1)
- [X] 16 [US1] CI settings + surfaces: `src/ci/settings.ts` add `fail-on-accepted-create-loss` (default **true**, `parseBool` posture) + `accepted-create-loss-threshold` (default **0**) + `ENV_BY_FLAG` entries `TLS_CI_FAIL_ON_ACCEPTED_CREATE_LOSS` / `TLS_CI_ACCEPTED_CREATE_LOSS_THRESHOLD`; `src/ci/main.ts` append both to `FLAG_NAMES` (:26–43); `src/ci/summary.ts` `COUNT_KEYS` gains the (f) row (C4.2)
- [X] 17 [P] [US1] CI unit tests `tests/unit/ci-accepted-create-loss-condition.test.ts` (mirror `tests/unit/ci-contained-multi-condition.test.ts`): predicate matrix toggle-on/off × threshold × count; absent projection field ⇒ 0; `unverifiedCount` NEVER counted; settings defaults (true/0) + explicit `false` opt-out + env mapping; summary (f) line renders (C4.4)
- [X] 18 [US1] Action wiring: `action.yml` gains inputs `fail-on-accepted-create-loss` (description naming condition (f) + the explicit-'false' opt-out, matching the contained-* input wording) and `accepted-create-loss-threshold`, env passthrough, and arg building appended only when non-default (mirror the contained-multi pattern at :125–128); update `tests/contract/ci-action-shape.test.ts` for the six-condition surface

**Checkpoint**: US1 fully functional — a tracker-lost accepted create is provable end-to-end (receipt + attestation + report + exit 9 + CI (f)) with zero re-creation. MVP candidate.

---

## Phase 4: User Story 2 - Delayed visibility reclassifies on the next run; persistent absence stays loud (Priority: P2)

**Goal**: Pre-apply re-read of unresolved receipts — presence closes with the informational `create-delayed-visibility` record; continued absence repeats `create-accepted-then-absent` with a fresh attestation every run (spec US2 AC1–AC4)

**Independent Test**: Run 1 records the loss finding; the fake tracker makes the issue visible; run 2 appends `delayedVisibility` and reports NO finding for it; run 3 never re-reads the closed receipt; persistent-absence variant repeats the finding across three runs with exactly one create ever (quickstart Scenario 2)

### Tests for User Story 2 (write FIRST, ensure they FAIL) ⚠️

- [X] 19 [P] [US2] Integration tests: `tests/integration/delayed-visibility.test.ts` over world `tests/fixtures/engine/worlds/delayed-visibility/` (run 1 absent ⇒ finding; re-add the SAME issue id to the fake world; run 2 ⇒ receipt CLOSED with attestation `present` + `delayedVisibility: true`, run-2 report carries NO `acceptedCreateLosses` entry for it, run 3 request log shows no `getIssue` for the id, exactly one issue for the task in the whole history) AND `tests/integration/persistent-absent-repeat.test.ts` (three runs still-absent ⇒ finding repeats each run with a growing `attestedAbsentAt` trail, exit 9 each run, ZERO create re-dispatches across all runs) (C2.3, spec US2, quickstart Scenario 2)

### Implementation for User Story 2

- [X] 20 [US2] Pre-apply re-read pass in `src/engine/apply.ts` (`applySyncPlan`/`runUnderLock`, inserted AFTER gates + lock acquisition + plan-stability re-check ~:398–425 and BEFORE `deriveFlows`/any mutation work): enumerate `listUnresolvedReceipts` (latest outcome ∈ {`absent`, `read-failed`, `unobserved`}) and issue ≤ 1 `port.getIssue` per unresolved receipt; `present` ⇒ close the receipt with a `later-run-reread` attestation and append `delayedVisibility: true` ONLY when the previous outcome was `absent` (from `read-failed`/`unobserved` ⇒ plain verification, no marker); `absent` ⇒ repeat `create-accepted-then-absent` with a fresh attestation; `read-failed` ⇒ unverified this run; an aborted later run surfaces no findings but keeps attestations durable (observations, not claims) (C2.3, research R8)
- [X] 21 [US2] Cross-run finding plumbing in `src/engine/apply.ts` + `src/engine/report.ts`: pre-apply-pass outcomes seed this run's loss/unverified finding inputs so repeated `accepted-then-absent` receipts appear in THIS run's `acceptedCreateLosses` with the FULL attestation trail (`attestedAbsentAt` oldest-first) and degrade the verdict; delayed-visibility records NEVER enter the report projection (informational, durable-only; C2.4, C3.1)

**Checkpoint**: US1 + US2 both work — losses persist loudly with growing evidence and honest eventual-consistency closure.

---

## Phase 5: User Story 3 - An unreadable read-back is honest unknown, never loss (Priority: P2)

**Goal**: `create-unverified` is the only outcome for unreadable reads — zero blame, never counted as loss, never fails CI (f); cross-run resolution of unknowns when evidence later arrives (spec US3 AC1–AC3)

**Independent Test**: One receipt whose read-back throws while another reads cleanly absent ⇒ `unverifiedCount: 1` + loss only for the clean-absent one; total-outage variant ⇒ `count: 0`, verdict not degraded by the unknowns, condition (f) passes (quickstart Scenario 3)

### Tests for User Story 3 (write FIRST, ensure they FAIL) ⚠️

- [X] 22 [P] [US3] Integration test `tests/integration/read-outage-readback.test.ts` over world `tests/fixtures/engine/worlds/read-outage-readback/` (fake `scriptFailure("getIssue", …)` on one receipt, clean null on another): per-receipt resolution (sibling failure never inherited); partial-outage report ⇒ `count: 1` (clean absent only) + `unverifiedCount: 1`; total-outage report ⇒ `count: 0`, `unverifiedCount: n`, no loss attribution text anywhere, condition (f) passes, verdict not degraded BY THE UNKNOWNS; cross-run variants on later runs: `read-failed → absent` ⇒ FIRST `create-accepted-then-absent` finding (both halves now exist), `read-failed → present` ⇒ plain verification, no marker, no finding (C2.2, C2.3.2, spec US3, quickstart Scenario 3)
- [X] 23 [P] [US3] Unit tests `tests/unit/engine-report-accepted-losses.test.ts`: `count: 0` + `unverifiedCount > 0` projection shape legal; `unverifiedCount` never included in `count` or in entries; projection ABSENT (no empty object) on clean + read-only plan/check runs; markdown unverified line renders only when `unverifiedCount > 0` (C3.1, C3.3)

### Implementation for User Story 3

- [X] 24 [US3] Unknown-honesty hardening in `src/engine/apply.ts` + `src/engine/report.ts`: receipts unresolved at run end (read-failed this run; never-read no-usable-id receipts per C1.3.2) count into `unverifiedCount`; verify no code path can emit loss text without a paired `absent` attestation (FR-016) and that unverified entries/cause text name nobody (screened detail only); CI (f) count source remains `acceptedCreateLosses.count` ONLY (C2.2.2, C4.3)

**Checkpoint**: Unknowns are honest — outage runs carry zero blame while remaining visible.

---

## Phase 6: User Story 4 - Strictly additive: untouched runs byte-identical, touched lanes self-explanatory (Priority: P3)

**Goal**: Byte-identity for every untouched scenario; receipts follow the ledger lifecycle (retain-forever, screened, owner-only); interrupted-run receipts recover; lane state alone answers the dispatch question (spec US4 AC1–AC4)

**Independent Test**: Replay the byte-identical regression fixtures ⇒ unchanged; inspect `receipts/` after any world run ⇒ per-task dispatch answer; interrupted run ⇒ next run resolves the `unobserved` receipt (quickstart Scenarios 5 + 7)

### Tests for User Story 4 (write FIRST, ensure they FAIL) ⚠️

- [X] 25 [P] [US4] Additivity contract test `tests/contract/report-032-additivity.test.ts` with retained byte-exact fixture documents in `tests/fixtures/reports/032-additivity/` (clean-run report, plan-report, loss-run report, unverified-only run report; assert via the `readFileSync` equality drift pattern of `tests/contract/report-029-additivity.test.ts:114`): untouched scenarios contain NO `acceptedCreateLosses` key and re-serialize byte-identically to the current release (FR-015, SC-004, C3.2)
- [X] 26 [P] [US4] Interrupted-run test `tests/integration/interrupted-receipt-recovery.test.ts` over world `tests/fixtures/engine/worlds/interrupted-readback/` (run aborts AFTER receipting, BEFORE read-back): receipt exists with zero attestations (`unobserved`) and no report claims anything about it; a later gated run's pre-apply pass resolves it (present ⇒ closed, no marker; absent ⇒ first finding; failed ⇒ unverified) (spec Edge Case 3, quickstart Scenario 5)
- [X] 27 [US4] Lane-state inspection test `tests/unit/lane-state-dispatch-answer.test.ts`: for each terminal scenario of US1–US3 + the receipt-write-failure world, joining `receipts/` + `intents/` by `taskUuid` through the `StateStore` alone answers (receipted-and-accepted? accepted id? verification outcome?) and distinguishes never-dispatched (no receipt, no intent), accepted-but-unreceiptable (unclassified `indeterminate` intent + no receipt row), and each resolution outcome — no external tooling (C1.4, FR-013, SC-005)
- [X] 28 [P] [US4] Lifecycle-honesty test `tests/unit/state-receipts-redaction.test.ts`: `failureDetail` screened on write (`[redacted:<category>]` posture, `src/engine/screening.ts`); receipt content keys are ids/keys/timestamps/coordinates only (no credential surface); rows never deleted across runs or prune-shaped maintenance (C1.1.4, data-model §8.5, research R2)

**Checkpoint**: All four stories independently functional; untouched lanes byte-identical; lanes self-explanatory.

---

## Phase 7: Polish & Cross-Cutting Concerns

- [X] 29 [P] Docs: `docs/engine.md` — state-layout table row for `receipts/`, apply posture prose (receipt-before-claim, read-back, pre-apply re-read), schema-amendment note (A-032-1, ABSENT-not-empty + byte-identity rules)
- [X] 30 [P] Docs: `docs/cli.md` — exit-9 row wording names accepted-then-absent (row 9 text only, table shape unchanged) + degraded-run prose update
- [X] 31 [P] Docs: `docs/ci-enforcement.md` — condition table row (f) (follow the row-(e) "ONLY addition to the table" phrasing precedent, now amended), action-inputs table rows for both new inputs, summary/output posture
- [X] 32 [P] Contract docs: `specs/002-core-domain-contracts/contracts/run-state.md` gains the receipt-ledger lifecycle section; `specs/013-ci-enforcement-layer/contracts/action.md` six-condition sentence + wrapper-api note
- [X] 33 `docs/contract-amendments.md` dated A-032-1 entry; regenerate `tests/contract/snapshots/frozen-surface.json` ONLY for genuinely new exported type names from `src/engine/report.ts` / `src/state/receipts.ts` / `src/domain/run-records.ts`, with a dated amendment note (C3.5.3)
- [X] 34 `CHANGELOG.md` entry for feature 032 (additive surfaces + honesty rules; no version bump here — release process owns `package.json`)
- [X] 35 E2E: extend `tests/e2e/cli-apply-exit-codes.test.ts` (loss lane ⇒ exit 9, unverified-only lane ⇒ exit 0 when nothing else degraded) and `tests/e2e/ci-enforcement-action.test.ts` (condition (f) fails on the loss fixture by default; `fail-on-accepted-create-loss: false` passes)
- [X] T036 Run `npm test` (full pyramid + coverage gate) and execute quickstart.md Scenarios 1–7 end-to-end; confirm SC-001…SC-007 evidence

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: none — start immediately
- **Foundational (Phase 2)**: after Setup; BLOCKS all user stories (every story reads/writes receipt rows)
- **User Stories (Phases 3–6)**: all begin after Foundational
  - **US1 (P1)** is the MVP and defines the commit gate + projection that US2/US3/US4 tests assert against — start it first
  - **US2** extends US1's receipt ledger with the pre-apply pass (needs T010–T012)
  - **US3** asserts honesty on US1's tri-state + US2's cross-run transitions (T022 cross-run variants need T020)
  - **US4** is the non-regression net; its fixture capture (T025) wants US1–US3 outputs stable, though T027/T028 need only Foundational + T010
- **Polish (Phase 7)**: after the stories being shipped; T033/T035/T036 after all included stories

### Within Each User Story

- Tests written FIRST and confirmed RED, then implementation, then GREEN
- Ledger writers (Phase 2) before commit-path changes; commit path before read-back; read-back/report before CI counting; engine before action/docs surfaces

### Parallel Opportunities

- T001 ∥ T002 (Setup)
- T003 ∥ T004 (different files); T006 test file authored against T005's frozen API
- US1: T007 ∥ T008 ∥ T009 (three test files, all RED); T017 ∥ T015/T016 authoring; T012 report surface ∥ T015/T016 CI surfaces (different files) once T011 defines outcomes
- US2: T019 (tests) ∥ nothing internal (single pass); after US1, US2 and US3's non-cross-run tasks (T023, T027, T028) can proceed in parallel
- Polish: T029 ∥ T030 ∥ T031 ∥ T032 (four distinct doc files)

---

## Parallel Example: User Story 1

```bash
# Tests first — all three fail against the current release:
Task: "Integration accepted-create-loss test in tests/integration/accepted-create-loss.test.ts"
Task: "No-record-no-claim commit-gate test in tests/unit/create-receipt-commit-gate.test.ts"
Task: "Report-shape contract additions in tests/contract/report-schema.test.ts + engine-plan-report-schema.test.ts"

# CI surfaces once the projection exists — different files:
Task: "CI count extraction + condition (f) predicate in src/ci/report-input.ts + src/ci/evaluate.ts"
Task: "CI settings/flags/summary in src/ci/settings.ts + src/ci/main.ts + src/ci/summary.ts"
Task: "CI unit tests in tests/unit/ci-accepted-create-loss-condition.test.ts"
```

---

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Complete Phase 1: Setup (T001–T002)
2. Complete Phase 2: Foundational (T003–T006) — receipt ledger durable + enumerable
3. Complete Phase 3: US1 (T007–T018) — provable loss end-to-end
4. **STOP and VALIDATE**: quickstart Scenarios 1 + 6; confirm exit 9, both evidence halves, CI (f), zero re-creation
5. Ship-able: honest environment-integrity attribution is live

### Incremental Delivery

1. Setup + Foundational → ledger ready
2. + US1 → loss proof + projection + CI (f) → **MVP**
3. + US2 → cross-run resolution (delayed visibility / persistent loud absence)
4. + US3 → unknown-honesty hardening incl. cross-run unverified resolution
5. + US4 → byte-identity fixtures + interruption recovery + forensic inspection evidence
6. Polish → docs/amendments/e2e/full-suite — release-ready

### Parallel Team Strategy

With multiple developers: one owns Phase 2; then Dev A: US1 (engine), Dev B: CI surfaces (T015–T018, T031) once T012's shape freezes, Dev C: US4 fixtures/inspection (T025, T027, T028) — distinct files throughout.

---

## Notes

- Tests are mandatory here (constitution VI) — each story's test tasks precede implementation and must be RED first.
- [P] tasks = different files, no shared-state conflicts.
- Frozen surfaces to leave untouched: `src/tracker/**` (port, GraphQL allowlist), `src/cli/exit-codes.ts`, `DegradationFinding.kind` enum, existing `degradations`/`reconciliations`/`containments` shapes.
- Byte-identity is a first-class deliverable: T025's retained fixtures are the release's drift guard.
- Commit after each task or logical group; stop at any checkpoint to validate a story independently.
