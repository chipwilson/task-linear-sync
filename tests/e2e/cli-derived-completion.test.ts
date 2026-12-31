/**
 * T028 [P] [US3] — e2e CLI honesty for derived completion (spec US3: moves and
 * renames are "visible in plan rows and post-apply reporting"; data-model §5;
 * contracts/derived-completion-state-ops.md). Over `runCli` in-process on fake-port
 * worlds:
 *
 *  - plan JSON rows carry `completion-derived:status|marker|criteria`,
 *    `status-class:<class>`, `status-vocabulary:config` (custom-mapping world), and
 *    `status-line-unrecognized` where applicable;
 *  - the post-apply JOURNAL (canonical-attachment history, the operator-visible
 *    event log) reads `status moved to <state> (class <class>)` for status-driven
 *    cells and `completion changed to done (derived: marker|criteria)` for derived
 *    completions (T030 wording), while renames keep the `title updated to '…'`
 *    wording with the MARKER-FREE title;
 *  - history event kind stays `checkbox-changed` (research R7 — no new kind).
 *
 * Hermetic (constitution VI): fake worlds, temp state, zero real Linear calls.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { ExitCode, runCli } from "../../src/cli/index.js";
import { loadConfig } from "task-linear-sync/config";
import { parseTaskFile } from "task-linear-sync/parsing";
import type { TaskFileAdapter } from "task-linear-sync/parsing";
import { builtInAdapters } from "task-linear-sync/discovery";

import { buildCliWorld, type CliWorld } from "../helpers/cli-harness.js";

const SPEC_KIT = builtInAdapters["spec-kit"] as unknown as TaskFileAdapter;
const CONFIG = loadConfig({});

const engineWorldDir = (name: string): string =>
  fileURLToPath(new URL(`../../../tests/fixtures/engine/worlds/${name}`, import.meta.url));

type PlanJson = {
  planId: string;
  entries: Array<{ taskUuid: string; desiredTitle?: string; decision: string; reasons: readonly string[] }>;
};

/** The newest stored plan (ids are content hashes — the LIVE plan is the one the
 *  preceding `plan` run returned; callers read `lastPlanId` after `plan()`). */
let lastPlanId = "";

/** Mid-flight configuration swap for the CLI lanes: `runCli` rebuilds deps per
 *  invocation, so the variant rides a `loadConfig` context override. */
function variantContext(w: CliWorld, mutate: (config: Record<string, unknown>) => void) {
  const variant = JSON.parse(JSON.stringify(w.config)) as Record<string, unknown>;
  mutate(variant);
  const ctx = w.createContext({ loadConfig: () => variant } as never);
  return ctx as { cliContext: Parameters<typeof runCli>[1]; stdout: string[]; stderr: string[] };
}

type CtxBundle = { cliContext: Parameters<typeof runCli>[1]; stdout: string[]; stderr: string[] };

async function plan(w: CliWorld, ctx?: CtxBundle): Promise<PlanJson> {
  const context = ctx ?? w.createContext();
  const { cliContext, stderr } = context;
  const plansDir = join(w.stateDir, "plans");
  const idsNow = (): string[] => (existsSync(plansDir) ? readdirSync(plansDir) : []).map((f) => f.replace(/\.json$/, ""));
  const before = new Set(idsNow());
  const planned = await runCli(["plan", w.repositoryRoot], cliContext);
  assert.equal(planned.exitCode, ExitCode.SUCCESS, stderr.join("\n"));
  const fresh = idsNow().filter((id) => !before.has(id));
  // A plan with bytes identical to an earlier run stores nothing new — the live id is
  // then the previous one (content-hash identity).
  assert.ok(fresh.length <= 1, `at most one fresh plan per run — saw ${fresh.length}`);
  lastPlanId = fresh[0] ?? lastPlanId;
  assert.notEqual(lastPlanId, "", "a plan has been built before applying");
  const doc = JSON.parse(readFileSync(join(w.stateDir, "plans", `${lastPlanId}.json`), "utf8")) as { plan: PlanJson };
  return doc.plan;
}

