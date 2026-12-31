/**
 * T011 [US1] — the six-class completion engine, end to end over the `034-completion`
 * world (contracts/derived-completion-state-ops.md C1–C4; spec US1 scenarios 1–12).
 *
 * Phase A (creates): every signal class dispatches the snapshot-resolved REAL state
 * type at CREATE (never backlog-then-move, never a literal); derived cells carry
 * `completion-derived:*`, status cells `status-class:*`, the unrecognized word rides
 * `status-line-unrecognized` while the marker decides the placement (US1-11).
 * Phase B (checkpoints + convergence): `completionState` (resolved NAME) writes
 * wherever a fact exists; fact-free tasks keep the pre-034 checkpoint byte shape
 * (SC-005); a converged re-plan mutates nothing and the unrecognized label persists.
 * Phase C (recovery): stranded-in-backlog + task-complete moves in ONE apply (US1-4);
 * marker removal moves back to backlog (US1-5); class-to-class moves (todo→started→
 * canceled) ride checkpoint-name drift (US1-12 subset — the full six-way matrix is
 * T019).
 *
 * Hermetic (constitution VI): fake world, temp state dir, injected clock, zero real
 * Linear calls. RED until T014–T016 wire `resolveCompletionTarget` into the seams.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { loadConfig } from "task-linear-sync/config";
import { parseTaskFile } from "task-linear-sync/parsing";
import type { TaskFileAdapter } from "task-linear-sync/parsing";
import { builtInAdapters } from "task-linear-sync/discovery";
import type { CreateIssueInput } from "task-linear-sync/ports";
import type { GateRequest } from "task-linear-sync/gates";
import type { Checkpoint, Plan, Task } from "task-linear-sync/domain";

import { attachEngine, buildWorld, callsOf, readCheckpointStore, type EngineWorld } from "../helpers/engine-harness.js";
import { createSyncEngine } from "../../src/engine/create.js";

const SPEC_KIT = builtInAdapters["spec-kit"] as unknown as TaskFileAdapter;
const CONFIG = loadConfig({});
const TASKS_REL = join("specs", "001-alpha", "tasks.md");

/** Signal class → expected `stateType` on the create input (undefined ⇒ backlog posture: key omitted). */
const CREATE_STATE_TYPE: Readonly<Record<string, string | undefined>> = {
  T001: "completed", // marker (US1-1)
  T002: "completed", // criteria all checked (US1-2)
  T003: undefined, // one criterion open (US1-3)
  T004: undefined, // no signal
  T005: "completed", // checklist own box — unchanged behavior (US1-6)
  T006: undefined, // checklist open
  T007: "completed", // `- Status: ✅ Complete` over unchecked criteria (US1-7)
  T008: "started", // started class over a marker (US1-8)
  T009: "in_review", // review class (US1-9)
  T010: "todo", // todo class
  T011: undefined, // backlog class — backlog posture, key omitted
  T012: "canceled", // canceled class
  T013: "completed", // unrecognized word ⇒ fall through; marker decides (US1-11)
  T014: "started", // status overrides the CHECKED own box (FR-015)
};

/** Signal class → labels the plan cell must carry (data-model §5; FR-013/FR-017). */
const ENTRY_LABELS: Readonly<Record<string, readonly string[]>> = {
  T001: ["completion-derived:marker"],
  T002: ["completion-derived:criteria"],
  T007: ["completion-derived:status", "status-class:done"],
  T008: ["completion-derived:status", "status-class:started"],
  T009: ["completion-derived:status", "status-class:review"],
  T010: ["completion-derived:status", "status-class:todo"],
  T011: ["completion-derived:status", "status-class:backlog"],
  T012: ["completion-derived:status", "status-class:canceled"],
  T013: ["completion-derived:marker", "status-line-unrecognized"],
  T014: ["completion-derived:status", "status-class:started"],
};
/** Cells that must carry NO `completion-derived:*` label (checkbox parity / no signal). */
const NO_DERIVED_LABEL = ["T003", "T004", "T005", "T006"] as const;

