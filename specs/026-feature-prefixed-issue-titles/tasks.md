---

description: "Task list for feature 026 — Default-On <Feature_Name>: Issue Title with Configurable Title Preset"
---

# Tasks: Default-On `<Feature_Name>:` Issue Title with Configurable Title Preset

**Input**: Design documents from `specs/026-feature-prefixed-issue-titles/`

**Prerequisites**: [plan.md](./plan.md), [spec.md](./spec.md), [research.md](./research.md), [data-model.md](./data-model.md), [contracts/](./contracts/), [quickstart.md](./quickstart.md)

**Tests**: INCLUDED — required by spec FR-011 and Constitution VI (NON-NEGOTIABLE test-first): write each story's tests first and confirm they FAIL before implementing. All tests hermetic over the fake `Linear_Port` (`tests/helpers/engine-harness.ts` — `buildWorld`/`attachEngine`/`callsOf`; conventions of `tests/integration/engine-spec-kitty-world.test.ts`); zero real Linear calls.

**Organization**: US1 = P1 default-on decorated tracker titles + engine defect fix 🎯 MVP; US2 = P2 plain (legacy) preset escape hatch + flip convergence; US3 = P3 prefix discipline alongside custom title rules. Contracts mapping: `issue-title-preset.md` → Foundational (T003) + US1 derivation + US2 plain/validation; `tracker-title-presentation.md` → US1 (C1–C4) + US3 (C1.2 ordering, C5 strip fence). Data-model: §1 → T003; §3 → T004; §2/§6 → T005; §4/§5 labels + transitions → US1; §7 vocabulary → T012/T013.

**File-conflict warning (strictly sequential, never [P] across stories in these files)**: `src/titles/derive.ts` (T011 US1 → T021 US3), `tests/unit/titles-preset.test.ts` (T006 US1 → T018 US2), `tests/integration/titles-roundtrip.test.ts` (T010 US1 → T020 US3).

## Phase 1: Setup

**Purpose**: Verified baseline on the feature branch

- [ ] T001 Confirm branch `026-feature-prefixed-issue-titles` is checked out from `main` (repo root) and commit the in-flight spec artifacts under `specs/026-feature-prefixed-issue-titles/`
- [ ] T002 Run `npm run typecheck && npm test` and confirm a fully green baseline; record the pre-feature undecorated pins as the starting evidence in the commit message body: `tests/integration/engine-apply-creates.test.ts:284` (raw create titles) and the seven US1 worlds' `expected/plan.json` (`no-change` title cells with undecorated `expected/checkpoint-seed.json`)

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Additive type/config extensions only — zero behavior change. **CRITICAL**: blocks all user stories (their tests reference these shapes).

- [ ] T003 Add `issueTitlePreset` to `src/config/schema.ts` and `src/config/defaults.ts` — per contracts/issue-title-preset.md verbatim: type `"feature-prefixed" | "plain"`, built-in default `"feature-prefixed"`; an invalid value (wrong type, unknown string, null) "MUST be refused BEFORE any file read, parse, or tracker call, with a named diagnostic identifying the key and the offending value" (020 `maxTaskIssueDepth` precedent at `schema.ts:113`); no silent default fallback; deep-merge precedence unchanged (built-in → file → programmatic)
- [ ] T004 [P] Add optional `baseTitle?: string` and `featureName?: string` to `Checkpoint` in `src/domain/checkpoint.ts` and thread the optionals through the checkpoint read/write path (`src/engine/mode.ts` `readCheckpointStore` and the apply-side writer) — per data-model.md §3 verbatim: legacy records lacking the fields "are read as-is and interpreted as pre-upgrade state; there is **no migration pass** and no mass rewrite" and "a partial update is a defect" (contract C2.1: a title-advancing write sets `title`/`baseTitle`/`featureName` atomically)
- [ ] T005 [P] Add `desiredTitle?: string` to `PlanTaskEntry` in `src/domain/plan.ts` and `issueTitlePreset` to `TitleConfigSlice` in `src/titles/types.ts` — per data-model.md §6 verbatim: `desiredTitle` is the "screened `presentedTitle` … present on create cells and every matched cell that can carry a title (including conflict/frozen-deferred cells)"; "Cells that never write a title (skipped, unresolved-block skips) omit the field"; `TitleConfigSlice` gains the preset so `deriveTitle` reads it as pure configuration (contract issue-title-preset.md §4)

