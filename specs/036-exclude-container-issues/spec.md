# Feature Specification: Exclude Container Issues From The Tracker

**Feature Branch**: `036-exclude-container-issues`

**Created**: 2026-12-31

**Status**: Draft

**Input**: User description: "036 the speckit repository at https://github.com/owainow/speckit-to-issue is creating issues for task containers that should not be created in linear - for example a linear issue is created with a title "001-tasks-to-issues: Tasks: Tasks to GitHub Issues" and content:

Spec: 001-tasks-to-issues  
Created: 2026-01-20  
Total Tasks: 35  
Estimated Time: 6-8 hours

Phase 1: Project Setup ✅

These header or container tasks for each feature are not useful and should not be represented in linear with issues."

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Feature header blocks stop becoming issues (Priority: P1)

A maintainer syncs a feature's task list to their tracker. The task file begins with a
header entry that names the feature's task list as a whole (for example a top-level
`# Tasks: <Feature Title>` heading followed by summary metadata such as "Spec: …",
"Created: …", "Total Tasks: …", "Estimated Time: …"). Today the sync creates a tracker
issue for that header — e.g. titled "001-tasks-to-issues: Tasks: Tasks to GitHub Issues"
with the metadata block as its description — which no one works and which clutters the
team's board. After this feature, the header entry is recognized as document structure,
not a work item: no issue is ever created for it, while every real task beneath it still
gets exactly one issue.

**Why this priority**: This is the reported defect and the dominant noise source — one
junk issue per feature file on every sync. Removing it is the entire point of the
feature.

**Independent Test**: Plan and apply a sync over a task file that opens with a feature
header block plus real checkbox tasks; verify the plan contains no entry for the header,
the tracker gains no header issue, and every checkbox task still receives exactly one
issue.

**Acceptance Scenarios**:

1. **Given** a task file whose first line is a top-level "Tasks: …" heading followed by
   summary metadata lines and then real checkbox tasks, **When** the operator runs a sync
   plan and apply, **Then** zero issues are created or updated for the header entry and
   its metadata text, and each real task gets exactly one issue.
2. **Given** the same file, **When** the operator views the plan or report, **Then** the
   suppressed header entry is accounted for (listed or counted as suppressed structure)
   so the difference between file entries and synced issues is fully explained.
3. **Given** a task file that contains only a header block and metadata with no real
   tasks, **When** a sync runs, **Then** the file contributes zero tracker mutations.

---

### User Story 2 - Grouping containers stop becoming issues (Priority: P2)

Some task-file layouts use container entries that exist only to group or roll up other
tasks — a per-file rollup that leads the list, or section container entries that parent
the tasks beneath them. These containers carry no work of their own. Today, formats with
structural headings create tracker issues for such containers (the issue-tree posture).
After this feature, containers remain internal structure — used for grouping, ordering,
and report presentation — but no tracker issue is created or updated for any of them, by
default, for every supported task-file format. Tasks that have their own actionable
content (checkbox items, or headings that name actual work) are unaffected.

**Why this priority**: Same class of noise as P1 but narrower in reach — it affects the
formats that use structural containers — and it completes the promise that only
work-bearing entries become issues.

**Independent Test**: Plan and apply a sync over a format that uses rollup/group
containers (including a file with no list-title heading, where the rollup is
synthesized); verify no container entry produces a tracker issue, grouping still shapes
the report/tree view, and every leaf task syncs exactly as before.

**Acceptance Scenarios**:

1. **Given** a task file with a leading rollup container and grouped sections, **When** a
   sync applies, **Then** only the work-bearing tasks get issues and no container entry
   does.
2. **Given** a task file with no list-title heading (a synthesized rollup leads the
   list), **When** a sync applies, **Then** the synthesized rollup produces no issue and
   no tracker artifact of any kind.
3. **Given** a heading that names actual work rather than a grouping container, **When**
   a sync applies, **Then** it still receives exactly one issue as before.

---

### User Story 3 - Existing container issues are surfaced for cleanup, never auto-touched (Priority: P3)

Container issues already exist in the tracker from earlier syncs. After suppression
lands, the operator needs to know about them so the board can be cleaned deliberately.
The plan and report list each previously-synced container issue as a cleanup candidate,
identified by its tracker reference. The tool then never updates or mutates those issues
again automatically, and it never closes, deletes, or archives them — cleanup is the
team's explicit decision.

**Why this priority**: Valuable follow-through for existing users (including the
reporter, whose board already has such issues), but the core defect fix (P1/P2) delivers
value without it.

**Independent Test**: Seed the tracker with an issue previously created for a container
entry; run a sync; verify the issue is listed as a cleanup candidate, receives no
update, and no subsequent run touches it again.

**Acceptance Scenarios**:

1. **Given** a tracker issue created by an earlier sync for an entry this feature now
   suppresses, **When** a sync plan runs, **Then** that issue is listed as a cleanup
   candidate with its tracker reference and the reason "suppressed container".
2. **Given** the same state, **When** the operator applies the sync, **Then** zero
   mutations are made to the candidate issue (no title, description, state, or metadata
   write; no close or delete).
3. **Given** the operator manually closes or deletes the candidate, **When** later syncs
   run, **Then** no new issue is created for the suppressed container and no warning
   about the missing issue is raised.

---

### Edge Cases

- A header block is immediately followed by checkbox tasks (no other heading between):
  the checkbox tasks remain real tasks and still sync; only the header entry itself is
  suppressed. The header's metadata lines never travel to the tracker.
- A second top-level "Tasks:" heading appears mid-file: only the document-leading header
  entry (first non-blank line, names the whole file, carries no task identifier) is
  treated as a suppressed container; mid-file headings keep their current treatment.