interface Corpus {
  readonly byId: ReadonlyMap<string, Task>;
  readonly entry: (id: string, plan: Plan) => Plan["entries"][number];
  readonly task: (id: string) => Task;
}

function corpus(world: EngineWorld): Corpus {
  const content = readFileSync(join(world.repositoryRoot, TASKS_REL), "utf8");
  const tasks = parseTaskFile("specs/001-alpha/tasks.md", content, SPEC_KIT, CONFIG).file.tasks;
  const byId = new Map<string, Task>(tasks.map((t) => [t.localTaskId ?? t.title, t]));
  return {
    byId,
    task: (id) => {
      const t = byId.get(id);
      assert.ok(t, `task ${id} parses`);
      return t;
    },
    entry: (id, plan) => {
      const e = plan.entries.find((x) => x.taskUuid === byId.get(id)?.stableUuid);
      assert.ok(e, `plan entry for ${id}`);
      return e;
    },
  };
}

function gates(world: EngineWorld, plan: Plan): GateRequest {
  return { applyFlag: true, confirmationKey: world.config.confirmationKey, acceptLowConfidence: plan.lowConfidencePresent };
}

function rewriteTasks(world: EngineWorld, edit: (content: string) => string): void {
  const file = join(world.repositoryRoot, TASKS_REL);
  writeFileSync(file, edit(readFileSync(file, "utf8")));
}

async function issueByTitle(world: EngineWorld, title: string): Promise<{ readonly stateType: string } | undefined> {
  return [...world.fake.world.issues.values()].find((i) => i.title === title);
}

// ── Phase A — creates carry the mapped, snapshot-resolved state type ──────────

test("034-US1 creates: every class creates directly in its mapped state with derivation labels (scenarios 1-3, 6-11)", async () => {
  const w = await buildWorld("034-completion");
  try {
    const engine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
    const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    const c = corpus(w);

    for (const [id, expectedLabels] of Object.entries(ENTRY_LABELS)) {
      const entry = c.entry(id, plan);
      assert.equal(entry.decision, "create", `${id} creates over an empty tracker`);
      for (const label of expectedLabels) {
        assert.ok(entry.reasons.includes(label), `${id} carries ${label} — saw ${JSON.stringify(entry.reasons)}`);
      }
    }
    for (const id of NO_DERIVED_LABEL) {
      const entry = c.entry(id, plan);
      assert.ok(
        !entry.reasons.some((r) => r.startsWith("completion-derived")),
        `${id} is not a derived cell — saw ${JSON.stringify(entry.reasons)}`,
      );
    }

    const mark = w.calls.length;
    const applied = await engine.applySyncPlan(plan, gates(w, plan));
    assert.equal(applied.status, "applied");

    const inputs = new Map<string, CreateIssueInput>(
      callsOf(w, "createIssue", mark).map((r) => [(r.args[0] as CreateIssueInput).title, r.args[0] as CreateIssueInput]),
    );
    for (const [id, expected] of Object.entries(CREATE_STATE_TYPE)) {
      const entry = c.entry(id, plan);
      const input = inputs.get(entry.desiredTitle ?? "");
      assert.ok(input, `${id} dispatched a create`);
      assert.equal(input.stateType, expected, `${id} create carries the resolved state type (C4.1)`);
      const issue = await issueByTitle(w, input.title);
      assert.ok(issue, `${id} issue exists`);
      assert.equal(issue.stateType, expected ?? "backlog", `${id} landed in the mapped state`);
    }
  } finally {
    await w.dispose();
  }
});

// ── Phase B — checkpoint target writes + convergence + observability ─────────