**Checkpoint**: Types compile repo-wide; behavior unchanged (`npm test` still green). User stories can begin.

## Phase 3: User Story 1 — Feature-prefixed issue titles by default (Priority: P1) 🎯 MVP

**Goal**: Zero-config creates/updates carry `<Feature_Name>: ` exactly once; upgrade churn fires exactly once labeled `title-prefix-changed` then converges; render-back stays prefix-free (spec US1, FR-001/003/004/005/006/009/010/013/014).

**Independent Test**: Team/project configured, no title configuration, `specs/auth/tasks.md` world: created issues titled `auth: <task title>`; two consecutive applies ⇒ zero title ops after the first (quickstart scenarios a, b, d). Testable without US2/US3.

### Tests for User Story 1 ⚠️ (write FIRST, confirm they fail)

- [ ] T006 [P] [US1] Unit tests in `tests/unit/titles-preset.test.ts`: derivation table for the default preset × rule paths (matched / unmatched / pass-through) — cite contract issue-title-preset.md §5: "repeated derivation over unchanged inputs is byte-for-byte identical"; already-prefixed input (`auth: Rotate` with feature `auth`) returns unchanged (never doubled, FR-003); no-`Feature_Name` ⇒ unprefixed (FR-004); empty/whitespace-only base ⇒ "the prefix is never written alone" (data-model §2, R6.1); decoration ordering: adapter transform BEFORE decoration (C1.2)
- [ ] T007 [P] [US1] Integration test in `tests/integration/engine-feature-prefix-upgrade.test.ts` (via `tests/helpers/engine-harness.ts`): legacy world (undecorated `expected/checkpoint-seed.json`, no new checkpoint fields) + default preset ⇒ run 1 emits exactly one `title-prefix-changed` per affected entry with the `title` channel and `desiredTitle` equal to the decorated write; run 2 over unchanged inputs ⇒ zero title ops (SC-002); assert `title-changed` and `title-prefix-changed` never co-occur on an entry (C3.1); created issue carries `auth: <title>` (SC-001) and the create title is the SCREENED presentation title (FR-009)
- [ ] T008 [P] [US1] World fixture + integration test in `tests/fixtures/engine/worlds/feature-prefix-stable/` (decorated checkpoint seeds ⇒ zero title operations end-to-end) and `tests/integration/engine-feature-prefix-move.test.ts` + `tests/fixtures/engine/worlds/feature-prefix-move/`: decorated seed under `specs/auth/`, task file present under `specs/billing/` ⇒ exactly ONE refresh to `billing: <title>` labeled `title-prefix-changed` on the SAME issue id via the durable canonical attachment (FR-013, Q1: never orphaned), zero title ops the following run (data-model §5 transition table row 3)
- [ ] T009 [P] [US1] Re-pin existing expectations: create-title assertions in `tests/integration/engine-apply-creates.test.ts` (decorated titles; keep the description-leak regression assertions intact) AND the seven US1 worlds' `expected/plan.json` under `tests/fixtures/engine/worlds/` (entries gain `title-prefix-changed` + `title` channel + `desiredTitle` on run 1; seeds stay UNDECORATED — research R8: they represent real pre-upgrade state); the `title-channel-consistency` plan guarantee must accept the new label where it accepted `title-changed` (C3.2)
- [ ] T010 [US1] Extend `tests/integration/titles-roundtrip.test.ts` (property tier): ten-cycle parse → derive → render → re-parse under the DEFAULT preset — repository Markdown byte-identical every cycle (automatic prefix never appears in files, FR-006/SC-003) and re-derived titles byte-for-byte stable (constitution IV)

### Implementation for User Story 1

