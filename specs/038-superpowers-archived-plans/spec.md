# Feature Specification: Superpowers Adapter — Archived Plan Support

**Feature Branch**: `038-superpowers-archived-plans`

**Created**: 2026-12-31

**Status**: Draft

**Input**: User description: "038 — superpowers adapter — support ARCHIVED plans, and make
archive exclusion an observed, declared signal instead of a silent zero. The spec-superpower
adapter binds exactly one root (docs/superpowers/plans/), but the superpowers workflow
archives a completed plan by MOVING it, date-prefixed filename unchanged, to
docs/archive/plans/; a repo whose plans are all completed parses to zero features and reports
the same nothing as a repo with no plans, so 'all work archived' and 'no task structure' are
invisible. 0.14.0 solved this shape for open-spec (archived changes name their dated segment;
'archive' is never a feature name) — apply the same principle to superpowers plan archives.
Scope: recognize docs/archive/plans/ as a plan source (dated stem names the feature; date
stripped for display; 'plans'/'archive' never feature names; detection considers the archive
root so an archive-only repo is a valid superpowers repo); add spec-superpower option
archivedPlansPolicy: 'exclude' | 'include' (default 'include', 0.14.0 posture; any other
value fails at config load with a typed error and the configuration exit code, per the
headingTaskPolicy precedent); make the same filename stem under either root resolve to the
same canonical task-list identity so a live→archive move is field updates, never
orphan+duplicate (document the stable-identity inputs; simultaneous same-stem documents across
roots are disambiguated by the existing same-title qualification, ascending path order, not
dropped); under 'exclude' every archive-root plan document appears in the run report as a
counted, declared observation with filenames listed, under 'include' no such note (field
absent, never empty, per acceptedCreateLosses posture); the 0.14.0 template/placeholder
exclusion and the same-title collision census cover both roots; document the contract, the
naming-conventions table's spec-superpower row, and the CHANGELOG compatibility note
(default-policy repos with archived plans gain features/tasks on the next sync — documented
durable-anchor-miss posture where identity inputs change). Out of scope: syncing
docs/superpowers/specs/ or docs/superpowers/reports/ as task records; migration tooling;
other adapters' roots; renaming or relocating user files."

## Purpose and Scope

The `spec-superpower` adapter (feature 018) binds exactly one plan root:
`docs/superpowers/plans/`, with repo-eligibility detection matching the same directory.
The Superpowers workflow, however, archives a completed plan by **moving** it — date-prefixed
filename unchanged — to `docs/archive/plans/`. Consequence: a repo whose plans are all
completed (the normal state of a stable project) has no `docs/superpowers/plans/` directory
at all, parses to zero features, and reports the same nothing as a repo that genuinely has
no plans. "All work archived" and "no task structure" are indistinguishable in the output.

Version 0.14.0 solved exactly this shape for `open-spec`: archived changes name their DATED
segment and participate — "archive" is never a feature name. This feature applies the same
principle to superpowers plan archives: the archive root becomes a first-class plan source,
participation is controlled by a declared policy, and exclusion (when chosen) is a counted,
declared observation — never a silent zero.

**Owns**: the `spec-superpower` archive plan root (`docs/archive/plans/`), the
`archivedPlansPolicy` configuration option, the cross-root identity/move-stability rule for
this adapter, the run-report archive-exclusion observation for this adapter, and the contract
/ naming-convention / changelog documentation for all of the above.

**Consumes unchanged**: the 018 spec-superpower plan grammar (task headings, step
containment, preamble exclusion, body fidelity); the 003 adapter registry and configuration
layering; the 031 same-title qualification and duplicate-title census mechanisms; the 031
template/placeholder exclusion posture; the engine's identity, reconciliation, and
durable-anchor-miss guarantees from 008.

**Out of scope**: syncing `docs/superpowers/specs/` (design documents) or
`docs/superpowers/reports/` (test reports) as task records — plans are the task-record root;
any migration tooling to pre-seed trackers; renaming or relocating files on the user's
behalf; changes to any other adapter's roots.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Completed plans still sync: the archive root is a plan source (Priority: P1)

A team syncing a mature Superpowers repo — sixteen completed plan documents, all moved to
`docs/archive/plans/`, no `docs/superpowers/plans/` directory at all — gets its completed
features and tasks synced. Today their tracker silently stays empty. After this feature, an
archive-only repo is a valid, parseable superpowers repo: each dated plan document yields one
feature named from the date-stripped filename stem, with its `Task N:` headings becoming
tasks carrying checkboxes exactly as live-plan tasks do. The words "plans" and "archive"
never become feature names.