async function apply(w: CliWorld, command: "bootstrap" | "sync", planId: string, ctx?: CtxBundle): Promise<void> {
  const context = ctx ?? w.createContext();
  const { cliContext, stderr } = context;
  const outcome = await runCli(
    [command, w.repositoryRoot, "--plan", planId, "--apply", "--confirm", w.config.confirmationKey, "--accept-low-confidence"],
    cliContext,
  );
  assert.equal(outcome.exitCode, ExitCode.SUCCESS, stderr.join("\n"));
}

function rowBySpan(plan: PlanJson, span: string) {
  const row = plan.entries.find((e) => (e.desiredTitle ?? "").includes(span));
  assert.ok(row, `plan row for '${span}'`);
  return row;
}

/** The canonical-attachment sync metadata for a task (history is the operator journal). */
function historyOf(w: CliWorld, taskUuid: string): Array<{ kind: string; description: string; references?: string[] }> {
  for (const att of w.fake.world.attachments.values()) {
    if (!att.url.includes(taskUuid)) continue;
    const raw = att.metadata["__task-linear-sync"];
    if (typeof raw !== "string") continue;
    return (JSON.parse(raw) as { history: Array<{ kind: string; description: string; references?: string[] }> }).history;
  }
  return [];
}

function taskUuidOf(w: CliWorld, relPath: string, id: string): string {
  const content = readFileSync(join(w.repositoryRoot, relPath), "utf8");
  const task = parseTaskFile(relPath, content, SPEC_KIT, CONFIG).file.tasks.find((t) => t.localTaskId === id);
  assert.ok(task, `task ${id} parses`);
  return task.stableUuid;
}

function rewrite(w: CliWorld, relPath: string, edit: (content: string) => string): void {
  const file = join(w.repositoryRoot, relPath);
  writeFileSync(file, edit(readFileSync(file, "utf8")));
}

test("034-US3 e2e: plan JSON rows carry the full derived vocabulary (default + custom boards)", async () => {
  const w = await buildCliWorld(engineWorldDir("034-completion"));
  try {
    const plan1 = await plan(w);
    assert.ok(rowBySpan(plan1, "Marker ship").reasons.includes("completion-derived:marker"));
    assert.ok(rowBySpan(plan1, "Criteria all checked").reasons.includes("completion-derived:criteria"));
    assert.ok(rowBySpan(plan1, "Started beats marker").reasons.includes("completion-derived:status"));
    assert.ok(rowBySpan(plan1, "Started beats marker").reasons.includes("status-class:started"));
    assert.ok(rowBySpan(plan1, "Unrecognized word").reasons.includes("status-line-unrecognized"));
  } finally {
    await w.dispose();
  }
  const custom = await buildCliWorld(engineWorldDir("034-custom-mapping"));
  try {
    const plan1 = await plan(custom);
    const deployed = rowBySpan(plan1, "Config vocabulary decides");
    assert.ok(deployed.reasons.includes("status-vocabulary:config"), `config vocabulary label — saw ${JSON.stringify(deployed.reasons)}`);
    assert.ok(!deployed.reasons.includes("status-line-unrecognized"), "recognized through config — never unrecognized");
  } finally {
    await custom.dispose();
  }
});

