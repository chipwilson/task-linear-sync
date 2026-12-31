/**
 * 037 T011 [US3] — a pre-existing OpenSpec container issue surfaces as a read-only
 * cleanup candidate and stops syncing (quickstart scenario C; spec US3 AC1–AC3;
 * contracts/openspec-container-recognition.md C5; data-model DM5; FR-006/007).
 *
 * `openspec-legacy-container` is the board state of a team that synced the reported
 * change before the suppression lanes shipped: the synthesized container's issue exists
 * (title "add-tool-command-surface-capabilities: Tasks") carrying the canonical page-0
 * carrier attachment naming the rollup's durable UUID. Under the default `suppress`
 * posture:
 *  - the cell matches by durable identity, yet plans NOTHING;
 *  - the ledger flags `cleanupCandidate: true` + issueId (C5.1 — identity-anchor only);
 *  - apply performs ZERO mutations against the issue; the second run stays a
 *    zero-change fixpoint;
 *  - operator-close simulation: the ignored issue leaves the match pool, the row stays
 *    listed but not a candidate, and NO replacement issue is created (US3 AC3).
 * Hermetic over the fake `Linear_Port` — zero real calls.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import type { GateRequest } from "task-linear-sync/gates";

import { attachEngine, buildWorld, mutationCalls, type EngineWorld } from "../helpers/engine-harness.js";
import { buildPlanReportJson } from "../../src/engine/report.js";
import { createSyncEngine } from "../../src/engine/create.js";

const ROLLUP_UUID = "7da65e00-5346-5f2e-82ca-e9ad46dbbbf7";
const ISSUE_ID = "ac000000-0000-4000-8000-000000000301";

function gates(w: EngineWorld, lowConfidencePresent: boolean): GateRequest {
  return { applyFlag: true, confirmationKey: w.config.confirmationKey, acceptLowConfidence: lowConfidencePresent };
}

interface Ledger {
  suppressedContainers?: { taskUuid: string; cleanupCandidate: boolean; issueId?: string; containerKind: string; title: string }[];
}

test("037 scenario C: legacy '…: Tasks' issue is a flag-only cleanup candidate with zero future mutations", async () => {
  const w = await buildWorld("openspec-legacy-container");
  try {
    const engine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
    const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });

    const cell = plan.entries.find((e) => e.taskUuid === ROLLUP_UUID);
    assert.ok(cell, "the container cell stays visible (no silent loss)");
    assert.equal(cell.decision, "suppressed-container");
    assert.equal(cell.match?.issueId, ISSUE_ID, "the durable carrier identifies the legacy issue (C5.1)");
    assert.deepEqual(cell.changedFields, [], "the match plans NO change");

    const rows = (buildPlanReportJson(plan) as unknown as Ledger).suppressedContainers;
    const row = rows?.find((r) => r.taskUuid === ROLLUP_UUID);
    assert.ok(row);
    assert.equal(row.cleanupCandidate, true, "identity-anchor hit ⇒ cleanup candidate");
    assert.equal(row.issueId, ISSUE_ID);
    assert.equal(row.containerKind, "rollup");
    assert.equal(row.title, "add-tool-command-surface-capabilities: Tasks");

    const before = w.fake.world.issues.get(ISSUE_ID)!;
    const applied = await engine.applySyncPlan(plan, gates(w, plan.lowConfidencePresent));
    assert.equal(applied.status, "applied");
    const calls = mutationCalls(w);
    assert.ok(
      !JSON.stringify(calls).includes(ISSUE_ID),
      `nothing is dispatched against ${ISSUE_ID}`,
    );
    const after = w.fake.world.issues.get(ISSUE_ID)!;
    assert.deepEqual(
      { title: after.title, description: after.description, stateType: after.stateType, updatedAt: after.updatedAt },
      { title: before.title, description: before.description, stateType: before.stateType, updatedAt: before.updatedAt },
      "the legacy issue is byte-untouched (FR-007)",
    );

    // Fixpoint: a second run still suppresses and writes nothing.
    const plan2 = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    assert.equal(plan2.entries.find((e) => e.taskUuid === ROLLUP_UUID)?.decision, "suppressed-container");
    const writesBefore = mutationCalls(w).length;
    await engine.applySyncPlan(plan2, gates(w, plan2.lowConfidencePresent));
    assert.equal(mutationCalls(w).length, writesBefore, "second apply: ZERO tracker writes");

    // Run report carries the identical candidate row (C5.4).
    const runDir = join(w.state.paths.reports, applied.runId);
    const runJson = JSON.parse(readFileSync(join(runDir, "report.json"), "utf8")) as Ledger;
    const runRow = (runJson.suppressedContainers ?? []).find((r) => r.taskUuid === ROLLUP_UUID);
    assert.equal(runRow?.cleanupCandidate, true, "the run report flags the same candidate");
  } finally {
    await w.dispose();
  }
});

test("037 operator cleanup: closing the candidate ends the flag without a replacement or a warning (US3 AC3)", async () => {
  const w = await buildWorld("openspec-legacy-container");
  try {
    const engine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
    const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    await engine.applySyncPlan(plan, gates(w, plan.lowConfidencePresent));
    const issuesBefore = w.fake.world.issues.size;

    const live = w.fake.world.issues.get(ISSUE_ID)!;
    w.fake.world.issues.set(ISSUE_ID, { ...live, stateType: "canceled" }); // ignoredTypes ∈ config

    const plan2 = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    const cell2 = plan2.entries.find((e) => e.taskUuid === ROLLUP_UUID);
    assert.ok(cell2);
    assert.equal(cell2.decision, "suppressed-container", "still a container — never lapses into a create");
    assert.equal(cell2.match?.issueId, undefined, "the ignored issue left the match pool");
    const rows2 = (buildPlanReportJson(plan2) as unknown as Ledger).suppressedContainers;
    const row2 = rows2?.find((r) => r.taskUuid === ROLLUP_UUID);
    assert.ok(row2);
    assert.equal(row2.cleanupCandidate, false, "closed ⇒ no longer a candidate");
    assert.equal(row2.issueId, undefined);

    const writesBefore = mutationCalls(w).length;
    await engine.applySyncPlan(plan2, gates(w, plan2.lowConfidencePresent));
    assert.equal(w.fake.world.issues.size, issuesBefore, "no replacement issue is created for the closed container");
    assert.equal(mutationCalls(w).length, writesBefore, "and the run stays zero-write — no missing-issue churn");
  } finally {
    await w.dispose();
  }
});
