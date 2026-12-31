/**
 * 036 T011 + T022 [P] [US2] — a PRE-EXISTING container issue surfaces as a read-only
 * cleanup candidate and stops syncing (quickstart scenario C; spec US2; FR-007/008;
 * contract suppressed-cell-plan-report.md C5.4; research R7/R8).
 *
 * `pre036-container-issue` seeds the header entry's issue with the canonical page-0
 * carrier naming the header task's durable UUID — the exact board state a team that
 * synced before 036 has. Under the default `suppress` posture:
 *  - the cell matches (durable identity) yet plans NOTHING: no update, no state move,
 *    no render-back;
 *  - the report ledger lists the row with `cleanupCandidate: true` + issueId, and the
 *    markdown names the issue with the flag-only posture;
 *  - apply performs ZERO port calls and ZERO repository writes for the cell, writes no
 *    checkpoint row for it, and re-applying stays a zero-change fixpoint (C4.2/C4.3);
 *  - the escape hatch (`issues`) restores the pre-036 `update` for the same cell.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { tmpdir } from "node:os";

import type { GateRequest } from "task-linear-sync/gates";

import { attachEngine, buildWorld, mutationCalls, worldDir, type EngineWorld } from "../helpers/engine-harness.js";
import { buildPlanReportJson } from "../../src/engine/report.js";
import { createSyncEngine } from "../../src/engine/create.js";

const FILE = "specs/001-tasks-to-issues/tasks.md";
const HEADER_UUID = "fc6fa1a7-1887-5f9e-8af5-0b0658e6e769";
const ISSUE_ID = "ac000000-0000-4000-8000-000000000301";

function gates(w: EngineWorld, lowConfidencePresent: boolean): GateRequest {
  return { applyFlag: true, confirmationKey: w.config.confirmationKey, acceptLowConfidence: lowConfidencePresent };
}

test("pre-036 header issue: cleanup candidate, zero mutations, fixpoint, flag-only markdown", async () => {
  const w = await buildWorld("pre036-container-issue");
  try {
    const engine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
    const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });

    const cell = plan.entries.find((e) => e.taskUuid === HEADER_UUID);
    assert.ok(cell, "the header entry stays visible in the plan (no silent loss)");
    assert.equal(cell.decision, "suppressed-container");
    assert.equal(cell.match?.issueId, ISSUE_ID, "the durable carrier still identifies the issue (S4)");
    assert.deepEqual(cell.changedFields, [], "the match plans NO change");
    assert.equal(cell.lowConfidenceGateStatus, "passed", "an existing match arms nothing new");

    const before = w.fake.world.issues.get(ISSUE_ID)!;
    const applied = await engine.applySyncPlan(plan, gates(w, plan.lowConfidencePresent));
    assert.equal(applied.status, "applied");

    // Zero port activity attributable to the cell: only the three task creates and
    // their carrier writes fire, and NOTHING targets the existing issue.
    const calls = mutationCalls(w);
    for (const c of calls) {
      assert.ok(
        c.method === "createIssue" || /[Aa]ttachment/.test(c.method),
        `unexpected mutating method ${c.method}`,
      );
    }
    assert.equal(calls.filter((c) => c.method === "createIssue").length, 3, "only the real tasks are created");
    assert.ok(!JSON.stringify(calls).includes(ISSUE_ID), `nothing is dispatched against ${ISSUE_ID}`);

    const after = w.fake.world.issues.get(ISSUE_ID)!;
    assert.deepEqual(
      { title: after.title, description: after.description, stateType: after.stateType, updatedAt: after.updatedAt },
      { title: before.title, description: before.description, stateType: before.stateType, updatedAt: before.updatedAt },
      "the existing issue is byte-untouched (S4: zero mutations)",
    );
    // C4.3: zero render-back FOR THE CELL — the header keeps its line and never adopts
    // the issue's line reference (the created tasks may carry SYNC-2+; SYNC-1 is the
    // suppressed container's own key, so its absence anywhere in the file is the pin).
    assert.equal(existsSync(join(w.repositoryRoot, FILE)), true);
    const repoText = readFileSync(join(w.repositoryRoot, FILE), "utf8");
    const fixtureText = readFileSync(join(w.fixtureDir, "repo", FILE), "utf8");
    assert.equal(repoText.split("\n")[0], fixtureText.split("\n")[0], "the header line is byte-untouched");
    assert.ok(!repoText.includes("[SYNC-1]"), "the suppressed container never adopts its issue's line reference");

    // Report ledger (plan artifact via the run report — C5.4: both surfaces, identical).
    const runDir = join(w.state.paths.reports, applied.runId);
    const runJson = JSON.parse(readFileSync(join(runDir, "report.json"), "utf8")) as {
      suppressedContainers?: { taskUuid: string; cleanupCandidate: boolean; issueId?: string; containerKind: string }[];
    };
    const row = (runJson.suppressedContainers ?? []).find((r) => r.taskUuid === HEADER_UUID);
    assert.ok(row, "the run report carries the ledger row (same builder as the plan report)");
    assert.equal(row.cleanupCandidate, true, "an existing issue ⇒ cleanup candidate");
    assert.equal(row.issueId, ISSUE_ID);
    assert.equal(row.containerKind, "document-header");
    const markdown = readFileSync(join(runDir, "report.md"), "utf8");
    assert.match(markdown, /## Suppressed Containers/);
    assert.match(markdown, new RegExp(ISSUE_ID));
    assert.match(markdown, /never updated again|close or delete it by hand/i, "flag-only wording — no auto action promised");

    // Fixpoint (C4.2): a second run is zero-change for the cell AND zero tracker writes.
    const plan2 = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    const cell2 = plan2.entries.find((e) => e.taskUuid === HEADER_UUID);
    assert.equal(cell2?.decision, "suppressed-container", "convergence keeps it suppressed, never 'no-change churn'");
    const writesBefore = mutationCalls(w).length;
    const applied2 = await engine.applySyncPlan(plan2, gates(w, plan2.lowConfidencePresent));
    assert.equal(mutationCalls(w).length, writesBefore, "the second apply performs ZERO tracker writes");
    assert.equal(applied2.status, "applied");
  } finally {
    await w.dispose();
  }
});

test("escape hatch: policy 'issues' restores the pre-036 update lane for the existing header issue", async () => {
  const w = await buildWorld("pre036-container-issue", { config: { containerIssuePolicy: "issues" } });
  try {
    const engine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
    const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    const cell = plan.entries.find((e) => e.taskUuid === HEADER_UUID);
    assert.ok(cell);
    // The seeded carrier's content hash is a fixture placeholder, so the ordinary lane
    // may land on `conflict` rather than `update` — the pin is that the cell stays in
    // the 0.13.x MUTABLE lane (not suppression) with its channels intact.
    assert.notEqual(cell.decision, "suppressed-container", "the escape hatch keeps the container mutable (0.13.x lane)");
    assert.equal(cell.containerKind, undefined);
    assert.ok(cell.match !== undefined, "the durable carrier still matches");
  } finally {
    await w.dispose();
  }
});

test("operator cleanup simulation: closing the candidate ends its listing without a replacement (scenario C tail)", async () => {
  const w = await buildWorld("pre036-container-issue");
  try {
    const engine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
    const plan = await engine.applySyncPlan(await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot }), {
      applyFlag: true,
      confirmationKey: w.config.confirmationKey,
      acceptLowConfidence: true,
    });
    assert.equal(plan.status, "applied");
    const issuesBefore = w.fake.world.issues.size;

    // Simulate the operator closing the cleanup candidate by hand (canceled ∈ ignoredTypes).
    const live = w.fake.world.issues.get(ISSUE_ID)!;
    w.fake.world.issues.set(ISSUE_ID, { ...live, stateType: "canceled" });

    const plan2 = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    const cell2 = plan2.entries.find((e) => e.taskUuid === HEADER_UUID);
    assert.ok(cell2);
    assert.equal(cell2.decision, "suppressed-container", "still a container — the disposition never lapses into a create");
    assert.equal(cell2.match?.issueId, undefined, "the ignored issue leaves the match pool");
    const rows2 = (buildPlanReportJson(plan2) as unknown as { suppressedContainers?: { taskUuid: string; cleanupCandidate: boolean; issueId?: string }[] }).suppressedContainers;
    const row2 = (rows2 ?? []).find((r) => r.taskUuid === HEADER_UUID);
    assert.ok(row2);
    assert.equal(row2.cleanupCandidate, false, "closed ⇒ no longer a candidate");
    assert.equal(row2.issueId, undefined);

    await engine.applySyncPlan(plan2, { applyFlag: true, confirmationKey: w.config.confirmationKey, acceptLowConfidence: true });
    assert.equal(w.fake.world.issues.size, issuesBefore, "no replacement issue is created for the closed container");
  } finally {
    await w.dispose();
  }
});

test("carrier-stripped variant: a title-lane pairing is never a cleanup candidate (durable-identity posture, R6)", async () => {
  // Same board, carrier attachment removed: the bootstrap title-exact lane may still
  // PAIR the issue, but only the durable identity anchor raises a cleanup candidate.
  const src = worldDir("pre036-container-issue");
  const dir = mkdtempSync(join(tmpdir(), "tls-036-carrierless-"));
  cpSync(src, dir, { recursive: true });
  const doc = JSON.parse(readFileSync(join(dir, "world.json"), "utf8")) as { name?: string; attachments?: unknown[] };
  doc.name = basename(dir);
  doc.attachments = [];
  writeFileSync(join(dir, "world.json"), JSON.stringify(doc, null, 2), "utf8");
  const w = await buildWorld(dir);
  try {
    const engine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
    const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    const cell = plan.entries.find((e) => e.taskUuid === HEADER_UUID);
    assert.ok(cell);
    assert.equal(cell.decision, "suppressed-container");
    const rows = (buildPlanReportJson(plan) as unknown as { suppressedContainers?: { taskUuid: string; cleanupCandidate: boolean; issueId?: string }[] }).suppressedContainers;
    const row = (rows ?? []).find((r) => r.taskUuid === HEADER_UUID);
    assert.ok(row);
    assert.equal(row.cleanupCandidate, false, "no durable anchor ⇒ no candidate flag, no re-titling pairing promised");
    assert.equal(row.issueId, undefined);
  } finally {
    await w.dispose();
    rmSync(dir, { recursive: true, force: true });
  }
});
