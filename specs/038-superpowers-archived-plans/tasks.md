# Tasks: Superpowers Adapter — Archived Plan Support

**Input**: Design documents from `specs/038-superpowers-archived-plans/`

**Prerequisites**: plan.md, spec.md, research.md (R1–R8), data-model.md (§1–§6), contracts/ (`archived-plans-policy.md`, `superpowers-archive-root.md`, `archive-exclusion-report.md`), quickstart.md

**Tests**: INCLUDED — constitution VI (Test-First, NON-NEGOTIABLE) requires every acceptance criterion enforced by an automated test, written or updated alongside (where practical before) the implementation it covers. Write story tests first and confirm they fail.

**Organization**: Tasks grouped by user story — US1 (P1) archive root as plan source; US2 (P1) move stability; US3 (P2) declared exclusion; US4 (P3) strict config validation. Each story is independently implementable and testable after the Foundational phase.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Maps task to its user story (Setup / Foundational / Polish phases carry no story label)
- Every task names exact file paths

Path conventions: single npm-package project — `src/`, `tests/`, `docs/` at repository root (plan.md Project Structure).

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Fixture repos every story validates against

- [X] T001 Create fixture repositories under `tests/fixtures/` mirroring the existing 018 superpowers fixture plan-file style: `superpowers-archive-only/` (ONLY `docs/archive/plans/` with `2026-11-09-auth.md` and `2026-12-02-sync.md`, each 3 `### Task N:` headings with step checkboxes, some checked), `superpowers-mixed-roots/` (one dated plan under `docs/superpowers/plans/`, one under `docs/archive/plans/`), `superpowers-same-stem-duplicate/` (identical filename `2026-11-09-auth.md` in BOTH roots simultaneously, distinct contents), `superpowers-archive-template/` (`docs/archive/plans/templates/2026-01-01-template.md` plus one real archived plan), `superpowers-empty-archive/` (empty `docs/archive/plans/` dir), `superpowers-no-plans/` (neither root present), and `tests/fixtures/superpowers-archive-only/task-linear-sync.json` + per-fixture minimal configs

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Shared row/config/type edits every story builds on

**⚠️ CRITICAL**: No user story work can begin until this phase is complete

- [X] T002 Add the `archivedPlansPolicy` member to `ResolvedConfig` in `src/config/schema.ts` (type `"exclude" | "include"` with a doc comment citing data-model §1) and the built-in default `"include"` in `src/config/defaults.ts` — per contracts/archived-plans-policy.md C1.1: `archivedPlansPolicy: "exclude" | "include"`, built-in default `"include"`; validation itself is US4
- [X] T003 [P] Add the archive root to the adapter row in `src/discovery/adapters/spec-superpower.ts`: `baseDirectories = ["docs/superpowers/plans/", "docs/archive/plans/"]` and `detection.pathPrefixes` the same two entries — per contracts/superpowers-archive-root.md C1.1; detection stays path-only, claim glob unchanged
- [X] T004 [P] Add the optional `excludedArchivedPlans?: readonly string[]` member to `DiscoveryResult` in `src/discovery/types.ts` with a doc comment stating the absence rules (data-model §2: ascending byte order, repository-relative POSIX paths; ABSENT under `"include"` and whenever nothing was removed)

**Checkpoint**: Adapter claims the archive root and the config surface exists — user stories can begin

---

## Phase 3: User Story 1 - Completed plans still sync: the archive root is a plan source (Priority: P1) 🎯 MVP core

**Goal**: An archive-only repo is eligible and parses to one feature per dated document, named from the date-stripped stem (never `plans`/`archive`), tasks identical to live-plan tasks; template/placeholder exclusion and the duplicate-title census cover both roots.

**Independent Test**: plan the `superpowers-archive-only` fixture with default config → two features `auth` and `sync`, correct task ids/titles/checkbox states, zero features named `plans` or `archive` (spec US1 Independent Test).

### Tests for User Story 1 ⚠️ (write first, ensure they fail)

