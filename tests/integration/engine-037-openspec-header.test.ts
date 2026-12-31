/**
 * 037 T006 [P] [US1] — the reported OpenSpec header through the engine (quickstart
 * scenario A; spec US1 AC1–AC4; contracts/openspec-container-recognition.md C2 S1/S6/S7;
 * FR-001/002/004/005; SC-001/SC-003/SC-004).
 *
 * `openspec-change-header` reproduces the filed artifact at its source: a change folder
 * whose tasks.md opens with a `# Tasks` heading plus Spec/Created/Total Tasks/Estimated
 * Time metadata. Under the shipped default posture:
 *  - the header cell is `suppressed-container` / `containerKind: "document-header"` and
 *    its screened display title is exactly the reported "add-tool-command-surface-
 *    capabilities: Tasks" — display-only, never transmitted (R6 pin);
 *  - every ID-bearing section heading and every checkbox task keeps exactly one cell;
 *  - no created description carries the S6 metadata lines;
 *  - the S7 header-only folder contributes zero mutations and one ledger row;
 *  - the run report ledger lists the rows with `cleanupCandidate: false`;
 *  - a re-run finds nothing pending and the second apply performs ZERO writes;
 *  - `duplicateTitleCensus` never sees the suppressed titles.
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

const CHANGE = "add-tool-command-surface-capabilities";
const FILE = `openspec/changes/${CHANGE}/tasks.md`;
const HEADER_ONLY = "openspec/changes/header-only/tasks.md";
const REPORTED_TITLE = `${CHANGE}: Tasks`;
const METADATA = [`Spec: ${CHANGE}`, "Created: 2026-11-30", "Total Tasks: 4", "Estimated Time: 3-4 hours"];

function gates(w: EngineWorld, plan: { lowConfidencePresent: boolean }): GateRequest {
  return { applyFlag: true, confirmationKey: w.config.confirmationKey, acceptLowConfidence: plan.lowConfidencePresent };
}

interface ReportShape {
  suppressedContainers?: { filePath: string; taskUuid: string; containerKind: string; title: string; cleanupCandidate: boolean; issueId?: string }[];
  duplicateTitleCensus?: { totalGroups: number };
}

function planReport(plan: Plan): ReportShape & { markdown: string } {
  const json = buildPlanReportJson(plan);
  return { ...(json as unknown as ReportShape), markdown: renderPlanReportMarkdown(json) };
}

test("037 scenario A: the OpenSpec '# Tasks' header suppresses; its reported title never reaches the tracker", async () => {
  const w = await buildWorld("openspec-change-header");
  try {
    const engine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
    const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });

    // ── the header cell (US1 AC1/AC2) ──
    const header = plan.entries.filter((e) => e.filePath === FILE && e.containerKind === "document-header");
    assert.equal(header.length, 1, "exactly one document-header cell for the heading-led file");
    assert.equal(header[0].decision, "suppressed-container");
    assert.deepEqual(header[0].changedFields, [], "no mutation channels");
    assert.deepEqual(header[0].expectedMarkdownChanges, [], "no render-back planned");
    assert.equal(header[0].lowConfidenceGateStatus, "passed", "the cell arms no gate");
    assert.equal(header[0].desiredTitle, REPORTED_TITLE, "the R6 pin: the composed display title IS the reported artifact string");

    // ── real tasks untouched (US1 AC1) ──
    const creates = plan.entries.filter((e) => e.filePath === FILE && e.decision === "create");
    assert.equal(creates.length, 6, "two ID-bearing sections + four checkboxes");
    for (const needle of [
      "1. Add tool command surface types", // ID-bearing group heading — span keeps the id
      "Create the ToolCommandSurface type", // checkbox tasks derive without the numeric id
      "Add surface capability enums",
      "2. Register commands in the surface",
      "Wire command registration",
      "Emit capability metadata",
    ]) {
      assert.ok(creates.some((e) => (e.desiredTitle ?? "").includes(needle)), `task cell for "${needle}"`);
    }

    // ── S7: the header-only file (US1 AC4) ──
    const solo = plan.entries.filter((e) => e.filePath === HEADER_ONLY);
    assert.equal(solo.length, 1);
    assert.equal(solo[0].decision, "suppressed-container", "a title-heading-only file contributes zero mutations");

    // ── plan report ledger (FR-004/SC-004) ──
    const report = planReport(plan);
    assert.ok(report.suppressedContainers, "the plan report carries the ledger");
    assert.deepEqual(
      report.suppressedContainers.map((r) => r.filePath).sort(),
      [FILE, HEADER_ONLY].sort(),
      "every suppressed cell is accounted for — one row each",
    );
    const headerRow = report.suppressedContainers.find((r) => r.filePath === FILE)!;
    assert.equal(headerRow.title, REPORTED_TITLE, "the ledger names the suppressed title for reconciliation");
    assert.equal(headerRow.containerKind, "document-header");
    assert.equal(headerRow.cleanupCandidate, false, "no issue exists ⇒ nothing to clean up");
    assert.equal(headerRow.issueId, undefined);
    assert.match(report.markdown, /## Suppressed Containers/);
    assert.equal(report.duplicateTitleCensus?.totalGroups, 0, "suppressed titles never join the census");

    // ── apply: only the tasks land (US1 AC1/AC3, SC-001) ──
    const applied = await engine.applySyncPlan(plan, gates(w, plan));
    assert.equal(applied.status, "applied");
    const created = callsOf(w, "createIssue").map((r) => r.args[0] as CreateIssueInput);
    assert.equal(created.length, 6, "zero created issues for either header (SC-001)");
    assert.ok(!created.some((c) => c.title === REPORTED_TITLE), "the reported junk title never reaches the tracker");
    assert.ok(!created.some((c) => c.title === "header-only: Tasks"), "the S7 header never reaches the tracker");
    for (const line of METADATA) {
      assert.ok(
        !created.some((c) => (c.description ?? "").includes(line)),
        `S6: metadata line "${line}" never travels to the tracker`,
      );
    }

    // ── convergence (SC-003) ──
    const plan2 = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    const pending2 = plan2.entries.filter((e) => (e.decision === "create" || e.decision === "update"));
    assert.deepEqual(pending2, [], "a re-run over unchanged inputs finds no pending changes");
    const writesBefore = mutationCalls(w).length;
    const applied2 = await engine.applySyncPlan(plan2, gates(w, plan2));
    assert.equal(applied2.status, "applied");
    assert.equal(mutationCalls(w).length, writesBefore, "the second apply performs ZERO tracker writes");

    const runDir = join(w.state.paths.reports, applied2.runId);
    const runJson = JSON.parse(readFileSync(join(runDir, "report.json"), "utf8")) as ReportShape;
    const runHeaderRows = (runJson.suppressedContainers ?? []).filter((r) => r.filePath === FILE);
    assert.equal(runHeaderRows.length, 1, "the second run still suppresses (convergence, not absence)");
    assert.equal(runHeaderRows[0].containerKind, "document-header");
  } finally {
    await w.dispose();
  }
});