- A container entry was hand-edited in the tracker after creation: it is still listed as
  a cleanup candidate, and the tool still never writes to it (tracker-side edits are the
  team's and are never overwritten or reverted).
- A container heading's title is empty or placeholder-only after cleanup: unchanged
  behavior — it is excluded as a placeholder and never becomes an issue.
- Rollup/group entries that a team's layout gives real checkbox children AND its own
  actionable description text: the suppression rule keys on the entry's container role
  (it exists to group the list or a section), not on whether it has children; such
  container entries are still suppressed, and their children sync normally.
- Mixed runs: suppression must not disturb identity, matching, or drift behavior for any
  non-container task — the same tasks sync to the same issues as before, with the same
  content.
- All surfaces (plan, apply, check, reports, CI enforcement, programmatic/agent
  interfaces) make the identical suppression decision — no surface may still create
  container issues.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: System MUST NOT create or update a tracker issue for any container entry,
  under every supported task-file format and on every sync surface. A container entry is
  (a) the document-leading header entry that names a task file's whole list (a title
  heading such as `# Tasks: <Feature>` with no task identifier), including the summary
  metadata block beneath it, and (b) rollup/group entries that exist to lead or group
  other tasks — whether taken from the file or synthesized — and carry no actionable work
  of their own.
- **FR-002**: System MUST NOT propagate header summary metadata (for example "Spec:",
  "Created:", "Total Tasks:", "Estimated Time:" lines and similar block content) to the
  tracker as any issue's description or other field.
- **FR-003**: Entries with actionable content of their own — checkbox tasks, and headings
  that name actual work rather than a grouping container — MUST continue to sync exactly
  as before, including their titles, content, identity, and matching behavior.
- **FR-004**: Suppressed container entries MUST remain first-class internally: they still
  shape document structure, grouping, ordering, and depth accounting, and plan and report
  output MUST account for each suppression (listing or counting suppressed containers) so
  the operator can reconcile file entries against synced issues without guesswork.
- **FR-005**: Suppression decision MUST be deterministic and content-derived: the same
  files produce the same suppression decisions and identical plan output on repeated
  runs, and a second apply over unchanged inputs produces zero changes.
- **FR-006**: When a previously-synced tracker issue corresponds to an entry this feature
  suppresses, System MUST list it in plan/report output as a cleanup candidate (with its
  tracker reference) and MUST cease all future automatic updates to it.
- **FR-007**: System MUST NOT close, delete, archive, or otherwise destructively mutate a
  cleanup candidate; cleanup is operator-driven only.
- **FR-008**: Container suppression MUST be the built-in default requiring no consumer
  configuration, and MUST be consistently overridable through existing configuration so a
  team that wants tracker-side container issues can retain the previous behavior
  (escape-hatch posture used by prior features).
- **FR-009**: Suppression MUST apply uniformly to every connected project-management
  tracker and every interface (CLI, CI enforcement, background sync, programmatic/agent
  interfaces) via the same core behavior — no surface may diverge.

### Key Entities

- **Container Entry**: a task-file entry that names or groups a task list or a section of
  it (document header entry, rollup, group) rather than describing work; has a source
  location, a title, a container kind, and optionally summary metadata; now maps to no
  tracker issue.
- **Tracked Task**: an entry with actionable content (checkbox item or work-bearing
  heading); keeps its durable identity and exactly one tracker issue.
- **Cleanup Candidate**: the record pairing a previously-created container issue in the
  tracker with the now-suppressed container entry, surfaced for operator cleanup without
  automatic mutation.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: For the reported example (a task file led by a "Tasks: …" header with
  summary metadata), a plan-and-apply run creates zero issues for the header and its
  metadata, and 100% of the file's real tasks each receive exactly one issue.
- **SC-002**: Across a repository-wide sync with default settings, container-derived
  tracker issues created or updated in the run number zero (previously at least one per
  feature file), while the count of real tasks synced is unchanged from before this
  feature.
- **SC-003**: A second consecutive apply over unchanged files reports zero changes
  (idempotence preserved), and plan output is byte-identical between consecutive runs.
- **SC-004**: 100% of suppressed container entries are accounted for in plan/report
  output, so an operator reconciling task-file entries against tracker issues finds no
  unexplained differences.
- **SC-005**: Every previously-created container issue appears as a cleanup candidate in
  the next plan, and zero automatic mutations (updates, closes, deletes) are made to
  those issues by any sync run.

## Assumptions

- "Header or container tasks" means entries that name or group a feature's task list
  without work of their own: the document-leading "Tasks:" header entry with its summary
  metadata, per-file rollups (including synthesized ones), and section grouping
  containers. Work-bearing heading tasks (for example requirement- or task-ID-tagged
  headings that describe actual work) are NOT in the suppressed class.
- Suppression is a default, not a removal: an escape-hatch configuration preserves the
  current container-issue behavior for teams that depend on it, per the project's
  intelligent-defaults posture. (The precise configuration shape is a planning decision.)
- Existing container issues are handled by flag-only remediation (cleanup candidates),
  consistent with the project's safety-first governance: the tool never closes or deletes
  tracker issues on its own.
- The change is engine-level and therefore applies to every connected tracker, not only
  Linear, and to every read-only and mutating surface.
- Duplicate-title artifacts implied by the old behavior (e.g. the doubled "Tasks:" in the
  reported title) disappear as a side effect once header entries are no longer synced;
  no separate title-cleanup work is in scope.
- This is feature 036 at the requester's explicit numbering; the feature directory uses
  that number.
