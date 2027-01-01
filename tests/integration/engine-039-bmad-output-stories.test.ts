/**
 * Feature 039 (T008 [US1]) — the modern output root SYNCS (spec US1, SC-001;
 * quickstart scenario A; contracts/bmad-output-layout.md C1/C2/C5.2): the
 * `bmad-output-stories` world under DEFAULT configuration discovers one feature per BMAD
 * feature folder (`payments` 8 + `search` 5+6 checkbox lines), structural words never
 * name features, apply creates exactly one issue per checkbox line, a second apply is
 * zero-change, and the run/plan reports carry NO `bmadDiscovery` key (bmad documents
 * bind ⇒ the declared zero stays absent, C5.2).
 */
import { test } from "node:test";
import assert from "node:assert/strict";

import type { GateRequest } from "task-linear-sync/gates";
import type { CreateIssueInput } from "task-linear-sync/ports";

import { buildPlanReportJson } from "../../src/engine/report.js";
import { attachEngine, buildWorld, callsOf, mutationCalls, type EngineWorld } from "../helpers/engine-harness.js";
import { createSyncEngine } from "../../src/engine/create.js";

const FORBIDDEN_FEATURES = new Set(["output", "planning-artifacts", "implementation-artifacts", "_bmad-output", "stories", "empty-feature"]);

function gates(w: EngineWorld, plan: { lowConfidencePresent: boolean }): GateRequest {
  return { applyFlag: true, confirmationKey: w.config.confirmationKey, acceptLowConfidence: plan.lowConfidencePresent };
}

test("039 US1: _bmad-output stories parse into features and sync — one feature per folder", async () => {
  const w = await buildWorld("bmad-output-stories");
  try {
    const engine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
    const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });

    const workCells = plan.entries.filter((e) => e.frameworkId === "bmad" && e.decision !== "suppressed-container");
    const byFeature = new Map<string, number>();
    for (const cell of workCells) {
      const feature = cell.featureName ?? "(none)";
      byFeature.set(feature, (byFeature.get(feature) ?? 0) + 1);
    }
    assert.deepEqual(
      [...byFeature.entries()].sort(),
      [
        ["payments", 8],
        ["search", 11],
      ],
      "US1 AC1: one feature per BMAD folder; tasks equal that folder's checkbox lines (stories from BOTH artifact subfolders)",
    );
    for (const feature of byFeature.keys()) {
      assert.ok(!FORBIDDEN_FEATURES.has(feature), `SC-001: '${feature}' is a structural word — never a feature name`);
    }
    assert.ok(
      !plan.entries.some((e) => e.filePath.includes("empty-feature") && e.decision !== "suppressed-container"),
      "B4: a prose-only story binds NO task cell — its h1 is at most a suppressed container (C2.3)",
    );
    assert.equal(workCells.length, 19, "exactly the checkbox lines — h2 section prose never becomes a task cell (C2.5 h1-only grammar)");

    // Declared zero is ABSENT here — bmad documents bound (C5.2).
    const report = buildPlanReportJson(plan);
    assert.ok(!("bmadDiscovery" in report), "C5.2: recognized stories ⇒ NO declared-zero observation");

    const applied = await engine.applySyncPlan(plan, gates(w, plan));
    assert.equal(applied.status, "applied");
    const created = callsOf(w, "createIssue").map((r) => r.args[0] as CreateIssueInput);
    assert.equal(created.length, 19, "one issue per checkbox line across the two features (8 + 11)");

    const plan2 = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    assert.deepEqual(
      plan2.entries.filter((e) => e.decision === "create" || e.decision === "update"),
      [],
      "converged: nothing pending",
    );
    const before = mutationCalls(w).length;
    await engine.applySyncPlan(plan2, gates(w, plan2));
    assert.equal(mutationCalls(w).length, before, "second apply: ZERO tracker writes (Principle IV)");
  } finally {
    await w.dispose();
  }
});
