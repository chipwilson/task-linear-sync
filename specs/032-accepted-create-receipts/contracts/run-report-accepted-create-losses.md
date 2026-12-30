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

## C3.7 Amendment (2026-12-30) — `duplicateCarriers` breakdown (carrier attribution)

C3.1 and C3.3 are amended; C3.2's frozen surfaces STAY FROZEN (no carrier is ever written,
repaired, or touched by this attribution — report and snapshot fields only):

1. `acceptedCreateLosses` gains the optional `duplicateCarriers` key:
   `{ count ≥ 1, receiptedCount ≥ 0 (≤ count), entries [1..*]: { taskUuid, carriers [1..*]:
   { issueId?, issueKey, title, receipted } } }` — closed objects throughout
   (`additionalProperties: false`); carriers stable-sorted by `issueKey` (030 C18.4.2).
2. `duplicateCarriers` is present ⇔ this run's dispatch-path carrier-uniqueness check
   (pre-dispatch identity gate and post-dispatch carrier-search ladder alike, research R12)
   observed ≥ 1 multi-carrier identity; ABSENT otherwise. Projection presence widens to:
   present ⇔ ≥ 1 loss entry OR `unverifiedCount ≥ 1` OR `duplicateCarriers` present — a
   breakdown-only projection is legal (the contained-multi-carrier run shape).
3. `receipted` mirrors the persisted snapshot value (derived at observation time against the
   CURRENT run's receipts, R12); report assembly performs zero re-derivation and zero tracker
   reads beyond the existing ones.
4. Markdown: the `## Accepted-Create Losses` section renders the breakdown when present — one
   line per carrier naming the identifier, the observed title, and the attribution: "created by
   this run — dispatch-path responsibility" / "external or predates this run — reported as-is,
   never repaired".
5. Verdict posture unchanged (C3.4): the breakdown is NOT a degradation source — a multi-carrier
   containment already degrades the run honestly (030); no exit-code change.
6. Governance (extends the C3.5 steps): the A-032-1 schema surface is re-amended at
   implementation with the same additive-key procedure (new optional keys, closed objects), the
   `contract-amendments.md` ledger gains the follow-up entry, and untouched-scenario byte-identity
   stays enforced for every scenario that observes no multi-carrier identity (FR-015); retained
   contained-multi-carrier additivity fixtures drift deliberately and are regenerated as an
   amendment act.
