# Tasks: BMAD Modern Output Layout, Story-File Task Docs, Declared Zero

**Input**: Design documents from `specs/039-bmad-output-story-tasks/`

**Prerequisites**: plan.md, spec.md, research.md (R1–R10), data-model.md (DM1–DM6), contracts/bmad-output-layout.md (C1–C7), quickstart.md

**Tests**: INCLUDED — mandatory: constitution Principle VI (Test-First, NON-NEGOTIABLE) requires every acceptance criterion enforced by at least one automated test; research R10 maps every FR to a named suite. Story tests are written FIRST and must fail before their implementation lands.

**Organization**: tasks grouped by user story; each story is an independently implementable and testable increment.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: US1 = modern-root sync (P1), US2 = precedence/status honesty (P2), US3 = templates + declared zero (P3), US4 = byte-identity regression (P2)
- Contract/data-model constraints are quoted verbatim in task text — do not leave them to implementation-time discretion.

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: green pre-change baseline for the byte-identity promises

- [X] T001 Run `npm ci && npm test` on the UNMODIFIED working tree; record the green all-tier baseline and `git rev-parse HEAD` in the PR description — this HEAD is what T003's baseline and FR-009/SC-005 freeze against

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: the trio baseline pin (recorded BEFORE any behavior change) and the inert feature-name guard

**⚠️ CRITICAL**: T002/T003 land before ANY edit to `src/discovery/` — otherwise the FR-009 baseline records post-039 bytes and is worthless.

- [X] T002 Create world fixture `tests/fixtures/engine/worlds/bmad-trio-docs/` per the schema docblock in `tests/helpers/engine-harness.ts` and `tests/fixtures/engine/worlds/rollback-interrupted/world.json` as the pattern: `world.json` (placeholder teams/projects/states only, Principle III), `repo/docs/bmad/prd.md`, `repo/docs/bmad/architecture.md`, `repo/docs/bmad/tasks.md` (~12 checkbox lines, one duplicated title to exercise same-title qualification), `README.md`, `expected/`
- [X] T003 Create `tests/integration/engine-039-bmad-trio-additivity.test.ts` (pattern: `tests/contract/report-032-additivity.test.ts` + engine harness): run discovery + `buildSyncPlan` over the T002 world and assert byte-identity against a baseline recorded NOW, on pre-039 code; must PASS before and after every later phase (SC-005: "byte-identical diff (zero differing bytes)")
- [X] T004 [P] Write FAILING guard probes in `tests/unit/discovery-feature-name-derivation.test.ts` for the DM6/C3 rule (quote C3 verbatim in test names): "walks up from the immediate parent, passing through structural segments, returns the first non-structural directory"; "reaching a base directory or the repo root keeps the basename fallback (file-as-feature)"; "a structural word and a base-directory name are NEVER returned"; probes: `_bmad-output/implementation-artifacts/payments/stories/story-1-1.md` → `payments`; `_bmad-output/planning-artifacts/payments/story-1-1.md` → `payments`; `_bmad-output/stories/story-9-9.md` → basename `story-9-9`
- [X] T005 Implement the optional `structuralSegments` guard on the `parent-or-basename` kind in `src/discovery/conventions.ts` (`applyFeatureNameRule`, case "parent-or-basename" at lines ~163-169): walk up from the immediate parent while the segment ∈ structuralSegments; reaching a base directory (existing `isBaseItself` check) or repo root keeps the basename fallback; when `structuralSegments` is absent the rule stays the EXACT 0.13.x behavior (031 probes in `tests/unit/feature-name-031-matrix.test.ts` must stay unmodified and green — R3); add the field to the `FeatureNameRule` type in `src/discovery/adapter.ts` and carry it in `defineFrameworkAdapter`/`ResolvedConventions` mapping (`src/discovery/conventions.ts` ~line 255) — no new `src/discovery` barrel exports (`tests/contract/discovery-surface.test.ts` gate)

**Checkpoint**: trio baseline frozen; guard inert until the bmad row declares it.

---

## Phase 3: User Story 1 — Modern BMAD projects get their stories synced (Priority: P1) 🎯 MVP

**Goal**: `_bmad-output/` recognized (root + marker); story files with checkbox grammar bind as task documents; one feature per BMAD feature folder; structural words never feature names (spec US1, SC-001).

**Independent Test**: scan the `bmad-output-stories` world with default config → one feature per feature folder, tasks == checkbox lines, zero occurrences of "output"/"planning-artifacts"/"implementation-artifacts"/"stories"/"_bmad-output" as feature names; apply creates one issue per checkbox line; second apply zero changes.

