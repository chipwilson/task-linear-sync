/**
 * T023 [P] [US2] — checkmark-free title presentation end to end (spec US2 scenarios
 * 1–4; contracts/title-marker-presentation.md C1–C4). World `034-title-presentation`.
 *
 *  - US2-1 / C2.3: a marker-complete heading CREATES with the marker-free title AND
 *    its class's mapped state from birth — no follow-up rename cell.
 *  - US2-4 / C1.5: a mid-title glyph is presented verbatim.
 *  - US2-2 / C2.4: the pre-fix shape (checkpoint + issue carrying the `✅` title in
 *    Backlog) yields exactly ONE update cell whose `changedFields` carry BOTH
 *    `"title"` and `"state"` — a state move never drops the title channel — through
 *    the SAME durable pair (C4.2: no orphan, no duplicate).
 *  - US2-3 / C2.1: after the convergence apply the checkpoint stores the marker-free
 *    `title`/`baseTitle` atomically and the next run is zero cells.
 *  - C3 render-side byte fidelity: every repository task line keeps its `✅` byte —
 *    the strip never touches render input.
 *  - C1.4: the 031 rollup qualifier appends AFTER the strip — the qualified sibling
 *    presents `Release items (tasks)` (not `Release items ✅ (tasks)`).
 *
 * Hermetic: fake world, temp state dir, injected clock, zero real Linear calls.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { loadConfig } from "task-linear-sync/config";
import { parseTaskFile } from "task-linear-sync/parsing";
import type { TaskFileAdapter } from "task-linear-sync/parsing";
import { builtInAdapters } from "task-linear-sync/discovery";
import type { Checkpoint, Plan } from "task-linear-sync/domain";
import type { CreateIssueInput } from "task-linear-sync/ports";

import {
  attachEngine,
  buildWorld,
  callsOf,
  readCheckpointStore,
  seedCheckpoints,
  type EngineWorld,
} from "../helpers/engine-harness.js";
import { createSyncEngine } from "../../src/engine/create.js";

const SPEC_KIT = builtInAdapters["spec-kit"] as unknown as TaskFileAdapter;
const CONFIG = loadConfig({});

const ROOT_REL = join("specs", "021-title", "tasks.md");
const ROLL_ROOT_REL = join(".kiro", "specs", "021-roll", "tasks.md");
const ROLL_NOTES_REL = join(".kiro", "specs", "021-roll", "notes", "tasks.md");

function gates(world: EngineWorld, plan: Plan) {
  return { applyFlag: true, confirmationKey: world.config.confirmationKey, acceptLowConfidence: plan.lowConfidencePresent };
}

function tasksOf(world: EngineWorld, rel: string) {
  const content = readFileSync(join(world.repositoryRoot, rel), "utf8");
  return parseTaskFile(rel.split("\\").join("/"), content, SPEC_KIT, CONFIG).file.tasks;
}

function entryFor(plan: Plan, tasks: ReturnType<typeof tasksOf>, id: string) {
  const task = tasks.find((t) => t.localTaskId === id);
  assert.ok(task, `task ${id} parses`);
  const entry = plan.entries.find((e) => e.taskUuid === task.stableUuid);
  assert.ok(entry, `plan entry for ${id}`);
  return { task, entry };
}

function rollupEntries(plan: Plan, world: EngineWorld) {
  // The two structural (kiro) rollups; the spec-kit lane never yields rollups and the
  // preset prefix keeps the collision unambiguous.
  const rollups = plan.entries.filter((e) => (e.desiredTitle ?? "").startsWith("021-roll: Release items"));
  assert.equal(rollups.length, 2, `both rollups planned — saw ${rollups.length}`);
  void world;
  return rollups;
}

test("034-US2-1/4 + C1.4 + C3: creates present clean titles, mid-title glyphs survive, rollups qualify AFTER the strip, repo bytes keep the marker", async () => {
  const w = await buildWorld("034-title-presentation");
  try {
    const engine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
    const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    const root = tasksOf(w, ROOT_REL);

    const t1 = entryFor(plan, root, "T001").entry;
    assert.equal(t1.decision, "create", "T001 creates");
    assert.ok((t1.desiredTitle ?? "").includes("Marker ship"), "title span present");
    assert.ok(!(t1.desiredTitle ?? "").includes("✅"), `presented title is marker-free — saw ${t1.desiredTitle}`);

    const t2 = entryFor(plan, root, "T002").entry;
    assert.ok(
      (t2.desiredTitle ?? "").includes("✅ is not a valid prefix here"),
      `mid-title glyph survives verbatim (US2-4) — saw ${t2.desiredTitle}`,
    );

    // C1.4 — strip THEN qualifier: the qualified sibling (root file, ascending order)
    // presents `Release items (tasks)`; the first file presents the plain clean title.
    // The collision lives on the STRUCTURAL (cc-sdd/kiro) lane — rollups exist only
    // for `structuralHeadings` adapters (031). Since 036 the shipped `suppress`
    // default never dispatches container entries at all, so this world opts into the
    // `"issues"` escape hatch (contract C3: the pre-036 lane byte-for-byte) — the
    // dispatch-level proof below only exists where rollups reach the tracker.
    const rollups = rollupEntries(plan, w);
    const titles = rollups.map((e) => e.desiredTitle).sort();
    assert.deepEqual(titles, ["021-roll: Release items", "021-roll: Release items (tasks)"], "strip precedes the 031 qualifier");
    for (const r of rollups) assert.ok(!(r.desiredTitle ?? "").includes("✅"), `rollup clean — saw ${r.desiredTitle}`);

    const mark = w.calls.length;
    const applied = await engine.applySyncPlan(plan, gates(w, plan));
    assert.equal(applied.status, "applied");

    const inputs = callsOf(w, "createIssue", mark).map((r) => r.args[0] as CreateIssueInput);
    const bySpan = (span: string) => inputs.filter((i) => i.title.includes(span));
    assert.equal(bySpan("Marker ship").length, 1, "T001 dispatched once");
    assert.ok(!bySpan("Marker ship")[0]!.title.includes("✅"), "the DISPATCHED title is marker-free");
    assert.equal(bySpan("Marker ship")[0]!.stateType, "completed", "…and lands in Done from birth (no rename follow-up)");
    assert.equal(bySpan("is not a valid prefix")[0]!.title.includes("✅ is not a valid prefix"), true, "T002 glyph dispatched verbatim");
    assert.equal(bySpan("021-roll: Release items").length, 2, "both rollups dispatched");
    assert.ok(bySpan("021-roll: Release items").every((i) => !i.title.includes("✅")), "rollups dispatched clean");

    // C3 — render-side byte fidelity: after a full apply every authored `✅` byte survives.
    const rootText = readFileSync(join(w.repositoryRoot, ROOT_REL), "utf8");
    const rollRootText = readFileSync(join(w.repositoryRoot, ROLL_ROOT_REL), "utf8");
    const rollNotesText = readFileSync(join(w.repositoryRoot, ROLL_NOTES_REL), "utf8");
    assert.ok(rootText.includes("Marker ship ✅") && rootText.includes("Ship the report ✅"), "task lines keep the marker");
    assert.ok(rollRootText.includes("Release items ✅") && rollNotesText.includes("Release items ✅"), "rollup headings keep the marker");

    // US2-1 second half: a stable run is zero cells — the clean title converged at birth.
    const plan2 = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    assert.equal(entryFor(plan2, root, "T001").entry.decision, "no-change", "no follow-up rename cell");
  } finally {
    await w.dispose();
  }
});

test("034-US2-2/3 + C2/C4: the pre-fix stranded shape converges in ONE title+state cell through the same pair", async () => {
  const w = await buildWorld("034-title-presentation");
  try {
    const engine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
    const plan1 = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    assert.equal((await engine.applySyncPlan(plan1, gates(w, plan1))).status, "applied");
    const root = tasksOf(w, ROOT_REL);
    const { task: t3 } = entryFor(plan1, root, "T003");

    // Revert to the pre-fix shape: issue presents the marker title in Backlog and the
    // checkpoint recorded it that way (checked false, no completionState — the 034
    // fields simply did not exist). Hashes/pairing stay untouched.
    const store = await readCheckpointStore(w);
    assert.ok(store, "checkpoint store landed");
    const cp = store.checkpoints[t3.stableUuid] as Checkpoint;
    const issueId = cp.issueId;
    const seeded: Checkpoint = {
      ...cp,
      title: `${cp.title} ✅`,
      baseTitle: `${cp.baseTitle ?? cp.title} ✅`,
      checked: false,
      issueStateType: "backlog",
      completionState: undefined,
    };
    await seedCheckpoints(w, { ...store.checkpoints, [t3.stableUuid]: seeded });
    const issue = w.fake.world.issues.get(issueId);
    assert.ok(issue, "the paired issue exists");
    Object.assign(issue, { title: `${(issue as { title: string }).title} ✅`, stateType: "backlog" });

    // Plan: ONE update cell carrying BOTH channels (C2.4) through the SAME pair (C4.2).
    const plan2 = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    const entry2 = entryFor(plan2, root, "T003").entry;
    assert.equal(entry2.decision, "update", "the marker drift surfaces as an update");
    assert.equal(entry2.match?.issueId, issueId, "the durable pair survives the title drift (C4.2 — no orphan)");
    assert.ok(entry2.changedFields.includes("title"), `title channel — saw ${JSON.stringify(entry2.changedFields)}`);
    assert.ok(entry2.changedFields.includes("state"), `state channel — saw ${JSON.stringify(entry2.changedFields)}`);
    assert.ok(!(entry2.desiredTitle ?? "").includes("✅"), `the NEW desired title is clean — saw ${entry2.desiredTitle}`);

    const mark = w.calls.length;
    const applied = await engine.applySyncPlan(plan2, gates(w, plan2));
    assert.equal(applied.status, "applied");
    const updates = callsOf(w, "updateIssue", mark).filter((r) => (r.args[0] as string) === issueId);
    assert.equal(updates.length, 1, "exactly ONE update dispatch for the rename+move");
    const patch = updates[0]!.args[1] as { title?: string; stateTypeId?: string };
    assert.ok(patch.title !== undefined && !patch.title.includes("✅"), `patch title clean — saw ${patch.title}`);
    assert.ok(patch.stateTypeId !== undefined, "the same patch carries the state move");
    assert.equal(callsOf(w, "createIssue", mark).length, 0, "no duplicate create through the rename (C4.2)");

    const landed = w.fake.world.issues.get(issueId) as { title: string; stateType: string };
    assert.ok(!landed.title.includes("✅") && landed.title.includes("Ship the report"), "issue renamed clean");
    assert.equal(landed.stateType, "completed", "…and moved to Done in the SAME apply");

    // C2.1 — atomic checkpoint convergence.
    const store2 = await readCheckpointStore(w);
    const cp2 = store2?.checkpoints[t3.stableUuid] as Checkpoint;
    assert.ok(!cp2.title.includes("✅") && !String(cp2.baseTitle).includes("✅"), "title/baseTitle stored marker-free");
    assert.equal(cp2.completionState, "Done", "the record stores the resolved state NAME");
    assert.equal(cp2.checked, true, "the §4 completion write landed");

    // US2-3 — the next run is zero cells (SC-004).
    const plan3 = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    assert.equal(entryFor(plan3, root, "T003").entry.decision, "no-change", "one-cell convergence");
    const mark3 = w.calls.length;
    await engine.applySyncPlan(plan3, gates(w, plan3));
    assert.equal(callsOf(w, "updateIssue", mark3).length, 0, "no flip-flop");
  } finally {
    await w.dispose();
  }
});