- [ ] T011 [US1] Preset-gate the decoration in `src/titles/derive.ts` — research R3: apply `decorateFeaturePrefix` on the rule output / pass-through title ONLY when `config.issueTitlePreset === "feature-prefixed"`; when `"plain"`, `finalTitle === baseTitle` and `decorated === false` on every path (contract §4); `src/titles/decorate.ts` (exact-front detect-then-prepend) stays byte-identical — the amendment wording "built-in, NON-CONFIGURABLE" → "built-in, default-on, preset-overridable via `issueTitlePreset`" lands with T022
- [ ] T012 [US1] Engine plan side in `src/engine/build.ts`: derive and carry the presentation title per research R1/R3 — `adapterTitle = adapterDerivedTitle(deriveTitle(task, config).baseTitle, …)`; `presented = preset === "feature-prefixed" ? decorateFeaturePrefix(adapterTitle, task.featureName) : adapterTitle`; keep the UNDECORATED comparison title for description/conflict classification (header note lines 57–68 replaced with the 026 decision note); classification per data-model §4 verbatim: `titleChanged := desired !== stored`, `effectiveBase := checkpoint.baseTitle ?? checkpoint.title`, prefix-driven ⇔ `titleChanged && derivedBase === effectiveBase` ⇒ label `title-prefix-changed`, otherwise `title-changed` (mutually exclusive); extend the `title-channel-consistency` guarantee (~lines 765–796) to accept `title-prefix-changed`; populate screened `desiredTitle` on create + matched cells (C4.1)
- [ ] T013 [US1] Engine apply side in `src/engine/apply.ts`: switch the five `flow.baseTitle` title sites (~849 screener category scan, ~951 create title, ~1300 `patch.title`, ~1677–1679 history wording, ~1962 checkpoint) to the screened presentation title (C1.1); `advanceCheckpoint` writes all three fields atomically — `title` = screened presented write ("what the tracker holds"), `baseTitle`, `featureName` (C2.1); the live re-check `issue.title !== screenedTitle` guard bounds stay per `changedFields` (R7 unchanged); history text quotes the presented title (C3.4)
- [ ] T014 [US1] Surface the display field in `src/engine/report.ts` (JSON `entries[].desiredTitle`) and the markdown report title column (C4.2) — MCP/CLI/`CI_Enforcement_Action` pass the plan through unchanged (FR-005); unmapped-issue section keeps its existing screened `title` (C5)

**Checkpoint**: US1 independently functional — quickstart scenarios a, b, d green; MVP delivers the default-on prefix + honest one-time labeled upgrade churn + convergence.

## Phase 4: User Story 2 — The current (unprefixed) title remains a selectable configuration (Priority: P2)

**Goal**: `issueTitlePreset: "plain"` reproduces the current release byte-for-byte; preset flips converge with at most one labeled update per affected task; invalid values refused pre-flight (spec US2, FR-002/007; Q5 workspace-wide).

**Independent Test**: Same US1 world with `"plain"` ⇒ titles byte-identical to today's pins; flip prefixed→plain→prefixed ⇒ one `title-prefix-changed` per affected task per flip, then zero (quickstart scenarios c, e).

### Tests for User Story 2 ⚠️ (write FIRST, confirm they fail)

- [ ] T015 [P] [US2] World fixture + integration test in `tests/fixtures/engine/worlds/feature-prefix-plain-preset/` + `tests/integration/engine-feature-prefix-plain.test.ts`: with `"plain"` the plan/checkpoint expectations are BYTE-identical to the pre-feature pins (SC-004 — copy the current `expected/plan.json` values verbatim); preset flip both directions ⇒ exactly one `title-prefix-changed` per affected task per flip then convergence (FR-007; data-model §5 row 2)
- [ ] T016 [P] [US2] Config validation + precedence tests in `tests/unit/config-title-preset.test.ts`: the validation matrix verbatim from contracts/issue-title-preset.md — `absent` ⇒ default; `"feature-prefixed"`, `"plain"` accepted; `"Feature-Prefixed"`, `""`, `"decorated"`, `true`, `null`, `{}` refused with a named diagnostic "identifying the key and the offending value" BEFORE any file read or port call; precedence default → file → programmatic and the resolved value visible on config-inspection surfaces

### Implementation for User Story 2

