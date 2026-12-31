# Tasks: Exclude OpenSpec Container Tasks From The Tracker

**Input**: Design documents from `specs/037-openspec-exclude-container-issues/`

**Prerequisites**: plan.md (required), spec.md (required for user stories), research.md (R1–R10 decisions), data-model.md (DM1–DM5), contracts/openspec-container-recognition.md (C1–C6 matrix), quickstart.md (scenarios A–E)

**Tests**: For this feature the test suites ARE the deliverable (research R1: verification-and-pinning with fix authority; Constitution VI Test-First). Each task below is written so it can be completed without reading files outside the referenced ones plus the cited pattern files.

**Organization**: Tasks are grouped by user story; fixture worlds land in Setup so stories can proceed in parallel afterward.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (US1, US2, US3)
- Paths are repository-relative.

**Convention note**: fixtures follow the engine-harness world convention — `tests/fixtures/engine/worlds/<name>/world.json` + `repo/…` — consumed by `buildWorld("<name>")` from `tests/helpers/engine-harness.ts` (pattern: `tests/fixtures/engine/worlds/speckit-header/`).

---

## Phase 1: Setup (Fixture Worlds)

**Purpose**: Reporter-reproducing OpenSpec worlds (research R6) shared by all stories

- [x] T001 [P] Create world fixture `tests/fixtures/engine/worlds/openspec-change-header/`: `world.json` cloned from `tests/fixtures/engine/worlds/speckit-header/world.json` (same TEAM-A/teams/workflowStates/config shape, no `containerIssuePolicy` row, `$comment` citing 037 T-cases), with `repo/openspec/changes/add-tool-command-surface-capabilities/` containing `proposal.md` (2–3 prose lines) and `tasks.md` led by a `# Tasks` heading plus summary metadata lines (`Spec:`, `Created:`, `Total Tasks:`, `Estimated Time:`) followed by `## 1. Add tool command surface types` and `## 2. Register commands` sections with `- [ ] 1.1 …` / `- [ ] 2.1 …` checkbox items (≥5 real tasks); also add `repo/openspec/changes/header-only/tasks.md` containing ONLY a `# Tasks` heading line plus one metadata line (the S7 shape — contract C2 clause 6: "the file MUST contribute zero tracker mutations and exactly one suppressed ledger row")
- [x] T002 [P] Create world fixture `tests/fixtures/engine/worlds/openspec-heading-less/`: same `world.json` shape; `repo/openspec/changes/add-tool-command-surface-capabilities/` with `proposal.md` and `tasks.md` that opens DIRECTLY at `## 1. Add tool command surface types` (NO list-title heading anywhere) with `- [ ] 1.1 …` / `- [ ] 1.2 …` / `## 2. Register commands in the surface` + `- [ ] 2.1 …` items — the S2 synthesized-rollup shape (contract C2 clause 2)
- [x] T003 [P] Create world fixture `tests/fixtures/engine/worlds/openspec-groups/`: same `world.json` shape; `repo/openspec/changes/grouped-sections/` with `proposal.md` and `tasks.md` containing, in order: an id-less grouping heading `## Follow-up hardening` with one `- [ ]` child; a MID-FILE level-1 `# Tasks` heading with one `- [ ]` child (contract C2 clause 9: "A mid-file level-1 `# Tasks` heading classifies by id-lessness (S3), never S1"); an ID-bearing work heading `## 2.1: Create schema` with one `- [ ] 2.1.1 …` child (contract C2 clause 4: ID-bearing headings keep "the ordinary lane and exactly one issue"); and a checkbox literally titled `- [ ] Tasks` (contract C2 clause 8: "titles matching container vocabulary … do NOT change a record's class")

