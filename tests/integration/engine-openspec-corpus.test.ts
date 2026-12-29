/**
 * 031 T009 [US1] — the OpenSpec corpus world (quickstart scenario b; SC-001/SC-003).
 *
 * Hand-authored 112-change shape (025 precedent — zero clones): one feature per change
 * (dated for archives), the SAME checkbox text in every file so the 026 per-feature
 * prefix is the only thing separating presented titles. Asserts: 112 distinct features;
 * every created title begins `<change-id>: ` exactly once; ZERO multi-carrier
 * dispatch-gate containments; census `totalGroups === 0`; re-apply is a zero-action
 * fixpoint; the two same-name dated archives stay distinct features (US1 AC3); the
 * built-in `templates` exclusion and the placeholder guard yield zero tasks (US3
 * assertions ride the same world per quickstart b.1 — green from Phase 5).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import type { GateRequest } from "task-linear-sync/gates";
import type { CreateIssueInput } from "task-linear-sync/ports";

import { attachEngine, buildWorld, callsOf, callsSince, type EngineWorld } from "../helpers/engine-harness.js";
import { createSyncEngine } from "../../src/engine/create.js";

const CHANGES = 112;
const TASKS_PER_FILE = 3; // title heading + two checkboxes

function gates(world: EngineWorld, lowConfidencePresent: boolean): GateRequest {
  return { applyFlag: true, confirmationKey: world.config.confirmationKey, acceptLowConfidence: lowConfidencePresent };
}

test("031 corpus: plan derives one feature per change — 112 features, census-clean, hygiene clean", async () => {
  const w = await buildWorld("openspec-corpus-shape");
  try {
    const engine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
    const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });

    assert.equal(plan.entries.length, CHANGES * TASKS_PER_FILE, "112 changes × 3 tasks (US1 AC1)");
    const features = new Set(plan.entries.map((e) => e.featureName));
    assert.equal(features.size, CHANGES, "112 DISTINCT Feature_Names — deepest-marker derivation (FR-001)");
    assert.ok(features.has("change-001"), "live change folders derive their change id");
    for (const forbidden of ["changes", "openspec", "specs", "templates", "archive"]) {
      assert.ok(!features.has(forbidden), `no entry may derive the literal marker word '${forbidden}' (FR-001/FR-003)`);
    }
    assert.ok(
      features.has("2026-01-01-flush") && features.has("2026-02-02-flush"),
      "US1 AC3: two dated same-name archives are two distinct features",
    );
    assert.equal(
      plan.entries.filter((e) => e.filePath.includes("/templates/")).length,
      0,
      "the built-in `templates` exclusion yields zero tasks with zero consumer config (FR-008)",
    );
    assert.equal(
      plan.entries.filter((e) => e.filePath.includes("_scratch")).length,
      0,
      "the placeholder-only file yields zero tasks (FR-009)",
    );

    // Census (scenario f parity on the corpus): JSON always present, zero groups (FR-010).
    const { buildPlanReportJson } = await import("../../src/engine/report.js");
    const report = buildPlanReportJson(plan);
    assert.deepEqual(report.duplicateTitleCensus, { totalGroups: 0, projects: [] }, "SC-004: a clean corpus plans with totalGroups 0");
  } finally {
    await w.dispose();
  }
});

test("031 corpus: apply creates per-feature-prefixed issues with zero containments; re-apply converges", async () => {
  const w = await buildWorld("openspec-corpus-shape");
  try {
    const engine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
    const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    const applied = await engine.applySyncPlan(plan, gates(w, plan.lowConfidencePresent));
    assert.equal(applied.status, "applied");
    assert.ok(
      applied.operations.every((o) => o.status !== "failed"),
      `no op may fail in the healthy corpus: ${JSON.stringify(applied.operations.filter((o) => o.status === "failed").slice(0, 3))}`,
    );

    const created = callsOf(w, "createIssue").map((r) => r.args[0] as CreateIssueInput);
    assert.equal(created.length, CHANGES * TASKS_PER_FILE, "one issue per task");
    for (const input of created) {
      const [prefix, rest, ...extra] = input.title.split(": ");
      assert.ok(extra.length === 0, `title '${input.title}' carries the feature prefix more than once (FR-007)`);
      assert.ok(
        prefix === "_scratch" || prefix.startsWith("change-") || /^2026-\d{2}-\d{2}-/.test(prefix),
        `title '${input.title}' must begin with its change-id prefix exactly once (026 composition)`,
      );
      assert.ok(rest !== undefined && rest.length > 0, `title '${input.title}' keeps its base after the prefix`);
    }

    // SC-001: zero dispatch-gate containments — the run report carries NO containment projection.
    const runReport = JSON.parse(readFileSync(applied.reportPaths!.json, "utf8")) as {
      containments?: { count: number };
      duplicateTitleCensus: { totalGroups: number };
    };
    assert.equal(runReport.containments, undefined, "zero containments observable ⇒ projection absent (029 posture) — SC-001");
    assert.equal(runReport.duplicateTitleCensus.totalGroups, 0, "the run report agrees: zero cross-feature duplicate titles");

    // SC-003: re-apply over unchanged inputs ⇒ zero creates, zero updates, zero containments.
    const mark = w.calls.length;
    const engine2 = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
    const plan2 = await engine2.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    assert.deepEqual(plan2.entries.filter((e) => e.decision !== "no-change"), [], "zero pending actions on unchanged input");
    const applied2 = await engine2.applySyncPlan(plan2, gates(w, plan2.lowConfidencePresent));
    assert.equal(callsSince(w, mark).filter((c) => c.method === "createIssue").length, 0, "zero creates on re-apply");
    assert.equal(callsSince(w, mark).filter((c) => c.method === "updateIssue").length, 0, "zero updates on re-apply");
    const rr2 = JSON.parse(readFileSync(applied2.reportPaths!.json, "utf8")) as { containments?: unknown };
    assert.equal(rr2.containments, undefined, "zero containments on re-apply");
  } finally {
    await w.dispose();
  }
});
