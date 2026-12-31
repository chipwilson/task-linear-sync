# Feature Specification: Fix Done-Status Derivation for Marked-Complete Tasks and Checkmark-Free Titles

**Feature Branch**: `034-fix-done-status-derivation`

**Created**: 2026-12-31

**Status**: Draft

**Input**: User description: "I Want to address a defect. For speclit repos such as https://github.com/owainow/speckit-to-issue there are a number of issues created in linear with a green checkmark in the description and all of the acceptance criteria within them checked, but the issues themselves are in the "Backlog" status instead of "Done." Fix the status derivation, and don't include the green checkmark in the titles for done tasks, as that is represented by the status in linear"

**Amendment (2026-12-31)**: User description: "some tasks in the referenced repo contain '- Status: ✅ Complete' in the description of the task but still do not map to 'Done' — update this feature to treat the status line as overriding all other mechanisms if it is present — for example a status line indicating complete will map to a Linear done state even if the acceptance criteria under it are not marked completed/checked."

**Amendment 2 (2026-12-31)**: User description: "adjust this 'and a recognized unfinished line (In Progress, Blocked, Pending, …) maps to Backlog' — this is wrong. A recognized started but unfinished status should map to 'In Progress' in linear."

**Amendment 3 (2026-12-31)**: User description: "034 is still not right, this is how I think the status mapping should work: If the 'Status' line is present, it overrides all other status determination mechanisms. Started-but-unfinished: (🔄 In Progress, Blocked, WIP) team's started state maps to Linear's 'In Progress'; (In Review) team's review state maps to Linear's 'In Review'; Not-started/abandoned (Pending, Not Started) maps to Linear's 'Backlog' state; (To Do) maps to Linear's 'To Do' state; (Cancelled) team's cancelled state maps to Linear's 'Cancelled'; Unrecognized (e.g. Deployed) no override + visible status-line-unrecognized label (never a silent guess). Also, and most importantly, this feature needs to make this mapping completely configurable by the user in a way that will work for any of the supported SDD frameworks and will support mapping any framework status to any status set the user defines in Linear."

**Amendment 4 (2026-12-31)**: User description: "034 and ensure that all of the supported SDD framework adapters utilize the new mapping configuration in a consistent way."

## Introduction

In the spec-kit family of repositories, a common task style has no checkbox of its own: the task is a
heading (for example `### T001: Create project structure`) whose body carries metadata and an
**Acceptance Criteria** checklist. That community's tooling convention (mirrored by the reference
repository's documented completion-detection rule) marks such a task **complete** in either of two
ways: a green-checkmark marker (`✅`) at the end of the task title, or **all** acceptance-criteria
checkboxes in the task body checked (`- [x]`).

Today the sync recognizes only one completion signal: a task's own checklist box. Header-style tasks
never have one, so they are read as perpetually incomplete no matter how the author marked them. The
observable defect on a live board: issues for clearly finished work sit in the team's **Backlog**
state while their mirrored descriptions show a `✅` and fully checked acceptance criteria, and the
checkmark is additionally carried into the issue **title**, where it duplicates — and contradicts —
the state Linear itself shows.

