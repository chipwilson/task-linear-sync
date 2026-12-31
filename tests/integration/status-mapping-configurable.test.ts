/**
 * T019 [US4] — the configurable status mapping end to end (spec US4 scenarios 1–8;
 * contracts/derived-completion-state-ops.md C1/C2.3/C4.1; data-model §5). Over the
 * `034-custom-mapping` world: three path-routed boards.
 *
 *  - TEAM-A (full custom six-class mapping + vocabulary): every class creates DIRECTLY
 *    in the team's CUSTOM states (US4-1); the config word `Deployed` resolves through
 *    CONFIG — placed, with NO `status-line-unrecognized` label and a visible
 *    `status-vocabulary:config` (US4-2/3); config shadowing decides over the default
 *    class (US4-4); heading and checklist styles resolve identically under the SAME
 *    custom config (US4-9 framework neutrality).
 *  - TEAM-B (PARTIAL mapping): unlisted entries keep the platform/identity defaults
 *    (US4-5); the word `Blocked` — custom for TEAM-A, plain for TEAM-B — resolves to
 *    DIFFERENT targets per team (US4-7 isolation).
 *  - TEAM-C (invalid config): the configured state missing from the live snapshot
 *    fails loudly per cell — create posture (C4.3: no intent, no port call, degraded)
 *    and drift posture (C2.3: `validation:completion-state` + conflict + FAIL
 *    assertion) — while every other cell stays mutable and unaffected (US4-6).
 *  - Retarget `started` between applies ⇒ the previously placed issue MOVES once, then
 *    zero cells (US4-8 — checkpoint-NAME drift).
 *
 * Hermetic (constitution VI): fake world, temp state dir, injected clock, zero real
 * Linear calls.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, readdirSync, existsSync, statSync } from "node:fs";
import { join } from "node:path";

import { loadConfig } from "task-linear-sync/config";
import { parseTaskFile } from "task-linear-sync/parsing";
import type { TaskFileAdapter } from "task-linear-sync/parsing";
import { builtInAdapters } from "task-linear-sync/discovery";
import type { Checkpoint, Plan } from "task-linear-sync/domain";
import type { CreateIssueInput } from "task-linear-sync/ports";

import { attachEngine, buildWorld, callsOf, readCheckpointStore, type EngineWorld } from "../helpers/engine-harness.js";
import { createSyncEngine } from "../../src/engine/create.js";

const SPEC_KIT = builtInAdapters["spec-kit"] as unknown as TaskFileAdapter;
const CONFIG = loadConfig({});

const TASKS: Record<string, string> = {
  A: join("specs", "001-a", "tasks.md"),
  B: join("specs", "001-b", "tasks.md"),
  C: join("specs", "001-c", "tasks.md"),
};

function gates(world: EngineWorld, plan: Plan): { applyFlag: true; confirmationKey: string; acceptLowConfidence: boolean } {
  return { applyFlag: true, confirmationKey: world.config.confirmationKey, acceptLowConfidence: plan.lowConfidencePresent };
}

/** The most recent plan-build report (`reports/<run>/report.json`) — securityAssertions source. */
function readLatestReport(world: EngineWorld): {
  securityAssertions: readonly { guarantee: string; status: string }[];
} {
  const reportsDir = join(world.stateDir, "reports");
  assert.ok(existsSync(reportsDir), "reports/ exists after a plan build");
  const runs = readdirSync(reportsDir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => join(reportsDir, d.name));
  assert.ok(runs.length >= 1, "at least one report run dir");
  const latest = runs.sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)[0]!;
  return JSON.parse(readFileSync(join(latest, "report.json"), "utf8")) as {
    securityAssertions: readonly { guarantee: string; status: string }[];
  };
}

function corpus(world: EngineWorld, lane: keyof typeof TASKS) {
  const content = readFileSync(join(world.repositoryRoot, TASKS[lane]), "utf8");
  const tasks = parseTaskFile(`specs/001-${lane.toLowerCase()}/tasks.md`, content, SPEC_KIT, CONFIG).file.tasks;
  return {
    task: (id: string) => {
      const t = tasks.find((x) => x.localTaskId === id);
      assert.ok(t, `task ${id} parses`);
      return t;
    },
    entry: (id: string, plan: Plan) => {
      const e = plan.entries.find((x) => x.taskUuid === tasks.find((t) => t.localTaskId === id)?.stableUuid);
      assert.ok(e, `plan entry for ${id}`);
      return e;
    },
  };
}