- [X] T005 [P] [US1] Unit conventions suite `tests/unit/discovery-conventions-spec-superpower.test.ts` (extend if present): row enumerates BOTH roots on `baseDirectories` and `detection.pathPrefixes`; claims require dated basename AND beneath-either-root (beneath-any-depth, existing `isBeneathDirectory`); archive-only repo eligible; `docs/archive/specs/`/`docs/archive/reports/` siblings claimed by nothing — contract superpowers-archive-root.md C1
- [X] T006 [P] [US1] Integration suite `tests/integration/discovery-superpower-archived.test.ts`: archive-only fixture → one feature per document with date-stripped display names, `Task N` local ids, titles stripped of the `Task N:` span, checkbox states mirroring the files, and zero features named `plans`/`archive` (data-model §2 claim predicate + § naming row); mixed-roots fixture → both roots contribute in one run; no-plans fixture → zero superpowers features, nothing claimed
- [X] T007 [US1] Governance-ride-along cases appended to `tests/integration/discovery-superpower-archived.test.ts` in the SAME task: `superpowers-archive-template` fixture → the `templates/` subtree under the archive root is skipped by the pooled traversal exclusions exactly as under the live root (contract archive-exclusion-report.md C2.4 / data-model §2.3) and placeholder-heading plans yield the existing `reason: "placeholder"` task exclusions under the archive root; duplicate-title census sees both roots together (FR-013)

### Implementation for User Story 1

- [X] T008 [US1] Verify and, where needed, complete the claim→parse→feature-name lane for archive-root files so `featureName` (date-stripped-basename) and the parse grammar apply directory-independently under `docs/archive/plans/` in `src/discovery/discover.ts` / `src/discovery/conventions.ts` / `src/parsing/taskfile.ts` (research R2/R6 — expected to be a near-no-op; fix any path-coupled assumption found)
- [X] T009 [US1] Run the US1 lanes green: `node scripts/run-tests.mjs --tier unit --test-name-pattern "superpower"` and `node scripts/run-tests.mjs --tier integration --test-name-pattern "superpower-archived"`

**Checkpoint**: Archive-only repos sync as real features with default config (SC-001). SC-005 check: live-only fixture plans byte-identically to 0.14.x.

---

## Phase 4: User Story 2 - Completing a plan (moving it) never re-keys identity (Priority: P1) 🎯 MVP (with US1)

**Goal**: Same stem under either root ⇒ same `Stable_UUID`s (field updates on a move, zero creates/deletes); simultaneous same-stem duplicates both participate, qualified by ascending path order, never sharing a UUID.

**Independent Test**: sync a live plan, `mv` it to the archive root, re-sync ⇒ update run with 0 creates/0 deletes on that identity (spec US2 Independent Test, fake `Linear_Port`).

### Tests for User Story 2 ⚠️ (write first, ensure they fail)

- [X] T010 [P] [US2] Extend `tests/unit/parsing-spec-superpower-identity.test.ts`: the same stem served from `docs/superpowers/plans/` and `docs/archive/plans/` yields pairwise-identical `Stable_UUID` sets (data-model §3.1 — seed inputs `spec-superpower ␀ <date-stripped stem> ␀ ("<basename> ␀ Task N")`, byte-identical across roots); two different stems yield disjoint UUID sets (§3.2)
- [X] T011 [P] [US2] New unit suite `tests/unit/parsing-superpower-stem-qualification.test.ts` using the `superpowers-same-stem-duplicate` fixture: files bucketed by basename, ordered ascending byte-wise repo path (archive sorts before live); rank 0 keeps the bare identity and unmodified titles; rank ≥1 gets derived-title qualifier ` (<claiming base-directory>)` (e.g. ` (docs/superpowers/plans)`) AND the same qualifier composed into its seed local-id between basename and `Task N` (data-model §4; contract superpowers-archive-root.md C4 — `Task.localTaskId` stays the bare `Task N`); no two tasks share a `Stable_UUID` (§4.1); deleting either copy restores the survivor to the bare stem identity (§4 rank-0 reversion)
- [X] T012 [P] [US2] Property suite `tests/property/discovery-superpower-qualification.test.ts`: rank assignment is a pure function of the claimed set — fixture file permutation never changes (title, UUID) pairings (data-model §4.2, constitution IV)
- [X] T013 [P] [US2] Integration move suite `tests/integration/sync-spec-superpower-archive-move.test.ts` on the fake `Linear_Port`: plan+apply a live plan, move the file (bytes unchanged) to `docs/archive/plans/`, re-plan+apply ⇒ identical UUID set, 0 feature creates and 0 deletes on that identity, field updates only, zero orphans (contract C3.2; spec US2 scenario 2)

