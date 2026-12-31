---

description: "Task list for feature 036 — Exclude Container Issues From The Tracker"
---

# Tasks: Exclude Container Issues From The Tracker

**Input**: Design documents from `specs/036-exclude-container-issues/`

**Prerequisites**: [plan.md](./plan.md), [spec.md](./spec.md), [research.md](./research.md), [data-model.md](./data-model.md), [contracts/](./contracts/), [quickstart.md](./quickstart.md)

**Tests**: INCLUDED — Constitution VI (NON-NEGOTIABLE test-first) and research R10: write each story's tests first and confirm they FAIL before implementing. All tests hermetic over the injected fake `Linear_Port` (existing engine-harness conventions); zero real tracker calls, placeholder identifiers only, hand-authored corpus-reproduction fixtures (025 precedent) — including the reported "001-tasks-to-issues" header file.

**Organization**: US1 = P1 document-header blocks stop becoming issues (the reported spec-kit defect) 🎯 MVP; US2 = P2 rollup/group containers under structural adapters stop becoming issues; US3 = P3 pre-existing container issues surfaced as cleanup candidates (flag-only). Contracts mapping: `container-issue-policy.md` → C1 key → Foundational (T003), C1.2/C1.3 validator + C2 suppression rule → US1, C3 escape hatch → US1 legacy pin (T011), C4 orthogonality → US2 matrix (T018); `suppressed-cell-plan-report.md` → C1/C2/C4 → US1 (T005/T009/T014/T015), C3 gate/census exclusions → US1 (T016/T017), C5 projection → US1 rows (T016) + US3 candidate mapping (T023/T024), C6 pins → US1 (T011) + Polish (T027). Data-model: §1 E1 + V1–V3 → T004/T008/T013; E2 + S1–S5 → T005/T009/T014/T015/T017/T024; E3 + L1–L3 → T006/T016/T023/T024; §2 transitions → T019/T020; §4 regression fence → T011/T018/T027.

**File-conflict warning (strictly sequential, never [P] across stories in these files)**: `src/parsing/extract.ts` (T013 US1), `src/engine/build.ts` (T014 US1 → T020 US2 → T024 US3), `src/engine/apply.ts` (T015 US1 → T020 US2), `src/engine/report.ts` (T006 Foundational → T016 US1 → T024 US3), `src/config/load.ts` (T012 US1).

## Phase 1: Setup

**Purpose**: Verified baseline on the feature branch

- [X] T001 Confirm branch `036-exclude-container-issues` and commit the spec/plan/design artifacts under `specs/036-exclude-container-issues/` (repo root)
- [X] T002 Run `npm run typecheck && npm test` and confirm a fully green baseline; record the pre-feature pins in the commit message body: the report additivity baselines under `tests/fixtures/reports/` (the escape-hatch legacy-pin source for T011), the 031 `headingTaskPolicy` fixture-suite outcomes (orthogonality fence T018), and the current `duplicateTitleCensus` fixtures (census-exclusion fence T016)

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Additive type/config extensions only — zero behavior change. **CRITICAL**: blocks all user stories (their tests reference these shapes).

- [X] T003 [P] Add `containerIssuePolicy` to `src/config/schema.ts` and `src/config/defaults.ts` — per contracts/container-issue-policy.md C1 verbatim: type `"suppress" | "issues"`, built-in default `"suppress"`, "Precedence: built-in default → config file → programmatic overrides (unchanged deep-merge)"; NO third value ("There is NO per-team, per-path, or per-framework scoping and no third value"); named refusal lands with T012, so until then an unvalidated value must never reach build behavior
- [X] T004 [P] Add optional `documentHeader?: true` to `TaskDraft` in `src/parsing/extract.ts` and `Task` in `src/domain/task.ts`, and thread it through draft→task materialization in `src/parsing/taskfile.ts` (alongside the 031 `structuralRole` ride-along) — per data-model.md E1 verbatim the field is set only by extraction later (T013); values never populated yet, behavior unchanged (V3: "parse output is byte-identical under `"suppress"` and `"issues"`")
- [X] T005 [P] Extend `src/domain/plan.ts` — per contracts/suppressed-cell-plan-report.md verbatim: `PlanDecision` "gains exactly one member: `"suppressed-container"`"; add optional `containerKind?: "document-header" | "rollup" | "group"` ("present iff decision is `"suppressed-container"`") and optional `documentHeader?: true` ("present iff extraction tagged the task, under BOTH policies (display-only)"); the six existing decision members keep their meanings
- [X] T006 [P] Declare the `suppressedContainers` row shape in `src/engine/report.ts` — per contract C5 verbatim: `{ filePath, lineNumber?, containerKind, title (screened), frameworkId, featureName?, issueId?, teamKey?, project?, cleanupCandidate }`; projection is schema-optional and "OMITTED (absent key, zero markdown) when empty"; computation stays empty until T016

