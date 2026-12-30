# Contract C3: Additive Run-Report Projection `acceptedCreateLosses`

**Scope**: run-report JSON + Markdown surfaces + schema governance. Normative for FR-010,
FR-012, FR-015, SC-004, SC-006; amendment id **A-032-1** recorded in
`docs/contract-amendments.md`.

## C3.1 JSON — one new optional top-level field

`report.json` gains `acceptedCreateLosses` (additive, optional; run reports ONLY):

```json
"acceptedCreateLosses": {
  "count": 1,
  "unverifiedCount": 1,
  "entries": [
    { "intentId": "…", "taskUuid": "…", "issueId": "…", "issueKey": "ABC-123",
      "stepIndex": 7, "attempt": 1, "acceptedAt": "2026-12-30T10:00:00.000Z",
      "attestedAbsentAt": ["2026-12-30T10:00:05.000Z"] }
  ]
}
```

- ABSENT (never empty) on runs with zero loss AND zero unverified content — including ALL
  read-only surface output (plan/check/inventory). `count: 0` with
  `unverifiedCount: n > 0` is legal (read-outage run: zero blame, loud unknown).
- `count === entries.length` = accepted-then-absent observations THIS run; each entry
  carries the intent id, task uuid, accepted issue id/identifier, batch position
  (`stepIndex`)/`attempt`, acceptance timestamp (`acceptedAt`), and EVERY absence-
  attestation timestamp to date (`attestedAbsentAt`, oldest first — repeated findings show
  the growing attestation trail).
- `unverifiedCount` = receipts resolving `create-unverified` this run; it rides the same
  projection but is never counted in `count` and never attributed (FR-007, FR-016).
- Entries ordered by receipt `(createdAt, intentId)` (the `listAllIntents` sort precedent);
  entry objects and the projection object reject unknown keys
  (`additionalProperties: false`), matching the `degradations`/`reconciliations` posture.
- External consumers decide, from the report alone, per task: loss (entry present),
  unknown (`unverifiedCount`), neither (projection absent or unlisted).

## C3.2 Frozen surfaces — unchanged

`degradations` (shape, `kind` enum, absence rule), `reconciliations`, `containments`, the
Outcome verdict line, honest counters, security assertions, and the exit-code map (0–9)
stay byte-identical wherever they still apply. A run with no losses/unverified content
emits a report byte-identical to the current release (FR-015, SC-004). `DegradationFinding`
gains no `kind`; receipt-derived findings ride ONLY this projection (research R10).

## C3.3 Markdown

`## Accepted-Create Losses` renders iff the projection exists — one bullet per loss entry
(task uuid, accepted id/key, acceptance stamp, attestation stamps) and an unverified-count
line when `unverifiedCount > 0`. Section placement follows the C3.3 precedent of feature
027 (after `## Degradations`); no other section changes.

## C3.4 Verdict + exit posture

A run with ≥1 loss entry reports verdict `degraded` (research R9) through the existing
single mapping — no new exit code (FR-012); CLI/queue/MCP pass through unchanged.
`unverifiedCount` and delayed-visibility records NEVER affect the verdict or exit code.

## C3.5 Governance steps (same change)

1. `specs/002-core-domain-contracts/contracts/plan-report.schema.json`: add the
   `acceptedCreateLosses` property (additive; overall `additionalProperties: false`
   preserved). Dated amendment **A-032-1** in `docs/contract-amendments.md`.
2. `docs/engine.md`: schema-amendment note + state-layout row for `receipts/`;
   `specs/002-core-domain-contracts/contracts/run-state.md`: receipt-ledger lifecycle
   section; `docs/cli.md`: exit-9 row wording names accepted-then-absent (no table-shape
   change).
3. `tests/contract/snapshots/frozen-surface.json`: regenerate ONLY if new exported type
   names land in frozen modules (expected: the projection types); dated log entry.
4. `tests/contract/engine-plan-report-schema.test.ts` + `report-schema.test.ts` validate
   BOTH the legacy-absent and new-present shapes;
   `tests/fixtures/reports/032-additivity/` fixture documents assert pre/post byte-identity
   (the 028/029/030 `readFileSync`-equality precedent).

## C3.6 Enforcement

Contract: schema conformance for loss/unverified/clean shapes; additivity fixture drift
test (untouched reports byte-identical). Integration: projection present/absent per C3.1
rules incl. the read-outage shape. E2E: loss lane exits 9 with the projection; clean lane
byte-identical to the retained golden world output.