- [ ] T017 [US2] Complete the plain-path guarantee in `src/titles/derive.ts` / `src/engine/build.ts` and make T015/T016 green — the T011 gate already branches on the preset; land whatever residue the failing tests expose (e.g. `decorated: false` propagation into checkpoint `featureName` recording under `plain` — a `plain` write records `featureName` as the derived value only if it participated in the presentation title; per data-model §3 the record describes what was WRITTEN); `plain` must leave every existing undecorated fixture pin untouched (FR-005 vocabulary now covers both presets)
- [ ] T018 [US2] Extend `tests/unit/titles-preset.test.ts` with the full `plain` × rule-path matrix — contract §4 verbatim: "When `"plain"`, `TitleDerivation.finalTitle === baseTitle` and `decorated === false` for every rule path (matched, unmatched, pass-through)" — including rule templates that embed `{featureName}` themselves (orthogonality, contract §6: rules "are orthogonal and unchanged")

**Checkpoint**: US1 AND US2 independently functional — escape hatch byte-identical to the current release; flips converge.

## Phase 5: User Story 3 — Prefix discipline holds alongside custom title rules (Priority: P3)

**Goal**: Automatic decoration composes with `titleRules` exactly-once on both presets; render-back stays prefix-free for every rule path (spec US3, FR-008; contract issue-title-preset.md §6).

**Independent Test**: Rules `{title}` and `{featureName}: {title}` over `specs/auth/` on both presets ⇒ prefix present zero or exactly one time per contract; ten-cycle rule-configured round trip byte-stable (quickstart scenarios e, f).

### Tests for User Story 3 ⚠️ (write FIRST, confirm they fail)

- [ ] T019 [P] [US3] Integration test in `tests/integration/engine-title-rules-preset.test.ts`: template `{title}` ⇒ `auth: <rule output>` exactly once (prefixed preset); template `{featureName}: {title}` ⇒ exactly once on EITHER preset ("the automatic decoration never doubles a prefix already at the front", US3 AC2); plan-report `desiredTitle` equals the derivation in all four combinations (FR-005)
- [ ] T020 [US3] Extend `tests/integration/titles-roundtrip.test.ts`: rule-configured decorated paths join the ten-cycle property — render-back removes the automatic leading `<featureName>: ` prefix FIRST (strip order unchanged, `src/titles/strip.ts` R6.12), configured `titleStripPrefixes` still apply after it (US3 AC3), files byte-identical across cycles

### Implementation for User Story 3

- [ ] T021 [US3] Composition corrections in `src/titles/derive.ts` / `src/titles/strip.ts` as exposed by T019/T020 (contingent fixes only — the ordering design is R3/C1.2: adapter transforms → decoration → screening; strip order → render): make every US3 scenario pass WITHOUT changing the exactly-once primitive or the strip order contract (C5 regression fence)

**Checkpoint**: All three stories independently functional; rule × preset matrix deterministic.

## Phase 6: Polish & Cross-Cutting Concerns

**Purpose**: Governance, documentation duty, full-suite validation

- [ ] T022 [P] Documentation + amendments, same change set as the code (FR-012, documentation duty): `docs/configuration-reference.md` gains the `issueTitlePreset` row (default + both values); `docs/routing-and-titles.md` discipline section reworded per contract §7 verbatim — "built-in, NON-CONFIGURABLE" → "built-in, default-on, preset-overridable via `issueTitlePreset`" with "the exactly-once and strip-on-render clauses … retained verbatim"; `docs/contract-amendments.md` entries **A-026-1** (005 decoration preset-gated), **A-026-2** (002 `Checkpoint` +`baseTitle`/`featureName`), **A-026-3** (002 `PlanTaskEntry.desiredTitle`; 025 `title-channel-consistency` vocabulary extension accepting `title-prefix-changed`); `CHANGELOG.md` Unreleased entry (minor)
- [ ] T023 [P] Run the frozen-surface drift + contract suites (`node --test build/tests/contract/*.test.js`) — field additions must change no exported NAME set (014 precedent); fix any drift the additions surface
- [ ] T024 Full gate: `npm run typecheck && npm run lint && npm test` green; execute quickstart.md scenarios a–f end-to-end and record the evidence in `specs/026-feature-prefixed-issue-titles/quickstart-results.md` (traceability table mapped at the bottom of quickstart.md)

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: no dependencies — start immediately
- **Foundational (Phase 2)**: depends on Setup; **BLOCKS all user stories** (T006+ tests reference `issueTitlePreset`, the new `Checkpoint` fields, and `PlanTaskEntry.desiredTitle`)
- **User Stories (Phases 3–5)**: all depend on Foundational completion
- **Polish (Phase 6)**: depends on the stories being delivered (docs describe final behavior; amendments cite landed code)

