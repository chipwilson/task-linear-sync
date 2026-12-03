/**
 * Feature 029 (T006) — the deterministic zero-carrier escalation, end to end
 * (FR-015, quickstart Scenario 1, US1): the collision world's scripted
 * ambiguity drives task `2.1` to the frozen `contained-reambiguated` terminal.
 * Assert: the applying run is DEGRADED (⇒ CLI exit 9 — exit semantics untouched);
 * `report.json` carries the `containments` projection entry naming the conflicting
 * titles and BOTH remediation paths (C13.1); the human report shows the
 * "Contained — Remediation Required" clause naming the task + plan location
 * (C13.2); re-running unchanged N times yields byte-identical clause bytes and
 * ZERO create/channel requests for the intent (FR-014); the read-only plan/check
 * lane carries the same projection (C13.4.1, T011); the CI evaluation over the
 * artifact triggers condition (d) at defaults (C13.4.2).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import type { Checkpoint, Plan } from "task-linear-sync/domain";
import type { GateRequest } from "task-linear-sync/gates";
import type { ApplyResult, CreateIssueInput, LinearPort } from "task-linear-sync/ports";
import { evaluateConditions, loadReportArtifact } from "task-linear-sync/ci";
import { listIntentsByTask } from "task-linear-sync/state";

import {
  attachEngine,
  buildWorld,
  callsMark,
  callsOf,
  readExpectedJson,
  seedCheckpoints,
  type EngineWorld,
} from "../helpers/engine-harness.js";

import { createSyncEngine } from "../../src/engine/create.js";
import { derivePlanReportRunId } from "../../src/engine/report.js";

const PROBE = "191a3e7a-54fb-5af1-8b16-04195dee8ec5";

function passingGates(world: EngineWorld, plan: Plan): GateRequest {
  return {
    applyFlag: true,
    confirmationKey: world.config.confirmationKey,
    acceptLowConfidence: plan.lowConfidencePresent,
    planReference: plan.planId,
  };
}

function failNextCreate(port: LinearPort, title: string): LinearPort {
  let armed = true;
  return {
    ...port,
    async createIssue(input: CreateIssueInput) {
      if (armed && input.title.includes(title)) {
        armed = false;
        throw new Error("connection reset mid-request");
      }
      return port.createIssue(input);
    },
  };
}

async function applyOnce(w: EngineWorld, port?: LinearPort): Promise<ApplyResult> {
  const engine =
    port === undefined
      ? attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider })
      : createSyncEngine({ ...w.deps, port }, { keyProvider: w.keyProvider });
  const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
  return engine.applySyncPlan(plan, passingGates(w, plan));
}

interface ContainmentEntry {
  intentId: string;
  taskUuid: string;
  class: string;
  terminal?: string;
  conflictingTitles?: string[];
  planRef?: { file?: string; line?: number };
  remediation: string[];
  reAmbiguityCount?: number;
}
interface RunReport {
  containments?: { count: number; byClass: Record<string, number>; entries: ContainmentEntry[] };
  degradations?: { count: number; byKind: Record<string, number>; entries: Record<string, unknown>[] };
}

function reportJson(w: EngineWorld, runId: string): RunReport {
  return JSON.parse(readFileSync(join(w.state.paths.reports, runId, "report.json"), "utf8")) as RunReport;
}

function markdown(w: EngineWorld, runId: string): string {
  return readFileSync(join(w.state.paths.reports, runId, "report.md"), "utf8");
}

/** Drive the world to the frozen containment (run1 scripted failure, run2 crash-window re-failure). */
async function drivenToWorld(): Promise<{ w: EngineWorld; intentId: string }> {
  const w = await buildWorld("zero-carrier-collision");
  await seedCheckpoints(w, readExpectedJson<Record<string, Checkpoint>>(w, "checkpoint-seed.json"));
  await applyOnce(w);
  // The fake clock advances between runs (as real time does) so the contained row
  // is strictly NEWEST in the durable (createdAt, intentId) order the walkers use.
  w.clock.advanceMs(1000);
  await applyOnce(w, failNextCreate(w.port, "Probe the indeterminate gauge"));
  const rows = await listIntentsByTask(w.state, PROBE);
  const contained = rows.find((r) => r.terminal === "contained-reambiguated");
  assert.ok(contained !== undefined, "the drive reached the frozen containment");
  return { w, intentId: contained!.intentId };
}

