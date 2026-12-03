/**
 * Feature 029 (T018) — legacy contained records stay frozen (quickstart Scenario 4,
 * clarification Q3, C12.2.3): 027-era and 028-era permanently-contained rows carry
 * NO `containment` block — the block's absence IS the era marker. Both shapes
 * escalate and appear in the contained accounting (with an honest
 * `legacy-contained` note and NO remediation paths — nothing can move them),
 * neither EVER un-contains (`uncontainCreateIntent` throws by precondition, the
 * trigger evaluator always decides "remain contained"), and the rows survive
 * plan AND apply runs BYTE-IDENTICALLY — no 029 code path rewrites them.
 *
 * Hermetic (constitution VI): fake-port collision world; the legacy rows are
 * seeded through the durable ledger writers in their exact era shapes.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import type { Checkpoint } from "task-linear-sync/domain";
import type { CreateIntent } from "task-linear-sync/state";
import {
  readCreateIntent,
  recordReAmbiguityObservation,
  transitionCreateIntent,
  uncontainCreateIntent,
  writeCreateIntentBeforeAttempt,
} from "task-linear-sync/state";

import {
  attachEngine,
  buildWorld,
  readExpectedJson,
  seedCheckpoints,
  type EngineWorld,
} from "../helpers/engine-harness.js";

import { createSyncEngine } from "../../src/engine/create.js";
import { derivePlanReportRunId } from "../../src/engine/report.js";
import { evaluateUncontainment, planDerivedTitles } from "../../src/engine/containment.js";

// A task with NO plan presence and one WITH one — both legacy shapes escalate
// wherever the projection can observe them.
const LEGACY_027 = "0a0b0c0d-2222-4000-8000-000000000701";
const LEGACY_028 = "0a0b0c0d-2222-4000-8000-000000000702";

/** 027-era shape: contained with NO `terminal` marker, NO block (028 fields absent). */
async function seedLegacy027(w: EngineWorld): Promise<CreateIntent> {
  await w.state.ensure();
  await writeCreateIntentBeforeAttempt(w.state, {
    intentId: "int-029-legacy-027",
    runId: "run-027-era",
    taskUuid: LEGACY_027,
    targetTeamKey: "TEAM-A",
    targetProject: "proj-alpha",
  });
  await transitionCreateIntent(
    w.state,
    "int-029-legacy-027",
    {
      status: "indeterminate",
      ambiguityClass: "zero-carrier",
      resolution: "permanently-contained",
      ambiguityCause: "guarded re-dispatch produced zero candidates (027-era wording)",
    },
    { kind: "contained", cause: "027-era permanent containment" },
  );
  const row = await readCreateIntent(w.state, "int-029-legacy-027");
  assert.ok(row !== null);
  assert.ok(row.containment === undefined && row.terminal === undefined);
  return row;
}

/** 028-era shape: `terminal` + re-ambiguity fields present, but NO `containment` block. */
async function seedLegacy028(w: EngineWorld): Promise<CreateIntent> {
  await w.state.ensure();
  await writeCreateIntentBeforeAttempt(w.state, {
    intentId: "int-029-legacy-028",
    runId: "run-028-era",
    taskUuid: LEGACY_028,
    targetTeamKey: "TEAM-A",
    targetProject: "proj-alpha",
  });
  await transitionCreateIntent(
    w.state,
    "int-029-legacy-028",
    {
      status: "indeterminate",
      ambiguityClass: "zero-carrier",
      resolution: "permanently-contained",
      ambiguityCause: "identical zero-carrier ambiguity re-observed — reproducible — observed 2 times (028-era wording)",
    },
    { kind: "contained-reambiguated", cause: "028-era containment (pre-029: no evidence block exists)" },
  );
  // The 028-era terminal marker lands via the 028 recorder — WITHOUT the 029
  // `containment` block: that absence IS the era marker (D8).
  await recordReAmbiguityObservation(w.state, "int-029-legacy-028", {
    runId: "run-028-era",
    observationKind: "guarded-classification-2",
    class: "zero-carrier",
    trigger: "guarded-redispatch-carrier-search",
    originalClass: "zero-carrier",
    patch: { terminal: "contained-reambiguated" },
    transition: { kind: "re-ambiguity-observed", cause: "028-era re-observation (count 2, no evidence block)" },
  });
  const row = await readCreateIntent(w.state, "int-029-legacy-028");
  assert.ok(row !== null);
  assert.ok(row.containment === undefined);
  return row;
}

