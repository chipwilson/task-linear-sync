# Contract: `containerIssuePolicy` — configuration, scope, suppression rule (feature 036)

Noted against feature 036 in `docs/contract-amendments.md` as **A-036-1** (new
workspace-wide config key) with implementing change. Mirrors the frozen
`headingTaskPolicy` posture (031 C1) and the `issueTitlePreset` escape-hatch posture
(026).

## C1. Key, values, default, validation

1. `containerIssuePolicy: "suppress" | "issues"`, built-in default `"suppress"`;
   resolved into `ResolvedConfig`; the value joins the plan-build disposition input.
2. Any other value — including `true`, `null`, `"none"`, or `"legacy"` — MUST be refused
   at config load with the named `ContainerIssuePolicyConfigError` (stable `name`,
   `key: "containerIssuePolicy"`, structured `reason`, offending value described) before
   any parsing or mutation, mapping to the configuration exit code. No silent fallback.
3. Precedence: built-in default → config file → programmatic overrides (unchanged
   deep-merge); the resolved value appears in the effective-configuration output.
4. There is NO per-team, per-path, or per-framework scoping and no third value in this
   contract.

## C2. Suppression rule (policy `"suppress"`)

A discovered task is a **container** iff (amended 2026-12-31 — vocabulary-based,
honoring FR-003 "headings that name actual work keep their issues"):

- `documentHeader === true` — set by extraction on the document-title heading draft
  (021 C1 detection: first non-blank/non-fenced line, ATX level 1, grammar-matching,
  yields no `Local_Task_ID`) under EVERY adapter, structural or not; or
- `structuralRole === "rollup"` — the 031 structural rollup draft (from the title
  heading or synthesized); or
- `structuralRole === "group"` AND the draft carries **no** `Local_Task_ID` — a bare
  section heading. A group heading WITH a grammar id (`## 2.1: Create schema`) names
  actual work in the task-id vocabulary and stays in the ordinary decision lane under
  BOTH policies (FR-003; quickstart scenario B pin).

Under `"suppress"` such tasks MUST NOT receive any tracker mutation in any run on any
surface: plan cells carry `decision: "suppressed-container"` (see
`suppressed-cell-plan-report.md`), apply performs zero `Pms_Port` calls and zero
repository line-ref render-backs for them, and the header metadata block beneath a
`document-header` entry (e.g. "Spec:", "Created:", "Total Tasks:", "Estimated Time:"
lines) never reaches any tracker content field (it is the suppressed cell's extent body
and stops propagating with the cell).

## C3. Escape hatch (policy `"issues"`)

With `"issues"`, container tasks flow the pre-036 ordinary decision lane byte-for-byte:
document-title heading drafts are ordinary heading tasks under non-structural adapters;
structural rollup/group cells keep the 031 issue-tree behavior (including rollup
presence under `headingTaskPolicy: "structure"`). The additive `documentHeader` display
tag is the only observable difference, and it is display-only.

## C4. Orthogonality with `headingTaskPolicy` (031)

`headingTaskPolicy` keeps governing extraction grouping for `structuralHeadings`
adapters byte-unchanged; `containerIssuePolicy` governs tracker disposition for all
adapters. The four combinations behave as the matrix in research R3; neither key's
existing contract clauses change.

## C5. Determinism and convergence

The container decision is a pure function of file content plus the resolved policy:
same inputs → same tagged set and same suppressed set. Policy flips converge per the
026/031 fixpoint precedent (≤1 reconciling update per cell regaining eligibility, then
zero changes), pairing through the unchanged `Stable_UUID`.

## C6. Non-changes (regression fence)

- Checkbox grammar, placeholder guard, phase/summary organizers, extent binding, depth
  accounting, identity seed layout, census membership of NON-suppressed cells, exit-code
  vocabulary: byte-unchanged.
- No new port methods, state files, exit codes, or CLI flags in this contract.
