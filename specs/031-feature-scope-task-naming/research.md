# Phase 0 Research: Feature-Scoped Task-List Naming (feature 031)

**Feature**: `specs/031-feature-scope-task-naming/spec.md` | **Date**: 2026-12-29

All spec clarifications (Session 2026-12-29: migration and legacy-titling scope
removed) are binding inputs. No [NEEDS CLARIFICATION] remains after this research.

## R1. Deepest-marker derivation, archive pass-through, never-a-marker guard

- **Decision**: `segment-after` becomes: scan the path segments once; for every
  occurrence of any declared marker, record its index; consider occurrences
  deepest-first; an occurrence is VALID when a segment exists at `index+1` AND at
  least one further segment follows it (a file below the candidate) AND the candidate
  segment is not itself a marker word AND the candidate is not the pass-through
  segment `archive`. When the candidate is `archive`, descend: `archive` must have a
  sub-segment with a file below, and THAT sub-segment (the dated id) is returned.
  First valid candidate wins; no valid candidate ⇒ `undefined` (no feature name —
  spec edge "marker at end of path"). Marker set unchanged: `["openspec", "changes",
  "specs"]`.
- **Rationale**: one pure function, same call site (`applyFeatureNameRule`,
  `src/discovery/conventions.ts:166`); `openspec/changes/<id>/…` → `<id>` (US1 AC1),
  `openspec/changes/archive/<dated>/…` → `<dated>` (US1 AC2), `docs/changes/migrate/…`
  → `migrate` (US1 AC4). The never-marker guard makes FR-001's "never a literal
  marker word" absolute (`…/changes/changes/tasks.md` cannot yield `changes`).
  `archive` needs no new marker: it is a pass-through only when it directly follows a
  marker.
- **Alternatives considered**: (a) reorder markers so `changes` is tried before
  `openspec` — rejected: still first-OCCURRENCE, so a repo root named `changes` above
  the real marker mis-derives, and it cannot express the archive layout; (b) a new
  `segment-after-deepest` rule kind keeping the old kind for compatibility — rejected:
  FR-001 corrects the kind itself and no built-in row wants the old semantics;
  (c) date-strip the dated id at derivation — rejected: FR-002 makes identity the
  DATED segment; stripping is a display concern and only while injective (R8 keeps
  titles injective without strip bookkeeping).

## R2. FR-003 audit matrix (all seven built-in adapters)

- **Decision**:

  | Adapter | Rule (0.13.x → 0.14.0) | Verdict |
  |---|---|---|
  | open-spec | `segment-after` first-match → deepest-match + archive pass-through | CORRECT (R1) |
  | kiro | `parent-dir` → `segment-under-base` | CORRECT — `.kiro/specs/<feature>/…` binds the feature folder; nested `.kiro/specs/auth/sub/tasks.md` → `auth`, not `sub` (spec edge "nested task files"); canonical files unchanged |
  | spec-kit | `parent-dir` → `segment-under-base` | CORRECT — same class; canonical `specs/<NNN-feature>/tasks.md` byte-identical result; the "no spec-kit re-keying" non-goal protects T-ids (Local_Task_IDs), which are untouched |
  | generic | `parent-dir` (unchanged) | EXEMPT — the 005/026 generic contract LITERALLY defines `Feature_Name` as the immediate parent directory; generic has no framework feature-folder semantics to violate |
  | bmad | `parent-or-basename` (unchanged) | EXEMPT — no guaranteed base-relative layout; basename fallback is already file-as-feature |
  | spec-kitty | `segment-under-base` (unchanged) | EXEMPT — intentional per 022 A-022-1 R3 (mission under specs root; deeper `tasks/` never a name) |
  | spec-superpower | `date-stripped-basename` (unchanged) | EXEMPT — file-as-plan by design (018 FR-003) with `identityFileScope` keeping same-name plans collision-free |

- **Rationale**: reusing the existing `segment-under-base` kind adds no new rule kind
  and makes kiro/spec-kit/spec-kitty share one semantics; every audit outcome lands in
  the FR-012 naming-convention table and is pinned by a contract test (audit matrix).
- **Alternatives considered**: correcting generic too — rejected (breaks the published
  026 scope statement "immediate parent directory" for a layout with no framework
  feature folder); leaving kiro `parent-dir` — rejected: same-class defect (an inner
  directory outranks the feature folder).

## R3. Heading-policy shape: key, values, default, scope of application

- **Decision**: workspace-wide config `headingTaskPolicy: "container" | "structure"`,
  built-in default `"container"`; invalid values (including any attempt at `"legacy"`)
  refused before parsing/mutation with a named diagnostic (026 `issueTitlePreset` /
  020 `maxTaskIssueDepth` precedent). The policy GOVERNS ONLY adapters declaring the
  new convention member `structuralHeadings: true` — the built-in rows kiro and
  open-spec. Adapters with the flag absent/false keep 0.13.x heading-task treatment
  (their headings are real task identities: spec-kit numbered headings carry T-ids;
  bmad/spec-kitty/spec-superpower headings feed their own grammars).
