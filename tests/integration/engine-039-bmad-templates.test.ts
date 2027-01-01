/**
 * Feature 039 (T017 [P] [US3]) — a BMAD method/tool-distribution repo parses to ZERO
 * task records, yields ZERO features, and the PERSISTED plan report carries the counted
 * `bmadDiscovery` declared-zero observation (spec US3, SC-003/SC-004; quickstart
 * scenario C; contracts/bmad-output-layout.md C4.3/C4.4/C5). The key is asserted on the
 * engine's own artifacts (C5.3 — the single `buildReportJson` seam feeds every surface;
 * re-deriving `buildPlanReportJson(plan)` without options would be vacuous). Contrast
 * pins: a run with recognized stories (US1 world) and a non-BMAD world (open-spec) carry
 * NO key — the three maintainer states are mutually exclusive (C5.2).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import type { BmadDiscovery } from "../../src/engine/report.js";
import { attachEngine, buildWorld, type EngineWorld } from "../helpers/engine-harness.js";
import { createSyncEngine } from "../../src/engine/create.js";

interface ReportShape {
  bmadDiscovery?: BmadDiscovery;
}

/** The engine's persisted plan report for the latest (single) build. */
function persistedPlanReport(w: EngineWorld): { json: ReportShape; markdown: string } {
  const dirs = readdirSync(w.state.paths.reports);
  assert.equal(dirs.length, 1, "one persisted report directory");
  const json = JSON.parse(readFileSync(join(w.state.paths.reports, dirs[0]!, "report.json"), "utf8")) as ReportShape;
  const markdown = readFileSync(join(w.state.paths.reports, dirs[0]!, "report.md"), "utf8");
  return { json, markdown };
}

test("039 US3: template-only method repo — zero records, zero features, declared zero present", async () => {
  const w = await buildWorld("bmad-method-templates");
  try {
    const engine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
    const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    assert.equal(plan.entries.length, 0, "SC-003: template trees yield zero task records AND zero features (no phantom lanes)");

    const { json: report, markdown } = persistedPlanReport(w);
    assert.ok(report.bmadDiscovery, "C5.1: BMAD evidence with zero bound task documents ⇒ the key is PRESENT");
    const key = report.bmadDiscovery!;
    assert.ok(key.count >= 1, "counted observation (C5.1)");
    const observation = key.observations.find((o) => o.kind === "artifacts-seen-none-bound");
    assert.ok(observation, "the templates seen under bmad roots are named");
    assert.ok(observation.seenPaths.includes("bmad-method/workflows/templates"), "template subtree path is named");
    assert.ok(observation.seenPaths.includes("bmad-method/templates"), "second template subtree path is named");
    assert.ok(observation.seenPaths.includes("_bmad"), "the marker is named among what was seen (trailing slash normalized)");
    assert.ok(observation.reason.length > 0);
    for (const path of observation.seenPaths) {
      assert.ok(!/\{|\[ \]/.test(path), "C5.4: seenPaths are PATHS only — never file contents");
    }
    assert.match(markdown, /## BMAD Discovery/, "the projection renders on the markdown surface too");
  } finally {
    await w.dispose();
  }
});

test("039 US3 contrast pins: recognized stories ⇒ absent; non-BMAD repo ⇒ absent (C5.2 three-state triage)", async () => {
  for (const world of ["bmad-output-stories", "openspec-heading-less"] as const) {
    const w = await buildWorld(world);
    try {
      const engine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
      await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
      const { json: report } = persistedPlanReport(w);
      assert.ok(!("bmadDiscovery" in report), `${world}: no declared-zero observation (absent, never empty)`);
    } finally {
      await w.dispose();
    }
  }
});
