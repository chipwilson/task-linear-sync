# Phase 0 Research: BMAD Modern Output Layout, Story-File Task Docs, Declared Zero

Feature 039. Technical Context in `plan.md` lists no NEEDS CLARIFICATION; each entry below
resolves a design unknown that plan work surfaced against the shipped code. Amendment ids
(A-039-n) are the rows this feature records in `docs/contract-amendments.md`. All line
references were verified against `main` at plan time.

## R1. `_bmad-output/` is a base directory AND a detection path marker

- **Decision**: `bmadConventions.baseDirectories` gains `"_bmad-output/"` and
  `detection.pathContains` gains `"_bmad-output/"`. The `planning-artifacts/` and
  `implementation-artifacts/` subfolders get NO separate entries — base-directory matching
  is recursive, and neither subfolder name is a detection marker.
- **Rationale**: `docs/` is deliberately a hint-only base directory ("directory names are
  generic discovery defaults, not routing defaults", bmad.ts header comment 001 R7.8;
  docs/framework-adapters.md:53-54) because a bare `docs/` proves nothing about BMAD.
  `_bmad-output/` is different in kind: it is written exclusively by BMAD-method tooling, so
  its presence IS the marker — the same posture as `bmad/`/`bmad-method/` in the existing
  disjunctive `detection` block (`src/discovery/adapters/bmad.ts:15-18`, open-spec's
  pathContains disjunction as pattern). This is also the spec's recorded Assumption.
- **Alternatives considered**: (a) hint-only base like `docs/` — rejected: it would leave
  output-root stories undetected unless a `prd.md` sibling happens to sit next to each story,
  i.e. the feature would not achieve US1 at all; (b) requiring a `_bmad/` config folder as a
  repo-level detection marker — rejected: the folder lives in the tool-install repo, not in
  every project repo that merely runs BMAD generation, and would re-create the invisibility;
  (c) separate `detection` entries for the two artifacts subfolders — rejected: they are
  layout details of one root, and extra markers add precedence surface for zero recognition
  gain.

## R2. Story-doc claims ride A-022-1 `taskPathPatterns`, root-anchored; selection preserves byte-identity

- **Decision**: the bmad row keeps `taskFilePatterns: [...builtInDefaults.taskFilePatterns]`
  UNCHANGED (still exactly `tasks.md`/`TASKS.md`) and adds path-scoped globs:
  `taskPathPatterns: ["bmad/**/stories/*.md", "bmad/**/story-*.md", "bmad/**/*-story*.md",
  "bmad-method/**/…(same three)", "docs/**/…(same three)", "_bmad-output/**/…(same three)"]`.
- **Rationale**: `taskPathPatterns` is the shipped path-scoped collection mechanism
  (A-022-1; `src/discovery/conventions.ts:45-46`, consumed alongside basename patterns in
  `src/discovery/discover.ts:39-46`; glob grammar `src/discovery/patterns.ts`: `**` = zero or
  more segments, `*` = one segment, case-sensitive). Root-anchoring enforces spec FR-002
  ("within recognized bmad roots") at claim time. Byte-identity for existing roots follows
  structurally from the selection rule (`src/discovery/adapter.ts:184-191`): zero detection
  matches fall back to `generic` ONLY when the basename also matches generic's effective
  patterns (`tasks.md`/`TASKS.md`) — otherwise the candidate is unclaimed (`null`, A-018-1).
  So a marker-less `docs/story-1-1.md` is claimed as a candidate, matches no enabled
  detection, fails the generic-basename test, and is OMITTED exactly as today (spec US4.2).
  A detected-bmad folder WITHOUT a `tasks.md` but with story files is the intended new bind.
- **Alternatives considered**: (a) adding `story-*.md`/`*-story*.md` to `taskFilePatterns` —
  rejected: basename claims fire anywhere in the repo and would bind story files under
  sibling-marker-only bmad detection OUTSIDE any base directory, exceeding spec scope;
  (b) deriving globs from the merged `baseDirectories` so consumer-overridden roots pick up
  story patterns automatically — rejected at row level: `taskPathPatterns` is static row
  data like spec-kitty's `"kitty-specs/*/tasks/**/*.md"`; overriding roots already implies
  overriding the row (Principle III deep-merge), and inventing dynamic glob synthesis adds a
  second pattern grammar for no shipped default; documented in contract C1.4;
  (c) a single unscoped `**/stories/*.md` — rejected: same over-claim problem as (a) for the
  `stories/` folder shape.

## R3. Feature naming: guarded `parent-or-basename` with a structural-segment pass-through

- **Decision**: extend the `parent-or-basename` rule kind with an optional
  `structuralSegments: readonly string[]` (bmad declares `["stories",
  "planning-artifacts", "implementation-artifacts"]`). Derivation walks UP from the immediate
  parent of the task file: while the candidate segment is a structural word, continue up;
  reaching a base directory (or the repo root) keeps today's basename fallback; returning a
  segment that is never a structural word. When `structuralSegments` is absent, the rule is
  the exact 0.13.x behavior.