test("029 escalation — the contained run is degraded with a loud, actionable projection (SC-001)", async () => {
  const { w, intentId } = await drivenToWorld();
  try {
    const mark = callsMark(w);
    const run3 = await applyOnce(w);
    assert.equal(run3.status, "degraded", "a persisting containment keeps the run honestly degraded (⇒ CLI exit 9, C13.2.2)");

    const report = reportJson(w, run3.runId);
    assert.ok(report.containments !== undefined, "the containments projection is present (C13.1.1)");
    assert.equal(report.containments.count, 1);
    assert.deepEqual(report.containments.byClass, { "zero-carrier": 1 });
    const entry = report.containments.entries.find((e) => e.taskUuid === PROBE);
    assert.ok(entry !== undefined, "the contained task is accounted (FR-007: none hidden)");
    assert.equal(entry.intentId, intentId);
    assert.equal(entry.class, "zero-carrier");
    assert.equal(entry.terminal, "contained-reambiguated");
    assert.deepEqual(
      entry.conflictingTitles,
      ["sync-demo: Probe the indeterminate gauge", "sync-demo: probe the indeterminate gauge"],
      "the conflicting titles are named (newest snapshot)",
    );
    assert.equal(entry.planRef?.file, "specs/sync-demo/tasks.md", "the source location is named");
    assert.deepEqual(entry.remediation, ["source-title-fix", "intent-release"], "BOTH remediation paths (C13.1.4)");
    assert.equal(entry.reAmbiguityCount, 2);

    // The contained cell ALSO appears in the existing degradations vocabulary with
    // ONLY the additive attributes (C13.3.2) — no new kind.
    const finding = report.degradations?.entries.find((e) => e["taskUuid"] === PROBE);
    assert.ok(finding !== undefined, "the run stays visible in the degradations vocabulary");
    assert.equal(finding["kind"], "create-indeterminate", "kind enum unchanged");
    assert.equal(finding["contained"], true);
    assert.equal(finding["containmentClass"], "zero-carrier");

    const md = markdown(w, run3.runId);
    assert.match(md, /Contained — Remediation Required/, "the human clause section renders (C13.2.1)");
    assert.match(md, /Probe the indeterminate gauge/, "the clause names the plan task");
    assert.match(md, /specs\/sync-demo\/tasks\.md/, "the clause names the source location");
    assert.match(md, /intent-release/, "the clause names the operator path");

    // Zero tracker activity for the frozen row on a persisting run (FR-014).
    assert.equal(
      callsOf(w, "createIssue", mark).filter((c) => (c.args[0] as CreateIssueInput).title.includes("Probe the indeterminate gauge")).length,
      0,
      "a frozen row earns ZERO create dispatches",
    );

    // CI condition (d) fires at defaults over this very artifact (C13.4.2).
    const parsed = loadReportArtifact(join(w.state.paths.reports, run3.runId, "report.json"));
    assert.equal(parsed.containedZeroCarrier, 1, "the reader surfaces the (d) count");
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
    assert.deepEqual(evaluation.triggered, [{ condition: "contained-zero-carrier", count: 1 }]);
  } finally {
    await w.dispose();
  }
});

test("029 escalation — unchanged re-runs: byte-identical clauses, ZERO dispatches forever (FR-014)", async () => {
  const { w } = await drivenToWorld();
  try {
    let clauseBytes: string | undefined;
    for (let run = 0; run < 3; run += 1) {
      const mark = callsMark(w);
      const r = await applyOnce(w);
      assert.equal(r.status, "degraded", `run ${run} stays honest`);
      const doc = reportJson(w, r.runId);
      const md = markdown(w, r.runId);
      const clause = md.slice(md.search(/## Contained — Remediation Required/));
      assert.ok(clause.length > 0, "the clause section exists every run");
      if (clauseBytes === undefined) clauseBytes = clause;
      else assert.equal(clause, clauseBytes, "clause bytes are identical across unchanged runs");
      assert.ok(doc.containments !== undefined && doc.containments.count === 1);
      assert.equal(
        callsOf(w, "createIssue", mark).filter((c) => (c.args[0] as CreateIssueInput).title.toLowerCase().includes("probe the indeterminate gauge")).length,
        0,
        `run ${run}: ZERO create dispatches for the contained title`,
      );
    }
  } finally {
    await w.dispose();
  }
});

test("029 escalation — the read-only plan/check lane carries the projection (C13.4.1, T011)", async () => {
  const { w } = await drivenToWorld();
  try {
    const engine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
    const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    // The read-only lane's report artifacts land at the deterministically derived
    // plan-report run directory.
    const reportDir = w.state.paths.reports;
    const planRun = derivePlanReportRunId(plan.planId, w.clock);
    const doc = JSON.parse(readFileSync(join(reportDir, planRun, "report.json"), "utf8")) as RunReport;
    assert.ok(doc.containments !== undefined, "the plan/check artifact carries the projection (zero tracker reads, C13.1.3)");
    assert.equal(doc.containments.count, 1);
    const entry = doc.containments.entries.find((e) => e.taskUuid === PROBE);
    assert.deepEqual(entry?.remediation, ["source-title-fix", "intent-release"]);
    const md = readFileSync(join(reportDir, planRun, "report.md"), "utf8");
    assert.match(md, /Contained — Remediation Required/, "the read-only lane renders the clause too");
  } finally {
    await w.dispose();
  }
});
