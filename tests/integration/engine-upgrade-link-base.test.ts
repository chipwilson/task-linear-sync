/**
 * T020 [US3] (feature 035) — upgrade without duplicates at the ENGINE level (spec
 * US3-AS2, SC-005; research R8). World `upgrade-link-base` is a steady-state install
 * from before the default flip: clean matched tasks, seeded checkpoints, page-0
 * anchors riding the legacy placeholder host.
 *
 *  - upgrade run — config resolves the SHIPPED localhost default: every task keeps its
 *    issue (title-signal pairing; research R8) and the plan contains ZERO `create`
 *    actions ⇒ no duplicate issues (SC-005), nothing orphaned;
 *  - pinned run — config pins the legacy host (the documented chain-continuity
 *    posture, docs/configuration-reference.md): the same pairing and decisions, with
 *    the durable anchors themselves owning the match.
 *
 * Hermetic (constitution VI): engine over the fake Linear_Port, injected clock,
 * placeholder identities; tier pattern `engine-`.
 */
import { test } from "node:test";
import assert from "node:assert/strict";

import type { Checkpoint, Plan } from "task-linear-sync/domain";
import { loadConfig } from "task-linear-sync/config";

import {
  attachEngine,
  buildWorld,
  readExpectedJson,
  seedCheckpoints,
  type EngineWorld,
} from "../helpers/engine-harness.js";
import { LEGACY_LINK_BASE_DEFAULT } from "../helpers/test-utils.js";

import { createSyncEngine } from "../../src/engine/create.js";
import type { SyncEngine } from "task-linear-sync/ports";

const ISSUE_1 = "ac000000-0000-4000-8000-000000000301";
const ISSUE_2 = "ac000000-0000-4000-8000-000000000302";
const TASK_1 = "0b0758de-2312-5bba-bac9-1aeffc167956";
const TASK_2 = "f7304c0a-9e93-5af4-b817-8a963c509e41";

async function seededWorld(options?: Parameters<typeof buildWorld>[1]): Promise<EngineWorld> {
  const w = await buildWorld("upgrade-link-base", options);
  await seedCheckpoints(w, readExpectedJson<Record<string, Checkpoint>>(w, "checkpoint-seed.json"));
  return w;
}

async function planFor(options?: Parameters<typeof buildWorld>[1]): Promise<{ w: EngineWorld; plan: Plan }> {
  const w = await seededWorld(options);
  const engine: SyncEngine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
  const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
  return { w, plan };
}

test("engine-upgrade-link-base — upgrade run (shipped localhost default): zero creates, no task orphaned (SC-005)", async () => {
  // Resolve the SHIPPED default — exactly what an operator's unchanged config gets.
  const shipped = loadConfig({}).attachmentBaseHost;
  assert.equal(shipped, "http://localhost:8790", "035 flipped the built-in default");
  const { w, plan } = await planFor({ config: { attachmentBaseHost: shipped } });
  try {
    assert.equal(
      plan.entries.filter((e) => e.decision === "create").length,
      0,
      "no task may be orphaned into a duplicate create (SC-005)",
    );
    assert.equal(plan.entries.length, 2, "both pre-upgrade tasks are still in the plan");
    const m1 = plan.entries.find((e) => e.taskUuid === TASK_1)?.match;
    const m2 = plan.entries.find((e) => e.taskUuid === TASK_2)?.match;
    assert.ok(m1 !== undefined && m2 !== undefined, "each task keeps ITS issue after the default change");
    assert.equal(m1.issueId, ISSUE_1);
    assert.equal(m2.issueId, ISSUE_2);
    assert.equal(plan.lowConfidencePresent, false, "title-signal pairing stays high-confidence");
  } finally {
    await w.dispose();
  }
});

test("engine-upgrade-link-base — pinned run (legacy host pinned): same pairing, durable anchors, decisions unchanged vs the upgrade run", async () => {
  // The documented migration posture (docs/configuration-reference.md): pin the
  // legacy host and the anchors stay authoritative. Baseline note: these pre-026
  // bare titles carry the 026 title-decorator churn (same as `linear-changed`'s
  // clean cell) — 035-relevant or not, the point is the 035 default flip changes
  // NOTHING about pairing or decisions (SC-005).
  const shipped = loadConfig({}).attachmentBaseHost;
  const { w: wa, plan: upgrade } = await planFor({ config: { attachmentBaseHost: shipped } });
  const { w: wb, plan: pinned } = await planFor({ config: { attachmentBaseHost: LEGACY_LINK_BASE_DEFAULT } });
  try {
    const decisions = (p: Plan) => p.entries.map((e) => `${e.taskUuid}:${e.decision}:${e.match?.issueId ?? "-"}`);
    assert.deepEqual(decisions(pinned), decisions(upgrade), "the flip changes no decision and no pairing");
    assert.equal(pinned.entries.filter((e) => e.decision === "create").length, 0);
    for (const [taskUuid, issueId] of [
      [TASK_1, ISSUE_1],
      [TASK_2, ISSUE_2],
    ] as const) {
      const entry = pinned.entries.find((e) => e.taskUuid === taskUuid);
      assert.ok(entry?.match !== undefined, `task ${taskUuid} stays paired`);
      assert.equal(entry.match.durableIdentity, true, "the legacy anchor is authoritative while pinned");
      assert.equal(entry.match.issueId, issueId);
    }
    const upgradeDurable = upgrade.entries.map((e) => e.match?.durableIdentity);
    assert.deepEqual(upgradeDurable, [false, false], "honesty: under the new default pairing rides the non-durable signals");
  } finally {
    await wa.dispose();
    await wb.dispose();
  }
});
