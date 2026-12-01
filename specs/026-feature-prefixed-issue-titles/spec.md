# Feature Specification: Default-On `<Feature_Name>:` Issue Title with Configurable Title Preset

**Feature Branch**: `026-feature-prefixed-issue-titles`

**Created**: 2026-11-30

**Status**: Draft

**Input**: User description: "Let's focus on what you said about the configuration or implementation for <Feature_Name>: title prefix applied to issue titles. For any SDD process where a <Feature_Name> is the immediate parent directory name of a task file beneath a configured Specs_Base_Directory, the default Linear issue title should include the <Feature_Name>: prefix by default, but I am not seeing that in the integration tests. Determine the fix for this, and make the new issue title configurable in a manner that supports the current title as a configuration, the new title as a different configuration, and the new <Feature_Name>: prefix as the default configuration. For any SDD process where a <Feature_Name> is the immediate parent directory name of a task file"

## Clarifications

### Session 2026-11-30

- Q: When a task file moves between feature folders, should the tool update the existing issue title to the new feature prefix? → A: Yes — on a feature change the issue title refreshes exactly once to the new `<Feature_Name>: ` form (enough state is recorded to detect the change), then converges on subsequent runs.
- Q: Does the default prefix apply only to tasks whose feature name is the immediate parent directory, or to any derived feature name? → A: Any successfully derived `Feature_Name` qualifies, however the adapter derived it; parent-directory layouts are the primary beneficiaries but are not a restriction.
- Q: Should prefix-driven title updates (upgrade, preset flip, feature move) carry a distinct plan/report reason label? → A: Yes — a distinct machine reason label, separate from the ordinary title-text-changed reason, on every reporting surface.
- Q: What happens if the feature prefix pushes a title beyond the tracker's maximum title length? → A: No special behavior — existing per-task write-failure reporting applies; this feature introduces no new local length limit (documented as an edge).
- Q: Is the title preset workspace-wide or settable per team/path? → A: Workspace-wide only — one preset per run, matching the existing workspace-wide title configuration knobs.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Feature-prefixed issue titles by default (Priority: P1)

An operator points the tool at a repository whose specifications follow a common
spec-driven-development layout — a feature folder named after the feature (for example
`.kiro/specs/auth/tasks.md` or `specs/user-authentication/tasks.md`, where the feature name
is the task file's immediate parent directory beneath a configured `Specs_Base_Directory`) —
and at their Linear team, supplying no title-related configuration. When sync creates or
updates issues, every issue title carries the `<Feature_Name>: ` prefix: the task
"Rotate the alpha report" under `specs/auth/` becomes the Linear issue
`auth: Rotate the alpha report`. This is the out-of-the-box behavior; nothing is opt-in.

Today the tool does **not** do this. The title-decoration step that the title-derivation
rulebook defines (decorate exactly once on the way to the tracker, strip on the way back to
Markdown) is never applied when issues are created or updated: the sync engine writes the
raw, undecorated title, and the integration tests have pinned that undecorated behavior.
This story fixes that defect so observable tracker titles match the documented behavior.

**Why this priority**: This is the fix and the default the user asked for — without it the
feature board cannot be read at a glance ("which issue belongs to which feature?"), and the
product contradicts its own published title discipline. It delivers value on its own.

**Independent Test**: Configure only a team/project against a repository laid out as above,
with no title configuration of any kind; run plan and apply; assert every created/updated
issue title for a task with a `Feature_Name` begins with `<Feature_Name>: ` exactly once,
and that a second apply of unchanged inputs performs zero title updates.

**Acceptance Scenarios**:

1. **Given** a task file `specs/auth/tasks.md` (feature name derived from the immediate
   parent directory) and a configured team, with no title configuration set, **When** a
   sync creates an issue for the task "Rotate the alpha report", **Then** the created issue
   title is `auth: Rotate the alpha report`.
2. **Given** an already-synced issue whose stored title lacks the prefix (created before
   this feature), **When** a sync applies with unchanged task content, **Then** the issue
   receives exactly one title update adding the prefix, and a following run with unchanged
   inputs reports no title change.
3. **Given** a task whose derived title already begins with the exact prefix
   `<Feature_Name>: `, **When** any run applies, **Then** the title is left unchanged —
   never double-prefixed, in this or any later run.
4. **Given** the same repository and configuration, **When** only a read-only surface runs
   (plan / check / report), **Then** it shows exactly the prefixed title that a subsequent
   apply would write, and performs zero mutations.
5. **Given** an issue created with the prefixed title, **When** the tool renders the task
   line back into the Markdown file, **Then** the file line carries no `<Feature_Name>: `
   prefix and repeated parse → sync → render cycles leave the file byte-identical.

---

### User Story 2 - The current (unprefixed) title remains a selectable configuration (Priority: P2)

An operator who adopted the tool while issue titles were unprefixed — and whose boards,
saved views, or team habits depend on that — selects the **plain (legacy) title preset** in
configuration. From the next apply onward, tracker titles are exactly what the tool writes
today: the derived task title with no automatic `<Feature_Name>: ` decoration. Both presets
— plain (unprefixed, the current observable behavior) and feature-prefixed (the new
default) — are first-class configuration values; the choice follows the tool's normal
configuration precedence and can be changed at any time.

**Why this priority**: The constitution requires every default to be overridable, and a
silent, forced title change on existing trackers would be a breaking surprise for current
consumers. This story is the escape hatch that makes the new default safe to ship.

**Independent Test**: With the legacy preset configured, run plan and apply over the same
repository used in US1 and assert the created/updated titles are byte-for-byte the current
(unprefixed) behavior; flip to the feature-prefixed preset and observe exactly one title
update per affected task, then convergence on subsequent runs.

**Acceptance Scenarios**:

1. **Given** the legacy preset is configured, **When** sync creates an issue for the task
   "Rotate the alpha report" under `specs/auth/`, **Then** the created issue title is
   `Rotate the alpha report` — the current behavior, unchanged.
2. **Given** a workspace synced under one preset, **When** the operator switches to the
   other preset and applies, **Then** each affected task's issue receives at most one title
   update to the new preset's form, and re-applying unchanged inputs then reports zero
   title changes.
3. **Given** the preset is set programmatically and also in a configuration file, **When**
   configuration resolves, **Then** the tool's established precedence (overrides over file
   over built-in default) decides, and the resolved preset appears in the effective
   configuration.

