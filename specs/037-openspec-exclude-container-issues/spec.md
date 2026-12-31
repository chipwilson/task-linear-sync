# Feature Specification: Exclude OpenSpec Container Tasks From The Tracker

**Feature Branch**: `037-openspec-exclude-container-issues`

**Created**: 2026-12-31

**Status**: Draft

**Input**: User description: "037 the openspec repository at https://github.com/Fission-AI/OpenSpec is creating issues for task containers that should not be created in linear - for example a linear issue is created with a title "add-tool-command-surface-capabilities: Tasks" and no content. In fact the actual tasks are in that file, and each of those tasks should have mapped to one linear issue, but the header or container task does not get its own linear issue. Similar changes were recently made to speckit adapter.

These header or container tasks for each feature are not useful and should not be represented in linear with issues."

## User Scenarios & Testing *(mandatory)*

### User Story 1 - OpenSpec change-header entries stop becoming issues (Priority: P1)

A team keeps its OpenSpec change task lists (for example
`openspec/changes/add-tool-command-surface-capabilities/tasks.md`) and syncs them to
their tracker. Today the sync creates a tracker issue titled
"add-tool-command-surface-capabilities: Tasks" with no content: the entry is the task
list's own title — an explicit "Tasks" heading, or the list title the tool derives for
a file that opens directly with numbered sections and has no heading of its own. It
names the whole file, not any work. After this feature, that list-title/header entry is
recognized as document structure in OpenSpec layouts: no tracker issue is ever created
or updated for it, while every checkbox task beneath it (for example `- [ ] 1.1 Create
the command schema`) still gets exactly one issue.

**Why this priority**: This is the reported defect. Every OpenSpec change file today
contributes one junk issue with an empty body, and the reporter's board already shows
them. Removing them is the point of the feature.

**Independent Test**: Plan and apply a sync over a representative OpenSpec change task
file — both the variant that opens with a "Tasks" title heading and the variant that
opens directly with numbered sections — and verify the plan contains no create/update
for the header entry, the tracker gains no "…: Tasks" issue, and every checkbox task
still receives exactly one issue.

**Acceptance Scenarios**:

1. **Given** an OpenSpec change task file led by a "Tasks" title heading followed by
   numbered checkbox sections, **When** the operator plans and applies a sync, **Then**
   zero issues are created or updated for the header entry, and each checkbox task gets
   exactly one issue.
2. **Given** an OpenSpec change task file with no list-title heading at all (sections
   begin immediately), **When** a sync applies, **Then** the list-title entry the tool
   supplies for such files produces no issue and no tracker artifact of any kind, and
   every real task syncs normally.
3. **Given** the same files, **When** the operator views the plan or report, **Then**
   each suppressed container entry is accounted for (listed or counted as suppressed
   structure) so the difference between file entries and synced issues is fully
   explained.
4. **Given** a task file that contains only a header/title entry with no real tasks,
   **When** a sync runs, **Then** the file contributes zero tracker mutations.

---

### User Story 2 - OpenSpec grouping sections stay internal structure (Priority: P2)

OpenSpec change files organize work into numbered section headings. A section heading
that exists only to group tasks (it names a phase or area, not a discrete work item,
and carries no task identifier) is a container: after this feature it shapes grouping,
ordering, and report presentation but never receives a tracker issue. Headings that do
name actual work — including ID-bearing task headings such as `## 2.1: Create schema` —
are unaffected and keep exactly one issue each, as do their checkbox children.

**Why this priority**: Same class of noise as P1 but a narrower population — it depends
on how a team writes its change files — and it completes the promise that only
work-bearing entries become issues in OpenSpec layouts.

**Independent Test**: Plan and apply a sync over OpenSpec change files using grouped
section headings, both id-less grouping headings and ID-bearing work headings; verify no
grouping container produces a tracker issue, grouping still shapes the report/tree view,
and every leaf task and work-bearing heading syncs exactly as before.

**Acceptance Scenarios**:

1. **Given** an OpenSpec change file with grouping section headings parenting checkbox
   tasks, **When** a sync applies, **Then** only the work-bearing tasks get issues and no
   grouping container does.
2. **Given** a heading that names actual work (for example an ID-bearing task heading),
   **When** a sync applies, **Then** it still receives exactly one issue as before, and
   its checkbox children (if any) also sync.
3. **Given** a suppressed container with children, **When** its children sync, **Then**
   they land normally — a suppressed parent is never a blocker for its work items.