test("034-US3 e2e: the post-apply journal names status moves, derived completions, and channel references honestly", async () => {
  const w = await buildCliWorld(engineWorldDir("034-completion"));
  const REL = "specs/001-alpha/tasks.md";
  try {
    const plan1 = await plan(w);
    void plan1;
    await apply(w, "bootstrap", lastPlanId);

    // (a) Status-driven BODY edit: the move RIDES the conflict-push patch — the
    // combined cell journals its primary (description) honestly and names the moved
    // state through the event references (`stateName:` rides the reference set).
    rewrite(w, REL, (x) => x.replace("- Status: 🔄 In Progress\n", "- Status: In Review\n"));
    const plan2 = await plan(w);
    assert.ok(
      rowBySpan(plan2, "Started beats marker").reasons.includes("completion:state-name:In Review"),
      "the plan row names the target state",
    );
    await apply(w, "sync", lastPlanId);
    const h8 = historyOf(w, taskUuidOf(w, REL, "T008"));
    const pushed = h8.find((ev) => ev.references?.includes("stateName:In Review") === true);
    assert.ok(pushed, "the landed event references name the moved state — saw " + JSON.stringify(h8));

    // (b) Derived completion in a PURE state cell: the marker lands on the fact-free
    //     plain heading (suffix pattern survives the engine's task-line decoration).
    rewrite(w, REL, (x) => x.replace(" Plain heading\n", " Plain heading ✅\n"));
    const plan3 = await plan(w);
    assert.ok(rowBySpan(plan3, "Plain heading").reasons.includes("completion-derived:marker"));
    await apply(w, "sync", lastPlanId);
    const h4 = historyOf(w, taskUuidOf(w, REL, "T004"));
    const derived = h4.find((ev) => ev.kind === "checkbox-changed");
    assert.ok(derived, "derived completion event present");
    assert.match(derived.description, /^completion changed to done \(derived: marker\)$/u, `journal wording — saw '${derived.description}'`);

    // (c) A PURE status move (retarget between applies, no body edit): the cell
    //     journals `status moved to <state> (class <class>)` (data-model §5).
    const retarget = variantContext(w, (c) => {
      const teams = c.teams as Record<string, Record<string, unknown>>;
      teams["TEAM-A"]!.statusMapping = { states: { started: "In Review" } };
    });
    const plan4 = await plan(w, retarget);
    const t14 = rowBySpan(plan4, "Checklist overridden");
    assert.equal(t14.decision, "update", "the retarget is a pure state cell");
    await apply(w, "sync", lastPlanId, retarget);
    const h14 = historyOf(w, taskUuidOf(w, REL, "T014"));
    const moved14 = h14.filter((ev) => ev.kind === "checkbox-changed").pop();
    assert.ok(moved14, "the status move journals");
    assert.match(moved14.description, /^status moved to In Review \(class started\)$/u, `journal wording — saw '${moved14.description}'`);

    // (d) A stable re-run adds no new movement events at all (idempotence).
    const before = historyOf(w, taskUuidOf(w, REL, "T004")).length;
    const plan5 = await plan(w, retarget);
    assert.equal(rowBySpan(plan5, "Plain heading").decision, "no-change", "stable");
    await apply(w, "sync", lastPlanId, retarget);
    assert.equal(historyOf(w, taskUuidOf(w, REL, "T004")).length, before, "a stable run writes no journal events");
  } finally {
    await w.dispose();
  }
});

test("034-US3 e2e: the pre-fix rename journals the marker-FREE title beside the state move", async () => {
  const w = await buildCliWorld(engineWorldDir("034-title-presentation"));
  try {
    await plan(w); // builds the live plan and records its id for the bootstrap apply
    await apply(w, "bootstrap", lastPlanId);

    // Revert T003 to the pre-fix shape through the harness seams (checkpoint + issue),
    // exactly as derived-title-rename.test.ts does at engine level.
    const { readCheckpointStore, seedCheckpoints } = await import("../helpers/engine-harness.js");
    const uuid = taskUuidOf(w, "specs/021-title/tasks.md", "T003");
    const store = await readCheckpointStore(w.world);
    assert.ok(store, "checkpoint store landed");
    const cp = store.checkpoints[uuid]!;
    await seedCheckpoints(w.world, {
      ...store.checkpoints,
      [uuid]: { ...cp, title: `${cp.title} ✅`, baseTitle: `${cp.baseTitle ?? cp.title} ✅`, checked: false, issueStateType: "backlog", completionState: undefined },
    });
    const issue = [...w.fake.world.issues.values()].find((i) => i.title.includes("Ship the report"));
    assert.ok(issue, "the paired issue exists");
    Object.assign(issue, { title: `${issue.title} ✅`, stateType: "backlog" });

    const plan2 = await plan(w);
    assert.ok(rowBySpan(plan2, "Ship the report").reasons.includes("title-changed"), "the rename is visible on the plan row");
    await apply(w, "sync", lastPlanId);
    const h3 = historyOf(w, uuid);
    const rename = h3.find((ev) => ev.kind === "title-updated");
    assert.ok(rename, "the rename journals");
    assert.ok(rename.description.includes("'") && !rename.description.includes("✅"), `marker-free journal title — saw '${rename.description}'`);
    assert.equal([...w.fake.world.issues.values()].find((i) => i.title.includes("Ship the report"))?.stateType, "completed", "…and the move landed in the same cell");
  } finally {
    await w.dispose();
  }
});
