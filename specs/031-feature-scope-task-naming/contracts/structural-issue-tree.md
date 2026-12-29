# Contract: Structural issue tree — rollup/group/leaf identities, titles, render-back (feature 031)

Noted against feature 031 in `docs/contract-amendments.md` as **A-031-4** (002/004
`Task` additive fields + reserved-namespace container identities), together with the
implementing change. Mirrors research R4/R5/R9 and data-model §4–§5.

## C1. Tree shape (per task file of a structural adapter)

```
rollup (structuralRole: "rollup")            ← issue: tree root for the file's list
├── group (structuralRole: "group")          ← container policy: parent level
│   └── leaf (checklist)                     ← leaf tasks
├── group …
└── leaf                                      ← top-level checkbox (parent = rollup)
```

Under `structure` the group rows disappear from the tracker; their leaves parent
directly to the rollup and carry `groupHeading` metadata (data-model §3).

## C2. Identity (frozen 002 seed; R5)

1. Container `stableIdentity` strings are the reserved-namespace values of
   data-model §4 (`:rollup:<filePath>`; heading id or `:group:<filePath>:<ordinal>`);
   the seed STRING layout `frameworkId \0 featureName \0 stableIdentity` is unchanged,
   and every draft in a run holds a distinct seed.
2. Container uuids re-derive identically across runs and re-parses (Principle IV);
   the duplicate-carrier integrity posture applies to containers exactly as to
   checklist tasks (two issues with one uuid ⇒ run abort).
3. Durable-identity anchoring, matching, gating, and margin rules apply to containers
   unchanged — they are ordinary `Task`s downstream (R4: zero engine/matching changes).

## C3. Titles (composes with 026; FR-007)

1. Presented titles follow data-model §5; the 026 decoration applies exactly once to
   rollup and group titles via the UNCHANGED preset machinery
   (`decorateFeaturePrefix` / `applyTitlePreset`), including the already-prefixed
   never-double rule.
2. The same-title qualification (R9) is part of the derived BASE title: the
   ` (<basename>)` qualifier appears on every same-title file after the first per
   feature in ascending path order, is stable across runs, and is reflected in
   checkpoints, plan `desiredTitle`, and reports.
3. Titles pass the `Security_Screener` before propagation; a blocked finding aborts
   that title only (existing posture restated).

## C4. Render-back (in-place line discipline)

1. Container lines ARE the original heading lines: refs (`[KEY-N]`) render into them
   exactly as 0.13.x heading-task lines, and re-parse strips them before the title
   span is stored — heading TEXT is never rewritten by the tool.
2. Render-back strips the automatic `<Feature_Name>: ` prefix first of all strips
   (026 strip order unchanged); repository files never carry the prefix.
3. The parse → derive → render → re-parse round trip reproduces byte-identical files
   (ten-cycle property) under both policy values, including rollup synthesis files.

## C5. Lifecycle and reporting

1. Containers flow every existing decision cell (create / update / no-change /
   conflict / defer) with the existing reason vocabulary — no new labels, decisions,
   or exit codes (data-model §7).
2. A container with no surviving children still keeps its issue (removal is an
   operator/file act, never a sync act — adopt, never delete posture unchanged).
3. Report task-tree grouping orders rollup → group → leaf by file order; the
   `structure` tree groups leaves under the `groupHeading` string for display only.

## C6. Non-changes (regression fence)

- `Checkpoint` shape and `title` semantics unchanged (containers store their screened
  presented title like any task).
- Attachment metadata / idempotent attachment URL scheme unchanged; no new keys.
- Dispatch-gate law C16.1.1 untouched — this feature removes the pollution that trips
  it; the gate itself MUST NOT change (spec non-goal).
- Sub-issue creation plumbing (`parentId` from the parent task's landed issue)
  unchanged; rollups/groups land before children by the existing ordering rules.