**Why this priority**: this is the reported defect — a stable project's entire task history
invisible to the sync. Everything else in this feature refines or guards this behavior.

**Independent Test**: a fixture repo containing only `docs/archive/plans/` with date-prefixed
plan files (each with `Task N:` headings) plans under default configuration to one feature per
document, named from the date-stripped stem, with task counts and checkbox states matching the
documents; zero features named "plans" or "archive".

**Acceptance Scenarios**:

1. **Given** a repo whose only plan content is `docs/archive/plans/2026-11-09-auth.md` with
   three `Task N:` headings, **When** discovery and parsing run with default configuration,
   **Then** the repo is eligible as a `spec-superpower` repo and yields exactly one feature
   named `auth` with three tasks whose checkbox states mirror the document.
2. **Given** the same archive-only repo, **When** the plan is inspected, **Then** no feature
   is named `plans`, `archive`, or any other directory word.
3. **Given** a plan document with a date-prefixed filename under the archive root, **When** it
   parses, **Then** the display name strips the date prefix exactly as for the live root, and
   the dated stem remains the distinguishing identity behind that name.
4. **Given** a repo with plan documents under BOTH `docs/superpowers/plans/` and
   `docs/archive/plans/`, **When** a sync plans with defaults, **Then** documents from both
   roots contribute features and tasks in the same run.
5. **Given** a repo with neither root present, **When** discovery runs, **Then** the adapter
   claims nothing and the repo still parses to zero superpowers features — unchanged behavior.

---

### User Story 2 - Completing a plan (moving it) never re-keys identity (Priority: P1)

A plan document that moves from the live root to the archive root on completion does NOT
change feature identity: the sync updates the existing tracker rows instead of orphaning them
and re-creating duplicates. The same filename stem under either recognized root resolves to
the same canonical task-list identity, so a live→archive move turns into field updates on
existing rows — zero creates, zero deletes, on that identity.

**Why this priority**: durable identity is a constitution principle; without this guarantee
US1's value arrives wrapped in a data-loss event (orphaned rows plus duplicate issues) for
every repo that has ever archived a plan.

**Independent Test**: sync a repo with one live plan; move the file to the archive root
(byte-identical content); re-sync; assert the run is an update run — the previously created
tracker rows are updated, and zero features are created or deleted on that identity.

**Acceptance Scenarios**:

1. **Given** the same file content served from `docs/superpowers/plans/<stem>.md` and from
   `docs/archive/plans/<stem>.md`, **When** each is parsed, **Then** both yield the SAME
   canonical task-list identity (identity inputs documented in the adapter contract).
2. **Given** a synced repo whose live plan file is then moved (renamed/moved, filename stem
   unchanged) into the archive root, **When** the sync re-runs, **Then** the run reports zero
   feature creates and zero feature deletes on that identity, and field updates proceed as
   content dictates.
3. **Given** a stem that appears in BOTH roots simultaneously (two distinct documents sharing
   one dated stem), **When** both parse, **Then** BOTH documents are kept and the existing
   same-title qualification mechanism disambiguates them (ascending path order), exactly as it
   does within one feature today — neither document is dropped.
4. **Given** two same-stem documents across the two roots, **When** one is deleted so the stem
   exists in only one root, **When** the sync re-runs, **Then** the surviving document carries
   the unqualified identity of its stem.

---

### User Story 3 - Exclusion is a declared observation, never a silent zero (Priority: P2)

A maintainer reading a run report can tell "archived plans were excluded" apart from
"no plans exist": under `archivedPlansPolicy: "exclude"` the report carries a counted,
declared observation naming the excluded files; under the default `"include"` there is no such
note. An empty tracker result never hides the reason behind it.

**Why this priority**: the honesty requirement of the feature — even teams that deliberately
keep archives out of the tracker deserve a report that explains its own zeros. It refines
US1/US2 rather than enabling them.

**Independent Test**: the same archive fixture run under both policies: "exclude" yields zero
archived features AND an observation counting and naming every excluded file; "include" yields
the features and NO observation field at all (absent, never empty).

**Acceptance Scenarios**:

1. **Given** an archive root containing three plan documents and `archivedPlansPolicy:
   "exclude"`, **When** a sync plans, **Then** zero features come from the archive AND the run
   report carries an adapter/discovery observation stating that 3 archived plans were excluded
   by `archivedPlansPolicy` and listing the three filenames.
2. **Given** the same fixture with the default `archivedPlansPolicy: "include"`, **When** a
   sync plans, **Then** the three features appear and the report contains NO archive-exclusion
   observation — the field is absent, not empty (consistent with the acceptedCreateLosses
   posture: absence means absence).