### Implementation for User Story 2

- [X] T014 [US2] Implement same-stem bucketing in `src/discovery/discover.ts`: group claimed `spec-superpower` files by basename across both roots, order ascending byte-wise, compute a per-file rank/qualifier map (` (<claiming base-directory>)` for rank ≥1; absent for every single-occurrence file — data-model §4, §4.3) and expose it on the discovery result for the parse lane
- [X] T015 [US2] Thread the per-file qualifier into parsing: optional qualifier input on `parseTaskFile` consumed ONLY by `composeSeedLocalTaskId` in `src/parsing/taskfile.ts` — composed seed becomes `<basename> ␀ <qualifier> ␀ Task N` for qualified files while bare inputs stay byte-identical (A-018-2 posture); `taskStableSeed` and its frozen layout unchanged; wire the discovery qualifier map through the parse call sites in `src/engine/build.ts`
- [X] T016 [US2] Apply derived-title qualification in `src/engine/build.ts` alongside the existing `rollupTitleQualifiers` lane: qualified files' units get the qualifier appended to the derived base title and re-presented title (never a repository line — 031 posture); re-run `tests/unit/parsing-superpower-identity.test.ts`, `tests/unit/parsing-superpower-stem-qualification.test.ts`, `tests/property/discovery-superpower-qualification.test.ts` green

**Checkpoint**: US1 AND US2 independently functional; live→archive move converges (SC-002). MVP boundary (both P1 stories).

---

## Phase 5: User Story 3 - Exclusion is a declared observation, never a silent zero (Priority: P2)

**Goal**: Under `archivedPlansPolicy: "exclude"`, archived claims vanish from the plan but appear as a counted `archivedPlanExclusions` projection naming the files; under `"include"` the field is absent; the two zero-signal states stay distinguishable.

**Independent Test**: same archive fixture under both policies — `"exclude"` ⇒ zero archived features AND the counted observation; `"include"` ⇒ features and NO field (spec US3 Independent Test).

### Tests for User Story 3 ⚠️ (write first, ensure they fail)

- [X] T017 [US3] Extend `tests/integration/discovery-superpower-archived.test.ts` (same file as T006/T007 — sequential after them, not [P]): with `archivedPlansPolicy: "exclude"` over the 2-document archive ⇒ zero archived features AND `DiscoveryResult.excludedArchivedPlans = ["docs/archive/plans/2026-11-09-auth.md", "docs/archive/plans/2026-12-02-sync.md"]` ascending (data-model §2); with `"include"` ⇒ the field is not produced; `superpowers-empty-archive` + `"exclude"` ⇒ field absent; `superpowers-no-plans` ⇒ zero features, no projection — the two zeros distinguishable (SC-003); template-subtree files are NOT counted (contract archive-exclusion-report.md C2.4)
- [X] T018 [P] [US3] Contract suite `tests/contract/archive-exclusion-report.test.ts`: projection shape `{ count: number; files: readonly string[] }`; `count === files.length`; present iff count ≥ 1 — never `null`, never `count: 0`, never an empty array (data-model §5 presence rules, verbatim: "present iff `count ≥ 1` … ABSENT (field omitted, no empty object)"); determinism: two plan builds over the same fixture ⇒ identical plan bytes; regenerate/validate the frozen report-schema snapshot with the new field
- [X] T019 [P] [US3] E2E CLI suite `tests/e2e/cli-report-archived-exclusions.test.ts`: `plan` JSON carries/omits the projection per policy; run report renders `## Archived Plan Exclusions` reading "N archived plans excluded by archivedPlansPolicy" with filenames listed (contract C1.1), and the no-plans repo reports zero features with NO section; excluded paths pass the existing report screening lane (constitution I)

