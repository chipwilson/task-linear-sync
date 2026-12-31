/**
 * 037 T014 [P] — determinism + convergence for OpenSpec suppression (spec FR-005;
 * SC-003; data-model invariants 3/4; DM4 ledger determinism).
 *
 * Over all three OpenSpec worlds under the shipped default:
 *  - three consecutive plans are entry-for-entry identical (deterministic,
 *    content-derived recognition — no clock/randomness in the disposition);
 *  - apply → replan → re-apply converges: the second apply performs ZERO tracker
 *    writes and the ledger row set is stable;
 *  - the ledger (filePath:taskUuid:containerKind:title) is identical between the plan
 *    report and the second plan report (SC-004 accounting is deterministic).
 */
import { test } from "node:test";
import assert from "node:assert/strict";

import type { GateRequest } from "task-linear-sync/gates";
import type { Plan } from "task-linear-sync/domain";

import { buildPlanReportJson } from "../../src/engine/report.js";
import { attachEngine, buildWorld, mutationCalls } from "../helpers/engine-harness.js";
import { createSyncEngine } from "../../src/engine/create.js";

const WORLDS = ["openspec-change-header", "openspec-heading-less", "openspec-groups"] as const;

function canonical(plan: Plan): string[] {
  return plan.entries
    .map((e) => `${e.filePath}:${e.taskUuid}:${e.decision}:${e.containerKind ?? ""}:${e.desiredTitle ?? ""}`)
    .sort();
}

function ledger(plan: Plan): string[] {
  const rows = (buildPlanReportJson(plan) as unknown as {
    suppressedContainers?: { filePath: string; taskUuid: string; containerKind: string; title: string }[];
  }).suppressedContainers;
  return (rows ?? []).map((r) => `${r.filePath}:${r.taskUuid}:${r.containerKind}:${r.title}`).sort();
}

for (const world of WORLDS) {
  test(`determinism + convergence — ${world}`, async () => {
    const w = await buildWorld(world);
    try {
      const engine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
      const planA = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
      const planB = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
      assert.deepEqual(canonical(planB), canonical(planA), "repeated plans are entry-for-entry identical (FR-005)");
      assert.deepEqual(ledger(planB), ledger(planA), "the ledger is deterministic (SC-004)");
      assert.ok(ledger(planA).length > 0, `${world}: at least one suppressed row exists to stabilize`);

      const gates = (plan: Plan): GateRequest => ({
        applyFlag: true,
        confirmationKey: w.config.confirmationKey,
        acceptLowConfidence: plan.lowConfidencePresent,
      });
      await engine.applySyncPlan(planA, gates(planA));

      const planC = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
      assert.deepEqual(
        planC.entries.filter((e) => e.decision === "create" || e.decision === "update"),
        [],
        "converged: nothing pending after apply",
      );
      assert.deepEqual(ledger(planC), ledger(planA), "suppression survives convergence — same rows, not absence");
      const writesBefore = mutationCalls(w).length;
      await engine.applySyncPlan(planC, gates(planC));
      assert.equal(mutationCalls(w).length, writesBefore, "SC-003: second apply performs ZERO tracker writes");
    } finally {
      await w.dispose();
    }
  });
}
