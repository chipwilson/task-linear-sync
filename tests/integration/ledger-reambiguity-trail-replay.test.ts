/**
 * Feature 028 (T028) — trail replay across processes (quickstart Scenario 5,
 * contract C9.4): after a re-ambiguity run, a NEW store instance ("new process")
 * reads `intents/<intentId>.json` directly and replays the ordered machine-readable
 * history — original classification → re-observation with the `AlternateChannelAttempt`
 * → terminal. `listIntentsByTask` ordering semantics are unchanged (C9.4.2).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { reObsEntries } from "../helpers/test-utils.js";

import type { Checkpoint, Plan } from "task-linear-sync/domain";
import type { GateRequest } from "task-linear-sync/gates";
import type { ApplyResult, CreateIssueInput, LinearPort } from "task-linear-sync/ports";
import type { CreateIntent } from "task-linear-sync/state";
import { createStateStore, listIntentsByTask } from "task-linear-sync/state";

import {
  attachEngine,
  buildWorld,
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

function failNextCreate(port: LinearPort, title: string, error: () => Error): LinearPort {
  let armed = true;
  return {
    ...port,
    async createIssue(input: CreateIssueInput) {
      if (armed && input.title.includes(title)) {
        armed = false;
        throw error();
      }
      return port.createIssue(input);
    },
  };
}

async function applyOnce(w: EngineWorld, port?: LinearPort): Promise<ApplyResult> {
  const engine =
    port === undefined
      ? attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider })
      : createSyncEngine({ ...w.deps, port }, { keyProvider: w.keyProvider });
  const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
  return engine.applySyncPlan(plan, passingGates(w, plan));
}

test("028 trail — a fresh process replays the ordered machine-readable history (C9.4)", async () => {
  const w = await buildWorld("indeterminate-create");
  try {
    const expected = readExpectedJson<{ entries: readonly ExpectedPlanEntry[] }>(w, "plan.json");
    const probe = expected.entries[0]!;
    await seedCheckpoints(w, readExpectedJson<Record<string, Checkpoint>>(w, "checkpoint-seed.json"));
    await applyOnce(w);
    const ambiguous = failNextCreate(w.port, probe.title, () => new Error("connection reset mid-request"));
    await applyOnce(w, ambiguous);

    // ── "new process": fresh store instance + raw JSON read of the row file. ─────────
    const reopened = createStateStore({ repositoryRoot: w.repositoryRoot, config: w.config, clock: w.deps.clock });
    const rows = await listIntentsByTask(reopened, probe.taskUuid);
    const spawned = rows.find((r) => r.spawnedFromIntentId !== undefined);
    assert.ok(spawned, "the guarded-attempt row is durable");
    assert.equal(spawned.terminal, "contained-reambiguated");

    const raw = JSON.parse(readFileSync(join(w.state.paths.intents, `${spawned.intentId}.json`), "utf8")) as CreateIntent;
    assert.equal(raw.reAmbiguous, true);
    assert.equal(raw.reAmbiguityCount, 2);

    // Ordered history across the LINKED chain: the parent carries the ORIGINAL
    // classification; the recognized row carries the attempt + re-observation +
    // terminal (its own classification WAS the recognition — D7 single recorder).
    assert.deepEqual(
      raw.transitions?.map((t) => t.kind),
      ["contained-reambiguated"],
      "the recognized row's lifecycle terminal-records in order",
    );
    const parent = rows.find((r) => r.intentId === spawned.spawnedFromIntentId);
    assert.ok(parent, "the linking to the ORIGINAL classification row is durable (C9.1.2)");
    assert.equal(parent.transitions?.[0]?.kind, "classified", "the original classification is retained on the linked row");
    const trail = reObsEntries(raw.trail);
    assert.ok(trail.length >= 2, "attempt entry + observation entry");
    assert.deepEqual(
      trail.map((e) => e.seq),
      trail.map((_, i) => i + 1),
      "`seq` is the 1-based append order",
    );
    const attempt = trail.find((e) => e.trigger === "alternate-channel-search")?.alternateChannel;
    assert.ok(attempt, "the ONE AlternateChannelAttempt is part of the durable history");
    assert.ok(["no-confirmation", "skipped-no-capability", "search-failed"].includes(attempt.outcome));
    assert.ok(trail.some((e) => e.trigger === "guarded-redispatch-carrier-search" && e.class === "zero-carrier"));
    assert.ok(raw.reAmbiguity?.linkedIntentId, "the history links the ORIGINAL classification row (C9.1.2)");

    // C9.4.2 — listIntentsByTask ordering semantics unchanged (oldest first).
    assert.ok(rows.length >= 2);
    const created = rows.map((r) => Date.parse(r.createdAt));
    assert.deepEqual(created, [...created].sort((a, b) => a - b), "oldest-first ordering preserved");
    assert.ok(callsOf(w, "createIssue").length <= 2, "the history contains at most the two sanctioned dispatches");
  } finally {
    await w.dispose();
  }
});