3. **Given** a repo with no plan files in either root (and no archive exclusion in force),
   **When** a sync plans, **Then** zero features are reported with NO exclusion observation —
   the "all work archived" and "no task structure" zero-signal states remain distinguishable.
4. **Given** `archivedPlansPolicy: "exclude"` and an empty (or absent) archive root, **When** a
   sync plans, **Then** the observation is absent — there is nothing to say.

---

### User Story 4 - A mis-set policy refuses loudly at config load (Priority: P3)

Operators get the same strict validation as every other behavior-shaping option: any value
other than `"exclude"` or `"include"` — including `null`, `true`, or `"legacy"` — fails at
configuration load with a typed error and the existing configuration exit code, matching the
`headingTaskPolicy` precedent. No silent fallback to a default.

**Why this priority**: small, well-precedented guardrail; it protects US1–US3 but delivers no
standalone value beyond configuration hygiene.

**Independent Test**: load a configuration for the `spec-superpower` adapter with each invalid
value (`null`, `true`, `"legacy"`, `""`); each is refused with the typed configuration error
and the configuration exit code; `"include"`, `"exclude"`, and omission (→ default
`"include"`) all load.

**Acceptance Scenarios**:

1. **Given** `adapters["spec-superpower"].archivedPlansPolicy: "legacy"`, **When**
   configuration loads, **Then** loading fails with a typed configuration error and the run
   exits with the existing configuration exit code — nothing parses, nothing syncs.
2. **Given** the option omitted entirely, **When** configuration loads, **Then** the effective
   policy is `"include"` with no diagnostic.

---

### Edge Cases

- **Stem present in both roots simultaneously**: both documents are kept and title-qualified
  (US2 scenario 3); identity of the bare stem belongs to the first by ascending path order,
  the same rule the 031 qualification mechanism already applies.
- **Archive directory exists but contains no plan files**: zero features, zero observation —
  identical to a repo with no archive at all.
- **Non-plan siblings under the archive area** (e.g. `docs/archive/specs/`,
  `docs/archive/reports/`, or files not matching the dated plan filename pattern): never
  claimed; the archive ROOT is `docs/archive/plans/` specifically, not `docs/archive/`.
- **Undated filename under the archive root**: outside the adapter's claim rule exactly as
  under the live root today; existing fallback behavior applies unchanged.
- **Template/placeholder documents under the archive root**: excluded exactly as under the
  live root by the 0.14.0 built-in template/placeholder exclusion — an excluded template never
  counts toward the archive-exclusion observation either (it was never an "archived plan").
- **A previously synced plan is archived while the policy is `"exclude"`**: the document stops
  contributing; its tracker rows follow the existing removal/orphan posture for vanished tasks
  unchanged, and the exclusion observation is what makes the report self-explanatory (see
  Assumptions).
- **Consumer overrides**: existing adapter root/enablement overrides keep working alongside
  the archive root; disabling the adapter entirely removes both roots and both detection
  prefixes, as today.
- **Duplicate-title collision census**: covers both roots together — the census is one census
  per feature across the union, not two independent censuses.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The `spec-superpower` adapter MUST recognize `docs/archive/plans/` as a plan
  root alongside `docs/superpowers/plans/`, claiming documents that match the same dated
  plan filename rule the live root uses.
- **FR-002**: Repo eligibility (detection) MUST consider both roots, so a repo containing
  only the archive root is a valid, parseable `spec-superpower` repo; a repo containing
  neither root remains unclaimed by this adapter.
- **FR-003**: Feature naming MUST follow the 0.14.0 open-spec principle: the dated filename
  stem names the feature; the date prefix is stripped for the display name; the dated stem is
  retained as the distinguishing identity; and the words `plans` and `archive` NEVER become
  feature names.
- **FR-004**: Documents from the archive root MUST yield tasks, steps, checkbox states, and
  body content exactly as live-root documents do — one shared grammar, no archive-specific
  task semantics.
- **FR-005**: The adapter MUST gain the configuration option
  `adapters["spec-superpower"].archivedPlansPolicy` with values `"exclude" | "include"`,
  default `"include"`, following the 0.14.0 precedent (behavior-shaping default shipped in a
  minor, documented durable-anchor-miss posture, no migration flag).
- **FR-006**: Any value other than the two declared values — including `null`, `true`,
  `"legacy"`, and the empty string — MUST fail at configuration load with a typed
  configuration error and the existing configuration exit code, matching the
  `headingTaskPolicy` precedent.
- **FR-007**: The SAME filename stem under the live root and the archive root MUST resolve to
  the SAME canonical task-list identity (identity derived from the stem, directory-independent
  across the two recognized roots); the resulting stable-identity inputs MUST be documented in
  the adapter contract.
