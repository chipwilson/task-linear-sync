/**
 * Feature 030 (T025 [US3]) — the deterministic multi-carrier escalation, end to end
 * (quickstart Scenario 4 `multi-carrier-escalation`; US3 AC1/AC6, SC-004, C18.2.1):
 * the seeded dual-carrier world (two competing issues, one canonical title) reaches a
 * 030-era multi-carrier containment. Assert:
 *  - the `containments` entry carries `class: "multi-carrier"`, `carriers` (issue keys
 *    + titles, stable-sorted), and `remediation: ["source-title-fix", "intent-release"]`;
 *  - the human clause names BOTH carriers (key + title) and BOTH exits — the operator
 *    can choose the right rename from the report alone;
 *  - the run stays honestly degraded (⇒ CLI exit 9 — unchanged table, C17.6.2);
 *  - the read-only plan/check lane carries the same projection (read-only, C18.2.3);
 *  - CI triggers condition (e) with `fail-on-contained-multi` default TRUE while
 *    condition (d) keeps its exact zero-carrier scope (C18.3);
 *  - unchanged re-runs: zero tracker requests attributable to the contained row
 *    (FR-014 invariant, request-log verifiable) and byte-identical clause bytes.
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
import { evaluateConditions, loadReportArtifact } from "task-linear-sync/ci";
import { listIntentsByTask } from "task-linear-sync/state";
import { attachmentUrlFor, attachEngine, buildWorld, callsMark, callsOf, type EngineWorld } from "../helpers/engine-harness.js";

import { createSyncEngine } from "../../src/engine/create.js";
import { derivePlanReportRunId } from "../../src/engine/report.js";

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

function seedImport(w: EngineWorld, n: number): IssueView {
  const view: IssueView = {
    id: SEED_ID(n),
    key: `ACME-${n}`,
    teamKey: "TEAM-A",
    projectId: "proj-alpha",
    title: K,
    description: "Imported copy — predates engine management of the project.\n",
    stateType: "todo",
    updatedAt: "2026-01-01T00:00:01.000Z",
    archived: false,
  };
  w.fake.world.issues.set(view.id, view);
  return view;
}

interface ContainmentEntryView {
  intentId: string;
  taskUuid: string;
  class: string;
  carriers?: { issueId?: string; issueKey: string; title: string }[];
  conflictingTitles?: string[];
  remediation: string[];
  note?: string;
}
interface RunReport {
  status?: string;
  containments?: { count: number; byClass: Record<string, number>; entries: ContainmentEntryView[] };
  degradations?: { count: number; entries: Record<string, unknown>[] };
}

function reportJson(w: EngineWorld, runId: string): RunReport {
  return JSON.parse(readFileSync(join(w.state.paths.reports, runId, "report.json"), "utf8")) as RunReport;
}

function markdown(w: EngineWorld, runId: string): string {
  return readFileSync(join(w.state.paths.reports, runId, "report.md"), "utf8");
}

/** Drive to the 030-era multi-carrier containment (C16.3.2 scenario, D5 capture).
 *  After containment the carriers are renamed OUT OF BAND (tracker-side, zero token
 *  overlap with the canonical title): the recorded collision vacates the match lane,
 *  so later runs keep the task on the CREATE lane where the frozen contained row —
 *  not a conflict pairing — governs (the pairing shape is honest 027 US1 behavior,
 *  exercised by the evidence-change suite; here AC1/FR-014 demand the frozen posture).
 *  The LEDGER snapshot still names the original carriers — the projection reads it
 *  with zero tracker reads (C18.1.1). */