This feature fixes both halves: completion recognition gains the two convention signals (so state
derivation routes marked-complete tasks to the team's configured completion state), and presentation
drops the checkmark from issue titles (the tracker's state is the canonical completion indicator).

The amendments add a third, higher-priority signal found in the same repository family: an explicit
**status line** in the task body — for example `- Status: ✅ Complete`. A recognized status line
states the author's intent directly and therefore **overrides all other status-determination
mechanisms**. Its value selects one of **six status classes**, each mapped to a workflow state the
team chooses in their tracker:

| Status class | Default recognized values | Default tracker state (Linear names) |
|---|---|---|
| done | `✅`, Complete, Completed, Done | **Done** |
| started | 🔄 In Progress, Blocked, WIP | **In Progress** |
| review | In Review | **In Review** |
| todo | To Do | **To Do** |
| backlog | Pending, Not Started | **Backlog** |
| canceled | Cancelled / Canceled | **Canceled** |

Most importantly (Amendment 3), **the mapping is fully user-configurable**: both sides — which
recognized words belong to which class, and which of the team's own workflow states each class
places issues in — are per-team configuration with the defaults above as the out-of-the-box values.
This makes the feature work for any supported spec-driven-development framework (whose tasks may
use their own status vocabularies) and for any status set the user defines in their tracker, with
no code change. Values that match neither the built-in vocabulary nor the user's configured
vocabulary remain **unrecognized**: no override, and a visible report label — never a silent guess.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Marked-complete tasks land in Done; status lines place all six classes (Priority: P1)

A maintainer syncs a spec-kit-style repository whose header-style tasks are marked finished — some by
a trailing `✅` on the task title, some by checking every acceptance-criteria box in the task body,
and some by an explicit status line in the task body (for example `- Status: ✅ Complete`), which
decides even when the criteria beneath it are unchecked. After one apply, every such task's issue
carries the team's configured completion state (e.g. "Done"); incomplete tasks (no recognized status
line, marker absent and criteria not all checked) still land in the configured backlog state.
Status lines place the other classes: started work goes to the team's started state ("In Progress"),
work under review to the review state ("In Review"), `To Do` to the todo state ("To Do"), pending /
not-started work to the backlog state, and cancelled work to the canceled state — each overriding
every other mechanism, including the task's own checkbox. Repositories already synced under the
defective behavior self-heal: the next apply moves the stranded Backlog issues.

**Why this priority**: This is the reported defect and the core trust promise — the board must tell
the truth about work at every stage, not just finished work. Every affected repository keeps showing
finished, started, and in-review work as not started until this lands.

**Independent Test**: Bootstrap and then re-apply a fixture with header-style tasks in each state
(marker-only complete, all-criteria-checked complete, status-line complete with unchecked criteria,
status-line started with a checked box, status-line review with a marker, status-line todo,
status-line backlog, status-line canceled, partially checked, bare) on a clean tracker project;
assert the first apply places every task in the state its class maps to by default, with the status
line overriding boxes/markers/criteria; seed a Backlog-stranded variant and assert one further apply
moves it to completion; flip a status from backlog to started and assert a direct Backlog → In
Progress move.

**Acceptance Scenarios**:

1. **Given** a header-style task with a trailing `✅` on its title line and no criteria boxes, **When** a fresh apply creates its issue, **Then** the issue is created directly in the routed team's configured completion state.
2. **Given** a header-style task whose body lists acceptance criteria and every criterion is checked, **When** a fresh apply creates its issue, **Then** the issue is created directly in the completion state even without any `✅` marker.
3. **Given** the same task with one criterion left unchecked and no marker, **When** the apply runs, **Then** the issue lands in the configured backlog state.
4. **Given** an already-synced issue stranded in the backlog state while its task is marked complete, **When** the next apply runs, **Then** the issue moves to the completion state.
5. **Given** a completed task later re-opened (marker removed and criteria no longer all checked), **When** the next apply runs, **Then** the issue moves back to the configured backlog state.
6. **Given** a checklist-style task that has its own checkbox and **no** status line, **When** any apply runs, **Then** its state is driven solely by that checkbox, exactly as today — the new marker/criteria signals never change its outcome.
7. **Given** a header-style task whose body contains a complete status line (for example `- Status: ✅ Complete`) while its acceptance criteria are all unchecked and its title has no marker, **When** the apply runs, **Then** the issue is created in — or moves to — the configured completion state (the status line overrides the unchecked criteria).
8. **Given** a task whose status line is a started-class value (`🔄 In Progress`, `Blocked`, or `WIP`) while other completion signals are present (a checked box, a trailing marker, or fully checked criteria), **When** the apply runs, **Then** the issue is placed in the team's started state (default "In Progress") — overriding every other mechanism, including the task's own checkbox.
9. **Given** a task whose status line is a review-class value (`In Review`) while other completion signals are present, **When** the apply runs, **Then** the issue is placed in the team's review state (default "In Review"), again overriding every other mechanism.
10. **Given** tasks whose status lines are `To Do`, `Pending`/`Not Started`, and `Cancelled` respectively, each with a trailing marker and fully checked criteria, **When** the apply runs, **Then** they are placed in the team's todo state (default "To Do"), backlog state (default "Backlog"), and canceled state (default "Canceled") respectively — each class overriding every other mechanism.
11. **Given** a task whose status line carries a value matching neither the built-in nor the configured vocabulary (for example `Deployed` with no configuration for it), **When** the plan is built, **Then** the status line contributes no status decision, the other mechanisms decide as if no status line existed, and the run visibly reports the line as unrecognized (never a silent guess in either direction).
12. **Given** a synced task whose status line changes between applies — in any direction among all six classes (for example `To Do` → `In Progress` without completing, or a `✅ Complete` task pulled back to `🔄 In Progress`, or `In Progress` → `Cancelled`) — **When** the next apply runs, **Then** the issue moves to the class's mapped state — including direct moves between any pair of the six states that never pass through Done.

---

### User Story 2 - Checkmark-free titles, on new and existing issues (Priority: P2)

The same maintainer looks at the board: no issue title carries a green checkmark, because the issue's
state already says "Done". Titles of marked-complete tasks present cleanly (for example
`Feature-Auth: Create project structure`, not `... ✅`), with every other title character preserved.
Issues previously synced with a checkmark in their title are renamed to the clean form on the next
apply — in the same run that moves them to Done. The source task files keep their checkmarks
untouched.

**Why this priority**: Second because it is the visible half of the fix: once statuses become Done, a
title-embedded `✅` is redundant clutter that contradicts the board's own vocabulary, and stale
checkmark titles would linger on every already-synced issue without the rename.

**Independent Test**: Apply a fixture containing marked-complete header tasks; assert zero issue
titles contain `✅` and the remainder of each title is byte-identical to the source title minus the
marker and its separating whitespace; after a further apply confirm the source heading still carries
the marker while the presented title does not.

**Acceptance Scenarios**:

1. **Given** a marked-complete header-style task whose heading ends in `✅`, **When** its issue is created, **Then** the issue title excludes the marker and preserving spacing, every other title character is unchanged.
2. **Given** an existing synced issue whose title ends in `✅` and whose task is marked complete, **When** the next apply runs, **Then** the issue is renamed to the marker-free title and its state moves to the completion state in the same run (both channels, neither dropped).
3. **Given** the marker-free presentation, **When** the sync writes content back to the task files, **Then** the source heading still carries the marker byte-for-byte — presentation-only removal, never a rewrite of the author's completion signal.
4. **Given** a title where `✅` appears mid-title rather than as the trailing marker (for example `T009: ✅ is not a valid prefix here`), **When** the issue title is presented, **Then** it is left intact — only the trailing marker is a completion marker and only it is removed.

---

### User Story 3 - Stable, honest, gated convergence (Priority: P3)

An integrator (human or CI) re-runs the sync on an unchanged repository: a second plan reports zero
further state or title changes (no flip-flopping, no drift), and the run report honestly lists the
state moves and renames it applied. Existing safety governance is untouched: state changes remain
spec→tracker only, gated by the apply flag, confirmation key, and the state-mapping switches — with
state mapping disabled, the new completion signals change nothing on the board.

**Why this priority**: Stability and honesty are the acceptance floor that makes the fix shippable;
they extend guarantees the engine already makes for checkbox-driven state, so they are lower-risk
than P1/P2 but must be verified.

**Independent Test**: Apply a fixture to convergence, then plan/apply twice more; assert zero state or
title operations in the follow-up runs and byte-identical task files; run once with state mapping
disabled and assert zero state mutations while descriptions and titles still sync.

**Acceptance Scenarios**:

1. **Given** a repository fully synced by this feature, **When** any further apply runs with no upstream edits, **Then** the plan proposes zero state or title changes and the task files remain byte-identical.
2. **Given** an apply that moves states and renames titles, **When** the run report is produced, **Then** each such change appears in the report (state moves and renames are visible, not silent).
3. **Given** state mapping disabled (globally or for the routed team), **When** an apply runs over marked-complete tasks, **Then** no state mutation is attempted; completion is still reflected in reporting only.
4. **Given** board edits to an issue's state (someone drags it to another column), **When** the sync runs, **Then** no state is ever written back into the task file — completion flows in one direction, from task files to the board (today's guarantee, unchanged).

