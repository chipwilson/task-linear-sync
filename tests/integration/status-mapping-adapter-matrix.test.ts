/**
 * T019 [US4] — the SEVEN-ADAPTER consistency matrix (Amendment 4; FR-024/SC-008;
 * research R13): the same status-line corpus detected under ALL SEVEN `FrameworkId`
 * profiles — `bmad | spec-kit | open-spec | kiro | spec-superpower | spec-kitty |
 * generic` — under BOTH default and custom configuration produces identical derived
 * facts, labels, and dispatched operations for equivalent tasks (structural-container
 * adapters included), and NO adapter's DOCUMENT tasks consult `statusMapping`
 * (spec-kitty's work-package carries a `✅` title and a `- Status:` body line — the
 * lane-event log stays the sole authority, FR-018/US4-10).
 *
 * Recognition is framework-blind (parsing records the facts) and resolution reads only
 * (facts, team config) — `frameworkId` is not an input — so equivalence is the THEOREM
 * this suite measures. `spec-superpower`'s grammar recognizes `Task N:` headings only
 * and its rollup rule excludes checkbox lines: its corpus carries the five shared
 * heading tasks (the checklist task has no equivalent there — "equivalent tasks"
 * scopes the comparison).
 *
 * Hermetic: fake worlds, zero real Linear calls.
 */
import { test } from "node:test";
import assert from "node:assert/strict";

import type { Plan } from "task-linear-sync/domain";

import { attachEngine, buildWorld, callsOf, readCheckpointStore, type EngineWorld } from "../helpers/engine-harness.js";
import { createSyncEngine } from "../../src/engine/create.js";

const ALL_FRAMEWORKS = ["bmad", "spec-kit", "open-spec", "kiro", "spec-superpower", "spec-kitty", "generic"] as const;

/** The corpus tasks, identified by their title spans (034: presentation is marker-free). */
const HEADING_TASKS = ["Marker ship", "Started line", "Review line", "Plain heading", "Canceled line"] as const;

interface MatrixRun {
  readonly world: EngineWorld;
  readonly plan: Plan;
  /** title span → per-framework dispatch/label summary. */
  readonly cells: Map<string, Map<string, { stateType: string | undefined; labels: readonly string[] }>>;
  readonly frameworksSeen: Set<string>;
}

const DERIVED_LABEL_RE = /^(completion-derived:|status-class:|status-vocabulary:|status-line-unrecognized)/u;

async function runMatrix(worldName: string): Promise<MatrixRun> {
  const world = await buildWorld(worldName);
  const engine = attachEngine(world, createSyncEngine, { keyProvider: world.keyProvider });
  const plan = await engine.buildSyncPlan({ repositoryRoot: world.repositoryRoot });
  const mark = world.calls.length;
  await engine.applySyncPlan(plan, {
    applyFlag: true,
    confirmationKey: world.config.confirmationKey,
    acceptLowConfidence: plan.lowConfidencePresent,
  });
  const createByTitle = new Map(
    callsOf(world, "createIssue", mark).map((r) => {
      const input = r.args[0] as { title: string; stateType?: string };
      return [input.title, input.stateType];
    }),
  );
  const cells = new Map<string, Map<string, { stateType: string | undefined; labels: readonly string[] }>>();
  const frameworksSeen = new Set<string>();
  for (const entry of plan.entries) {
    frameworksSeen.add(entry.frameworkId);
    const title = entry.desiredTitle ?? "";
    for (const taskTitle of [...HEADING_TASKS, "Checked own box"]) {
      if (!title.includes(taskTitle)) continue;
      const cell = {
        stateType: createByTitle.get(title),
        labels: entry.reasons.filter((r) => DERIVED_LABEL_RE.test(r)).sort(),
      };
      const byFw = cells.get(taskTitle) ?? new Map();
      byFw.set(entry.frameworkId, cell);
      cells.set(taskTitle, byFw);
    }
  }
  return { world, plan, cells, frameworksSeen };
}

test("034-US4-9 matrix (DEFAULT config): all seven adapters derive identical facts, labels, and dispatches", async () => {
  const run = await runMatrix("034-matrix-default");
  try {
    assert.deepEqual(
      [...run.frameworksSeen].sort(),
      [...ALL_FRAMEWORKS].sort(),
      "the corpus is detected under ALL SEVEN FrameworkId profiles",
    );
    const expectLabels: Readonly<Record<string, readonly string[]>> = {
      "Marker ship": ["completion-derived:marker"],
      "Started line": ["completion-derived:status", "status-class:started"],
      "Review line": ["completion-derived:status", "status-class:review"],
      "Plain heading": [],
      "Canceled line": ["completion-derived:status", "status-class:canceled"],
      "Checked own box": [],
    };
    for (const taskTitle of [...HEADING_TASKS, "Checked own box"]) {
      const byFw = run.cells.get(taskTitle);
      assert.ok(byFw, `${taskTitle} recognized somewhere`);
      // The checklist task has no spec-superpower equivalent (rollup exclusion), and
      // spec-kitty contributes NO heading tasks (its source is the work-package
      // document — its inertness is pinned by the US4-10 suite below).
      const expected = new Set<string>(
        ALL_FRAMEWORKS.filter(
          (f) => !(f === "spec-superpower" && taskTitle === "Checked own box") && f !== "spec-kitty",
        ),
      );
      assert.deepEqual(
        [...byFw.keys()].sort(),
        [...expected].sort(),
        `${taskTitle} recognized identically across adapters — saw ${[...byFw.keys()].join(", ")}`,
      );
      for (const [fw, cell] of byFw) {
        assert.deepEqual(cell.labels, expectLabels[taskTitle], `${taskTitle}/${fw} labels`);
      }
      const stateTypes = new Set([...byFw.values()].map((c) => c.stateType));
      assert.equal(stateTypes.size, 1, `${taskTitle} dispatches ONE state type across adapters — saw ${[...stateTypes].join(", ")}`);
    }
    const expectType: Readonly<Record<string, string | undefined>> = {
      "Marker ship": "completed",
      "Started line": "started",
      "Review line": "in_review",
      "Plain heading": undefined,
      "Canceled line": "canceled",
      "Checked own box": "completed",
    };
    for (const [taskTitle, type] of Object.entries(expectType)) {
      const byFw = run.cells.get(taskTitle)!;
      assert.ok([...byFw.values()].every((c) => c.stateType === type), `${taskTitle} → ${String(type)} everywhere (default config)`);
    }
  } finally {
    await run.world.dispose();
  }
});

