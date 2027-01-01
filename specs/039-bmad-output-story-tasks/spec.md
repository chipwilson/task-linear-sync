# Feature Specification: BMAD adapter — modern output layout, story-file task docs, declared zero

**Feature Branch**: `039-bmad-output-story-tasks`

**Created**: 2026-12-31

**Status**: Draft

**Input**: User description: "039 bmad adapter — recognize the modern BMAD output layout and story-file task docs, and make a zero-parse BMAD repo a declared observation rather than a silent zero."

## Context (current state)

The `bmad` adapter today binds base directories `bmad/`, `bmad-method/`, and `docs/`, recognizes
task documents named `tasks.md`/`TASKS.md`, and uses sibling markers (`prd.md`, `architecture.md`)
plus path markers (`bmad/`, `bmad-method/`) for framework detection. Current BMAD-method tooling
instead writes project output under `_bmad-output/` (with `planning-artifacts/` and
`implementation-artifacts/` subfolders) and keeps checkbox task content in story files
(`stories/*.md`, `story-*.md`, epic story trees) rather than a `tasks.md`. Verification against
public repositories showed nearly all active BMAD projects are invisible to discovery; a real scan
found exactly one repo with a recognized `tasks.md` shape parsing under 100 issues, while repos
matching today's roots carry 200–1,800 checkbox lines. Meanwhile BMAD method-distribution repos
ship story/plan TEMPLATE files that must stay excluded as the non-task records they are.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Modern BMAD projects get their stories synced (Priority: P1)

A team using current BMAD-method tooling stores its work as story files with checkbox task lists
under `_bmad-output/` (for example `_bmad-output/implementation-artifacts/<feature>/stories/story-1-2-....md`).
They point the sync tool at the repository with default configuration and their tracker receives
one feature per BMAD feature folder, with one task per checkbox line in that folder's story files.
Their tracker no longer silently stays empty.

**Why this priority**: This is the core invisibility defect — without it, essentially every active
BMAD project remains unsynced; all other behaviors are refinements around this value.

**Independent Test**: Scan a repository whose only task checklists live under
`_bmad-output/**/stories/story-*.md` with default configuration and confirm the discovery result:
one feature per BMAD feature folder, tasks equal to that folder's checkbox lines, and none of the
structural words "output", "planning-artifacts", or "implementation-artifacts" appearing as a
feature name.

**Acceptance Scenarios**:

1. **Given** a repository whose only task content is `_bmad-output/implementation-artifacts/payments/stories/story-1-1-checkout.md` with 8 checkbox lines, **When** discovery runs with default configuration, **Then** a `bmad`-framework feature named after the `payments` folder is produced with 8 tasks.
2. **Given** a BMAD project whose story files sit under `_bmad-output/planning-artifacts/<feature>/...`, **When** discovery runs, **Then** the story documents under the planning-artifacts subfolder are recognized on the same footing as those under implementation-artifacts.
3. **Given** a story file matching a story name pattern but containing no task checkbox grammar, **When** discovery runs, **Then** it is not turned into a task document (it may only count as "seen" evidence for the declared-zero observation in User Story 3).
4. **Given** a `_bmad-output/` tree with no recognizable feature folder above a story file, **When** discovery derives the feature name, **Then** the derived name is never "output", "planning-artifacts", or "implementation-artifacts" (mirroring the established dated-segment/never-"archive" pass-through rule).
5. **Given** a repository using only the pre-existing `bmad/`, `bmad-method/`, or `docs/` roots, **When** discovery runs, **Then** results are exactly what they are today (this story is purely additive for such repos).

---

### User Story 2: Precedence and honesty inside a feature folder (Priority: P2)

Within one recognized BMAD feature folder, both a `tasks.md` and story files may exist, story files
may carry status markers (e.g. "Status: ready-for-dev", "Status: done"), and titles may duplicate
across documents. The maintainer sees exactly one task identity per distinct task: `tasks.md` is the
task document and story files are its sibling evidence; status markers fill existing task state
fields only when the mapping is unambiguous and are otherwise ignored, never invented; overlapping
titles are disambiguated by the existing same-title qualification mechanism rather than merged or
duplicated.