### Implementation for User Story 3

- [X] T020 [US3] Enforce the policy in `src/discovery/discover.ts`: after claim and BEFORE any file read, when the resolved config `archivedPlansPolicy === "exclude"`, remove claimed `spec-superpower` files beneath `docs/archive/plans/` (live root untouched) and set `DiscoveryResult.excludedArchivedPlans` — ascending byte order, repository-relative POSIX paths; field omitted under `"include"` or when nothing was removed (research R4; data-model §2; read posture preserved)
- [X] T021 [US3] Thread the observation into the plan in `src/engine/build.ts`: copy `excludedArchivedPlans` verbatim into the plan object as `archivedPlanExclusions?: { count: number; files: readonly string[] }`, present iff non-empty (contract archive-exclusion-report.md C1.2)
- [X] T022 [US3] Project and render in `src/engine/report.ts` (plus `src/engine/apply.ts` only if needed to carry the plan value into the run report): plan-JSON field per C1; run-report markdown section per C1.1; absent-means-absent per the `acceptedCreateLosses` posture — the field is absent, never empty, when there is nothing to say; read-only surfaces (`plan`/`check`/MCP read tools) carry the projection identically (C2.3)

**Checkpoint**: US3 works with US1/US2 present; excluded archives are honest, counted, and named (SC-003).

---

## Phase 6: User Story 4 - A mis-set policy refuses loudly at config load (Priority: P3)

**Goal**: Any value other than `"exclude"`/`"include"` fails at config load with the typed error and exit 3; omission defaults to `"include"` with no diagnostic.

**Independent Test**: load configs carrying `"legacy"`, `true`, `null`, `""` — each refused with exit 3 before any parse; `"include"`, `"exclude"`, and omission load (spec US4 Independent Test).

### Tests for User Story 4 ⚠️ (write first, ensure they fail)

- [X] T023 [P] [US4] Unit suite `tests/unit/config-archived-plans-policy.test.ts`: `"include"`/`"exclude"` load; `"legacy"`, `true`, `false`, `null`, `undefined`-explicit, `""`, numbers, and objects all throw `ArchivedPlansPolicyConfigError`; omitted key ⇒ resolved `"include"` with no diagnostic; effective-config output shows the resolved value (contract archived-plans-policy.md C1; data-model §1 validation rule, verbatim: "the check is strict string equality against the two literals — any non-string, including the two values as non-strings, refuses")
- [X] T024 [P] [US4] E2E suite `tests/e2e/cli-config-policy.test.ts`: `plan` with `"archivedPlansPolicy": "legacy"` exits 3 (`ExitCode.CONFIGURATION_ERROR`) with the named diagnostic BEFORE any repository read or tracker call; config with a valid value proceeds normally

### Implementation for User Story 4

- [X] T025 [US4] Create `src/config/archived-plans-policy.ts`: `validateArchivedPlansPolicy(raw)` + `ArchivedPlansPolicyConfigError` (name pinned, `not-a-policy-string` diagnostic detail) in the exact module shape of `src/config/heading-task-policy.ts` (research R1; no silent fallback)
- [X] T026 [US4] Wire the load-time gate in `src/config/load.ts` immediately beside the 031/036 policy gates (`merged.archivedPlansPolicy = validateArchivedPlansPolicy(merged.archivedPlansPolicy)` with a citation comment) and map `isErrorNamed(error, "ArchivedPlansPolicyConfigError")` → `ExitCode.CONFIGURATION_ERROR` in `src/cli/exit-codes.ts` (contract C1.2)
- [X] T027 [P] [US4] Documentation duty for the key in this same change: add the `archivedPlansPolicy` row to `docs/configuration-reference.md` (default, values, exit-3 refusal note, effect scope "spec-superpower archive-root claims only", mirroring the `headingTaskPolicy` row style) and a policy section in `docs/configuration.md`

**Checkpoint**: All four stories independently functional; invalid configs refused loudly (SC-004).

