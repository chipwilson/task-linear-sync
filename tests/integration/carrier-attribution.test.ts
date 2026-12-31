/**
 * T039 [US1] (feature 032 AMENDMENT 2026-12-30) — carrier attribution at the
 * dispatch-gate carrier-uniqueness check (contracts/run-report-accepted-create-losses.md
 * C3.7, research R12/R13, quickstart Scenario 8).
 *
 * Choreography (the seeded-multi-carrier pattern): run 1 scripts ONE failure per task,
 * leaving two re-resolvable indeterminate rows. Run 2's plan freezes FIRST; the project
 * then gains TWO same-canonical-title carriers for task 1.2 OUTSIDE the engine. Run 2's
 * gated pass then:
 *
 *   (a) duplicate storm: 1.1 (emitted first) re-dispatches with an ALIASED acceptance
 *       response — the server returns carrier ACME-5's identity (a duplicate-registration
 *       fault injection, the harm the attribution names) → the run legitimately receipts
 *       ACME-5 THIS run; 1.2's gate observes ACME-5 + ACME-6 and contains, stamping
 *       ACME-5 `receipted: true` (CURRENT-run receipt, R12) and ACME-6 `receipted: false`;
 *       the report carries the `duplicateCarriers` breakdown (count 2, receiptedCount 1)
 *       — the legal breakdown-only projection; the markdown names both attributions.
 *   (b) external-only: nothing aliased → EVERY evidence carrier `receipted: false`, the
 *       breakdown reads `receiptedCount: 0`, and the carriers are never written (C3.2).
 *   (c) untouched lane (`carrier-attribution-clean`): no multi-carrier observation → NO
 *       `acceptedCreateLosses` key at all (ABSENT-not-empty, FR-015).
 *
 * Hermetic (constitution VI): fake worlds, injected clock, placeholder identities.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import type { Plan } from "task-linear-sync/domain";
import type { GateRequest } from "task-linear-sync/gates";
import type { CreateIssueInput, IssueView, LinearPort } from "task-linear-sync/ports";
import { listAllReceipts, listIntentsByTask } from "task-linear-sync/state";

import { attachEngine, buildWorld, callsMark, callsOf, type EngineWorld } from "../helpers/engine-harness.js";
import { createSyncEngine } from "../../src/engine/create.js";

const K_COLLIDE = "sync-demo: Attribute the colliding ledger";
const SEED_ID = (n: number): string => `ac000000-0000-4000-8000-0000000003${n}`;

const gates = (w: EngineWorld, plan: Plan): GateRequest => ({
  applyFlag: true,
  confirmationKey: w.config.confirmationKey,
  acceptLowConfidence: plan.lowConfidencePresent,
});

function seedCarrier(w: EngineWorld, n: number): IssueView {
  const view: IssueView = {
    id: SEED_ID(n),
    key: `ACME-${String(n)}`,
    teamKey: "TEAM-A",
    projectId: "proj-alpha",
    title: K_COLLIDE,
    description: `Imported copy ${n === 5 ? "one" : "two"} — ${n === 5 ? "predates engine management of the project." : "the imported-collision twin."}\n`,
    stateType: "todo",
    updatedAt: "2026-01-01T00:00:01.000Z",
    archived: false,
  };
  w.fake.world.issues.set(view.id, view);
  return view;
}

function entryByTitle(plan: Plan, needle: string): Plan["entries"][number] {
  const e = plan.entries.find((x) => (x.desiredTitle ?? "").includes(needle));
  assert.ok(e, `plan carries a task whose desired title contains '${needle}'`);
  return e;
}

function reportDocs(w: EngineWorld, runId: string): { json: Record<string, unknown>; md: string } {
  const dir = join(w.state.paths.reports, runId);
  return {
    json: JSON.parse(readFileSync(join(dir, "report.json"), "utf8")) as Record<string, unknown>,
    md: readFileSync(join(dir, "report.md"), "utf8"),
  };
}

/** Run 1 on a fresh world: both creates take their one scripted failure. */
async function applyOncePlain(w: EngineWorld): Promise<void> {
  const engine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
  const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
  await engine.applySyncPlan(plan, gates(w, plan));
}

