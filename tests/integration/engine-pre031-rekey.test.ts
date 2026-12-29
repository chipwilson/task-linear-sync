/**
 * 031 T011 [US1] — the re-key consequence is loud, never silent (quickstart scenario g;
 * research R10; spec edge "tracker already synced under old derivation").
 *
 * The `pre031-checkpoint-rekey` world carries the 0.13.x prior life: checkpoints keyed by
 * the OLD stable uuids (featureName `changes` — the deepest-marker defect) and issues
 * titled `changes: …`. Under 031 derivation every task re-keys: the durable anchor MISSES
 * (re-bootstrap posture), the identity-gated title channel refuses cross-feature pairing,
 * the prior issues surface in the UNMAPPED section, and the port records zero deletions,
 * zero archives, and zero title rewrites against them — the sync never pairs by
 * title similarity (R10).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import type { Checkpoint, Plan } from "task-linear-sync/domain";
import type { GateRequest } from "task-linear-sync/gates";

import { attachEngine, buildWorld, callsOf, readExpectedJson, seedCheckpoints, type EngineWorld } from "../helpers/engine-harness.js";
import { createSyncEngine } from "../../src/engine/create.js";

const PRIOR_ISSUES = [
  "ac000000-0000-4000-8000-000000000301",
  "ac000000-0000-4000-8000-000000000302",
  "ac000000-0000-4000-8000-000000000303",
];
const PRIOR_TITLES = ["changes: Implementation Plan", "changes: Wire the audit log", "changes: Add metrics"];

const gates = (w: EngineWorld, plan: Plan): GateRequest => ({
  applyFlag: true,
  confirmationKey: w.config.confirmationKey,
  acceptLowConfidence: plan.lowConfidencePresent,
});

const seededWorld = async (): Promise<EngineWorld> => {
  const w = await buildWorld("pre031-checkpoint-rekey");
  await seedCheckpoints(w, readExpectedJson<Record<string, Checkpoint>>(w, "checkpoint-seed.json"));
  return w;
};

test("031 rekey: derivation-affected tasks miss their durable anchor and the prior rows surface UNMAPPED", async () => {
  const w = await seededWorld();
  try {
    const engine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
    const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });

    assert.equal(plan.entries.length, 3, "the three tasks re-plan under the corrected derivation");
    for (const entry of plan.entries) {
      assert.equal(entry.featureName, "add-user-profile", "deepest-marker derivation binds the change folder (FR-001)");
      assert.equal(entry.decision, "create", "a re-keyed task is a fresh identity — the re-bootstrap posture (R10)");
      assert.ok(entry.match?.issueId === undefined || entry.match?.issueId === null, "no pairing against the `changes:`-era issues");
    }
    const unmapped = plan.unmappedIssues.map((i) => i.issueId).sort();
    assert.deepEqual(unmapped, [...PRIOR_ISSUES].sort(), "every prior issue surfaces in the UNMAPPED section (loud, never silent)");
  } finally {
    await w.dispose();
  }
});

test("031 rekey: apply creates the new identities but never deletes, archives, or re-titles by title similarity", async () => {
  const w = await seededWorld();
  try {
    const engine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
    const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    const applied = await engine.applySyncPlan(plan, gates(w, plan));
    assert.equal(applied.status, "applied");

    assert.equal(callsOf(w, "createIssue").length, 3, "three fresh issues under the corrected feature prefix");
    for (const record of callsOf(w, "createIssue")) {
      const input = record.args[0] as { title: string };
      assert.ok(input.title.startsWith("add-user-profile: "), `created title '${input.title}' carries the corrected prefix`);
    }
    assert.equal(callsOf(w, "updateIssue").length, 0, "zero updates — never a title-similarity re-title of the prior issues (R10)");
    assert.equal(callsOf(w, "archiveIssue").length, 0, "never archived — and the Linear_Port carries NO delete method at all");

    for (let i = 0; i < PRIOR_ISSUES.length; i++) {
      const issue = w.fake.world.issues.get(PRIOR_ISSUES[i] as string);
      assert.ok(issue, `prior issue ${PRIOR_ISSUES[i]} still exists untouched`);
      assert.equal(issue.title, PRIOR_TITLES[i], "the prior title survives byte-for-byte — no title-similarity pairing");
      assert.notEqual(issue.archived, true, "prior issues are never archived by the sync");
    }
    assert.equal(w.fake.world.issues.size, 6, "3 prior + 3 new — adopt, never delete");

    // The run report agrees: the unmapped section names the prior rows.
    const report = JSON.parse(readFileSync(join(w.state.paths.reports, applied.runId, "report.json"), "utf8")) as {
      unmapped: { issueId: string }[];
    };
    assert.deepEqual(report.unmapped.map((u) => u.issueId).sort(), [...PRIOR_ISSUES].sort(), "the report surfaces the prior rows (SC-005)");
  } finally {
    await w.dispose();
  }
});