---

### User Story 3 - Existing OpenSpec container issues are surfaced for cleanup, never auto-touched (Priority: P3)

Container issues already exist in the tracker from earlier syncs (for example the
reported "add-tool-command-surface-capabilities: Tasks" issue). After suppression
applies to OpenSpec layouts, the operator needs to find them so the board can be cleaned
deliberately. They appear in the existing suppressed-container cleanup-candidate ledger
as cleanup candidates, identified by tracker reference, and the tool makes no further
automatic updates to them — no title, description, state, or metadata writes; no close,
delete, or archive. Cleanup stays the team's explicit decision.

**Why this priority**: Valuable follow-through for existing OpenSpec users (including
this reporter, whose board already has the junk issues), but the core fix (P1/P2)
delivers value without it, and the candidate ledger already exists from feature 036.

**Independent Test**: Seed the tracker with an issue previously created for an OpenSpec
container entry; run a sync; verify the issue is listed as a cleanup candidate, receives
no update, and no later run touches it again or recreates it.

**Acceptance Scenarios**:

1. **Given** a tracker issue created by an earlier sync for an entry this feature now
   suppresses in OpenSpec files, **When** a sync plan runs, **Then** that issue appears
   in the cleanup-candidate ledger with its tracker reference and the suppression reason.
2. **Given** the same state, **When** the operator applies the sync, **Then** zero
   mutations are made to the candidate issue.
3. **Given** the operator manually closes or deletes the candidate, **When** later syncs
   run, **Then** no new issue is created for the suppressed container and no warning
   about the missing issue is raised.

---

### Edge Cases

- An OpenSpec change file opens directly with a numbered section (no title heading):
  the derived/synthesized list-title entry is a suppressed container; its section
  headings and checkbox tasks keep their current treatment.
- An explicit "Tasks" title heading appears mid-file rather than leading the document:
  only the document-leading list-title entry is treated as the header container;
  mid-file headings keep their current behavior (grouping containers per US2,
  work-bearing headings stay tasks).
- Multiple OpenSpec change directories each contribute a list-title entry: every one is
  suppressed independently — no team-level or path-level scoping.
- A checkbox task's title is literally "Tasks" (or similar) but it is a real checklist
  item: it is a Tracked Task, not a container, and keeps its issue.
- A container heading was hand-edited in the tracker after creation: it is still listed
  as a cleanup candidate and the tool never writes to it.
- Mixed runs: suppression must not disturb identity, matching, or drift behavior for any
  non-container task — the same tasks sync to the same issues as before, with the same
  content.
- The escape-hatch configuration that re-enables tracker-side container issues (feature
  036) behaves identically for OpenSpec files: when set, OpenSpec containers return to
  their pre-suppression behavior with the same titles and content as before this change.
- All surfaces (plan, apply, check, reports, CI enforcement, background sync,
  programmatic/agent interfaces) make the identical suppression decision — no surface
  may still create OpenSpec container issues.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: System MUST NOT create or update a tracker issue for any container entry
  in an OpenSpec-format task file, on every sync surface. For OpenSpec layouts the
  container class includes: (a) the document-leading list-title/header entry that names
  a change file's whole task list — whether it is an explicit "Tasks"-style title
  heading or the list title supplied for a file with no title heading — together with
  any summary metadata beneath it, and (b) id-less grouping section headings that exist
  to group other tasks. This extends the container-suppression behavior delivered for
  spec-kit layouts (feature 036) to OpenSpec layouts with no change in posture.
- **FR-002**: Entries with actionable content of their own — OpenSpec checkbox tasks
  (for example `- [ ] 1.1 Create the command schema`), and headings that name actual
  work such as ID-bearing task headings — MUST continue to sync exactly as before,
  including titles, content, durable identity, and matching behavior; each real task
  maps to exactly one tracker issue.
- **FR-003**: Tasks parented to a suppressed container MUST still sync — a suppressed
  container is never a blocker for its children.
- **FR-004**: Suppressed container entries MUST remain first-class internally: they
  still shape document structure, grouping, ordering, and depth accounting, and plan and
  report output MUST account for each suppression so the operator can reconcile file
  entries against synced issues without guesswork.
- **FR-005**: Suppression decisions MUST be deterministic and content-derived: the same
  files produce the same suppression decisions and identical plan output on repeated
  runs, and a second apply over unchanged inputs produces zero changes.