---

### User Story 3 - Prefix discipline holds alongside custom title rules (Priority: P3)

An operator uses custom title rules (configured templates that may embed the feature name,
local task id, phase, or raw title). The new preset controls only the **automatic**
`<Feature_Name>: ` decoration layered on top of whatever the rules produce: a rule-matched
title gets the prefix exactly once under the feature-prefixed preset and none under the
legacy preset, and a rule output that already begins with the exact prefix is never
prefixed again. Render-back into Markdown continues to remove the automatic prefix so spec
files stay clean regardless of preset or rule.

**Why this priority**: The interaction rules exist today at the title-derivation layer; this
story locks them against the new engine-level behavior so the two mechanisms compose
deterministically instead of double-prefixing or oscillating.

**Independent Test**: Configure a title rule whose template embeds `{featureName}` at the
front and another whose template omits it; run both presets; assert every produced title
carries the automatic prefix zero or exactly one time, the plan report shows the same
titles, and render-back is prefix-free and stable across ten sync cycles.

**Acceptance Scenarios**:

1. **Given** the feature-prefixed preset and a rule template `{title}` matching a task in
   `specs/auth/`, **When** derivation runs, **Then** the tracker title is
   `auth: <rule output>` exactly once.
2. **Given** a rule template `{featureName}: {title}` matching the same task, **When**
   derivation runs under either preset, **Then** the final title carries the prefix exactly
   once — the automatic decoration never doubles a prefix already at the front.
3. **Given** any preset and any rule path (matched, unmatched, or pass-through), **When**
   the task line is rendered back to Markdown, **Then** the automatic feature prefix is
   removed and configured strip rules still apply as before.

---

### Edge Cases

- **No `Feature_Name` derivable** (task file not beneath a configured base directory, or the
  adapter cannot derive a feature segment): never prefixed, under either preset.
- **Empty or whitespace-only derived title**: the automatic prefix is not applied to an
  empty title on its own; a title update is not issued that would make the issue title only
  the prefix.
- **Feature name containing odd characters** (trailing colon, double spaces): the prefix is
  used verbatim as `<Feature_Name>: ` (exactly as derived, with one separating space); the
  detect-then-prepend check is an exact front-match, never a fuzzy match.
- **Task file whose parent directory is itself a configured base directory** (e.g.
  `specs/tasks.md` directly under `specs/`): no feature segment exists → no `Feature_Name`
  → no prefix.
