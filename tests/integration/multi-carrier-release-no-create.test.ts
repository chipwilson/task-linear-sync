/**
 * Feature 030 (T027 [US3]) — the operator release end to end (US3 AC3/AC4, SC-005,
 * quickstart Scenario 4 `multi-carrier-release-no-create` / `multi-carrier-release-adopts`;
 * contract C17.2.3/C17.4):
 *
 *  - `intent-release` with NO spec edit ⇒ exactly ONE retry cycle: ZERO create
 *    dispatches for the row (the pipeline owns no dispatch, C17.4.1); carriers still
 *    compete ⇒ `retry-cycle-recontained`; the projection still names both carriers;
 *    the grant is consumed and NEVER self-renews — a second unchanged run is silent on
 *    the ledger (C17.4.4/C17.4.3);
 *  - variant `multi-carrier-release-adopts`: one competing issue deleted out-of-band ⇒
 *    the authorized retry adjudicates the recorded set, finds EXACTLY ONE carrier
 *    standing, and ADOPTS it — the only landing shape, never a create;
 *  - an un-honored release (apply refused at the gates) stays PENDING for the next
 *    gated apply — honored exactly once, never twice (029 semantics reused verbatim).
 *
 * Drive follows the T016 idiom (two same-title imported carriers seeded under the
 * frozen plan). Before the release-authorized run the carriers are renamed OUT OF BAND
 * (tracker-side) — the shape where the recorded collision no longer occupies the plan
 * lane, so the row's create-lane trigger check (C17.4, wired before the frozen
 * short-circuit) is what governs the row. The recorded carrier titles still match the
 * dispatched title, so evidence-change stays suppressed (C17.3.1 compares the RECORDED
 * set): the release is the one and only trigger that can lift this row.
 *
 * Hermetic (constitution VI): fake-port world via the shared harness.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import type { Plan } from "task-linear-sync/domain";
import type { GateRequest } from "task-linear-sync/gates";
import type { ApplyResult, IssueView } from "task-linear-sync/ports";
import type { CreateIntent } from "task-linear-sync/state";
import { listIntentsByTask } from "task-linear-sync/state";
import { isKindedTrailEntry } from "../../src/domain/run-records.js";
import { attachEngine, buildWorld, callsMark, callsOf, type EngineWorld } from "../helpers/engine-harness.js";

import { createSyncEngine } from "../../src/engine/create.js";
import { releaseContainedIntent } from "../../src/engine/release.js";

const K = "sync-demo: Contain the colliding ledger";
const SEED_ID = (n: number): string => `ac000000-0000-4000-8000-0000000003${n}`;

function passingGates(world: EngineWorld, plan: Plan): GateRequest {
  return {
    applyFlag: true,
    confirmationKey: world.config.confirmationKey,
    acceptLowConfidence: plan.lowConfidencePresent,
    planReference: plan.planId,
  };
}

async function applyOnce(w: EngineWorld, options: { badKey?: boolean } = {}): Promise<ApplyResult> {
  const engine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
  const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
  const gates = passingGates(w, plan);
  return engine.applySyncPlan(plan, options.badKey === true ? { ...gates, confirmationKey: "WRONG-KEY" } : gates);
}

function seedTitleCarrier(w: EngineWorld, n: number): IssueView {
  const issueId = SEED_ID(n);
  const view: IssueView = {
    id: issueId,
    key: `ACME-${n}`,
    teamKey: "TEAM-A",
    projectId: "proj-alpha",
    title: K,
    description: "Imported copy — predates engine management of the project.\n",
    stateType: "todo",
    updatedAt: "2026-01-01T00:00:01.000Z",
    archived: false,
  };
  w.fake.world.issues.set(issueId, view);
  return view;
}

function deleteCarrier(w: EngineWorld, n: number): void {
  w.fake.world.issues.delete(SEED_ID(n));
}

/** Out-of-band tracker-side rename: the competing issues move away from the canonical
 *  title outside the engine (the plan lane stops seeing a candidate for the task; the
 *  RECORDED evidence still names the original collision). */
