/**
 * T020 [P] [US3] (feature 025) — degraded run reporting through the wired engine
 * (spec US3; contracts/run-verdict-and-exit.md C1/C2; research R7): containment and
 * not-applied channels surface in the VERDICT, the report pair, and the security
 * assertion — while the underlying containment behavior stays byte-identical.
 *
 *  - lost create (pre-dispatch config failure) ⇒ verdict degraded, markdown
 *    `Outcome: **degraded**` + Degradations bullet (`create-lost`, taskUuid, cause),
 *    `convergence-honesty` FAIL;
 *  - prefer-newer resolving tracker-newer on a cell with a PLANNED title channel ⇒
 *    `channel-not-applied:title` finding + outcome detail `title: planned, not
 *    applied (…)` while the conflict markers still render (NO new failure mode);
 *  - a genuine crash-window indeterminate run now reports degraded (containment
 *    posture — intents, journal ops, replay prohibition — unchanged);
 *  - clean control: plain `applied`, no Degradations section, no JSON projections.
 *
 * Hermetic (constitution VI): fake `LinearPort` worlds, injected clock, placeholder
 * identities (Principle III).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import type { ConfigOverrides } from "task-linear-sync/config";
import type { Checkpoint } from "task-linear-sync/domain";
import type { GateRequest } from "task-linear-sync/gates";
import type { ApplyResult, CreateIssueInput } from "task-linear-sync/ports";

import { attachEngine, buildWorld, readExpectedJson, seedCheckpoints, type EngineWorld } from "../helpers/engine-harness.js";
import { createSyncEngine } from "../../src/engine/create.js";

function gates(world: EngineWorld, lowConfidencePresent: boolean): GateRequest {
  return { applyFlag: true, confirmationKey: world.config.confirmationKey, acceptLowConfidence: lowConfidencePresent };
}

interface RunReportJson {
  securityAssertions: { guarantee: string; status: string; detail?: string }[];
  degradations?: { count: number; byKind: Record<string, number>; entries: { taskUuid: string; kind: string; field?: string; cause: string }[] };
}

function runReport(w: EngineWorld, runId: string): { json: RunReportJson; markdown: string } {
  const dir = join(w.state.paths.reports, runId);
  return {
    json: JSON.parse(readFileSync(join(dir, "report.json"), "utf8")) as RunReportJson,
    markdown: readFileSync(join(dir, "report.md"), "utf8"),
  };
}

test("lost create ⇒ degraded verdict, Degradations section + bullet, convergence-honesty FAIL", async () => {
  const w = await buildWorld("create-predirective-failure");
  try {
    // One injected pre-dispatch rejection on the checked parent (the T009 posture).
    let armed = true;
    const failingPort = {
      ...w.port,
      async createIssue(input: CreateIssueInput) {
        // 026: the dispatched title is the PRESENTED one (`<Feature_Name>: ` by default), so the
        // injector matches the derivation base as a substring.
        if (armed && input.title.includes("Provision the containment probe")) {
          armed = false;
          throw Object.assign(new Error("state type 'completed' for team 'TEAM-A' was not resolved by discovery — unknown workflow state"), {
            name: "TrackerConfigError",
          });
        }
        return w.port.createIssue(input);
      },
    };
    const engine = createSyncEngine({ ...w.deps, port: failingPort }, { keyProvider: w.keyProvider });
    const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    const result: ApplyResult = await engine.applySyncPlan(plan, gates(w, plan.lowConfidencePresent));

    assert.equal(result.status, "degraded", "a completed run with a lost create is degraded, never plain applied");

    const report = runReport(w, result.runId);
    assert.match(report.markdown, /- Outcome: \*\*degraded\*\*/, "the verdict line reads degraded");
    assert.match(report.markdown, /## Degradations/, "the Degradations section exists");
    const failedCreate = result.operations.find((o) => o.status === "failed" && o.decision === "create");
    assert.ok(failedCreate, "the failed create outcome is present");
    assert.ok(
      report.markdown.includes("create-lost") && report.markdown.includes(failedCreate.taskUuid),
      "the bullet names the kind and the offending taskUuid",
    );
    assert.ok(report.markdown.includes("TrackerConfigError"), "the cause is carried into the report (sanitized)");

    assert.ok(report.json.degradations, "the JSON gains the degradations projection");
    assert.equal(report.json.degradations!.count, 1);
    assert.equal(report.json.degradations!.byKind["create-lost"], 1);
    assert.equal(report.json.degradations!.entries[0]!.kind, "create-lost");
    assert.equal(report.json.degradations!.entries[0]!.taskUuid, failedCreate.taskUuid);

    const honesty = report.json.securityAssertions.find((a) => a.guarantee === "convergence-honesty");
    assert.ok(honesty, "the convergence-honesty assertion is present");
    assert.equal(honesty.status, "fail", "findings exist ⇒ FAIL (no finding may be dropped)");
    assert.match(honesty.detail ?? "", /create-lost/, "per-kind counts in the detail");
  } finally {
    await w.dispose();
  }
});

