/**
 * Feature 030 (T026 [US3]) — the evidence-change exit end to end (US3 AC2, quickstart
 * Scenario 4 `multi-carrier-evidence-change`, contract C17.3/C17.4):
 *
 * Drive: run 1 takes the scripted create failure (re-resolvable row); then TWO
 * identity-confirmed carriers (canonical attachment URL — the same proof machinery that
 * re-resolves the set) share the task's canonical title; run 2 contains the row
 * multi-carrier WITH structured evidence (C17.1.1). Renaming the colliding side in the
 * SPEC then un-contains on the next gated apply (trail `uncontained`, trigger
 * `evidence-change`) and the resolution-only retry yields, per C17.4.2 EXHAUSTIVELY:
 *  - variant A (one carrier deleted out-of-band): exactly one carrier ⇒ ADOPT and land
 *    (trail `retry-cycle-landed`, row lands on the carrier identity, clause gone);
 *  - variant B (both carriers stand): still ≥2 ⇒ re-contain LOUDLY (trail
 *    `retry-cycle-recontained` with a FRESH snapshot naming the CURRENT carriers).
 *
 * Both variants: ZERO `issueCreate` dispatches for the title (the pipeline owns no
 * dispatch, C17.4.1) and no engine title auto-fix anywhere — the spec bytes are
 * untouched (FR-011).
 *
 * Hermetic (constitution VI): fake-port world via the shared harness.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import type { Plan } from "task-linear-sync/domain";
import type { GateRequest } from "task-linear-sync/gates";
import type { ApplyResult, IssueView } from "task-linear-sync/ports";
import type { CreateIntent } from "task-linear-sync/state";
import { listIntentsByTask } from "task-linear-sync/state";
import { isKindedTrailEntry } from "../../src/domain/run-records.js";
import { attachmentUrlFor, attachEngine, buildWorld, callsMark, callsOf, type EngineWorld } from "../helpers/engine-harness.js";

import { createSyncEngine } from "../../src/engine/create.js";

const K = "sync-demo: Contain the colliding ledger";
const RENAMED = "sync-demo: Quietly index the ledger";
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

/** Seed one identity-confirmed carrier (canonical attachment URL, cell-3 idiom) titled
 *  exactly the task's canonical title — the imported-duplicate shape. */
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
  perIssue.push(attachmentId);
  w.fake.world.perIssue.set(issueId, perIssue);
  return view;
}

function deleteCarrier(w: EngineWorld, url: string, n: number): void {
  const issueId = SEED_ID(n);
  w.fake.world.issues.delete(issueId);
  const carriers = w.fake.world.byUrl.get(url);
  carriers?.delete(issueId);
  const attId = `att-t030-carrier-${n}`;
  w.fake.world.attachments.delete(attId);
  w.fake.world.perIssue.delete(issueId);
}

function trailKinds(row: CreateIntent): string[] {
  return (row.trail ?? []).map((e) => (isKindedTrailEntry(e) ? e.kind : "re-observation"));
}

interface Drive {
  w: EngineWorld;
  uuid: string;
  intentId: string;
  canonicalUrl: string;
  editTasks(fn: (source: string) => string): void;
}

/** Run 1 (scripted failure) ⇒ re-resolvable row; seed TWO identity carriers under the
 *  frozen plan; run 2 ⇒ multi-carrier containment with structured evidence. */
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
  assert.ok(contained !== undefined, "precondition: run 2 contained the row multi-carrier");
  assert.ok(contained!.containment?.carriers !== undefined, "precondition: the containment carries structured carriers (C17.1.1)");
  return {
    w,
    uuid,
    intentId: contained!.intentId,
    canonicalUrl,
    editTasks(fn) {
      const path = join(w.repositoryRoot, "specs/sync-demo/tasks.md");
      const before = readFileSync(path, "utf8");
      const after = fn(before);
      assert.notEqual(after, before, "the test edit actually changes the spec source");
      writeFileSync(path, after);
    },
  };
}

/** ZERO create dispatches of ANY title in the window — single-task world, request-log
 *  verifiable (C17.4.1/C17.4.3). */
const createsIn = (w: EngineWorld, mark: number): number => callsOf(w, "createIssue", mark).length;