- **Rationale**: today `parent-or-basename` (`src/discovery/conventions.ts:163-169`) answers
  the IMMEDIATE parent — `_bmad-output/implementation-artifacts/payments/stories/story-1-1.md`
  would wrongly name the feature `stories`. The guard is the established posture: 031 C1.3
  ("never a marker word") and the `archive` pass-through arm
  (`src/discovery/conventions.ts:175-189`) prove the same never-name-the-scaffold rule for
  open-spec; the spec explicitly says "mirror the dated-segment/never-'archive' rule". The
  `_bmad-output` root segment itself can never be returned: the existing `isBaseItself`
  check (conventions.ts:167) routes files whose parent IS a base to the basename fallback.
  Existing 031 probes (`tests/unit/feature-name-031-matrix.test.ts` "bmad
  (parent-or-basename) is byte-unchanged by 031": `bmad/specs/payment/tasks.md` → `payment`,
  `bmad/tasks.md` → `tasks`) contain no structural segments and stay green untouched — the
  guard cannot move them.
- **Alternatives considered**: (a) a new `featureNameRule` kind for bmad — rejected: a whole
  new kind means a new branch in the derivation switch AND a new 031-matrix exemption row;
  the guard keeps bmad recognizable as `parent-or-basename` (its documented rule in
  docs/framework-naming-conventions.md:20) while making it scaffold-aware; (b)
  `segment-under-base` (first segment under base) — rejected: under `_bmad-output/` the first
  segment IS `planning-artifacts`/`implementation-artifacts`, the exact forbidden words, and
  it would change `bmad/specs/payment/tasks.md` from `payment` to `specs` — an FR-009 break;
  (c) enumerating the full prefix grammar per layout in the contract — rejected: brittle
  against nesting depth ("a BMAD feature/project folder names the feature" is a walking rule,
  not a template).

## R4. Precedence: a bmad-scoped discovery pass demotes stories when the folder holds a tasks.md

- **Decision**: after candidate selection in discovery, a bmad-scoped grouping rule keyed on
  the derived `Feature_Name` per base tree: when the same feature folder yields BOTH a
  `tasks.md`/`TASKS.md` task document and story documents, the story documents are DEMOTED —
  they produce zero task drafts and are recorded among the feature's sibling evidence (the
  existing `DiscoveredFile.siblingDocuments` lane, `src/discovery/discover.ts:67-80`). With
  no folder `tasks.md`, story documents bind normally (US2.5).
- **Rationale**: no file-precedence mechanism exists today (selection is per-file), and the
  spec demands "no double-count" with `tasks.md` as the task document. Demotion at discovery
  (not engine): (1) keeps engine semantics untouched (Principle V — the engine sees exactly
  one task document per feature, like every existing bmad repo); (2) preserves durable
  identity byte-identity for the mixed folder — the tasks.md's drafts are the same drafts
  today's parse produces (same file, same lines, same ordinal seeds), while demoted stories
  contribute nothing, so SC-002 holds; overlapping titles inside the tasks.md itself are
  handled by the shipped 026/031 same-title qualification, unchanged; (3) demoted stories as
  sibling evidence keep the "sibling evidence" record the spec names (FR-004). Keying on the
  derived `Feature_Name` (R3) rather than raw directories makes `stories/`-subfolder and
  flat-story layouts behave identically.
- **Alternatives considered**: (a) engine-level "claim wins, sibling loses" filtering during
  unit assembly — rejected: pushes framework-specific logic past discovery into the engine
  (Principle V violation) and risks identity drift for tasks.md lines if story drafts join
  then leave the unit stream; (b) suppressing the story CLAIM when a tasks.md exists —
  rejected: claim-time code has no folder listing in scope, and an unclaimed file cannot be
  recorded as sibling evidence (FR-004 wants it recorded, not erased); (c) parsing both files
  and deduplicating by title at the engine — rejected: title-based identity is exactly what
  Principle II forbids.

## R5. Templates: BMAD-anchored path exclusions + the already-fence-aware extractor

- **Decision**: two layers. (1) Path-shaped: `bmadConventions.frameworkSpecificExclusions`
  (empty today, `src/discovery/adapters/bmad.ts:26`) gains BMAD-surface-anchored entries —
  `"_bmad/**"` (the BMAD method install/config folder with its workflow/template guidance
  trees) and `templates` subtrees ONLY under the bmad roots
  (`"bmad/**/templates/**"`, `"bmad-method/**/templates/**"`,
  `"_bmad-output/**/templates/**"`). (2) Content-shaped: NO new machinery. The extractor is
  already fence-aware (fenced `#`/`- [ ]` lines never draft — 021 C1, `src/parsing/extract.ts`
  fence tracking; 037 shape S8 pin) and placeholder-aware (`isPlaceholderSpan`,
  `src/parsing/content.ts:165-167`), so a template whose checkbox content sits only inside
  fenced examples or placeholder tokens yields ZERO drafts. The feature adds the pin that a
  claimed bmad file with zero drafts yields no feature and no task records (contract C4.3;
  fix authority: if the synthesized-rollup guard (`extract.ts` delete-if-alone) ever changes
  this, the suite fails and this feature fixes it).
