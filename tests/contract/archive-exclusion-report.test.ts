/**
 * T018 [US3] — contract suite for the `archivedPlanExclusions` projection (feature 038;
 * contracts/archive-exclusion-report.md C1–C2; data-model §5):
 *  - schema validity at the FROZEN 002 plan-report schema (amended by A-038-2,
 *    additionalProperties:false at every level — the field must be declared, not drifted);
 *  - presence rules — present iff >=1 excluded, `count === files.length`, ABSENT (not
 *    empty, never `count: 0`) otherwise;
 *  - determinism — identical inputs ⇒ byte-identical plans/reports;
 *  - the markdown section renders iff the projection is present.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { assertSchemaValid, type JsonSchema } from "../helpers/json-schema-mini.js";

import { buildWorld, attachEngine } from "../helpers/engine-harness.js";
import { buildPlanReportJson, renderPlanReportMarkdown } from "task-linear-sync/engine";
import { createSyncEngine } from "../../src/engine/create.js";

const pkgRoot = fileURLToPath(new URL("../../../", import.meta.url));
const planReportSchema = JSON.parse(
  readFileSync(new URL("specs/002-core-domain-contracts/contracts/plan-report.schema.json", `file://${pkgRoot}`), "utf8"),
) as JsonSchema;

async function planOver(config: { archivedPlansPolicy?: "exclude" | "include" } = {}) {
  const w = await buildWorld("superpowers-archive", {
    config: config.archivedPlansPolicy === undefined ? undefined : config,
  });
  try {
    const engine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
    return await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
  } finally {
    await w.dispose();
  }
}

test("038 A-038-2 — the frozen plan-report schema DECLARES archivedPlanExclusions (count>=1, files minItems 1, closed object)", () => {
  const prop = (planReportSchema.properties as Record<string, JsonSchema>).archivedPlanExclusions;
  assert.ok(prop, "amendment A-038-2 landed in the frozen schema");
  assert.deepEqual(prop.required, ["count", "files"]);
  assert.equal(prop.additionalProperties, false);
  const props = prop.properties as Record<string, JsonSchema>;
  assert.equal(props.count?.minimum, 1, "never count: 0 — presence implies a counted exclusion");
  assert.equal(props.files?.minItems, 1, "never an empty files array");
});

test("038 C1/C2 — excluded run: projection present, counted, schema-valid, section rendered; include run: field ABSENT", async () => {
  const excluded = await planOver({ archivedPlansPolicy: "exclude" });
  assert.ok(excluded.archivedPlanExclusions);
  assert.equal(excluded.archivedPlanExclusions.count, excluded.archivedPlanExclusions.files.length, "C1.2: count === files.length");
  assert.ok(excluded.archivedPlanExclusions.count >= 1);
  const report = buildPlanReportJson(excluded);
  assert.deepEqual(report.archivedPlanExclusions, excluded.archivedPlanExclusions, "C1: copied verbatim from the plan");
  assertSchemaValid(report, planReportSchema, "excluded-archive plan report");
  const markdown = renderPlanReportMarkdown(report);
  assert.match(markdown, /## Archived Plan Exclusions/u);
  assert.match(markdown, /excluded by `archivedPlansPolicy: "exclude"`/u);
  for (const file of excluded.archivedPlanExclusions.files) assert.ok(markdown.includes(`\`${file}\``), `C1.1: filenames listed (${file})`);

  const included = await planOver();
  assert.equal(included.archivedPlanExclusions, undefined, "C2.2: include ⇒ the field is absent on the plan");
  const report2 = buildPlanReportJson(included);
  assert.ok(!("archivedPlanExclusions" in report2), "C2.2: absent in the report JSON — never null, never empty");
  assert.ok(!renderPlanReportMarkdown(report2).includes("## Archived Plan Exclusions"), "no section");
  assertSchemaValid(report2, planReportSchema, "include plan report (unchanged shape)");
});

test("038 C1.3 — determinism: identical inputs ⇒ identical plan and report bytes", async () => {
  const w = await buildWorld("superpowers-archive", { config: { archivedPlansPolicy: "exclude" } });
  try {
    const engine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
    const a = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    const b = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    assert.equal(a.planId, b.planId, "same inputs ⇒ same plan (constitution IV)");
    assert.deepEqual(buildPlanReportJson(a), buildPlanReportJson(b), "same inputs ⇒ identical report documents");
  } finally {
    await w.dispose();
  }
});