---

### User Story 4 - Fully configurable status mapping for any framework and any board (Priority: P1)

A team lead uses a supported SDD framework whose tasks carry status vocabularies beyond the built-in
defaults (for example `Under Review`, `Ship It`, or non-English statuses), and their tracker workflow
defines its own state names (for example "Actives" for started work, "On Hold" for blocked,
"Released" for finished). They configure the mapping — per team — to say which recognized status
words mean which status class and which of their own workflow states each class uses. After the next
apply, every status line resolves through their configuration: their words are recognized (including
values the built-in vocabulary considered unknown, such as `Deployed`), and issues land in the
states they named. Nothing is hard-coded to any tracker's state names or to any one framework's
vocabulary; changing the configuration later re-converges previously synced tasks onto the new
targets. And the consistency promise (Amendment 4): **every supported framework adapter** — bmad,
spec-kit, open-spec, kiro, spec-superpower, spec-kitty, generic — uses this one configuration the
same way: same recognition, same resolution, same boundaries.

**Why this priority**: The requester named this the most important part of the amendment — the
correctness of US1 only extends as far as the mapping covers the team's actual framework and board.
A hard-coded mapping would re-create the same defect in every repository family or workflow the
defaults do not cover.

**Independent Test**: On a fake tracker whose workflow uses six custom-named states, configure the
six class → state mappings plus vocabulary entries that add framework words and map a previously
unrecognized value (`Deployed`) directly to one of the team's states; apply and assert every task
lands in the configured state and `Deployed` is no longer reported as unrecognized; change one class
mapping between applies and assert previously placed tasks move to the newly mapped state, then
converge.

