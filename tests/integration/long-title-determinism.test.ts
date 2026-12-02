/**
 * Feature 028 (T020) — the long-title determinism two-end-state contract
 * (spec FR-010, quickstart Scenario 4, research D6). A ~300-character derived
 * title (the fleet's suspected deterministic-dispatch failure shape) applied
 * repeatedly must land in EXACTLY ONE sanctioned end state per run set:
 *
 *  (a) DETERMINISTIC LANDING — definite nothing-dispatched failures keep the
 *      025/027 replay-allowed posture and a later run lands; or
 *  (b) REPORTED-AS-REPRODUCIBLE — ambiguous wire shapes (timeout-mid-create,
 *      dropped response) drive recognition into `contained-reambiguated` with
 *      the actionable cause, and every later run is byte-stable and silent at
 *      the port.
 *
 * Never an unexplained first-time-style repeat (investigation-long-title.md
 * records the root-cause audit and the chosen end state).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import type { Checkpoint, Plan } from "task-linear-sync/domain";
import type { GateRequest } from "task-linear-sync/gates";
import type { ApplyResult, CreateIssueInput, LinearPort } from "task-linear-sync/ports";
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

interface ExpectedPlanEntry {
  readonly taskUuid: string;
  readonly localTaskId: string;
  readonly title: string;
}

// The ~300-character title lives in the fixture (world.json + tasks.md) — the fixture
// is the source of truth; the tests assert against it via length/shape, never a copy.

function passingGates(world: EngineWorld, plan: Plan): GateRequest {
  return {
    applyFlag: true,
    confirmationKey: world.config.confirmationKey,
    acceptLowConfidence: plan.lowConfidencePresent,
    planReference: plan.planId,
  };
}

/** Armed wire-shape injector: the scripted research-D6 classes. */
function failNextCreate(port: LinearPort, error: () => Error): LinearPort & { attempts: number; dispatched: string[] } {
  let armed = true;
  const wrapped = {
    ...port,
    attempts: 0,
    dispatched: [] as string[],
    async createIssue(input: CreateIssueInput) {
      wrapped.dispatched.push(input.title);
      if (armed) {
        armed = false;
        wrapped.attempts += 1;
        throw error();
      }
      return port.createIssue(input);
    },
  };
  return wrapped;
}

async function applyOnce(w: EngineWorld, port?: LinearPort): Promise<ApplyResult> {
  const engine =
    port === undefined
      ? attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider })
      : createSyncEngine({ ...w.deps, port }, { keyProvider: w.keyProvider });
  const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
  return engine.applySyncPlan(plan, passingGates(w, plan));
}

function reportJson(w: EngineWorld, runId: string): string {
  return readFileSync(join(w.state.paths.reports, runId, "report.json"), "utf8");
}

async function seededLongTitleWorld() {
  const w = await buildWorld("long-title-reambiguity");
  const expected = readExpectedJson<{ entries: readonly ExpectedPlanEntry[] }>(w, "plan.json");
  await seedCheckpoints(w, readExpectedJson<Record<string, Checkpoint>>(w, "checkpoint-seed.json"));
  return { w, probe: expected.entries[0]! };
}

test("028 US3 — the ~300-char title really is dispatched at that length (reproduction fidelity)", async () => {
  const { w } = await seededLongTitleWorld();
  try {
    await applyOnce(w);
    const dispatched = callsOf(w, "createIssue").map((c) => (c.args[0] as CreateIssueInput).title);
    assert.ok(
      dispatched.some((t) => t.startsWith("sync-demo: Long title determinism probe segment") && t.length >= 300),
      "the create payload carries the ~300-character title (>= 300 including the feature decoration)",
    );
  } finally {
    await w.dispose();
  }
});

test("028 US3 (b) — ambiguous long-title shapes (timeout-mid-create / dropped response) end REPORTED-AS-REPRODUCIBLE", async () => {
  const { w, probe } = await seededLongTitleWorld();
  try {
    // Run 1 (world-scripted timeout-mid-create) ⇒ first-time ambiguity.
    await applyOnce(w);
    // Run 2 — the guarded attempt re-observes the identical class (dropped-response
    // shape: same ambiguous taxonomy) ⇒ recognition ⇒ end state (b).
    const ambiguous = failNextCreate(w.port, () => Object.assign(new Error("socket hang up mid-request"), { name: "TrackerTransportError" }));
    await applyOnce(w, ambiguous);

    const spawned = (await listIntentsByTask(w.state, probe.taskUuid)).find((r) => r.spawnedFromIntentId !== undefined)!;
    assert.equal(spawned.terminal, "contained-reambiguated", "end state (b): reported-as-reproducible, never unexplained");
    assert.equal(spawned.reAmbiguous, true);

    // Deterministic repetition: later runs are stable and silent for the row.
    let firstDetail: string | undefined;
    let firstReport: string | undefined;
    for (let run = 3; run <= 6; run++) {
      const mark = callsMark(w);
      const result = await applyOnce(w);
      const op = result.operations.find((o) => o.taskUuid === probe.taskUuid);
      assert.equal(op?.status, "failed", `run ${run}: the honest cell repeats`);
      assert.match(op?.detail ?? "", /reproducible — observed 2 times/);
      assert.equal(callsOf(w, "createIssue", mark).length, 0, `run ${run}: zero dispatches`);
      assert.equal(callsOf(w, "findIssuesByAttachmentUrl", mark).length, 0, `run ${run}: zero identity probes`);
      const detail = op?.detail ?? "";
      const report = reportJson(w, result.runId);
      if (firstDetail !== undefined) {
        assert.equal(detail, firstDetail, `run ${run}: the reported cell is byte-stable`);
        assert.equal(report.includes("contained-reambiguated"), firstReport?.includes("contained-reambiguated"));
      }
      firstDetail = detail;
      firstReport = report;
    }
    // No presence diff: the lane never recreated the issue beyond the two sanctioned dispatches.
    assert.ok(ambiguous.attempts <= 1);
    assert.equal(
      callsOf(w, "createIssue").filter((c) => (c.args[0] as CreateIssueInput).title.length >= 300).length + ambiguous.attempts,
      2,
    );
  } finally {
    await w.dispose();
  }
});

test("028 US3 (a) — a definite nothing-dispatched long-title rejection keeps the replay-allowed posture and lands", async () => {
  const { w, probe } = await seededLongTitleWorld();
  try {
    await applyOnce(w);
    // Run 2 — a DEFINITE oversized-payload-style refusal (nothing dispatched;
    // recognized by name like the 025 R3 class): replay-allowed, NOT re-ambiguity.
    const definite = failNextCreate(w.port, () => Object.assign(new Error("payload refused by the gateway"), { name: "TrackerConfigError" }));
    const result2 = await applyOnce(w, definite);
    const spawned = (await listIntentsByTask(w.state, probe.taskUuid)).find((r) => r.spawnedFromIntentId !== undefined);
    if (spawned !== undefined) {
      assert.equal(spawned.terminal, undefined, "a definite refusal is never re-ambiguity-terminated");
    }
    void result2;

    // Run 3 — the lane re-attempts and LANDS: end state (a), deterministic.
    const result3 = await applyOnce(w);
    const op3 = result3.operations.find((o) => o.taskUuid === probe.taskUuid);
    assert.equal(op3?.status, "applied", "end state (a): deterministic landing under repetition");
    const rows = await listIntentsByTask(w.state, probe.taskUuid);
    assert.ok(rows.some((r) => r.status === "confirmed-created"));
  } finally {
    await w.dispose();
  }
});
