/**
 * T007 [US1] — singular/plural near-title pair across two features (feature 030,
 * quickstart Scenario 2, acceptance 2, SC-002). The plan carries `task/1.1: Triage
 * incoming pages` (feature `task`) and `tasks/1.1: Review the queue` (feature `tasks`);
 * the tracker pre-seeds an orphan carrier presenting the NEAR-twin decoration
 * `task: Review the queue` (no attachment — the decoration grammar is its only feature
 * component). Pre-030,
 * containment (39+10 = 49 ≥ plausible floor) makes feature `tasks` ADOPT that carrier and
 * rewrite its title — cross-adoption through similarity between near-identical feature
 * identities. The 030 gate compares feature identities EXACTLY (`task !== tasks`, no
 * similarity): both tasks land within ONE apply sequence creating their own distinct
 * canonical titles, one carrier each, the orphan never touched.
 *
 * Hermetic (constitution VI). Titles prefixed `match-honesty-near-title-pair —`.
 */
import { test } from "node:test";
import assert from "node:assert/strict";

import type { Plan } from "task-linear-sync/domain";
import type { GateRequest } from "task-linear-sync/gates";
import type { IssueUpdatePatch } from "task-linear-sync/ports";
import type { SyncEngine } from "task-linear-sync/ports";

import { attachEngine, buildWorld, callsMark, callsOf, type EngineWorld } from "../helpers/engine-harness.js";
import { createSyncEngine } from "../../src/engine/create.js";

const UUID_TASK = "6744144e-9b2b-5b27-97a2-2f953edb2121"; // specs/task/tasks.md 1.1
const UUID_TASKS = "5af8b111-2a8f-5bcb-98f0-9b0f44e9c5df"; // specs/tasks/tasks.md 1.1
const NEAR_TWIN = "ac000000-0000-4000-8000-000000000301"; // ACME-1 — `task: Review the queue`

const gates = (w: EngineWorld, plan: Plan): GateRequest => ({
  applyFlag: true,
  confirmationKey: w.config.confirmationKey,
  acceptLowConfidence: plan.lowConfidencePresent,
});

test("match-honesty-near-title-pair — one apply sequence, two distinct canonical titles, one carrier each; the near-twin is never adopted (SC-002)", async () => {
  const w = await buildWorld("match-honesty-near-title-pair");
  try {
    const engine: SyncEngine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
    const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });

    const taskEntry = plan.entries.find((e) => e.taskUuid === UUID_TASK)!;
    const tasksEntry = plan.entries.find((e) => e.taskUuid === UUID_TASKS)!;
    assert.notEqual(tasksEntry.match?.issueId, NEAR_TWIN, "exact-identity comparison: `task` is NOT `tasks` — no adoption");
    assert.equal(taskEntry.decision, "create");
    assert.equal(tasksEntry.decision, "create", "both tasks land within the same apply sequence");

    const mark = callsMark(w);
    const res = await engine.applySyncPlan(plan, gates(w, plan));
    assert.equal(res.status, "applied");

    const titleOps = callsOf(w, "updateIssue", mark).filter((c) => c.ok && (c.args[1] as IssueUpdatePatch).title !== undefined);
    assert.equal(titleOps.length, 0, "zero title writes — the near-twin carrier is never rewritten");
    const created = callsOf(w, "createIssue", mark).map((c) => String((c.args[0] as { title?: string } | undefined)?.title ?? ""));
    assert.deepEqual(created.sort(), ["task: Triage incoming pages", "tasks: Review the queue"]);

    const orphan = w.fake.world.issues.get(NEAR_TWIN)!;
    assert.equal(orphan.title, "task: Review the queue", "the orphan keeps its own feature identity");

    // Two distinct canonical titles, one carrier each (excluding the untouched orphan).
    const mine = [...w.fake.world.issues.values()].filter((i) => i.id !== NEAR_TWIN).map((i) => i.title);
    assert.equal(new Set(mine).size, 2, "two distinct canonical titles");
    assert.deepEqual(mine.sort(), ["task: Triage incoming pages", "tasks: Review the queue"]);
  } finally {
    await w.dispose();
  }
});

test("match-honesty-near-title-pair — converged run 2: zero operations, the near-pair never drifts into adoption", async () => {
  const w = await buildWorld("match-honesty-near-title-pair");
  try {
    const engine: SyncEngine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
    const plan1 = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    await engine.applySyncPlan(plan1, gates(w, plan1));

    const mark = callsMark(w);
    const plan2 = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    const res2 = await engine.applySyncPlan(plan2, gates(w, plan2));
    assert.equal(res2.status, "applied");
    assert.equal(callsOf(w, "updateIssue", mark).filter((c) => c.ok).length + callsOf(w, "createIssue", mark).filter((c) => c.ok).length, 0);

    const tasksEntry = plan2.entries.find((e) => e.taskUuid === UUID_TASKS)!;
    assert.ok(tasksEntry.match !== undefined && tasksEntry.match.issueId !== NEAR_TWIN, "run 2 pairs with the task's OWN created carrier");
  } finally {
    await w.dispose();
  }
});