---

## Phase 7: Polish & Cross-Cutting Concerns

**Purpose**: Documentation duty, consistency pins, changelog, and full validation

- [X] T028 [P] Update `README.md`: `### Spec Superpowers (\`spec-superpower\`)` subsection states both roots, the policy, and move stability plainly (>120 chars of real behavior, 018 Rule 9 style) and the overview-table row names both roots
- [X] T029 [P] Update docs: `docs/framework-naming-conventions.md` spec-superpower row gains the archive-segment entry (`docs/archive/plans/2026-11-09-auth.md` → `auth`; `plans`/`archive` never name a feature); `docs/framework-adapters.md` superpowers section (two roots, policy, move stability); `docs/discovery.md` superpowers root rows (FR-014)
- [X] T030 Amend `specs/018-spec-superpower-adapter/contracts/spec-superpower-adapter.md` Rules 2/6/7 in place to reference this feature's contracts, and record A-038-0 / A-038-1 / A-038-2 entries in `docs/contract-amendments.md` (dated 2026-12-31, per contracts' ledger notes)
- [X] T031 Update `tests/contract/framework-support-consistency.test.ts` pins for the README/naming-convention/doc changes and regenerate the frozen-surface snapshot so the new config key and plan/report field are declared (research R8)
- [X] T032 Add the `## [0.15.0]` entry to `CHANGELOG.md` per research R7: archive root + default `"include"` gains features/tasks on the next sync for repos with archived plans (purely additive — existing live identities do NOT re-key); durable-anchor-miss posture stated for the simultaneous same-stem duplicate transient; no migration flag, no compatibility mode
- [X] T033 [P] Full validation: `npm test` (all tiers + coverage gate) green and `specs/038-superpowers-archived-plans/quickstart.md` §3–§5 manual scenarios reproduce their expected outputs (SC-001…SC-005, including the SC-005 byte-identical live-only lane)

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: no dependencies
- **Foundational (Phase 2)**: after Setup; BLOCKS all user stories (T002 config member, T003 roots, T004 discovery type)
- **User Stories (Phases 3–6)**: all start after Foundational
  - **US1 (Phase 3)**: no story dependencies
  - **US2 (Phase 4)**: no hard story dependency, but its move test naturally rides US1's claims (sequence after US1 in a single-agent run)
  - **US3 (Phase 5)**: needs US1's claims to exist (the filter removes claims); T017 extends the file created by T006/T007 — run after US1
  - **US4 (Phase 6)**: independent of US1–US3 (config lane only) — can run in parallel with US1/US2/US3
- **Polish (Phase 7)**: after all desired stories; T031 needs the docs (T028/T029) and code surfaces (T002/T022) landed

### Within Each User Story

- Tests written first and confirmed FAILING, then implementation (constitution VI)
- Discovery (T014/T020) → parsing/seed (T015) → engine/report (T016/T021/T022)
- Same-file tasks (T006→T007→T017 in `tests/integration/discovery-superpower-archived.test.ts`; T021→T022 engine lane) are sequential, never [P]

### Parallel Opportunities

- T002 / T003 / T004 within Foundational
- After Foundational: US1 ∥ US4 (and US2's test-writing ∥ US1's tests — different files)
- Story test suites marked [P] within each phase
- Polish: T028 ∥ T029 ∥ T033 (test run last)

---

## Parallel Example: User Story 2

```bash
# Launch all US2 tests together (after Foundational, before implementation):
Task: "T010 identity equivalence — tests/unit/parsing-spec-superpower-identity.test.ts"
Task: "T011 qualification rules — tests/unit/parsing-superpower-stem-qualification.test.ts"
Task: "T012 determinism property — tests/property/discovery-superpower-qualification.test.ts"
Task: "T013 move update-run — tests/integration/sync-spec-superpower-archive-move.test.ts"
# Then implement sequentially: T014 (discover.ts) → T015 (taskfile.ts + build.ts wiring) → T016 (build.ts titles)
```

---

## Implementation Strategy

### MVP First (both P1 stories — US1 + US2)

