/**
 * T006/T007/T017 [US1/US3] — 038 archive-root discovery + policy lane over committed and
 * runtime fixture trees (contracts/superpowers-archive-root.md C1/C2/C5,
 * contracts/archived-plans-policy.md C2, contracts/archive-exclusion-report.md C1–C2;
 * spec US1/US3 acceptance; data-model §2).
 *
 * Lanes:
 *  1. include (default): archive-only repo claims both plans with archive-root detection,
 *     date-stripped feature names, per-document parse parity with the SAME bytes served
 *     from the live root, templates/decoys unclaimed, observation ABSENT.
 *  2. exclude: archive claims removed pre-read and declared (ascending paths); templates
 *     are never counted (never claimed); live claims untouched; empty/absent archive ⇒
 *     observation ABSENT under both policies.
 *  3. the two zero-signal states: excluded (observation present) vs no-plans (absent).
 *  4. engine lane: the plan carries the projection; the report renders the section IFF
 *     present (byte-identical include reports).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { builtInDefaults } from "task-linear-sync/config";
import { builtInAdapters, discoverTaskFiles } from "task-linear-sync/discovery";
import type { DiscoveryResult } from "task-linear-sync/discovery";
import type { TaskFileAdapter } from "task-linear-sync/parsing";
import { parseTaskFile } from "task-linear-sync/parsing";

import { withTempTree, type TreeSpec } from "../helpers/discovery-fixtures.js";

const WORLD_REPO = join("tests", "fixtures", "engine", "worlds", "superpowers-archive", "repo");

const excludeConfig = { ...builtInDefaults, archivedPlansPolicy: "exclude" as const };

/** 004 consumer view of the real built-in row (adapter-consumption boundary rule 2). */
const row = builtInAdapters["spec-superpower"];
const adapter = {
  id: "spec-superpower" as const,
  featureName: (filePath: string) => row.featureName(filePath),
  headingGrammar: row.headingGrammar,
  phasePattern: row.phasePattern,
  summaryPattern: row.summaryPattern,
  rollupPattern: row.rollupPattern,
  identityFileScope: row.identityFileScope,
} satisfies TaskFileAdapter;

const planBytes = (rel: string): string => readFileSync(join(WORLD_REPO, rel), "utf8");

// ── Lane 1: include (default) — the archive root is a plan source ────────────

test("038 US1: archive-only repo — both plans claimed by default config, archive-root detection, decoys absent (C1, SC-001)", async () => {
  const result = await discoverTaskFiles({ repositoryRoot: WORLD_REPO, config: builtInDefaults, gitContext: false });
  assert.deepEqual(
    result.files.map((f) => f.filePath),
    ["docs/archive/plans/2026-11-01-sync.md", "docs/archive/plans/2026-11-02-auth.md"],
    "exactly the two archived plans — the templates/ subtree and docs/archive/specs/ decoy are claimed by nothing (C5.2/C1.3)",
  );
  for (const file of result.files) {
    assert.equal(file.frameworkId, "spec-superpower");
    assert.equal(file.detection.via, "path");
    assert.equal(file.detection.matchedPattern, "docs/archive/plans/");
    assert.ok(file.featureName !== undefined && file.featureName !== "plans" && file.featureName !== "archive", "directory words never name a feature (C2.1)");
  }
  assert.equal(
    result.files.find((f) => f.filePath.endsWith("2026-11-02-auth.md"))?.featureName,
    "auth",
    "date-stripped stem names the feature under the archive root exactly as under the live root",
  );
  assert.equal(result.excludedArchivedPlans, undefined, "default include — no observation (absence means absence)");
});

test("038 US1: archived documents parse identically to the SAME bytes served from the live root — tasks, ids, titles, checkboxes (C5.1, FR-004)", async () => {
  for (const name of ["2026-11-01-sync.md", "2026-11-02-auth.md"] as const) {
    const bytes = planBytes(`docs/archive/plans/${name}`);
    const live = parseTaskFile(`docs/superpowers/plans/${name}`, bytes, adapter, builtInDefaults);
    const archived = parseTaskFile(`docs/archive/plans/${name}`, bytes, adapter, builtInDefaults);
    assert.ok(live.file.tasks.length >= 3, "the fixture plans carry real Task N headings");
    assert.deepEqual(
      archived.file.tasks.map((t) => [t.localTaskId, t.title, t.lineNumber]),
      live.file.tasks.map((t) => [t.localTaskId, t.title, t.lineNumber]),
      `${name}: task ids/titles/positions identical across roots`,
    );
    assert.deepEqual(archived.exclusions, live.exclusions, `${name}: step-checkbox rollup exclusions identical across roots`);
    assert.ok(
      archived.exclusions.some((e) => e.reason === "rollup") && archived.exclusions.length > 0,
      `${name}: step checkboxes are mirrored content, never tasks (018 Rule 4, riding along unchanged)`,
    );
  }
});

test("038 US1: placeholder parity — a comment-only task title excluded under the live root is excluded under the archive root too (C5.2, FR-012)", () => {
  const content = "#### Task 1: <!-- hidden -->\n\n#### Task 2: Real work\n";
  const live = parseTaskFile("docs/superpowers/plans/2026-11-09-parity.md", content, adapter, builtInDefaults);
  const archived = parseTaskFile("docs/archive/plans/2026-11-09-parity.md", content, adapter, builtInDefaults);
  assert.equal(live.file.tasks.length, 1, "the placeholder heading never becomes a task");
  assert.deepEqual(
    archived.file.tasks.map((t) => [t.title, t.lineNumber]),
    live.file.tasks.map((t) => [t.title, t.lineNumber]),
    "the placeholder exclusion rides along under the archive root byte-identically",
  );
  assert.ok(archived.exclusions.some((e) => e.reason === "placeholder"));
});

