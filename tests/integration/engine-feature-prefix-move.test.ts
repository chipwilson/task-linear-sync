/**
 * T008 [US1] — feature-move world (feature 026, FR-013 / clarification Q1): a task folder
 * moved `specs/auth → specs/billing` AFTER a decorated 026 sync. Durable identity carried
 * the move (checkpoint + canonical attachment keyed by the CURRENT uuid, the same issue),
 * while the checkpoint's recorded `featureName` still names the PRE-move folder.
 *
 * Expected (data-model §5 row 3; contracts/tracker-title-presentation.md C1–C3):
 *  - run 1 plan: exactly ONE `title-prefix-changed` refresh on the matched cell (base
 *    text unchanged ⇒ prefix-driven, never `title-changed`), `desiredTitle` =
 *    `billing: Rotate the alpha report`;
 *  - run 1 apply: one title-only patch to the SAME issue id (no duplicate create — Q1
 *    never orphaned); the checkpoint advances atomically to the billing identity (C2.1);
 *  - run 2: zero title labels, zero title operations (converged).
 *
 * Hermetic (constitution VI): fake `LinearPort`, injected clock, placeholder identities.
 * Titles prefixed `engine-feature-prefix-move —` (tier pattern `engine-`).
 */
import { test } from "node:test";
import assert from "node:assert/strict";

import type { Checkpoint, Plan } from "task-linear-sync/domain";
import type { GateRequest } from "task-linear-sync/gates";
import type { IssueUpdatePatch } from "task-linear-sync/ports";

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

// CURRENT (post-move billing) uuid — durable identity survived the move (see world README).
const UUID_MOVE = "1414da77-1fde-53f1-bfae-1e91ccdb5a82";
const ISSUE_1 = "ac000000-0000-4000-8000-000000000301";

function gates(world: EngineWorld, plan: Plan): GateRequest {
  return {
    applyFlag: true,
    confirmationKey: world.config.confirmationKey,
    acceptLowConfidence: plan.lowConfidencePresent,
  };
}

async function seededWorld(): Promise<EngineWorld> {
  const w = await buildWorld("feature-prefix-move");
  await seedCheckpoints(w, readExpectedJson<Record<string, Checkpoint>>(w, "checkpoint-seed.json"));
  return w;
}

const titleLabels = (plan: Plan): string[] =>
  plan.entries.flatMap((e) => e.reasons.filter((r) => r === "title-changed" || r === "title-prefix-changed"));

test("engine-feature-prefix-move — run 1 plan: exactly one title-prefix-changed refresh with the billing desiredTitle, never title-changed (FR-013, C3)", async () => {
  const w = await seededWorld();
  try {
    const engine: SyncEngine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
    const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });

    assert.deepEqual(titleLabels(plan), ["title-prefix-changed"], "the move produces exactly ONE prefix label, workspace-wide");
    const entry = plan.entries.find((e) => e.taskUuid === UUID_MOVE)!;
    assert.equal(entry.decision, "update", "the prefix refresh asserts an update");
    assert.ok(!entry.reasons.includes("title-changed"), "base text unchanged ⇒ never labeled title-changed (C3.1)");
    assert.deepEqual(entry.changedFields, ["title"], "bounded to the title channel");
    assert.ok(entry.reasons.includes("no-description-conflict"), "description side untouched");
    assert.equal(entry.desiredTitle, "billing: Rotate the alpha report", "desiredTitle carries the CURRENT feature identity");
  } finally {
    await w.dispose();
  }
});

test("engine-feature-prefix-move — run 1 apply: one title-only patch on the SAME issue (no duplicate create, Q1); checkpoint advances to the billing identity atomically (C2.1)", async () => {
  const w = await seededWorld();
  try {
    const engine: SyncEngine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
    const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    const mark = callsMark(w);
    const result = await engine.applySyncPlan(plan, gates(w, plan));
    assert.equal(result.status, "applied", `healthy move run applies cleanly: ${JSON.stringify(result.operations)}`);

    const titlePatches = callsOf(w, "updateIssue", mark).filter(
      (c) => c.ok && (c.args[1] as IssueUpdatePatch).title !== undefined,
    );
    assert.equal(titlePatches.length, 1, "exactly one title patch");
    assert.equal(titlePatches[0]!.args[0], ISSUE_1, "the SAME issue id carries the move — the durable identity is never orphaned (Q1)");
    assert.equal((titlePatches[0]!.args[1] as IssueUpdatePatch).title, "billing: Rotate the alpha report");
    assert.equal(Object.keys(titlePatches[0]!.args[1] as IssueUpdatePatch).join(), "title", "the move patch is title-only");
    assert.equal(callsOf(w, "createIssue", mark).length, 0, "no duplicate create for the moved task");

    const store = await readCheckpointStore(w);
    assert.ok(store !== null);
    const cp = store.checkpoints[UUID_MOVE] as Checkpoint;
    assert.equal(cp.issueId, ISSUE_1, "the checkpoint keeps the same issue identity across the move");
    assert.equal(cp.title, "billing: Rotate the alpha report", "checkpoint.title records the presented write (C2.3)");
    assert.equal(cp.baseTitle, "Rotate the alpha report", "baseTitle records the undecorated write");
    assert.equal(cp.featureName, "billing", "featureName advances to the CURRENT identity (FR-010)");
  } finally {
    await w.dispose();
  }
});

test("engine-feature-prefix-move — run 2 over unchanged inputs: the refreshed prefix stays stable, zero title operations (FR-013 tail)", async () => {
  const w = await seededWorld();
  try {
    const engine: SyncEngine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
    const plan1 = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    await engine.applySyncPlan(plan1, gates(w, plan1));

    const plan2 = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    assert.deepEqual(titleLabels(plan2), [], "no title label after the one-time refresh");
    const entry = plan2.entries.find((e) => e.taskUuid === UUID_MOVE)!;
    assert.equal(entry.desiredTitle, "billing: Rotate the alpha report", "desiredTitle stays byte-stable at the refreshed form");

    const mark = callsMark(w);
    const result2 = await engine.applySyncPlan(plan2, gates(w, plan2));
    assert.equal(result2.status, "applied");
    assert.equal(
      callsOf(w, "updateIssue", mark).filter((c) => c.ok && (c.args[1] as IssueUpdatePatch).title !== undefined).length,
      0,
      "zero title updates after convergence",
    );
  } finally {
    await w.dispose();
  }
});