- **FR-006**: When a previously-synced tracker issue corresponds to an entry this
  feature suppresses in OpenSpec files, System MUST list it in the existing
  cleanup-candidate ledger (with its tracker reference) and MUST cease all future
  automatic updates to it.
- **FR-007**: System MUST NOT close, delete, archive, or otherwise destructively mutate
  a cleanup candidate; cleanup is operator-driven only.
- **FR-008**: Suppression MUST remain the built-in default requiring no consumer
  configuration, and the existing escape-hatch configuration (feature 036's
  container-issue policy) MUST restore the previous container-issue behavior for
  OpenSpec files too — no new configuration vocabulary is introduced by this feature.
- **FR-009**: Suppression MUST apply uniformly to every connected project-management
  tracker and every interface (CLI, CI enforcement, background sync,
  programmatic/agent interfaces) via the same core behavior — no surface may diverge.
- **FR-010**: Recognition added for OpenSpec layouts MUST NOT change suppression,
  matching, or title behavior for entries in any other supported format — the
  container-suppression outcomes delivered for those formats (including spec-kit,
  feature 036) are regression-protected unchanged.

### Key Entities

- **OpenSpec Container Entry**: a task-file entry in an OpenSpec change layout that
  names or groups the change's task list (list-title/header entry — explicit or
  derived — and id-less grouping section heading) rather than describing work; has a
  source location, a title, a container kind, and optionally summary metadata; maps to
  no tracker issue.
- **Tracked Task**: an entry with actionable content (OpenSpec checkbox item or
  work-bearing heading); keeps its durable identity and exactly one tracker issue.
- **Cleanup Candidate**: the existing (feature 036) record pairing a
  previously-created container issue with the now-suppressed container entry, surfaced
  for operator cleanup without automatic mutation; this feature extends it to issues
  created from OpenSpec containers.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: For the reported example (an OpenSpec change task file whose list-title
  entry yields "add-tool-command-surface-capabilities: Tasks" with no content), a
  plan-and-apply run creates zero issues for the list-title entry, and 100% of the
  file's real tasks each receive exactly one issue.
- **SC-002**: Across a repository-wide sync of OpenSpec-formatted change files with
  default settings, container-derived tracker issues created or updated in the run
  number zero (previously at least one per change file), while the count of real tasks
  synced is unchanged from before this feature.
- **SC-003**: A second consecutive apply over unchanged files reports zero changes
  (idempotence preserved), and plan output is byte-identical between consecutive runs.
- **SC-004**: 100% of suppressed container entries are accounted for in plan/report
  output, so an operator reconciling OpenSpec task-file entries against tracker issues
  finds no unexplained differences.
- **SC-005**: Every previously-created OpenSpec container issue appears as a cleanup
  candidate in the next plan, and zero automatic mutations (updates, closes, deletes)
  are made to those issues by any sync run.
- **SC-006**: Sync results for all other supported formats (including the spec-kit
  layouts fixed by feature 036) are unchanged — zero regressions in container
  suppression, task sync counts, or plan output for non-OpenSpec files.

## Assumptions

- "Header or container tasks" in OpenSpec layouts means: the document-leading
  list-title/header entry for a change's task file (explicit "Tasks" heading, or the
  list title the tool supplies when the file has no title heading — the source of the
  reported "…: Tasks" issues), plus id-less grouping section headings. Work-bearing
  headings (including ID-bearing task headings) are NOT in the suppressed class.
- The behavior is an extension of the engine-level container-suppression posture and
  cleanup-candidate ledger from feature 036 — same default, same escape hatch, same
  flag-only remediation. No new configuration keys are specified here; any shape
  details needed for OpenSpec-specific recognition are planning decisions.
- The reporter observed the junk issues from releases predating or not yet applying the
  036-era suppression; regardless of release timing, this feature makes OpenSpec-layout
  suppression an explicit, verified, regression-tested guarantee.
- Suppression is tracker-agnostic (engine-level), so it applies to Linear and every
  other connected tracker identically.
- Duplicate-title artifacts implied by the old behavior (the bare "Tasks" title riding a
  feature prefix) disappear as a side effect once list-title entries are no longer
  synced; no separate title-cleanup work is in scope.
- OpenSpec proposal/spec sibling documents are out of scope: only task files' entries
  are in question, and existing sibling-document handling is unchanged.
- This is feature 037 at the requester's explicit numbering; the feature directory uses
  that number.