function rewriteTasks(world: EngineWorld, lane: keyof typeof TASKS, edit: (content: string) => string): void {
  const file = join(world.repositoryRoot, TASKS[lane]);
  writeFileSync(file, edit(readFileSync(file, "utf8")));
}

// ── US4-1/2/3/4/9 — the fully custom board ───────────────────────────────────

test("034-US4 TEAM-A: every class creates directly in the CUSTOM state; config vocabulary wins (scenarios 1-4, 9)", async () => {
  const w = await buildWorld("034-custom-mapping");
  try {
    const engine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
    const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    const a = corpus(w, "A");

    // id → [create stateType (undefined ⇒ backlog posture), plan labels that must appear]
    const expect: Readonly<Record<string, readonly [string | undefined, readonly string[]]>> = {
      "A-T001": ["completed", ["completion-derived:status", "status-class:done"]],
      "A-T002": ["started", ["completion-derived:status", "status-vocabulary:config"]],
      "A-T003": ["started", ["status-class:review", "status-vocabulary:config"]],
      "A-T004": ["completed", ["completion-derived:status", "status-vocabulary:config"]],
      "A-T005": ["todo", ["status-class:todo"]],
      "A-T006": [undefined, ["status-class:backlog"]], // backlog-class target == backlog identity — unchanged posture
      "A-T007": ["canceled", ["status-class:canceled"]],
      "A-T008": ["started", ["completion-derived:status", "status-class:started"]], // checklist overridden (US4-9)
      "A-T009": [undefined, ["status-class:backlog", "status-vocabulary:config"]], // shadow beats the default started class
    };
    for (const [id, [, labels]] of Object.entries(expect)) {
      const entry = a.entry(id, plan);
      assert.equal(entry.decision, "create", `${id} creates`);
      for (const label of labels) {
        assert.ok(entry.reasons.includes(label), `${id} carries ${label} — saw ${JSON.stringify(entry.reasons)}`);
      }
    }
    // US4-3: config-recognized values carry NO unrecognized label — the only
    // unrecognized-bearing cell in this file is… none (every value resolves).
    for (const id of ["A-T002", "A-T004", "A-T009"]) {
      assert.ok(!a.entry(id, plan).reasons.includes("status-line-unrecognized"), `${id} recognized via config — no unrecognized label`);
    }

    const mark = w.calls.length;
    const applied = await engine.applySyncPlan(plan, gates(w, plan));
    for (const id of Object.keys(expect)) {
      assert.equal(
        applied.operations.find((o) => o.taskUuid === a.task(id).stableUuid)?.status,
        "applied",
        `${id} creates land (TEAM-C's broken cell owns the run verdict)`,
      );
    }

    const inputs = callsOf(w, "createIssue", mark).map((r) => r.args[0] as CreateIssueInput);
    const inputByTitle = new Map(inputs.map((i) => [i.title, i]));
    for (const [id, [stateType]] of Object.entries(expect)) {
      const input = inputByTitle.get(a.entry(id, plan).desiredTitle ?? "");
      assert.ok(input, `${id} dispatched a create`);
      assert.equal(input.stateType, stateType, `${id} create carries the CUSTOM resolved type (C4.1)`);
    }
    for (const input of inputs) {
      assert.notEqual(input.stateType, "done", `payload for '${input.title}' never carries a literal`);
    }

    // The issues actually landed in the custom states; checkpoints store the custom NAMES.
    const store = await readCheckpointStore(w);
    assert.ok(store, "checkpoint store landed");
    const cp = (id: string): Checkpoint => store!.checkpoints[a.task(id).stableUuid] as Checkpoint;
    const names: Readonly<Record<string, string>> = {
      "A-T001": "Released",
      "A-T002": "Blocked", // bare word target (US4-4 shadow)
      "A-T003": "Blocked", // class entry routed through states.review
      "A-T004": "Released", // `Deployed` recognized via config (US4-2/3)
      "A-T005": "Waiting Room",
      "A-T006": "Grooming",
      "A-T007": "Won't Do",
      "A-T008": "Actives",
      "A-T009": "Grooming", // `wip` shadowed to the backlog class
    };
    for (const [id, name] of Object.entries(names)) {
      assert.equal(cp(id).completionState, name, `${id} stores the custom target NAME`);
    }
    const created = [...w.fake.world.issues.values()];
    const byTitle = new Map(created.map((i) => [i.title, i]));
    assert.equal(byTitle.get(a.entry("A-T004", plan).desiredTitle!)?.stateType, "completed", "Deployed → Released landed");
    assert.equal(byTitle.get(a.entry("A-T009", plan).desiredTitle!)?.stateType, "backlog", "WIP shadow → Grooming landed");
  } finally {
    await w.dispose();
  }
});