### Tests for User Story 1 ⚠️ (write FIRST, ensure they FAIL)

- [X] T006 [US1] Create world fixture `tests/fixtures/engine/worlds/bmad-output-stories/` (harness conventions as T002): `repo/_bmad-output/implementation-artifacts/payments/stories/story-1-1-checkout.md` (8 checkbox lines, front-matter `# Story 1.1: Checkout` + `Status: ready-for-dev` line), `repo/_bmad-output/planning-artifacts/search/story-2-1-query.md` (5 checkbox lines, flat story shape), `repo/_bmad-output/implementation-artifacts/search/stories/story-2-2-ranking.md` (6 checkbox lines, `Status: done`), `repo/_bmad-output/implementation-artifacts/empty-feature/stories/story-3-1-vapor.md` (prose only, ZERO checkboxes — B4 negative control)
- [X] T007 [P] [US1] Write FAILING unit suite `tests/unit/discovery-bmad-039.test.ts` (patterns: `tests/unit/discovery-adapters-builtin.test.ts`, `tests/unit/discovery-selection.test.ts`): (a) claims/selection matrix — story-named files under each of the four roots bind to `bmad` (`bmad/`, `bmad-method/`, `_bmad-output/` by path marker; `docs/` ONLY with sibling `prd.md`/`architecture.md`); (b) B7 pin — `docs/story-1-1.md` with NO bmad markers resolves UNCLAIMED (`null`, A-018-1, contract C1.2); (c) pattern grammar — `stories/*.md`, `story-*.md`, `*-story*.md` match case-sensitively per `src/discovery/patterns.ts`, `**` spans zero-or-more segments (`_bmad-output/stories/x.md` matches with zero intermediate segments); (d) C3 forbidden-name assertions — derived `Feature_Name` is never `output`, `planning-artifacts`, `implementation-artifacts`, `_bmad-output`, or `stories` for every probe path; (e) B4 — story file with no checkbox grammar is not a task document
- [X] T008 [US1] Write FAILING integration suite `tests/integration/engine-039-bmad-output-stories.test.ts` (engine-harness world pattern, fake `Linear_Port`, mirrors `tests/integration/engine-037-openspec-header.test.ts`): plan over the T006 world with DEFAULT configuration → exactly 3 bmad features (`payments`, `search`, `empty-feature` is NOT among them — B4); `payments` tasks == 8, `search` tasks == 11 (both stories, one feature folder); no feature named with a structural word anywhere in the plan JSON; apply → one issue per checkbox task; second apply → zero changes

### Implementation for User Story 1

- [X] T009 [US1] Edit `src/discovery/adapters/bmad.ts` (row only): `baseDirectories` gains `"_bmad-output/"`; `detection.pathContains` gains `"_bmad-output/"` (research R1: output root IS the marker; `docs/` stays hint-only per C1.2); add `taskPathPatterns` verbatim from research R2 — twelve root-anchored globs `"<root>/**/stories/*.md"`, `"<root>/**/story-*.md"`, `"<root>/**/*-story*.md"` for roots `bmad/`, `bmad-method/`, `docs/`, `_bmad-output/`; `featureNameRule` becomes `{ kind: "parent-or-basename", structuralSegments: ["stories", "planning-artifacts", "implementation-artifacts"] }`; `taskFilePatterns` stays EXACTLY `[...builtInDefaults.taskFilePatterns]` (research R2 — no basename story claims)
- [X] T010 [US1] Run `tests/unit/discovery-bmad-039.test.ts`, `tests/unit/discovery-feature-name-derivation.test.ts`, `tests/unit/feature-name-031-matrix.test.ts`, `tests/integration/engine-039-bmad-output-stories.test.ts`, `tests/integration/engine-039-bmad-trio-additivity.test.ts` to green; fix regressions inside the bmad row / guard only

**Checkpoint**: US1 functional standalone — modern BMAD repos sync; trio world still byte-identical.

---

## Phase 4: User Story 2 — Precedence and honesty inside a feature folder (Priority: P2)

**Goal**: tasks.md-over-stories precedence with zero duplicated identities; status markers map only when unambiguous (spec US2, SC-002, contract C4.1/C2.4).

**Independent Test**: scan the `bmad-mixed-folder` world → task identity set equals the `tasks.md`-only set; story paths recorded as sibling evidence; `Status: done` lands on the done-equivalent state; `Status: ready-for-dev` leaves state fields untouched.