- **Task file moved between feature folders** (for example `specs/auth/tasks.md` →
  `specs/billing/tasks.md`): durable identity survives the move (existing principle — the
  issue is never orphaned); under the feature-prefixed preset the existing issue's title
  refreshes exactly once to the new `<Feature_Name>: ` form, then converges; under the
  plain preset no title change fires for the move.
- **Preset flipped repeatedly across runs**: each flip yields at most one title update per
  affected task on the next apply, then convergence; repeated flips over unchanged content
  never oscillate indefinitely (determinism principle).
- **Bootstrap runs (no checkpoint)**: the preset governs the title used for creates
  identically to sync-mode updates; first-run titles are correct under the default with no
  extra correction pass.
- **Tasks inside `Unresolved_Conflict_Block` regions** (skipped): skipped tasks receive no
  title write regardless of preset.
- **Screening**: a decorated title containing secret- or PII-shaped content is screened
  before propagation exactly like any other propagated text; a blocked finding aborts
  propagation of that title only.
- **Decorated title exceeds the tracker's own title-length maximum**: no special behavior is
  defined by this feature — the task's write is handled by the existing per-task
  write-failure reporting, and the feature introduces no new local length limit of its own.
- **Adapters that apply their own title transforms** (for example tag-stripping adapters):
  the automatic decoration is applied after adapter transforms and strip-on-render before
  re-parse, so the round trip remains byte-stable.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Where a task carries a derived `Feature_Name` — however the active adapter
  derived it (immediate parent directory, marker-segment rule, or any other derivation) —
  the System MUST write the tracker issue title as `<Feature_Name>: ` + the derived title by
  default, on issue creation and on title update, with no title configuration required from
  the consumer.
- **FR-002**: The System MUST expose the tracker title form as a single workspace-wide
  configuration option (one preset per run, mirroring the existing workspace-wide title
  configuration knobs) with at least two built-in presets: the feature-prefixed form
  (FR-001) as the built-in **default**, and the current unprefixed form (the derived title
  exactly as written before this feature) as a selectable value; the option MUST be
  overridable through the existing configuration precedence (built-in default → config
  file → programmatic overrides).
- **FR-003**: When the automatic prefix applies, the System MUST apply it **exactly once**:
  if the derived title already begins with the exact `<Feature_Name>: ` prefix the title is
  used unchanged; repeated derivations over unchanged inputs MUST be byte-for-byte
  identical and titles MUST never compound or oscillate across runs.
- **FR-004**: The System MUST NOT prefix a title for a task without a `Feature_Name`, under
  any preset.
- **FR-005**: The System MUST apply the preset uniformly across all surfaces: plan, check,
  the plan review report, the read-only MCP tools, the CI enforcement layer, and apply all
  present or write the identical tracker title (one engine, one title).
- **FR-006**: The System MUST remove the automatic feature prefix when rendering the task
  line back into the Markdown file, so repository files never gain the prefix through the
  tool, and the parse → derive → render → re-parse round trip MUST reproduce identical
  titles (existing ten-cycle property).
- **FR-007**: Changing the preset MUST be convergence-safe: after a preset change, at most
  one title update per affected task on the next apply, and zero title changes on
  subsequent applies over unchanged inputs.
- **FR-008**: The preset MUST govern only the automatic decoration; custom title rules,
  configured strip prefixes, and adapter title transforms MUST continue to behave as
  documented, with the automatic prefix layered on the rule output exactly once.
- **FR-009**: The System MUST pass every tracker title through the security screener before
  it leaves the process, including the decorated form (existing screening posture restated
  for the decorated title).
- **FR-010**: The feature-prefix behavior MUST NOT alter task identity: `Stable_UUID`
  derivation, matching, and the attachment identity anchor MUST be unaffected by the preset
  choice. Checkpoint bookkeeping MUST additionally record the feature identity used for the
  presentation title, solely so a feature change can be detected per FR-013.
- **FR-011**: Every acceptance criterion in this specification MUST be enforced by automated
  tests, including end-to-end integration tests over the sync engine that assert the
  **decorated** create/update titles (replacing the current pins on undecorated titles),
  plus the existing round-trip property tests re-pinned for the default preset.
- **FR-012**: The configuration reference and title-derivation documentation MUST be updated
  in the same change to describe the new option, its presets, and its default, and the
  prior "non-configurable decoration" wording in the 005 title contract MUST be corrected
  via the documented contract-amendment procedure (governance: no silent deviation).