// ── US4-5/7 — partial mapping + per-team isolation ───────────────────────────

test("034-US4 TEAM-B: partial config keeps defaults; the same word resolves per-team (scenarios 5, 7)", async () => {
  const w = await buildWorld("034-custom-mapping");
  try {
    const engine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
    const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    const b = corpus(w, "B");
    const applied = await engine.applySyncPlan(plan, gates(w, plan));
    // Whole-run status is NOT asserted: this world also carries TEAM-C's broken cell
    // (degraded by design, scenario 6) — US4-7 isolation means the B cells land anyway.
    for (const id of ["B-T001", "B-T002", "B-T003", "B-T004", "B-T005"]) {
      const op = applied.operations.find((o) => o.taskUuid === b.task(id).stableUuid);
      assert.equal(op?.status, "applied", `${id} lands beside the other team's broken cell`);
    }

    const store = await readCheckpointStore(w);
    assert.ok(store, "checkpoint store landed");
    const cp = (id: string): Checkpoint => store!.checkpoints[b.task(id).stableUuid] as Checkpoint;
    assert.equal(cp("B-T001").completionState, "Shipped", "config word → done class → the team's OWN done identity");
    assert.equal(cp("B-T002").completionState, "Review Cave", "partial override retargets ONLY review");
    assert.equal(cp("B-T003").completionState, "Obsolete", "partial override retargets ONLY canceled");
    assert.equal(cp("B-T004").completionState, "Shipped", "marker → done identity (no mapping consulted beyond the identity)");
    assert.equal(cp("B-T005").completionState, "In Progress", "no TEAM-B entry for `blocked` ⇒ the DEFAULT started class survives");

    const created = new Map([...w.fake.world.issues.values()].map((i) => [i.title, i]));
    assert.equal(created.get(b.entry("B-T002", plan).desiredTitle!)?.stateType, "in_review", "Review Cave is an in_review state");
    assert.equal(created.get(b.entry("B-T003", plan).desiredTitle!)?.stateType, "canceled", "Obsolete is a canceled state");

    // US4-7: TEAM-A resolved the SAME word to its own target — assert the two teams'
    // records name their own states (isolation was already pinned at unit level).
    const a = corpus(w, "A");
    assert.equal(store!.checkpoints[a.task("A-T002").stableUuid]?.completionState, "Blocked");
    assert.equal(store!.checkpoints[b.task("B-T005").stableUuid]?.completionState, "In Progress");
  } finally {
    await w.dispose();
  }
});

// ── US4-6 — invalid configuration fails per-cell ─────────────────────────────

