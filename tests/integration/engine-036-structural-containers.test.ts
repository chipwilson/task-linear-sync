/**
 * 036 T018 + T019 [P] [US1/US3] — structural containers under the shipped default
 * (quickstart scenario B; contracts/container-issue-policy.md C2 amended; FR-003/006;
 * 031 C4.2 leaf-invariance extended to disposition).
 *
 * `cc-sdd-synthesized` (kiro adapter, no list-title heading ⇒ SYNTHESIZED rollup, plus
 * an id-less `## Rollout` group and one ID-bearing work heading `## 2.1: Create schema`):
 *  - the synthesized rollup suppresses as `containerKind: "rollup"` (no line of its
 *    own — V2); `## Rollout` suppresses as `group`;
 *  - `## 2.1: Create schema` NAMES actual work and keeps its issue under BOTH policies
 *    (FR-003 — the amendment pin);
 *  - leaf set and decisions are identical across `headingTaskPolicy` ∈ {container,
 *    structure} (031 C4.2 extended: policy governs grouping, suppression governs the
 *    tracker);
 *  - escape hatch: with `containerIssuePolicy: "issues"` the rollup/group create again
 *    (the 031 cc-sdd-structural world pins that shape).
 */
import { test } from "node:test";
import assert from "node:assert/strict";

import { attachEngine, buildWorld, callsOf, type EngineWorld } from "../helpers/engine-harness.js";
import { createSyncEngine } from "../../src/engine/create.js";

const FILE = ".kiro/specs/auth/tasks.md";

test("036 scenario B: synthesized rollup + id-less group suppress; ID-bearing heading stays a task", async () => {
  const w0 = await buildWorld("cc-sdd-synthesized");
  try {
    const engine = attachEngine(w0, createSyncEngine, { keyProvider: w0.keyProvider });
    const plan = await engine.buildSyncPlan({ repositoryRoot: w0.repositoryRoot });

    const rollup = plan.entries.find((e) => e.containerKind === "rollup");
    assert.ok(rollup, "the synthesized rollup (no line of its own) suppresses");
    assert.equal(rollup.decision, "suppressed-container");
    assert.ok(!("lineNumber" in rollup) || rollup.filePath === FILE, "it is the file's rollup cell");

    const group = plan.entries.find((e) => e.containerKind === "group");
    assert.ok(group, "`## Rollout` — an id-less section heading — suppresses as a group");
    assert.equal(group.decision, "suppressed-container");

    const work = plan.entries.find((e) => (e.desiredTitle ?? "").includes("2.1: Create schema"));
    assert.ok(work, "FR-003: `## 2.1: Create schema` names actual work");
    assert.equal(work.decision, "create", "ID-bearing headings stay in the ordinary decision lane under 'suppress'");
    assert.equal(work.containerKind, undefined);

    const leaves = plan.entries.filter((e) => e.decision === "create");
    assert.deepEqual(
      leaves.map((e) => e.desiredTitle).sort(),
      ["auth: 2.1: Create schema", "auth: Author the migration", "auth: Ship the flag"],
      "the leaf set is exactly the work items — containers never create",
    );

    const report = (await import("../../src/engine/report.js")).buildPlanReportJson(plan) as unknown as {
      suppressedContainers: { containerKind: string; cleanupCandidate: boolean }[];
    };
    assert.deepEqual(
      report.suppressedContainers.map((r) => r.containerKind),
      ["rollup", "group"],
      "ledger rows for both containers, plan-entry order",
    );

    const applied = await engine.applySyncPlan(plan, {
      applyFlag: true,
      confirmationKey: w0.config.confirmationKey,
      acceptLowConfidence: plan.lowConfidencePresent,
    });
    assert.equal(applied.status, "applied");
    const created = callsOf(w0, "createIssue");
    assert.equal(created.length, 3, "only the three work items reach the tracker");
  } finally {
    await w0.dispose();
  }
});

test("031 C4.2 extended: leaf disposition is identical across headingTaskPolicy under default suppress", async () => {
  const a = await buildWorld("cc-sdd-synthesized");
  let b: EngineWorld | undefined;
  try {
    const engineA = attachEngine(a, createSyncEngine, { keyProvider: a.keyProvider });
    const planA = await engineA.buildSyncPlan({ repositoryRoot: a.repositoryRoot });

    b = await buildWorld("cc-sdd-synthesized", { config: { headingTaskPolicy: "structure" } });
    const engineB = attachEngine(b, createSyncEngine, { keyProvider: b.keyProvider });
    const planB = await engineB.buildSyncPlan({ repositoryRoot: b.repositoryRoot });

    const disposition = (plan: typeof planA) =>
      plan.entries
        .filter((e) => e.structuralRole === undefined && e.documentHeader !== true)
        .map((e) => `${e.taskUuid}:${e.decision}`)
        .sort();
    assert.deepEqual(disposition(planA), disposition(planB), "checkbox-leaf decisions are policy-pair identical (031 C4.2 extended)");

    // Under `structure` there are no group cells (groups are metadata) — the rollup stays.
    const suppressedKinds = (plan: typeof planA) =>
      plan.entries.filter((e) => e.decision === "suppressed-container").map((e) => e.containerKind);
    assert.deepEqual(suppressedKinds(planA), ["rollup", "group"]);
    assert.deepEqual(suppressedKinds(planB), ["rollup"], "structure mode: no group cells exist to suppress");
  } finally {
    await a.dispose();
    if (b) await b.dispose();
  }
});