function renameCarrierOnTracker(w: EngineWorld, n: number): void {
  const issue = w.fake.world.issues.get(SEED_ID(n))!;
  w.fake.world.issues.set(SEED_ID(n), { ...issue, title: `Zorbath imported relic ${String(n)}` });
}

function kinded(row: CreateIntent) {
  return (row.trail ?? []).filter(isKindedTrailEntry);
}
function trailKinds(row: CreateIntent): string[] {
  return (row.trail ?? []).map((e) => (isKindedTrailEntry(e) ? e.kind : "re-observation"));
}

interface Drive {
  w: EngineWorld;
  uuid: string;
  intentId: string;
}

async function driveToContainment(): Promise<Drive> {
  const w = await buildWorld("seeded-multi-carrier-containment");
  await applyOnce(w);
  const engine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
  const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
  const uuid = plan.entries[0]!.taskUuid;
  seedTitleCarrier(w, 5);
  seedTitleCarrier(w, 6);
  await engine.applySyncPlan(plan, passingGates(w, plan));
  const rows = await listIntentsByTask(w.state, uuid);
  const contained = rows.find((r) => r.resolution === "permanently-contained" && r.ambiguityClass === "multi-carrier");
  assert.ok(contained !== undefined, "precondition: run 2 contained the row multi-carrier");
  return { w, uuid, intentId: contained!.intentId };
}

const createsIn = (w: EngineWorld, mark: number): number => callsOf(w, "createIssue", mark).length;
const touchedCarriers = (w: EngineWorld, mark: number): number =>
  callsOf(w, "updateIssue", mark).filter((c) => [SEED_ID(5), SEED_ID(6)].includes(String(c.args[0]))).length;

test("multi-carrier-release-no-create — release alone: ONE retry, ZERO creates, retry-cycle-recontained, grant consumed, never self-renewing (AC3/AC4, SC-005)", async () => {
  const d = await driveToContainment();
  const w = d.w;
  try {
    const release = await releaseContainedIntent(w.deps, { intentId: d.intentId }, { actor: "operator:030-test" });
    renameCarrierOnTracker(w, 5);
    renameCarrierOnTracker(w, 6); // the collision vacates the plan lane — the create-lane trigger governs

    const mark3 = callsMark(w);
    const run3 = await applyOnce(w);
    assert.notEqual(run3.status, "refused");
    assert.equal(createsIn(w, mark3), 0, "the release-retry issues ZERO create dispatches (C17.4.1)");

    let rows = await listIntentsByTask(w.state, d.uuid);
    let row = rows.find((r) => r.intentId === d.intentId)!;
    const kinds = trailKinds(row);
    assert.ok(kinds.includes("uncontained"), `the pending release un-contains on the gated apply, trail: ${kinds.join(",")}`);
    assert.ok(kinds.includes("release-consumed"), "the grant is consumed in the same atomic write (C12.3.2)");
    assert.ok(kinds.includes("retry-cycle-recontained"), `carriers still compete ⇒ recontained, trail: ${kinds.join(",")}`);
    const consumed = kinded(row).find((e) => e.kind === "release-consumed") as { idempotencyKey: string } | undefined;
    assert.equal(consumed?.idempotencyKey, release.releaseKey, "consumed entry pairs the EXACT granted key");
    assert.equal(row.resolution, "permanently-contained", "recontained — the release grants ONE cycle, never a state");

    const report = JSON.parse(readFileSync(join(w.state.paths.reports, run3.runId, "report.json"), "utf8")) as {
      containments?: { entries: { intentId: string; carriers?: { issueKey: string }[] }[] };
    };
    const entry = report.containments?.entries.find((e) => e.intentId === d.intentId);
    assert.deepEqual(entry?.carriers?.map((c) => c.issueKey), ["ACME-5", "ACME-6"], "the projection still names both carriers");

    // SECOND unchanged run: the grant never self-renews — trail-silent, request-silent
    // against the row's carriers (C17.4.4/C17.4.3: zero attributable requests outside
    // an authorized cycle).
    const trailBytes = JSON.stringify(row.trail);
    const mark4 = callsMark(w);
    await applyOnce(w);
    rows = await listIntentsByTask(w.state, d.uuid);
    row = rows.find((r) => r.intentId === d.intentId)!;
    assert.equal(JSON.stringify(row.trail), trailBytes, "nothing appends: the consumed grant does not re-authorize a cycle");
    assert.equal(createsIn(w, mark4), 0, "zero creates");
    assert.equal(touchedCarriers(w, mark4), 0, "zero updates against either carrier outside an authorized cycle");
  } finally {
    await w.dispose();
  }
});

