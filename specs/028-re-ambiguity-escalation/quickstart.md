# Quickstart: Validating Re-Ambiguity Recognition and Escalation

Validation guide for feature 028. Shapes and rules live in [data-model.md](./data-model.md) and [contracts/](./contracts/); this file only tells you how to run and what to observe.

## Prerequisites

- Node.js ≥ 20.0.0; dependencies install from the locked manifest: `npm ci`
- **Base requirement (research D1 — MET)**: run against the feature branch created from the **`v0.11.0` tag** (contains feature 027's surface: ambiguity classification, `re-resolvable` posture, guarded re-dispatch, `reconciliations` projection). Verified with: `grep -c "zero-carrier" src/engine/apply.ts` and `grep -c "reconciliations" src/engine/report.ts` — both non-zero.
- Everything below is hermetic — every scenario runs against the injected fake `Linear_Port` (`src/tracker/testing/fake-port.ts`), zero real tracker requests. The only real-tracker activity is the maintainer-executed long-title probe (research D6 leg 3), recorded manually.

## Build & full gate

```bash
npm run build && npm run compile:tests   # tsc build + test compilation
npm run lint && npm run typecheck        # lint + strict types
npm test                                 # pretest + all tiers (unit/contract/integration/e2e)
```

Expected: all tiers green; coverage ≥ configured minimum; no newly skipped required tests.

## Scenario 1 — Deterministic reproduction (US1, P1)

Test: `tests/unit/engine-reambiguity-recognition.test.ts`, `tests/integration/reambiguous-create-lane.test.ts`.

1. Fake world: create dispatch ends ambiguous; every carrier probe returns zero.
2. Apply run #1 → intent recorded zero-carrier / re-resolvable (027 posture; NO re-ambiguity fields — this is the first-time discriminator, contract C10.1.2).
3. Apply run #2 → re-resolution zero, guard re-check zero, ONE guarded re-dispatch (fake-port request log: exactly 1 re-dispatch, immediately preceded by the fresh zero observation), outcome ambiguous zero-carrier again.
4. Assert: ledger row has `reAmbiguous: true`, `reAmbiguityCount: 2`, trail entry linked to the original class, `terminal: "contained-reambiguated"`, recorded `AlternateChannelAttempt`; report exits 9 with a `create-indeterminate` entry carrying `reAmbiguous`/`reAmbiguityCount`/`ambiguityClass`/`intentId`/`attemptCount`.
5. Apply runs #3…#10 → ZERO tracker requests attributable to the row (frozen terminal), the actionable degradation re-surfaces every run, exit stays 9, count/terminal persist.
6. Loop-freedom: assert the request log never shows a third create for the intent at any repeat count (SC-001).

## Scenario 2 — Alternate-channel postures (US2, P2)

Test: `tests/unit/engine-reambiguity-alt-channel.test.ts`, `tests/contract/port-candidate-search.test.ts`.

| Fake setup | Expected terminal | Expected log facts |
|------------|-------------------|--------------------|
| Identity search always zero; candidate search returns one issue whose carrier confirms | `reconciled` + `viaAlternateChannel` in reconciliations projection; subtree resumes same run; run converges to exit 0 | candidate search ≤ 1 call; identity confirmation present; ZERO create calls |
| Candidate search returns two confirmed carriers | multi-carrier containment (027 posture unchanged) | no adoption, no create |
| Candidate search returns zero / scripted failure / capability undeclared and enumeration disabled | `contained-reambiguated` with actionable degradation | attempt recorded (`no-confirmation` / `search-failed` / `skipped-no-capability`) |

## Scenario 3 — Many-rows lane shape, bounded cost (lane 2)

Test: `tests/integration/reambiguous-many-rows.test.ts`.

Many rows re-ambiguating every recovery round; after one apply each row is either healed or terminated. Assert per-run request counts: per-row lookups ≤ (re-resolution + guard re-check + 1 candidate step), enumeration fallback shared once per container/run, and terminal rows contribute zero requests on the following apply (data-model §7.3).

## Scenario 4 — Long-title leg (US3, P3)

Test: `tests/integration/long-title-determinism.test.ts` (+ `tests/unit/titles-long-title-shortening.test.ts` if the fix ships).

1. Task with a ~300-character derived title; apply repeatedly.
2. Assert the two-end-state rule (FR-010/SC-004): EITHER the create lands on every apply (zero ambiguous outcomes, zero presence diffs — with a per-cell title-normalization note if dispatched shortened), OR the row terminates `contained-reambiguated` and is reported as reproducible.
3. Wire-shape harness (fake `scriptedFailures`): timeout-mid-create, definite oversized-payload rejection, dropped-response — each classified per the client-path audit (research D6 leg 2); only the ambiguous shapes drive re-ambiguity.
4. If shortened: re-apply over unchanged inputs → stored title bytes byte-identical (fixed-point), decoration never doubled (feature 026 suite green), full text present in the description payload.
5. Real-tracker probe (manual): record outcome + evidence in the investigation note shipped per FR-016; never automated in CI.

## Scenario 5 — Consumer additivity (US4, P4)

Tests: extend `tests/integration/degraded-run-reporting.test.ts`; contract diff per C10.4.

- Parse a post-028 `report.json` with a pre-028-typed reader → every pre-existing field byte-identical against retained 0.11.0 fixtures for equivalent scenarios.
- Ledger trail replays the ordered history (original classification → re-observation + alt attempt → terminal) machine-readable after process restart (fresh process, same state dir).
- Exit-code table unchanged: 0 only on convergence; 9 for any unresolved ambiguity; no value outside the published table.

## Non-regression sweep

```bash
npm run test:unit && npm run test:integration && npm run test:contract && npm run test:e2e
```

Focus check: the feature-025 suites (completion-state resolution, replay-eligible refused creates), the feature-026 suites (title decoration exactly-once), and the feature-027 healing suite must pass **unmodified**; a fully converged run's report output stays byte-identical to the previous release.

## Reading the result

- Operator: Degradations section shows the reproducible failure ("reproducible — observed N times") with intent identity, attempt count, and classification.
- Fleet: match `kind: "create-indeterminate"` + `reAmbiguous === true` (+ count/class/terminal), never the cause sentence.
- Ledger: `intents/<intentId>.json` `trail[]` + `reAmbiguity*` + `terminal` fields (contract C9).