test("multi-carrier-evidence-change — rename + one carrier gone ⇒ un-contains via evidence-change, the retry ADOPTS and lands (1 carrier, AC2, C17.4.2)", async () => {
  const d = await driveToContainment();
  const w = d.w;
  try {
    d.editTasks((s) => s.replace("Contain the colliding ledger", "Quietly index the ledger"));
    deleteCarrier(w, d.canonicalUrl, 6); // exactly one carrier remains

    const mark = callsMark(w);
    const run = await applyOnce(w);

    const row = await listIntentsByTask(w.state, d.uuid);
    const landed = row.find((r) => r.intentId === d.intentId)!;
    const kinds = trailKinds(landed);
    assert.ok(kinds.includes("uncontained"), `the trigger un-contained the row, trail: ${kinds.join(",")}`);
    const un = (landed.trail ?? []).find((e) => isKindedTrailEntry(e) && e.kind === "uncontained");
    assert.equal((un as { trigger?: string }).trigger, "evidence-change", "the rename is an evidence change (C17.3.1)");
    assert.ok(kinds.includes("retry-cycle-landed"), `exactly one carrier ⇒ adopt and land, trail: ${kinds.join(",")}`);
    assert.equal(landed.resolution, "reconciled-by-adoption", "the row lands on the surviving carrier identity");
    assert.equal(landed.taskUuid, d.uuid, "row identity unchanged — no new row, no spawn");

    assert.equal(createsIn(w, mark), 0, "ZERO create dispatches — the retry owns no dispatch (C17.4.1)");
    const surviving = w.fake.world.issues.get(SEED_ID(5));
    assert.ok(surviving !== undefined, "the surviving carrier is adopted, never deleted or replaced");
    assert.equal(
      [...w.fake.world.issues.values()].filter((i) => i.title === K).length,
      1,
      "no third carrier appears — never a create, never a guess",
    );
    assert.equal(
      readFileSync(join(w.repositoryRoot, "specs/sync-demo/tasks.md"), "utf8").includes(RENAMED),
      true,
      "the OPERATOR rename stands — the engine auto-fixes no titles (FR-011)",
    );

    assert.notEqual(run.status, "refused");
    const report = JSON.parse(readFileSync(join(w.state.paths.reports, run.runId, "report.json"), "utf8")) as {
      containments?: { count: number };
      reconciliations?: { entries: { mode: string; intentId: string; issueId: string }[] };
    };
    assert.equal(report.containments, undefined, "the clause is GONE once the row lands (absent-when-empty)");
    const rec = report.reconciliations?.entries.find((e) => e.intentId === d.intentId);
    assert.equal(rec?.mode, "carrier-adopted", "landing rides the existing reconciliation vocabulary");
    assert.equal(rec?.issueId, SEED_ID(5), "the surviving carrier is the landing identity");
  } finally {
    await w.dispose();
  }
});

test("multi-carrier-evidence-change — rename with both carriers standing ⇒ re-contain LOUDLY with a FRESH snapshot (AC2, C17.4.2)", async () => {
  const d = await driveToContainment();
  const w = d.w;
  try {
    d.editTasks((s) => s.replace("Contain the colliding ledger", "Quietly index the ledger"));

    const mark = callsMark(w);
    const run = await applyOnce(w);
    assert.equal(run.status, "degraded", "re-containment keeps the run honestly degraded (⇒ exit 9)");

    const rows = await listIntentsByTask(w.state, d.uuid);
    const row = rows.find((r) => r.intentId === d.intentId)!;
    const kinds = trailKinds(row);
    assert.ok(kinds.includes("uncontained"), "the trigger un-contained the row");
    assert.ok(kinds.includes("retry-cycle-recontained"), `still ≥2 carriers ⇒ re-contain, trail: ${kinds.join(",")}`);
    const re = (row.trail ?? []).find((e) => isKindedTrailEntry(e) && e.kind === "retry-cycle-recontained") as {
      evidence?: { class?: string; carriers?: { issueKey: string }[] };
    } | undefined;
    assert.ok(re?.evidence !== undefined, "the recontainment carries a FRESH evidence snapshot");
    assert.equal(re!.evidence!.class, "multi-carrier");
    assert.deepEqual(re!.evidence!.carriers!.map((c) => c.issueKey), ["ACME-5", "ACME-6"], "the fresh snapshot names the CURRENT carriers");
    assert.equal(row.resolution, "permanently-contained", "re-contained — frozen again, one cycle per trigger (C17.4.4)");

    assert.equal(createsIn(w, mark), 0, "ZERO create dispatches in the authorized cycle");

    const report = JSON.parse(readFileSync(join(w.state.paths.reports, run.runId, "report.json"), "utf8")) as {
      containments?: { entries: { intentId: string; carriers?: { issueKey: string }[]; remediation: string[] }[] };
    };
    const entry = report.containments?.entries.find((e) => e.intentId === d.intentId);
    assert.ok(entry !== undefined, "escalation persists (loudly)");
    assert.deepEqual(entry!.carriers!.map((c) => c.issueKey), ["ACME-5", "ACME-6"], "projection names the CURRENT carriers (newest snapshot, C18.2.2)");
    assert.deepEqual(entry!.remediation, ["source-title-fix", "intent-release"]);
  } finally {
    await w.dispose();
  }
});
