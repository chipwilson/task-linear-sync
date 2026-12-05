/**
 * T008 [US1] — durable anchor matches, feature components disagree (feature 030 US1 AC4,
 * C15.3, quickstart Scenario 5). An established pair (canonical attachment + checkpoint
 * carry the CURRENT task uuid) whose PLAN feature component (`changes`) disagrees with the
 * carrier-derived component (`initiatives` — metadata first per C15.1.1). Pre-030 the run
 * GUESSES: it rewrites the carrier's title to `changes: …`. The 030 posture (C15.3):
 *  - the PAIR is kept (Constitution II — the durable anchor owns the pairing);
 *  - NO title update is issued for the feature component (request log: zero `updateIssue`
 *    calls touching the title) — neither title is rewritten;
 *  - a LOUD finding appears EVERY run as a degradation entry with the additive attributes
 *    `featureIdentityMismatch: true`, `expectedFeature`, `actualFeature` — the `kind` enum
 *    gains NO value;
 *  - non-title fields keep syncing (the description push proves it);
 *  - the plan/check lane renders it read-only with zero transitions.
 *
 * Hermetic (constitution VI). Titles prefixed `durable-anchor-feature-mismatch —`.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import type { Checkpoint, Plan } from "task-linear-sync/domain";
import type { GateRequest } from "task-linear-sync/gates";
import type { IssueUpdatePatch, SyncEngine } from "task-linear-sync/ports";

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
import { derivePlanReportRunId } from "../../src/engine/report.js";

const UUID = "5a1335c2-47c1-5a85-8dd7-269eb1298064"; // current (changes) task identity
const ISSUE = "ac000000-0000-4000-8000-000000000301"; // ACME-1 — the `initiatives:` carrier
const MISMATCH_LABEL = "feature-identity-mismatch:expected=changes,actual=initiatives";
const CARRIER_TITLE = "initiatives: Sync the delta report";

interface RunReport {
  degradations?: { count: number; byKind: Record<string, number>; entries: Record<string, unknown>[] };
  groups?: Record<string, unknown>;
}

const gates = (w: EngineWorld, plan: Plan): GateRequest => ({
  applyFlag: true,
  confirmationKey: w.config.confirmationKey,
  acceptLowConfidence: plan.lowConfidencePresent,
});

const seededWorld = async (): Promise<EngineWorld> => {
  const w = await buildWorld("durable-anchor-feature-mismatch");
  await seedCheckpoints(w, readExpectedJson<Record<string, Checkpoint>>(w, "checkpoint-seed.json"));
  return w;
};

const reportJson = (w: EngineWorld, runId: string): RunReport =>
  JSON.parse(readFileSync(join(w.state.paths.reports, runId, "report.json"), "utf8")) as RunReport;

const titleOps = (w: EngineWorld, mark: number) =>
  callsOf(w, "updateIssue", mark).filter((c) => c.ok && (c.args[1] as IssueUpdatePatch).title !== undefined);

const mismatchFinding = (report: RunReport): Record<string, unknown> | undefined =>
  report.degradations?.entries.find((e) => e["featureIdentityMismatch"] === true);

test("durable-anchor-feature-mismatch — plan: pair kept, title write suppressed, loud label on the cell", async () => {
  const w = await seededWorld();
  try {
    const engine: SyncEngine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
    const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    const entry = plan.entries.find((e) => e.taskUuid === UUID)!;

    assert.equal(entry.match?.issueId, ISSUE, "the durable anchor owns the pairing — the pair is KEPT (C15.3.1)");
    assert.equal(entry.match?.durableIdentity, true, "the anchor matches: current uuid ⇄ carrier");
    assert.ok(entry.reasons.includes(MISMATCH_LABEL), `the loud label rides the entry reasons, got ${JSON.stringify(entry.reasons)}`);
    assert.ok(!entry.changedFields.includes("title"), "the title channel is NOT part of the change set (C15.3.2)");
    assert.ok(!entry.reasons.includes("title-prefix-changed"), "the would-be prefix refresh became a no-op (C15.3.2)");
    assert.equal(callsOf(w, "updateIssue").length, 0, "planning mutates nothing");
  } finally {
    await w.dispose();
  }
});

test("durable-anchor-feature-mismatch — apply: zero title requests, non-title fields keep syncing, finding loud every run (C15.3.2/C15.3.3)", async () => {
  const w = await seededWorld();
  try {
    const engine: SyncEngine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });

    // Run 1 — the description push must NOT ride along a title write.
    const plan1 = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    const mark1 = callsMark(w);
    const res1 = await engine.applySyncPlan(plan1, gates(w, plan1));
    assert.equal(res1.status, "degraded", "the mismatch finding degrades the run — loud, never silent (C15.3.3)");
    assert.equal(titleOps(w, mark1).length, 0, "request log: ZERO updateIssue calls touching the title (C15.3.2)");
    const patches = callsOf(w, "updateIssue", mark1).filter((c) => c.ok);
    assert.ok(patches.length >= 1, "non-title fields keep syncing (Constitution II) — the description push lands");
    for (const c of patches) assert.equal((c.args[1] as IssueUpdatePatch).title, undefined, "no patch carries a title");

    const report1 = reportJson(w, res1.runId);
    const finding = mismatchFinding(report1);
    assert.ok(finding !== undefined, "the mismatch is a LOUD degradation finding, run 1");
    assert.equal(finding!["expectedFeature"], "changes");
    assert.equal(finding!["actualFeature"], "initiatives");
    assert.ok(
      typeof finding!["kind"] === "string" &&
        ["create-lost", "create-indeterminate", "channel-not-applied"].includes(String(finding["kind"])),
      "the finding rides the EXISTING degradation kind vocabulary — the kind enum gains no value",
    );
    assert.ok((report1.degradations?.byKind[String(finding!["kind"])] ?? 0) >= 1);

    // Run 2 — the finding PERSISTS until resolved at the source; still zero title writes.
    const plan2 = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    const mark2 = callsMark(w);
    const res2 = await engine.applySyncPlan(plan2, gates(w, plan2));
    assert.equal(res2.status, "degraded", "the finding persists — the run stays degraded every run until resolved (C15.3.3)");
    assert.equal(titleOps(w, mark2).length, 0);
    const report2 = reportJson(w, res2.runId);
    const finding2 = mismatchFinding(report2);
    assert.ok(finding2 !== undefined, "the finding appears EVERY run until resolved at the source (C15.3.3)");
    assert.equal(finding2["expectedFeature"], "changes");
    assert.equal(finding2["actualFeature"], "initiatives");

    // Neither title rewritten; the pair and the checkpoint identity are kept.
    assert.equal(w.fake.world.issues.get(ISSUE)?.title, CARRIER_TITLE, "the carrier's title is byte-unchanged across BOTH runs");
    const store = await readCheckpointStore(w);
    assert.ok(store !== null);
    assert.equal(store.checkpoints[UUID]?.issueId, ISSUE, "the checkpoint keeps the pair (never orphaned)");
  } finally {
    await w.dispose();
  }
});

test("durable-anchor-feature-mismatch — the check/plan lane renders the finding read-only with zero transitions", async () => {
  const w = await seededWorld();
  try {
    const engine: SyncEngine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
    const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    const runId = derivePlanReportRunId(plan.planId, w.clock);
    const report = reportJson(w, runId);
    const entries = JSON.stringify(report);
    assert.ok(entries.includes("feature-identity-mismatch"), "the plan report renders the finding (read-only)");
    assert.equal(callsOf(w, "updateIssue").filter((c) => c.ok).length + callsOf(w, "createIssue").filter((c) => c.ok).length, 0, "zero transitions from the read-only lane");
  } finally {
    await w.dispose();
  }
});
