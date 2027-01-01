# Framework naming conventions — folder-as-identity (feature 031)

Every discovered task file carries an optional **feature name** (`Feature_Name`): the
framework's *feature folder* is the identity, and the tracker title, project routing hint,
and duplicate-title census all key off it. Feature 031 audited all seven built-in adapters
against the rule "the folder that owns the feature binds the name — an inner directory
never outranks it" and corrected the two rows that violated it. The normative contracts are
[`specs/031-feature-scope-task-naming/contracts/feature-name-derivation.md`](../specs/031-feature-scope-task-naming/contracts/feature-name-derivation.md)
and
[`contracts/heading-task-policy.md`](../specs/031-feature-scope-task-naming/contracts/heading-task-policy.md);
the audit is research R2 of that spec.

## Per-framework table

| Framework | Feature folder | Derivation rule (0.14.0) | Example path → name | 031 audit verdict |
| --- | --- | --- | --- | --- |
| `kiro` | `.kiro/specs/<feature>/` | `segment-under-base` | `.kiro/specs/auth/sub/tasks.md` → `auth` | **CORRECTED** (was `parent-dir`: the inner `sub` outranked the feature folder) |
| `spec-kit` | `specs/<NNN-feature>/` or `spec/<NNN-feature>/` | `segment-under-base` | `specs/042-cli/tasks.md` → `042-cli` (unchanged for canonical files) | **CORRECTED** (same class; canonical `specs/<NNN-feature>/tasks.md` results are byte-identical; spec-kit `T###` local ids are untouched) |
| `open-spec` | `openspec/changes/<id>/` (also `open-spec/`, `specs/` markers) | `segment-after` — **deepest marker wins**, archive pass-through, never-a-marker-word guard | `openspec/changes/add-auth/specs/x/tasks.md` → `add-auth`; `openspec/changes/archive/2026-11-30-add-auth/tasks.md` → `2026-11-30-add-auth`; `docs/changes/migrate/tasks.md` → `migrate` | **CORRECTED** (was first-match: a repo root named `changes` above the real marker mis-derived; archived changes are named by their DATED segment, never by the literal `archive`) |
| `bmad` | BMAD feature folder (039) — `_bmad-output/<sub>/​<feature>/…`, `bmad/<feature>/…` | `parent-or-basename` with the 039 A-039-2 `structuralSegments` guard (scaffold segments pass through; reaching a base or the root keeps the basename fallback) | `docs/features/payments/tasks.md` → `payments`; `docs/notes.md` → `notes`; `_bmad-output/implementation-artifacts/payments/stories/story-1-1.md` → `payments` | **EXEMPT** (031) — 039 refined the rule with the structural guard; non-structural parents are byte-identical to 0.13.x |
| `spec-kitty` | `kitty-specs/<mission>/` | `segment-under-base` | `kitty-specs/launch/tasks/WP01/x.md` → `launch` | **EXEMPT** — intentional per 022 A-022-1 R3 (mission under the specs root; deeper `tasks/` folders never name) |
| `spec-superpower` | none — the plan FILE is the identity | `date-stripped-basename` | `docs/superpowers/plans/2026-11-09-auth.md` → `auth`; archive segment (038): `docs/archive/plans/2026-11-09-auth.md` → `auth` — `plans`/`archive` NEVER name a feature | **EXEMPT** — file-as-plan by design (018 FR-003); `identityFileScope` keeps same-name plans collision-free; naming is filename-only, so the 038 archive root needs no per-root rule |
| `generic` | configured `specsBaseDirectories` | `parent-dir` beneath a base | `specs/auth/tasks.md` → `auth` | **EXEMPT** — the 005/026 generic contract literally defines `Feature_Name` as the immediate parent directory; there is no framework feature folder to violate |

Rules that find no feature folder (path outside every base, marker at end of path,
candidate is a marker word) yield **no feature name**: titles carry no prefix and such
tasks group under `(no feature)` in the duplicate-title census.

### open-spec `segment-after` semantics (deepest marker)

The marker set is `["openspec/", "changes/", "specs/"]`. Occurrences are considered
**deepest-first**; a candidate is valid when a segment follows it (a file sits below),
the candidate is not itself a marker word, and the candidate is not the pass-through
segment `archive`. When the candidate is `archive` and a dated sub-folder sits directly
below it, that dated id is the name (archived changes keep their dated folder identity).
No valid candidate ⇒ no feature name.

## Structural headings (kiro and open-spec only)

Two adapters declare `structuralHeadings: true` — **kiro** and **open-spec**. For them,
heading treatment is governed by the workspace-wide `headingTaskPolicy` key (see
[configuration reference](configuration-reference.md)):

- `container` (default): each task file yields one **rollup** issue (the file's title
  heading, or a synthesized `Tasks` rollup when the file has none) and one **group** issue
  per section heading; checkboxes parent under their group, groups under the rollup.
- `structure`: only the rollup survives as an issue; section headings become `groupHeading`
  display metadata on the section's checkbox issues — nothing group-shaped reaches the tracker.

Every other adapter (including `generic` and custom adapters without the flag) keeps
0.13.x heading treatment exactly, under both policy values. Checkbox grammar, local-id
stripping, and issue-ref parsing are byte-unchanged everywhere (FR-006).

When two task files in one feature would produce the same rollup title, every file after
the first in ascending path order qualifies its title with its basename — `Tasks
(follow-ups)` — stably across runs and already-prefixed text is never double-prefixed.

## Built-in template exclusions

Template subtrees never yield tasks with zero consumer configuration, and consumer
`skipDirectories` keeps working alongside them (the union is per enabled adapter — disabling
the owning adapter drops its entry):

| Adapter | Entry | Scope |
| --- | --- | --- |
| `open-spec` | `templates` | directory NAME at any depth — every `…/templates/…` subtree |
| `kiro` | `.kiro/settings/templates/` | root-relative directory prefix |

Placeholder hygiene is universal: a heading title span or checkbox title that is empty
after HTML-comment and whitespace removal is recorded as an exclusion
(`reason: "placeholder"`) and never becomes a task under any adapter or policy.

## Consequence for existing trackers (0.14.0)

Corrected derivation changes `featureName` for affected files, which **re-keys their stable
UUIDs**. There is no migration tooling, no compatibility mode, and no `legacy` policy value
(explicit direction, spec Clarifications 2026-12-29). On previously synced trackers the
re-keyed rows land under the existing durable-anchor-miss posture: checkpoint miss →
re-bootstrap, and orphaned tracker rows surface in the report's unmapped-issues section.