### Tests for User Story 2 ⚠️ (write FIRST, ensure they FAIL)

- [X] T011 [US2] Create world fixture `tests/fixtures/engine/worlds/bmad-mixed-folder/`: `repo/_bmad-output/implementation-artifacts/billing/tasks.md` (6 checkbox lines; one title verbatim-duplicated inside the file to exercise 026/031 same-title qualification) plus `repo/_bmad-output/implementation-artifacts/billing/stories/story-4-1-invoice.md` (4 checkbox lines, one title repeating a `tasks.md` title, front matter `Status: done`) and `repo/_bmad-output/implementation-artifacts/billing/stories/story-4-2-refund.md` (`Status: ready-for-dev`); plus a sibling folder `repo/_bmad-output/implementation-artifacts/nolister/stories/story-5-1-only.md` (3 checkbox lines, no `tasks.md`) proving stories bind when no tasks.md exists
- [X] T012 [P] [US2] Write FAILING integration suite `tests/integration/engine-039-bmad-mixed-folder.test.ts`: (a) SC-002 / C4.1 verbatim — "The folder's task identity set MUST equal the `tasks.md`-only set … demotion never adds, removes, or re-keys a task": billing yields 6 tasks, story titles (including the repeated one) absent, story paths present as sibling-evidence entries on the feature (DM3); (b) repeated title inside `tasks.md` disambiguated by the existing same-title qualification only; (c) `nolister` binds 3 tasks from stories (DM2/B2, US2.5); (d) DM3.4 flip — a copy of the repo with `tasks.md` deleted re-binds the stories on the next plan (content-derived, no stored flag)
- [X] T013 [P] [US2] Extend `tests/unit/engine-completion.test.ts` (034 corpus pattern, fixture layout like `tests/fixtures/034-completion/status-lines`) with story-file rows: `Status: done` → existing done-equivalent class through the 024 default mapping; `Status: ready-for-dev` → `status-line-unrecognized`, state fields untouched, "NO new state value may appear in any output" (C2.4); checkbox-state vs status-line conflict follows shipped precedence exactly as for `tasks.md` (research R7 — pin, no new mapping)

### Implementation for User Story 2

- [X] T014 [US2] Implement the folder precedence pass in `src/discovery/discover.ts` (bmad-scoped, after `selectAdapter`/`toDiscoveredFile` grouping; research R4): group claimed bmad files by (base tree, derived `Feature_Name`); when a group contains a `tasks.md`/`TASKS.md` document, demote every story document of that group — zero task drafts for demoted files, paths recorded in the feature's sibling-evidence lane (`DiscoveredFile.siblingDocuments`-shaped entry, `siblingDocumentsFor` area, discover.ts ~67-80); no `tasks.md` → stories bind as task documents; `tasks.md` with ZERO checkbox drafts still stands as the task document (spec edge, DM3 rule 3)
- [X] T015 [US2] Run `tests/integration/engine-039-bmad-mixed-folder.test.ts`, `tests/unit/engine-completion.test.ts`, US1 suites, and `tests/integration/engine-039-bmad-trio-additivity.test.ts` to green

**Checkpoint**: US1 + US2 both work independently; mixed folders never double-count.

---

## Phase 5: User Story 3 — Templates excluded; a zero parse becomes a declared observation (Priority: P3)

**Goal**: template trees yield zero records/features; the three maintainer states distinguishable via counted absent-never-empty `bmadDiscovery` (spec US3, SC-003/SC-004, contract C4/C5).

**Independent Test**: scan the `bmad-method-templates` world → zero task records, zero features, `bmadDiscovery` present (`count ≥ 1`, fixed reasons); `bmad-output-stories` run → key ABSENT; non-BMAD world → key ABSENT.

### Tests for User Story 3 ⚠️ (write FIRST, ensure they FAIL)

