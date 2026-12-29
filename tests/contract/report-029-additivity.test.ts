/**
 * Feature 029 (T034) — the additive-only contract (C13.5, mirrors the 028
 * additivity suite; quickstart Scenario 5, SC-005):
 *
 *  - the FIRST-TIME-ambiguity scenario stays byte-identical to the retained
 *    0.12.0 baseline (`tests/fixtures/reports/028-reambiguity/first-time-ambiguity.json`)
 *    and carries NO 029 surfaces (C13.5.1);
 *  - the re-ambiguity-terminal scenario differs from the retained 028 baseline
 *    ONLY by the registered 029 additions: top-level `containments` and the
 *    `contained`/`containmentClass` attributes on contained `degradations`
 *    entries — stripping exactly those restores the baseline bytes (C13.5.1);
 *  - a reader typed to the PRE-029 report shape round-trips post-029 reports —
 *    unknown-field tolerance (C13.5.2);
 *  - a fully CONVERGED run emits no 029 surfaces at all: its report keys stay
 *    inside the pre-029 vocabulary (FR-011) and match the retained converged
 *    baseline (`tests/fixtures/reports/029-additivity/`) byte-for-byte
 *    (regenerate deliberately with `UPDATE_029_FIXTURES=1` — an amendment act).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import type { Checkpoint, Plan } from "task-linear-sync/domain";
import type { GateRequest } from "task-linear-sync/gates";
import type { ApplyResult, CreateIssueInput, LinearPort } from "task-linear-sync/ports";

import {
  attachEngine,
  buildWorld,
  readExpectedJson,
  seedCheckpoints,
  type EngineWorld,
} from "../helpers/engine-harness.js";

import { createSyncEngine } from "../../src/engine/create.js";

const BASELINE_028_DIR = join(process.cwd(), "tests", "fixtures", "reports", "028-reambiguity");
const FIXTURE_DIR = join(process.cwd(), "tests", "fixtures", "reports", "029-additivity");

interface ExpectedPlanEntry {
  readonly taskUuid: string;
  readonly localTaskId: string;
  readonly title: string;
}

function passingGates(world: EngineWorld, plan: Plan): GateRequest {
  return {
    applyFlag: true,
    confirmationKey: world.config.confirmationKey,
    acceptLowConfidence: plan.lowConfidencePresent,
    planReference: plan.planId,
  };
}

function failNextCreate(port: LinearPort, title: string): LinearPort {
  let armed = true;
  return {
    ...port,
    async createIssue(input: CreateIssueInput) {
      if (armed && input.title.includes(title)) {
        armed = false;
        throw new Error("connection reset mid-request");
      }
      return port.createIssue(input);
    },
  };
}

async function applyOnce(w: EngineWorld, port?: LinearPort): Promise<ApplyResult> {
  const engine =
    port === undefined
      ? attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider })
      : createSyncEngine({ ...w.deps, port }, { keyProvider: w.keyProvider });
  const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
  return engine.applySyncPlan(plan, passingGates(w, plan));
}

/** The 028 suite's byte-baseline document: volatile identity fields stripped. */
function stableReport(w: EngineWorld, runId: string): string {
  const raw = readFileSync(join(w.state.paths.reports, runId, "report.json"), "utf8");
  const doc = JSON.parse(raw) as Record<string, unknown>;
  const strip = (node: unknown): void => {
    if (Array.isArray(node)) return node.forEach(strip);
    if (node !== null && typeof node === "object") {
      const obj = node as Record<string, unknown>;
      for (const key of ["planId", "generatedAt", "runId", "repositoryRoot", "intentId", "spawnedFromIntentId", "duplicateTitleCensus"]) delete obj[key];
      Object.values(obj).forEach(strip);
    }
  };
  strip(doc);
  return JSON.stringify(doc, null, 2) + "\n";
}

/** Remove EXACTLY the registered 029 additions (C13.5.1's whitelist) plus the registered
 *  031 addition (`duplicateTitleCensus`, A-031-5 amendment act). */
function strip029(docText: string): string {
  const doc = JSON.parse(docText) as Record<string, unknown>;
  delete doc["containments"];
  delete doc["duplicateTitleCensus"];
  const degradations = doc["degradations"] as { entries?: Record<string, unknown>[] } | undefined;
  for (const entry of degradations?.entries ?? []) {
    delete entry["contained"];
    delete entry["containmentClass"];
  }
  return JSON.stringify(doc, null, 2) + "\n";
}

function assertFixture(name: string, content: string): void {
  const path = join(FIXTURE_DIR, name);
  if (process.env.UPDATE_029_FIXTURES === "1" || !existsSync(path)) {
    mkdirSync(FIXTURE_DIR, { recursive: true });
    writeFileSync(path, content);
    if (process.env.UPDATE_029_FIXTURES === "1") return;
  }
  assert.equal(content, readFileSync(path, "utf8"), `fixture drift for '${name}' — pre-029 fields must stay byte-identical (C13.5.1)`);
}

async function indeterminateWorld() {
  const w = await buildWorld("indeterminate-create");
  const expected = readExpectedJson<{ entries: readonly ExpectedPlanEntry[] }>(w, "plan.json");
  await seedCheckpoints(w, readExpectedJson<Record<string, Checkpoint>>(w, "checkpoint-seed.json"));
  return { w, probe: expected.entries[0]! };
}

