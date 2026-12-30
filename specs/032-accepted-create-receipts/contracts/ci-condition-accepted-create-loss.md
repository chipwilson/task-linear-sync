# Contract C4: CI Condition (f) `accepted-create-loss`

**Scope**: `CI_Enforcement_Action` + CI wrapper — one new condition, ENVIRONMENT-INTEGRITY
class. Normative for FR-011, FR-012, SC-006; mirrors `specs/013-ci-enforcement-layer/
contracts/action.md` (conditions a–e unchanged).

## C4.1 Condition definition

| Element | Value |
|---|---|
| id | `f` (appended to `CONDITION_IDS`; order a…f) |
| name | `accepted-create-loss` |
| count | `acceptedCreateLoss` = report `acceptedCreateLosses.count ?? 0` — ALWAYS computed (d/e precedent), report-driven, zero tracker calls |
| toggle | `--fail-on-accepted-create-loss`, env `TLS_CI_FAIL_ON_ACCEPTED_CREATE_LOSS`, action input `fail-on-accepted-create-loss` — default **true**, `parseBool` posture, explicit `false` opts out |
| threshold | `--accepted-create-loss-threshold`, env `TLS_CI_ACCEPTED_CREATE_LOSS_THRESHOLD`, action input `accepted-create-loss-threshold` — default **0** |
| predicate | `failOnAcceptedCreateLoss && acceptedCreateLoss > acceptedCreateLossThreshold` (condition-(e) `?? true / ?? 0` shape) |
| fires on | tracker-accepted writes later proven absent (loss entries) ONLY |
| never fires on | `unverifiedCount` (unknown ≠ loss), delayed-visibility records, missing/absent projection (⇒ 0), plan/check reports without the field |

## C4.2 Wrapper/action surface

1. `FLAG_NAMES` gains the two flags (closed-set maintenance); `ENV_BY_FLAG` gains the two
   env mappings; settings validation joins the one-collected-`CiConfigError` posture.
2. `action.yml` gains the two inputs (descriptions name condition (f) and the opt-out,
   matching the contained-* input wording) and the env passthrough; args appended only
   when non-default, mirroring the `contained-multi` pattern. Outputs posture unchanged:
   `status` (`pass`/`fail`) + counts ride `summary`; `COUNT_KEYS` gains the (f) row so the
   per-condition pass/fail line renders.
3. Decision semantics unchanged: `status = triggered.length === 0 ? "pass" : "fail"`;
   wrapper exit 0 pass / 1 fail / 2 config-or-artifact / 3 CLI failure. The action keeps
   invoking the published read-only CLI — no apply mode, no engine coupling (constitution
   V), and the (f) count derives ONLY from the report artifact.

## C4.3 Semantics (honesty)

A tracker that drops accepted writes fails condition (f) — an environment-integrity signal
shaped exactly like conditions (d)/(e) — instead of the loss masquerading as a
sync-behavior failure. Unknowns (`create-unverified`) are visible in the report
(`unverifiedCount`) but NEVER fail (f); consumers who want unknowns loud can alert on the
projection directly. Condition (f) failing coincides with the run's exit 9 posture (C3.4)
but is computed independently from the artifact, like every other condition.

## C4.4 Enforcement

Unit: `ci-evaluate` predicate matrix (off/on × threshold × count; absent field ⇒ 0;
unverified never counted); `ci-settings` defaults (true/0) + opt-out parsing + env
mapping; `ci-summary` (f) row; `ci-report-input` optional-field validation. Integration:
condition matrix with a loss-bearing fixture report fails (f) and passes a–e;
`tests/fixtures/reports/032-additivity/` fixtures drive it. E2E: `ci-enforcement-action`
with `fail-on-accepted-create-loss: false` passes; default fails on the loss fixture.
Contract: `ci-action-shape` (six conditions documented), `ci-defaults-scan` (no
organization literals in the new input descriptions).