test("034-US4 TEAM-C: a configured state absent from the snapshot fails loudly per cell; other cells unaffected (scenario 6)", async () => {
  const w = await buildWorld("034-custom-mapping");
  try {
    const engine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
    const plan1 = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    const c = corpus(w, "C");
    const applied1 = await engine.applySyncPlan(plan1, gates(w, plan1));

    // C4.3 create posture: C-T002's target `Ghost` is unresolvable — NO issue created,
    // no intent, degraded verdict; C-T001/C-T003 create normally beside it.
    assert.equal(applied1.status, "degraded", "an unresolvable create target degrades the run (C4.3)");
    const c2 = c.task("C-T002");
    const created = [...w.fake.world.issues.values()];
    assert.ok(
      !created.some((i) => i.title === c.entry("C-T002", plan1).desiredTitle),
      "no issue exists for C-T002",
    );
    const op2 = applied1.operations.find((o) => o.taskUuid === c2.stableUuid);
    assert.equal(op2?.status, "failed", "C-T002 fails honestly");
    assert.match(op2?.detail ?? "", /does not resolve the configured completion state/);
    const op1 = applied1.operations.find((o) => o.taskUuid === c.task("C-T001").stableUuid);
    assert.equal(op1?.status, "applied", "the sibling cell with a resolvable class is unaffected");
    assert.equal(created.find((i) => i.title === c.entry("C-T001", plan1).desiredTitle)?.stateType, "started");
    const { listIntentsByTask } = await import("task-linear-sync/state");
    assert.equal((await listIntentsByTask(w.state, c2.stableUuid)).length, 0, "no intent written for the failed cell (C4.3)");

    // C2.3 drift posture: flip the SAFE-created C-T003 to the broken done class —
    // plan-time resolution fails ⇒ conflict + validation label, other cells no-change.
    // (Body-line-only pattern: the heading line carries the engine's issue-key tag.)
    rewriteTasks(w, "C", (x) => x.replace("- Status: To Do", "- Status: ✅ Complete"));
    const plan2 = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    const e3 = c.entry("C-T003", plan2);
    assert.equal(e3.decision, "conflict", "an unresolvable drift target surfaces as a plan conflict (C2.3)");
    assert.ok(e3.reasons.includes("validation:completion-state"), `validation label — saw ${JSON.stringify(e3.reasons)}`);
    assert.ok(e3.reasons.some((r) => r.startsWith("reason:")), "sanitized reason rides the cell");
    const report = readLatestReport(w);
    assert.ok(
      report.securityAssertions.some((x) => x.guarantee === "completion-state-validation" && x.status === "fail"),
      "the FAIL security assertion surfaces on the report",
    );
    assert.equal(c.entry("C-T001", plan2).decision, "no-change", "other tasks' cells are unaffected (US4-6)");
  } finally {
    await w.dispose();
  }
});

// ── US4-8 — retarget a class between applies ─────────────────────────────────

test("034-US4 retarget: reconfiguring a class moves previously placed issues once, then converges (scenario 8)", async () => {
  const w = await buildWorld("034-custom-mapping");
  try {
    const engine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
    const plan1 = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    const a = corpus(w, "A");
    const applied1 = await engine.applySyncPlan(plan1, gates(w, plan1));
    assert.equal(
      applied1.operations.find((o) => o.taskUuid === a.task("A-T008").stableUuid)?.status,
      "applied",
      "A-T008 created on the custom board (run status owned by TEAM-C's broken cell)",
    );

    const plan2 = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    assert.equal(a.entry("A-T008", plan2).decision, "no-change", "stable task + stable config ⇒ zero cells (SC-004)");

    // Retarget the started class: Actives → Waiting Room, mid-flight configuration.
    // (JSON round-trip clone of the resolved config — data fields only; the engine
    // re-reads `deps.config` per run, so the swap lands on the next plan/apply.)
    const variant = JSON.parse(JSON.stringify(w.config)) as {
      teams: Record<string, { statusMapping?: { states?: Record<string, string> } }>;
    };
    variant.teams["TEAM-A"]!.statusMapping!.states!.started = "Waiting Room";
    (w.deps as { config: unknown }).config = variant;

    const plan3 = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    const e8 = a.entry("A-T008", plan3);
    assert.ok(e8.changedFields.includes("state"), "the retarget surfaces as drift (checkpoint-NAME comparison)");
    const applied3 = await engine.applySyncPlan(plan3, gates(w, plan3));
    assert.equal(
      applied3.operations.find((o) => o.taskUuid === a.task("A-T008").stableUuid)?.status,
      "applied",
      "the retarget move lands",
    );
    const moved = [...w.fake.world.issues.values()].find((i) => i.title === a.entry("A-T008", plan3).desiredTitle);
    assert.equal(moved?.stateType, "todo", "A-T008 moved onto the retargeted state");
    const store = await readCheckpointStore(w);
    assert.equal(store?.checkpoints[a.task("A-T008").stableUuid]?.completionState, "Waiting Room", "the record follows the NEW name");

    const plan4 = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    assert.equal(a.entry("A-T008", plan4).decision, "no-change", "retarget converges after ONE move (FR-017a)");
    const mark4 = w.calls.length;
    await engine.applySyncPlan(plan4, gates(w, plan4));
    assert.equal(w.calls.slice(mark4).filter((x) => x.method === "updateIssue").length, 0, "no flip-flop");
  } finally {
    await w.dispose();
  }
});
