/**
 * Feature 029 (T017) — the re-collision path (US2 AC3, FR-005, Q2/SC-004): an
 * operator release grants ONE retry cycle; when the replacement title STILL
 * collides, the cycle re-contains with a FRESH evidence snapshot — the trail's
 * `retry-cycle-recontained` entry carries the CURRENT collision titles, the
 * escalation names the NEWEST snapshot (C12.4.2), while the first containment's
 * frozen `containment` block is NEVER re-pointed (C12.1.1). The channel stays
 * honest: ≤ 1 alternate-channel attempt per row per run and per retry cycle
 * (C10.2/Q2), and once re-contained the engine drives ZERO further dispatches.
 *
 * Hermetic (constitution VI): fake-port collision world, harness-armed failures.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import type { Checkpoint, Plan } from "task-linear-sync/domain";
import type { GateRequest } from "task-linear-sync/gates";
import type { ApplyResult, CreateIssueInput, LinearPort } from "task-linear-sync/ports";
import type { CreateIntent } from "task-linear-sync/state";
import { listIntentsByTask } from "task-linear-sync/state";

import {
  attachEngine,
  buildWorld,
  callsMark,
  callsOf,
  readExpectedJson,
  seedCheckpoints,
  type EngineWorld,
} from "../helpers/engine-harness.js";

import { createSyncEngine } from "../../src/engine/create.js";
import { releaseContainedIntent } from "../../src/engine/release.js";

const PROBE = "191a3e7a-54fb-5af1-8b16-04195dee8ec5";
const PROBE_TITLE = "Probe the indeterminate gauge";

function passingGates(world: EngineWorld, plan: Plan): GateRequest {
  return {
    applyFlag: true,
    confirmationKey: world.config.confirmationKey,
    acceptLowConfidence: plan.lowConfidencePresent,
    planReference: plan.planId,
  };
}

function failNextCreate(port: LinearPort, title: string): LinearPort {
  let armed = true;
  return {
    ...port,
    async createIssue(input: CreateIssueInput) {
      if (armed && input.title.includes(title)) {
        armed = false;
        throw new Error("connection reset mid-request");
      }
      return port.createIssue(input);
    },
  };
}

async function applyOnce(w: EngineWorld, options: { port?: LinearPort } = {}): Promise<ApplyResult> {
  const engine =
    options.port === undefined
      ? attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider })
      : createSyncEngine({ ...w.deps, port: options.port }, { keyProvider: w.keyProvider });
  const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
  return engine.applySyncPlan(plan, passingGates(w, plan));
}

function reportJson(w: EngineWorld, runId: string): {
  containments?: { entries: Array<{ conflictingTitles?: string[]; reAmbiguityCount?: number }> };
} {
  return JSON.parse(readFileSync(join(w.state.paths.reports, runId, "report.json"), "utf8")) as ReturnType<typeof reportJson>;
}

function rowKinds(row: CreateIntent): string[] {
  return (row.trail ?? []).map((e) => ("kind" in e ? String(e.kind) : "re-observation"));
}

/** Count alternate-channel attempt records on the row (028 C10 evidence shape):
 *  an `alternate-channel-search` trail entry, or a recognition entry carrying the
 *  `alternateChannel` evidence object. Each entry counts once. */
function channelAttempts(row: CreateIntent): number {
  let n = 0;
  for (const entry of row.trail ?? []) {
    const isSearchEntry = "trigger" in entry && entry.trigger === "alternate-channel-search";
    const carriesAttempt = "alternateChannel" in entry && entry.alternateChannel !== undefined;
    if (isSearchEntry || carriesAttempt) n += 1;
  }
  return n;
}

async function toContained(): Promise<{ w: EngineWorld; contained: CreateIntent }> {
  const w = await buildWorld("zero-carrier-collision");
  await seedCheckpoints(w, readExpectedJson<Record<string, Checkpoint>>(w, "checkpoint-seed.json"));
  await applyOnce(w);
  w.clock.advanceMs(1000);
  await applyOnce(w, { port: failNextCreate(w.port, PROBE_TITLE) });
  const contained = (await listIntentsByTask(w.state, PROBE)).find((r) => r.terminal === "contained-reambiguated");
  assert.ok(contained !== undefined, "precondition: the world reached the frozen containment");
  return { w, contained: contained! };
}

