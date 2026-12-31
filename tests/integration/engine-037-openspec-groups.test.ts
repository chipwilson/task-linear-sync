/**
 * 037 T009 [US2] — grouping stays internal structure (quickstart scenario B; spec US2;
 * contracts/openspec-container-recognition.md C2 S3/S4/S5 + clauses 8/9).
 *
 * `openspec-groups` packs the class-boundary edges into one file: an id-less grouping
 * heading, a MID-file level-1 `# Tasks` heading (C2.9: id-lessness classifies it as a
 * group, never as the document header), an ID-bearing work heading `## 2.1: Create
 * schema` (C2.4: keeps exactly one issue), and a checkbox literally titled `Tasks`
 * (C2.8: container vocabulary never changes a record's class). Children of suppressed
 * containers land — a suppressed parent is never a blocker (S5/DM3).
 */
import { test } from "node:test";
import assert from "node:assert/strict";

import type { GateRequest } from "task-linear-sync/gates";
import type { CreateIssueInput } from "task-linear-sync/ports";

import { buildPlanReportJson } from "../../src/engine/report.js";
import { attachEngine, buildWorld, callsOf } from "../helpers/engine-harness.js";
import { createSyncEngine } from "../../src/engine/create.js";

const FILE = "openspec/changes/grouped-sections/tasks.md";
const FEATURE = "grouped-sections";

test("037 scenario B: id-less groups (incl. mid-file '# Tasks') suppress; the ID-bearing heading and the 'Tasks' checkbox keep issues", async () => {
  const w = await buildWorld("openspec-groups");
  try {
    const engine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
    const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });

    const suppressed = plan.entries.filter((e) => e.filePath === FILE && e.decision === "suppressed-container");
    assert.deepEqual(
      suppressed.map((e) => e.containerKind),
      ["rollup", "group", "group"],
      "synthesized rollup + '## Follow-up hardening' + mid-file '# Tasks' (C2.9), plan-entry order",
    );
    assert.ok(suppressed.every((e) => e.lowConfidenceGateStatus === "passed" && e.changedFields.length === 0));

    // ── apply: the four work items land; children of suppressed parents are never blocked ──
    const plan$ = await engine.applySyncPlan(plan, {
      applyFlag: true,
      confirmationKey: w.config.confirmationKey,
      acceptLowConfidence: plan.lowConfidencePresent,
    } satisfies GateRequest);
    assert.equal(plan$.status, "applied");
    const created = callsOf(w, "createIssue").map((r) => r.args[0] as CreateIssueInput);
    assert.equal(created.length, 4, "two group-children + the ID-bearing heading + the 'Tasks' checkbox");
    const titles = created.map((c) => c.title);
    assert.ok(
      titles.some((t) => t.startsWith(`${FEATURE}: `) && t.includes("2.1: Create schema")),
      `C2.4: the ID-bearing heading keeps exactly one issue (got: ${JSON.stringify(titles)})`,
    );
    assert.equal(titles.filter((t) => t === `${FEATURE}: Tasks`).length, 1, "C2.8: the CHECKBOX titled 'Tasks' is a task — its issue stands while the same-titled container cells suppress");
    assert.ok(titles.some((t) => t.includes("Backfill integration coverage")), "a child of the id-less group lands (US2 AC3)");
    assert.ok(titles.some((t) => t.includes("Add the migrations table")), "a child of the ID-bearing heading lands");

    // ── grouping still shapes presentation and accounting (US2 AC1/SC-004) ──
    const report = buildPlanReportJson(plan) as unknown as {
      suppressedContainers?: { containerKind: string; title: string; featureName?: string }[];
    };
    assert.ok(report.suppressedContainers);
    assert.equal(report.suppressedContainers.length, 3, "every suppressed container is accounted for");
    assert.ok(report.suppressedContainers.every((r) => r.featureName === FEATURE));
    const rollupRow = report.suppressedContainers.find((r) => r.containerKind === "rollup")!;
    assert.equal(rollupRow.title, `${FEATURE}: Tasks`, "the rollup row names the composed list title");
  } finally {
    await w.dispose();
  }
});
