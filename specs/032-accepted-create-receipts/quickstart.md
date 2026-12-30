# Quickstart: Accepted-Create Receipts with Absence Attribution

Validation guide for feature 032. Details live in `data-model.md`,
`contracts/create-receipt-ledger.md` (C1), `contracts/receipt-readback-resolution.md`
(C2), `contracts/run-report-accepted-create-losses.md` (C3),
`contracts/ci-condition-accepted-create-loss.md` (C4).

## Prerequisites

- Node.js ≥ 20; `npm ci` (locked manifest).
- All scenarios run hermetically against the injected fake `Linear_Port`
  (`src/tracker/testing/fake-port.ts`) — zero real tracker requests (constitution VI).
- Key fake levers: `world.issues` map mutation (delete an id ⇒ later `getIssue` returns
  null = authoritative absence) and `scriptFailure("getIssue", …)` (⇒ read-failed).
- Lane state: point `stateDirectory` at a temp dir OUTSIDE the repo (inside-repo placement
  aborts by design); inspect `receipts/<intentId>.json` there afterwards.

## Run the suite

```bash
npm test                                   # full pyramid + coverage gate
npm test -- --grep accepted-create         # targeted (unit + integration + contract)
```

## Scenario 1 — tracker loses an accepted create (SC-001, US1/P1)

World `accepted-create-lost`: the fake creates the issue (success response carries
id/key) but the world later drops it, so the same-run read-back `getIssue` returns null.

Apply the lane, then assert:
- `receipts/<intentId>.json` exists with the acceptance block (id, key, timestamps,
  stepIndex/attempt, team/project) + one `absent` attestation (`notFound: true`);
- the intent is `confirmed-created` (receipt preceded the claim — C1.2);
- `report.json` carries `acceptedCreateLosses` with `count: 1`, the entry's two evidence
  halves, `attestedAbsentAt` growing one stamp per re-run;
- exit code **9**; zero further create requests in the fake request log (C2.5);
- CI wrapper on that report fails condition (f) (Scenario 6).

## Scenario 2 — delayed visibility reclassifies (SC-003, US2)

World `delayed-visibility`: run 1 as Scenario 1 (finding, exit 9). Between runs, re-add the
issue to `world.issues` under the SAME accepted id. Run 2 (pre-apply re-read pass):
- attestation `present` + `delayedVisibility: true` appended; receipt CLOSED;
- run 2 report carries NO `acceptedCreateLosses` entry for it (informational only, C2.2.3);
- a third run never re-reads the receipt (request log shows no `getIssue` for the id);
- exactly one issue for the task in the whole history — no duplicate ever created.

## Scenario 3 — read outage is unknown, never loss (SC-002, US3)

World `read-outage-readback`: `scriptFailure("getIssue", …)` during the read-back pass
(another receipt reads cleanly absent for contrast).

Assert: failing receipt ⇒ attestation `read-failed` + `unverifiedCount: 1`, `count: 1`
belongs ONLY to the cleanly-absent receipt; condition (f) counts 1, not 2; when the ENTIRE
pass fails ⇒ `count: 0`, `unverifiedCount: n`, verdict NOT degraded by the unknowns, and no
blame text anywhere. Later scenario variant: outage on run 1, clean absent read on run 2 ⇒
FIRST accepted-then-absent finding appears on run 2 (C2.3.2).

## Scenario 4 — receipt-write failure: no record, no claim (FR-002, C1.2.3)

Inject a state-write failure for `receipts/…` on the commit path. Assert: the intent ends
`indeterminate` UNCLASSIFIED (no `ambiguityClass`/`resolution`), never
`confirmed-created`; Degradations entry `create-indeterminate`, exit 9; three further runs
dispatch ZERO creates for the task (permanent containment — research R4).

## Scenario 5 — lane-state inspection (SC-005, FR-013)

After ANY run above, without external tooling: enumerate `receipts/` and join by
`taskUuid` — dispatch answer + accepted id + verification outcome per task (C1.4).
Interrupted-run variant: kill between receipting and read-back ⇒ receipt exists with zero
attestations (`unobserved`); the next run's pre-apply pass resolves it.

## Scenario 6 — CI condition (f) (SC-006, C4)

```bash
node dist/ci/main.js --report tests/fixtures/reports/032-additivity/loss-report.json
# → status=fail, summary lists condition (f); exit 1
node dist/ci/main.js --report …/loss-report.json --fail-on-accepted-create-loss false
# → (f) not triggered; exit 0
node dist/ci/main.js --report …/clean-report.json
# → all six conditions pass; exit 0
```

Unit-level predicate matrix: `npm test -- ci-evaluate ci-settings ci-summary`.

## Scenario 7 — byte-identity for untouched scenarios (SC-004, FR-015)

```bash
npm test -- report-032-additivity report-schema frozen-surface
```

Asserts: pre-feature fixtures re-serialize byte-identically (`readFileSync` equality, the
028/029/030 pattern under `tests/fixtures/reports/032-additivity/`); golden worlds under
`tests/fixtures/engine/worlds/*/expected/` with no receipt-derived content unchanged;
clean-run reports carry NO `acceptedCreateLosses` key (never an empty one); exit table and
`degradations`/`reconciliations`/`containments` surfaces untouched; zero create/retry
requests attributable to 032 code in every scenario's request log (SC-007).

## Expected exit-code map (unchanged)

| Run content | Exit | CI (f) |
|---|---|---|
| loss entry present | 9 (degraded) | fail |
| unverified only | 0 if nothing else degraded | pass |
| delayed-visibility record only | 0 | pass |
| receipt-write failure | 9 (create-indeterminate, as today) | pass (no loss entry) |
| receipted duplicate carrier observed (030 containment) | 9 (multi-carrier containment, 030 — unchanged) | fail (receipted duplicates count, C4.5) |
| external-only multi-carrier (no current-run receipt) | 9 (030 containment, unchanged) | pass (unreceipted never counts) |
| untouched lane | as current release | pass |

## Scenario 8 — carrier attribution: receipted vs. external duplicates (amendment 2026-12-30)

```bash
node --test build/tests/integration/carrier-attribution.test.js
node --test build/tests/unit/ci-accepted-create-loss-condition.test.js
node --test build/tests/contract/report-032-additivity.test.js
```

Asserts (contracts C3.7/C4.5, research R12–R14): a run whose dispatch-gate carrier-uniqueness
check observes multiple carriers for one identity, at least one of which matches an accepted
create receipt of THIS run, reports `duplicateCarriers` with the matching carrier
`receipted: true` and the others `receipted: false`, each named with its identifier and observed
title; the persisted multi-carrier snapshot carries the derived `receipted` field while
pre-amendment snapshots stay untouched; a purely external multi-carrier run reports every
carrier as external/leftover and contributes ZERO to condition (f); (f) fails on
loss + receipted duplicates only (threshold semantics unchanged); the breakdown-only projection
is the sole new presence reason and every scenario observing no multi-carrier identity stays
byte-identical (retained contained-multi-carrier additivity fixtures regenerate deliberately —
an amendment act).