- [X] T016 [US3] Create world fixture `tests/fixtures/engine/worlds/bmad-method-templates/`: `repo/_bmad/config/manifest.json` (BMAD method install marker), `repo/bmad-method/workflows/templates/story-template.md` and `repo/bmad-method/workflows/templates/plan-template.md` (checkbox lines ONLY inside ``` fenced example blocks plus `{{placeholder}}` tokens; front matter `Status: {{status}}`), `repo/bmad-method/templates/bmad/epic-templates/epstorie-template.md`; NO genuine task content anywhere
- [X] T017 [P] [US3] Write FAILING integration suite `tests/integration/engine-039-bmad-templates.test.ts`: (a) SC-003 — zero task records AND zero features (no phantom lanes); (b) C5.1 — run report carries top-level `bmadDiscovery` with `count ≥ 1` and observation `reason` from the fixed enum (`"markers-seen-no-artifacts"` | `"artifacts-seen-none-bound"`) naming `seenPaths` in discovery order; (c) C5.2 contrast pins — the `bmad-output-stories` world run has NO `bmadDiscovery` key at all, and a non-BMAD world (e.g. existing `tests/fixtures/engine/worlds/` generic world) has NO key; key never empty-valued ("never `count: 0`, never `{}`")

### Implementation for User Story 3

- [X] T018 [US3] Add the additive optional `bmadDiscovery` object to `specs/002-core-domain-contracts/contracts/plan-report.schema.json` (A-039-3; 032/036 additive pattern): `{ count: integer ≥ 1, observations: array of { kind: enum("markers-seen-no-artifacts","artifacts-seen-none-bound"), seenPaths: string[], reason: string } }`; extend `tests/contract/engine-plan-report-schema.test.ts` with present + absent rows; `seenPaths` are paths only (Principle I — screened text)
- [X] T019 [US3] Record DM4 `bmadEvidence` in `src/discovery/discover.ts` (+ `src/discovery/traverse.ts` skip-callback if needed): `markersSeen` (`_bmad/`, `bmad/` config folder, `_bmad-output/` roots — directory existence during the existing traversal, contents never read) and `artifactsSeen` (BMAD artifact paths excluded as templates or claimed with zero drafts, shapes B4/B5/B6) in fixed discovery order; NO extra filesystem walk (research R6 — "bytes read exactly once" preserved); no new barrel exports
- [X] T020 [US3] Project the observation: in `src/engine/build.ts` stage 1 (discovery result already in scope) pass evidence into report options ONLY when zero bmad task documents bound AND evidence non-empty; in `src/engine/report.ts` add the top-level `bmadDiscovery` key via the shipped conditional-spread idiom (mirror `acceptedCreateLosses` at report.ts ~567 and the `rows.length > 0 ? … : {}` guard of `suppressedContainers` ~593) + its markdown render row; single seam ⇒ CLI/API/MCP/CI/history identical (Principle V); gates nothing (R6c)
- [X] T021 [US3] Edit `src/discovery/adapters/bmad.ts`: `frameworkSpecificExclusions` becomes verbatim `["_bmad/**", "bmad/**/templates/**", "bmad-method/**/templates/**", "_bmad-output/**/templates/**"]` (C4.3; 017 A-3 exclusion grammar, kiro `".kiro/settings/templates/"` path-shaped precedent); NO bare `"templates"` entry — entries are BMAD-surface-anchored so no other adapter's scan changes (FR-009); excluded paths feed `artifactsSeen` (DM5)
- [X] T022 [US3] Run `tests/integration/engine-039-bmad-templates.test.ts`, `tests/contract/engine-plan-report-schema.test.ts`, `tests/contract/discovery-surface.test.ts`, US1/US2 suites, and the trio additivity suite to green

**Checkpoint**: all three maintainer states distinguishable; template repos silent-and-declared, never phantom-laning.

---

## Phase 6: User Story 4 — Existing deployments keep parsing byte-identically (Priority: P2)

**Goal**: every non-bmad scan and every bmad `tasks.md`-only layout byte-identical; determinism pinned (spec US4, FR-009, SC-005, contract C6).

**Independent Test**: full `npm test` green with the trio additivity suite, untouched 031 bmad probes, and the determinism property suite.

- [X] T023 [US4] Write `tests/property/bmad-output-determinism.test.ts` (pattern: existing property tier, e.g. `tests/integration/engine-036-properties.test.ts`): for each of the four 039 worlds — repeated `buildSyncPlan` over unchanged inputs byte-identical; second consecutive apply zero changes (Principle IV; data-model invariant 4)
- [X] T024 [US4] Full-gate verification run: `npm test` — confirm untouched-baseline rows: `tests/unit/feature-name-031-matrix.test.ts` bmad probes unmodified and green; every non-bmad fixture/suite byte-identical vs. the T001 baseline HEAD; `tests/contract/discovery-surface.test.ts` snapshot unchanged (no new `src/discovery` exports); `tests/contract/report-*-additivity.test.ts` suites green; document any delta found as a merge-blocking defect (C6 fix authority)

---

## Phase 7: Polish & Cross-Cutting Concerns

- [X] T025 [P] Update `docs/framework-naming-conventions.md`: the `bmad` row gains the `_bmad-output/` root and the story-doc pattern, and its derivation cell records the structural-segment pass-through guard with a story-tree example (FR-011 scope item 6)
- [X] T026 [P] Update `docs/framework-adapters.md`: the `bmad` table row (base dirs, detection incl. `_bmad-output/` as path marker, story patterns) + a section note recording feature derivation for story trees, tasks.md-over-stories precedence, and the BMAD-anchored template-exclusion rule (FR-011; keep the `docs/` hint-only note at lines ~53-54 accurate)
- [X] T027 [P] Add amendment rows to `docs/contract-amendments.md` — A-039-1 (bmad adapter row: before → after for baseDirectories/detection/taskPathPatterns/frameworkSpecificExclusions), A-039-2 (`parent-or-basename` `structuralSegments` guard + folder precedence), A-039-3 (additive `bmadDiscovery` report key) — in the file's `YYYY-MM-DD · surface · element-id · before → after · rationale · migration` format; migration clause for A-039-1/2 cites the durable-anchor-miss posture (research R9)
- [X] T028 [P] Add the `CHANGELOG.md` `[Unreleased]` entry in the 0.14.0 pattern (research R9): purely additive + byte-identical for repos matching today's roots (fixture-proven); previously invisible BMAD repos gain features/tasks; any re-keyed row lands "under the existing durable-anchor-miss posture … No bridge, no migration flag, no compatibility mode."; minor-version wording per `docs/versioning.md` 0.x posture
- [X] T029 Execute `specs/039-bmad-output-story-tasks/quickstart.md` Scenarios A–E end to end and record results in the PR description
- [X] T030 Final `npm test` full-suite green with the configured coverage minimum (merge gate; Principle VI / Development Workflow)

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: no dependencies
- **Foundational (Phase 2)**: depends on T001; **BLOCKS all story phases** — T002/T003 (trio baseline) MUST precede every `src/discovery/` edit
- **User Stories (Phases 3–6)**: all depend on Phase 2. Then:
  - US1 (Phase 3) is the MVP and the behavioral base: US2's precedence operates on stories bound by US1, and US3's `bmadDiscovery` ABSENT-pins use the US1 world — sequence US2/US3 after US1 in practice; their FILES are otherwise disjoint
  - US3 (Phase 5) additionally touches `bmad.ts` after US1 (same file — strictly sequential, never parallel with T009)
  - US4 (Phase 6) verifies Phases 3–5; run after them
- **Polish (Phase 7)**: after all desired story phases

### Within Each User Story

- Tests written FIRST and observed FAILING before their implementation task
- World fixture → failing tests → implementation → focused green → checkpoint

### Parallel Opportunities

- T002 ∥ T004 (different files)
- Within US1: T006 ∥ T007 (fixture vs. unit suite); T008 authored against T006
- Within US2: T012 ∥ T013 (different test files)
- Within US3: T017 ∥ T018 (integration vs. contract tier)
- US4: T023/T024 run after Phases 3–5 (cross-world property suite; no intra-phase parallelism)
- Polish: T025 ∥ T026 ∥ T027 ∥ T028 (four distinct docs files)

---

## Parallel Example: User Story 1

```bash
# Fixtures + failing unit suite together (different files):
Task: "World fixture tests/fixtures/engine/worlds/bmad-output-stories/ (T006)"
Task: "Unit suite tests/unit/discovery-bmad-039.test.ts (T007)"

# Then implementation (single file, sequential):
Task: "Adapter row src/discovery/adapters/bmad.ts (T009)"
```

---

## Implementation Strategy

### MVP First (User Story 1 only)

1. Phase 1 (T001) → Phase 2 (T002–T005) — baseline frozen, guard landed.
2. Phase 3 (T006–T010) — modern BMAD repos sync.
3. **STOP and VALIDATE**: quickstart Scenario A + D; trio byte-identical.
4. Ship as the MVP: the invisibility defect is closed.

### Incremental Delivery

1. MVP (US1) → add US2 (mixed folders honest, no double-count) → add US3 (templates excluded, declared zero) → US4 gate → docs/CHANGELOG. All four stories ship together in the minor; US2/US3 are internal correctness slices, not separate releases.

---

## Notes

- [P] = different files, no dependency; `bmad.ts` is edited in T009 then T021 — never concurrently.
- No new config keys, no new `src/discovery` barrel exports, no `src/domain`/`src/config`/`src/state` edits (frozen layers; plan Constraints).
- `src/parsing/completion.ts` is expected to need ZERO changes (R7) — if a T013 test fails on mapping, that is a defect fix in scope; otherwise leave the file untouched.
- Commit messages carry no self-attribution trailers (repo AGENTS.md).
- Stop at any checkpoint to validate a story independently.

## Execution log (deviations from the letters above, all contract-consistent)

- T003: the suite ships as `tests/contract/report-039-bmad-trio-additivity.test.ts`
  (contract tier — it is a byte-identity contract suite; 032's pattern lives in
  `tests/contract/` too). Baseline recorded on the PRE-039 code (worktree at HEAD
  `0ebcd54`), then copied in — the honest FR-009 posture.
- T002: the trio `tasks.md` ships with UNIQUE titles — the first draft's duplicated title
  made the baseline run `degraded` under default config (same-title lane), and a
  degraded run is a poor baseline. Same-title qualification stays exercised by
  `bmad-mixed-folder` (duplicate inside `billing/tasks.md`).
- T004/T005/T009: `structuralSegments` ships as
  `["output", "stories", "planning-artifacts", "implementation-artifacts", "_bmad-output", "bmad-method"]`
  — the base names themselves ride the guard (a nested `_bmad-output/_bmad-output/…` path
  must not name the feature; the path-level base check alone cannot see it). Contract C3
  records this.
- T007: story-grammar case-sensitivity is asserted at the CANDIDATE layer
  (`compilePathPattern` over `taskPathPatterns`) — a bmad marker folder selects any file
  that IS a candidate, which is correct selection semantics; the claim layer is where the
  case-sensitivity lives.
- NEW (contract C2.5): bmad `headingGrammar` becomes H1-only. The default grammar made
  `## Acceptance Criteria` a depth-1 task while the default `maxTaskIssueDepth: 1` folded
  the real checkboxes away — story files would have synced section headings instead of
  their checkbox lines (US1 AC1 would fail). Amendment row A-039-1 records it.
- T013: the pins live in `tests/unit/parsing-completion-statusline.test.ts` (fact layer:
  `done` maps, `ready-for-dev` gets no class) plus engine-level label assertions
  (`completion-derived:status`/`status-class:done` vs `status-line-unrecognized`) inside
  `tests/integration/engine-039-bmad-mixed-folder.test.ts`. `tests/unit/engine-completion.test.ts`
  is the state-NAME resolver seam (framework-blind by construction, already loops bmad);
  the status-LINE lane's engine corpus is `tests/integration/completion-status-engine.test.ts`,
  whose framework-blindness the mixed-folder rows now extend with BMAD values.
- T017/T018: `bmadDiscovery` assertions read the engine's PERSISTED report artifacts —
  re-deriving `buildPlanReportJson(plan)` without options never sees discovery evidence
  (vacuous); C5.3's single seam is the persisted document.
- T019/T020: `bmadEvidence` records template-exclusion sightings DURING the existing
  traversal (recording wrapper around the bmad `**` exclusion matchers — reordered BEFORE
  the shipped bare `templates` name matcher so `.some()` short-circuiting cannot hide a
  sighting; zero extra filesystem walks) + root-level `lstat` marker probes; claimed bmad
  document paths join `artifactsSeen` (honest by construction — the projection fires only
  when zero bmad documents bind). Threaded to BOTH report call sites
  (`build.ts` stage 7 + `apply.ts` `deriveFlows` → `RunContext` → `writeRunReport`).
- T021: entries ship as `["_bmad/", "bmad/**/templates", "bmad-method/**/templates",
  "_bmad-output/**/templates"]` — prefix/subtree semantics (017 rule) make these exact
  equivalents of the `/**`-suffixed letter forms.
- A-039-1 fixture/lane follow-through (found by the first full-suite gate): the 034
  matrix corpus's bmad file (`034-matrix-{default,custom}/repo/bmad/010-mx/tasks.md`)
  re-authors its heading tasks at h1 (the matrix pins FACTS, and facts must ride each
  adapter's own grammar — the bmad row's grammar is now h1-only);
  `tests/unit/discovery-overrides.test.ts`'s "other rows untouched" probe compares bmad
  against its built-in row (the amendment act); and the 022 mirror-slice parity probe's
  synthetic bmad file moves its single heading to h1 (the +1 posture under test is
  grammar-independent). All three pinned suites green.
