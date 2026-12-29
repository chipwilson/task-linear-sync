---

description: "Task list for feature 031 — Feature-Scoped Task-List Naming (release 0.14.0)"
---

# Tasks: Feature-Scoped Task-List Naming

**Input**: Design documents from `specs/031-feature-scope-task-naming/`

**Prerequisites**: [plan.md](./plan.md), [spec.md](./spec.md), [research.md](./research.md), [data-model.md](./data-model.md), [contracts/](./contracts/), [quickstart.md](./quickstart.md)

**Tests**: INCLUDED — required by spec FR-013 and Constitution VI (NON-NEGOTIABLE test-first): write each story's tests first and confirm they FAIL before implementing. All tests hermetic over the fake `Linear_Port` (`tests/helpers/engine-harness.ts` conventions — `buildWorld`/`attachEngine`/`callsOf`); zero real Linear calls, zero upstream clones (025 precedent: the acceptance-corpus revisions are reproduced as hand-authored fixture shapes).

**Organization**: US1 = P1 deepest-marker OpenSpec identity + FR-003 audit matrix + duplicate-title census 🎯 MVP; US2 = P2 `headingTaskPolicy` container/structure heading treatment; US3 = P3 template exclusions + placeholder immunity. Contracts mapping: `feature-name-derivation.md` → US1 (C1/C2) + US3 (C3); `heading-task-policy.md` → US2 (C1–C4) + Foundational (C1.1 key); `structural-issue-tree.md` → US2 (C1–C5); `duplicate-title-census.md` → US1. Data-model: §1 → T003/T022; §2 → T012–T014/T023/T031; §3 → T004; §4 → T025; §5 → T027; §6 → T006/T015; §7 vocabulary → T033/T034.

**File-conflict warning (strictly sequential, never [P] across stories in these files)**: `src/discovery/adapters/kiro.ts` (T013 US1 rule re-home → T023 US2 flag → T031 US3 exclusion), `src/discovery/adapters/open-spec.ts` (T023 US2 flag → T031 US3 exclusion), `src/parsing/extract.ts` (T024 US2 containers → T032 US3 placeholder guard), `src/engine/report.ts` (T015 US1 census → T028 US2 tree grouping), `src/parsing/taskfile.ts` (T025 US2 identities → T027 US2 qualification), `src/config/schema.ts`/`defaults.ts` (T003 Foundational → T022 US2 validation).

## Phase 1: Setup

**Purpose**: Verified baseline on the feature branch

- [X] T001 Confirm branch `031-feature-scope-task-naming` is checked out from `main` (repo root) and commit the spec/plan artifacts under `specs/031-feature-scope-task-naming/`
- [X] T002 Run `npm run typecheck && npm test` and confirm a fully green baseline; record the pre-feature pins as starting evidence in the commit message body: the open-spec derivation cases in `tests/unit/discovery-adapters-builtin.test.ts` (~lines 56–57: `openspec/cart/tasks.md → "cart"`, `docs/changes/migrate/tasks.md → "migrate"`), the report additivity baselines under `tests/fixtures/reports/`, and `docs/framework-naming-conventions`-relevant adapter rows in `src/discovery/adapters/*.ts`

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Additive type/config extensions only — zero behavior change. **CRITICAL**: blocks all user stories (their tests reference these shapes).

