/**
 * 031 T010 [US1] — census projection end-to-end (quickstart scenario f). The seeded
 * fixture (`tests/fixtures/repos/plan/duplicate-census-seeded`) runs under the `plain`
 * title preset — the 026 escape hatch where cross-feature same-text tasks DO collide at
 * the gate, which is exactly the pollution the census must surface: `totalGroups === 1`
 * with BOTH contributing featureNames, while the genuine intra-feature repeat ("Stand up
 * metrics" ×2 in change-alpha) never counts. The JSON projection is always present
 * (`0` on clean corpora, the markdown section absent); the seeded plan renders the
 * `## Duplicate Title Census` section (absence ≠ zero, C3.1/C3.2).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { cp, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { attachEngine, buildWorld, type EngineWorld } from "../helpers/engine-harness.js";
import { buildPlanReportJson, renderPlanReportMarkdown } from "../../src/engine/report.js";
import { createSyncEngine } from "../../src/engine/create.js";

const SEEDED = join(process.cwd(), "tests", "fixtures", "repos", "plan", "duplicate-census-seeded");

/** `plain` preset — presented titles are the undecorated base texts (026 SC-004 hatch). */
const WORLD = {
  clock: "2026-01-01T00:00:00.000Z",
  teams: [
    {
      key: "TEAM-A",
      id: "ac000000-0000-4000-8000-000000000101",
      projects: [{ id: "proj-alpha", name: "Project Alpha" }],
      workflowStates: [
        { id: "ac000000-0000-4000-8000-000000000201", name: "Backlog", type: "backlog" },
        { id: "ac000000-0000-4000-8000-000000000202", name: "Todo", type: "todo" },
        { id: "ac000000-0000-4000-8000-000000000203", name: "Done", type: "completed" },
        { id: "ac000000-0000-4000-8000-000000000204", name: "In Progress", type: "started" },
        { id: "ac000000-0000-4000-8000-000000000205", name: "Canceled", type: "canceled" },
      ],
    },
  ],
  config: {
    teams: {
      "TEAM-A": {
        projects: ["proj-alpha"],
        workflowStates: {
          backlog: "Backlog",
          todo: "Todo",
          done: "Done",
          completedTypes: ["completed"],
          ignoredTypes: ["canceled", "duplicate"],
        },
      },
    },
    defaultTeamKey: "TEAM-A",
    defaultProject: "proj-alpha",
    confirmationKey: "SYNC",
    descriptionNormalizationProfile: "default",
    issueTitlePreset: "plain",
  },
} as const;

async function seededWorld(): Promise<{ w: EngineWorld; scratch: string }> {
  const scratch = await mkdtemp(join(tmpdir(), "tls-031-census-"));
  await writeFile(join(scratch, "world.json"), JSON.stringify(WORLD), "utf8");
  await cp(SEEDED, join(scratch, "repo"), { recursive: true });
  return { w: await buildWorld(scratch), scratch };
}

test("031 census scenario f: seeded cross-feature pair yields totalGroups 1 listing both features; intra-feature repeat excluded", async () => {
  const { w, scratch } = await seededWorld();
  try {
    const engine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
    const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    const report = buildPlanReportJson(plan);

    assert.deepEqual(
      report.duplicateTitleCensus.projects,
      [
        {
          teamKey: "TEAM-A",
          project: "proj-alpha",
          groups: [{ normalizedTitle: "wire the audit log", count: 2, featureNames: ["change-alpha", "change-beta"] }],
        },
      ],
      "the cross-feature pair counts; 'Stand up metrics' (×2, same feature) and the two distinct plan headings never count",
    );
    assert.equal(report.duplicateTitleCensus.totalGroups, 1);

    const markdown = renderPlanReportMarkdown(report);
    assert.ok(markdown.includes("## Duplicate Title Census"), "≥1 group renders the markdown section");
    assert.ok(markdown.includes("wire the audit log"), "the section names the colliding normalized title");
  } finally {
    await w.dispose();
    await rm(scratch, { recursive: true, force: true });
  }
});

test("031 census: a clean corpus plans with JSON totalGroups 0 and NO markdown section (absence ≠ zero)", async () => {
  const w = await buildWorld("openspec-corpus-shape");
  try {
    const engine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
    const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    const report = buildPlanReportJson(plan);
    assert.deepEqual(report.duplicateTitleCensus, { totalGroups: 0, projects: [] }, "JSON projection present with 0 — SC-004");
    assert.ok(!renderPlanReportMarkdown(report).includes("## Duplicate Title Census"), "the section renders IFF ≥1 group");
  } finally {
    await w.dispose();
  }
});