1. Phase 1 Setup → 2. Phase 2 Foundational → 3. Phase 3 US1 → validate independently (quickstart §3) → 4. Phase 4 US2 → validate independently (quickstart §4). **The P1 pair is the MVP**: shipping US1 without US2 would deliver archive sync wrapped in orphan-and-duplicate churn on every completed plan, so deploy only after both checkpoints pass.

### Incremental Delivery

1. MVP (US1+US2) ⇒ mature repos sync completed plans; moves update rows.
2. + US3 ⇒ maintainers can exclude archives honestly (counted observation) — teams opting out keep full report truthfulness.
3. + US4 ⇒ configuration hygiene closes the loop (typed refusal, exit 3).
4. Phase 7 polish lands the documentation duty, consistency pins, and the 0.15.0 CHANGELOG before release.

### Parallel Team Strategy

With capacity: after Foundational, Dev A runs US1→US2 (shared discovery/parse lane), Dev B runs US4 (config lane, disjoint files), Dev C runs US3 test authoring (new files) — merging US3 implementation after US1 lands.

---

## Notes

- [P] = different files, no incomplete dependencies; story-labeled tasks trace to spec.md user stories
- Frozen-layout invariants to respect in every code task: `taskStableSeed` layout UNCHANGED (only seed INPUTS vary); `Task.localTaskId` stays the bare `Task N`; repository file bytes never rewritten by qualification; report/plan fields absent-when-nothing, never empty
- Verification-hook file names in `contracts/*.md` are authoritative for test placement; quickstart §2 is the acceptance→test map
- Commit after each task or logical group; verify tests fail before implementing


## Implementation notes & deviations (2026-12-31)

- **T001** Fixtures shipped as engine worlds `tests/fixtures/engine/worlds/superpowers-archive/`
  (archive-only: two plans + `templates/` decoy + `docs/archive/specs/` sibling) and
  `superpowers-move/` (live plan, moved/copied at test time), plus runtime temp trees via
  `withTempTree` for mixed-roots/same-stem/empty-archive/no-plans cases — empty directories
  cannot be committed, and the 018-era suites use the same runtime-tree posture.
- **T005** Extended the EXISTING `tests/unit/discovery-adapters-spec-superpower.test.ts`
  (the "extend if present" branch) rather than creating a `discovery-conventions-*` file.
- **T019** Report/projection rendering assertions consolidated into
  `tests/contract/archive-exclusion-report.test.ts` (schema presence rules, markdown
  section, determinism) and the engine lane of
  `tests/integration/discovery-superpower-archived.test.ts` — no separate
  `tests/e2e/cli-report-archived-exclusions.test.ts`; the real-process exit-3/accept lane
  lives in `tests/e2e/cli-config-policy.test.ts`.
- **T024** Refusal proofs drive the REAL CLI bin (`dist/cli/main.js` + `--config` file,
  exit 3, names key + reason); the legal-value accepts run through the `writeDriver`
  fake-wiring child (pattern of cli-bootstrap-refusal.test.ts).
- **T029** `docs/discovery.md` carries no per-adapter root rows (verified), so the
  FR-014 doc surface is covered by README, framework-adapters, naming-conventions,
  configuration-reference, and configuration updates.
- **T031** The frozen-surface/discovery-surface/parsing-surface snapshots needed NO
  regeneration — no frozen module gained an exported name (`stem-qualification.ts` is
  internal; the report type follows the `AcceptedCreateLosses` export precedent outside
  the frozen set); consistency suite passes with the new README/doc text.
- **T032** Entry lands under `## [Unreleased]` per the repo convention (version headers
  are stamped by the separate `chore: release` commit — see 035/036), carrying the R7
  additive-gains statement and the durable-anchor-miss posture.
- **T033** Quickstart §3–§5 manual scenarios verified via their automated equivalents:
  §3 = integration lane 1 (archive-only discovery parity), §4 =
  `tests/integration/sync-spec-superpower-archive-move.test.ts` (move + duplicate
  transient), §5 = contract/report + e2e config-policy suites (projection presence
  rules, markdown section, exit 3 before any read).