test("prefer-newer resolving tracker-newer with a planned title ⇒ channel-not-applied:title while the markers still render", async () => {
  const w = await buildWorld("spec-changed", {
    config: { syncConflictMap: { "spec-changed": "prefer-newer" } } as ConfigOverrides,
  });
  try {
    await seedCheckpoints(w, readExpectedJson<Record<string, Checkpoint>>(w, "checkpoint-seed.json"));
    // Re-title the drifting task: at plan time the issue is not advancing, so
    // prefer-newer resolves SPEC-newer ⇒ the cell PLANS title+description channels.
    const tasksFile = join(w.repositoryRoot, "specs", "sync-demo", "tasks.md");
    writeFileSync(tasksFile, readFileSync(tasksFile, "utf8").replace("Extend the alpha contract", "Extend the alpha contract (retitled)"), "utf8");
    const issueId = readExpectedJson<Record<string, Checkpoint>>(w, "checkpoint-seed.json")["dd837e71-fa46-5c11-8bff-31fb37eb5a8e"]!.issueId;

    const engine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
    const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    const cell = plan.entries.find((e) => e.reasons.includes("conflict:spec-changed"));
    assert.ok(cell?.changedFields.includes("title"), "the plan carries the title channel (025 US2)");

    // A teammate advances the issue AFTER the plan — the plan could not have known:
    // apply's winner resolution flips to the overwrite-spec effect around the
    // planned channels (contracts/run-verdict-and-exit.md C2; plan-entry contract C3).
    const live = w.fake.world.issues.get(issueId)!;
    w.fake.world.issues.set(issueId, { ...live, updatedAt: "2026-06-01T00:00:00.000Z" });

    const result = await engine.applySyncPlan(plan, gates(w, plan.lowConfidencePresent));
    assert.equal(result.status, "degraded", "planned-but-not-applied is visible, not silent");

    const applied = result.operations.find((o) => o.taskUuid === cell!.taskUuid);
    assert.equal(applied?.status, "applied", "the containment itself is NOT a new failure mode — the markers render");
    assert.match(applied!.detail ?? "", /title: planned, not applied/, "the outcome detail names the not-applied channel");

    const report = runReport(w, result.runId);
    const entry = report.json.degradations?.entries.find((e) => e.kind === "channel-not-applied");
    assert.ok(entry, "the channel finding is reported");
    assert.equal(entry.field, "title", "per-field visibility (FR-008)");
    assert.match(entry.cause, /prefer-newer resolved tracker-newer/);

    // The marker block still lands (matrix §2 posture unchanged).
    assert.ok(readFileSync(tasksFile, "utf8").includes("<<<<<<< task-linear-sync"), "conflict markers render despite the finding");
  } finally {
    await w.dispose();
  }
});

test("crash-window indeterminate run now reports degraded (containment behavior byte-identical)", async () => {
  const w = await buildWorld("indeterminate-create");
  try {
    const engine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
    const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    const result = await engine.applySyncPlan(plan, gates(w, plan.lowConfidencePresent));

    const indeterminate = result.operations.filter((o) => o.status === "failed" && (o.detail ?? "").includes("outcome indeterminate"));
    assert.equal(indeterminate.length, 1, "the containment outcome itself is unchanged");
    assert.equal(result.status, "degraded", "the run can no longer masquerade as converged success");

    const report = runReport(w, result.runId);
    assert.ok(report.json.degradations!.byKind["create-indeterminate"] === 1);
    assert.equal(report.json.securityAssertions.find((a) => a.guarantee === "convergence-honesty")?.status, "fail");
  } finally {
    await w.dispose();
  }
});

test("clean control: plain applied, no Degradations section, no JSON projection, honesty PASS (SC-005)", async () => {
  const w = await buildWorld("first-run-bootstrap");
  try {
    const engine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
    const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    const result = await engine.applySyncPlan(plan, gates(w, plan.lowConfidencePresent));
    assert.equal(result.status, "applied");

    const report = runReport(w, result.runId);
    assert.match(report.markdown, /- Outcome: \*\*applied\*\*/, "the verdict line stays applied");
    assert.ok(!report.markdown.includes("## Degradations"), "no section on clean runs (FR-009)");
    assert.equal(report.json.degradations, undefined, "the apply-only JSON field is absent");
    assert.equal(report.json.securityAssertions.find((a) => a.guarantee === "convergence-honesty")?.status, "pass");
  } finally {
    await w.dispose();
  }
});
