/**
 * T016 [P] [US2] (feature 025) — integration convergence for the fleet's re-key
 * signature (spec US2 scenario: adjacent-pair block swap re-keys identity — title AND
 * body change together, the `efcfcc6a+d5c1bcd0` shape; FR-005/FR-009):
 *
 *  - round 1 plan: BOTH re-keyed cells classify title drift on their conflict paths,
 *    each carrying `title` + `description` channels (contracts/plan-entry-title-consistency.md C1);
 *  - round 1 apply: each conflict-push cell writes BOTH channels in ONE `updateIssue`
 *    patch (R7 bound + one patch per cell; contract C3);
 *  - the run journal shows the title mutation op (`afterSnapshot.fields.title`);
 *  - round 2 plan: ZERO pending changes (≤ 2 apply rounds to zero-diff, SC-002);
 *  - the description-only control task never gains a title channel or deferral label
 *    (FR-009 byte-identity of untouched classes).
 *
 * Hermetic (constitution VI): fake `LinearPort` world, injected clock, placeholder
 * identities (Principle III).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import type { ConfigOverrides } from "task-linear-sync/config";
import type { Checkpoint, Plan } from "task-linear-sync/domain";
import type { GateRequest } from "task-linear-sync/gates";
import type { ApplyResult, IssueUpdatePatch } from "task-linear-sync/ports";

import { attachEngine, buildWorld, callsOf, openRunJournal, readExpectedJson, seedCheckpoints, type EngineWorld } from "../helpers/engine-harness.js";
import { createSyncEngine } from "../../src/engine/create.js";

function gates(world: EngineWorld, lowConfidencePresent: boolean): GateRequest {
  return { applyFlag: true, confirmationKey: world.config.confirmationKey, acceptLowConfidence: lowConfidencePresent };
}

/** The full two-block swap WITH renumbering — the fleet's re-key signature: the task
 *  ids (and therefore stable uuids + checkpoints) stay at their POSITIONS while the
 *  blocks underneath them trade places, so every cell's title and body change at once. */
function swapAdjacentBlocks(src: string): string {
  const a = src.indexOf("- [ ] 1.1:");
  const b = src.indexOf("- [ ] 1.2:");
  assert.ok(a >= 0 && b > a, "fixture carries the adjacent pair");
  const header = src.slice(0, a);
  const blockA = src.slice(a, b);
  const tailStart = src.indexOf("\n- [ ] ", b + 7);
  const blockB = tailStart === -1 ? src.slice(b) : src.slice(b, tailStart);
  const tail = tailStart === -1 ? "" : src.slice(tailStart);
  const renumber = (block: string, from: string, to: string): string => block.replace(`${from}:`, `${to}:`);
  return header + renumber(blockB, "1.2", "1.1") + renumber(blockA, "1.1", "1.2") + tail;
}

test("reorder re-key converges in ≤ 2 rounds: conflict cells push title+description in ONE patch; journal names the title op; the next plan is zero-diff", async () => {
  const w = await buildWorld("both-changed", {
    config: {
      syncConflictMap: { "both-changed": "overwrite-linear", "spec-changed": "overwrite-linear" },
    } as unknown as ConfigOverrides,
  });
  try {
    await seedCheckpoints(w, readExpectedJson<Record<string, Checkpoint>>(w, "checkpoint-seed.json"));

    const file = join(w.repositoryRoot, "specs", "sync-demo", "tasks.md");
    writeFileSync(file, swapAdjacentBlocks(readFileSync(file, "utf8")), "utf8");

    const engine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });

    // ── Round 1 plan: re-keyed conflict cells carry BOTH channels. ───────────────────
    const plan1: Plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    const retitled = plan1.entries.filter((e) => e.reasons.includes("title-changed"));
    assert.equal(retitled.length, 2, "the swap re-keys the identity of BOTH adjacent cells (title changes together with the body)");
    for (const cell of retitled) {
      assert.equal(cell.decision, "conflict", "the re-keyed pair conflicts on the description channel too");
      assert.ok(cell.changedFields.includes("description") && cell.changedFields.includes("title"), "title+description ride one cell");
      assert.ok(!cell.reasons.some((r) => r.startsWith("title-deferred:")), "pushed cells are never deferred labels");
    }

    // ── Round 1 apply: ONE updateIssue patch per cell carrying both fields. ──────────
    const applied1: ApplyResult = await engine.applySyncPlan(plan1, gates(w, plan1.lowConfidencePresent));
    assert.equal(applied1.status, "applied");
    const updates = callsOf(w, "updateIssue");
    assert.equal(updates.length, 2, "exactly one updateIssue per re-keyed cell — both channels in the SAME patch (C3)");
    for (const call of updates) {
      const patch = call.args[1] as IssueUpdatePatch;
      assert.ok(patch.title !== undefined && patch.description !== undefined, `one patch carries both fields: ${JSON.stringify(patch)}`);
    }

    // The journal shows the title mutation op (per-field before/after snapshots).
    const doc = await openRunJournal<unknown>(w, applied1.runId);
    const steps = (Array.isArray(doc) ? doc : (doc as { steps: unknown[] }).steps) as {
      afterSnapshot?: { kind: string; fields?: Record<string, unknown> };
    }[];
    const titleOps = steps.filter((s) => s.afterSnapshot?.kind === "update-issue" && s.afterSnapshot.fields?.title !== undefined);
    assert.equal(titleOps.length, 2, "the journal carries the title mutation op for both cells");

    // ── Round 2: zero-diff convergence (≤ 2 rounds, SC-002). ─────────────────────────
    w.clock.advanceMs(60_000);
    const plan2 = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    const pending = plan2.entries.filter((e) => e.decision !== "no-change");
    assert.deepEqual(pending.map((e) => [e.taskUuid, e.decision]), [], "the next plan reports zero pending changes");

    // FR-009: the description-only class never grew title artifacts anywhere.
    for (const entry of plan2.entries) {
      assert.ok(!entry.reasons.some((r) => r.startsWith("title-deferred:")), "converged plan carries no deferral labels");
    }
  } finally {
    await w.dispose();
  }
});