async function drivenToWorld(): Promise<{ w: EngineWorld; uuid: string; intentId: string; runId: string }> {
  const w = await buildWorld("seeded-multi-carrier-containment");
  await applyOnce(w); // run 1: scripted single create failure ⇒ re-resolvable ambiguity
  const engine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
  const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
  seedImport(w, 5);
  seedImport(w, 6);
  const run2 = await engine.applySyncPlan(plan, passingGates(w, plan));
  for (const n of [5, 6]) {
    const issue = w.fake.world.issues.get(SEED_ID(n))!;
    w.fake.world.issues.set(SEED_ID(n), { ...issue, title: `Zorbath imported relic ${String(n)}` });
  }
  const uuid = plan.entries[0]!.taskUuid;
  const rows = await listIntentsByTask(w.state, uuid);
  const contained = rows.find((r) => r.resolution === "permanently-contained" && r.ambiguityClass === "multi-carrier");
  assert.ok(contained !== undefined, "precondition: the drive reached the multi-carrier containment");
  return { w, uuid, intentId: contained!.intentId, runId: run2.runId };
}

test("multi-carrier-escalation — the projection names BOTH carriers + both exits; run degrades (exit 9); CI (e) fires (AC1/AC6, SC-004, C18.1/C18.2.1)", async () => {
  const { w, uuid, intentId } = await drivenToWorld();
  try {
    const mark = callsMark(w);
    const run3 = await applyOnce(w);
    assert.equal(run3.status, "degraded", "a persisting multi-carrier containment keeps the run honestly degraded (⇒ CLI exit 9, unchanged table)");

    const report = reportJson(w, run3.runId);
    assert.ok(report.containments !== undefined, "the containments projection is present");
    assert.equal(report.containments.count, 1);
    assert.deepEqual(report.containments.byClass, { "multi-carrier": 1 }, "byClass semantics unchanged (C18.1.3)");
    const entry = report.containments.entries.find((e) => e.taskUuid === uuid);
    assert.ok(entry !== undefined);
    assert.equal(entry.intentId, intentId);
    assert.equal(entry.class, "multi-carrier");
    assert.ok(entry.carriers !== undefined, "C18.1.1 — the entry carries the structured carriers (emitted from the newest snapshot, zero tracker reads)");
    assert.deepEqual(entry.carriers.map((c) => c.issueKey), ["ACME-5", "ACME-6"], "carriers stable-sorted by issueKey");
    assert.deepEqual(entry.carriers.map((c) => c.title), [K, K], "carrier titles named");
    assert.deepEqual(entry.remediation, ["source-title-fix", "intent-release"], "BOTH exits for evidence-bearing rows (C18.1.2)");
    assert.equal(entry.note, undefined, "no legacy note on a 030-era row");

    // Existing degradation vocabulary, additive attributes only (no new kind).
    const finding = report.degradations?.entries.find((e) => e["taskUuid"] === uuid);
    assert.ok(finding !== undefined);
    assert.equal(finding["kind"], "create-indeterminate", "kind enum unchanged (C18.4.3)");
    assert.equal(finding["contained"], true);
    assert.equal(finding["containmentClass"], "multi-carrier");

    // The human clause names BOTH carriers and BOTH exits (FR-008: right rename chosen
    // from the report alone).
    const md = markdown(w, run3.runId);
    assert.match(md, /Contained — Remediation Required/);
    assert.match(md, /ACME-5/, "carrier one named by issue key");
    assert.match(md, /ACME-6/, "carrier two named by issue key");
    assert.ok(md.includes(K), "carrier titles named");
    assert.match(md, /intent-release/, "the operator exit named");
    assert.match(md, /rename/i, "the rename guidance named (C18.2.1)");

    // CI: condition (e) fires at defaults over this very artifact; (d) keeps scope.
    const parsed = loadReportArtifact(join(w.state.paths.reports, run3.runId, "report.json"));
    assert.equal(parsed.containedMultiCarrier, 1, "the reader surfaces the (e) count");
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
    assert.deepEqual(
      evaluation.triggered,
      [{ condition: "contained-multi-carrier", count: 1 }],
      "(e) triggers at its default; (d) stays zero-carrier-scoped (C18.3.1)",
    );

    // ZERO tracker requests attributable to the contained row on an unchanged run
    // (FR-014/C17.4.3: no probe, no search, no dispatch, no writes).
    const canonical = attachmentUrlFor(w, uuid);
    assert.equal(
      callsOf(w, "createIssue", mark).filter((c) => (c.args[0] as CreateIssueInput).title.includes("Contain the colliding ledger")).length,
      0,
      "zero create dispatches for the title",
    );
    assert.equal(
      callsOf(w, "findIssuesByAttachmentUrl", mark).filter((c) => String(c.args[0] ?? "") === canonical).length,
      0,
      "zero identity-ladder probes attributable to the contained row",
    );
    assert.deepEqual(
      callsOf(w, "updateIssue", mark).filter((c) => [SEED_ID(5), SEED_ID(6)].includes(String(c.args[0]))).map((c) => String(c.args[0])),
      [],
      "zero updates against either carrier",
    );
  } finally {
    await w.dispose();
  }
});