**Checkpoint**: Types compile repo-wide; behavior unchanged (`npm test` still green). User stories can begin.

## Phase 3: User Story 1 — Feature header blocks stop becoming issues (Priority: P1) 🎯 MVP

**Goal**: A document-leading "Tasks: …" header with its metadata block never becomes or updates a tracker issue on any surface; real tasks sync exactly as before (spec US1, FR-001/002/003/005/008/009; US1 AC1–AC3).

**Independent Test**: quickstart scenario A + E: the reproduced header file plans a `suppressed-container` cell with `containerKind: "document-header"`; the fake port never sees a header mutation and no description carries the metadata lines; second apply = zero changes; policy `"issues"` byte-reproduces the pre-036 pinned plan. Testable without US2/US3.

### Tests for User Story 1 ⚠️ (write FIRST, confirm they fail)

- [X] T007 [P] [US1] Unit validator tests in `tests/unit/container-issue-policy.test.ts` — contract C1.2 verbatim: any value other than `"suppress"`/`"issues"` — "including `true`, `null`, `"none"`, or `"legacy"`" — refuses "at config load with the named `ContainerIssuePolicyConfigError` … before any parsing or mutation, mapping to the configuration exit code. No silent fallback"; default `"suppress"`; C1.3 deep-merge precedence order; effective-config surfacing
- [X] T008 [P] [US1] Unit extraction-tagging tests in `tests/unit/extract-document-header.test.ts` — data-model V1–V3 verbatim: tag iff "its line is the document-title heading" (021 C1: "first non-blank/non-fenced line, ATX level 1, grammar-matching, yields no `Local_Task_ID`") "under EVERY adapter"; "mid-file level-1 headings, fenced `#` lines, and placeholder-title headings never gain the tag"; V2 "a synthesized rollup (lineNumber 0) … NOT `documentHeader`"; V3 byte-identical parse output across both policy values
- [X] T009 [P] [US1] Unit disposition tests in `tests/unit/build-container-disposition.test.ts` — contract C1.2 placement verbatim: re-mark "AFTER matching and title derivation, BEFORE action assignment and gate arming"; C2 discipline: `changedFields: []`, `desiredTitle` omitted, `lowConfidenceGateStatus: "passed"`, never contributes `lowConfidencePresent` (S1), no `unresolvedConflict` — "conflict lane skipped" (S3); `containerKind` precedence "when a cell matches both recognitions the value is `"document-header"`"
- [X] T010 [P] [US1] Integration world `tests/fixtures/engine/worlds/speckit-header/` (hand-authored reproduction of the reported file: `# Tasks: Tasks to GitHub Issues` + `Spec: 001-tasks-to-issues` / `Created: 2026-01-20` / `Total Tasks: 35` / `Estimated Time: 6-8 hours` + phases with `T001`–`T003` checkbox tasks) + `tests/integration/engine-036-header.test.ts` — quickstart scenario A verbatim: header cell `decision: "suppressed-container"`, `containerKind: "document-header"`; each checkbox task one ordinary `create`; "zero created issues for the header"; "no created description contains the metadata lines (`Spec:` / `Created:` / `Total Tasks:` / `Estimated Time:`)" (FR-002); report lists `cleanupCandidate: false`; apply→re-apply zero changes (SC-003)
- [X] T011 [P] [US1] Contract legacy pin in `tests/contract/plan-036-legacy-pin.test.ts` — contract C3: with `"issues"` the plan "reproduces the pre-036 pinned plan fixture byte-for-byte apart from the display-only `documentHeader` tag"; pin against the T002-recorded baselines under `tests/fixtures/reports/` (C6: legacy fixtures "stay byte-identical apart from the display-only `documentHeader` tag")