- **Rationale**: FR-004 scopes the container treatment to "frameworks whose task
  files carry generic structural headings (kiro/cc-sdd, open-spec)"; the framework
  fact belongs on the adapter row (discovery owns layout knowledge), while the user
  choice belongs in workspace config — mirroring how `rollupPattern` (adapter
  posture) composes with config knobs. A flag, not a per-framework config map:
  per-path/per-team granularity is out of scope (spec Assumption).
- **Alternatives considered**: (a) apply the policy to all adapters — rejected: turns
  spec-kit T-id headings into containers, contradicting the non-goals; (b) fold the
  choice into each adapter's `rollupPattern` — rejected: rollup-pattern exclusion is
  checklist-line vocabulary and cannot express rollup synthesis or metadata mode;
  (c) per-framework policy map in config — rejected by spec Assumption (workspace-
  wide, one value per run).

## R4. Container topology: rollup and group as role-tagged heading drafts; engine untouched

- **Decision**: in extraction, when `structuralHeadings` AND policy ≠ metadata-mode:
  the 021 C1 document-title heading becomes the file's **rollup** draft —
  `kind: "heading"`, `structuralRole: "rollup"`, title = heading title span, or the
  generic label `Tasks` when the file has no title heading (spec edge). Other
  grammar-matching headings (not phase/summary organizers — those stay non-tasks)
  become role-tagged **group** drafts (`structuralRole: "group"`), binding sections
  and adopting orphan checkboxes exactly as heading tasks do today. Under
  `structure`, group headings produce NO draft; their title text is recorded as
  `groupHeading` metadata on the checkbox drafts of their section, and the rollup
  remains the sole parent. Checkbox leaves are drafted unchanged (FR-006).
  `Task`/`TaskDraft` gain optional `structuralRole?` / `groupHeading?`; downstream
  (identity, extents, body mirror, `[KEY-N]` line refs, matching, checkpoint, 026
  decoration) consumes containers as ordinary Tasks — **zero changes in
  `src/engine/`, `src/matching/`, `src/titles/`**.
- **Rationale**: reuse beats a parallel model (constitution V — one place per
  guarantee); the 021 document-title machinery already identifies the list heading;
  "exactly ONE rollup per feature task list" falls out of "one document-title heading
  per document" (021 C1) plus deterministic synthesis when absent.
- **Alternatives considered**: (a) engine-level parent synthesis (spawn-intent
  rollups) — rejected: forks task identity/rendering outside the parser that owns
  in-file truth; (b) rollup as tracker-side parent assignment with no file anchor —
  rejected: no stable render-back home, so line refs and pairing would fork;
  (c) drop the rollup under `structure` — rejected by spec Assumption (the rollup
  statement is unconditional; the value choice governs GROUP treatment only).

## R5. Container identities inside the frozen seed layout

- **Decision**: containers use the frozen 002 seed
  (`frameworkId \0 featureName \0 stableIdentity`) with reserved-namespace stable
  identity strings, colon-prefixed so they can never collide with grammar
  `Local_Task_ID`s (which never start with `:`): rollup → `:rollup:<filePath>`;
  group → the heading's grammar id when present, else `:group:<filePath>:<headingOrdinal>`
  (ordinal of grammar-matched group headings in the file, ascending). Composition
  happens where `identityFileScope` already composes the basename
  (`src/parsing/taskfile.ts:57-65`), so the seed STRING layout is untouched.
- **Rationale**: constitution Principle II demands a deterministic positional seed
  excluding mutable content; file path + role is stable positional data. Colon
  prefixing guarantees collision-freedom against both `Local_Task_ID` values and the
  `${ordinal}:${filePath}` fallback (fallback ordinals are numeric, no leading colon).
  Container uuids therefore stay stable across runs and re-parse the same file.
- **Alternatives considered**: (a) consume the plain ordinal fallback — rejected:
  ordinal shift under rollup insertion makes container identity depend on draft order
  and can collide with a leaf's fallback; (b) a new seed version (v6) with an explicit
  role field — rejected: a frozen-contract amendment for zero benefit over the
  collision-free string namespace.

## R6. Depth accounting: containers exempt from and invisible to the 020 budget