test("C13.5.1 — the first-time-ambiguity report matches the retained 0.12.0 baseline byte-for-byte", async () => {
  const { w } = await indeterminateWorld();
  try {
    const run = await applyOnce(w);
    assert.equal(run.status, "degraded");
    const doc = stableReport(w, run.runId);
    assert.ok(!doc.includes('"containments"'), "a non-contained run carries NO 029 projection");
    assert.ok(!doc.includes('"contained"'), "a non-contained run carries NO contained attributes");
    const baseline = readFileSync(join(BASELINE_028_DIR, "first-time-ambiguity.json"), "utf8");
    assert.equal(doc, baseline, "029 leaves the pre-029 scenario bytes untouched (SC-005)");
  } finally {
    await w.dispose();
  }
});

test("C13.5.1 — the re-ambiguity-terminal report differs from the 0.12.0 baseline ONLY additively", async () => {
  const { w, probe } = await indeterminateWorld();
  try {
    await applyOnce(w);
    const run2 = await applyOnce(w, failNextCreate(w.port, probe.title));
    const doc = stableReport(w, run2.runId);

    // The additions are PRESENT (the contained run is loud)…
    assert.ok(doc.includes('"containments"'), "the projection is present on the contained run");
    const parsed = JSON.parse(doc) as { containments?: { count: number }; degradations?: { entries: Record<string, unknown>[] } };
    assert.equal(parsed.containments?.count, 1);
    const finding = parsed.degradations?.entries.find((e) => e["taskUuid"] === probe.taskUuid);
    assert.equal(finding?.["contained"], true);
    assert.equal(finding?.["containmentClass"], "zero-carrier");

    // …and stripping EXACTLY them restores the retained baseline bytes (C13.5.1).
    const baseline = readFileSync(join(BASELINE_028_DIR, "re-ambiguity-terminal.json"), "utf8");
    assert.equal(strip029(doc), strip029(baseline), "with the registered additions removed, the report is the 0.12.0 document");

    // The kind enum gained no value; count/byKind meanings unchanged (C13.3.2).
    const kinds = new Set((parsed.degradations?.entries ?? []).map((e) => String(e["kind"])));
    for (const kind of kinds) {
      assert.ok(["create-lost", "create-indeterminate", "channel-not-applied"].includes(kind), `kind '${kind}' is not pre-029`);
    }
  } finally {
    await w.dispose();
  }
});

test("C13.5.2 — a PRE-029 typed reader round-trips post-029 reports (unknown-field tolerance)", async () => {
  const { w, probe } = await indeterminateWorld();
  try {
    await applyOnce(w);
    const run2 = await applyOnce(w, failNextCreate(w.port, probe.title));
    const raw = readFileSync(join(w.state.paths.reports, run2.runId, "report.json"), "utf8");

    // The pre-029 consumer contract: the known top-level surface + entry fields.
    interface Pre029Entry {
      taskUuid: string;
      kind: string;
      cause: string;
      field?: string;
    }
    interface Pre029Report {
      degradations?: { count: number; byKind: Record<string, number>; entries: Pre029Entry[] };
    }
    const post = JSON.parse(raw) as Pre029Report & Record<string, unknown>;
    const view = (doc: Pre029Report): string =>
      JSON.stringify(
        (doc.degradations?.entries ?? []).map((e) => ({
          taskUuid: e.taskUuid,
          kind: e.kind,
          ...(e.field !== undefined ? { field: e.field } : {}),
          cause: e.cause,
        })),
      );
    const before = view(post);
    // Round-trip THROUGH the post-029 superset (parse → re-serialize → parse):
    // the unknown additions are inert to the pre-029 view.
    const after = view(JSON.parse(JSON.stringify(post)) as Pre029Report);
    assert.equal(after, before);
    assert.ok(before.includes(probe.taskUuid), "the pre-029 reader still finds the finding");
  } finally {
    await w.dispose();
  }
});

test("FR-011 — a fully CONVERGED run carries zero 029 surfaces and stays in the pre-029 vocabulary", async () => {
  // Collision world driven to containment, then converged by the SIBLING rename.
  const w = await buildWorld("zero-carrier-collision");
  try {
    await seedCheckpoints(w, readExpectedJson<Record<string, Checkpoint>>(w, "checkpoint-seed.json"));
    await applyOnce(w);
    w.clock.advanceMs(1000);
    await applyOnce(w, failNextCreate(w.port, "Probe the indeterminate gauge"));
    const tasks = join(w.repositoryRoot, "specs/sync-demo/tasks.md");
    const src = readFileSync(tasks, "utf8");
    writeFileSync(tasks, src.replace(/(- \[ \] 2\.3: (?:\[[A-Z]+-\d+\]\s+)?)probe the indeterminate gauge/, "$1Recalibrate the unrelated dial"));
    const run = await applyOnce(w);
    assert.equal(run.status, "applied");

    const doc = stableReport(w, run.runId);
    assert.ok(!doc.includes('"containments"'), "the converged report carries NO projection (ABSENT, not empty)");
    assert.ok(!doc.includes('"contained"'), "no contained attributes linger");

    // The top-level vocabulary stays inside the retained pre-029 baseline keys
    // (union over ALL three retained 028 baselines — the era's full vocabulary).
    const baselineKeys = new Set<string>();
    for (const name of ["first-time-ambiguity.json", "re-ambiguity-terminal.json", "healed-run.json"]) {
      const baseline = JSON.parse(readFileSync(join(BASELINE_028_DIR, name), "utf8")) as Record<string, unknown>;
      for (const key of Object.keys(baseline)) baselineKeys.add(key);
    }
    const convergedKeys = Object.keys(JSON.parse(doc) as Record<string, unknown>).sort();
    for (const key of convergedKeys) {
      assert.ok(baselineKeys.has(key), `converged report gained top-level key '${key}' — vocabulary must stay pre-029 (FR-011)`);
    }
    assertFixture("converged-run.json", doc);
  } finally {
    await w.dispose();
  }
});
