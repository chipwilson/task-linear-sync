# Feature Specification: Feature-Scoped Task-List Naming

**Feature Branch**: `031-feature-scope-task-naming`

**Created**: 2026-12-29

**Status**: Draft

**Input**: User description: "Feature-Scope Task-List Naming (release 0.14.0). Make feature-folder identity authoritative for frameworks that use generic task-list headings, so discovered tasks never collide. Background: Kiro/cc-sdd and OpenSpec both title every feature's task file with a generic heading ('# Implementation Plan', '# Tasks', '## N. Implementation Tasks') and identify the feature solely by its folder (.kiro/specs/<feature>/, openspec/changes/<change-id>/, including dated archive subfolders). Because the library ingests these headings as tasks and — for the open-spec adapter — derives featureName from the FIRST path marker ('openspec' → 'changes' for every change), thousands of tasks collapse into one feature with ~30 duplicate titles. On a live tracker this trips the duplicate-hazard dispatch gate (38 multi-carrier containments observed in one morning on an OpenSpec-derived project; one sync produced a 124-item diff from title mis-pairing alone) and generates placeholder issues from template files."

## Clarifications

### Session 2026-12-29

- Q: Which durable-identity posture makes the upgrade uuid-anchored, given `Feature_Name` participates in the `Stable_UUID` seed (so the corrected derivation re-keys every affected task's stable UUID)? → A: Superseded by direction (2026-12-29): **all requirements to migrate legacy data or support the legacy approach to issue titling are removed.** No migration tooling, no `legacy` policy escape hatch, and no byte-for-byte 0.13.x compatibility pins are in scope; the engine's existing durable-anchor-miss posture applies to previously synced trackers, and operator remediation of pre-0.14.0 projects is out of scope.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Every OpenSpec change is its own feature (Priority: P1)

An operator points the tool at an OpenSpec repository whose changes live under
`openspec/changes/<change-id>/` (plus the archive layout
`openspec/changes/archive/<dated-id>/` for completed changes). Today the feature-name
derivation stops at the FIRST path marker it recognizes (`openspec`), so every change
reports the same feature name — the literal word "changes" — and every change's tasks
collapse into one feature whose issues all carry generic titles ("Implementation Plan",
"Implementation Tasks"). On a live tracker this produced 38 multi-carrier dispatch-gate
containments in one morning and a 124-item diff from title mis-pairing alone.

With this feature the feature identity is the change folder itself: the derivation picks
the DEEPEST/most-specific recognized marker (`changes/` or `specs/`, not the repository
`openspec/` root) and takes the segment after it. `openspec/changes/add-init-command/…`
yields feature `add-init-command`; an archived
`openspec/changes/archive/2026-11-30-add-init-command/…` yields the dated change id. Each
change is one feature, its titles are separated by the existing `<Feature_Name>: `
decoration (026), and the duplicate-title pollution that tripped the dispatch gate is gone.

**Why this priority**: This is the reported live incident — without it, OpenSpec-derived
projects are unusable (one megafeature, ~30 duplicate titles per project, constant gate
containments and mis-paired diffs). It delivers standalone value: correct feature
grouping and title separation with zero configuration.

**Independent Test**: Point discovery + plan at a hermetic fixture reproducing the
OpenSpec live+archive layout (12+ changes, dated archive folders, one template directory)
with no consumer overrides; assert one derived feature per change directory, zero
duplicate normalized titles at project scope, and zero template-derived rows.

**Acceptance Scenarios**:

1. **Given** a task file `openspec/changes/add-init-command/tasks.md`, **When** discovery
   derives the feature name, **Then** the feature name is `add-init-command` — never the
   literal `changes` or `openspec`.
2. **Given** an archived change `openspec/changes/archive/2026-11-30-rename-api/tasks.md`,
   **When** discovery derives the feature name, **Then** the feature identity is the dated
   change id `2026-11-30-rename-api`, and any date-stripped display form of it remains
   unique against every other change in the same repository.
3. **Given** a repository whose changes were archived under two dates with the same name
   (`archive/2026-01-01-flush/` and `archive/2026-02-02-flush/`), **When** both are
   discovered, **Then** they are two distinct features and neither's tasks are merged into
   the other.
4. **Given** a `docs/changes/migrate/tasks.md` path (marker `changes/` without an
   `openspec/` root), **When** discovery runs, **Then** the feature name is `migrate` — the
   deepest recognized marker still wins.
5. **Given** the OpenSpec acceptance corpus (112 changes, live + archived), **When** a
   fresh bootstrap plan runs with default configuration, **Then** 112 distinct change
   features are derived and a fresh apply produces zero multi-carrier dispatch-gate
   containments.

---

### User Story 2 - Structural headings are containers, not siblings (Priority: P2)

A Kiro/cc-sdd or OpenSpec operator opens their project board. Every feature's task file
is titled with the same generic headings (`# Implementation Plan`, `# Tasks`,
`## N. Implementation Tasks`), and today those headings are ingested as ordinary sibling
tasks — the tracker fills up with look-alike "Implementation Plan" issues that carry no
feature context, and genuine checkbox items compete with structural noise.

With this feature the issue tree mirrors the document's structure: each feature's task
list gets exactly ONE rollup issue titled with the feature name and the list heading (for
example `add-init-command: Implementation Plan`, composing with the 026 decoration),
group headings (`## 1. Database changes`) become the parent level of the issue tree (or,
in the metadata variant, task metadata on the leaves rather than issues), and only
checkbox items are leaf tasks. The behavior is governed by a new configuration policy
with two values — the container form (the built-in 0.14.0 default) and a structure form
that keeps group headings out of the tracker as leaf metadata instead. The 0.13.x
heading-as-ordinary-task treatment is replaced outright; no compatibility mode is offered
(direction recorded 2026-12-29).

**Why this priority**: With US1 alone the duplicate titles are separated but structural
headings still create ordinary issues; this story removes the residual pollution and
gives boards a readable feature → group → task tree. It is independently valuable.

**Independent Test**: Parse one cc-sdd task file and one OpenSpec change task file under
each policy value; assert exactly one rollup issue per feature task list, zero structural
headings among leaf tasks, group-container treatment per policy, and zero changes on a
second apply over unchanged inputs.

**Acceptance Scenarios**:

1. **Given** a Kiro feature `auth` whose `tasks.md` opens with `# Implementation Plan` and
   contains `## 1. Database changes` with checkbox items, **When** a plan runs under the
   default policy, **Then** the feature's task list contributes exactly one rollup issue
   (titled `auth: Implementation Plan` under the default 026 preset), `1. Database
   changes` is its parent-level grouping, and only checkbox items are leaf tasks.
2. **Given** the same file under the structure policy, **When** a plan runs, **Then**
   group headings appear as task metadata on the leaf tasks rather than as issues of their
   own, and no structural heading appears among the tracker's ordinary tasks.
3. **Given** a workspace synced under one policy value, **When** the operator switches to
   the other value and applies, **Then** affected tasks receive at most one reconciling
   update each, and a further run over unchanged inputs reports zero changes.
4. **Given** any policy value and any adapter, **When** checkbox lines are parsed,
   **Then** the checkbox grammar and its behavior are exactly as before this feature
   (this feature changes heading treatment only).

---

### User Story 3 - Template and placeholder hygiene out of the box (Priority: P3)

An operator adopts the tool on an OpenSpec repository whose schemas carry template task
files (`.../templates/...`) and on a cc-sdd repository whose `.kiro/settings/templates/`
holds scaffold files containing placeholder rows such as `<!-- Task Group Name -->`.
Because template files match the task-file patterns, placeholder issues get created on
the real tracker from files that are scaffolds, not plans.

With this feature the two template locations are built-in discovery exclusions for their
adapters (all-task-file glob `**/templates/**` for open-spec; `.kiro/settings/templates/**`
for kiro), merged additively with whatever directories the consumer configures, and
placeholder-only rows (an HTML comment placeholder carrying no checkbox text) never
become tasks under any adapter — zero placeholder issues, ever.

**Why this priority**: The incident census also counted tracker rows minted from template
files. It is lower-blast-radius than US1/US2 (excludable today by hand) but is pure
out-of-the-box value and prevents a whole class of junk issues.

**Independent Test**: Place `tasks.md` files inside an open-spec `templates/` directory,
inside `.kiro/settings/templates/`, and inside a consumer-configured skip directory; run
discovery and plan; assert zero tasks from the first two even with no consumer
configuration, the third skipped as before, and that a checkbox-free file containing only
`<!-- Task Group Name -->` style comment lines yields zero tasks and zero issues.

**Acceptance Scenarios**:

1. **Given** an OpenSpec repository containing `openspec/schemas/default/templates/tasks.md`
   and no consumer configuration, **When** discovery runs, **Then** zero tasks are
   discovered beneath any `templates/` directory on the open-spec adapter, while the
   live+archive changes are discovered normally.
2. **Given** a cc-sdd repository containing `.kiro/settings/templates/specs/auth/tasks.md`,
   **When** discovery runs with default configuration, **Then** zero tasks are discovered
   beneath `.kiro/settings/templates/`, and `.kiro/specs/**` is unaffected.
3. **Given** a consumer that configures its own `skipDirectories`, **When** discovery
   runs, **Then** the built-in template exclusions AND the consumer's entries are both in
   effect (built-ins are never silently lost by consumer configuration).
4. **Given** a task file whose only content is placeholder comments such as
   `<!-- Task Group Name -->`, **When** any adapter's plan runs under any policy,
   **Then** it yields zero tasks and the apply creates zero issues from it.

---

### Edge Cases

- **Marker at the end of a path** (`openspec/changes/` with no segment below it, or a task
  file sitting directly at `openspec/`): no feature segment exists → no derived feature
  name → no prefix (existing 026 posture), never the literal marker word as a feature name.
- **Archive display collision**: two changes whose date-stripped display names would be
  identical keep distinct derived identities (the dated form) and distinct decorated
  titles; date-stripped display names are used only while injective.
- **Repository without an `openspec/` root** (bare `changes/x/tasks.md`): deepest-marker
  derivation applies unchanged; the open-spec adapter's detection posture decides whether
  the file belongs to it at all.
- **Nested task files deeper than one segment below the marker**
  (`openspec/changes/add-init-command/sub/tasks.md`): the feature identity stays the change
  folder (`add-init-command`), not the inner `sub` directory — folder-as-identity.
- **A heading that is genuinely a task** under a framework's own convention: the
  container treatment applies uniformly to the frameworks identified by the audit
  (kiro/cc-sdd, open-spec); the naming-convention table documents which frameworks carry
  structural headings at all, and no per-heading carve-out mechanism is added.
- **Feature with no group headings** (flat checkbox list under the list title): the single
  rollup issue plus leaf tasks; no empty group levels are invented.
- **Task file with no list-title heading** (starts directly with groups or checkboxes):
  the rollup is still created for the feature task list, titled from the feature identity
  with the generic label; no task file in a discovered feature folder is left without its
  rollup.
- **More than one task file in one change folder** (e.g. `tasks.md` and `follow-ups.md`):
  both belong to the same change feature; the one-rollup rule scopes per feature task list
  so titles remain unique via the 026 decoration plus file-derived title text.
- **Rollup/group container depth vs the depth-fold budget (020)**: container levels
  introduced by the policy MUST NOT change which checkbox leaves are discovered, between
  policy values or against the checkbox content of the same file; how the depth budget
  accounts for the new container levels is a plan-time decision recorded in the docs.
- **Duplicated checkbox text inside one feature** (genuine intra-feature repeats): allowed
  — the feature-prefix decoration already separates them from other features' repeats, and
  the duplicate-title census counts only cross-feature project-scope collisions.
- **Adoption on a previously synced tracker**: the task's durable identity includes the
  derived feature identity, so tasks whose feature derivation changes re-key their stable
  UUIDs; those rows fall under the engine's existing durable-anchor-miss posture
  (re-bootstrap / unmapped-issue reporting) — no migration or compatibility mechanism is
  provided by this feature (out of scope per the 2026-12-29 direction).
- **Consumer override `featureNameOverride`** (programmatic): continues to win over the
  rule, unchanged.
- **Screening**: derived feature names and decorated/rollup titles pass the existing
  security screener like any propagated text; a blocked finding aborts that content only.
- **Read-only surfaces**: plan/check/report show exactly the titles the apply would write,
  including rollups and the duplicate-title census, with zero mutations (existing
  principle restated).

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The open-spec feature-name derivation MUST select the segment after the
  DEEPEST/most-specific recognized path marker (`changes/`, `specs/`) rather than the
  first-recognized marker (`openspec/`), so `openspec/changes/<change-id>/…` derives
  feature `<change-id>` and no derived feature name is ever one of the literal marker
  words.
- **FR-002**: For the archive layout `openspec/changes/archive/<dated-id>/`, the System
  MUST derive the dated change id as the feature identity; a date-stripped display form
  (per the existing 018 date-stripping rule) MAY be used for display names only while it
  stays injective against every other change identity in the same repository.
- **FR-003**: The System MUST audit every built-in adapter's feature-identity derivation
  for the same class of defect (a generic marker/framework word or a stray inner directory
  reported instead of the feature folder that the layout provides) and MUST correct or
  explicitly exempt each case; exemptions carry a recorded rationale (e.g. the spec-kit
  immediate-parent and spec-kitty first-segment-under-base rules are intentional per
  022 A-022-1 R3). No framework directory-name literal may be derivable as a feature name.
- **FR-004**: For frameworks whose task files carry generic structural headings
  (kiro/cc-sdd, open-spec), the System MUST treat the task file's list-title heading and
  group headings as containers, not ordinary sibling tasks: each feature task list yields
  exactly ONE rollup issue titled with the feature name and the list heading (e.g.
  `add-init-command: Implementation Plan`), group headings form the parent level of the
  issue tree, and only checkbox items are leaf tasks.
- **FR-005**: The System MUST expose the heading treatment as a configuration policy with
  two values (`container | structure`), the container form as the built-in 0.14.0 default,
  overridable through the established precedence (built-in default → config file →
  programmatic overrides); `structure` records group headings as task metadata instead of
  parent issues. The 0.13.x heading-as-ordinary-task treatment is replaced outright: the
  policy MUST NOT offer a legacy compatibility value and the System MUST NOT pin
  byte-for-byte reproduction of 0.13.x title output (scope removed 2026-12-29).
- **FR-006**: The policy MUST NOT alter the checkbox grammar, checkbox parsing, or the set
  of checkbox leaf tasks discovered for any input, under any policy value.
- **FR-007**: The 026 feature-prefix title-decoration semantics MUST remain unchanged and
  compose on top of the corrected derivation: decorated leaf and rollup titles carry the
  `<Feature_Name>: ` decoration exactly once, strip-on-render still yields
  prefix-free files, and the round-trip stability property is preserved.
- **FR-008**: The built-in discovery defaults MUST exclude template task files out of the
  box: all task files beneath any `templates/` directory on the open-spec adapter, and
  task files beneath `.kiro/settings/templates/**` on the kiro adapter; consumer
  `skipDirectories` configuration MUST continue to take effect alongside the built-ins.
- **FR-009**: The System MUST never create a task or issue from placeholder-only content —
  a line or file consisting solely of comment placeholders such as
  `<!-- Task Group Name -->` yields no task row, under any adapter and policy.
- **FR-010**: The plan review report MUST surface a duplicate-title census at project
  scope — normalized issue titles occurring more than once within a project, counted per
  project — so cross-feature duplicate-title pollution is visible to a reviewer without
  manual title inspection.
- **FR-011**: Read-only surfaces (inventory, discover-metadata, plan, check, report,
  read-only MCP tools, CI enforcement) MUST present exactly the corrected titles, feature
  grouping, rollups, and census that a subsequent apply would produce, with zero
  mutations.
- **FR-012**: The System MUST ship documentation for 0.14.0 in the same change
  (documentation duty) consisting of: (a) a per-framework naming-convention table stating
  the folder-as-identity rule for kiro, open-spec, spec-kit, bmad, spec-kitty, and
  spec-superpower; (b) the configuration reference and release notes describing the new
  heading policy, its default, and the derivation correction, explicitly declaring the
  changed default a breaking behavior change with no automatic migration and no
  compatibility mode provided.
- **FR-013**: Every acceptance criterion in this specification MUST be enforced by
  automated tests, including hermetic fixture reproductions of both acceptance
  repositories (the live revisions named in SC-001/SC-002 serve as the acceptance corpus;
  test fixtures remain hand-authored and placeholder-only, never upstream clones),
  template-exclusion and placeholder-zero tests, policy-convergence tests, and
  rollup/decorated-title pins through the engine surfaces.

### Key Entities

- **Feature_Identity**: The folder-derived name of the feature a task file belongs to —
  for open-spec the change-directory segment after the deepest recognized marker (dated
  for archives), for kiro/spec-kit the feature folder beneath the framework base, and per
  the naming-convention table for the remaining frameworks. Inputs both the presentation
  title decoration and the durable-identity seed.
- **Heading_Task_Policy**: The configured container/structure treatment of task-file
  list-title and group headings; workspace-wide; no legacy value.
- **Rollup_Issue**: The single per-feature-task-list parent issue titled with the feature
  name and list heading; the root of the feature's issue subtree.
- **Group_Container**: A structural group heading — parent level of the issue tree under
  `container`, leaf metadata under `structure`; never an ordinary task.
- **Duplicate_Title_Census**: The per-project count of normalized issue titles occurring
  more than once at project scope, reported in the plan review report.
- **Template_Exclude**: A built-in per-adapter discovery exclusion for template task
  files, merged additively with consumer skip entries.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A fresh bootstrap plan of the OpenSpec acceptance corpus at revision
  `ea635dd255f8686dcf48626bbcbe0e3fd59b6067` (112 changes, live + archived) derives exactly
  112 change-scoped features, 0 tasks discovered beneath `templates/` directories, and 0
  placeholder-derived rows, and a fresh apply yields 0 duplicate normalized issue titles
  at project scope (excluding genuine intra-feature repeats) and 0 multi-carrier
  dispatch-gate refusals.
- **SC-002**: A fresh bootstrap plan + apply of the cc-sdd acceptance corpus at revision
  `e2a0c671aef37a482404905b409ab5c27092b25b` yields 0 multi-carrier dispatch-gate
  refusals, 0 duplicate titles at project scope, exactly one rollup issue per feature
  task list, and 0 issues from `.kiro/settings/templates/**`.
- **SC-003**: Two consecutive applies over unchanged inputs converge immediately on both
  corpora: the second apply performs 0 creates, 0 updates, and 0 containments under each
  policy value — no progressive prefixing, no oscillation.
- **SC-004**: The plan review report's duplicate-title census shows 0 cross-feature
  duplicate titles per project on both corpora, and correctly counts seeded duplicates in
  a fixture that intentionally contains them — reviewers can validate the fix from the
  report alone.
- **SC-005**: On the previously-polluted live scenario class (100+ change repositories
  bootstrapped fresh on 0.14.0), duplicate-hazard gate activity attributable to derived-
  feature pollution drops from the observed 38 containments/morning to 0, and
  title-mis-pairing diff inflation (the 124-item diff) does not recur on re-runs.

## Assumptions

- The container form is the built-in 0.14.0 heading-policy default; `structure` is the
  metadata-only variant. The single rollup issue per feature task list exists under both
  values (the description states the rollup unconditionally; the container/structure
  choice governs group-heading treatment only). Final value names are set at planning.
- Scope removed by direction (2026-12-29): no migration of legacy/0.13.x data and no
  legacy compatibility for heading-derived issue titling. `headingTaskPolicy` therefore
  ships `container | structure` only — no `legacy` value — and no success criterion pins
  byte-for-byte reproduction of the 0.13.x parse/title output.
- Consequence accepted under that direction: because the derived feature identity
  participates in the task durable-identity seed, adopting 0.14.0 on a previously synced
  tracker re-keys the stable UUIDs of derivation-affected tasks; those rows land under the
  engine's existing durable-anchor-miss posture (re-bootstrap / unmapped-issue reporting),
  and operator remediation of pre-0.14.0 trackers is out of scope for this feature.
- The policy is workspace-wide (one value per run), mirroring the 026 title-preset shape;
  per-framework or per-path policy granularity is out of scope.
- "Project scope" for the duplicate-title census means per team+project container, matching
  the dispatch gate's own carrier scope (029/030 posture).
- The acceptance-corpus revisions are verified against hermetic, hand-authored fixture
  reproductions in the test suite; the live revisions are the release-acceptance corpus,
  consistent with the 025 precedent (fleet-reported repos as acceptance identities, no
  upstream clones in CI).
- Genuine intra-feature duplicate checkbox texts remain allowed; only cross-feature,
  project-scope collisions are the pollution this feature eliminates, and 026 decoration is
  the separator.
- Spec-kit re-keying, Linear API surface changes, and dispatch-gate containment changes
  are explicit non-goals; this feature removes the inputs that trip the gate.
- Date-stripped display names follow the existing 018 rule and are a display concern; the
  dated archive segment is the identity, keeping injection per change directory.