### Implementation for User Story 1

- [X] T012 [US1] Create `src/config/container-issue-policy.ts` mirroring `src/config/heading-task-policy.ts` (code-shipped value set, `validateContainerIssuePolicy`, named `ContainerIssuePolicyConfigError` with stable `name`, `key: "containerIssuePolicy"`, structured reason, offending value described — C1.2) and wire the load-time validation call into `src/config/load.ts` beside `headingTaskPolicy`; export through `src/config/index.ts` (A-036-1)
- [X] T013 [US1] Set `documentHeader: true` on the document-title heading draft in `src/parsing/extract.ts` for EVERY adapter — non-structural branch (tag where `currentHeadingIsTitle` is computed, ~line 299) AND the structural rollup branch (~lines 240–257, which keeps BOTH tags per research R4); synthesized rollup stays untagged (V2); no other behavior changes (tag is policy-independent)
- [X] T014 [US1] Disposition pass in `src/engine/build.ts` at entry assembly (where `structuralRole` rides the cell, ~line 586): when resolved `containerIssuePolicy === "suppress"` and the task is a container (`documentHeader === true` OR `structuralRole ∈ {"rollup","group"}` per contract C2), set `decision: "suppressed-container"` + `containerKind` (precedence `document-header`); position after matching/title derivation, before action assignment and gate arming (C1.2); ride `documentHeader` onto the cell under both policies (C2 display-only); suppressed cells keep normal match/confidence fields populated (S4)
- [X] T015 [US1] No-write lane in `src/engine/apply.ts` for `"suppressed-container"` — contract C4 verbatim: "zero `Pms_Port` calls and zero repository writes for suppressed cells, including line-ref render-back"; nothing journaled (research R7: "the audit manifest an accurate undo log"); plan guards / Plan_Reference / Confirmation_Key handling unchanged
- [X] T016 [US1] Projection + census exclusion in `src/engine/report.ts` — C5: one row per suppressed cell, "ordered by (filePath, lineNumber; synthesized rollups sort by filePath)", screened titles, markdown section "renders iff the projection is non-empty", "never changes `check` exit semantics"; C3.2: suppressed cells excluded from duplicate-title census grouping and the dispatch gate ("their titles may be generic, e.g. \"Tasks\"")
- [X] T017 [US1] Gate exclusion in `src/matching/gating.ts` — C3.1 verbatim: suppressed cells "MUST NOT arm or participate in the accept-low-confidence gate (plan-level or cell-level)"; all other cells' confidence/gate behavior byte-unchanged

**Checkpoint**: US1 independently functional — quickstart scenarios A + E green; MVP delivers zero header/container-issue creation for the reported defect with an escape hatch.

## Phase 4: User Story 2 — Grouping containers stop becoming issues (Priority: P2)

**Goal**: Rollup and group container cells under structural adapters (kiro, open-spec) — including synthesized rollups — never mutate the tracker, across the full `headingTaskPolicy` × `containerIssuePolicy` matrix; work-bearing headings and leaves unaffected (spec US2, FR-001/003/004/009; US2 AC1–AC3).

**Independent Test**: quickstart scenario B + D: for both fixture families and the no-title-heading file, no `structuralRole` cell mutates the port; leaf decisions identical across `headingTaskPolicy` values; a work-bearing heading (`## 2.1: Create schema`) still creates exactly one issue; property tier proves determinism + flip convergence. Testable with US1's engine lane present (shared disposition) but no US3 code.

### Tests for User Story 2 ⚠️ (write FIRST, confirm they fail)

