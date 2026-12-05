/**
 * T015 [US2] — the spawned intent over a live ambiguous row (feature 030 C16.2.3,
 * spec US2 AC3): a spawned intent (027 lineage, `spawnedFromIntentId`) whose target
 * canonical title HAS a carrier while the original ambiguous row still exists must be
 * BLOCKED by the same shared gate and follow ordinary classification — the request log
 * shows zero creates for the blocked title (C16.3.3).
 *
 * Drive (`spawned-intent-over-live-row`): run 1 takes the scripted single create failure
 * (nothing lands) leaving the ambiguous row live. Before run 2 a carrier for the SAME
 * canonical title arrives outside the engine — identity-blind, so the 027 absence probe
 * (a canonical-URL lookup) still reads zero and the guarded re-dispatch would mint a
 * spawned intent and create over the live row. Post-gate the dispatch passes the SAME
 * gate function: blocked ⇒ ordinary classification (one carrier ⇒ adopt; more ⇒
 * multi-carrier containment), the spawn lineage never lands a create.
 *
 * Hermetic (constitution VI). Titles prefixed `spawned-intent-over-live-row —`.
 */
import { test } from "node:test";
import assert from "node:assert/strict";

import type { Plan } from "task-linear-sync/domain";
import type { GateRequest } from "task-linear-sync/gates";
import type { ApplyResult, CreateIssueInput, IssueView, LinearPort } from "task-linear-sync/ports";
import { listIntentsByTask } from "task-linear-sync/state";
import { normalizeTitle } from "task-linear-sync/matching";

import { attachEngine, attachmentUrlFor, buildWorld, callsMark, callsOf, type EngineWorld } from "../helpers/engine-harness.js";
import { createSyncEngine } from "../../src/engine/create.js";

const K = "sync-demo: Spawn the phantom carrier";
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

function seedCarrier(w: EngineWorld, n: number): IssueView {
  const view: IssueView = {
    id: SEED_ID(n),
    key: `ACME-${n}`,
    teamKey: "TEAM-A",
    projectId: "proj-alpha",
    title: K,
    description: "Imported copy — identity-blind, created outside the engine.\n",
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
  callsOf(w, "createIssue", mark).filter((c) => c.ok && String((c.args[0] as CreateIssueInput).title ?? "").includes("Spawn the phantom carrier")).length;

test("spawned-intent-over-live-row — one carrier + live row: the spawn never creates; the row adopts and the spawn lineage stays silent (C16.2.3, AC3)", async () => {
  const w = await buildWorld("spawned-intent-over-live-row");
  try {
    await applyOnce(w);
    const uuid = (await buildPlanOnce(w)).entries[0]!.taskUuid;
    const rows1 = await listIntentsByTask(w.state, uuid);
    assert.equal(rows1[0]?.status, "indeterminate", "precondition: the original ambiguous row is live");
    assert.equal(rows1[0]?.resolution, "re-resolvable");

    // Run 2: one carrier appears for the canonical title AFTER the plan froze.
    const engine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
    const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    seedCarrier(w, 5);
    const mark2 = callsMark(w);
    await engine.applySyncPlan(plan, gates(w, plan));

    // C16.3.3: request log — zero creates for the blocked title, spawned leg included.
    assert.equal(okCreates(w, mark2), 0, "zero createIssue for the canonical title while a carrier exists (C16.2.3)");
    const rows2 = await listIntentsByTask(w.state, uuid);
    assert.ok(
      rows2.every((r) => !(r.spawnedFromIntentId !== undefined && r.status === "confirmed-created")),
      "no spawned-lineage intent lands a create over the live row (the second claimer routes to classification)",
    );
    const parent = rows2.find((r) => r.intentId === rows1[0]!.intentId)!;
    assert.ok(
      parent.resolution === "reconciled-by-adoption" || parent.resolution === "permanently-contained",
      `the blocked dispatch follows ordinary classification (adopt/contain), got ${String(parent.resolution)}`,
    );
    assert.equal(canonicalCount(w), 1, "at most one issue per canonical title (C16.3.1)");
    if (parent.resolution === "reconciled-by-adoption") {
      const stamped = [...w.fake.world.attachments.values()].some((a) => a.issueId === SEED_ID(5) && a.url === attachmentUrlFor(w, uuid));
      assert.ok(stamped, "exactly one observed carrier ⇒ ADOPT (C16.1.3) — the row lands on it");
    }

    // Later runs: still one carrier, zero creates.
    for (const run of [3, 4]) {
      w.clock.advanceMs(1000);
      const mark = callsMark(w);
      await applyOnce(w);
      assert.equal(okCreates(w, mark), 0, `run ${run}: zero creates`);
      assert.equal(canonicalCount(w), 1, `run ${run}: still one carrier`);
    }
  } finally {
    await w.dispose();
  }
});

test("spawned-intent-over-live-row — two carriers + live row: contain through the existing vocabulary; no spawn row is ever minted", async () => {
  const w = await buildWorld("spawned-intent-over-live-row");
  try {
    await applyOnce(w);
    const uuid = (await buildPlanOnce(w)).entries[0]!.taskUuid;
    const rows1 = await listIntentsByTask(w.state, uuid);

    const engine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
    const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    const before5 = seedCarrier(w, 5);
    const before6 = seedCarrier(w, 6);
    const mark2 = callsMark(w);
    await engine.applySyncPlan(plan, gates(w, plan));

    assert.equal(okCreates(w, mark2), 0, "zero creates for the title with ≥2 observed carriers");
    const rows2 = await listIntentsByTask(w.state, uuid);
    assert.equal(rows2.length, 1, "the gated block precedes the spawn write: no second lineage row is minted while a carrier exists");
    const parent = rows2.find((r) => r.intentId === rows1[0]!.intentId)!;
    assert.equal(parent.ambiguityClass, "multi-carrier", "≥2 carriers ⇒ multi-carrier classification (C16.1.3)");
    assert.equal(parent.resolution, "permanently-contained", "…and permanent containment through the EXISTING vocabulary (C17 posture stands)");
    assert.deepEqual(w.fake.world.issues.get(SEED_ID(5)), before5, "no winner picked: carrier one untouched");
    assert.deepEqual(w.fake.world.issues.get(SEED_ID(6)), before6, "no winner picked: carrier two untouched");
    assert.equal(canonicalCount(w), 2, "the mess is contained, never grown (C16.3.2)");

    w.clock.advanceMs(1000);
    const mark3 = callsMark(w);
    await applyOnce(w);
    assert.equal(callsOf(w, "createIssue", mark3).length, 0, "the contained row stays zero-request on later runs (FR-014)");
  } finally {
    await w.dispose();
  }
});

async function buildPlanOnce(w: EngineWorld): Promise<Plan> {
  const engine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
  return engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
}