- **Decision**: `foldDraftsOverCap` (`src/parsing/depth.ts`) never folds a draft
  carrying `structuralRole` (rollup, group), and container drafts do NOT count toward
  their descendants' checkbox depth: leaf depth = 1 + enclosing CHECKLIST parent chain
  only. Default `maxTaskIssueDepth: 1` therefore keeps every top-level checkbox under
  a group as a leaf issue; only nested sub-checkboxes fold (020 semantics preserved
  for the checklist chain). The set of discovered checkbox leaves is identical between
  `container` and `structure` for the same file (FR-006; spec edge "rollup/group
  container depth vs the depth-fold budget").
- **Rationale**: US2's value is visible leaf tasks under groups; counting containers
  against the budget would fold exactly the leaves US2 promotes. Keeping the exemption
  inside `depth.ts` preserves one depth rule for all surfaces.
- **Alternatives considered**: (a) raise the default `maxTaskIssueDepth` to 2–3 —
  rejected: silently changes folding for EVERY framework's checklist nesting, far
  beyond this feature's scope; (b) structural-only depth key in config — rejected:
  second budget knob violates simplicity; the exemption is semantic (a container is
  not a level), not numeric.

## R7. Placeholder guard at extraction

- **Decision**: after issue-ref stripping, a heading title span or checkbox title that
  becomes empty once HTML comments (`<!-- … -->`) and whitespace are removed yields an
  exclusion record — `kind: "heading" | "checklist"`, new reason `"placeholder"` —
  never a draft/task; the heading line remains document structure (sections/extents
  still bind; a rollup synthesizes if the file's only heading was a placeholder).
  Applies to every adapter and both policy values (a title with no text can never be
  an issue anywhere — FR-009 "ever").
- **Rationale**: template files are excluded by path (R9's exclusions) but the spec
  demands absolute placeholder immunity even where paths slip through; stripping at
  extraction keeps the guarantee engine-wide and surface-wide for free.
- **Alternatives considered**: (a) exclusions only — rejected: FR-009 is absolute;
  (b) engine-level empty-title skip — rejected: would also swallow legitimately
  empty-titled checkboxes whose text the 013-line machinery would report as a
  per-line defect, changing 0.13.x error surfacing for non-comment content.

## R8. Template exclusions reuse the adapter-exclusion union; titles stay injective

- **Decision**: open-spec row `frameworkSpecificExclusions += ["templates"]` (a bare
  entry = directory NAME at any depth = `**/templates/**` semantics under
  `skipByExclusion`); kiro row `+= [".kiro/settings/templates/"]` (root-relative
  directory prefix). No merge-semantics change: the union of ENABLED adapters'
  exclusions is applied at discovery (`src/discovery/discover.ts:58-66`) and consumer
  `skipDirectories` keeps its frozen wholesale-replace role for the global list —
  FR-008 satisfied without touching `deepMerge`. Archive display: no date-stripping is
  performed anywhere in the 031 pipeline — the dated id IS the title-visible feature
  name, which is injective by construction; the 018 date-strip rule remains exactly
  what it is today (spec-superpower display names only).
- **Rationale**: zero new mechanisms; the rollup/leaf decorated titles
  (`<dated-id>: <title>`) stay unique without injectivity bookkeeping (FR-002's MAY
  goes unused — recorded here as the rejected branch).
- **Alternatives considered**: teaching `deepMerge` array-union semantics — rejected:
  a frozen 002 behavior change rippling into every config consumer, unnecessary for
  built-in framework hygiene.

## R9. One rollup per task file; deterministic title collision qualification

- **Decision**: rollup scope = one per discovered task FILE (a feature task list).
  Rollup presented title = `<Feature_Name>: <list-heading text>` via the unchanged 026
  decoration. When two files in the SAME feature would produce the same rollup title,
  every file after the first in ascending path order qualifies its rollup title with
  the file basename: `Tasks (follow-ups)`. The qualification is part of the derived
  base title (checkpoint-visible), so it is convergent and census-clean.
- **Rationale**: spec edge "more than one task file in one change folder" demands
  uniqueness; path order is deterministic (Principle IV) and the qualifier keeps the
  title honest about its source file.
- **Alternatives considered**: ordinal suffix `(2)` — rejected: meaningless on the
  board; folder-scope single rollup spanning multiple files — rejected: no file anchor
  for pairing/render-back.

## R10. UUID re-keying on existing trackers: no bridge (direction 2026-12-29)

- **Decision**: no identity bridge, no versioned seed, no migration window. Tasks
  whose `featureName` derivation changes re-key their `Stable_UUID`s; on previously
  synced trackers those rows land under the EXISTING durable-anchor-miss posture
  (checkpoint miss → re-bootstrap; unmatched rows surface in the unmapped-issues
  section). Release notes state the consequence and the absence of tooling (FR-012).
- **Rationale**: explicit user direction (spec Clarifications Session 2026-12-29)
  removed the migration scope; the spec's edge case records the posture as accepted.
  The options previously weighed (one-time bridge / versioned seed / fallback pairing)
  are all REJECTED as out of scope — any of them would reimport the deleted scope.
- **Alternatives considered**: see the superseded Question 1 options A/B/C in the
  spec Clarifications — rejected by direction, not on merit.