- **FR-008**: A live→archive move of a synced plan document MUST produce an update run on the
  existing identity — zero feature creates and zero feature deletes attributed to the move.
- **FR-009**: If one stem exists in both roots simultaneously, BOTH documents MUST
  participate, disambiguated by the existing same-title qualification mechanism (ascending
  path order) — neither document is dropped.
- **FR-010**: Under `archivedPlansPolicy: "exclude"`, every plan document observed under the
  archive root MUST appear in the run report as a counted, declared adapter/discovery
  observation ("N archived plans excluded by archivedPlansPolicy") with the filenames listed;
  no archive feature or task may reach the plan without being counted there.
- **FR-011**: Under `"include"`, no archive-exclusion observation may be present; and whenever
  no archive document was observed, the observation MUST be absent — never present-but-empty
  (the acceptedCreateLosses absence posture: absence means absence).
- **FR-012**: The built-in template/placeholder exclusion MUST apply under the archive root
  exactly as under the live root, and template/placeholder documents MUST NOT be counted in
  the archive-exclusion observation.
- **FR-013**: The same-title collision census MUST cover both roots together for this adapter.
- **FR-014**: The adapter contract MUST document the archive root, the option, the identity
  rule with its stable-identity inputs, and the move-stability guarantee; the framework
  naming-conventions table's `spec-superpower` row MUST gain the archive-segment entry; and
  the CHANGELOG MUST record the feature with its compatibility note (repos with archived
  plans will, under the default, gain features/tasks on the next sync — documented
  durable-anchor-miss posture applies for repos whose identity inputs change).
- **FR-015**: Behavior for repos with no archive content (absent or empty archive root) MUST
  be identical to today's behavior — no new observations, no changed plans, no changed
  identities (zero-regression guard).

### Key Entities

- **Archived plan document**: a completed Superpowers plan moved to `docs/archive/plans/`,
  date-prefixed filename unchanged; same document shape as a live plan, one distinct source
  location.
- **Archive-exclusion observation**: a counted, declared run-report record — count plus
  filenames — present only when documents were actually excluded by policy; absent otherwise.
- **`archivedPlansPolicy`**: the per-adapter configuration choice (`"exclude" | "include"`)
  governing whether archive-root documents participate.
- **Canonical task-list identity**: the stable identity of a plan document's task list,
  derived from the dated filename stem and shared across the two recognized roots — the
  mechanism that makes moves updates rather than recreate-and-orphan events.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A repo containing only `docs/archive/plans/` with N dated plan documents yields,
  under the default policy, exactly N features named from the date-stripped stems — zero
  features named "plans" or "archive" — with task counts and checkbox states matching the
  documents.
- **SC-002**: A live→archive move of a synced plan document re-syncs with 0 feature creates
  and 0 feature deletes on that document's identity; only field updates occur.
- **SC-003**: Under `"exclude"`, a run over an archive with N documents reports an observation
  whose count equals N and whose filename list matches the archive contents exactly; under
  `"include"`, the observation is absent in 100% of runs; when nothing was excluded, the
  observation is absent — never empty.
- **SC-004**: 100% of configurations carrying an invalid `archivedPlansPolicy` value are
  refused at load with the configuration exit code; zero invalid values silently fall back to
  a default.
- **SC-005**: Repos with no archive content plan byte-identically before and after this
  feature (plans, identities, and reports unchanged) — the feature is invisible to live-only
  and planless repos.

## Assumptions

- The archive root is a built-in default (`docs/archive/plans/`) mirroring the live root's
  built-in default; custom locations remain reachable through the existing adapter
  root/override surface, and this feature adds no NEW root-location option beyond
  `archivedPlansPolicy`.
- When a previously synced plan is archived while the policy is `"exclude"`, its disappearance
  from the parse set is handled by the engine's existing removal/orphan posture for vanished
  tasks — unchanged by this feature; the exclusion observation exists precisely so that report
  remains self-explanatory.
- "Dated filename stem" means the same stem the live root already uses for feature naming and
  identity (feature 018's `identityFileScope` rule); the archive rule extends its domain, it
  does not redefine it.
- The two recognized roots are exactly `docs/superpowers/plans/` and `docs/archive/plans/`;
  other subpaths of `docs/` (including `docs/superpowers/specs/` and
  `docs/superpowers/reports/`) remain out of scope, as do other adapters' roots.
- Depth semantics for the archive root mirror the live root's existing "at any depth" root
  matching; no separate depth rule is introduced.
- Detection remains path-based (directory presence), consistent with the adapter's current
  path-only detection — no new marker files are consulted.