test("034-US1 checkpoints: completionState written where facts exist, SC-005 byte shape elsewhere, unrecognized label persists when converged", async () => {
  const w = await buildWorld("034-completion");
  try {
    const engine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
    const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    const applied = await engine.applySyncPlan(plan, gates(w, plan));
    assert.equal(applied.status, "applied");
    const c = corpus(w);

    const store = await readCheckpointStore(w);
    assert.ok(store, "checkpoint store landed");
    const cp = (id: string): Checkpoint => {
      const record = store!.checkpoints[c.task(id).stableUuid];
      assert.ok(record, `checkpoint for ${id}`);
      return record as Checkpoint;
    };
    assert.equal(cp("T001").completionState, "Done", "marker task stores the resolved NAME");
    assert.equal(cp("T001").checked, true, "the checked write follows the RESOLVED done class (data-model §4)");
    assert.equal(cp("T007").completionState, "Done", "status-done stores the name");
    assert.equal(cp("T010").completionState, "Todo", "todo class stores its name");
    assert.equal(cp("T012").completionState, "Canceled", "canceled class stores its name");
    assert.equal(cp("T013").completionState, "Done", "fall-through: the marker placed it");
    assert.equal(cp("T014").checked, false, "checked write follows the RESOLVED done class, not the own box");
    assert.equal(cp("T014").completionState, "In Progress", "overridden checklist stores the resolved name");
    // SC-005: tasks WITHOUT any completion/status fact keep the pre-034 byte shape;
    // checkbox tasks carry a fact (`checked !== undefined`) and gain the resolved name.
    assert.equal(cp("T005").checked, true, "checkbox write unchanged");
    assert.equal(cp("T005").completionState, "Done", "checkbox tasks carry a fact — resolved name recorded");
    assert.equal(cp("T006").completionState, "Backlog", "open checkbox records the backlog target");
    assert.equal("completionState" in cp("T004"), false, "fact-free heading cell gains no completionState");
    assert.equal("checked" in cp("T004"), false, "fact-free heading cell keeps checked absent");

    // Converged re-plan: zero mutations, and the unrecognized line stays observable.
    // (T012 is the one exception the plan cannot converge to no-change: its issue lives
    // in an IGNORED state, so it re-plans as a create and the 024 durable-anchor guard
    // skips it with zero mutation — the documented ignored-state convergence.)
    const plan2 = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    for (const id of ["T001", "T004", "T013"] as const) {
      assert.equal(c.entry(id, plan2).decision, "no-change", `${id} converged (SC-004)`);
    }
    assert.ok(
      c.entry("T013", plan2).reasons.includes("status-line-unrecognized"),
      "unrecognized status rides the row even when the cell is otherwise no-change (FR-017)",
    );
    const mark2 = w.calls.length;
    const applied2 = await engine.applySyncPlan(plan2, gates(w, plan2));
    const t012Op = applied2.operations.find((o) => o.taskUuid === c.task("T012").stableUuid);
    assert.equal(t012Op?.status, "skipped", "the ignored-state canceled issue is guarded by the durable anchor (024) — skipped, never duplicated");
    assert.match(t012Op?.detail ?? "", /ignored workflow state/);
    assert.equal(
      w.calls.slice(mark2).filter((x) => x.method === "updateIssue" || x.method === "createIssue").length,
      0,
      "converged apply mutates nothing",
    );
  } finally {
    await w.dispose();
  }
});

// ── Phase C — stranded recovery, re-open, class-to-class drift ───────────────

