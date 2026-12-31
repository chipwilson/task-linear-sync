/**
 * 037 T013 [P] — escape-hatch parity for OpenSpec files (research R8; spec FR-008;
 * contracts/openspec-container-recognition.md C4.2; quickstart scenario D).
 *
 * With `containerIssuePolicy: "issues"` the OpenSpec files reproduce the pre-036
 * (≤ 0.14.1) decision set: every container cell — the document-header rollup, the
 * synthesized "Tasks" rollup, the id-less groups — re-enters the ordinary decision lane
 * and the reported "add-tool-command-surface-capabilities: Tasks" issue is created
 * again, exactly as the leak was filed. The ledger stays ABSENT (036 C5.1) and leaf
 * dispositions are hatch-invariant (the display tags are the only additive
 * difference — R8; FR-005).
 */
import { test } from "node:test";
import assert from "node:assert/strict";

import type { CreateIssueInput } from "task-linear-sync/ports";
import type { Plan } from "task-linear-sync/domain";
import type { SyncEngine } from "../../src/ports/engine.js";

import { buildPlanReportJson } from "../../src/engine/report.js";
import { attachEngine, buildWorld, callsOf, type EngineWorld } from "../helpers/engine-harness.js";
import { createSyncEngine } from "../../src/engine/create.js";

const REPORTED_TITLE = "add-tool-command-surface-capabilities: Tasks";
const CHANGE_FILE = "openspec/changes/add-tool-command-surface-capabilities/tasks.md";

async function withWorld<T>(
  world: string,
  fn: (w: EngineWorld, plan: Plan, engine: SyncEngine) => Promise<T>,
  policy?: "issues",
): Promise<T> {
  const w = await buildWorld(world, policy === undefined ? {} : { config: { containerIssuePolicy: policy } });
  try {
    const engine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
    const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    return await fn(w, plan, engine);
  } finally {
    await w.dispose();
  }
}

test("escape hatch (S1): the heading-led header cell returns to the ordinary lane and creates the pre-036 header issue", async () => {
  await withWorld(
    "openspec-change-header",
    async (w, plan, engine) => {
      const header = plan.entries.find((e) => e.filePath === CHANGE_FILE && e.documentHeader === true);
      assert.ok(header);
      assert.equal(header.decision, "create", "the escape hatch keeps the pre-036 lane byte-for-byte");
      assert.equal(header.containerKind, undefined, "no container tag under 'issues'");
      assert.equal(header.desiredTitle, REPORTED_TITLE);
      const report = buildPlanReportJson(plan) as unknown as { suppressedContainers?: unknown };
      assert.equal(report.suppressedContainers, undefined, "nothing suppressed ⇒ the ledger stays ABSENT (036 C5.1)");

      await engine.applySyncPlan(plan, {
        applyFlag: true,
        confirmationKey: w.config.confirmationKey,
        acceptLowConfidence: plan.lowConfidencePresent,
      });
      const created = callsOf(w, "createIssue").map((r) => r.args[0] as CreateIssueInput);
      assert.ok(
        created.some((c) => c.title === REPORTED_TITLE),
        "the reported junk issue IS created again — the documented hatch behavior (R8)",
      );
    },
    "issues",
  );
});

test("escape hatch (S2/S3): container cells re-enter the ordinary lane; leaf dispositions are hatch-invariant (R8)", async () => {
  const hatch = await withWorld(
    "openspec-groups",
    async (_w, plan) => plan.entries.map((e) => ({ uuid: e.taskUuid, decision: e.decision })),
    "issues",
  );
  const supp = await withWorld("openspec-groups", async (_w, plan) => ({
    containers: plan.entries.filter((e) => e.decision === "suppressed-container").map((e) => e.taskUuid),
    leaves: plan.entries.filter((e) => e.decision !== "suppressed-container").map((e) => ({ uuid: e.taskUuid, decision: e.decision })),
  }));

  assert.equal(supp.containers.length, 3, "rollup + two id-less groups under the shipped default");
  const hatchByUuid = new Map(hatch.map((r) => [r.uuid, r.decision]));
  for (const uuid of supp.containers) {
    assert.equal(hatchByUuid.get(uuid), "create", "every suppressed cell creates again under the hatch (pre-036 shape)");
  }
  assert.deepEqual(
    supp.leaves.map((r) => `${r.uuid}:${r.decision}`).sort(),
    supp.leaves.map((r) => `${r.uuid}:${hatchByUuid.get(r.uuid)}`).sort(),
    "R8: leaf dispositions are byte-identical across the policy flip — the tags are the only additive difference",
  );
});
