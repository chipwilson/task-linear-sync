# Quickstart & Validation: Match-Honesty and Remediation Coverage for the Remaining Containment Classes

**Feature**: `030-match-honesty-remediation` · Detail lives in [data-model.md](./data-model.md) and [`contracts/`](./contracts/) — this guide only runs and proves.

## Prerequisites

- Node.js ≥ 20; `npm ci` from a locked manifest (zero real Linear credentials anywhere — Principle VI).
- Build first: `npm run build` (tests run against compiled `.js`).
- All validation is hermetic against the injected fake `Linear_Port` (`src/tracker/testing/fake-port.ts`): scripted candidate searches (`scriptCandidates`), failures (`scriptFailure`), full request log (`requests()`, `callsOf`), and tracker-state introspection (`world.fake.world.issues`, canonical titles via `presentedTitle`). Zero real tracker requests.

## Run the suites

```bash
node scripts/run-tests.mjs unit        # C15 gate truth table, C17 triggers/outcomes, reclassification writer, CI (e), projection rendering
node scripts/run-tests.mjs contract    # additive-only byte-diff vs retained 0.13.0 report/ledger fixtures (C18.4.1, C17 replay)
node scripts/run-tests.mjs integration # the acceptance reproductions below
node scripts/run-tests.mjs e2e         # intent-release CLI against multi-carrier rows
node scripts/run-tests.mjs property    # evaluator purity, title-uniqueness sweep, decomposition (C16.4.3, C17.6.1)
```

Reproductions are red-first: each lands with its task PR (Principle VI).

## Scenario 1 — Twin "Tasks" across two features (acceptance 1; US1, SC-001)

Fixture repo: two features, each with a task whose base title is `Tasks` (default `feature-prefixed` preset).

```bash
node scripts/run-tests.mjs integration --grep match-honesty-twin-tasks
```

Expected (asserted in-test): each plan task gets its OWN carrier (tracker state); zero cross-adoption/cross-update events; converged report shows zero title diffs; a pre-seeded wrong-feature carrier is NOT adopted — the task creates its own issue and the look-alike appears via existing `unmapped`/stale projections with zero title writes (C15.2.5).

## Scenario 2 — Singular/plural near-pair (acceptance 2; US1 AC2, SC-002)

Same fixture family with an `X` / `Xs` pair across the two features:

```bash
node scripts/run-tests.mjs integration --grep match-honesty-near-title-pair
```

Expected: both tasks land within one apply sequence; neither adopts the other's issue (exact-identity comparison — no similarity); tracker state shows two distinct canonical titles, one carrier each.

## Scenario 3 — No second carrier, ever (acceptance 3; US2, SC-003)

Deterministic-ambiguous lanes driven to exhaustion, plus the two adversarial variants:

```bash
node scripts/run-tests.mjs integration --grep duplicate-carrier-invariant      # re-dispatch to exhaustion
node scripts/run-tests.mjs integration --grep carrier-search-timeout-with-existing  # search TIMEOUT while a carrier exists → later run honors, never creates (C16.1.2c)
node scripts/run-tests.mjs integration --grep spawned-intent-over-live-row      # spawned intent blocked by gate while original row exists (C16.2.3)
node scripts/run-tests.mjs integration --grep seeded-multi-carrier-containment  # two pre-existing issues, one title → contain, no winner, no third (C16.3.2)
node scripts/run-tests.mjs property --grep title-uniqueness-sweep               # scripted interleavings ⇒ ≤1 issue/title in 100% of lanes
```

Expected: AFTER EACH LANE the assertion is on TRACKER STATE — at most one issue per normalized canonical title in the project — plus zero create/update dispatches attributable to rows already carrying a carrier (request log, C16.3.3).

## Scenario 4 — Multi-carrier containment: loud, nameable, two exits (acceptance 4; US3, SC-004/SC-005)

```bash
node scripts/run-tests.mjs integration --grep multi-carrier-escalation          # projection + clause name BOTH carriers (key+title) and BOTH exits; exit 9; CI (e) triggers
node scripts/run-tests.mjs integration --grep multi-carrier-evidence-change     # rename one side → un-contains; lands (1 carrier) or re-contains LOUDLY (still 2+) — never guesses
node scripts/run-tests.mjs integration --grep multi-carrier-release-no-create   # intent-release alone: ONE retry, ZERO create dispatches, retry-cycle-recontained; grant never self-renews
node scripts/run-tests.mjs integration --grep multi-carrier-release-adopts      # one carrier deleted out-of-band → the release-retry ADOPTS the single carrier (no create)
node scripts/run-tests.mjs integration --grep multi-carrier-reclass-zero        # BOTH carriers deleted → reclassified-zero-carrier, 029 escalation, zero creates in the cycle (C17.5)
node scripts/run-tests.mjs integration --grep legacy-count-only-contained       # pre-030 count-in-prose row: frozen, note "legacy-contained", release refused (C17.6.3)
node scripts/run-tests.mjs e2e --grep cli-intent-release                        # multi-carrier rows accepted; evidence-less refused with clean diagnostics; ledger-only, zero tracker calls
```

## Scenario 5 — Honesty posture (FR-013, SC-006)

```bash
node scripts/run-tests.mjs contract --grep report-030-additivity                # pre-030 report/ledger fields byte-identical vs 0.13.0 fixtures; converged runs byte-identical
node scripts/run-tests.mjs unit --grep ci-contained-multi-condition             # condition (e) pure eval; (d) payload byte-stable
node scripts/run-tests.mjs integration --grep durable-anchor-feature-mismatch   # anchor + feature disagreement → loud finding, NO title write, pair kept (C15.3)
```

Expected: no new exit code anywhere (exit 9 while any containment persists); `kind` enum unchanged; CI conditions (a)–(d) decisions unchanged on existing lanes; zero tracker requests attributable to a contained row outside an authorized retry cycle (request-log assertion, C17.4.3).