test("multi-carrier-escalation — CI (e) opts out explicitly; the payload gains ONLY the new condition", async () => {
  const { w } = await drivenToWorld();
  try {
    const run3 = await applyOnce(w);
    const parsed = loadReportArtifact(join(w.state.paths.reports, run3.runId, "report.json"));
    const evaluation = evaluateConditions(parsed, {
      failOnUnmapped: false,
      unmappedThreshold: 0,
      failOnConflicts: false,
      failOnDrift: false,
      driftThreshold: 0,
      failOnContained: true,
      containedThreshold: 0,
      failOnContainedMulti: false,
      containedMultiThreshold: 0,
      protectedBranches: [],
      targetBranch: null,
    });
    assert.deepEqual(evaluation.triggered, [], "explicit opt-out silences (e) (C18.3.2)");
  } finally {
    await w.dispose();
  }
});

test("multi-carrier-escalation — the read-only plan/check lane carries carriers + both exits (C18.2.3)", async () => {
  const { w, uuid } = await drivenToWorld();
  try {
    const engine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
    const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    const planRun = derivePlanReportRunId(plan.planId, w.clock);
    const doc = JSON.parse(readFileSync(join(w.state.paths.reports, planRun, "report.json"), "utf8")) as RunReport;
    assert.ok(doc.containments !== undefined, "the plan/check artifact carries the projection (ledger-only posture)");
    const entry = doc.containments.entries.find((e) => e.taskUuid === uuid);
    assert.equal(entry?.class, "multi-carrier");
    assert.deepEqual(entry?.carriers?.map((c) => c.issueKey), ["ACME-5", "ACME-6"]);
    assert.deepEqual(entry?.remediation, ["source-title-fix", "intent-release"]);
    const md = readFileSync(join(w.state.paths.reports, planRun, "report.md"), "utf8");
    assert.match(md, /ACME-5/, "check prints the same clauses (read-only)");
    assert.match(md, /ACME-6/);
  } finally {
    await w.dispose();
  }
});

test("multi-carrier-escalation — unchanged re-runs stay byte-identical and request-silent forever (FR-014, C18.4.2)", async () => {
  const { w } = await drivenToWorld();
  try {
    let clauseBytes: string | undefined;
    for (let run = 0; run < 3; run += 1) {
      w.clock.advanceMs(1000);
      const mark = callsMark(w);
      const r = await applyOnce(w);
      assert.equal(r.status, "degraded", `run ${run} stays honest`);
      const md = markdown(w, r.runId);
      const clause = md.slice(md.search(/## Contained — Remediation Required/));
      assert.ok(clause.length > 0);
      if (clauseBytes === undefined) clauseBytes = clause;
      else assert.equal(clause, clauseBytes, "clause bytes identical across unchanged runs (deterministic carrier order)");
      assert.equal(
        callsOf(w, "createIssue", mark).filter((c) => (c.args[0] as CreateIssueInput).title.includes("Contain the colliding ledger")).length,
        0,
        `run ${run}: zero creates for the contained title`,
      );
    }
  } finally {
    await w.dispose();
  }
});