**Why this priority**: Prevents double-counting and fabricated state — without it, adopting story
recognition would corrupt task counts and statuses for the very projects User Story 1 enables.

**Independent Test**: Scan a feature folder containing both `tasks.md` and `stories/*.md` (with some
titles overlapping and some story files carrying status markers) and verify no duplicated task
identities, state fields populated only from unambiguous markers, and qualified titles for the
overlapping entries.

**Acceptance Scenarios**:

1. **Given** a feature folder containing `tasks.md` and `stories/*.md`, **When** discovery runs, **Then** `tasks.md` is the task document, the story files are recorded as sibling evidence for the same feature, and the total task identities equal those of the `tasks.md` alone (no double-count).
2. **Given** the same folder with tasks in `tasks.md` and stories that repeat some of the same task titles, **When** titles are derived, **Then** the existing same-title qualification mechanism disambiguates and no two records share one identity.
3. **Given** a story file containing "Status: done", **When** its tasks are parsed, **Then** the task state field carries the existing "done"-equivalent value.
4. **Given** a story file containing an unrecognized or ambiguous status value (e.g. a custom workflow word), **When** its tasks are parsed, **Then** no state is invented: the state field is left as it would be without the marker.
5. **Given** a feature folder containing only story files (no `tasks.md`), **When** discovery runs, **Then** each story file's checkbox lines become the feature's tasks with per-file identity derived from the feature folder.

---

### User Story 3 - Templates excluded; a zero parse becomes a declared observation (Priority: P3)

A maintainer can tell three states apart for any BMAD repository: (a) stories synced — tasks found;
(b) BMAD artifacts present but excluded or unrecognized — the run report carries a counted discovery
observation naming what was seen and why nothing bound; (c) genuinely no task content — no BMAD
evidence at all, nothing reported. BMAD method/workflow template files shipped by the tool itself
(story and plan templates under workflow/template guidance paths, or files whose checkbox content
sits only inside fenced example blocks or placeholder tokens) never produce task records, so a
method-distribution repository parses to zero tasks with no phantom features. The silent zero is
gone.

**Why this priority**: Trust and triage value once recognition exists; also protects the ecosystem
from phantom lanes in method-distribution repos, which would otherwise pollute trackers.

**Independent Test**: Scan (1) a template-only BMAD method/tool-distribution tree — expect zero task
records and zero features; (2) a BMAD-marked repository whose artifacts are all excluded or
unrecognized — expect zero tasks and a counted declared-zero observation naming what was seen and
why; (3) a BMAD repository with recognized stories — expect zero tasks is impossible there, and no
declared-zero observation.

**Acceptance Scenarios**:

1. **Given** a BMAD method-distribution repository containing only workflow/template story and plan templates, **When** discovery runs, **Then** it yields zero task records and no features (no phantom lanes).
2. **Given** a story-shaped file whose checkbox content appears only inside fenced code-block examples or placeholder tokens, **When** discovery runs, **Then** the file is excluded as a template and contributes no task records.
3. **Given** a repository carrying BMAD markers (a `_bmad/` or `bmad` config folder, or BMAD artifacts under recognized roots) that yields zero task documents, **When** the run report is produced, **Then** it carries a counted discovery observation naming what was seen (markers/artifacts) and why nothing bound.
4. **Given** a repository with BMAD markers whose stories are recognized and parsed, **When** the run report is produced, **Then** no declared-zero observation appears.
5. **Given** a non-BMAD repository with no BMAD markers, **When** the run report is produced, **Then** no declared-zero observation appears (absent-never-empty posture, same as the accepted-create-losses field).

---

### User Story 4 - Existing deployments keep parsing byte-identically (Priority: P2)

A team whose repository already matches the current roots (`bmad/`, `bmad-method/`, `docs/` with
`tasks.md`) upgrades and sees absolutely no change: identical features, tasks, identities, and
reports. Recognizing the new roots is purely additive for them.

