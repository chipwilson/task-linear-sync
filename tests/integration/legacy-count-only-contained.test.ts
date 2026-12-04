/**
 * Feature 030 (T029 [US3]) — the legacy count-in-prose multi-carrier row stays honest
 * but FROZEN (US3 AC7, contract C17.6.3, research D10; quickstart Scenario 4
 * `legacy-count-only-contained`):
 *
 * A pre-030 ledger row in the count-in-prose multi-carrier shape (carrier COUNT only in
 * sanitized prose, NO structured `carriers`, no evidence block at all) must:
 *  - project with `note: "legacy-contained"`, `remediation: []`, carriers omitted;
 *  - be REFUSED by `intent-release` with the existing clean diagnostic posture, zero
 *    writes, zero tracker calls (writer + release preconditions refuse structurally);
 *  - decide "remain contained" on EVERY gated run — zero probes, zero dispatches
 *    attributable to the row (D10: bending the rule would put tracker reads on rows
 *    the spec keeps frozen);
 *  - re-serialize BYTE-IDENTICALLY across runs (append-only history, nothing rewrites
 *    it);
 *  - count honestly in byClass and CI condition (e) (escalation/accounting only).
 *
 * Hermetic (constitution VI): fake-port world + the durable writers.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import type { Checkpoint, Plan } from "task-linear-sync/domain";
import type { GateRequest } from "task-linear-sync/gates";
import type { ApplyResult } from "task-linear-sync/ports";
import { evaluateConditions, loadReportArtifact } from "task-linear-sync/ci";
import { writeCreateIntentBeforeAttempt, transitionCreateIntent, listIntentsByTask } from "task-linear-sync/state";
import {
  attachEngine,
  attachmentUrlFor,
  buildWorld,
  callsMark,
  callsOf,
  readExpectedJson,
  seedCheckpoints,
  type EngineWorld,
} from "../helpers/engine-harness.js";

import { createSyncEngine } from "../../src/engine/create.js";
import { derivePlanReportRunId } from "../../src/engine/report.js";
import { releaseContainedIntent } from "../../src/engine/release.js";

const PROBE = "191a3e7a-54fb-5af1-8b16-04195dee8ec5";
const LEGACY_MC = "int-030-legacy-mc-0001";

/** The pre-030 (0.11/0.12-era) multi-carrier shape: count-in-prose ONLY. */
async function seedLegacyMc(w: EngineWorld): Promise<void> {
  await w.state.ensure();
  await writeCreateIntentBeforeAttempt(w.state, {
    intentId: LEGACY_MC,
    runId: "run-pre030-era",
    taskUuid: PROBE,
    targetTeamKey: "TEAM-A",
    targetProject: "proj-alpha",
  });
  await transitionCreateIntent(
    w.state,
    LEGACY_MC,
    {
      status: "indeterminate",
      ambiguityClass: "multi-carrier",
      resolution: "permanently-contained",
      ambiguityCause:
        "create outcome indeterminate (2 carriers share the canonical identity — integrity diagnostic) — subtree skipped, exactly-one-attempt honored, replay permanently prohibited (FR-012)",
    },
    { kind: "contained", cause: "record-time class multi-carrier — duplicate hazard: permanently contained (US3, pre-030 era)" },
  );
}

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

async function drivenLegacy(): Promise<EngineWorld> {
  const w = await buildWorld("zero-carrier-collision");
  await seedCheckpoints(w, readExpectedJson<Record<string, Checkpoint>>(w, "checkpoint-seed.json"));
  await seedLegacyMc(w);
  return w;
}

const rowBytes = (w: EngineWorld): string => readFileSync(join(w.stateDir, "intents", `${LEGACY_MC}.json`), "utf8");