- [X] T018 [P] [US2] Integration worlds `tests/fixtures/engine/worlds/kiro-containers/` + `tests/fixtures/engine/worlds/open-spec-containers/` (title heading + group headings + leaves; one file WITHOUT a list-title heading → synthesized rollup) + `tests/integration/engine-036-structural.test.ts` — quickstart scenario B verbatim: for `headingTaskPolicy` ∈ {container, structure} × both fixtures "no `structuralRole` cell mutates the port"; the synthesized-rollup file "suppresses a row with `containerKind: \"rollup\"` and no `lineNumber`"; "leaf set and their decisions are identical across the policy pair (031 C4.2 leaf-invariance extended to disposition)"; contract C4 orthogonality matrix (research R3, all four cells)
- [X] T019 [P] [US2] Property tests in `tests/property/container-suppression.test.ts` — contract C5 + research R9 verbatim: "The container decision is a pure function of file content plus the resolved policy: same inputs → same tagged set and same suppressed set"; "Policy flips converge … (≤1 reconciling update per cell regaining eligibility, then zero changes), pairing through the unchanged `Stable_UUID`"; repeated plan builds are byte-identical (`planId` equal); repeated apply over unchanged inputs = zero changes (SC-003)

### Implementation for User Story 2

- [X] T020 [US2] Close any structural-axis gaps surfaced by T018/T019 in `src/engine/build.ts` + `src/engine/apply.ts`: confirm the T014 rule reaches `structure`-policy rollups and `container`-policy group cells; confirm the T015 no-write lane covers container `[KEY-N]` line-ref render-back for structural cells (031 render-back posture); confirm policy-flip pairing needs no new code (identity-based, R9) — fix only where tests demonstrate gaps; 031 suites must stay green untouched (orthogonality fence, C4)

**Checkpoint**: US1 AND US2 independently functional — quickstart scenarios B + D green; zero container-derived issues across all built-in adapters.

## Phase 5: User Story 3 — Existing container issues are surfaced for cleanup, never auto-touched (Priority: P3)

**Goal**: A previously-synced container issue (carrying the durable identity anchor) is listed as a cleanup candidate with its tracker reference; the tool never updates/closes/deletes it; after manual cleanup nothing is recreated and no warning is raised (spec US3, FR-006/007; US3 AC1–AC3).

**Independent Test**: quickstart scenario C: seed the fake port with the pre-036 carrier attachment on an issue; plan lists `cleanupCandidate: true` with `issueId`/team/project; apply makes zero port calls for it; simulated manual close/delete → next run lists no candidate, no recreate, no warning; carrier-stripped issues degrade to the existing unmapped-issue posture with no similarity pairing (R6).

### Tests for User Story 3 ⚠️ (write FIRST, confirm they fail)