// ── Lane 2: exclude — declared, counted, never silent ────────────────────────

test("038 US3: exclude — archive claims removed pre-read and declared ascending; observation shape per data-model §2 (C2.1)", async () => {
  const result: DiscoveryResult = await discoverTaskFiles({ repositoryRoot: WORLD_REPO, config: excludeConfig, gitContext: false });
  assert.deepEqual(result.files, [], "zero archived features reach the plan");
  assert.deepEqual(result.excludedArchivedPlans, [
    "docs/archive/plans/2026-11-01-sync.md",
    "docs/archive/plans/2026-11-02-auth.md",
  ], "counted, declared observation naming the files, ascending byte order — the template file is NOT counted (it was never a claim, C2.4)");
});

test("038 US3: exclude keeps live claims untouched and the two zero-signal states distinguishable (C2.2, SC-003)", async () => {
  const tree: TreeSpec = [
    { kind: "file", path: "docs/superpowers/plans/2026-11-09-live.md", content: "#### Task 1: Live only\n" },
    { kind: "file", path: "docs/archive/plans/2026-12-02-archived.md", content: "#### Task 1: Archived only\n" },
  ];
  await withTempTree("038-mixed-roots", tree, async (root) => {
    const excluded = await discoverTaskFiles({ repositoryRoot: root, config: excludeConfig, gitContext: false });
    assert.deepEqual(excluded.files.map((f) => f.filePath), ["docs/superpowers/plans/2026-11-09-live.md"], "the live root is unaffected by the policy (C2.2)");
    assert.deepEqual(excluded.excludedArchivedPlans, ["docs/archive/plans/2026-12-02-archived.md"]);

    const included = await discoverTaskFiles({ repositoryRoot: root, config: builtInDefaults, gitContext: false });
    assert.equal(included.files.length, 2, "both roots contribute in one run (US1-AC4)");
    assert.equal(included.excludedArchivedPlans, undefined);
  });

  const nothing = await withTempTree("038-no-plans", [{ kind: "file", path: "docs/readme.md", content: "hi\n" }], (root) =>
    discoverTaskFiles({ repositoryRoot: root, config: builtInDefaults, gitContext: false }),
  );
  assert.deepEqual(nothing.files, [], "no-plans repo — zero features");
  assert.equal(nothing.excludedArchivedPlans, undefined, "and NO observation: distinguishable from the excluded state (C2.1/C2.2)");
});

test("038 US3: empty or absent archive root yields NO observation under either policy (C2.2)", async () => {
  await withTempTree("038-empty-archive", [{ kind: "dir", path: "docs/archive/plans" }], async (root) => {
    for (const config of [builtInDefaults, excludeConfig] as const) {
      const result = await discoverTaskFiles({ repositoryRoot: root, config, gitContext: false });
      assert.deepEqual(result.files, []);
      assert.equal(result.excludedArchivedPlans, undefined, "nothing to say — field absent, never empty");
    }
  });
});

// ── Lane 4: engine + report projection ───────────────────────────────────────

test("038 US3: the plan carries the projection and the report renders the section IFF present; include reports stay clean (archive-exclusion-report.md C1/C2)", async () => {
  const { buildPlanReportJson, renderPlanReportMarkdown } = await import("task-linear-sync/engine");
  const { buildWorld, attachEngine } = await import("../helpers/engine-harness.js");
  const { createSyncEngine } = await import("../../src/engine/create.js");
  const w = await buildWorld("superpowers-archive", { config: { archivedPlansPolicy: "exclude" } });
  try {
    const engine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
    const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    assert.ok(plan.archivedPlanExclusions, "projection rides the plan");
    assert.equal(plan.archivedPlanExclusions.count, plan.archivedPlanExclusions.files.length);
    assert.equal(plan.archivedPlanExclusions.count, 2);
    assert.deepEqual(plan.archivedPlanExclusions.files, [
      "docs/archive/plans/2026-11-01-sync.md",
      "docs/archive/plans/2026-11-02-auth.md",
    ]);
    assert.equal(plan.entries.length, 0, "zero archived features planned under exclude");

    const report = buildPlanReportJson(plan);
    assert.deepEqual(report.archivedPlanExclusions, plan.archivedPlanExclusions);
    const markdown = renderPlanReportMarkdown(report);
    assert.match(markdown, /## Archived Plan Exclusions/);
    assert.match(markdown, /2 archived plans excluded by `archivedPlansPolicy: "exclude"`/);
    assert.match(markdown, /`docs\/archive\/plans\/2026-11-01-sync\.md`/);

    // include over the same world: no features absent, no projection, no section.
    const w2 = await buildWorld("superpowers-archive");
    try {
      const engine2 = attachEngine(w2, createSyncEngine, { keyProvider: w2.keyProvider });
      const plan2 = await engine2.buildSyncPlan({ repositoryRoot: w2.repositoryRoot });
      assert.equal(plan2.archivedPlanExclusions, undefined);
      assert.ok(plan2.entries.length > 0, "the archived plans sync as real features under the default");
      const report2 = buildPlanReportJson(plan2);
      assert.equal(report2.archivedPlanExclusions, undefined);
      assert.ok(!renderPlanReportMarkdown(report2).includes("## Archived Plan Exclusions"));
    } finally {
      await w2.dispose();
    }
  } finally {
    await w.dispose();
  }
});