**Checkpoint**: three worlds exist and are green-field (no seeded issues except in Phase 5's world)

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Shared classification proof + contract-tier matrix pin every story builds on

**⚠️ CRITICAL**: No user story work can begin until this phase is complete

- [x] T004 [P] Write the unit extraction-tagging matrix `tests/unit/extract-openspec-containers.test.ts` driving the real `openSpecAdapter` conventions (`src/discovery/adapters/open-spec.ts`) through the parse lane, mirroring `tests/unit/extract-document-header.test.ts` style: assert S1 (`# Tasks` document-leading → draft carries BOTH `structuralRole: "rollup"` AND `documentHeader: true`), S2 (heading-less file → synthesized rollup draft at `lineNumber 0`, title `SYNTHESIZED_ROLLUP_TITLE` = `"Tasks"`, importing the constant from `src/parsing/extract.ts`), S3 (id-less group headings tagged `structuralRole: "group"` with no `localTaskId`), S4 (ID-bearing headings carry `localTaskId`), S5 (checkbox drafts never tagged), S8 (fenced `#` lines and conflict interiors never classify), and the mid-file level-1 rule (S1 requires document-leading position)
- [x] T005 [P] Write the contract-tier matrix pin `tests/contract/openspec-container-matrix.test.ts` asserting, via `buildWorld`/`buildSyncPlan` over the three Setup worlds, that every plan cell from an `open-spec` file has `decision`/`containerKind` exactly as pinned by contract C2: S1→`suppressed-container`/`"document-header"`, S2→`suppressed-container`/`"rollup"`, S3→`suppressed-container`/`"group"`, S4/S5→ordinary lane with no `containerKind` (schema-shape assertions per 036 contract-test precedent)

**Checkpoint**: classification is proven at unit + contract tier; story suites can rely on the matrix

---

## Phase 3: User Story 1 - OpenSpec change-header entries stop becoming issues (Priority: P1) 🎯 MVP

**Goal**: The reported `"add-tool-command-surface-capabilities: Tasks"` artifact never creates/updates a tracker issue for either OpenSpec layout; every checkbox task gets exactly one issue (spec US1, SC-001/SC-003/SC-004).

**Independent Test**: plan+apply over `openspec-change-header` and `openspec-heading-less`: zero container writes, exact per-task creates, ledger accounting, second-apply zero changes — testable with no other story.

### Tests for User Story 1 ⚠️ (these are the deliverable)

- [x] T006 [P] [US1] Write `tests/integration/engine-037-openspec-header.test.ts` mirroring `tests/integration/engine-036-header.test.ts` structure over `buildWorld("openspec-change-header")`: header cell is `suppressed-container`/`"document-header"` with `changedFields: []`, `expectedMarkdownChanges: []`, `lowConfidenceGateStatus: "passed"`, and `desiredTitle` equal to `"add-tool-command-surface-capabilities: Tasks"` (display-only); no created issue description carries the S6 metadata lines; exactly one `create` per `- [ ]` task; run report `suppressedContainers` lists the row with `cleanupCandidate: false`; the `header-only` (S7) folder contributes zero mutations and exactly one ledger row; `duplicateTitleCensus` never sees the suppressed cell; second plan finds nothing pending and second apply performs zero writes (quickstart scenario A)
- [x] T007 [P] [US1] Write `tests/integration/engine-037-openspec-synthesized.test.ts` over `buildWorld("openspec-heading-less")`: the synthesized rollup cell (line 0) is `suppressed-container`/`"rollup"` producing "no tracker artifact of any kind" (contract C2 clause 2 — zero port calls, zero render-back); its ledger row title is exactly `"add-tool-command-surface-capabilities: Tasks"` (R6: the 026 prefix + 031 change-id derivation must actually run — assert the composed string, not a prefix); every section's checkbox tasks get exactly one `create`; second apply zero changes

### Implementation for User Story 1

- [x] T008 [US1] CONDITIONAL fix-authority task (research R1, contract C3.3: "a failing C2 row is an in-scope defect fixed by this feature"): if T004/T005/T006/T007 disprove any matrix row, fix the tagging in `src/parsing/extract.ts` or the disposition in `src/engine/build.ts` until the rows hold — expected outcome on `main` is NO change (audit R2 found none); if no change is needed, record the all-green matrix in the commit message and close the task

**Checkpoint**: reported scenario is regression-proven end-to-end; MVP ready

---

## Phase 4: User Story 2 - OpenSpec grouping sections stay internal structure (Priority: P2)

**Goal**: Id-less grouping headings (incl. the mid-file `# Tasks`) never get issues; ID-bearing work headings keep exactly one issue; suppressed parents never block children (spec US2).

**Independent Test**: plan+apply over `openspec-groups` alone — testable without US1 suites.

### Tests for User Story 2 ⚠️

- [x] T009 [US2] Write `tests/integration/engine-037-openspec-groups.test.ts` over `buildWorld("openspec-groups")`: `## Follow-up hardening` and the mid-file `# Tasks` cells are `suppressed-container`/`"group"` with zero port calls; `## 2.1: Create schema` keeps an ordinary lane cell with exactly one `create`; the checkbox literally titled `- [ ] Tasks` gets its own `create` (contract C2 clause 8 verbatim: presence of container-vocabulary text "do[es] NOT change a record's class"); children of both suppressed groups land (`apply.ts` suppressed-parent-never-blocks lane, S5/DM3); the run report ledger accounts for exactly the group rows (SC-004) while grouping still shapes the report's tree/presentation (spec US2 AC1/AC3)

**Checkpoint**: US1 and US2 both independently green

---

## Phase 5: User Story 3 - Existing OpenSpec container issues surfaced for cleanup, never auto-touched (Priority: P3)

**Goal**: Tool-created legacy container issues appear as `cleanupCandidate: true` ledger rows and receive zero future mutations; no recreation after operator cleanup (spec US3, contract C5).

**Independent Test**: seeded world + one plan/apply sequence — testable without US1/US2 suites.

### Tests for User Story 3 ⚠️

- [x] T010 [P] [US3] Create seeded world fixture `tests/fixtures/engine/worlds/openspec-legacy-container/`: `world.json` with an `issues` array entry representing an issue an earlier pre-suppression release created for the container — carry its durable-identity anchor in the seeded issue exactly as `tests/fixtures/engine/worlds/spec-kitty-rollup-leftovers/world.json` (and its README) seeds anchor-bearing issues; `repo/openspec/changes/add-tool-command-surface-capabilities/` = the T002 heading-less layout so the synthesized container cell matches the seeded issue by anchor (contract C5 clause 1)
- [x] T011 [US3] Write `tests/integration/engine-037-openspec-cleanup.test.ts` over `buildWorld("openspec-legacy-container")`: the ledger row for the container has `cleanupCandidate: true` and names the seeded `issueId` (identity-anchor hit — data-model DM5); apply makes ZERO mutation calls against that issue (no title/description/state writes, no close/delete — contract C5 clause 2); after removing the issue from the fake tracker, the next plan creates NOTHING for the container and raises no missing-issue warning (spec US3 AC3)
- [x] T012 [P] [US3] Extend `tests/unit/engine-report-suppressed.test.ts` with open-spec ledger assertions: every suppressed `open-spec` cell yields exactly one ledger row (SC-004 accounting completeness) and a title-lane pairing NEVER sets `cleanupCandidate` — contract C5 clause 1 verbatim: "title-lane pairings NEVER flag"

**Checkpoint**: all three stories independently functional

---

## Phase 6: Polish & Cross-Cutting Concerns

**Purpose**: Escape-hatch parity, determinism, surface uniformity, docs close-out

- [x] T013 [P] Write `tests/integration/engine-037-openspec-escape-hatch.test.ts`: with `"containerIssuePolicy": "issues"` over the `openspec-change-header` and `openspec-heading-less` worlds, the decision set equals the pre-036 ordinary lane (research R8: "byte-for-byte … the display tags are the only additive difference") — the S1/S2/S3 cells re-enter creates/updates, including a create whose title is `"add-tool-command-surface-capabilities: Tasks"` (quickstart scenario D; FR-008)
- [x] T014 [P] Write `tests/property/openspec-suppression-determinism.test.ts` mirroring `tests/property/uncontainment-determinism.test.ts`: three consecutive plans over each open-spec world are byte-identical; a second apply reports zero changes (SC-003); the LEAF task set (creates/updates, by stableUuid + title) is identical under `"suppress"` and `"issues"` except for container cells (FR-005, DM invariant 3)
- [x] T015 [P] Add inherited-surface pins (research R9): in `tests/integration/mcp-stdio.test.ts` and `tests/integration/ci-enforcement-conditions.test.ts`, add a case over `buildWorld("openspec-heading-less")` asserting the MCP plan output shows the `suppressed-container` cell and the CI-enforcement path arms no gate and counts no change from it (FR-009: "no surface may still create OpenSpec container issues")
- [x] T016 [P] Record amendment **A-037-1** in `docs/contract-amendments.md`: 036's `container-issue-policy.md` C2 suppression vocabulary is asserted (and regression-proven) over OpenSpec-formatted task files, pointing to `specs/037-openspec-exclude-container-issues/contracts/openspec-container-recognition.md` — do NOT rewrite 036's contract body (research R7)
- [x] T017 [P] Documentation close-out: add the 037 entry under `## [Unreleased]` in `CHANGELOG.md` stating OpenSpec-layout container suppression is contract-pinned and proven, including the version-floor note (research R3: "the reported leak exists in released builds ≤ 0.14.1 … the guarantee ships with 036+037 forward"), and add the coverage note to the `open-spec` adapter row in `docs/framework-adapters.md`
- [x] T018 Run quickstart.md validation: `npm test` fully green across all tiers, with the 036 spec-kit/kiro suites and all pre-existing corpora untouched (FR-010/SC-006 — "A plan where any `open-spec` file yields a create/update whose cell carries `containerKind` → contract C2 violation"; block merge on any non-OpenSpec plan delta vs. pre-037 baseline)

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: no dependencies — T001/T002/T003 mutually parallel
- **Foundational (Phase 2)**: needs T001–T003 (worlds parsed by the suites) — BLOCKS all user stories
- **User Stories (Phases 3–5)**: all depend on Phase 2; then proceed in parallel or P1→P2→P3
- **Polish (Phase 6)**: T013–T017 depend on their referenced worlds/suites existing; T018 last

### User Story Dependencies

- **US1 (P1)**: after Phase 2 — uses worlds from T001/T002 only; T008 gates its checkpoint
- **US2 (P2)**: after Phase 2 — uses the T003 world only; independent of US1 suites
- **US3 (P3)**: after Phase 2 — uses its own seeded world (T010); independent of US1/US2 suites (shares the shipped 036 ledger lanes, not their tests)

### Within Each User Story

- Tests ARE the implementation increment; write and run them first (they must pass green against `main`'s 036 engine — red only where T008 fix authority is triggered)
- Fixture before suite; suite before conditional fix

### Parallel Opportunities

- T001 ∥ T002 ∥ T003; T004 ∥ T005; T006 ∥ T007; T010 ∥ T012 (and US1/US2/US3 phases in parallel after Phase 2); T013–T017 ∥ each other

---

## Parallel Example: User Story 1

```bash
# After Phase 2, launch both US1 suites together (different files):
Task: "T006 tests/integration/engine-037-openspec-header.test.ts"
Task: "T007 tests/integration/engine-037-openspec-synthesized.test.ts"
```

---

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Complete Phase 1 (T001–T003)
2. Complete Phase 2 (T004–T005) — CRITICAL, blocks all stories
3. Complete Phase 3 (T006–T008)
4. **STOP and VALIDATE**: `node --test` the two US1 suites + T004/T005; the reported artifact is now regression-proven
5. Ship-ready: this alone answers the user report

### Incremental Delivery

1. Setup + Foundational → matrix proven at unit/contract tier
2. US1 → reported scenario pinned (MVP!)
3. US2 → grouping/ID-bearing pins → demo
4. US3 → cleanup candidates for legacy issues → demo
5. Polish → escape hatch, property, surfaces, docs → release notes state the ≤ 0.14.1 version floor

---

## Notes

- [P] tasks = different files, no dependencies; T008 is conditional and serial
- Tests-fail-first is inverted here by design (research R1): the behavior already exists on `main`, so suites are expected to pass on first run — any RED is a genuine defect routed to T008, not a scaffold gap
- Total: 18 tasks (Setup 3, Foundational 2, US1 3, US2 1, US3 3, Polish 6)
- Commit after each task or logical group; stop at any checkpoint to validate a story independently
