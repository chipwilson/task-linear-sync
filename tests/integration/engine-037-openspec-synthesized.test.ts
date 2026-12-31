/**
 * 037 T007 [P] [US1] — the heading-less OpenSpec change file: the SYNTHESIZED list-title
 * rollup composes the reported "add-tool-command-surface-capabilities: Tasks" artifact and
 * must produce no tracker artifact of any kind (quickstart scenario A; spec US1 AC2;
 * contracts/openspec-container-recognition.md C2 S2; research R2/R6; FR-001/004).
 *
 * `openspec-heading-less` opens directly at numbered sections (the real OpenSpec
 * change-file convention), so extraction synthesizes the rollup at line 0 with base
 * title "Tasks". The pin that makes R6 honest: the ledger row's screened title equals
 * the reported string exactly — the 026 prefix + 031 change-id derivation really ran —
 * while zero port calls, zero render-backs, and zero gate armings attach to the cell.
 */
import { test } from "node:test";
import assert from "node:assert/strict";

import type { GateRequest } from "task-linear-sync/gates";
import type { CreateIssueInput } from "task-linear-sync/ports";

import { buildPlanReportJson } from "../../src/engine/report.js";
import { attachEngine, buildWorld, callsOf, mutationCalls, type EngineWorld } from "../helpers/engine-harness.js";
import { createSyncEngine } from "../../src/engine/create.js";

const FILE = "openspec/changes/add-tool-command-surface-capabilities/tasks.md";
const REPORTED_TITLE = "add-tool-command-surface-capabilities: Tasks";

function gates(w: EngineWorld, plan: { lowConfidencePresent: boolean }): GateRequest {
  return { applyFlag: true, confirmationKey: w.config.confirmationKey, acceptLowConfidence: plan.lowConfidencePresent };
}

test("037 synthesized rollup: the exact reported title surfaces in the ledger and nowhere else", async () => {
  const w = await buildWorld("openspec-heading-less");
  try {
    const engine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
    const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });

    const rollup = plan.entries.filter((e) => e.filePath === FILE && e.containerKind === "rollup");
    assert.equal(rollup.length, 1, "the file's synthesized list-title rollup");
    assert.equal(rollup[0].decision, "suppressed-container");
    assert.equal(rollup[0].desiredTitle, REPORTED_TITLE, "R6: the composed presented title IS the reported artifact string");
    assert.deepEqual(rollup[0].changedFields, []);
    assert.deepEqual(rollup[0].expectedMarkdownChanges, []);
    assert.equal(rollup[0].lowConfidenceGateStatus, "passed");

    const suppressedCells = plan.entries.filter((e) => e.decision === "suppressed-container");
    assert.equal(suppressedCells.length, 1, "exactly one container cell for this layout (C2 S2)");

    // ── ledger (SC-004): one row, exact reported title, not a candidate on a fresh board ──
    const report = buildPlanReportJson(plan) as unknown as {
      suppressedContainers?: { containerKind: string; title: string; cleanupCandidate: boolean; framework: string; featureName?: string }[];
    };
    assert.ok(report.suppressedContainers, "the ledger is present");
    assert.equal(report.suppressedContainers.length, 1);
    const row = report.suppressedContainers[0];
    assert.equal(row.title, REPORTED_TITLE);
    assert.equal(row.containerKind, "rollup");
    assert.equal(row.framework, "open-spec");
    assert.equal(row.featureName, "add-tool-command-surface-capabilities", "the 031 change-id derivation actually ran");
    assert.equal(row.cleanupCandidate, false);

    // ── apply: every section + checkbox lands; the rollup produces NO artifact ──
    const applied = await engine.applySyncPlan(plan, gates(w, plan));
    assert.equal(applied.status, "applied");
    const created = callsOf(w, "createIssue").map((r) => r.args[0] as CreateIssueInput);
    assert.equal(created.length, 6, "two sections + four checkboxes — the rollup never creates");
    assert.ok(!created.some((c) => c.title === REPORTED_TITLE), "the reported title never reaches the tracker");

    const plan2 = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    assert.deepEqual(
      plan2.entries.filter((e) => e.decision === "create" || e.decision === "update"),
      [],
      "converged: nothing pending",
    );
    const writesBefore = mutationCalls(w).length;
    await engine.applySyncPlan(plan2, gates(w, plan2));
    assert.equal(mutationCalls(w).length, writesBefore, "second apply: ZERO tracker writes (SC-003)");
  } finally {
    await w.dispose();
  }
});