test("legacy-count-only-contained — the projection is honest: note + NO remediation paths + carriers omitted (AC7, C18.1.2)", async () => {
  const w = await drivenLegacy();
  try {
    const engine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
    const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    const planRun = derivePlanReportRunId(plan.planId, w.clock);
    const doc = JSON.parse(readFileSync(join(w.state.paths.reports, planRun, "report.json"), "utf8")) as {
      containments?: { count: number; byClass: Record<string, number>; entries: Record<string, unknown>[] };
    };
    assert.ok(doc.containments !== undefined, "the legacy row is ACCOUNTED (escalation + contained accounting only)");
    assert.equal(doc.containments.count, 1);
    assert.deepEqual(doc.containments.byClass, { "multi-carrier": 1 });
    const entry = doc.containments.entries.find((e) => e["intentId"] === LEGACY_MC)!;
    assert.equal(entry["class"], "multi-carrier");
    assert.equal(entry["note"], "legacy-contained", "honesty marker: frozen, escalation-only");
    assert.deepEqual(entry["remediation"], [], "NO remediation paths — no false promise (C18.1.2)");
    assert.equal("carriers" in entry, false, "carriers OMITTED (never fabricated from prose, D5)");

    const md = readFileSync(join(w.state.paths.reports, planRun, "report.md"), "utf8");
    assert.match(md, /Legacy containment/, "the clause renders the frozen posture honestly");
    assert.match(md, /none available/i, "and says plainly: no path exists for this row");

    // CI: the legacy row counts in (e) honestly (accounting, not a false exit).
    const parsed = loadReportArtifact(join(w.state.paths.reports, planRun, "report.json"));
    assert.equal(parsed.containedMultiCarrier, 1, "legacy rows are counted by the (e) reader");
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
    assert.deepEqual(evaluation.triggered, [{ condition: "contained-multi-carrier", count: 1 }]);
  } finally {
    await w.dispose();
  }
});

test("legacy-count-only-contained — intent-release is REFUSED structurally: clean diagnostic, zero writes, zero tracker calls (C17.6.3)", async () => {
  const w = await drivenLegacy();
  try {
    const before = rowBytes(w);
    await assert.rejects(
      releaseContainedIntent(w.deps, { intentId: LEGACY_MC }, { actor: "operator:test" }),
      /release refused|not a post-029 zero-carrier containment/,
      "evidence-less multi-carrier rows can never release (writer + release preconditions refuse — C17.6.3)",
    );
    assert.equal(rowBytes(w), before, "refusal writes NOTHING to the row");
    assert.equal(w.requests().length, 0, "ledger-only surface: zero tracker calls");
  } finally {
    await w.dispose();
  }
});

test("legacy-count-only-contained — gated runs stay frozen: trigger never lifts, zero attributable requests, byte-identical row (D10)", async () => {
  const w = await drivenLegacy();
  try {
    const before = rowBytes(w);
    for (let run = 0; run < 2; run += 1) {
      w.clock.advanceMs(1000);
      const mark = callsMark(w);
      const r = await applyOnce(w);
      assert.equal(r.status, "degraded", `run ${run}: the row stays an honest, loud containment (exit 9)`);
      assert.equal(rowBytes(w), before, `run ${run}: the legacy row re-serializes BYTE-IDENTICALLY`);
      assert.equal(
        callsOf(w, "findIssuesByAttachmentUrl", mark).filter((c) => String(c.args[0] ?? "") === attachmentUrlFor(w, PROBE)).length,
        0,
        `run ${run}: the trigger never probes a legacy row (remain contained — always, §4 row 6)`,
      );
      // Zero dispatches ATTRIBUTABLE to the row: the legacy task never grows an intent
      // chain beyond the frozen row itself (the fixture's same-title SIBLING task owns
      // its own legitimate create lifecycle — not attributable to this row).
      const rows = await listIntentsByTask(w.state, PROBE);
      assert.deepEqual(
        rows.map((r) => r.intentId),
        [LEGACY_MC],
        `run ${run}: the legacy task never dispatches — no new create intent rows appear`,
      );
    }
  } finally {
    await w.dispose();
  }
});