**Why this priority**: Non-negotiable compatibility promise; regression risk touches live
deployments, so it is pinned alongside P1.

**Independent Test**: Re-parse the pinned fixture of the existing `docs/bmad/{prd,architecture,tasks.md}`
trio layout and diff against the recorded baseline — the diff must be empty.

**Acceptance Scenarios**:

1. **Given** the pinned `docs/bmad/{prd,architecture,tasks.md}` fixture, **When** discovery runs after this change, **Then** its output is byte-identical to the current baseline.
2. **Given** a repository whose `docs/**` files carry no bmad markers, **When** discovery runs, **Then** those files still resolve to the `generic` adapter exactly as today (adding a base-directory hint never widens marker-less detection).

---

### Edge Cases

- A story file name matches the story pattern but contains zero checkbox lines → not a task
  document; counts only as "seen" BMAD evidence for the declared-zero observation.
- A `_bmad-output/` folder sitting at varying depths (e.g. inside `docs/`, or with extra project
  nesting) → recognized wherever the root appears; feature naming uses the nearest meaningful
  (non-structural) folder.
- The same feature name appearing under both the new root and an existing root → each feature folder
  names its own feature; the existing same-title qualification mechanism disambiguates.
- A story file under a recognized root that also matches a template guidance path → template
  exclusion wins over story recognition (never both).
- `tasks.md` present but empty of checkboxes while sibling stories have checkboxes → no fabricated
  precedence: the folder's checkbox content comes from the story files.
- Status marker values that clash with checkbox state on the same line (e.g. a checked box under a
  "Status: ready-for-dev" header) → the unambiguous mapping applies only where one reading exists;
  ambiguity is left unrecorded, not guessed.
- A repository with a `_bmad/` config folder but no artifacts at all → declared-zero observation
  names the marker and the absence of task documents.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The `bmad` adapter MUST recognize `_bmad-output/` as an output root, including its
  `planning-artifacts/` and `implementation-artifacts/` subfolders, under the same feature-derivation
  rules that already govern the existing roots.
- **FR-002**: Within recognized bmad roots, files matching the BMAD story/task name patterns
  (`stories/*.md`, `story-*.md`, or `*-story*.md`) MUST be accepted as task documents when they
  carry the task checkbox grammar.
- **FR-003**: Feature identity for story documents MUST derive from the BMAD feature/project folder;
  the structural words "output", "planning-artifacts", and "implementation-artifacts" MUST never
  become feature names (mirroring the established dated-segment/never-"archive" pass-through rule).
- **FR-004**: When a feature folder contains BOTH a `tasks.md` and story files, `tasks.md` MUST be
  the task document and the story files MUST be recorded as its sibling evidence; the feature MUST
  produce no duplicated task identities; where content overlaps, the existing same-title
  qualification mechanism disambiguates.
- **FR-005**: Story status markers (for example "Status: ready-for-dev", "Status: done") MUST map to
  existing task state fields where the mapping is unambiguous and MUST be ignored otherwise; no new
  state values may be invented.
- **FR-006**: The built-in template/placeholder exclusion MUST cover BMAD method/workflow template
  files: story and plan templates shipped by the tool itself, recognized by workflow/template
  guidance path markers or by checkbox content that sits only inside fenced example blocks or
  placeholder tokens. Template trees MUST yield zero task records and MUST produce no features in
  method-distribution repositories.
- **FR-007**: When a repository carries BMAD markers (a `_bmad/` or `bmad` config folder, or BMAD
  artifacts under recognized roots) but yields zero task documents, the run report MUST carry a
  counted discovery observation naming what was seen and why nothing bound.
- **FR-008**: The declared-zero observation MUST be absent (never emitted empty) when there is
  nothing to report — the same absent-never-empty posture as the accepted-create-losses field.
- **FR-009**: Repositories matching today's roots and patterns MUST parse byte-identically; this is
  pinned by a fixture regression over the existing `docs/bmad/{prd,architecture,tasks.md}` trio
  layout compared against its recorded baseline.
- **FR-010**: Story-document recognition changes the default outcome for previously invisible BMAD
  repos (they will gain features and tasks); this ships as a minor version change with the
  documented durable-anchor-miss posture and no migration flag.