### User Story Dependencies

- **US1 (P1)**: starts right after Foundational — the whole defect fix + default lives here; self-contained MVP
- **US2 (P2)**: after Foundational; the preset branch lands with T011, so US2's tests pin the escape-hatch byte-identity and flip convergence on top of US1's machinery — its fixture authoring (T015) can proceed in parallel with US1 implementation once Foundational is green
- **US3 (P3)**: after Foundational; composition tests over US1's derivation — safest last, since T021 is contingent on what T019/T020 expose

### Within Each User Story

- Tests written FIRST and confirmed FAILING before their implementation tasks
- Fixtures/expectations (T008, T015) before the engine tasks that must satisfy them
- Plan side (T012) before apply side (T013) before report surface (T014)
- Sequential file chains honored: `titles/derive.ts` T011 → T021; `titles-preset.test.ts` T006 → T018; `titles-roundtrip.test.ts` T010 → T020

### Parallel Opportunities

- T003 ‖ T004 ‖ T005 (Foundational, disjoint files)
- US1 tests: T006 ‖ T007 ‖ T008 ‖ T009 (disjoint files; T010 shares the roundtrip file with T020 — schedule T010 in US1, T020 after)
- US2 tests: T015 ‖ T016; then T017 (impl) → T018 (extends T006's file)
- Polish: T022 ‖ T023 (disjoint), T024 last

## Parallel Example: User Story 1

```bash
# After Foundational, launch the US1 test wave together (all must FAIL first):
Task: "Unit derivation table in tests/unit/titles-preset.test.ts"                     # T006
Task: "Upgrade-churn world test in tests/integration/engine-feature-prefix-upgrade.test.ts"  # T007
Task: "Stable + move worlds in tests/fixtures/engine/worlds/feature-prefix-{stable,move}/"   # T008
Task: "Re-pin engine-apply-creates + seven expected/plan.json files"                  # T009

# Implementation is a strict chain (one file each, in order):
T011 (src/titles/derive.ts) → T012 (src/engine/build.ts) → T013 (src/engine/apply.ts) → T014 (src/engine/report.ts)
```

## Implementation Strategy

### MVP First (User Story 1 only)

1. Phase 1 Setup → 2. Phase 2 Foundational (blocking) → 3. Phase 3 US1 (tests fail → T011–T014) → 4. **STOP and VALIDATE**: quickstart scenarios a, b, d → 5. Shippable: default-on decorated titles, labeled one-time upgrade churn, convergence, prefix-free render-back.

### Incremental Delivery

1. MVP above → 2. US2 lands the documented escape hatch + validation matrix (byte-identity proof SC-004) → 3. US3 locks rule-composition determinism → 4. Polish lands docs/amendments/full gate; release as **minor** with the upgrade-churn note (first apply performs one labeled title update per affected issue).

### Parallel Team Strategy

With multiple developers: one dev runs Foundational; then Dev A: US1 chain, Dev B: US2 (T015/T016 fixtures+validation, joining impl after T011), Dev C: US3 tests then contingent T021; single dev: sequential P1 → P2 → P3 works unchanged.

## Notes

- [P] = different files, no open dependencies; the File-conflict warning at the top overrides [P]
- Every acceptance criterion maps to a task via the quickstart.md traceability table (FR-011/SC-006)
- Verify tests FAIL before implementing (Constitution VI); commit after each task or logical group
- Checkpoints in this file are hard validation gates: run the mapped quickstart scenario before proceeding
- Governance: no silent deviation — T022 amendments (A-026-1/2/3) MUST land in the same change set as the code they document
