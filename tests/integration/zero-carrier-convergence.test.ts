/**
 * Feature 029 (T016) — convergence by remediation, end to end (quickstart
 * Scenario 2 + Scenario 3's apply legs; US2, SC-002):
 *
 *  - SELF rename: the contained task's title is edited so nothing collides → the
 *    next apply issues EXACTLY ONE dispatch for the intent (request log), it lands
 *    under the SAME `taskUuid`, the clause disappears, the run is clean (US2 AC1/AC4).
 *  - SIBLING rename (clarification Q1): editing only the OTHER colliding task
 *    converges identically (C14.1.4).
 *  - Unchanged spec across N runs ⇒ zero dispatches and identical clause bytes
 *    (US2 AC2 — the frozen posture, asserted in zero-carrier-escalation).
 *  - OPERATOR RELEASE: a pending release un-contains on the next gated apply, the
 *    key is consumed ONCE (`release-consumed`, same idempotencyKey, C12.3.2), and
 *    an aborted apply (gate refusal before dispatch) leaves the grant pending for
 *    a later run — honored exactly once, never twice (US4 AC2/AC3).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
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
import { isKindedTrailEntry } from "../../src/domain/run-records.js";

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

async function applyOnce(w: EngineWorld, options: { port?: LinearPort; badKey?: boolean } = {}): Promise<ApplyResult> {
  const engine =
    options.port === undefined
      ? attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider })
      : createSyncEngine({ ...w.deps, port: options.port }, { keyProvider: w.keyProvider });
  const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
  const gates = passingGates(w, plan);
  return engine.applySyncPlan(plan, options.badKey === true ? { ...gates, confirmationKey: "WRONG-KEY" } : gates);
}

function reportJson(w: EngineWorld, runId: string): { containments?: unknown; degradations?: { count: number } } {
  return JSON.parse(readFileSync(join(w.state.paths.reports, runId, "report.json"), "utf8")) as {
    containments?: unknown;
    degradations?: { count: number };
  };
}

interface World {
  w: EngineWorld;
  contained: CreateIntent;
  editTasks(fn: (source: string) => string): void;
}

/** Drive the collision world to the frozen containment (same drive as T006). */
async function driven(): Promise<World> {
  const w = await buildWorld("zero-carrier-collision");
  await seedCheckpoints(w, readExpectedJson<Record<string, Checkpoint>>(w, "checkpoint-seed.json"));
  await applyOnce(w);
  // Durable order matters: rows are ordered by (createdAt, intentId), so the drive
  // advances the fake clock (as real time does) — the contained row is strictly NEWEST.
  w.clock.advanceMs(1000);
  await applyOnce(w, { port: failNextCreate(w.port, PROBE_TITLE) });
  const contained = (await listIntentsByTask(w.state, PROBE)).find((r) => r.terminal === "contained-reambiguated");
  assert.ok(contained !== undefined, "precondition: the world reached the frozen containment");
  return {
    w,
    contained: contained!,
    editTasks(fn) {
      const path = join(w.repositoryRoot, "specs/sync-demo/tasks.md");
      const before = readFileSync(path, "utf8");
      const after = fn(before);
      // A silently no-op edit would make the convergence assertions vacuous — fail loudly.
      assert.notEqual(after, before, "the test edit actually changes the spec source");
      writeFileSync(path, after);
    },
  };
}

function trailKinds(row: CreateIntent): string[] {
  return (row.trail ?? []).map((e) => (isKindedTrailEntry(e) ? e.kind : "re-observation"));
}

async function rowOf(w: EngineWorld, intentId: string): Promise<CreateIntent> {
  const row = (await listIntentsByTask(w.state, PROBE)).find((r) => r.intentId === intentId);
  assert.ok(row !== undefined, "the row survives");
  return row;
}

test("029 convergence — SELF rename: one dispatch, same taskUuid, clause gone, clean run (US2 AC1)", async () => {
  const t = await driven();
  try {
    t.editTasks((s) => s.replace(`- [ ] 2.1: ${PROBE_TITLE}`, "- [ ] 2.1: Reconcile the quiet index"));
    const mark = callsMark(t.w);
    const run = await applyOnce(t.w);
    assert.equal(run.status, "applied", "the run converges — clean, exit 0 territory");

    const creates = callsOf(t.w, "createIssue", mark).filter((c) =>
      (c.args[0] as CreateIssueInput).title.includes("Reconcile the quiet index"),
    );
    assert.equal(creates.length, 1, "EXACTLY ONE dispatch for the intent (request log)");
    assert.equal(
      callsOf(t.w, "createIssue", mark).filter((c) => (c.args[0] as CreateIssueInput).title.includes("Recalibrate the probe needle")).length,
      1,
      "the contained parent's subtree becomes eligible in the SAME applying run (spec Edge Case)",
    );

    const row = await rowOf(t.w, t.contained.intentId);
    assert.equal(row.taskUuid, PROBE, "it lands under the SAME taskUuid");
    assert.equal(row.terminal, undefined, "the freeze lifted");
    const kinds = trailKinds(row);
    assert.ok(kinds.includes("uncontained"), "the un-containment is on the append-only trail");
    assert.ok(kinds.includes("retry-cycle-landed"), "the cycle outcome is recorded append-only (T025)");
    const un = (row.trail ?? []).find((e) => isKindedTrailEntry(e) && e.kind === "uncontained");
    assert.ok(un !== undefined && "trigger" in un && un.trigger === "evidence-change", "trigger: evidence-change");

    const report = reportJson(t.w, run.runId);
    assert.equal(report.containments, undefined, "the clause disappears (ABSENT-not-empty, FR-011)");
    assert.ok(report.degradations === undefined || report.degradations.count === 0, "no degradation residue");
  } finally {
    await t.w.dispose();
  }
});

