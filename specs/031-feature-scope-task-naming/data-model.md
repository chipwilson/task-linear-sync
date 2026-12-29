# Phase 1 Data Model: Feature-Scoped Task-List Naming (feature 031)

**Feature**: `specs/031-feature-scope-task-naming/spec.md` | **Date**: 2026-12-29
Terminology follows the `specs/requirements.md` glossary (`Feature_Name`, `Stable_UUID`,
`Checkpoint`); research decisions R1–R10 as cited.

## 1. New configuration entity — `headingTaskPolicy`

| Member | Type | Default | Rules |
|---|---|---|---|
| `headingTaskPolicy` | `"container" \| "structure"` | `"container"` | Workspace-wide single value; deep-merged per existing precedence (built-in → config file → programmatic overrides); any other value — `"legacy"` included — refused before any parsing/mutation with a named diagnostic (`HeadingTaskPolicyConfigError`, load-time exit 3, 026 preset precedent). No migration flag, no compatibility value (scope removed 2026-12-29). |

- `container` — list-title heading = the file's single **rollup**; group headings =
  **group** containers (issue-tree parent level); checkbox items = leaves.
- `structure` — same single rollup; group headings = `groupHeading` metadata on the
  checkbox leaves of their section, never issues; checkbox items = leaves.
- Applies only to adapters with `structuralHeadings: true` (§2); other adapters are
  unaffected by the value.

## 2. Convention/adapter deltas (discovery)

| Member | Status | Meaning |
|---|---|---|
| `structuralHeadings` (conventions + `TaskFileAdapter` slice) | NEW optional boolean | `true` on the kiro and open-spec built-in rows; absent/false ⇒ 0.13.x heading treatment regardless of policy |
| open-spec `featureNameRule` | semantic change | `segment-after` = deepest-marker + `archive` pass-through + never-marker guard (R1; contract feature-name-derivation C1) |
| kiro / spec-kit `featureNameRule` | rule change | `parent-dir` → `segment-under-base` (R2 audit; canonical layouts unchanged) |
| open-spec `frameworkSpecificExclusions` | NEW entry | `["templates"]` — bare entry, directory name at any depth = `**/templates/**` (R8) |
| kiro `frameworkSpecificExclusions` | NEW entry | `[".kiro/settings/templates/"]` — root-relative prefix (R8) |

`ResolvedConventions` resolution and the enabled-adapter exclusion union
(`src/discovery/discover.ts:58-66`) are otherwise unchanged; consumer
`skipDirectories` semantics untouched.

## 3. Parse-shape deltas (004 layer — additive amendments)

| Shape | Delta | Rules |
|---|---|---|
| `TaskDraft` / `Task` | `structuralRole?: "rollup" \| "group"` | Present iff a heading draft is a container under `structuralHeadings` + policy `container`; rollup exactly one per file, first draft in file order |
| `TaskDraft` / `Task` | `groupHeading?: string` | Policy `structure` only: the group heading's title span recorded on checkbox drafts of that section; section resets at the next group heading; leaves above the first group heading carry none |
| `ExclusionRecord.reason` | `+= "placeholder"` | Heading title span or checkbox title empty after HTML-comment + whitespace removal (R7); `kind` records `"heading"` or `"checklist"`; the line stays document structure (extent binding unchanged) |

Unchanged (regression fence): checkbox grammar and markers, phase/summary organizer
headings, `rollupPattern` checklist exclusion, fenced/conflict interiors, indent-stack
nesting among CHECKLIST drafts, extent binding, body-mirror rendering.

## 4. Container identities (frozen 002 seed; R5)

`Stable_UUID = sha256(v5-shaped)` over
`frameworkId \0 featureName \0 stableIdentity` with:

| Draft | `stableIdentity` | Properties |
|---|---|---|
| rollup | `:rollup:<filePath>` | one per file; file path is the positional anchor; colon prefix is unreachable by grammar ids and by the `${ordinal}:${filePath}` fallback (no leading colon) |
| group with grammar id | the heading id (e.g. `1`, `2.3`) | same `Local_Task_ID` vocabulary as today's heading tasks |
| group without grammar id | `:group:<filePath>:<headingOrdinal>` | ordinal = ascending count of grammar-matched group headings in the file |

Validation rules: every draft in a run gets a distinct seed; containers never share a
seed with a checklist draft; re-parsing the same file reproduces identical container
uuids (Principle IV).

## 5. Container title model (composes with 026; R9)

```
rollupBase   = list-heading title span, or "Tasks" when the file has no title heading
             → qualified with " (<fileBasename>)" for every same-title file after the
               first, in ascending path order, within the same feature
groupBase    = group heading title span (grammar-id prefix KEPT: "1. Database changes")
presented    = applyTitlePreset(base, featureName, issueTitlePreset)   // 026, unchanged
trackerTitle = screenText(screener, presented)
```

- Render-back strips the automatic prefix as today; heading lines additionally carry
  `[KEY-N]` refs exactly as 0.13.x heading-task lines do, and re-parse strips them
  (title spans stable across the ten-cycle property).
- `structure` mode: leaves carry `groupHeading` metadata; it is reported in the plan
  tree grouping and NEVER written to the tracker (description or title) — the leaf's
  tracker title is its own text, decorated as usual.

## 6. Census projection (report-only; FR-010/R8 parity)

```ts
interface DuplicateTitleCensus {
  readonly totalGroups: number;                    // cross-feature duplicate groups
  readonly projects: Array<{                       // one entry per planned project
    readonly teamKey: string; readonly project: string;
    readonly groups: Array<{
      readonly normalizedTitle: string;            // normalizeTitle(presented) — gate parity
      readonly count: number;                      // contributing tasks/issues
      readonly featureNames: readonly string[];    // ≥2 distinct — the counting rule (featureless repeats: the sole `(no feature)` sentinel, C2.4)
    }>;
  }>;
}
```

- Population: every plan entry's presented title (creates + matched, post-screening)
  per team+project; grouped by `normalizeTitle` (the dispatch gate's own
  normalization). A title counts only when occurrences span **≥2 distinct
  featureNames** — genuine intra-feature repeats are excluded (spec edge).
- JSON projection ALWAYS present (`totalGroups: 0` on clean plans); the markdown
  section renders iff ≥1 group (029 containments precedent). Additivity baselines for
  retained report bytes are re-pinned as a documented amendment act.
- Read-only surfaces pass the projection through unchanged (FR-011); nothing here is
  transmitted to the tracker.

## 7. Vocabulary delta (machine-visible)

| Item | Status |
|---|---|
| config key `headingTaskPolicy` + values `container`, `structure` | NEW |
| `ExclusionRecord.reason: "placeholder"` | NEW |
| `Task.structuralRole`, `Task.groupHeading` | NEW optional |
| plan JSON `duplicateTitleCensus` | NEW projection |
| `HeadingTaskPolicyConfigError` (load-time refusal, exit 3) | NEW named diagnostic |
| new exit codes, port methods, attachment keys, history events | NONE |

No new plan decisions or reason labels: containers pair, create, update, and
converge under the existing vocabulary (checkpoint `title` semantics unchanged).
