/**
 * T027 [P] [US3] — stable, honest, gated convergence (spec US3 scenarios 1–4;
 * contracts/derived-completion-state-ops.md C2.5/C4; data-model §5). World
 * `034-completion` (default mapping, six-state TEAM-A).
 *
 *  - US3-1 (C4): unchanged re-runs are zero cells — EVERY entry (status-driven
 *    included) has empty `changedFields` and a stable run dispatches zero mutations
 *    (stable task + stable config ⇒ equal resolved names).
 *  - US3-2 (FR-023): mapping OFF — globally (`stateMappingEnabled: false`) AND
 *    per-team (`workflowStates.mappingEnabled: false`, which wins over the global
 *    default) — carries `state-mapping-disabled` on every fact-bearing cell and
 *    mutates ZERO states across ALL classes while the description/title channels stay
 *    ordinary; re-enabling converges the deferred moves in one pass, then zero cells.
 *  - US3-3: a live board edit surfaces `state-type-drift` as OBSERVABILITY ONLY —
 *    no state is ever written back into the task file (bytes asserted identical) and
 *    the tracker is not fought over.
 *  - US3-4: a class flip between runs moves the issue ONCE and the NEXT run
 *    converges (US1-12 stability at the story level).
 *
 * Hermetic: fake world, temp state dir, injected clock, zero real Linear calls.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { loadConfig } from "task-linear-sync/config";
import { parseTaskFile } from "task-linear-sync/parsing";
import type { TaskFileAdapter } from "task-linear-sync/parsing";
import { builtInAdapters } from "task-linear-sync/discovery";
import type { Plan } from "task-linear-sync/domain";
import type { GateRequest } from "task-linear-sync/gates";
import type { CreateIssueInput, IssueUpdatePatch } from "task-linear-sync/ports";

import { attachEngine, buildWorld, callsOf, mutationCalls, type EngineWorld } from "../helpers/engine-harness.js";
import { createSyncEngine } from "../../src/engine/create.js";

const SPEC_KIT = builtInAdapters["spec-kit"] as unknown as TaskFileAdapter;
const CONFIG = loadConfig({});
const TASKS_REL = join("specs", "001-alpha", "tasks.md");

function gates(world: EngineWorld, plan: Plan): GateRequest {
  return { applyFlag: true, confirmationKey: world.config.confirmationKey, acceptLowConfidence: plan.lowConfidencePresent };
}

function tasks(world: EngineWorld) {
  const content = readFileSync(join(world.repositoryRoot, TASKS_REL), "utf8");
  return parseTaskFile("specs/001-alpha/tasks.md", content, SPEC_KIT, CONFIG).file.tasks;
}

function entry(world: EngineWorld, plan: Plan, id: string) {
  const task = tasks(world).find((t) => t.localTaskId === id);
  assert.ok(task, `task ${id} parses`);
  const e = plan.entries.find((x) => x.taskUuid === task.stableUuid);
  assert.ok(e, `plan entry for ${id}`);
  return e;
}

function rewriteTasks(world: EngineWorld, edit: (content: string) => string): void {
  writeFileSync(join(world.repositoryRoot, TASKS_REL), edit(readFileSync(join(world.repositoryRoot, TASKS_REL), "utf8")));
}

function swapConfig(world: EngineWorld, mutate: (config: Record<string, unknown>) => void): void {
  const variant = JSON.parse(JSON.stringify(world.config)) as Record<string, unknown>;
  mutate(variant);
  (world.deps as { config: unknown }).config = variant;
}

function bytesHash(world: EngineWorld): string {
  return createHash("sha256").update(readFileSync(join(world.repositoryRoot, TASKS_REL))).digest("hex");
}

const FACT_BEARING = ["T001", "T007", "T008", "T009", "T010", "T013", "T014"] as const;

test("034-US3-1: three-run convergence — zero state/title cells including every status-driven cell", async () => {
  const w = await buildWorld("034-completion");
  try {
    const engine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
    const plan1 = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    assert.equal((await engine.applySyncPlan(plan1, gates(w, plan1))).status, "applied");

    for (const _ of [1, 2]) {
      const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
      for (const e of plan.entries) {
        assert.ok(
          e.changedFields.length === 0,
          `${e.taskUuid} stable run has no channels — saw ${JSON.stringify(e.changedFields)}`,
        );
      }
      const mark = w.calls.length;
      await engine.applySyncPlan(plan, gates(w, plan));
      assert.equal(mutationCalls(w, mark).length, 0, "a stable run dispatches zero mutations (C4)");
    }
  } finally {
    await w.dispose();
  }
});

test("034-US3-2: mapping OFF (global and per-team) — zero state mutations across all classes, channels ordinary, re-enable converges", async () => {
  for (const off of ["global", "team"] as const) {
    const w = await buildWorld("034-completion");
    try {
      swapConfig(w, (c) => {
        if (off === "global") c.stateMappingEnabled = false;
        else {
          const teams = c.teams as Record<string, { workflowStates?: Record<string, unknown> }>;
          teams["TEAM-A"]!.workflowStates = { ...(teams["TEAM-A"]!.workflowStates ?? {}), mappingEnabled: false };
        }
      });
      const engine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });

      // Creates: the legacy posture across ALL classes — no create carries a state.
      const plan1 = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
      for (const id of FACT_BEARING) {
        assert.ok(entry(w, plan1, id).reasons.includes("state-mapping-disabled"), `${id}/${off}: disabled label (FR-023)`);
      }
      const mark1 = w.calls.length;
      assert.equal((await engine.applySyncPlan(plan1, gates(w, plan1))).status, "applied");
      for (const call of callsOf(w, "createIssue", mark1)) {
        const input = call.args[0] as CreateIssueInput;
        assert.equal(input.stateType, undefined, `${off}: create for '${input.title}' carries no state (zero mutations)`);
      }

      // A status-line BODY edit under mapping off: the description channel stays
      // ordinary (overwrite-linear), the state channel never rides the patch.
      rewriteTasks(w, (x) => x.replace("- Status: To Do", "- Status: 🔄 In Progress"));
      const plan2 = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
      const t10 = entry(w, plan2, "T010");
      assert.equal(t10.decision, "conflict", "the body edit is still an ordinary spec-changed conflict cell");
      const mark2 = w.calls.length;
      assert.equal((await engine.applySyncPlan(plan2, gates(w, plan2))).status, "applied");
      for (const call of callsOf(w, "updateIssue", mark2)) {
        const patch = call.args[1] as IssueUpdatePatch;
        assert.equal(patch.stateTypeId, undefined, `${off}: no update patch ever carries state while mapping is off`);
      }
      for (const issue of w.fake.world.issues.values()) {
        assert.ok(
          issue.stateType === "backlog" || issue.stateType === undefined,
          `${off}: issue '${issue.title}' sits untouched in the create-time state — saw ${issue.stateType}`,
        );
      }

      // Re-enable: the deferred placements land in ONE pass, then the run converges.
      swapConfig(w, (c) => {
        if (off === "global") c.stateMappingEnabled = true;
        else {
          const teams = c.teams as Record<string, { workflowStates?: Record<string, unknown> }>;
          teams["TEAM-A"]!.workflowStates = { ...(teams["TEAM-A"]!.workflowStates ?? {}), mappingEnabled: true };
        }
      });
      const plan3 = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
      const t10b = entry(w, plan3, "T010");
      assert.ok(t10b.changedFields.includes("state"), "re-enabling fires the deferred state channel");
      assert.equal((await engine.applySyncPlan(plan3, gates(w, plan3))).status, "applied");
      const moved = [...w.fake.world.issues.values()].find((i) => i.title.includes("Back to todo"));
      assert.equal(moved?.stateType, "started", "T010 lands in the started class after re-enable");
      const plan4 = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
      assert.equal(entry(w, plan4, "T010").decision, "no-change", "and converges immediately");
    } finally {
      await w.dispose();
    }
  }
});

test("034-US3-3: a live board edit is observability only — no write-back, task bytes identical, tracker not fought", async () => {
  const w = await buildWorld("034-completion");
  try {
    const engine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
    const plan1 = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    assert.equal((await engine.applySyncPlan(plan1, gates(w, plan1))).status, "applied");

    // A human drags the review-class issue onto a started column, Linear-side.
    const issue = [...w.fake.world.issues.values()].find((i) => i.title.includes("Review state"));
    assert.ok(issue, "T009 issue exists in Review");
    Object.assign(issue, { stateType: "started" });

    const before = bytesHash(w);
    const plan2 = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    const t9 = entry(w, plan2, "T009");
    assert.ok(t9.reasons.includes("state-type-drift"), `observability label — saw ${JSON.stringify(t9.reasons)}`);
    assert.equal(t9.decision, "no-change", "the resolved desired name is unchanged — no channel fires");
    const mark = w.calls.length;
    await engine.applySyncPlan(plan2, gates(w, plan2));
    assert.equal(mutationCalls(w, mark).length, 0, "the tracker is never fought over a live drift");
    assert.equal(bytesHash(w), before, "no state is ever written back into the task file (bytes identical)");
    const still = [...w.fake.world.issues.values()].find((i) => i.title.includes("Review state"));
    assert.equal(still?.stateType, "started", "the human placement stands");
  } finally {
    await w.dispose();
  }
});

test("034-US3-4: a class flip between runs moves once and the next run converges", async () => {
  const w = await buildWorld("034-completion");
  try {
    const engine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
    const plan1 = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    assert.equal((await engine.applySyncPlan(plan1, gates(w, plan1))).status, "applied");
    assert.equal(entry(w, plan1, "T008").decision, "create");

    // Flip the started class to review (body-line edit ⇒ conflict-push rides the move).
    rewriteTasks(w, (x) => x.replace("- Status: 🔄 In Progress\n", "- Status: In Review\n"));
    const plan2 = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    const t8 = entry(w, plan2, "T008");
    assert.ok(t8.changedFields.includes("state"), "the flip surfaces the state channel (C2.4 push)");
    const mark = w.calls.length;
    assert.equal((await engine.applySyncPlan(plan2, gates(w, plan2))).status, "applied");
    const flips = callsOf(w, "updateIssue", mark).filter((c) => (c.args[1] as IssueUpdatePatch).stateTypeId !== undefined);
    assert.equal(flips.length, 1, "exactly one state move dispatched");
    const moved = [...w.fake.world.issues.values()].find((i) => i.title.includes("Started beats marker"));
    assert.equal(moved?.stateType, "in_review", "…onto the review class");

    const plan3 = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    assert.equal(entry(w, plan3, "T008").decision, "no-change", "the next run converges (US1-12 stability)");
    const mark3 = w.calls.length;
    await engine.applySyncPlan(plan3, gates(w, plan3));
    assert.equal(mutationCalls(w, mark3).length, 0, "…with zero mutations");
  } finally {
    await w.dispose();
  }
});