- **FR-011**: Documentation MUST be updated in the same change: the `bmad` row of the framework
  naming-conventions table gains the new roots and the story-document pattern; the adapter contract
  records feature derivation for story trees, the `tasks.md`-over-stories precedence, and the
  template-exclusion rule; the CHANGELOG notes the compatibility consequence.

### Out of Scope

- Syncing BMAD planning artifacts (PRD/architecture/brief prose) as issues — task records only.
- Renaming or relocating files in user repositories.
- Recognizing non-BMAD frameworks' layouts; changing any other adapter's roots.

### Key Entities

- **BMAD Feature Folder**: The BMAD project/feature directory whose name identifies the feature;
  structural segments ("output", the artifacts subfolder names, dates, "archive") are passed
  through, never adopted as the name.
- **Story Task Document**: A story-named file under a recognized bmad root whose checkbox grammar
  makes it a task document; its tasks belong to the enclosing feature folder's feature.
- **Task-Document Precedence**: The rule that a feature folder's `tasks.md` supersedes sibling story
  files as the task document, with the stories kept as sibling evidence.
- **Template Exclusion Rule**: The extension of the built-in template/placeholder exclusion to
  BMAD method/workflow templates (guidance paths, fenced examples, placeholder tokens).
- **Declared-Zero Observation**: A counted run-report entry naming BMAD evidence seen but not bound,
  with the reason; present only when such evidence exists.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A repository whose task checklists live only in `_bmad-output/**/stories/story-*.md`
  parses under default configuration into exactly one feature per BMAD feature folder with task
  counts equal to that folder's checkbox lines, and zero occurrences of "output",
  "planning-artifacts", or "implementation-artifacts" as feature names.
- **SC-002**: A feature folder containing both `tasks.md` and `stories/*.md` produces zero
  duplicated task identities (task identity count equals the `tasks.md`-only count plus any
  distinct additional tasks, never a re-count of the same content).
- **SC-003**: A BMAD method/tool-distribution repository (workflow templates only) parses to zero
  task records AND yields zero features.
- **SC-004**: The three maintainer states are distinguishable in 100% of cases: recognized stories →
  no declared-zero observation; BMAD markers with zero bound task documents → exactly one counted
  declared-zero observation naming what was seen and why; no BMAD evidence → no observation.
- **SC-005**: The pinned `docs/bmad/{prd,architecture,tasks.md}` fixture re-parses with a
  byte-identical diff (zero differing bytes) against its current baseline.
- **SC-006**: Against the verification scan of active public BMAD project repositories, the share
  with at least one recognized task document rises from the observed near-zero (a single repo with a
  recognized `tasks.md` shape under 100 issues) to covering the repositories that carry checkbox
  task content in story files under `_bmad-output/`.

## Assumptions

- A path containing `_bmad-output/` serves as a `bmad` detection path marker in addition to being a
  base-directory hint (it is BMAD-method's own output marker, unlike `docs/`, which stays a
  hint-only base directory so marker-less `docs/**` files keep resolving to `generic`).
- "Unambiguous" status-marker mapping means existing state fields are populated only for marker
  values with a single established reading (for example "done"); BMAD-internal workflow words without
  an established reading are ignored rather than mapped to a nearest-sounding state.
- A story file is treated as a template when ALL of its checkbox content sits inside fenced example
  blocks or placeholder tokens, or when it sits under a workflow/template guidance path; a file with
  genuine outside-fence checkbox content is recognized even if it also contains fenced examples.
- "BMAD artifacts under recognized roots" for declared-zero purposes means files matching BMAD
  artifact naming (stories, plans, planning/implementation artifacts) or the BMAD config folder —
  the observation names what was seen, it does not deep-inspect prose content.
- Checkbox grammar is the existing task checkbox syntax already used for `tasks.md` parsing; no new
  syntax is introduced for story files.
- No migration flag is provided; previously invisible repos gaining content is accepted as normal
  minor-version behavior with the durable-anchor-miss posture documented.