test("034-US4-9 matrix (CUSTOM config): identical labels AND dispatch equivalence on the custom board; cross-config labels stable", async () => {
  const run = await runMatrix("034-matrix-custom");
  try {
    assert.deepEqual([...run.frameworksSeen].sort(), [...ALL_FRAMEWORKS].sort(), "seven profiles detected");
    const expectType: Readonly<Record<string, string | undefined>> = {
      "Marker ship": "completed", // → Released
      "Started line": "started", // → Actives
      "Review line": "started", // → Blocked (the team's review target is a started-type state)
      "Plain heading": undefined, // → Grooming (backlog posture)
      "Canceled line": "canceled", // → Won't Do
      "Checked own box": "completed",
    };
    for (const [taskTitle, type] of Object.entries(expectType)) {
      const byFw = run.cells.get(taskTitle);
      assert.ok(byFw, `${taskTitle} recognized`);
      for (const [fw, cell] of byFw) {
        assert.equal(cell.stateType, type, `${taskTitle}/${fw} custom dispatch`);
      }
    }
  } finally {
    await run.world.dispose();
  }
});

test("034-US4-10: document tasks NEVER consult the mapping (kitty work-package, both configs)", async () => {
  for (const worldName of ["034-matrix-default", "034-matrix-custom"]) {
    const world = await buildWorld(worldName);
    try {
      const engine = attachEngine(world, createSyncEngine, { keyProvider: world.keyProvider });
      const plan = await engine.buildSyncPlan({ repositoryRoot: world.repositoryRoot });
      const doc = plan.entries.find((e) => e.frameworkId === "spec-kitty");
      assert.ok(doc, "the work-package document is planned");
      for (const forbidden of ["completion-derived", "status-class", "status-vocabulary", "status-line-unrecognized"]) {
        assert.ok(
          !doc.reasons.some((r) => r.startsWith(forbidden)),
          `${worldName}: document cell carries no ${forbidden} label — saw ${JSON.stringify(doc.reasons)}`,
        );
      }
      await engine.applySyncPlan(plan, {
        applyFlag: true,
        confirmationKey: world.config.confirmationKey,
        acceptLowConfidence: plan.lowConfidencePresent,
      });
      const store = await readCheckpointStore(world);
      const cp = store?.checkpoints[doc.taskUuid];
      assert.ok(cp, "document checkpoint landed");
      assert.equal(cp.completionState, undefined, "documents write no completionState (lane authority, C3/FR-018)");
      assert.equal(cp.checked, undefined, "the ✅ title places nothing");
    } finally {
      await world.dispose();
    }
  }
});

test("034-US4-9 cross-config: the derived VOCABULARY (labels) is identical under default and custom configuration", async () => {  const a = await runMatrix("034-matrix-default");
  const b = await runMatrix("034-matrix-custom");
  try {
    for (const taskTitle of [...HEADING_TASKS, "Checked own box"]) {
      const fa = a.cells.get(taskTitle)!;
      const fb = b.cells.get(taskTitle)!;
      for (const fw of [...fa.keys()]) {
        assert.deepEqual(fb.get(fw)?.labels, fa.get(fw)?.labels, `${taskTitle}/${fw} labels stable across configurations`);
      }
    }
  } finally {
    await a.world.dispose();
    await b.world.dispose();
  }
});

// T021 (Amendment 4 single-path rule): recognition lives ONLY in `src/parsing/completion.ts`
// and resolution ONLY in `src/engine/completion.ts` — no adapter may grow a local status
// grammar or read the mapping. Source-level check over every built-in adapter row.
test("034-T021 single-path rule: no adapter carries a status grammar or mapping read", async () => {
  const { readdirSync, readFileSync } = await import("node:fs");
  const { join } = await import("node:path");
  const adapterDir = join(process.cwd(), "src", "discovery", "adapters");
  const FORBIDDEN = [/Status[ \t]*:/u, /statusValue/u, /statusMapping/u, /completionSignal/u, /\u2705/u];
  for (const file of readdirSync(adapterDir).filter((f) => f.endsWith(".ts"))) {
    const source = readFileSync(join(adapterDir, file), "utf8");
    for (const pattern of FORBIDDEN) {
      assert.ok(!pattern.test(source), `src/discovery/adapters/${file} must not carry status recognition (${pattern.source})`);
    }
  }
});
