/**
 * T016 [US2] — seeded dual carriers: classify multi-carrier and CONTAIN (feature 030
 * spec US2 AC4, contract C16.3.2, quickstart Scenario 3 "two pre-existing issues, one
 * title → contain, no winner, no third").
 *
 * Drive (`seeded-multi-carrier-containment`): run 1 takes the scripted single create
 * failure (nothing lands) leaving a re-resolvable ambiguous row with zero carriers.
 * Before run 2 the project gains TWO issues sharing the task's canonical title OUTSIDE
 * the engine (imported pre-engine copies, seeded after the plan is frozen so the plan
 * lane cannot pair either one). The gated apply must:
 *   - classify the row multi-carrier and contain it (existing vocabulary),
 *   - issue ZERO creates for the title (no third carrier — asserted on `fake.world.issues`
 *     via canonical titles, and on the request log),
 *   - issue ZERO updates (and zero identity writes) against either carrier — no winner
 *     is picked, the gate never repairs, it only refuses to add to the mess.
 *
 * Hermetic (constitution VI). Titles prefixed `seeded-multi-carrier-containment —`.
 */
import { test } from "node:test";
import assert from "node:assert/strict";

import type { Plan } from "task-linear-sync/domain";
import type { GateRequest } from "task-linear-sync/gates";
import type { ApplyResult, CreateIssueInput, IssueView, LinearPort } from "task-linear-sync/ports";
import { listIntentsByTask } from "task-linear-sync/state";
import { normalizeTitle } from "task-linear-sync/matching";

import { attachEngine, buildWorld, callsMark, callsOf, type EngineWorld } from "../helpers/engine-harness.js";
import { createSyncEngine } from "../../src/engine/create.js";

const K = "sync-demo: Contain the colliding ledger";
const SEED_ID = (n: number): string => `ac000000-0000-4000-8000-0000000003${n}`;

const gates = (w: EngineWorld, plan: Plan): GateRequest => ({
  applyFlag: true,
  confirmationKey: w.config.confirmationKey,
  acceptLowConfidence: plan.lowConfidencePresent,
});

async function applyOnce(w: EngineWorld, port?: LinearPort): Promise<ApplyResult> {
  const engine =
    port === undefined
      ? attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider })
      : createSyncEngine({ ...w.deps, port }, { keyProvider: w.keyProvider });
  const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
  return engine.applySyncPlan(plan, gates(w, plan));
}

function seedCarrier(w: EngineWorld, n: number, description: string): IssueView {
  const view: IssueView = {
    id: SEED_ID(n),
    key: `ACME-${n}`,
    teamKey: "TEAM-A",
    projectId: "proj-alpha",
    title: K,
    description,
    stateType: "todo",
    updatedAt: "2026-01-01T00:00:01.000Z",
    archived: false,
  };
  w.fake.world.issues.set(view.id, view);
  return view;
}

const canonicalCount = (w: EngineWorld): number => {
  const k = normalizeTitle(K);
  return [...w.fake.world.issues.values()].filter((i) => normalizeTitle(i.title) === k).length;
};

const okCreates = (w: EngineWorld, mark: number): number =>
  callsOf(w, "createIssue", mark).filter((c) => c.ok && String((c.args[0] as CreateIssueInput).title ?? "").includes("Contain the colliding ledger")).length;

const touchedCarriers = (w: EngineWorld, mark: number): string[] =>
  callsOf(w, "updateIssue", mark)
    .filter((c) => [SEED_ID(5), SEED_ID(6)].includes(String(c.args[0])))
    .map((c) => String(c.args[0]));

test("seeded-multi-carrier-containment — two imported carriers, one title: multi-carrier containment, zero creates, zero updates, no winner (AC4, C16.3.2)", async () => {
  const w = await buildWorld("seeded-multi-carrier-containment");
  try {
    // Run 1: the scripted create failure leaves the row re-resolvable with zero carriers.
    await applyOnce(w);
    const uuid = (await buildPlanOnce(w)).entries[0]!.taskUuid;
    const rows1 = await listIntentsByTask(w.state, uuid);
    assert.equal(rows1[0]?.status, "indeterminate", "precondition: run 1 recorded the ambiguity");
    assert.equal(rows1[0]?.ambiguityClass, "zero-carrier");
    assert.equal(canonicalCount(w), 0, "precondition: nothing exists for the title yet");

    // The project gains two same-canonical-title carriers OUTSIDE the engine, AFTER the
    // plan froze (pre-engine imports the plan lane never saw).
    const engine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
    const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    const before5 = seedCarrier(w, 5, "Imported copy one — predates engine management of the project.\n");
    const before6 = seedCarrier(w, 6, "Imported copy two — the imported-collision twin.\n");
    const mark2 = callsMark(w);
    await engine.applySyncPlan(plan, gates(w, plan));

    // AC4: multi-carrier classification + containment through existing vocabularies.
    const rows2 = await listIntentsByTask(w.state, uuid);
    const parent = rows2.find((r) => r.intentId === rows1[0]!.intentId)!;
    assert.equal(parent.ambiguityClass, "multi-carrier", "the row is classified multi-carrier");
    assert.ok(
      parent.resolution === "permanently-contained",
      `the row is CONTAINED via the existing containment vocabulary, got ${String(parent.resolution)}`,
    );
    // AC4: zero new creates for the title — no third carrier, at tracker level.
    assert.equal(okCreates(w, mark2), 0, "zero createIssue for the title (request log)");
    assert.equal(canonicalCount(w), 2, "at most the two imported carriers exist — never a third");
    // AC4: zero updates to either carrier — no winner picked.
    assert.deepEqual(touchedCarriers(w, mark2), [], "zero updateIssue calls touch either carrier");
    assert.deepEqual(w.fake.world.issues.get(SEED_ID(5)), before5, "carrier one is byte-identical");
    assert.deepEqual(w.fake.world.issues.get(SEED_ID(6)), before6, "carrier two is byte-identical");
    const attached = callsOf(w, "upsertAttachmentByUrl", mark2).filter(
      (c) => String((c.args[0] as { issueId?: string }).issueId ?? "") === SEED_ID(5) || String((c.args[0] as { issueId?: string }).issueId ?? "") === SEED_ID(6),
    );
    assert.equal(attached.length, 0, "neither carrier is picked as a winner — no identity stamp lands on either");
  } finally {
    await w.dispose();
  }
});

test("seeded-multi-carrier-containment — containment persists: later runs stay zero-request against the contained row (FR-014 posture)", async () => {
  const w = await buildWorld("seeded-multi-carrier-containment");
  try {
    await applyOnce(w);
    const uuid = (await buildPlanOnce(w)).entries[0]!.taskUuid;

    const engine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
    const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    seedCarrier(w, 5, "Imported copy one.\n");
    seedCarrier(w, 6, "Imported copy two.\n");
    await engine.applySyncPlan(plan, gates(w, plan));

    for (const run of [3, 4]) {
      w.clock.advanceMs(1000);
      const mark = callsMark(w);
      await applyOnce(w);
      assert.equal(callsOf(w, "createIssue", mark).length, 0, `run ${run}: zero creates attributable to the contained row`);
      assert.equal(canonicalCount(w), 2, `run ${run}: still exactly the two imported carriers — never a third (C16.3.2)`);
    }
    const rows = await listIntentsByTask(w.state, uuid);
    assert.equal(rows[0]?.ambiguityClass, "multi-carrier", "the recorded class persists (containment never lifts)");
  } finally {
    await w.dispose();
  }
});

async function buildPlanOnce(w: EngineWorld): Promise<Plan> {
  const engine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
  return engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
}