test("029 convergence — SIBLING rename converges identically (clarification Q1, C14.1.4)", async () => {
  const t = await driven();
  try {
    // The landed sibling row carries its written-back issue reference (e.g. `[ACME-1001]`)
    // — the edit moves only the TITLE, keeping the reference so the row stays matched.
    t.editTasks((s) => s.replace(/(- \[ \] 2\.3: (?:\[[A-Z]+-\d+\]\s+)?)probe the indeterminate gauge/, "$1Recalibrate the unrelated dial"));
    const mark = callsMark(t.w);
    const run = await applyOnce(t.w);
    assert.equal(run.status, "applied");
    assert.equal(
      callsOf(t.w, "createIssue", mark).filter((c) => (c.args[0] as CreateIssueInput).title.includes(PROBE_TITLE)).length,
      1,
      "ONE dispatch for the contained intent after the SIBLING moved away",
    );
    const row = await rowOf(t.w, t.contained.intentId);
    assert.ok(trailKinds(row).includes("uncontained"));
    assert.equal(reportJson(t.w, run.runId).containments, undefined);
  } finally {
    await t.w.dispose();
  }
});

test("029 convergence — an UNCHANGED spec never dispatches and never re-contains (N-run stability)", async () => {
  const t = await driven();
  try {
    for (let i = 0; i < 3; i += 1) {
      const mark = callsMark(t.w);
      const run = await applyOnce(t.w);
      assert.equal(run.status, "degraded", `run ${i}: still honestly degraded`);
      assert.equal(
        callsOf(t.w, "createIssue", mark).filter((c) => (c.args[0] as CreateIssueInput).title.toLowerCase().includes("indeterminate gauge")).length,
        0,
        `run ${i}: ZERO dispatches without a trigger`,
      );
    }
  } finally {
    await t.w.dispose();
  }
});

test("029 release — the next gated apply consumes the grant ONCE and reports honestly (US4 AC2)", async () => {
  const t = await driven();
  try {
    const release = await releaseContainedIntent(t.w.deps, { taskUuid: PROBE }, { actor: "operator:test", reason: "competing issue deleted out of band" });
    const mark = callsMark(t.w);
    const run = await applyOnce(t.w);
    assert.equal(run.status, "applied", "the cycle lands clean");
    assert.equal(
      callsOf(t.w, "createIssue", mark).filter((c) => (c.args[0] as CreateIssueInput).title.includes(PROBE_TITLE)).length,
      1,
      "one guarded dispatch (C14.2.1)",
    );
    const row = await rowOf(t.w, t.contained.intentId);
    const consumed = (row.trail ?? []).filter((e) => isKindedTrailEntry(e) && e.kind === "release-consumed");
    assert.equal(consumed.length, 1, "release-consumed appended once");
    assert.equal(
      consumed[0] !== undefined && "idempotencyKey" in consumed[0] ? consumed[0].idempotencyKey : undefined,
      release.releaseKey,
      "consumed with the SAME idempotencyKey (C12.3.2)",
    );
    assert.ok(trailKinds(row).includes("retry-cycle-landed"));

    // A later run re-dispatches NOTHING: a consumed release never self-renews (FR-006).
    const mark2 = callsMark(t.w);
    await applyOnce(t.w);
    assert.equal(
      callsOf(t.w, "createIssue", mark2).filter((c) => (c.args[0] as CreateIssueInput).title.includes(PROBE_TITLE)).length,
      0,
      "the consumed grant grants nothing further",
    );
    const after = await rowOf(t.w, t.contained.intentId);
    assert.equal((after.trail ?? []).filter((e) => isKindedTrailEntry(e) && e.kind === "release-consumed").length, 1);
  } finally {
    await t.w.dispose();
  }
});

test("029 release — an aborted apply leaves the grant pending; a later run honors it exactly once (US4 AC3)", async () => {
  const t = await driven();
  try {
    const release = await releaseContainedIntent(t.w.deps, { taskUuid: PROBE }, { actor: "operator:test" });
    const mark = callsMark(t.w);
    const refused = await applyOnce(t.w, { badKey: true });
    assert.equal(refused.status, "refused", "the gate refuses before any dispatch (no throw — honest result)");
    assert.ok(
      (refused.gateFailures ?? []).some((f) => f.code === "CONFIRMATION_KEY_MISMATCH"),
      "the refusal names the gate",
    );
    assert.equal(
      callsOf(t.w, "createIssue", mark).filter((c) => (c.args[0] as CreateIssueInput).title.includes(PROBE_TITLE)).length,
      0,
      "the refused run dispatched nothing",
    );
    const mid = await rowOf(t.w, t.contained.intentId);
    assert.equal(mid.terminal, "contained-reambiguated", "the refused run left the row frozen");
    assert.ok(!(mid.trail ?? []).some((e) => isKindedTrailEntry(e) && e.kind === "release-consumed"), "the grant is still pending");

    const run = await applyOnce(t.w);
    assert.equal(run.status, "applied", "the NEXT gated apply honors the pending grant");
    const done = await rowOf(t.w, t.contained.intentId);
    const keys = (done.trail ?? [])
      .filter((e) => isKindedTrailEntry(e) && e.kind === "release-consumed")
      .map((e) => ("idempotencyKey" in e ? e.idempotencyKey : undefined));
    assert.deepEqual(keys, [release.releaseKey], "honored EXACTLY once");
  } finally {
    await t.w.dispose();
  }
});