function rawRowBytes(w: EngineWorld, intentId: string): string {
  return readFileSync(join(w.stateDir, "intents", `${intentId}.json`), "utf8");
}

test("029 legacy rows — both eras appear in the accounting, honestly noted, with NO remediation paths", async () => {
  const w = await buildWorld("zero-carrier-collision");
  try {
    await seedCheckpoints(w, readExpectedJson<Record<string, Checkpoint>>(w, "checkpoint-seed.json"));
    await seedLegacy027(w);
    await seedLegacy028(w);

    const engine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
    const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    const planRun = derivePlanReportRunId(plan.planId, w.clock);
    const doc = JSON.parse(
      readFileSync(join(w.state.paths.reports, planRun, "report.json"), "utf8"),
    ) as {
      containments?: {
        count: number;
        entries: Array<{ intentId: string; note?: string; remediation: string[]; conflictingTitles?: string[] }>;
      };
    };
    assert.ok(doc.containments !== undefined, "the projection is present while legacy rows stand contained");
    const l27 = doc.containments.entries.find((e) => e.intentId === "int-029-legacy-027");
    const l28 = doc.containments.entries.find((e) => e.intentId === "int-029-legacy-028");
    assert.ok(l27 !== undefined && l28 !== undefined, "NEITHER legacy row is hidden (FR-007)");
    assert.equal(l27.note, "legacy-contained");
    assert.equal(l28.note, "legacy-contained");
    assert.deepEqual(l27.remediation, [], "frozen legacy rows name NO remediation paths (Q3)");
    assert.deepEqual(l28.remediation, []);
    assert.equal(l27.conflictingTitles, undefined, "titles are named only where stored — legacy rows store none");
    assert.equal(l28.conflictingTitles, undefined);
    void plan;
  } finally {
    await w.dispose();
  }
});

test("029 legacy rows — un-containment throws; the trigger always says remain; bytes NEVER change", async () => {
  const w = await buildWorld("zero-carrier-collision");
  try {
    await seedCheckpoints(w, readExpectedJson<Record<string, Checkpoint>>(w, "checkpoint-seed.json"));
    const l27 = await seedLegacy027(w);
    const l28 = await seedLegacy028(w);

    // The writer refuses them by precondition (C12.2.2/C12.2.3).
    const proof = {
      trigger: "evidence-change" as const,
      runId: "run-any",
      currentTitle: "sync-demo: Whatever",
      collisionTitlesAtDecision: [],
    };
    await assert.rejects(() => uncontainCreateIntent(w.state, l27.intentId, proof), /containment evidence absent/);
    await assert.rejects(() => uncontainCreateIntent(w.state, l28.intentId, proof), /containment evidence absent/);

    // The evaluator decides "remain contained" for every current-plan shape.
    const derived = planDerivedTitles(await (async () => {
      const engine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
      return engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    })());
    for (const row of [l27, l28]) {
      assert.equal(evaluateUncontainment(row, derived, "run-x").uncontain, false);
      assert.equal(evaluateUncontainment(row, [], "run-x").uncontain, false);
    }

    // Bytes: a plan run AND a gated apply run leave the legacy row files
    // byte-identically serialized (no 029 path rewrites frozen eras).
    const before27 = rawRowBytes(w, l27.intentId);
    const before28 = rawRowBytes(w, l28.intentId);
    const engine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
    const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    await engine.applySyncPlan(plan, {
      applyFlag: true,
      confirmationKey: w.config.confirmationKey,
      acceptLowConfidence: plan.lowConfidencePresent,
      planReference: plan.planId,
    });
    assert.equal(rawRowBytes(w, l27.intentId), before27, "027-era row bytes unchanged after a full apply");
    assert.equal(rawRowBytes(w, l28.intentId), before28, "028-era row bytes unchanged after a full apply");
  } finally {
    await w.dispose();
  }
});
