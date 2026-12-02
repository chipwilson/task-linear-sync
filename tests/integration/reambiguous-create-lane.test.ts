/**
 * Feature 028 (T008) — the fleet lane-1 shape end to end (quickstart Scenario 1):
 * TEN consecutive applies of a deterministically re-ambiguating create.
 *
 *  Apply #1: first-time ambiguity (027 posture, count absent).
 *  Apply #2: ONE guarded re-dispatch immediately preceded by a fresh zero-carrier
 *            observation (the 027 guard stays intact), identical class re-observed
 *            ⇒ recognition ⇒ frozen `contained-reambiguated`.
 *  Applies #3–#10: ZERO tracker requests attributable to the row (frozen, FR-014),
 *            every run exits degraded (⇒ CLI exit 9) with the actionable entry.
 *  Across the whole history the request log NEVER shows a third create for the
 *  intent chain (SC-001), and the ledger row survives simulated process restarts.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import type { Checkpoint, Plan } from "task-linear-sync/domain";
import type { GateRequest } from "task-linear-sync/gates";
import type { ApplyResult, CreateIssueInput, LinearPort } from "task-linear-sync/ports";
import { createStateStore, listIntentsByTask } from "task-linear-sync/state";

import {
  attachmentUrlFor,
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

function passingGates(world: EngineWorld, plan: Plan): GateRequest {
  return {
    applyFlag: true,
    confirmationKey: world.config.confirmationKey,
    acceptLowConfidence: plan.lowConfidencePresent,
    planReference: plan.planId,
  };
}

function failNextCreate(port: LinearPort, title: string, error: () => Error): LinearPort & { attempts: number } {
  let armed = true;
  const wrapped = {
    ...port,
    attempts: 0,
    async createIssue(input: CreateIssueInput) {
      if (armed && input.title.includes(title)) {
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

interface DegradationEntry {
  taskUuid: string;
  kind: string;
  cause: string;
  reAmbiguous?: true;
  reAmbiguityCount?: number;
  ambiguityClass?: string;
  intentId?: string;
  attemptCount?: number;
  terminal?: string;
}
interface RunReport {
  degradations?: { count: number; byKind: Record<string, number>; entries: DegradationEntry[] };
}

function reportJson(w: EngineWorld, runId: string): RunReport {
  return JSON.parse(readFileSync(join(w.state.paths.reports, runId, "report.json"), "utf8")) as RunReport;
}

test("028 lane — ten applies: one guard, one recognition, zero frozen-row requests forever, honest every run", async () => {
  const w = await buildWorld("indeterminate-create");
  try {
    const expected = readExpectedJson<{ entries: readonly ExpectedPlanEntry[] }>(w, "plan.json");
    const probe = expected.entries[0]!;
    await seedCheckpoints(w, readExpectedJson<Record<string, Checkpoint>>(w, "checkpoint-seed.json"));
    const url = attachmentUrlFor(w, probe.taskUuid);

    // Apply #1 — the first-time ambiguity.
    await applyOnce(w);

    // Apply #2 — the guarded re-dispatch (027 guard intact) re-observes the identical
    // class ⇒ recognition ⇒ frozen terminal.
    const ambiguous = failNextCreate(w.port, probe.title, () => new Error("connection reset mid-request"));
    const mark2 = callsMark(w);
    const result2 = await applyOnce(w, ambiguous);
    assert.equal(ambiguous.attempts, 1, "exactly ONE guarded re-dispatch dispatched this run (027 guard intact)");
    assert.equal(
      callsOf(w, "createIssue", mark2).length,
      0,
      "the ambiguous dispatch died in the crash window (the injector never reaches the port)",
    );
    assert.equal(
      callsOf(w, "findIssuesByAttachmentUrl", mark2).filter((c) => c.args[0] === url).length,
      3,
      "re-resolution probe + immediate pre-dispatch re-check + post-dispatch classification probe, same run (FR-005/FR-008)",
    );
    assert.equal(result2.status, "degraded");

    // Applies #3–#10 — the frozen row is silent at the port and loud in the report.
    let frozenIntentId: string | undefined;
    for (let run = 3; run <= 10; run++) {
      const mark = callsMark(w);
      const result = await applyOnce(w);
      assert.equal(result.status, "degraded", `apply #${run} stays an honest degradation (exit 9 posture)`);
      assert.equal(callsOf(w, "createIssue", mark).length, 0, `apply #${run}: zero creates`);
      assert.equal(
        callsOf(w, "findIssuesByAttachmentUrl", mark).filter((c) => c.args[0] === url).length,
        0,
        `apply #${run}: zero probes for the row`,
      );
      assert.equal(callsOf(w, "searchIssueCandidates", mark).length, 0, `apply #${run}: zero alternate-channel calls`);

      const report = reportJson(w, result.runId);
      const entry = (report.degradations?.entries ?? []).find((e) => e.taskUuid === probe.taskUuid);
      assert.equal(entry?.kind, "create-indeterminate", "one unresolved finding, unchanged kind (C10.1.1)");
      assert.equal(entry?.reAmbiguous, true);
      assert.ok((entry?.reAmbiguityCount ?? 0) >= 2, "count ≥ 2 on every later run");
      assert.equal(entry?.ambiguityClass, "zero-carrier");
      assert.ok(typeof entry?.intentId === "string");
      assert.ok((entry?.attemptCount ?? 99) <= 2, "attemptCount ≤ 2 (C10.1.3)");
      assert.equal(entry?.terminal, "contained-reambiguated");
      frozenIntentId = entry?.intentId;
    }
    assert.ok(frozenIntentId, "the projection names the frozen intent");

    // SC-001 — across ALL runs: the intent chain saw at most two creates, ever.
    const totalCreates = callsOf(w, "createIssue").filter((c) => (c.args[0] as CreateIssueInput).title.includes(probe.title)).length;
    assert.equal(totalCreates + ambiguous.attempts, 2, "original + ONE guarded attempt — a third create is structurally unreachable");

    // Ledger persists across simulated separate runs (fresh store instance).
    const reopened = createStateStore({
      repositoryRoot: w.repositoryRoot,
      config: w.config,
      clock: w.deps.clock,
    });
    const rows = await listIntentsByTask(reopened, probe.taskUuid);
    const frozen = rows.find((r) => r.intentId === frozenIntentId);
    assert.equal(frozen?.terminal, "contained-reambiguated", "the terminal survives the restart");
    assert.ok((frozen?.reAmbiguityCount ?? 0) >= 2);
  } finally {
    await w.dispose();
  }
});