test("034-US1 moves: stranded backlog recovers in one apply, re-open returns to backlog (scenarios 4-5)", async () => {
  const w = await buildWorld("034-completion");
  try {
    const engine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
    const plan1 = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    assert.equal((await engine.applySyncPlan(plan1, gates(w, plan1))).status, "applied");
    const c = corpus(w);

    // The task is marked complete while the issue sits in Backlog — marker onto the
    // fact-free T004 and the last criterion checked on T003 (both backlog now). The
    // heading edit must survive the engine's issue-key task-line assignment
    // (`### T004: [SYNC-1004] Plain heading`), hence the suffix-only patterns.
    rewriteTasks(w, (x) =>
      x
        .replace(" Plain heading\n", " Plain heading ✅\n")
        .replace("- [ ] Open thing", "- [x] Open thing"),
    );
    const plan2 = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    for (const id of ["T003", "T004"] as const) {
      const entry = c.entry(id, plan2);
      // T004's marker is a TITLE-line edit ⇒ plain update; T003's criteria toggle edits
      // the mirrored BODY ⇒ `spec-changed`/`overwrite-linear` conflict cell — and per the
      // 025 channel-bound lesson (state-ops C2.4) the state move RIDES that push cell.
      assert.ok(entry.decision === "update" || entry.decision === "conflict", `${id} moves on the completion channel — saw ${entry.decision}`);
      assert.ok(entry.changedFields.includes("state"), `${id} changedFields includes state — saw ${entry.changedFields}`);
      assert.ok(
        entry.reasons.some((r) => r.startsWith("completion:state-name:Done")),
        `${id} resolves the configured name through the live snapshot (C2.1)`,
      );
    }
    assert.ok(
      c.entry("T004", plan2).changedFields.includes("state") &&
        !c.entry("T004", plan2).changedFields.includes("title"),
      "marker add rides the state channel ONLY — 034 US2 presentation keeps the title stable (the one-cell title+state pin for a REAL title drift lives in derived-title-rename.test.ts)",
    );
    assert.equal((await engine.applySyncPlan(plan2, gates(w, plan2))).status, "applied");
    for (const id of ["T003", "T004"] as const) {
      const entry = c.entry(id, plan2);
      const issue = await issueByTitle(w, entry.desiredTitle ?? "");
      assert.equal(issue?.stateType, "completed", `${id} moved to the completion state (US1-4)`);
    }

    // Re-open: marker removed ⇒ the desired name falls back to backlog.
    rewriteTasks(w, (x) => x.replace(" Plain heading ✅\n", " Plain heading\n"));
    const plan3 = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    const entry = c.entry("T004", plan3);
    assert.equal(entry.decision, "update", "re-open fires the completion channel");
    assert.ok(entry.changedFields.includes("state"));
    assert.equal((await engine.applySyncPlan(plan3, gates(w, plan3))).status, "applied");
    const reopened = [...w.fake.world.issues.values()].find((i) => i.title.includes("Plain heading"));
    assert.ok(reopened, "re-opened issue found");
    assert.equal(reopened.stateType, "backlog", "re-opened issue moved back to backlog (US1-5)");
    assert.equal(reopened.title, entry.desiredTitle, "the title churn landed in the same patch (C2.4 orthogonality)");
  } finally {
    await w.dispose();
  }
});

test("034-US1 moves: class-to-class changes drift through the checkpoint target name (scenario 12 subset)", async () => {
  const w = await buildWorld("034-completion");
  try {
    const engine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
    const plan1 = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    assert.equal((await engine.applySyncPlan(plan1, gates(w, plan1))).status, "applied");
    const c = corpus(w);
    const titleOf = c.entry("T010", plan1).desiredTitle!;

    // todo → started (status line = mirrored-body edit ⇒ conflict-push cell; the state
    // move rides it — 025 channel-bound lesson, state-ops C2.4).
    rewriteTasks(w, (x) => x.replace("- Status: To Do", "- Status: 🔄 In Progress"));
    const plan2 = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    const move1 = c.entry("T010", plan2);
    assert.ok(move1.changedFields.includes("state"), "todo→started fires");
    assert.ok(move1.decision === "update" || move1.decision === "conflict", `todo→started cell is mutable — saw ${move1.decision}`);
    assert.equal((await engine.applySyncPlan(plan2, gates(w, plan2))).status, "applied");
    assert.equal((await issueByTitle(w, titleOf))?.stateType, "started", "todo→started landed");

    // started → canceled (the pattern must not collide with T008's identical line —
    // T010's status line precedes `### T011`).
    rewriteTasks(w, (x) => x.replace("- Status: 🔄 In Progress\n\n### T011", "- Status: Cancelled\n\n### T011"));
    const plan3 = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    const move2 = c.entry("T010", plan3);
    assert.ok(move2.changedFields.includes("state"), "started→canceled fires");
    assert.ok(move2.decision === "update" || move2.decision === "conflict", `started→canceled cell is mutable — saw ${move2.decision}`);
    assert.equal((await engine.applySyncPlan(plan3, gates(w, plan3))).status, "applied");
    assert.equal((await issueByTitle(w, titleOf))?.stateType, "canceled", "started→canceled landed");
  } finally {
    await w.dispose();
  }
});
