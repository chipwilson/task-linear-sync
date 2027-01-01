/**
 * Feature 039 (T003, FR-009/SC-005; contracts/bmad-output-layout.md C6.1) — the
 * `docs/bmad/{prd,architecture,tasks.md}` trio byte-identity pin: classic bmad-layout
 * discovery + plan + run report MUST re-serialize byte-identically to the baseline
 * recorded on pre-039 code (volatility-stripped, 029/032 mechanism). Feature 039's
 * `_bmad-output/` root, story-doc recognition, precedence pass, exclusions, and
 * `bmadDiscovery` projection change NOTHING here — the trio binds bmad task documents,
 * so the declared-zero key stays ABSENT (contract C5.2) and the report stays the 0.14.x
 * shape. Fixture drift fails; regenerate deliberately with `UPDATE_039_FIXTURES=1`
 * (an amendment act, never a silent refresh). Hermetic: fake port, injected clock.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import type { GateRequest } from "task-linear-sync/gates";

import { buildWorld, type EngineWorld } from "../helpers/engine-harness.js";
import { createSyncEngine } from "../../src/engine/create.js";

const FIXTURE_DIR = join(process.cwd(), "tests", "fixtures", "reports", "039-bmad-trio-additivity");

function gates(w: EngineWorld, plan: { lowConfidencePresent: boolean }): GateRequest {
  return { applyFlag: true, confirmationKey: w.config.confirmationKey, acceptLowConfidence: plan.lowConfidencePresent };
}

/** Byte-baseline document: volatile identity fields stripped (029/032 mechanism). */
function stable(doc: unknown): string {
  const clone = structuredClone(doc) as Record<string, unknown>;
  const strip = (node: unknown): void => {
    if (Array.isArray(node)) return node.forEach(strip);
    if (node !== null && typeof node === "object") {
      const obj = node as Record<string, unknown>;
      for (const key of ["planId", "generatedAt", "runId", "repositoryRoot", "intentId", "attestedAbsentAt", "acceptedAt"]) delete obj[key];
      Object.values(obj).forEach(strip);
    }
  };
  strip(clone);
  return JSON.stringify(clone, null, 2) + "\n";
}

function assertFixture(name: string, content: string): void {
  const path = join(FIXTURE_DIR, name);
  if (process.env.UPDATE_039_FIXTURES === "1" || !existsSync(path)) {
    mkdirSync(FIXTURE_DIR, { recursive: true });
    writeFileSync(path, content);
    if (process.env.UPDATE_039_FIXTURES === "1") return;
  }
  assert.equal(content, readFileSync(path, "utf8"), `fixture drift for '${name}' — the classic bmad trio must stay byte-identical (FR-009/SC-005)`);
}

test("039 trio layout — plan + run report byte-identical to the pre-039 baseline; no bmadDiscovery key", async () => {
  const w = await buildWorld("bmad-trio-docs");
  try {
    const engine = createSyncEngine({ ...w.deps }, { keyProvider: w.keyProvider });
    const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });

    // The trio really is a bmad world: 12 checkbox tasks under Feature_Name 'bmad'
    // plus the h1 container cell (suppressed by the default container policy).
    assert.equal(plan.entries.filter((e) => e.frameworkId === "bmad").length, 13, "12 task cells + the h1 container cell");
    assert.equal(plan.entries.filter((e) => e.frameworkId === "bmad" && e.decision !== "suppressed-container").length, 12, "12 task cells, none fabricated");

    // The PERSISTED plan report is the C5.3 authority — rebuilding via
    // buildPlanReportJson(plan) without options never sees discovery evidence.
    const dirsBefore = existsSync(w.state.paths.reports) ? readdirSync(w.state.paths.reports) : [];
    assert.equal(dirsBefore.length, 1, "the plan build persists exactly one report");
    const planReport = JSON.parse(readFileSync(join(w.state.paths.reports, dirsBefore[0]!, "report.json"), "utf8")) as Record<string, unknown>;
    assert.ok(!("bmadDiscovery" in planReport), "C5.2: bmad task documents bind ⇒ the declared-zero key is ABSENT from the plan report");
    assertFixture("plan-report.json", stable(planReport));

    const applied = await engine.applySyncPlan(plan, gates(w, plan));
    assert.equal(applied.status, "applied");

    const runDirs = readdirSync(w.state.paths.reports).filter((d) => !dirsBefore.includes(d));
    assert.equal(runDirs.length, 1, "one run report");
    const raw = readFileSync(join(w.state.paths.reports, runDirs[0]!, "report.json"), "utf8");
    const runReport = JSON.parse(raw) as unknown;
    assertFixture("run-report.json", stable(runReport));
    assert.ok(!("bmadDiscovery" in (runReport as Record<string, unknown>)), "C5.2: the apply run report also carries NO declared-zero key");
  } finally {
    await w.dispose();
  }
});
