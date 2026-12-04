/**
 * Feature 030 (T028 [US3]) — the class transition to zero-carrier, end to end
 * (US3 AC5, clarification Q2, contracts C17.4.2/C17.5; quickstart Scenario 4
 * `multi-carrier-reclass-zero`):
 *
 * Delete BOTH competing carriers out-of-band, then a release authorizes ONE retry
 * cycle. The cycle observes proven absence through the identity ladder (the same
 * proof machinery that recorded the set), appends `reclassified-zero-carrier`
 * (idempotency-keyed `${intentId}|${runId}`), and creates NOTHING (C17.5.1). From
 * that run the report escalates and accounts the row under 029's ZERO-carrier rules
 * (class from the NEWEST snapshot — C17.5.2); the row body stays recorded history
 * (V4). A subsequent `intent-release` follows 029 rules — a create becomes possible
 * ONLY under 029's absence-proof-guarded path with a FRESH trigger.
 *
 * Hermetic (constitution VI): fake-port world via the shared harness.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import type { Plan } from "task-linear-sync/domain";
import type { GateRequest } from "task-linear-sync/gates";
import type { ApplyResult, CreateIssueInput, IssueView } from "task-linear-sync/ports";
import type { CreateIntent } from "task-linear-sync/state";
import { listIntentsByTask } from "task-linear-sync/state";
import { isKindedTrailEntry } from "../../src/domain/run-records.js";
import { evaluateConditions, loadReportArtifact } from "task-linear-sync/ci";
import { attachmentUrlFor, attachEngine, buildWorld, callsMark, callsOf, type EngineWorld } from "../helpers/engine-harness.js";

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

async function applyOnce(w: EngineWorld): Promise<ApplyResult> {
  const engine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
  const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
  return engine.applySyncPlan(plan, passingGates(w, plan));
}

function seedIdentityCarrier(w: EngineWorld, url: string, taskUuid: string, n: number): IssueView {
  const issueId = SEED_ID(n);
  const view: IssueView = {
    id: issueId,
    key: `ACME-${n}`,
    teamKey: "TEAM-A",
    projectId: "proj-alpha",
    title: K,
    description: "Imported copy carrying the durable identity attachment.\n",
    stateType: "todo",
    updatedAt: "2026-01-01T00:00:01.000Z",
    archived: false,
  };
  w.fake.world.issues.set(issueId, view);
  const attachmentId = `att-t030-carrier-${n}`;
  w.fake.world.attachments.set(attachmentId, {
    id: attachmentId,
    issueId,
    url,
    title: "task-linear-sync sync state",
    metadata: { taskUuid },
  });
  const carriers = w.fake.world.byUrl.get(url) ?? new Set<string>();
  carriers.add(issueId);
  w.fake.world.byUrl.set(url, carriers);
  const perIssue = w.fake.world.perIssue.get(issueId) ?? [];
  perIssue.push(attId(n));
  w.fake.world.perIssue.set(issueId, perIssue);
  return view;
}
const attId = (n: number): string => `att-t030-carrier-${n}`;

function deleteCarrier(w: EngineWorld, url: string, n: number): void {
  w.fake.world.issues.delete(SEED_ID(n));
  w.fake.world.byUrl.get(url)?.delete(SEED_ID(n));
  w.fake.world.attachments.delete(attId(n));
  w.fake.world.perIssue.delete(SEED_ID(n));
}

function trailKinds(row: CreateIntent): string[] {
  return (row.trail ?? []).map((e) => (isKindedTrailEntry(e) ? e.kind : "re-observation"));
}
const createsIn = (w: EngineWorld, mark: number): number => callsOf(w, "createIssue", mark).length;

interface Drive {
  w: EngineWorld;
  uuid: string;
  intentId: string;
  canonicalUrl: string;
  firstBlock: NonNullable<CreateIntent["containment"]>;
}

async function driveToContainment(): Promise<Drive> {
  const w = await buildWorld("seeded-multi-carrier-containment");
  await applyOnce(w);
  const engine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
  const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
  const uuid = plan.entries[0]!.taskUuid;
  const canonicalUrl = attachmentUrlFor(w, uuid);
  seedIdentityCarrier(w, canonicalUrl, uuid, 5);
  seedIdentityCarrier(w, canonicalUrl, uuid, 6);
  await engine.applySyncPlan(plan, passingGates(w, plan));
  const rows = await listIntentsByTask(w.state, uuid);
  const contained = rows.find((r) => r.resolution === "permanently-contained" && r.ambiguityClass === "multi-carrier");
  assert.ok(contained?.containment !== undefined, "precondition: run 2 contained the row with structured evidence");
  return { w, uuid, intentId: contained!.intentId, canonicalUrl, firstBlock: contained!.containment! };
}

test("multi-carrier-reclass-zero — both carriers deleted ⇒ proven absence, reclassified-zero-carrier, ZERO creates in the observing cycle (AC5, Q2, C17.5)", async () => {
  const d = await driveToContainment();
  const w = d.w;
  try {
    await releaseContainedIntent(w.deps, { intentId: d.intentId }, { actor: "operator:030-test" });
    deleteCarrier(w, d.canonicalUrl, 5);
    deleteCarrier(w, d.canonicalUrl, 6);

    const mark = callsMark(w);
    const run = await applyOnce(w);
    assert.equal(createsIn(w, mark), 0, "the observing cycle creates NOTHING (C17.5.1)");

    const row = (await listIntentsByTask(w.state, d.uuid)).find((r) => r.intentId === d.intentId)!;
    const kinds = trailKinds(row);
    assert.ok(kinds.includes("uncontained") && kinds.includes("release-consumed"), "release honored: one authorized cycle");
    assert.ok(kinds.includes("reclassified-zero-carrier"), `proven absence ⇒ class transition, trail: ${kinds.join(",")}`);
    const entry = (row.trail ?? []).find((e) => isKindedTrailEntry(e) && e.kind === "reclassified-zero-carrier");
    assert.ok(entry !== undefined);
    assert.equal(entry.runId, run.runId, "the authorized retry cycle that observed the absence");
    assert.equal(entry.idempotencyKey, `${d.intentId}|${run.runId}`, "replay-safe pairing key (C17.5.1)");
    assert.deepEqual([...entry.evidence.absentCarrierKeys], ["ACME-5", "ACME-6"], "the recorded carrier keys proven absent");
    assert.ok(Array.isArray(entry.evidence.collisionTitles), "collision titles snapshot present (§3 — plan-side observation discipline, §2)");
    assert.equal(entry.evidence.currentTitle, K, "the row's current derived title at the observation");

    // V4 — the row body stays recorded history; the class of record lives in the newest
    // snapshot; the first containment is never re-pointed (V3).
    assert.equal(row.ambiguityClass, "multi-carrier", "V4 — recorded class stays history");
    assert.equal(row.resolution, "permanently-contained", "the observing cycle re-contains — it does not launch a create lifecycle");
    assert.deepEqual(row.containment, d.firstBlock, "V3 — the first containment is frozen history");

    // The run report escalates under 029's ZERO-carrier clause/accounting (C17.5.2).
    const report = JSON.parse(readFileSync(join(w.state.paths.reports, run.runId, "report.json"), "utf8")) as {
      containments?: { count: number; byClass: Record<string, number>; entries: { intentId: string; class: string; remediation: string[]; carriers?: unknown; conflictingTitles?: string[] }[] };
    };
    const esc = report.containments?.entries.find((e) => e.intentId === d.intentId);
    assert.ok(esc !== undefined);
    assert.equal(esc!.class, "zero-carrier", "class of record from the NEWEST snapshot (C17.5.2)");
    assert.equal(esc!.carriers, undefined, "zero-carrier escalation carries no carrier set (V1)");
    assert.deepEqual(esc!.remediation, ["source-title-fix", "intent-release"], "029's TWO exits now govern (Q2)");
    assert.deepEqual(report.containments!.byClass, { "zero-carrier": 1 }, "accounted under zero-carrier");

    // CI over the SAME artifact: condition (d) — 029's zero-carrier condition — counts it.
    const parsed = loadReportArtifact(join(w.state.paths.reports, run.runId, "report.json"));
    assert.equal(parsed.containedZeroCarrier, 1, "029 accounting picks up the reclassified row");
    const evaluation = evaluateConditions(parsed, {
      failOnUnmapped: false,
      unmappedThreshold: 0,
      failOnConflicts: false,
      failOnDrift: false,
      driftThreshold: 0,
      failOnContained: true,
      containedThreshold: 0,
      protectedBranches: [],
      targetBranch: null,
    });
    assert.deepEqual(evaluation.triggered, [{ condition: "contained-zero-carrier", count: 1 }], "(d) governs; (e) no longer applies");
  } finally {
    await w.dispose();
  }
});

test("multi-carrier-reclass-zero — a later create is possible ONLY under 029's guarded path with a FRESH trigger (C17.5.2)", async () => {
  const d = await driveToContainment();
  const w = d.w;
  try {
    await releaseContainedIntent(w.deps, { intentId: d.intentId }, { actor: "operator:030-test" });
    deleteCarrier(w, d.canonicalUrl, 5);
    deleteCarrier(w, d.canonicalUrl, 6);
    await applyOnce(w); // the observing cycle: reclassified + recontained

    // Unchanged run after reclassification: the row is contained again — ZERO creates,
    // no re-probe (029 frozen posture).
    const markIdle = callsMark(w);
    await applyOnce(w);
    assert.equal(createsIn(w, markIdle), 0, "the multi-carrier lineage can never shortcut into a create");
    assert.equal(
      callsOf(w, "findIssuesByAttachmentUrl", markIdle).filter((c) => String(c.args[0] ?? "") === d.canonicalUrl).length,
      0,
      "zero probes attributable outside an authorized cycle",
    );

    // A FRESH 029 release + the absence-proof-guarded path ⇒ exactly ONE create lands.
    await releaseContainedIntent(w.deps, { intentId: d.intentId }, { actor: "operator:030-fresh" });
    const markRun = callsMark(w);
    await applyOnce(w);
    const ok = callsOf(w, "createIssue", markRun).filter(
      (c) => c.ok && String((c.args[0] as CreateIssueInput).title ?? "").includes("Contain the colliding ledger"),
    );
    assert.equal(ok.length, 1, "029's guarded re-dispatch lands — the ONLY path to a create (C17.5.2)");

    const row = (await listIntentsByTask(w.state, d.uuid)).find((r) => r.intentId === d.intentId)!;
    const kinds = trailKinds(row);
    assert.ok(kinds.includes("retry-cycle-landed"), "the fresh-trigger cycle lands through the 029 vocabulary");
    assert.equal(row.ambiguityClass, "multi-carrier", "V4 — the lineage stays recorded history even after landing");
  } finally {
    await w.dispose();
  }
});
