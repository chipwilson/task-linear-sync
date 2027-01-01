/**
 * T013 [US2] — the move run: a synced plan document MOVES live→archive (bytes unchanged)
 * and the next run is an UPDATE run on the SAME durable identities — zero creates, zero
 * deletes attributed to the move (contract superpowers-archive-root.md C3.2; spec US2
 * Independent Test / AC2; constitution II). The second half pins the duplicate transient:
 * the same filename present in BOTH roots plans BOTH documents, the archive copy bare and
 * the live copy title-qualified, task UUIDs pairwise-disjoint (C4; spec US2 scenario 3).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { copyFile, mkdir, rename } from "node:fs/promises";
import { join } from "node:path";

import type { GateRequest } from "task-linear-sync/gates";
import type { Plan } from "task-linear-sync/domain";

import { attachEngine, buildWorld, callsMark, callsOf, type EngineWorld } from "../helpers/engine-harness.js";
import { createSyncEngine } from "../../src/engine/create.js";

const LIVE = "docs/superpowers/plans/2026-11-02-auth.md";
const ARCHIVE = "docs/archive/plans/2026-11-02-auth.md";

function passingGates(world: EngineWorld, plan: Plan): GateRequest {
  return {
    applyFlag: true,
    confirmationKey: world.config.confirmationKey,
    acceptLowConfidence: plan.lowConfidencePresent,
    planReference: plan.planId,
  };
}

test("038 US2 — sync a live plan, MOVE it to the archive root, re-apply: identical identities, 0 creates / 0 deletes, updates only (C3.2)", async () => {
  const w = await buildWorld("superpowers-move");
  try {
    const engine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });

    // Run 1: bootstrap the live plan.
    const plan1 = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    assert.equal(plan1.entries.length, 3, "three tasks — the fixture plan");
    const result1 = await engine.applySyncPlan(plan1, passingGates(w, plan1));
    assert.equal(result1.status, "applied");
    assert.equal(callsOf(w, "createIssue").length, 3, "three issues created for the live plan");

    // The move: same filename stem, bytes unchanged, live root → archive root.
    await mkdir(join(w.repositoryRoot, "docs", "archive", "plans"), { recursive: true });
    await rename(join(w.repositoryRoot, LIVE), join(w.repositoryRoot, ARCHIVE));

    // Run 2: plan over the moved document.
    const plan2 = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    const uuids1 = plan1.entries.map((e) => e.taskUuid).sort();
    const uuids2 = plan2.entries.map((e) => e.taskUuid).sort();
    assert.deepEqual(uuids2, uuids1, "the moved document re-derives the SAME Stable_UUIDs (C3.1) — durable matching, not title guesswork");
    for (const entry of plan2.entries) {
      assert.ok(entry.match !== undefined, `entry ${entry.taskUuid} pairs with its existing carrier through the durable anchor`);
      assert.equal(entry.decision !== "create", true, "no cell on this identity is a create");
    }

    // Apply run 2: zero creates, zero archives, zero deletes on that identity.
    const mark = callsMark(w);
    const result2 = await engine.applySyncPlan(plan2, passingGates(w, plan2));
    assert.equal(result2.status, "applied");
    assert.equal(callsOf(w, "createIssue", mark).length, 0, "no duplicate issues are created for the archived copy");
    const archives = callsOf(w, "archiveIssue", mark);
    assert.equal(archives.length, 0, "no existing carrier is archived/deleted by the move");
    const mutations = w.calls.filter((c) => c.seq >= mark && ["createIssue", "archiveIssue", "deleteIssue"].includes(c.method));
    assert.equal(mutations.length, 0, "the move run carries NO structural mutation on the identity — only field updates (if anything drifted)");
  } finally {
    await w.dispose();
  }
});

test("038 US2 scenario 3 — same filename in BOTH roots: both documents plan, the archive copy stays bare, the live copy qualifies; UUIDs disjoint (C4)", async () => {
  const w = await buildWorld("superpowers-move");
  try {
    // Duplicate transient: the plan was COPIED to the archive root, the live copy remains.
    await mkdir(join(w.repositoryRoot, "docs", "archive", "plans"), { recursive: true });
    await copyFile(join(w.repositoryRoot, LIVE), join(w.repositoryRoot, ARCHIVE));

    const engine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
    const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });

    assert.equal(plan.entries.length, 6, "BOTH documents participate — neither is dropped (C4.2)");
    const byLane = (path: string) => plan.entries.filter((e) => e.filePath === path);
    assert.equal(byLane(LIVE).length, 3);
    assert.equal(byLane(ARCHIVE).length, 3);

    const liveUuids = new Set(byLane(LIVE).map((e) => e.taskUuid));
    for (const entry of byLane(ARCHIVE)) {
      assert.ok(!liveUuids.has(entry.taskUuid), "no task of one document shares a Stable_UUID with the other");
    }

    // Titles: the live copy (later path) presents the qualified form; the archive copy
    // (first path) presents the bare form.
    const liveTitles = byLane(LIVE).map((e) => e.desiredTitle ?? "");
    const archiveTitles = byLane(ARCHIVE).map((e) => e.desiredTitle ?? "");
    assert.ok(
      liveTitles.every((t) => t.includes("(docs/superpowers/plans)")),
      `qualified live titles carry the root qualifier: ${liveTitles.join(" | ")}`,
    );
    assert.ok(
      archiveTitles.every((t) => !t.includes("(docs/")),
      `bare archive titles stay unqualified: ${archiveTitles.join(" | ")}`,
    );
  } finally {
    await w.dispose();
  }
});