- **Rationale**: exclusions are traversal-time directory skips collected ACROSS all enabled
  adapters (`src/discovery/discover.ts:59-64`, `skipByExclusion` with the 017 A-3 `**`
  grammar — kiro's path-shaped `".kiro/settings/templates/"` precedent, A-031-2). A bare
  `"templates"` entry (open-spec's shape, `open-spec.ts:29`) is a global skip and would
  change OTHER adapters' scans — an FR-009/037-C6 violation. Root-anchored entries skip only
  bmad surface. A method-distribution repo's story/plan templates then contribute neither
  records (fences/placeholders) nor features (zero-draft pin) nor phantom lanes.
- **Alternatives considered**: (a) bare `"templates"` exclusion — rejected as a global-scan
  behavior change (above); (b) a new whole-file content heuristic ("all checkboxes inside
  fences ⇒ template verdict") — rejected: redundant with the fence-aware extractor and would
  invent a second verdict channel; the zero-draft outcome is already the exclusion, and
  naming it via the declared-zero observation (R6) supplies the visibility a "template
  verdict" was meant to give; (c) excluding all of `_bmad-output/**/templates` only —
  insufficient: method-distribution repos ship templates under `_bmad/`/`bmad-method/`
  trees, not the output root.

## R6. Declared zero: additive `bmadDiscovery` report key from a discovery evidence record

- **Decision**: discovery records a `bmadEvidence` side-record (in `DiscoveryResult`): the
  BMAD marker paths seen (`_bmad/`, `bmad/` config folders; `_bmad-output/` roots) and the
  BMAD artifact paths seen under recognized roots that were excluded-as-templates or
  claimed-with-zero-drafts. When the run binds ZERO bmad task documents but the evidence
  record is non-empty, `buildSyncPlan` (stage 1 already holds the discovery result) projects
  the counted observation into the run report as a new top-level optional key
  `bmadDiscovery: { count, observations: [{ kind, seenPaths, reason }] }` — `kind` ∈
  `"markers-seen-no-artifacts" | "artifacts-seen-none-bound"`, `seenPaths` in fixed
  discovery order, `reason` a fixed enumerated string per kind. Absent-never-empty via the
  shipped conditional-spread idiom (`src/engine/report.ts:567` pattern;
  `suppressedContainers`' `rows.length > 0 ? … : {}` at report.ts:593 for the counted
  variant). Additive amendment A-039-3 to `plan-report.schema.json`, gated by
  `tests/contract/engine-plan-report-schema.test.ts`.
- **Rationale**: this is exactly the `acceptedCreateLosses` posture the spec names (A-032-1:
  "ABSENT, not empty"), and the counted/`zero is a result` census posture of
  `duplicateTitleCensus` (026 C3.1). Projecting at the single `buildReportJson` seam makes
  CLI, apply report, MCP, CI `check`, and history server identical for free (Principle V).
  Evidence capture happens where traversal already sees the paths — an excluded subtree is
  BY DEFINITION absent from claimed files, so a report-time re-scan would be the only
  alternative (rejected: a second filesystem walk breaks "bytes read exactly once" and
  nondeterminism risk).
- **Alternatives considered**: (a) a `DiscoveryDiagnostic`-style list in the discovery result
  only — rejected: spec FR-007 names the RUN REPORT, and diagnostics have no counted report
  projection; (b) a generic multi-framework `discoveryObservations` array — rejected: every
  other framework's zero parse keeps today's silence (scope: bmad only; a generic key invites
  unrequested per-framework expansion); rename-and-generalize later is schema-compatible if
  ever requested; (c) gating CI on the new key — rejected: no exit-code change; the key is
  report-only visibility (spec US3 is about maintainer triage, not enforcement).

## R7. Status markers: framework-blind completion already ships; the feature pins it

- **Decision**: no code change expected for FR-005. Pin with tests that a story file's
  `Status:` line feeds the existing 034 completion engine: recognized values map to the
  existing lane states through the default state mapping, unrecognized/ambiguous values are
  ignored (`status-line-unrecognized`; nothing invented), and checkbox-state vs. status-line
  conflicts follow the shipped precedence exactly as for `tasks.md` files.
- **Rationale**: `deriveCompletionFacts` (`src/parsing/completion.ts`) and the 024 default
  mapping are framework-blind; BMAD story vocabulary ("Status: ready-for-dev",
  "Status: done") is already handled — `done` maps via the existing six-class completion
  engine (034/A-034-0), and no default mapping exists for workflow words like
  `ready-for-dev`, which is exactly the spec's "ignore when ambiguous, never invent". The
  034 completion fixture corpus (`tests/fixtures/034-completion`) is the pattern.
- **Alternatives considered**: adding `ready-for-dev` to the default mapping — rejected:
  feature 024's exception ships only Linear's own generic default names; a BMAD workflow word
  is not platform-generic, and inventing a mapping is exactly what spec FR-005 forbids.

## R8. Byte-identity fixtures: the trio pin does not exist yet — create it, then freeze

- **Decision**: create the world fixture `tests/fixtures/engine/worlds/bmad-trio-docs/` with
  the `docs/bmad/{prd,architecture,tasks.md}` trio layout, record its discovery+plan
  baseline, and pin it with `engine-039-bmad-trio-additivity.test.ts` using the
  additivity-suite mechanism (`tests/…/report-032-additivity.test.ts` precedent). Also keep
  the 031 matrix's bmad probes untouched, and ADD forbidden-name probes for `output`,
  `planning-artifacts`, `implementation-artifacts`, `_bmad-output`, `stories` to the
  feature-name audit matrix test.
- **Rationale**: the spec calls the trio a "pinned fixture" (FR-009); audit of `main` shows
  bmad coverage exists in unit suites (`tests/unit/discovery-adapters-builtin.test.ts` etc.)
  but no engine world carries the trio layout — the pin must be created BY this feature
  before behavior changes land, so the baseline records pre-039 bytes. The audit-matrix
  FORBIDDEN-list mechanism (031) is the shipped tool for "structural words never become
  feature names" (SC-001's zero-occurrence clause).
- **Alternatives considered**: snapshotting against released 0.14.x output — rejected: the
  repo convention is in-repo baselines over the fake port; released-build drift would confound
  FR-009 with unrelated fixes.

## R9. Version posture: minor bump + amendment entry, durable-anchor-miss for stragglers

- **Decision**: CHANGELOG entry under `[Unreleased]` worded in the 0.14.0 pattern: purely
  additive for repos matching today's roots (byte-identical, fixture-proven); previously
  invisible BMAD repos gain features/tasks, and any repo that changes classification does so
  under the documented durable-anchor-miss posture (checkpoint miss → re-bootstrap;
  orphaned tracker rows surface in the unmapped-issues section). No migration flag, no
  compatibility mode, no migration config.
- **Rationale**: `docs/versioning.md` (0.x posture) permits behavior changes at minor bumps
  with a contract-amendment entry; A-031-1/A-031-4 and
  docs/framework-naming-conventions.md:73-79 provide the exact posture wording. For the
  primary population (repos that were entirely invisible) there are no prior anchors to miss —
  the posture clause matters only for the edge where a repo's story files previously resolved
  to `generic` and now re-key to `bmad` identity seeds; the amendment's migration clause says
  so explicitly.
- **Alternatives considered**: a `recognizeBmadOutput: false` opt-out — rejected by spec FR-010
  ("no migration flag") and by the 031 precedent where explicit direction shipped without one.

## R10. Test plan: FR → named suites

| Spec anchor | Suite / fixture |
|---|---|
| FR-001, US1.1/1.2 (root + subfolders, one feature per folder) | `engine-039-bmad-output-stories.test.ts` over `worlds/bmad-output-stories/` |
| FR-002 + R2 (claims root-scoped; marker-less `docs/story-*.md` unclaimed) | `discovery-bmad-039.test.ts` (unit selection matrix incl. A-018-1 null rows) |
| FR-003, SC-001 (never structural words) | `discovery-feature-name-derivation.test.ts` + audit-matrix FORBIDDEN rows |
| FR-004, SC-002 (precedence, no double-count, sibling evidence) | `engine-039-bmad-mixed-folder.test.ts` over `worlds/bmad-mixed-folder/` |
| FR-005 (status markers) | extended `engine-completion.test.ts` rows on story files |
| FR-006, SC-003 (templates → zero records, zero features) | `engine-039-bmad-templates.test.ts` over `worlds/bmad-method-templates/` |
| FR-007/008, SC-004 (declared zero, absent-never-empty) | templates suite (present row) + output-stories suite (absent pin) + `engine-plan-report-schema.test.ts` rows |
| FR-009, SC-005 (byte-identity) | `engine-039-bmad-trio-additivity.test.ts`; untouched 031 bmad probes |
| FR-010/011 | CHANGELOG + amendment-log review at PR time; quickstart Scenario E gate |
| Determinism (Principle IV) | `tests/property/bmad-output-determinism.test.ts` |
