/**
 * 036 T010 [P] [US1] — the reported header file through the engine (quickstart
 * scenario A; spec US1 AC1–AC3; contracts/container-issue-policy.md C2; FR-001/002/005).
 *
 * `speckit-header` reproduces the filed defect: a spec-kit tasks.md led by
 * `# Tasks: Tasks to Tracker Issues` plus the Spec/Created/Total Tasks/Estimated Time
 * metadata block. Under the shipped default (`containerIssuePolicy: "suppress"`):
 *  - the header cell is `suppressed-container` / `containerKind: "document-header"`;
 *  - every checkbox task keeps its ordinary `create`;
 *  - ZERO header mutations and no created description carries the metadata lines;
 *  - the run report ledger lists the row with `cleanupCandidate: false` (FR-004);
 *  - a second plan over unchanged inputs finds nothing pending and the second apply
 *    performs zero writes (SC-003 convergence);
 *  - `duplicateTitleCensus` never sees the suppressed cell (C3.2).
 * Hermetic over the fake `Linear_Port` — zero real calls.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import type { GateRequest } from "task-linear-sync/gates";
import type { CreateIssueInput } from "task-linear-sync/ports";
import type { Plan } from "task-linear-sync/domain";

import { buildPlanReportJson, renderPlanReportMarkdown } from "../../src/engine/report.js";
import { attachEngine, buildWorld, callsOf, mutationCalls, type EngineWorld } from "../helpers/engine-harness.js";
import { createSyncEngine } from "../../src/engine/create.js";

const FILE = "specs/001-tasks-to-issues/tasks.md";
const METADATA = ["Spec: 001-tasks-to-issues", "Created: 2026-01-20", "Total Tasks: 35", "Estimated Time: 6-8 hours"];

function gates(w: EngineWorld, plan: { lowConfidencePresent: boolean }): GateRequest {
  return { applyFlag: true, confirmationKey: w.config.confirmationKey, acceptLowConfidence: plan.lowConfidencePresent };
}

interface ReportShape {
  suppressedContainers?: {
    filePath: string;
    taskUuid: string;
    containerKind: string;
    title: string;
    cleanupCandidate: boolean;
    issueId?: string;
  }[];
  duplicateTitleCensus?: { totalGroups: number };
}

function planReport(plan: Plan): ReportShape & { markdown: string } {
  const json = buildPlanReportJson(plan);
  return { ...(json as unknown as ReportShape), markdown: renderPlanReportMarkdown(json) };
}

test("036 scenario A: the reported header suppresses, tasks sync, metadata never travels", async () => {
  const w = await buildWorld("speckit-header");
  try {
    const engine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
    const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });

    // ── the header cell (US1 AC2) ──
    const header = plan.entries.filter((e) => e.filePath === FILE && e.documentHeader === true);
    assert.equal(header.length, 1, "exactly one document-header cell");
    assert.equal(header[0].decision, "suppressed-container");
    assert.equal(header[0].containerKind, "document-header");
    assert.deepEqual(header[0].changedFields, [], "no mutation channels (S1)");
    assert.deepEqual(header[0].expectedMarkdownChanges, [], "no render-back planned");
    assert.equal(header[0].lowConfidenceGateStatus, "passed", "C3.1: the cell arms no gate");
    // (the plan-level low-confidence flag belongs to the UNMATCHED TASKS on a first run —
    // the contract pins per-cell arming only, which the line above holds.)
    assert.ok(header[0].desiredTitle !== undefined, "the display title stays (report-only)");

    // ── the real tasks are untouched (US1 AC1) ──
    const creates = plan.entries.filter((e) => e.decision === "create" && e.filePath === FILE);
    assert.deepEqual(
      creates.map((e) => e.desiredTitle),
      [
        "001-tasks-to-issues: T001 Provision the repository scaffold",
        "001-tasks-to-issues: T002 Add the default configuration file",
        "001-tasks-to-issues: T003 Implement the sync engine seam",
      ],
      "every checkbox keeps its cell and its 026-decorated title",
    );

    // ── plan report ledger (FR-004) ──
    const report = planReport(plan);
    assert.ok(report.suppressedContainers, "the plan report carries the ledger");
    assert.equal(report.suppressedContainers!.length, 1);
    const row = report.suppressedContainers![0]!;
    assert.equal(row.filePath, FILE);
    assert.equal(row.containerKind, "document-header");
    assert.equal(row.taskUuid, header[0].taskUuid, "the row joins the plan cell by durable identity");
    assert.equal(row.cleanupCandidate, false, "no issue exists ⇒ nothing to clean up");
    assert.equal(row.issueId, undefined);
    assert.match(report.markdown, /## Suppressed Containers/);
    assert.match(report.markdown, /Tasks: Tasks to Tracker Issues/);
    assert.equal(report.duplicateTitleCensus?.totalGroups, 0, "C3.2: suppressed titles never join the census");

    // ── apply: only the tasks land (US1 AC1/AC3) ──
    const applied = await engine.applySyncPlan(plan, gates(w, plan));
    assert.equal(applied.status, "applied");
    const created = callsOf(w, "createIssue").map((r) => r.args[0] as CreateIssueInput);
    assert.equal(created.length, 3, "zero created issues for the header");
    assert.ok(!created.some((c) => c.title.includes("Tasks to Tracker Issues")), "the header title never reaches the tracker");
    for (const line of METADATA) {
      assert.ok(
        !created.some((c) => (c.description ?? "").includes(line)),
        `FR-002: metadata line "${line}" never travels to the tracker`,
      );
    }

    // ── convergence: the header stops generating repeat churn (SC-003) ──
    const plan2 = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    const pending2 = plan2.entries.filter(
      (e) => e.filePath === FILE && (e.decision === "create" || e.decision === "update"),
    );
    assert.deepEqual(pending2, [], "a re-run over unchanged inputs finds no pending changes");
    const writesBefore = mutationCalls(w).length;
    const applied2 = await engine.applySyncPlan(plan2, gates(w, plan2));
    assert.equal(applied2.status, "applied");
    assert.equal(mutationCalls(w).length, writesBefore, "the second apply performs ZERO tracker writes");

    // the run report rebuilds from the same plan — the ledger rides identically (C5.4).
    const runDir = join(w.state.paths.reports, applied2.runId);
    const runJson = JSON.parse(readFileSync(join(runDir, "report.json"), "utf8")) as ReportShape;
    const headerRunRows = (runJson.suppressedContainers ?? []).filter((r) => r.filePath === FILE);
    assert.equal(headerRunRows.length, 1, "the second run still suppresses (convergence, not absence)");
    assert.equal(headerRunRows[0].containerKind, "document-header");
  } finally {
    await w.dispose();
  }
});

test("036 scenario A escape hatch: policy 'issues' restores the pre-036 header issue", async () => {
  const w = await buildWorld("speckit-header", { config: { containerIssuePolicy: "issues" } });
  try {
    const engine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
    const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    const header = plan.entries.find((e) => e.filePath === FILE && e.documentHeader === true);
    assert.ok(header);
    assert.equal(header.decision, "create", "the escape hatch keeps the 0.13.x lane byte-for-byte");
    assert.equal(header.containerKind, undefined, "no container tag under 'issues'");
    const report = planReport(plan);
    assert.equal(report.suppressedContainers, undefined, "nothing suppressed ⇒ the ledger stays ABSENT (C5.1)");
    assert.doesNotMatch(report.markdown, /## Suppressed Containers/);
  } finally {
    await w.dispose();
  }
});