**Acceptance Scenarios**:

1. **Given** a team configuration mapping each of the six status classes to arbitrary workflow-state names defined in their tracker, **When** an apply runs, **Then** every status-driven task is placed in the team's own named state for its class — no built-in state name is assumed to exist.
2. **Given** a vocabulary configuration adding a framework-specific word to a class (for example `Under Review` → review), **When** a task's status line uses that word, **Then** it is recognized and placed through that class's mapped state, exactly like a built-in word.
3. **Given** a vocabulary configuration mapping a value with no built-in class (for example `Deployed`) directly to one of the team's workflow states, **When** the apply runs, **Then** the task is placed in that state and no unrecognized label is reported.
4. **Given** a user vocabulary entry for a word the built-in defaults also classify (for example `Blocked` → the team's "On Hold" state instead of the started class), **When** the apply runs, **Then** the user's entry decides — configured entries shadow the built-in defaults for the same value.
5. **Given** configuration that names only some entries, **When** an apply runs, **Then** every unmentioned entry keeps its platform default (partial configuration deep-merges; no entry silently disappears).
6. **Given** a configuration naming a workflow state that does not exist in the routed team's live workflow, **When** the plan is built, **Then** the existing plan-time validation failure posture applies (loud, sanitized, conflict decision) — never a silent fallback to another state.
7. **Given** two teams with different status-mapping configurations routed from the same workspace, **When** each team's tasks sync, **Then** each resolves only through its own configuration (per-team isolation).
8. **Given** a previously synced task whose class-to-state configuration changes between applies (the class mapping or the word entry changes), **When** the next apply runs, **Then** the task's issue moves to the newly mapped state and subsequent runs are stable — configuration changes converge exactly like author edits.
9. **Given** tasks carrying status lines produced by **every supported framework adapter** (bmad, spec-kit, open-spec, kiro, spec-superpower, spec-kitty, generic), in either task style (heading or checklist), **When** the sync runs, **Then** the same configurable mapping applies uniformly — recognition, class, resolved state, and labels are identical for equivalent status-line content regardless of which adapter discovered the task.
10. **Given** the same status-line fixture content detected through each of the seven adapter profiles, **When** plans are compared, **Then** every adapter yields byte-identical derived facts (recognized value, class, target state, labels) for the equivalent tasks, structural-container adapters included; and for every adapter, work-package document tasks keep their dedicated mission-event authority and ignore status-line mapping entirely.

---

### Edge Cases

- **Partially checked criteria** (some `- [x]`, one `- [ ]`), no marker, no status line → incomplete; backlog state.
- **No criteria and no marker** → incomplete; backlog state (today's behavior preserved).
- **Empty criteria list** (a "criteria" heading with no checkbox items) → counts as no criteria, not "all checked"; incomplete.
- **Checkboxes inside fenced code blocks** in a task body are sample content, not criteria — they never affect completion.
- **Any checkbox item counts as a criterion**: every `- [ ]`/`- [x]` item in the task's own body counts toward the all-checked test; nested content belonging to child tasks is assessed per child, never against the parent.
- **Own-checkbox tasks** (checklist style, no status line): the task's own box is sole authority even when its body has fully checked criteria or a trailing marker — prevents silent disagreement between an author's explicit unchecked box and derived signals. A trailing `✅` on such a task's title is ordinary title text: not a completion signal, and not stripped (presentation changes are scoped to tasks whose marker was consumed as their completion signal). **Exception:** a recognized status line beats the own box (the amendment's explicit-override rule).
- **Status-line forms**: `- Status: ✅ Complete`, `- **Status:** ✅ Complete`, and `**Status**: Done` all count; the label is matched case-insensitively at the start of a body line, with an optional list bullet and optional emphasis markers. A `Status:` mention mid-sentence, inside a fenced code block, or inside a child task's own region does not count (fenced content and child-task lines are assessed where they belong, never against this task).
- **Multiple status lines** in one task body → the FIRST one (in reading order) decides; later status lines are treated as content.
- **Recognized values (six classes, configurable)**: values are compared after normalizing (case-folded, emoji and emphasis stripped, punctuation trimmed). Built-in defaults: done — a value containing `✅` or Complete/Completed/Done; started — In Progress/WIP/Blocked; review — In Review; todo — To Do; backlog — Pending/Not Started; canceled — Cancelled/Canceled. Each class maps by default to Linear's own state name (Done / In Progress / In Review / To Do / Backlog / Canceled). Both sides are configuration: teams may add word entries to any class, map a word straight to one of their own workflow states, and retarget any class to any state name they define. A configured entry for a value shadows the built-in default for that value. Anything matching neither vocabulary is unrecognized: no override, visible report label, other mechanisms decide.
- **A tracker workflow with different state names, extra states, or fewer states** is fully supported: only the class entries the team actually uses must name existing states, and every named state is validated against the live workflow before any mutation.
- **Adapter consistency (Amendment 4)**: an adapter may differ in HOW it finds tasks (headings, stories, checklists, structural containers) but never in how a found task's status line is classified or placed — equivalent `- Status:` content under bmad, spec-kit, open-spec, kiro, spec-superpower, spec-kitty, or generic produces identical outcomes. Where an adapter's tasks carry extra decorations (structural rollups, story identifiers), recognition still operates on the task's final parsed title/body spans, so the grammars see the same input shape everywhere; a status line on a structural container decides for that container exactly as for any heading task.
- **A configured state name missing from the live workflow** → the existing plan-time validation failure posture applies (loud, sanitized, no guess) for that class — never a silent fallback to another state, and other classes' tasks are unaffected.
- **Configuration changing between applies** → tasks whose last-synced mapped state differs from the newly resolved one move on the next apply (convergence), then stabilize; stable configuration produces zero changes.
- **A status line inside a work-package document** (the style whose completion is driven by mission workflow events) does NOT override — that document style's dedicated status authority is untouched; the line remains mirrored content there.
- **Status line vs title marker disagreement** (status decides a non-done class, title ends in `✅`): the status line decides the state; the title presentation rule is unchanged (the marker is still stripped from the presented title when it is a consumed trailing marker for the heading style).
- **Marker variants**: only the trailing green checkmark emoji `✅` (with surrounding whitespace) is a completion marker; `✔`, `✓`, `☑` or a non-trailing `✅` are ordinary text.
- **Rollup/parent tasks**: assessed exactly like any other task by their own signals; parent-child relationships and naming rollups behave as today.
- **State mapping enabled but the configured completion state missing/invalid on the live team** → the existing plan-time validation failure posture applies (loud, sanitized, no guess), never a silent fallback to Backlog.
- **Same-run title + state change** → both must apply; a state move must not freeze the rename channel (the lesson retained from 025).
- **Matching**: title presentation changes must not orphan already-paired issues — an issue already matched to a task stays matched across the marker-free rename.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: For a task with no checkbox of its own, the sync MUST treat a green-checkmark completion marker (`✅`, with surrounding whitespace) at the END of the task's title line as a completion signal.
- **FR-002**: For a task with no checkbox of its own whose body contains one or more checkbox items outside fenced regions (its acceptance criteria), the sync MUST treat it as complete when and only when every such item is checked; any unchecked item keeps the task incomplete. A body with zero checkbox items yields no completion from this signal.
- **FR-003**: A task that HAS its own checkbox MUST derive completion solely from that checkbox when no recognized status line is present; FR-001/FR-002 signals never override the checkbox. Behavior for checklist-style (spec-kit current format, kiro, etc.) tasks is unchanged. A recognized status line overrides the checkbox per FR-015–FR-016b.
- **FR-004**: Completion and status placement MUST resolve through the configured per-team workflow-state machinery: the completion (done) state for complete tasks, the backlog state for incomplete ones, and — for status-line-driven tasks — the state the team's status mapping assigns to the value's status class across all six classes (done / started / review / todo / backlog / canceled). Every target MUST be a configured state NAME resolved against the live workflow at plan time — no built-in state identifiers, no tracker→spec reverse mapping.
- **FR-005**: Creating an issue for a task whose target (by any signal, any class) is not the backlog MUST place it directly in its mapped state (the checked-create path), never backlog-then-move.
- **FR-006**: For an already-synced issue whose task's resolved target differs from the last-synced one, the next apply MUST move the issue to the newly resolved state (self-healing stranded issues without operator intervention, including recovery from the pre-fix Backlog stranding).
- **FR-007**: Reversal MUST work both ways: when a task's derived status regresses (marker removed and criteria not all checked, box unchecked, or a status line moving to an earlier class), the next apply MUST move the issue to the regressed class's mapped state.
- **FR-008**: The presentation title of a task whose title line carries a trailing completion marker consumed as its completion signal MUST exclude that marker and its separating whitespace; every other title character MUST be preserved byte-for-byte. Mid-title occurrences of the marker are never removed.
- **FR-009**: An existing synced issue whose title ends in the marker MUST be renamed to the marker-free presentation on the next apply, and a run that both renames and moves state MUST apply both channels.
- **FR-010**: Write-back MUST preserve source task files byte-for-byte: presentation stripping MUST never remove the marker from the source document, and repeated applies over unchanged inputs MUST produce zero further changes (idempotent, no title degradation across runs).
- **FR-011**: The issue description MUST continue to mirror the task's source content faithfully, including the marker and checked criteria wherever they appear in the body — this feature changes completion derivation, status placement, and title presentation only, not description content.
- **FR-012**: All existing governance continues to apply unchanged: apply flag + confirmation key, state-mapping switches (global and per-team), plan-time validation with sanitized failures, the security screener on all propagated text, and encrypted journaled apply with rollback. With state mapping disabled, FR-004–FR-007 and all status-driven placement MUST produce zero state mutations.
- **FR-013**: Plans and run reports MUST surface the derived-completion/status state moves and marker renames the same way checkbox-driven changes are surfaced today (visible in plan rows and post-apply reporting, never silent), naming the status class that decided a status-driven placement.
- **FR-014**: For heading-style and checklist-style tasks, the sync MUST recognize an explicit **status line**: a body line (below the task's own line, outside fenced regions, not belonging to a child task's own region) whose label is `Status:` at line start — optionally preceded by a list bullet and optionally emphasized (bold/italic), matched case-insensitively — followed by a value. The FIRST recognized status line in reading order decides; a mid-sentence `Status:` mention never counts.
- **FR-015**: When a status line's value is recognized (by the built-in vocabulary or the team's configured vocabulary) as the done class, the task MUST be derived complete and mapped to the done class's state, **overriding every other status-determination mechanism** — unchecked or partially checked acceptance criteria, an absent title marker, and a task's own checkbox.
- **FR-016**: When a status line's value is recognized as the started class (built-in defaults: In Progress, WIP, Blocked), the task MUST be placed in the team's started-class state (default "In Progress"), **overriding every other mechanism**, including a checked own box, a trailing title marker, and fully checked criteria.
- **FR-016a**: When a status line's value is recognized as the review class (built-in default: In Review), the task MUST be placed in the team's review-class state (default "In Review"), with the same total override.
- **FR-016b**: When a status line's value is recognized as the todo, backlog, or canceled class (built-in defaults: To Do; Pending / Not Started; Cancelled / Canceled), the task MUST be placed in the team's mapped state for that class (defaults "To Do", "Backlog", "Canceled"), with the same total override.
- **FR-017**: When a status line's value matches neither the built-in vocabulary nor the team's configured vocabulary, the status line MUST contribute no status decision (other mechanisms apply exactly as if it were absent) and the plan/run MUST visibly report the line as unrecognized — never a silent guess in either direction.
- **FR-017a**: Status-driven placement MUST be tracked as the last-synced resolved workflow state per task across runs: a change of the task's class (any pair of the six, in either direction — including Backlog → started without ever completing), and a change of the team's configuration that resolves a task to a different state, MUST be detected and applied on the next run; a stable task under stable configuration MUST produce no further changes (no flip-flop).
- **FR-018**: The status-line override applies to heading-style and checklist-style tasks only; for work-package document tasks the dedicated mission-event status authority remains sole and untouched, and any status-line text in those documents stays faithfully mirrored content. Status lines never affect issue titles, and issue descriptions continue to mirror the source body byte-faithfully including the status line itself.
- **FR-019**: The status-class → workflow-state mapping MUST be fully configurable per team for all six classes, each class assignable to ANY workflow-state name the team defines in their tracker. The platform defaults are the six default state names above (done/backlog/todo/started aligned with the team's existing workflow-state identities); partial configuration keeps defaults for unmentioned classes, and configuration composes with the existing per-team configuration chain.
- **FR-020**: The recognized-value vocabulary MUST be fully configurable per team: teams can add word entries (each entry assigning a recognized value to a status class or directly to one of their workflow states) and override built-in classifications; a configured entry for a value takes precedence over the built-in default for that value (compared under the same normalization: case-folded, emoji/emphasis-stripped, punctuation-trimmed). With no configuration, the built-in defaults above apply.
- **FR-021**: The configurable mapping MUST apply uniformly across ALL supported SDD framework adapters — bmad, spec-kit, open-spec, kiro, spec-superpower, spec-kitty, and generic — and both task styles (heading and checklist): framework-specific vocabularies are met by configuration, never by per-framework hard-coding.
- **FR-022**: Every state name named by the status mapping (class defaults, class overrides, or direct word entries) MUST be validated against the routed team's live workflow at plan time using the existing validation posture; an unresolvable name fails loudly and sanitized with a conflict decision — never a silent fallback, and never affecting tasks whose classes resolve cleanly.
- **FR-023**: The existing state-mapping switches remain the gate: with mapping disabled (globally or per team), zero state mutations result from status lines even when fully configured.
- **FR-024**: Every supported framework adapter MUST utilize the status-mapping configuration in a CONSISTENT way (Amendment 4): one shared recognition grammar applied after adapter-specific extraction (so equivalent status-line content produces identical recognized values, classes, targets, and labels under every adapter), one shared resolution of the team's configuration, no adapter-specific status vocabulary, state mapping, or override logic, and the same scope boundaries everywhere (status-line override applies to heading and checklist tasks of any adapter; work-package document tasks of any adapter keep their dedicated mission-event status authority and never consult the status mapping).

### Key Entities

- **Completion Assessment**: the per-task derived fact — its status class and resolved workflow-state target — together with the signal that decided it: a recognized status line (highest precedence, overriding all), the task's own checkbox (when present and no status line), a trailing title marker, or an all-checked body criteria list. Non-status tasks keep the two-class model (done / backlog).
- **Status Line**: an explicit `Status:`-labeled body line stating the author's status intent (for example `- Status: ✅ Complete`); its recognized value places the task in the state its status class maps to — one of six classes (done, started, review, todo, backlog, canceled) — beating every other mechanism for heading-style and checklist-style tasks; unrecognized values fall back to the other mechanisms with a visible report label.
- **Status Mapping** (new, configurable per team): the table assigning each of the six status classes to one of the team's workflow-state names, plus the vocabulary table assigning recognized values to a class or a state; platform defaults ship the behavior above; validation, per-team scoping, and gating follow the existing workflow-state machinery.
- **Acceptance Criterion**: a checkbox item in a task's own body (outside fenced regions, not belonging to a child task); the task's completion-under-criteria is the conjunction over all of them.
- **Completion Marker**: the trailing `✅` on a task title line — a completion signal AND, once consumed, no longer part of the presented title (though it remains in the source).
- **Presented Title**: the issue title shown to the tracker — the derived title with the consumed marker removed; write-back restores the source bytes exactly.
- **State Mapping** (existing): configured per-team completion/backlog (and todo/started) workflow-state identities; this feature extends it with the six-class status mapping and per-team vocabulary, reusing its resolution, validation, and gating machinery.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: On a spec-kit-style fixture of header-style tasks completed by marker and/or fully checked criteria, 100% of those tasks' issues carry the configured completion state after a single apply — and 0% of incomplete tasks do.
- **SC-002**: For a repository previously synced under the defective behavior, 100% of issues stranded in the backlog state behind marked-complete tasks move to the completion state, and 100% of issue titles ending in the marker lose it, within one apply run after the fix.
- **SC-003**: 0% of presented issue titles in a fully synced spec-kit-style repository contain a trailing completion checkmark.
- **SC-004**: Repeated applies over unchanged task files report zero state or title changes and leave the task files byte-identical (no flip-flop, no drift, across at least three consecutive runs).
- **SC-005**: Regression guard — syncing a checklist-style (own-checkbox) task repository shows zero state, title, or description differences against its pre-fix baseline.
- **SC-006**: On the reference repository family's status-line fixtures with default configuration, 100% of tasks per status class (done/started/review/todo/backlog/canceled) map to that class's default state even against contradicting boxes, markers, or criteria; 100% of unrecognized status-line values are reported visibly and change no state on their own; every class change between applies lands on the board within one apply, and a stable status yields zero further changes.
- **SC-007**: On a fixture team whose tracker workflow uses six entirely custom state names and whose framework uses a status vocabulary absent from the built-in defaults, 100% of status-line tasks reach the user-configured states purely through configuration — zero code changes, zero unrecognized labels for configured values — and 100% of tasks affected by a later mapping change move to the newly mapped states within one apply, then converge.
- **SC-008**: Across the seven supported framework adapters, an identical status-line fixture produces identical outcomes in 100% of comparable cells (same recognized class, same target state, same labels) under default AND custom configuration — adapter consistency is demonstrated by an automated matrix, not assumed — and 0 work-package document tasks anywhere consult the status mapping.

## Assumptions

- The completion signals follow the documented spec-kit-family convention (the reference repository's completion-detection rule): a `✅` in/after the task title OR all acceptance criteria checked — either alone suffices; the user's report shows tasks with both.
- `✅` (the green checkmark emoji), trailing the title with surrounding whitespace, is the marker; other glyphs (`✔`, `✓`, `☑`) and mid-title occurrences are ordinary text. This mirrors the convention as written and avoids fuzzy matching that could mangle legitimate titles.
- "Acceptance criteria" means the checkbox items in the task's own body (fenced code excluded, child-task content assessed per child).
- The user's complaint targets Backlog-stranded *statuses* and checkmark *titles*; the description's faithful mirror of the source (marker and checked boxes included) is intended behavior and stays.
- Tasks with their own checkbox keep today's checkbox-only completion semantics when no status line is present; the reported defect affects header-style tasks, and letting derived signals contradict an explicit unchecked box would risk the reverse defect (finished-looking issues the author deliberately reopened).
- Applies uniformly to header-style tasks regardless of which adapter discovered them — all seven supported frameworks (bmad, spec-kit, open-spec, kiro, spec-superpower, spec-kitty, generic): the signals are shared Markdown conventions, not adapter-specific grammar. Amendment 4's consistency requirement is met by construction (one recognizer runs after adapter-specific extraction, over the task's final parsed spans) and proven by the automated adapter matrix; adapters that group tasks under structural containers get no special-casing — their containers are ordinary heading tasks for status purposes.
- Recovery of stranded issues relies on the existing sync pairing (durable identity): issues created by the tool with recorded run state; issues created entirely outside the tool are matched under existing matching rules and converge like any other matched pair.
- Depends on existing machinery plus one new configuration surface: parsing (completion inputs), title derivation (presentation), and the engine's state mapping, validation, journaling, and reporting (004/005/006/008/024/025 contracts) are reused; the NEW surface is the per-team status mapping (class→state table + vocabulary) required by Amendment 3, which follows the existing per-team configuration, defaults, validation, and gating patterns. No tracker-side or schema migrations are required.
- Amendment defaults (status line): the recognized label is `Status:` at body-line start (optional bullet, optional bold/italic, case-insensitive) because that is the shape observed in the referenced repositories (`- Status: ✅ Complete`); the six-class default vocabulary is the user's stated table — done: Complete/Completed/Done (or `✅`), started: In Progress/WIP/Blocked, review: In Review, todo: To Do, backlog: Pending/Not Started, canceled: Cancelled/Canceled — all overridable, and the honest fallback for anything else (no override + visible report label) follows the tool's established never-guess posture.
- `Failed` is classified under the canceled class by default (abandoned work, consistent with the user's "not-started/abandoned" grouping; the requester's final table omitted it and configurability makes the choice reversible). Non-English or framework-specific words are met by configuration, not built-ins.
- The class → state defaults reuse the team's existing configured identities where they exist (done, backlog, todo, started/"In Progress") and add review ("In Review") and canceled ("Canceled") as the two new class targets, aligned with Linear's own default workflow names; teams with different boards override every entry.
- The state-mapping switches (global + per-team) remain the master gate; the status mapping adds placement targets, not a new mutation authority.
- Work-package document tasks keep their dedicated mission-event status authority: the status-line override deliberately excludes them, because two authorities over one issue's state would make sync order decide the outcome.