test("carrier-attribution — receipted duplicate: an aliased acceptance matches a CURRENT-run receipt ⇒ receipted:true in the snapshot + breakdown-only projection (C3.7, R12/R13)", async () => {
  const w = await buildWorld("carrier-attribution");
  try {
    await applyOncePlain(w);

    // The run-2 plan freezes FIRST (the plan lane can never pair the imports), THEN the
    // carriers appear OUTSIDE the engine, then the gated apply observes them.
    const planEngine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
    const plan = await planEngine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    const collide = entryByTitle(plan, "Attribute the colliding ledger");
    seedCarrier(w, 5);
    seedCarrier(w, 6);
    w.clock.advanceMs(60_000);

    // Run 2 with the duplicate-storm injection: 1.1's re-dispatch is accepted ONTO
    // carrier one's identity — the run legitimately receipts SEED_ID(5) THIS run.
    let aliased = false;
    const base = w.port;
    const port: LinearPort = {
      ...base,
      async createIssue(input: CreateIssueInput) {
        if (!aliased && String(input.title).includes("Wire intake harness")) {
          aliased = true;
          return { ...w.fake.world.issues.get(SEED_ID(5))! };
        }
        return base.createIssue(input);
      },
    };
    const engine = createSyncEngine({ ...w.deps, port }, { keyProvider: w.keyProvider });
    const run = await engine.applySyncPlan(plan, gates(w, plan));
    assert.equal(aliased, true, "the storm injection dispatched — 1.1 re-dispatched in run 2");
    assert.equal(
      run.status,
      "degraded",
      "the contained 1.2 keeps the run honestly degraded (030) — the breakdown adds no degradation (C3.7.5)",
    );

    // (a1) the durable snapshot carries the derived attribution on every evidence carrier.
    const rows = await listIntentsByTask(w.state, collide.taskUuid);
    const carriers = rows.map((r) => r.containment?.carriers ?? []).flat();
    assert.equal(carriers.length, 2, "the multi-carrier snapshot stored both gate-observed carriers");
    assert.deepEqual(
      carriers.map((c) => ({ issueKey: c.issueKey, receipted: c.receipted })),
      [
        { issueKey: "ACME-5", receipted: true },
        { issueKey: "ACME-6", receipted: false },
      ],
      "the CURRENT-run-receipted carrier is attributed true, the external carrier false (sorted by issueKey)",
    );

    // (a2) the receipt that made it so: one row, THIS run, issueId = carrier one.
    const receipts = (await listAllReceipts(w.state)).filter((r) => r.issueId === SEED_ID(5));
    assert.equal(receipts.length, 1, "the aliased acceptance is receipted exactly once");
    assert.equal(receipts[0]!.runId, run.runId, "the matching receipt belongs to the SAME run (R12 CURRENT-run join)");

    // (a3) the breakdown rides the SAME projection — the legal breakdown-only shape.
    const docs = reportDocs(w, run.runId);
    const projection = docs.json["acceptedCreateLosses"] as {
      count: number;
      unverifiedCount: number;
      duplicateCarriers?: { count: number; receiptedCount: number; entries: { taskUuid: string; carriers: unknown[] }[] };
    };
    assert.equal(projection.count, 0, "no loss pairing is claimed");
    assert.equal(projection.unverifiedCount, 0);
    assert.ok(projection.duplicateCarriers, "the breakdown rides the same projection (R13)");
    assert.equal(projection.duplicateCarriers.count, 2);
    assert.equal(projection.duplicateCarriers.receiptedCount, 1);
    assert.deepEqual(projection.duplicateCarriers.entries.map((e) => e.taskUuid), [collide.taskUuid]);

    // (a4) the markdown names both attributions verbatim (C3.7.4).
    assert.match(docs.md, /created by this run — dispatch-path responsibility/);
    assert.match(docs.md, /external or predates this run — reported as-is, never repaired/);
  } finally {
    await w.dispose();
  }
});

test("carrier-attribution — external-only multi-carrier: every carrier receipted:false, receiptedCount 0, zero writes against the carriers (C3.2 frozen)", async () => {
  const w = await buildWorld("carrier-attribution");
  try {
    await applyOncePlain(w);
    const planEngine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
    const plan = await planEngine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    const collide = entryByTitle(plan, "Attribute the colliding ledger");
    seedCarrier(w, 5);
    seedCarrier(w, 6);
    w.clock.advanceMs(60_000);

    const engine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
    const mark = callsMark(w);
    const run = await engine.applySyncPlan(plan, gates(w, plan));
    assert.equal(run.status, "degraded");

    const rows = await listIntentsByTask(w.state, collide.taskUuid);
    const carriers = rows.map((r) => r.containment?.carriers ?? []).flat();
    assert.equal(carriers.length, 2);
    assert.deepEqual(
      carriers.map((c) => ({ issueKey: c.issueKey, receipted: c.receipted })),
      [
        { issueKey: "ACME-5", receipted: false },
        { issueKey: "ACME-6", receipted: false },
      ],
      "no CURRENT-run receipt matches ⇒ both external (honest default)",
    );

    const docs = reportDocs(w, run.runId);
    const projection = docs.json["acceptedCreateLosses"] as { duplicateCarriers?: { receiptedCount: number } };
    assert.equal(projection.duplicateCarriers?.receiptedCount, 0, "the breakdown says so: zero receipted");

    // NEVER repaired, NEVER touched: no third carrier, zero writes against either.
    const createsForTitle = callsOf(w, "createIssue", mark).filter(
      (c) => String((c.args[0] as CreateIssueInput).title ?? "").includes("Attribute the colliding ledger"),
    );
    assert.equal(createsForTitle.length, 0, "the gate never adds a third carrier");
    const touched = callsOf(w, "updateIssue", mark).filter((c) => [SEED_ID(5), SEED_ID(6)].includes(String(c.args[0])));
    assert.deepEqual(touched, [], "attribution is a read-only join — the carriers stay byte-identical");
  } finally {
    await w.dispose();
  }
});

test("carrier-attribution — untouched lane observes no multi-carrier identity ⇒ NO acceptedCreateLosses key at all (FR-015, R13 presence rule)", async () => {
  const w = await buildWorld("carrier-attribution-clean");
  try {
    const engine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
    const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    const run = await engine.applySyncPlan(plan, gates(w, plan));
    assert.equal(run.status, "applied", "both creates land — nothing contained, nothing lost");

    const docs = reportDocs(w, run.runId);
    assert.ok(!("acceptedCreateLosses" in docs.json), "no observation ⇒ the projection is ABSENT, never empty");
    assert.doesNotMatch(docs.md, /Accepted-Create Losses/);
  } finally {
    await w.dispose();
  }
});
