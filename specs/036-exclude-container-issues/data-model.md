# Phase 1 Data Model: Exclude Container Issues From The Tracker

Feature 036. All shapes below are additive changes to existing entities; nothing is
renamed, removed, or re-typed. Field optionality follows the A-026-3/A-031-4
ride-along posture: fields appear only where they carry meaning.

## 1. Entities

### E1. Container entry (parsing layer — a tagged `TaskDraft`/`Task`, no new class)

A task-file entry that names or groups a task list (or a section of it) without work of
its own. Recognition rules (existing machinery + one new tag):

| Kind (`containerKind`) | Recognition | Source state |
|---|---|---|
| `document-header` | heading draft whose line equals `detectDocumentTitleHeading` (021 C1: first non-blank/non-fenced line, ATX level 1, grammar-matching, no `Local_Task_ID`) | NEW tag `documentHeader: true`, set under EVERY adapter |
| `rollup` | 031 structural rollup draft (from title heading or synthesized, `structuralRole: "rollup"`) | existing |
| `group` | 031 structural group draft (`structuralRole: "group"`, `container` policy only) — ONLY when it carries no `Local_Task_ID`; an ID-bearing group heading names actual work and stays tracked (FR-003) | existing |

New field:

- `TaskDraft.documentHeader?: true` → rides verbatim onto `Task.documentHeader?: true`
  (`taskfile.ts` draft→task copy, alongside the 031 `structuralRole` ride-along).

Validation rules:

- V1 — a heading draft is tagged `documentHeader` iff its line is the document-title
  heading; mid-file level-1 headings, fenced `#` lines, and placeholder-title headings
  never gain the tag (inherited 021/031 guards).
- V2 — a synthesized rollup (lineNumber 0) carries `structuralRole: "rollup"` but NOT
  `documentHeader` (no line of its own).
- V3 — tagging is policy-independent: parse output is byte-identical under
  `"suppress"` and `"issues"`.

### E2. Suppressed plan cell (`PlanTaskEntry` delta)

| Field | Type | Rule |
|---|---|---|
| `decision` | `"suppressed-container"` (new `PlanDecision` member) | iff `containerIssuePolicy === "suppress"` AND the task matches E1 (either tag) |
| `containerKind?` | `"document-header" \| "rollup" \| "group"` | present iff decision is `"suppressed-container"`; precedence when both tags exist: `document-header` (the rollup IS the header line) |
| `documentHeader?` | `true` | present iff E1-tagged, under BOTH policies (display-only, mirrors `structuralRole` posture) |

Invariant rules for suppressed cells:

- S1 — `changedFields = []`; `lowConfidenceGateStatus: "passed"`; cell excluded from
  plan-level `lowConfidencePresent`; `desiredTitle` stays present but is display-only
  (never written; feeds the E3 row's `title`).
- S2 — cell excluded from duplicate-title census grouping (explicit decision filter)
  and the dispatch gate (`report.ts` census lanes).
- S3 — cell excluded from the conflict lane: description-hash divergence never yields
  `"conflict"` or conflict markers for a suppressed cell.
- S4 — `match`/`confidence`/`score` fields populate normally when the durable identity
  anchor locates an existing issue (needed by E3); otherwise the cell is unmatched.
- S5 — cell never yields a tracker mutation or repository line-ref render-back on apply
  (R7); nothing is journaled.

### E3. Cleanup candidate (`SuppressedContainersView` row — report projection)

Deterministically ordered by (`filePath`, `lineNumber`); row fields:

| Field | Rule |
|---|---|
| `filePath`, `lineNumber?` | source position; `lineNumber` omitted for synthesized rollups |
| `containerKind` | E1 kind |
| `title` | screened presentation title (Security_Screener passed), without feature decoration when decoration would double the literal "Tasks:" — reuse of existing derivation, no new title logic |
| `frameworkId`, `featureName?` | provenance for reconciliation |
| `issueId?`, `teamKey?`, `project?` | present iff S4 matched an existing issue |
| `cleanupCandidate` | `true` iff `issueId` present — the tracker holds an issue for a now-suppressed container |

Lifecycle:

- L1 — appears when a container cell has an E1 tag and the run is in `"suppress"`
  posture; disappears immediately when the policy flips to `"issues"`.
- L2 — tool actions on a candidate: none, ever (FR-007). After the operator manually
  closes/deletes the issue, subsequent runs list no candidate (carrier gone → unmatched)
  and raise no warning; no recreate.
- L3 — candidates never affect `check` exit semantics; the markdown section renders iff
  ≥1 row (containment of projection noise, 029 precedent).

### E4. Configuration addition

`ResolvedConfig.containerIssuePolicy: "suppress" | "issues"`, built-in default
`"suppress"`; load-time validation via `validateContainerIssuePolicy` (named
`ContainerIssuePolicyConfigError`, configuration exit code, no silent fallback);
deep-merge precedence unchanged; value appears in effective-config output (A-036-1).

## 2. State transitions (decision lane per cell, per run)

```text
discovered container task
  ├─ policy "issues"    → ordinary decision lane (pre-036 behavior: create/update/no-change/…)
  └─ policy "suppress"  → decision "suppressed-container"   [terminal for mutation purposes]
        ├─ no existing issue        → report row, cleanupCandidate: false
        └─ existing issue (identity)→ report row, cleanupCandidate: true; zero mutations
policy flips suppress → issues : cell re-enters ordinary lane; pairs to its old issue by
                                  UUID; ≤1 reconciling update, then no-change (fixpoint)
policy flips issues → suppress : cell becomes "suppressed-container" immediately;
                                  existing issue surfaces as cleanup candidate
```

Non-container cells have zero state-machine change.

## 3. Relationships

- One task file contributes 0..1 `document-header` and (structural adapters) 0..1
  `rollup` + 0..n `group` container tasks — the same population as today; feature 036
  changes only their tracker disposition.
- Every container task keeps its `Stable_UUID` (frozen 002 seed layout, 031 R5
  reserved-namespace seeds); the UUID is the ONLY link between an E3 row and its
  tracker issue.
- `suppressedContainers` projection ⊆ plan cells whose `decision ===
  "suppressed-container"`; one row per cell, same deterministic order as plan cells of
  that decision.

## 4. Non-changes (regression fence)

- Checkbox grammar, extents/body mirror, depth accounting (020/023), `headingTaskPolicy`
  extraction semantics (031 C3), identity seeds, routing, dispatch gates for non-
  suppressed cells, journal/rollback, exit-code vocabulary, `Pms_Port` surface — all
  byte-unchanged.
- `structuralRole` stays the frozen `"rollup" | "group"` union; `PlanDecision`'s existing
  six members keep their meanings; no field is renamed or re-typed.
