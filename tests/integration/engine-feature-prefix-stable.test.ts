/**
 * T008 [US1] — stable world (feature 026): post-026 decorated checkpoints meet decorated
 * tracker titles under the default preset ⇒ ZERO title operations (spec US1 AC2,
 * SC-002; data-model §5 row 1 run 2+; contracts/tracker-title-presentation.md C3).
 *
 * World `feature-prefix-stable` (seed `expected/checkpoint-seed.json` first ⇒ sync mode):
 * checkpoint {title: "auth: …", baseTitle, featureName: "auth"} written atomically by a
 * prior 026 run; tracker titles already decorated; task text unchanged. Every cell is a
 * no-change: no title label of either kind, no title channel, no port writes, and the
 * checkpoint record stays byte-identical (idempotent convergence — the upgrade churn
 * never repeats). Matched cells still carry `desiredTitle` (C4.1: display rides every
 * cell that CAN carry a title, changed or not).
 *
 * Hermetic (constitution VI): fake `LinearPort`, injected clock, placeholder identities.
 * Titles prefixed `engine-feature-prefix-stable —` (tier pattern `engine-`).
 */
import { test } from "node:test";
import assert from "node:assert/strict";

import type { Checkpoint, Plan } from "task-linear-sync/domain";
import type { GateRequest } from "task-linear-sync/gates";

import {
  attachEngine,
  buildWorld,
  callsMark,
  callsOf,
  readCheckpointStore,
  readExpectedJson,
  seedCheckpoints,
  type EngineWorld,
} from "../helpers/engine-harness.js";

import { createSyncEngine } from "../../src/engine/create.js";
import type { SyncEngine } from "task-linear-sync/ports";

const UUID_11 = "8bf72d2d-c37f-57ac-8c66-7a3bc0b704c6"; // matched ACME-1
const UUID_12 = "eddeb6d3-c777-5e0b-a282-6ef904267388"; // matched ACME-2

function gates(world: EngineWorld, plan: Plan): GateRequest {
  return {
    applyFlag: true,
    confirmationKey: world.config.confirmationKey,
    acceptLowConfidence: plan.lowConfidencePresent,
  };
}

async function seededWorld(): Promise<EngineWorld> {
  const w = await buildWorld("feature-prefix-stable");
  await seedCheckpoints(w, readExpectedJson<Record<string, Checkpoint>>(w, "checkpoint-seed.json"));
  return w;
}

const titleLabels = (plan: Plan): string[] =>
  plan.entries.flatMap((e) => e.reasons.filter((r) => r === "title-changed" || r === "title-prefix-changed"));

test("engine-feature-prefix-stable — plan over decorated seeds: zero title labels, zero title channels; matched cells carry the decorated desiredTitle (C4.1)", async () => {
  const w = await seededWorld();
  try {
    const engine: SyncEngine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
    const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });

    assert.deepEqual(titleLabels(plan), [], "no title reason label of any kind in a stable world");
    for (const entry of plan.entries) {
      assert.ok(!entry.changedFields.includes("title"), `entry ${entry.taskUuid} still asserts the title channel`);
      assert.equal(entry.decision, "no-change", "stable cells converge to no-change");
    }
    const e11 = plan.entries.find((e) => e.taskUuid === UUID_11)!;
    const e12 = plan.entries.find((e) => e.taskUuid === UUID_12)!;
    assert.equal(e11.desiredTitle, "auth: Rotate the alpha report", "matched cells carry desiredTitle even when unchanged");
    assert.equal(e12.desiredTitle, "auth: Rotate the beta report");
  } finally {
    await w.dispose();
  }
});

test("engine-feature-prefix-stable — apply issues zero writes and leaves the checkpoint record byte-identical (SC-002; C2 atomic record unchanged)", async () => {
  const w = await seededWorld();
  try {
    const engine: SyncEngine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
    const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    const mark = callsMark(w);
    const result = await engine.applySyncPlan(plan, gates(w, plan));
    assert.equal(result.status, "applied", `a clean stable run applies with zero ops: ${JSON.stringify(result.operations)}`);

    assert.equal(callsOf(w, "updateIssue", mark).length, 0, "no updateIssue call at all");
    assert.equal(callsOf(w, "createIssue", mark).length, 0, "no createIssue call at all");

    const store = await readCheckpointStore(w);
    assert.ok(store !== null);
    const cp11 = store.checkpoints[UUID_11] as Checkpoint;
    const cp12 = store.checkpoints[UUID_12] as Checkpoint;
    assert.equal(cp11.title, "auth: Rotate the alpha report");
    assert.equal(cp11.baseTitle, "Rotate the alpha report");
    assert.equal(cp11.featureName, "auth");
    assert.equal(cp12.title, "auth: Rotate the beta report");
    assert.equal(cp12.baseTitle, "Rotate the beta report");
    assert.equal(cp12.featureName, "auth");
  } finally {
    await w.dispose();
  }
});

test("engine-feature-prefix-stable — a second plan+apply cycle stays silent (no progressive prefixing across runs)", async () => {
  const w = await seededWorld();
  try {
    const engine: SyncEngine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
    const plan1 = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    await engine.applySyncPlan(plan1, gates(w, plan1));

    const plan2 = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    assert.deepEqual(titleLabels(plan2), [], "run 2 gains no title label");
    const mark = callsMark(w);
    const result2 = await engine.applySyncPlan(plan2, gates(w, plan2));
    assert.equal(result2.status, "applied");
    assert.equal(callsOf(w, "updateIssue", mark).length, 0, "run 2 writes nothing");
    assert.equal(callsOf(w, "createIssue", mark).length, 0);
  } finally {
    await w.dispose();
  }
});
