# Contract: suppressed cells in plan & report (feature 036)

Noted against feature 036 in `docs/contract-amendments.md` as **A-036-3** (additive
plan/report schema growth). Additive-optional posture per A-026-3 (screened title) and
A-031-4 (container tags); `contracts/plan-report.schema.json` re-pins in the same
change.

## C1. Plan decision value

1. `PlanDecision` gains exactly one member: `"suppressed-container"`. The existing six
   members keep their meanings unchanged.
2. A cell carries `"suppressed-container"` iff the resolved `containerIssuePolicy` is
   `"suppress"` AND the task matches the container rule
   (`container-issue-policy.md` C2). The re-mark happens AFTER matching and title
   derivation, BEFORE action assignment and gate arming, in plan-build order.

## C2. Suppressed-cell field discipline

| Field | Value on a suppressed cell |
|---|---|
| `changedFields` | `[]` |
| `desiredTitle` | present (screened) but DISPLAY-ONLY — the apply lane never writes it (the cell is skipped whole); it is the source of the projection row's `title` (amended 2026-12-31 during implementation: omitting it would leave the ledger row title-less) |
| `lowConfidenceGateStatus` | `"passed"`; cell never contributes `lowConfidencePresent` |
| `match`, `confidence`, `score`, `margin`, `reasons`, `alternatives` | populated by the normal matching pass (identity-anchor match when the issue exists) |
| `unresolvedConflict` | never set (conflict lane skipped) |
| `descriptionContentHash` | present as today (content provenance; never compared for conflict) |

Additive optional fields on `PlanTaskEntry`:

- `containerKind?: "document-header" | "rollup" | "group"` — present iff
  `decision === "suppressed-container"`; when a cell matches both recognitions the value
  is `"document-header"`.
- `documentHeader?: true` — present iff extraction tagged the task, under BOTH policies
  (display-only, mirrors the `structuralRole` field posture).

## C3. Gate and census exclusion

Cells with `decision === "suppressed-container"` MUST NOT:

1. arm or participate in the accept-low-confidence gate (plan-level or cell-level);
2. join duplicate-title census grouping or the dispatch gate (their titles may be
   generic, e.g. "Tasks");
3. produce a `conflict` decision, conflict markers, or drift accounting;
4. appear in the rollback journal (nothing to undo).

## C4. Apply semantics

`applySyncPlan` performs zero `Pms_Port` calls and zero repository writes for suppressed
cells, including line-ref render-back. Suppressed cells do not affect plan guards,
Plan_Reference stability, or the Confirmation_Key gates. A repeated apply over unchanged
inputs contributes zero changes (SC-003).

## C5. Report projection `suppressedContainers`

Additive, schema-optional projection; OMITTED (absent key, zero markdown) when empty:

```text
suppressedContainers: [            # ordered by (filePath, lineNumber; synthesized rollups sort by filePath)
  { filePath, lineNumber?, containerKind, title (screened), frameworkId, featureName?,
    issueId?, teamKey?, project?, cleanupCandidate }
]
```

1. One row per suppressed plan cell, in plan-entry order (deterministic — plan cells
   are already in file/working order; amended 2026-12-31 from a re-sort spec so the
   ledger mirrors the plan's own sequence); `title` is the cell's screened
   `desiredTitle`; `teamKey`/`project` come from the cell's routing;
   `cleanupCandidate === true` iff the cell's `match` resolved an existing issue via
   the durable identity anchor.
2. Markdown renders a "Suppressed containers" section iff the projection is non-empty
   (029 containments precedent); cleanup candidates are labeled and carry their tracker
   reference.
3. The projection is informational: it never changes `check` exit semantics, conflict
   actions, or the unmapped-issue lane.
4. All surfaces (CLI output, MCP report tools, history server, CI action wrapper via CLI)
   render the same projection with no surface-specific logic.

## C6. Schema pins and non-changes

- `planId` canonicalization unchanged in algorithm; suppressed cells participate in the
  canonical plan JSON like any cell, so plans remain deterministic and diff-stable.
- Existing checkpoints deserialize pre-036 cells (no new required field anywhere).
- History/manifest schemas otherwise unchanged; no new event kinds.
- `plan-report` contract-suite fixtures re-pinned as a documented amendment act:
  legacy-policy fixtures (`"issues"`) stay byte-identical apart from the display-only
  `documentHeader` tag.