- [ ] T003 [P] Add `headingTaskPolicy` to `src/config/schema.ts` and `src/config/defaults.ts` — per data-model.md §1 verbatim: type `"container" | "structure"`, built-in default `"container"`, "deep-merged per existing precedence (built-in → config file → programmatic overrides)"; NO `legacy` value ("No migration flag, no compatibility value"); the named refusal diagnostic lands with T022 (US2), so until then an unvalidated value must still never reach extraction behavior
- [ ] T004 [P] Add optional `structuralRole?: "rollup" | "group"` and `groupHeading?: string` to `Task` in `src/domain/task.ts` and to `TaskDraft` in `src/parsing/extract.ts`, and widen `ExclusionRecord.reason` with `"placeholder"` — per data-model.md §3 verbatim: the fields are "Present iff a heading draft is a container under `structuralHeadings` + policy `container`" / "Policy `structure` only"; thread the optionals through draft→task materialization in `src/parsing/taskfile.ts` (values never populated yet — behavior unchanged)
- [ ] T005 [P] Add the `structuralHeadings` optional-boolean conventions member: `src/discovery/adapter.ts` (adapter interface + docs), `src/discovery/conventions.ts` (resolution ~line 256 and built-in default ~line 297 ⇒ absent/false), and the `TaskFileAdapter` slice in `src/parsing/adapter.ts` — per contracts/heading-task-policy.md C2.2 verbatim: adapters without the flag keep "0.13.x heading treatment regardless of the policy value"
- [ ] T006 [P] Declare `DuplicateTitleCensus` (per data-model.md §6 verbatim: `totalGroups` plus per-`(teamKey, project)` `groups[]` of `{ normalizedTitle, count, featureNames[] }`) in `src/engine/report.ts` and add it as an ALWAYS-present member of `PlanReportJson` — contract duplicate-title-census.md C1/C3.1: "the projection is always present, including `totalGroups: 0` … absence is a defect, zero is a result"; output "sorted by normalizedTitle then project for byte-stable output"; computation is empty until T015

**Checkpoint**: Types compile repo-wide; behavior unchanged (`npm test` still green). User stories can begin.

## Phase 3: User Story 1 — Every OpenSpec change is its own feature (Priority: P1) 🎯 MVP

**Goal**: Deepest-marker derivation gives one feature per change (dated for archives), the all-adapter audit corrects/exempts every same-class case, and the census proves zero cross-feature duplicate titles with 0 multi-carrier dispatch-gate containments (spec US1, FR-001/002/003/010/011; US1 AC1–AC5).

**Independent Test**: quickstart scenarios a, b, f, g: derivation table green incl. archive + nested + edge paths; the 112-change corpus world yields 112 features, `totalGroups === 0`, 0 containments, apply→re-apply convergence. Testable without US2/US3.

### Tests for User Story 1 ⚠️ (write FIRST, confirm they fail)

- [ ] T007 [P] [US1] Unit derivation table in `tests/unit/discovery-feature-name-derivation.test.ts` — the quickstart scenario-a table verbatim, incl. `openspec/changes/archive/2026-11-30-rename-api/tasks.md → 2026-11-30-rename-api`, same-name-different-date archives as two features, `docs/changes/migrate/tasks.md → migrate`, `openspec/changes/add-init-command/sub/tasks.md → add-init-command` (folder-as-identity), `openspec/changes/tasks.md → undefined` ("no feature segment exists … never the literal marker word", spec edge), and `featureNameOverride` absolute precedence (contract C1.5)
- [ ] T008 [P] [US1] Audit-matrix contract pin in `tests/contract/feature-name-audit-matrix.test.ts` — contract C2 verbatim: "no built-in adapter may derive a literal marker/framework word (`changes`, `openspec`, `specs`, `templates`, `archive`) as a feature name for ANY well-formed path"; per-row R2 matrix outcomes incl. kiro `.kiro/specs/auth/sub/tasks.md → auth`, spec-kit `specs/021-demo/nested/tasks.md → 021-demo`, generic exemption pin `docs/plans/foo/tasks.md → foo` (parent-dir kept), bmad/spec-kitty/spec-superpower byte-unchanged semantics (C4 fence)
- [ ] T009 [P] [US1] Corpus world + integration test in `tests/fixtures/engine/worlds/openspec-corpus-shape/` + `tests/integration/engine-openspec-corpus.test.ts` — hand-authored reproduction of the 112-change shape (live + dated archive folders; quickstart scenario b): plan derives 112 distinct features; every created title begins `<change-id>: ` exactly once (026 composition); 0 multi-carrier dispatch-gate containments (SC-001); re-apply over unchanged inputs ⇒ 0 creates / 0 updates / 0 containments (SC-003); the two dated same-name archives stay distinct features (US1 AC3)
- [ ] T010 [P] [US1] Census tests in `tests/unit/duplicate-census.test.ts` + `tests/fixtures/repos/plan/duplicate-census-seeded/` + `tests/integration/report-duplicate-census.test.ts` — quickstart scenario f verbatim: two changes with identical checkbox text ⇒ `totalGroups === 1` listing both `featureNames`; a genuine intra-feature repeat does NOT count (spec edge; contract C2.3); entries without `featureName` "count as one shared pseudo-scope among themselves" (C2.4); census normalization is the dispatch gate's own `normalizeTitle` — parity assertion: a `totalGroups === 0` plan yields no duplicate-hazard containment from planned creates (C2.2); JSON always present incl. 0, markdown section renders iff ≥1 group (C3.1/C3.2)
- [ ] T011 [US1] Re-key posture test in `tests/integration/engine-pre031-rekey.test.ts` (world `tests/fixtures/engine/worlds/pre031-checkpoint-rekey/`) — quickstart scenario g: checkpoints seeded under the old `"changes"` feature name; run under corrected derivation ⇒ derivation-affected tasks miss their durable anchor (re-bootstrap posture), prior rows surface in the UNMAPPED-issues section, and the port records "never deleted, never archived, never re-titled by title-similarity pairing" (spec edge; R10)