test("multi-carrier-release-adopts — one carrier deleted out-of-band ⇒ the release-retry ADOPTS the single carrier, never a create (AC3 variant)", async () => {
  const d = await driveToContainment();
  const w = d.w;
  try {
    await releaseContainedIntent(w.deps, { intentId: d.intentId }, { actor: "operator:030-test" });
    renameCarrierOnTracker(w, 5);
    deleteCarrier(w, 6); // exactly one carrier remains (renamed out of band — the plan lane is clear)

    const mark = callsMark(w);
    const run = await applyOnce(w);
    assert.equal(createsIn(w, mark), 0, "the only landing shape is adoption — never a create");

    const rows = await listIntentsByTask(w.state, d.uuid);
    const row = rows.find((r) => r.intentId === d.intentId)!;
    const kinds = trailKinds(row);
    assert.ok(kinds.includes("uncontained") && kinds.includes("release-consumed"), "grant honored");
    assert.ok(kinds.includes("retry-cycle-landed"), `exactly one carrier ⇒ adopted and landed, trail: ${kinds.join(",")}`);
    assert.equal(row.resolution, "reconciled-by-adoption");

    const report = JSON.parse(readFileSync(join(w.state.paths.reports, run.runId, "report.json"), "utf8")) as {
      containments?: unknown;
      reconciliations?: { entries: { intentId: string; mode: string; issueId: string }[] };
    };
    assert.equal(report.containments, undefined, "clause gone once the row lands");
    assert.equal(report.reconciliations?.entries.find((e) => e.intentId === d.intentId)?.issueId, SEED_ID(5));
  } finally {
    await w.dispose();
  }
});

test("multi-carrier-release — an un-honored release survives an aborted apply and is honored EXACTLY ONCE (029 semantics reused)", async () => {
  const d = await driveToContainment();
  const w = d.w;
  try {
    await releaseContainedIntent(w.deps, { intentId: d.intentId }, { actor: "operator:030-test" });
    renameCarrierOnTracker(w, 5);
    renameCarrierOnTracker(w, 6); // keep the create lane free for the honoring runs

    const aborted = await applyOnce(w, { badKey: true });
    assert.equal(aborted.status, "refused", "gate refusal BEFORE dispatch ⇒ the grant stays pending");
    let row = (await listIntentsByTask(w.state, d.uuid)).find((r) => r.intentId === d.intentId)!;
    const kindsAfterAbort = trailKinds(row);
    assert.ok(kindsAfterAbort.includes("release-recorded"));
    assert.ok(!kindsAfterAbort.includes("release-consumed"), "the aborted run consumes nothing");

    w.clock.advanceMs(1000);
    await applyOnce(w);
    row = (await listIntentsByTask(w.state, d.uuid)).find((r) => r.intentId === d.intentId)!;
    const consumed = kinded(row).filter((e) => e.kind === "release-consumed");
    assert.equal(consumed.length, 1, "honored exactly once on the NEXT gated apply — never twice");

    w.clock.advanceMs(1000);
    await applyOnce(w);
    row = (await listIntentsByTask(w.state, d.uuid)).find((r) => r.intentId === d.intentId)!;
    assert.equal(kinded(row).filter((e) => e.kind === "release-consumed").length, 1, "and never re-honored (C12.3.2)");
  } finally {
    await w.dispose();
  }
});