- **FR-013**: When a synced task's `Feature_Name` changes (for example its task file is
  moved to a different feature folder), the System MUST update the paired issue's title
  exactly once to the new feature-prefixed form under the feature-prefixed preset — without
  orphaning the issue — and MUST report zero title changes on the following run over
  unchanged inputs; under the plain preset a feature change alone triggers no title update.
- **FR-014**: Title updates caused purely by the feature-prefix behavior — the first apply
  after upgrade, a preset flip, or a feature-folder move — MUST be identified in the plan
  and the plan review report by a distinct machine reason label, separate from the existing
  title-text-changed reason, and the same label MUST appear consistently on every read-only
  reporting surface; genuinely changed title text keeps the ordinary reason.

### Key Entities

- **Issue_Title_Preset**: The configured choice of tracker title form — `feature-prefixed`
  (built-in default: `<Feature_Name>: ` + derived title, applied exactly once) or `plain`
  (the current unprefixed derived title). Final preset identifiers are chosen at planning.
- **Derived_Title**: The task title produced by the existing title-rule engine (rule match
  or pass-through), before automatic decoration — today's observable tracker title.
- **Tracker_Title**: The title actually presented to the issue tracker: the derived title,
  plus the automatic feature decoration when the preset is `feature-prefixed` and a
  `Feature_Name` is present.
- **Feature_Name**: existing glossary entity — for the common spec-driven-development
  layouts, the immediate parent directory name of the task file beneath a configured
  `Specs_Base_Directory`.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: With zero title configuration, 100% of issues created for tasks that carry a
  `Feature_Name` have titles beginning with `<Feature_Name>: ` exactly once, and 0% of
  issues created for tasks without a `Feature_Name` carry the prefix.
- **SC-002**: Two consecutive applies over unchanged inputs produce zero title-update
  operations after the first, under either preset — no progressive prefixing, no
  oscillation.
- **SC-003**: The Markdown task files are byte-identical after sync round trips regardless of
  preset: the automatic prefix never appears in repository files as a result of the tool.
- **SC-004**: With the legacy preset selected, created and updated titles are byte-for-byte
  identical to the titles produced by the current release.
- **SC-005**: Plan output and actual writes agree: every planned title equals the title
  written by the corresponding apply, in both presets, on the first apply.
- **SC-006**: Every user-story acceptance scenario above is covered by at least one passing
  automated integration or end-to-end test, including tests that specifically pin the
  decorated titles the current suite does not assert today.
- **SC-007**: On the first apply after upgrade, 100% of prefix-driven title updates are
  reported with the distinct prefix reason label and 0% are mislabeled as ordinary title
  text changes — reviewers can separate the one-time format upgrade from genuine retitles
  without inspecting title strings.

## Assumptions

- Scope confirmed by clarification (2026-11-30): the default applies to **any** successfully
  derived `Feature_Name` — the leading scope sentence in the user description ("any SDD
  process where the `Feature_Name` is the immediate parent directory name of a task file
  beneath a configured `Specs_Base_Directory`") describes the common layouts the default
  must serve, not a restriction on the derivation rule. The parent-directory layouts
  (Kiro, GitHub SpecKit, generic, and similar) are the primary beneficiaries.
- "The current title" is defined as the observable tracker title behavior of the current
  release (the undecorated derived title, including any custom title-rule output); the
  legacy preset reproduces it exactly.
- Root cause of the "not seeing that in the integration tests" symptom is understood and
  accepted as in scope: the sync engine currently writes the undecorated title because the
  decorated form was deferred by a documented decision note (checkpoint fixtures recorded
  undecorated titles); the fix separates the checkpoint comparison title (kept
  undecorated for stability) from the tracker presentation title (governed by the new
  preset), and the integration fixtures/pins that lock in the undecorated tracker titles
  are updated accordingly.
- Flipping the built-in default from unprefixed to prefixed is an intentional,
  user-directed behavior change; existing synced issues receive a one-time title update on
  the next apply, which is the desired outcome. No migration flag is needed beyond the
  legacy preset escape hatch.
- Exactly two built-in presets are required by this feature; arbitrary user-defined title
  templates remain the job of the existing title-rules mechanism and are combined with, not
  replaced by, the preset.
- Configuration option naming, schema placement, and amendment wording are decided during
  planning; they must honor the intelligent-defaults principle (a default that carries no
  organization-specific information, fully overridable).
- No changes to matching, identity, routing, description handling, or state mapping are in
  scope.