### Implementation for User Story 1

- [ ] T012 [US1] Rewrite the `segment-after` case in `src/discovery/conventions.ts` (~lines 166–174) to contract feature-name-derivation C1 pseudocode verbatim: all marker occurrences, deepest first; candidate requires a file below (`i+1 ≤ len−2`); "never a marker word" guard; `archive` pass-through ONLY directly after a marker, returning the dated sub-segment (`i+2 ≤ len−2`); no valid candidate ⇒ `undefined`; marker set unchanged (declaration order becomes irrelevant)
- [ ] T013 [US1] Re-home the kiro row `featureNameRule` from `parent-dir` to `segment-under-base` in `src/discovery/adapters/kiro.ts` — R2: canonical `.kiro/specs/<feature>/tasks.md` byte-identical result; nested files bind the feature folder ("an inner directory outranks the feature folder" defect closed)
- [ ] T014 [P] [US1] Re-home the spec-kit row `featureNameRule` from `parent-dir` to `segment-under-base` in `src/discovery/adapters/spec-kit.ts` — R2: the "no spec-kit re-keying" non-goal protects T-ids (`Local_Task_ID`s), which are untouched
- [ ] T015 [US1] Census computation in `src/engine/report.ts` — population "every plan entry's presented title (creates + matched entries, post-screening) within one team+project container" (C2.1); import and reuse the dispatch gate's `normalizeTitle` (C2.2 — no local normalization); cross-feature-only counting (≥2 distinct `featureNames`; C2.3); markdown `## Duplicate Title Census` section rendered iff `totalGroups ≥ 1`, strings screened like all report text (C3.2/C4.3); re-pin report additivity baselines under `tests/fixtures/reports/` once via the documented regen flag as a recorded amendment act (C3.3)
- [ ] T016 [US1] Fix existing expectations the corrected derivation surfaces across `tests/unit/discovery-*.test.ts` and any fixture worlds with `openspec/…`/`.kiro/specs/…`/`specs/…` nested paths (T002's recorded pins list), extending rather than weakening the old `openspec/cart → cart` / `docs/changes/migrate → migrate` cases (both results unchanged under deepest-match)

**Checkpoint**: US1 independently functional — quickstart scenarios a, b, f, g green; MVP delivers one-feature-per-change, the audit matrix, and census-proven zero cross-feature duplicate titles with 0 gate refusals.

## Phase 4: User Story 2 — Structural headings are containers, not siblings (Priority: P2)

**Goal**: `headingTaskPolicy` (default `container`) gives each feature task list exactly ONE rollup issue (`add-init-command: Implementation Plan` style), group headings become the parent level (or `structure` leaf metadata), only checkbox items are leaves, policy flips converge, and the checkbox grammar stays byte-frozen (spec US2, FR-004/005/006/007; contracts heading-task-policy + structural-issue-tree).

**Independent Test**: quickstart scenarios c and e on the cc-sdd world under both policy values + flip convergence + ten-cycle render stability; testable with US1 merged or alone (policy is inert for non-structural adapters either way).

### Tests for User Story 2 ⚠️ (write FIRST, confirm they fail)

- [ ] T017 [P] [US2] Config validation + precedence tests in `tests/unit/config-heading-task-policy.test.ts` — contract heading-task-policy C1.2 verbatim: "Any other value — including `"legacy"`, `true`, or `null` — MUST be refused at config load with the named `HeadingTaskPolicyConfigError` before any parsing or mutation (load-time refusal, exit 3; 020/026 precedent)"; acceptance matrix (`"container"`, `"structure"`, absent ⇒ default), refusals (`"legacy"`, `"off"`, `""`, `true`, `null`, `{}`), precedence default → file → programmatic with the resolved value visible on config-inspection surfaces
- [ ] T018 [P] [US2] Extraction policy table in `tests/unit/parsing-heading-policy.test.ts` — the C3 table verbatim for a structural adapter (cc-sdd/OpenSpec file shapes): rollup = document-title heading (021 C1 detection) or synthesized with base title `Tasks` when the file has no title heading; group drafts keep the grammar id ("`1. Database changes`" — grammar-id prefix KEPT, data-model §5); `structure` ⇒ no group draft, `groupHeading` recorded "on the checkbox drafts of that section, section resets at the next group heading, leaves above the first group heading carry none"; phase/summary organizer headings "unchanged non-tasks"; "the checkbox-leaf set discovered for one file is identical between `container` and `structure`" (C4.2); depth rules per R6: `foldDraftsOverCap` never folds a `structuralRole` draft and "leaf depth = 1 + enclosing CHECKLIST parent chain only" — with default `maxTaskIssueDepth: 1` a top-level checkbox under a group survives, nested sub-checkboxes fold; non-structural adapters (flag absent) byte-unchanged 0.13.x heading treatment incl. 021 document-title rule
- [ ] T019 [P] [US2] cc-sdd worlds + integration tests in `tests/fixtures/engine/worlds/cc-sdd-structural/`, `tests/fixtures/engine/worlds/cc-sdd-structure-metadata/`, `tests/integration/engine-cc-sdd-structural.test.ts` — quickstart scenario c.1/c.2: one rollup issue `auth: Implementation Plan` (026-decorated exactly once), group issue `auth: 1. Database changes` as leaf parent, leaves parented per C1 tree; `structure` ⇒ no group issues, "nothing group-shaped reaches the fake tracker", plan tree groups leaves by `groupHeading` (data-model §5: metadata NEVER written to the tracker); container identity assertions per data-model §4: rollup uuid from `:rollup:<filePath>`, group with id uses the heading id, group without id uses `:group:<filePath>:<headingOrdinal>`, "every draft in a run holds a distinct seed" (structural-issue-tree C2)
- [ ] T020 [US2] Policy-flip convergence world + test in `tests/integration/engine-heading-policy-flip.test.ts` — contract heading-task-policy C3.3 verbatim: switching `container → structure → container` with applies between flips ⇒ "at most one reconciling update per affected task on the next apply, then zero changes (SC-003)"; containers "pair through their container identity and line refs — never title-similarity guesswork"
- [ ] T021 [US2] Round-trip property extension in `tests/integration/titles-roundtrip.test.ts` + multi-file fixture `tests/fixtures/repos/plan/multi-file-feature/` (`tasks.md` + `follow-ups.md`, same heading text) — structural-issue-tree C4: "parse → derive → render → re-parse reproduces byte-identical files (ten-cycle property) under both policy values, including rollup synthesis files"; heading TEXT never rewritten by the tool, container lines carry only `[KEY-N]` refs; qualification per R9/C3.2: every same-title file after the first in ascending path order gets ` (<basename>)` (e.g. `Tasks (follow-ups)`), stable across runs and census-clean; already-prefixed heading text never double-prefixed (FR-007)

### Implementation for User Story 2

- [ ] T022 [US2] Load-time validation for `headingTaskPolicy` in `src/config/` (named-diagnostic module mirroring `src/config/title-preset.ts` pattern) + `src/config/schema.ts` wiring: `HeadingTaskPolicyConfigError` refusal "before any parsing/mutation" (C1.2), projected into the parsing conventions input slice (C1.1: "a policy slice joins the parsing conventions input so the pure parse layer reads exactly what it needs")
- [ ] T023 [US2] Set `structuralHeadings: true` on the kiro and open-spec rows in `src/discovery/adapters/kiro.ts` and `src/discovery/adapters/open-spec.ts` (R3: kiro AFTER T013, sequencing per the file-conflict warning); inert until T024
- [ ] T024 [US2] Structural heading treatment in `src/parsing/extract.ts` (gated on `structuralHeadings` + policy): the 021-C1 document-title heading becomes the file's single rollup draft (`structuralRole: "rollup"`, first draft in file order, title = heading title span; synthesized with base `Tasks` when absent — spec edge "Task file with no list-title heading"); other grammar-matching headings become `structuralRole: "group"` drafts "binding sections and adopting orphan checkboxes exactly as heading tasks do today" (R4); `structure` mode ⇒ no group draft, `groupHeading` section metadata on checkbox drafts; phase/summary organizers and the indent-stack among CHECKLIST drafts unchanged; rollup "is the parent of every group and top-level leaf in that file"
- [ ] T025 [US2] Container identity composition in `src/parsing/taskfile.ts` (extend the `identityFileScope` composition point, ~lines 57–65): `stableIdentity` strings per data-model §4 verbatim — rollup `:rollup:<filePath>`; group = heading grammar id else `:group:<filePath>:<headingOrdinal>`; "colon prefix … unreachable by grammar ids and by the `${ordinal}:${filePath}` fallback"; the frozen seed layout `frameworkId \0 featureName \0 stableIdentity` stays byte-untouched (R5); distinct-seed validation per run (structural-issue-tree C2.1)
- [ ] T026 [US2] Depth-budget exemption in `src/parsing/depth.ts` — R6/C4.2 verbatim: "`foldDraftsOverCap` never folds a draft carrying `structuralRole` … and container drafts do NOT count toward their descendants' checkbox depth"; CHECKLIST-chain folding semantics unchanged for every other framework
- [ ] T027 [US2] Rollup same-title qualification in `src/parsing/taskfile.ts` (after T025): base-title ` (<basename>)` qualifier "for every same-title file after the first, in ascending path order, within the same feature" (data-model §5/R9), part of the derived base title so it lands in checkpoints, plan `desiredTitle`, and reports
- [ ] T028 [US2] Report task-tree grouping in `src/engine/report.ts` (after T015): "orders rollup → group → leaf by file order; the `structure` tree groups leaves under the `groupHeading` string for display only" (structural-issue-tree C5.3); no new reason labels/decisions/exit codes (C5.1/data-model §7)

**Checkpoint**: US1 AND US2 independently functional — readable feature → rollup → group → leaf boards, grammar-frozen leaves, converging policy flips, prefix-free render-back.

## Phase 5: User Story 3 — Template and placeholder hygiene out of the box (Priority: P3)

**Goal**: Built-in template exclusions (open-spec `**/templates/**`-equivalent, kiro `.kiro/settings/templates/`) merge additively with consumer configuration, and placeholder-only content never yields a task anywhere (spec US3, FR-008/009; contracts feature-name-derivation C3 + heading-task-policy C4.3).

**Independent Test**: quickstart scenarios c.4 and d: template dirs yield 0 tasks with zero consumer config while consumer `skipDirectories` still work; placeholder-only files yield 0 tasks / 0 issues under every adapter and policy.

### Tests for User Story 3 ⚠️ (write FIRST, confirm they fail)

- [ ] T029 [P] [US3] Discovery exclusion tests in `tests/unit/discovery-template-exclusions.test.ts` over fixture `tests/fixtures/repos/discovery/template-hygiene/` — contract feature-name-derivation C3: open-spec bare entry `templates` = "directory NAME at any depth ⇒ every `…/templates/…` subtree"; kiro prefix `.kiro/settings/templates/`; exclusions "apply only when the owning adapter is enabled" (C3.1); consumer `skipDirectories: ["vendor"]` "still skips `vendor` WHILE both built-ins stay in force" (C3.2, FR-008); excluded paths produce zero discovery entries "before detection, adapter selection, and parsing" (C3.3)
- [ ] T030 [P] [US3] Placeholder-guard tests in `tests/unit/parsing-placeholder-guard.test.ts` — R7/C4.3 verbatim: a heading title span or checkbox title "empty after HTML-comment + whitespace removal yields an exclusion (`reason: "placeholder"`), never a draft — under EVERY adapter and policy"; cases `<!-- Task Group Name -->` bare file, `- [ ] <!-- Task Group Name -->`, `## <!-- Task Group Name -->`; "the heading line remains document structure (extent binding unchanged)"; structural-adapter file whose only heading is a placeholder ⇒ rollup still synthesizes; engine lane: apply creates zero issues from the file (US3 AC4)

### Implementation for User Story 3

- [ ] T031 [US3] Add `frameworkSpecificExclusions` entries per contract C3 table: `["templates"]` on `src/discovery/adapters/open-spec.ts`, `[".kiro/settings/templates/"]` on `src/discovery/adapters/kiro.ts` (kiro AFTER T013/T023 per the file-conflict warning); zero change to `deepMerge`/`skipDirectories` semantics — the enabled-adapter union at `src/discovery/discover.ts:58-66` does the merging (R8)
- [ ] T032 [US3] Placeholder guard in `src/parsing/extract.ts` (after T024) + HTML-comment-strip helper in `src/parsing/content.ts`: strip `<!-- … -->` + whitespace AFTER issue-ref cleaning on heading title spans and checkbox titles; empty result ⇒ `ExclusionRecord { reason: "placeholder" }`, heading still binds sections/extents

**Checkpoint**: All three stories independently functional — clean discovery, containerized trees, zero placeholder junk.

## Phase 6: Polish & Cross-Cutting Concerns

**Purpose**: Governance, documentation duty, full-suite validation

- [ ] T033 [P] Documentation (FR-012, same change set as code): NEW `docs/framework-naming-conventions.md` — per-framework naming-convention table stating folder-as-identity for kiro, open-spec, spec-kit, bmad, spec-kitty, spec-superpower with the R2 audit outcomes (corrections + exemptions with rationale) verbatim; `docs/configuration-reference.md` gains the `headingTaskPolicy` row (default, both values, no-legacy statement); `CHANGELOG.md` Unreleased (minor, 0.14.0) release notes declaring the changed default a breaking behavior change "with no automatic migration and no compatibility mode provided" AND stating the stable-UUID re-key consequence for previously synced trackers (R10)
- [ ] T034 [P] `docs/contract-amendments.md` ledger entries **A-031-1** (`segment-after` deepest-match semantics), **A-031-2** (kiro/spec-kit rule re-home + built-in template exclusions), **A-031-3** (`headingTaskPolicy` + `structuralHeadings` member), **A-031-4** (additive `Task` fields + reserved-namespace container identities), **A-031-5** (`duplicateTitleCensus` projection + markdown section), each with its migration field ("nothing to write — derivation correction is intentional; re-keyed rows follow the durable-anchor-miss posture")
- [ ] T035 Run the frozen-surface drift + contract suites (`node --test build/tests/contract/*.test.js`) — the additive fields/projection must change no exported NAME set (014 precedent); report additivity baselines stay byte-stable post-T015 re-pin; fix any drift surfaced
- [ ] T036 Full gate: `npm run typecheck && npm run lint && npm test` green; execute quickstart.md scenarios a–g end-to-end and record evidence in `specs/031-feature-scope-task-naming/quickstart-results.md`; list (for release sign-off, operator-side) the live-corpus checks: OpenSpec `ea635dd255f8686dcf48626bbcbe0e3fd59b6067` ⇒ 112 features / 0 duplicates / 0 refusals; cc-sdd `e2a0c671aef37a482404905b409ab5c27092b25b` ⇒ same + one rollup per feature (SC-001/SC-002/SC-005)

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: no dependencies — start immediately
- **Foundational (Phase 2)**: depends on Setup; **BLOCKS all user stories** (their tests reference `headingTaskPolicy`, `structuralRole`/`groupHeading`, `structuralHeadings`, and `duplicateTitleCensus`)
- **User Stories (Phases 3–5)**: all depend on Foundational completion
- **Polish (Phase 6)**: depends on the delivered stories (docs describe landed behavior; amendments cite landed code)

### User Story Dependencies

- **US1 (P1)**: right after Foundational — self-contained MVP (derivation + audit + census; no heading-policy dependency)
- **US2 (P2)**: right after Foundational; independent of US1's derivation (works on any feature name); shares `report.ts` with US1 → T028 strictly after T015
- **US3 (P3)**: right after Foundational for T029/T030 (exclusions/placeholder are parsing-independent); implementation T031 sequenced behind kiro's US1/US2 edits and T032 behind T024 (shared `extract.ts`)

### Within Each User Story

- Tests written FIRST and confirmed FAILING before their implementation tasks
- US1: derivation rewrite (T012) before census computation (T015) before expectation re-fixes (T016)
- US2: validation (T022) → flag (T023) → extraction (T024) → identities (T025) → depth (T026) → qualification (T027) → report (T028)
- US3: exclusions (T031) and placeholder guard (T032) last-touch their shared files

### Parallel Opportunities

- All Foundational tasks (T003–T006) are mutually parallel (different files)
- US1 tests T007–T010 parallel; US2 tests T017–T019 parallel; US3 tests T029–T030 parallel
- US1 vs US2 implementation proceed in parallel EXCEPT the file-conflict-warning pairs; US3 tests author in parallel with US2 implementation
- T033/T034 docs tasks parallel

## Parallel Example: User Story 1

```bash
# Tests together (after Foundational checkpoint):
Task: "Unit derivation table in tests/unit/discovery-feature-name-derivation.test.ts"        # T007
Task: "Audit-matrix contract pin in tests/contract/feature-name-audit-matrix.test.ts"        # T008
Task: "Corpus world + integration test in tests/integration/engine-openspec-corpus.test.ts"  # T009
Task: "Census tests in tests/unit/duplicate-census.test.ts + integration"                    # T010
# Rule re-homes together (different adapter files):
Task: "kiro row re-home in src/discovery/adapters/kiro.ts"          # T013
Task: "spec-kit row re-home in src/discovery/adapters/spec-kit.ts"  # T014
```

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Complete Phase 1: Setup → 2. Complete Phase 2: Foundational (blocks all stories) → 3. Complete Phase 3: US1 → 4. **STOP and VALIDATE**: quickstart a, b, f, g → 5. Ship-ready: 112-change repos derive one feature per change; census proves the pollution is gone.

### Incremental Delivery

1. US1 alone already removes the gate-pollution root cause (MVP).
2. Add US2 → boards gain rollup/group/leaf structure; flip and re-pin as needed.
3. Add US3 → out-of-the-box template/placeholder hygiene.
4. Polish → docs trio + amendment ledger land with the code for the 0.14.0 release.

## Notes

- [P] = different files, no incomplete dependency; the file-conflict warning at the top overrides [P].
- No legacy policy value, no migration tooling, no byte-for-byte 0.13.x pins anywhere (spec Clarifications 2026-12-29) — tests that would re-introduce them are defects.
- Containers ride existing engine machinery (R4): any task touching `src/engine/build.ts`/`apply.ts`/`src/matching/`/`src/titles/` beyond T015/T028's `report.ts` scope is a scope violation — stop and re-check the plan.
- Commit after each task or logical group; checkpoints per story; verify tests fail before implementing.