test("029 re-collision — the released retry re-contains with a FRESH snapshot naming the CURRENT titles", async () => {
  const { w, contained } = await toContained();
  try {
    assert.ok(contained.containment !== undefined, "the releasable row carries its containment block");

    await releaseContainedIntent(w.deps, { taskUuid: PROBE }, { actor: "operator:test", reason: "rename attempted" });
    // The title still collides (the fixture titles are unchanged) and the create
    // fails again ⇒ the retry cycle re-contains.
    const run = await applyOnce(w, { port: failNextCreate(w.port, PROBE_TITLE) });
    assert.equal(run.status, "degraded", "the re-containment is honestly degraded");

    const [row] = (await listIntentsByTask(w.state, PROBE)).filter((r) => r.intentId === contained.intentId);
    const kinds = rowKinds(row!);
    assert.ok(kinds.includes("release-recorded") && kinds.includes("uncontained") && kinds.includes("release-consumed"), kinds.join(","));
    const recontained = (row!.trail ?? []).find((e) => "kind" in e && e.kind === "retry-cycle-recontained");
    assert.ok(recontained !== undefined, "the cycle outcome is on the append-only trail (T025)");
    assert.ok(
      recontained !== undefined && "evidence" in recontained && recontained.evidence !== undefined,
      "the re-containment carries a FRESH evidence snapshot",
    );

    // The retry spawned a NEW contained row (the guard-chain posture): the freeze
    // lives there, and its fresh first-containment block backs the trail snapshot.
    const spawned = (await listIntentsByTask(w.state, PROBE)).find(
      (r) => r.intentId !== contained.intentId && r.terminal === "contained-reambiguated",
    );
    assert.ok(spawned !== undefined, "the retry cycle produced a NEW contained row");
    assert.deepEqual(
      recontained !== undefined && "evidence" in recontained ? recontained.evidence?.collisionTitles : undefined,
      spawned!.containment?.collisionTitles,
      "the trail snapshot is the NEW row's fresh block (newest wins)",
    );
    assert.deepEqual(spawned!.containment?.collisionTitles, [
      "sync-demo: Probe the indeterminate gauge",
      "sync-demo: probe the indeterminate gauge",
    ]);
    assert.equal(spawned!.resolution, "permanently-contained", "frozen again — the released row's cycle closed by re-containment");
    assert.deepEqual(contained.containment, row!.containment, "the FIRST containment block is never re-pointed (C12.1.1)");

    // Escalation names the NEWEST snapshot (C12.4.2/FR-005).
    const report = reportJson(w, run.runId);
    const entry = report.containments?.entries.find((e) => e.conflictingTitles !== undefined);
    assert.deepEqual(entry?.conflictingTitles, [
      "sync-demo: Probe the indeterminate gauge",
      "sync-demo: probe the indeterminate gauge",
    ]);

    // Q2/SC-004: the alternate channel stays bounded — at most ONE attempt per row,
    // and the fresh cycle recorded no more than its own single attempt.
    assert.ok(channelAttempts(row!) <= 1, `original row attempts: ${channelAttempts(row!)}`);
    assert.ok(channelAttempts(spawned!) <= 1, `cycle row attempts: ${channelAttempts(spawned!)}`);
  } finally {
    await w.dispose();
  }
});

test("029 re-collision — after re-containment the engine drives ZERO further dispatches", async () => {
  const { w, contained } = await toContained();
  try {
    await releaseContainedIntent(w.deps, { taskUuid: PROBE }, { actor: "operator:test" });
    await applyOnce(w, { port: failNextCreate(w.port, PROBE_TITLE) }); // re-contained
    const mark = callsMark(w);
    for (const _ of [0, 1]) {
      const run = await applyOnce(w);
      assert.equal(run.status, "degraded");
    }
    assert.equal(
      callsOf(w, "createIssue", mark).filter((c) => (c.args[0] as CreateIssueInput).title.toLowerCase().includes("indeterminate gauge")).length,
      0,
      "no engine-driven repeat dispatches after re-containment (FR-014)",
    );
    const [row] = (await listIntentsByTask(w.state, PROBE)).filter((r) => r.intentId === contained.intentId);
    const kinds = rowKinds(row!);
    assert.equal(
      kinds.filter((k) => k === "retry-cycle-recontained").length,
      1,
      "one consumed cycle ⇒ one re-containment record (≤ 1 per retry cycle, Q2)",
    );
  } finally {
    await w.dispose();
  }
});