- [X] T021 [P] [US3] Integration world `tests/fixtures/engine/worlds/pre036-container-issue/` (fake port pre-seeded with an issue carrying the header task's canonical `Sync_Attachment` identity UUID, written as the pre-036 create lane would) + `tests/integration/engine-036-cleanup.test.ts` — quickstart scenario C verbatim: plan "lists `cleanupCandidate: true` with the `issueId`/team/project reference"; "apply makes zero port calls for it (no update, close, delete, metadata)"; "after simulating manual close/delete, a re-run lists no candidate and creates no replacement issue and no warning"; add a journal assertion — "no journal entries reference suppressed cells" (R7); carrier-stripped variant lands in the unmapped lane, "never … re-titled by title-similarity pairing" (030 posture, R6)
- [X] T022 [P] [US3] Unit projection-mapping tests in `tests/unit/report-suppressed-containers.test.ts` — contract C5 verbatim: `cleanupCandidate === true` "iff the cell's `match` resolved an existing issue via the durable identity anchor"; unmatched cells omit `issueId?/teamKey?/project?` keys entirely; "OMITTED (absent key, zero markdown) when empty"; order `(filePath, lineNumber; synthesized rollups sort by filePath)`; lifecycle L1–L3 (rows appear/disappear with the policy; candidates never affect `check` exits)

### Implementation for User Story 3

- [X] T023 [US3] Candidate wiring in `src/engine/report.ts` — populate `issueId`/`teamKey`/`project` from the suppressed cell's `match`/routing (S4: "populated by the normal matching pass (identity-anchor match when the issue exists)"), set `cleanupCandidate`; markdown labels cleanup candidates and carries the tracker reference; matched suppressed issues stay OUT of the `unmappedIssues` lane (R8: "a matched container issue is not unmapped")
- [X] T024 [US3] Match-lane verification in `src/engine/build.ts` — S4 holds end-to-end: suppressed cells run the full durable-identity matching pass (no skip) while the conflict/marker lane stays skipped (S3) and journaling stays clean (C3.4: cells "MUST NOT … appear in the rollback journal"); fix only where T021 demonstrates gaps

**Checkpoint**: All three user stories independently functional — quickstart scenario C green; legacy boards get an honest, flag-only cleanup ledger.

## Phase 6: Polish & Cross-Cutting Concerns

**Purpose**: Surfaces, documentation duty, and amendment bookkeeping across all stories

- [X] T025 [P] Documentation: `containerIssuePolicy` row in the README configuration table; a docs/ section describing container suppression, the four-cell policy matrix (research R3), and the cleanup-candidate posture ("The tool MUST NOT close, delete, archive, or otherwise destructively mutate a cleanup candidate; cleanup is operator-driven only", spec FR-007); the `Attribute_Ownership_Matrix` doc note (plan gate row VIII: suppression "stops owner→mirror flow for container entries (a disposition, not an ownership flip)"; tracker-side cleanup stays human/PMS-owned)
- [X] T026 [P] Thin e2e slice in `tests/e2e/cli-036-report.test.ts` — quickstart scenario F: the CLI report renders the "Suppressed containers" section iff rows exist and omits it when empty; `check` exit semantics unchanged by suppression alone (C5.3); credentials never involved (read-only fixtures)
- [X] T027 Record rows A-036-1 (config key), A-036-2 (`documentHeader` ride-along), A-036-3 (plan/report additive schema growth) in `docs/contract-amendments.md`; re-pin the `plan-report` schema fixtures and report additivity baselines under `tests/fixtures/reports/` once via the documented regen flag as a recorded amendment act (contract C6), with the T011 legacy pin byte-identical apart from the display-only tag
- [X] T028 Full validation: `npm run typecheck && npm test` green with coverage thresholds enforced; walk quickstart scenarios A–F end to end; add the feature entry to `CHANGELOG.md`

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: none — start immediately
- **Foundational (Phase 2)**: after Setup — BLOCKS all user stories (T007–T022 reference the T003–T006 shapes)
- **User Stories (Phases 3–5)**: all depend on Foundational. US1 must land before US2/US3 close-out work (both stories' assertions ride the US1 disposition/no-write/projection lane), but US2/US3 tests can be authored against the US1 checkpoint in parallel
- **Polish (Phase 6)**: after all delivered stories

### User Story Dependencies

- **US1 (P1)**: starts at the Foundational checkpoint; fully self-contained MVP (document-header axis)
- **US2 (P2)**: after the US1 checkpoint — verifies the structural axis of the same engine rule; independently testable via scenarios B + D
- **US3 (P3)**: after the US1 checkpoint — candidate mapping rides the same projection; independently testable via scenario C; no dependency on US2

### Within Each User Story

- Tests written FIRST and confirmed failing (Constitution VI)
- Domain/config types (Foundational) → engine build disposition → apply lane → report projection
- Story checkpoint before next priority

### Parallel Opportunities

- T003–T006 all [P] (different files)
- T007–T011 all [P] (distinct test files; authoring needs only Foundational)
- Within US1 implementation: T012 (config), T013 (parsing) parallel; T014 → T015/T016/T017 are serialized by the conflict-warning files
- T018/T019 [P]; T021/T022 [P]; T025/T026 [P]
- Never [P] across `build.ts`, `apply.ts`, `report.ts`, `extract.ts`, `load.ts` (see conflict warning)

## Parallel Example: User Story 1

```bash
# Tests together (after Phase 2 checkpoint, before any implementation):
Task: "Unit validator tests in tests/unit/container-issue-policy.test.ts"            # T007
Task: "Unit extraction-tagging tests in tests/unit/extract-document-header.test.ts"  # T008
Task: "Unit disposition tests in tests/unit/build-container-disposition.test.ts"     # T009
Task: "Header world + integration test tests/integration/engine-036-header.test.ts"  # T010
Task: "Contract legacy pin tests/contract/plan-036-legacy-pin.test.ts"               # T011

# Implementation start in parallel:
Task: "src/config/container-issue-policy.ts + load.ts wiring"   # T012
Task: "documentHeader tagging in src/parsing/extract.ts"        # T013
```

## Implementation Strategy

### MVP First (User Story 1 only)

1. Phase 1 → green baseline + recorded pins
2. Phase 2 → additive types, behavior unchanged
3. Phase 3 → header suppression + escape hatch; **STOP and VALIDATE** quickstart A + E
4. Ship: the reported "001-tasks-to-issues: Tasks: …" issue class stops at the source

### Incremental Delivery

1. MVP (US1) → structural formats next (US2, scenarios B + D) → legacy-board ledger (US3, scenario C) → docs/e2e/amendments (Polish)
2. Each story is a checkpoint; policy `"issues"` keeps every interim state reversible

### Parallel Team Strategy

1. One dev: Foundational → US1 engine lane (T012–T017, serialized on conflict files)
2. Second dev (after Foundational): US1/US2/US3 test authoring (T007–T011, T018–T019, T021–T022)
3. US2/US3 close-out (T020, T023–T024) after the US1 checkpoint

## Notes

- [P] = different files, no dependencies; the file-conflict warning overrides [P]
- Verbatim constraint quotes in task text are the normative wording (contracts/data-model) — implementations must not reinterpret them
- Escape-hatch byte-identity (T011) is the regression keystone: if it moves, the feature violates FR-008
- Suppression must be structurally mutation-free, not conditionally (plan R7) — assert port call-counts, not just absence of effects
- Commit after each task or logical group; stop at any checkpoint to validate a story independently
- No new exit codes, dependencies, port methods, or state files anywhere in this ledger (plan Constraints)


## Implementation notes (deviations from the ledger's literal file names)

- T007 → `tests/unit/config-container-issue-policy.test.ts` (mirrors the 031
  `config-heading-task-policy.test.ts` naming precedent).
- T009 disposition pins live in the integration tier (engine-036-header /
  structural-containers / pre-existing-issue) because disposition needs the full
  matching + title-derivation context; every contract clause (channels cleared,
  precedence, gate-status passed, match provenance kept) is asserted per cell there.
- T011 legacy pin: eight pre-036 engine worlds carry `containerIssuePolicy: "issues"`
  and their PRE-EXISTING pinned fixtures/expectations pass unchanged — that IS the
  byte-for-byte escape-hatch pin (plus the absent-projection pin in
  `engine-036-header.test.ts`). No `tests/fixtures/reports/` re-pin proved necessary.
- T018 worlds: `cc-sdd-synthesized` stands in for `kiro-containers` (synthesized rollup
  + id-less group + FR-003 ID-bearing heading); open-spec coverage rides the flipped
  `openspec-corpus-shape` world + the policy-independent unit pins (V1/V3 run under two
  adapter shapes).
- T019 property harness lives at `tests/integration/engine-036-properties.test.ts`
  (engine-harness worlds are integration-tier); flip-convergence is pinned by the
  scenario-A/C fixpoints and the escape-hatch tests.
- T021 journal posture is pinned at the port level (zero calls ⇒ nothing journaled —
  R7); carrier-stripped variant pins the durable-identity posture: a title-lane pairing
  never raises `cleanupCandidate` and never names `issueId`.
- T022 → `tests/unit/engine-report-suppressed.test.ts`.
- T017: `src/matching/gating.ts` needs NO edit — the plan-level flag derives solely from
  entry `lowConfidenceGateStatus`, which the disposition pins to `"passed"` (verified).
- T025 configuration row lives in `docs/configuration-reference.md` (the repo's config
  table; README links there); the suppression section lives in `docs/engine.md`. The
  Attribute_Ownership_Matrix doc does not exist on this lineage (main is constitution
  1.1.1 / 0.14.1) — the gate-row note rides the engine.md section instead.
