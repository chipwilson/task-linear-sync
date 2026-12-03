# Quickstart & Validation: Remediation Path for Permanently-Contained Zero-Carrier Ambiguity

**Feature**: `029-zero-carrier-remediation` · Detail lives in [data-model.md](./data-model.md) and [`contracts/`](./contracts/) — this guide only runs and proves.

## Prerequisites

- Node.js ≥ 20; `npm ci` from a locked manifest (zero real Linear credentials anywhere — Principle VI).
- Build first: `npm run build` (tests run against compiled `.js`).
- All validation below is hermetic against the injected fake `Linear_Port` (`src/tracker/testing/fake-port.ts`): scripted carrier/candidate searches + full request-log introspection. Zero real tracker requests.

## Run the suites

```bash
node scripts/run-tests.mjs unit        # trigger truth table, ledger writers, projection arithmetic, CI condition (d)
node scripts/run-tests.mjs contract    # additive-only byte-diff vs retained 0.12.0 report/ledger fixtures (C13.5, C12.5.3)
node scripts/run-tests.mjs integration # the five scenario reproductions below
node scripts/run-tests.mjs e2e         # intent-release CLI over the engine writer
node scripts/run-tests.mjs property    # trigger determinism + decomposition (C14.1.4, C13.3.1)
```

Reproductions are red-first: each lands with its task PR (Principle VI).

## Scenario 1 — Deterministic repro: escalation + accounting (FR-015, US1, SC-001/SC-003)

Fixture spec: ≥2 tasks whose normalized derived titles collide; fake port scripts the create to end ambiguous with zero identity carriers AND zero alternate-channel candidates.

```bash
node scripts/run-tests.mjs integration --grep zero-carrier-escalation
```

Expected (asserted in-test):
1. Run exits 9; `report.json` contains `containments` with the entry for the contained task — conflicting titles named, both remediation paths listed (C13.1); the human report shows the "Contained — remediation required" clause naming task + location (C13.2).
2. Planned-total decomposition balances from the report alone, contained counted by class (C13.3.1).
3. Re-running unchanged N times: identical clause bytes, ZERO create/channel requests for the intent in the request log.
4. `check` output carries the clause; CI evaluation triggers condition (d) with `failOnContained` default true (C13.4).

## Scenario 2 — Convergence by source fix (US2, SC-002)

Same fixture, then edit the spec and re-apply:

- **Self rename**: contained task's title edited so nothing collides → next apply issues exactly ONE dispatch for the intent (request log), it lands under the SAME `taskUuid`, the clause disappears, decomposition fully reconciles, run exits 0.
- **Sibling rename** (clarification Q1): edit only the OTHER colliding task → identical convergence (C14.1.4).
- **Fix insufficient** (replacement title still collides): the cycle re-contains with a fresh evidence snapshot; the report escalates again naming the CURRENT titles; channel attempts ≤ 1/row/run; request log shows no engine-driven repeat dispatches.

```bash
node scripts/run-tests.mjs integration --grep zero-carrier-convergence
node scripts/run-tests.mjs integration --grep zero-carrier-recollision
```

## Scenario 3 — Operator release (US4)

```bash
# e2e over the compiled CLI with the fake port injected:
node dist/cli/main.js intent-release <taskUuid> --reason "competing issue deleted out of band" --json
node dist/cli/main.js apply --confirm <key>   # next gated apply
```

Expected: release recorded durably (trail `release-recorded`); the next apply consumes it (`release-consumed`, one cycle only); outcome — landed or re-contained-with-fresh-clause — is reported honestly. Abort the apply before dispatch and re-apply later: the pending release is still honored once, never twice (US4 AC2/AC3, C12.3.2). Releasing a legacy or multi-carrier row fails with the clean precondition diagnostic (C14.3.2) and zero writes.

## Scenario 4 — Legacy records stay contained (clarification Q3)

Fixture ledger rows in 027-era and 028-era contained shapes (no `containment` block):

```bash
node scripts/run-tests.mjs integration --grep legacy-contained-records
```

Expected: both escalate (titles named where stored) and appear in contained accounting; neither ever un-contains — the un-containment writer throws by precondition, the trigger evaluator decides "remain contained", and the rows re-serialize byte-identically (C12.2.3, C12.5.3).

## Scenario 5 — Non-regression and byte-identity (FR-017, SC-005)

```bash
node scripts/run-tests.mjs contract   # pre-029 report fields byte-identical vs 0.12.0 fixtures
node scripts/run-tests.mjs integration --grep degraded-run-reporting
node scripts/run-tests.mjs unit       # 025/026/027/028 suites run within the full tiers below
npm test                              # full merge-blocking tier set + coverage minimum
```

Expected: 025/026/027/028 suites green unmodified; a fully converged run's report byte-identical to the 0.12.0 fixture; zero duplicate issues in any reproduction history; exit-code table unchanged; `docs/contract-amendments.md` records the 028 freeze amendment (C12.2.4).

## Manual smoke (optional, still hermetic)

Point `TASK_LINEAR_STATE_DIR` at a scratch directory, run plan → apply against the fake port scenario, open `report.json`, and confirm the escalation clause, contained counts by class, and the arithmetic line — the whole story of the omission is readable from the report alone (SC-006).
