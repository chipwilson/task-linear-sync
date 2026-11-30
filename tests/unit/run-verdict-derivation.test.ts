/**
 * T019 [P] [US3] (feature 025) — pure run-verdict derivation (data-model §3/§4;
 * contracts/run-verdict-and-exit.md C1): the degraded verdict is ENGINE-OWNED and
 * derives from the finding set — no surface recomputes it (Principle V).
 *
 * Legs (verbatim rule): "every planned channel … that neither wrote nor converged at
 * apply time yields one `channel-not-applied` finding (already-live-equal counts as
 * converged — no finding, no degradation)"; every failed outcome yields exactly one
 * `create-lost` finding and every indeterminate-containment outcome exactly one
 * `create-indeterminate`; a mixed converged+degraded run degrades as a whole
 * (worst cell wins).
 *
 * Pure: outcome fixtures only — no world, no port, no clock (the integration legs
 * live in tests/integration/degraded-run-reporting.test.ts).
 */
import { test } from "node:test";
import assert from "node:assert/strict";

import type { DegradationFinding, OperationOutcome } from "task-linear-sync/ports";

import { deriveDegradationFindings, deriveRunVerdict } from "../../src/engine/apply.js";

function outcome(over: Partial<OperationOutcome> & { taskUuid: string }): OperationOutcome {
  return { decision: "update", status: "applied", ...over };
}

test("clean run — applied/skipped outcomes only ⇒ zero findings ⇒ verdict applied", () => {
  const findings = deriveDegradationFindings([
    outcome({ taskUuid: "u-1", decision: "create", status: "applied" }),
    outcome({ taskUuid: "u-2", decision: "conflict", status: "skipped", detail: "conflict recorded for the report (report-only posture) — no mutation toward this cell" }),
    outcome({ taskUuid: "u-3", status: "skipped", detail: "the live state already matches the plan — zero tracker writes" }),
  ]);
  assert.deepEqual(findings, [], "nothing failed — nothing to report");
  assert.equal(deriveRunVerdict(findings), "applied");
});

test("failed create outcome ⇒ exactly one create-lost finding ⇒ degraded", () => {
  const findings = deriveDegradationFindings([
    outcome({
      taskUuid: "u-1",
      decision: "create",
      status: "failed",
      detail: "create refused before dispatch (TrackerConfigError: unknown workflow state) — nothing was dispatched",
    }),
  ]);
  assert.equal(findings.length, 1, "exactly one finding for the failed outcome");
  assert.equal(findings[0]!.kind, "create-lost");
  assert.equal(findings[0]!.taskUuid, "u-1");
  assert.equal(findings[0]!.field, null, "field is set ONLY for channel-not-applied (FR-008)");
  assert.match(findings[0]!.cause, /TrackerConfigError/);
  assert.equal(deriveRunVerdict(findings), "degraded");
});

test("indeterminate containment outcome ⇒ create-indeterminate (never create-lost)", () => {
  const findings = deriveDegradationFindings([
    outcome({
      taskUuid: "u-9",
      decision: "create",
      status: "failed",
      detail:
        "create outcome indeterminate (no carrier reconciled) — subtree skipped, exactly-one-attempt honored, replay permanently prohibited (FR-012)",
    }),
  ]);
  assert.equal(findings.length, 1);
  assert.equal(findings[0]!.kind, "create-indeterminate");
  assert.equal(deriveRunVerdict(findings), "degraded");
});

test("channel-not-applied finding ⇒ degraded (planned, not applied is visible)", () => {
  const finding: DegradationFinding = {
    taskUuid: "u-4",
    kind: "channel-not-applied",
    field: "title",
    cause: "prefer-newer resolved tracker-newer — conflict markers rendered",
  };
  assert.equal(deriveRunVerdict([finding]), "degraded");
});

test("mixed converged + degraded run ⇒ worst cell wins", () => {
  const outcomeFindings = deriveDegradationFindings([
    outcome({ taskUuid: "u-1", decision: "create", status: "applied" }),
    outcome({ taskUuid: "u-2", status: "skipped", detail: "the live state already matches the plan — zero tracker writes" }),
    outcome({ taskUuid: "u-3", decision: "create", status: "failed", detail: "create refused before dispatch (TrackerConfigError: x)" }),
  ]);
  const channel: DegradationFinding = { taskUuid: "u-4", kind: "channel-not-applied", field: "title", cause: "prefer-newer resolved tracker-newer — conflict markers rendered" };
  const findings = [...outcomeFindings, channel];
  assert.equal(findings.length, 2, "the failed cell contributes one finding; the channel another; converged cells none");
  assert.equal(deriveRunVerdict(findings), "degraded", "one degraded cell degrades the run");
});

test("live-already-equal channels converge — no finding, no degradation (verbatim rule)", () => {
  // The apply pass records a converged (applied, zero-write) outcome for cells whose
  // planned channels already match live; derivation must stay silent for them.
  const findings = deriveDegradationFindings([
    outcome({ taskUuid: "u-5", status: "applied", detail: undefined }),
    outcome({ taskUuid: "u-6", status: "skipped", detail: "the live state already matches the plan — zero tracker writes" }),
  ]);
  assert.deepEqual(findings, []);
  assert.equal(deriveRunVerdict(findings), "applied");
});
