# Contract C3: Additive Run-Report Healing Projection

**Scope**: run-report JSON + Markdown surfaces. Normative for FR-010,
FR-011, SC-004, SC-006; amendment discipline per
`docs/contract-amendments.md`.

## C3.1 JSON — one new optional top-level field

`report.json` gains `reconciliations` (additive, optional):

```json
"reconciliations": {
  "count": 2,
  "entries": [
    { "taskUuid": "…", "mode": "carrier-adopted",
      "intentId": "…", "issueId": "…" },
    { "taskUuid": "…", "mode": "guarded-re-dispatch-landed",
      "intentId": "…", "spawnedFromIntentId": "…", "issueId": "…" }
  ]
}
```

- Absent (not empty) on runs with zero healing — including ALL read-only
  surface output. Entries ordered by discovery order.
- `mode ∈ { "carrier-adopted", "guarded-re-dispatch-landed" }`; entry
  objects reject unknown keys (`additionalProperties: false`), matching the
  `degradations` entry posture.
- An external consumer can decide, from the report alone, per formerly
  indeterminate task: adopted / re-dispatched-and-landed / still contained
  (SC-006): contained tasks appear ONLY in `degradations`
  (`kind: "create-indeterminate"`); healed tasks appear ONLY in
  `reconciliations`.

## C3.2 Frozen surfaces — unchanged

`degradations` (shape, `kind` enum, absence rule), the `## Degradations`
Markdown section presence rule, `Outcome:` verdict line, honest counters,
and the exit-code map (0–9) are byte-identical to 0.9.0 wherever they
still apply. A fully converged steady-state run (no healing this run)
emits a report byte-identical to 0.9.0's. The cause SENTENCE of findings
is explicitly NOT a stable matching surface (FR-010): consumers match the
`kind` enum and the additive `reconciliations` projection instead — stated
in docs (FR-014).

## C3.3 Markdown

`## Reconciliations` section renders iff the projection is non-empty, one
bullet per entry: task key, mode, landed issue. It sits between the
Degradations section and the security-assertion section; no other section
changes.

## C3.4 Governance steps (same change)

1. `specs/002-core-domain-contracts/contracts/plan-report.schema.json`:
   add the `reconciliations` property (additive; schema stays
   `additionalProperties: false` overall).
2. Contract doc reference (this file) + the 025
   `run-verdict-and-exit.md` posture untouched.
3. `tests/contract/snapshots/frozen-surface.json`: regenerate ONLY if a
   new exported type name lands in a frozen module (e.g. the
   reconciliation entry type exported from `engine` / `ports`); dated log
   entry in `docs/contract-amendments.md`.
4. `tests/contract/engine-plan-report-schema.test.ts` must validate both
   the legacy-absent and new-present report shapes.

## C3.5 Enforcement

Contract test: schema conformance for healed runs; integration:
`reconciliations` present with correct mode per heal path, ABSENT on clean
and read-only runs; e2e: a healed lane's `report.json` + exit 0; contained
lane's report structurally identical to 0.9.0 (modulo the non-frozen cause
sentence).
