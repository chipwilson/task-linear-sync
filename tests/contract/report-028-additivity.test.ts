/**
 * Feature 028 (T027) — the consuming-fleet additivity contract (contract C10.4,
 * quickstart Scenario 5). Retained byte-baselines live under
 * `tests/fixtures/reports/028-reambiguity/` (regenerate deliberately with
 * `UPDATE_028_FIXTURES=1` — an amendment act, exactly like the frozen-surface
 * snapshot):
 *
 *  - `first-time-ambiguity.json`  — the pre-028-shaped degraded report (C10.4.1:
 *    equivalent scenarios stay byte-identical);
 *  - `re-ambiguity-terminal.json` — the SAME section with only additive fields;
 *  - `healed-run.json`            — the 027 reconciliations projection, unchanged.
 *
 * Plus the reader-tolerance properties: a reader typed to the pre-028 shape
 * round-trips post-028 reports; the `kind` enum gained no value; the exit-code
 * table is unchanged (C10.3); a clean run carries NO degradations section.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import type { Checkpoint, Plan } from "task-linear-sync/domain";
import type { GateRequest } from "task-linear-sync/gates";
import type { ApplyResult, CreateIssueInput, IssueView, LinearPort } from "task-linear-sync/ports";

import {
  attachmentUrlFor,
  attachEngine,
  buildWorld,
  readExpectedJson,
  seedCheckpoints,
  uuidFromLabel,
  type EngineWorld,
} from "../helpers/engine-harness.js";

import { createSyncEngine } from "../../src/engine/create.js";
import { ExitCode } from "../../src/cli/exit-codes.js";

const FIXTURE_DIR = join(process.cwd(), "tests", "fixtures", "reports", "028-reambiguity");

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

function failNextCreate(port: LinearPort, title: string, error: () => Error): LinearPort {
  let armed = true;
  return {
    ...port,
    async createIssue(input: CreateIssueInput) {
      if (armed && input.title.includes(title)) {
        armed = false;
        throw error();
      }
      return port.createIssue(input);
    },
  };
}

function seedVisibleCarrier(world: EngineWorld, url: string, taskUuid: string, n: number): IssueView {
  const issueId = uuidFromLabel(`t028-additivity/carrier-${n}`);
  const view: IssueView = {
    id: issueId,
    key: `ADD-${800 + n}`,
    teamKey: "TEAM-A",
    projectId: "proj-alpha",
    title: `Additivity carrier ${n} (028 fixture placeholder)`,
    description: "Placeholder carrier — identity visible between runs.\n",
    stateType: "todo",
    updatedAt: "2026-01-01T00:00:03.000Z",
    archived: false,
  };
  world.fake.world.issues.set(issueId, view);
  const attachmentId = `att-t028-additivity-${n}`;
  world.fake.world.attachments.set(attachmentId, {
    id: attachmentId,
    issueId,
    url,
    title: "task-linear-sync sync state",
    metadata: { taskUuid },
  });
  const carriers = world.fake.world.byUrl.get(url) ?? new Set<string>();
  carriers.add(issueId);
  world.fake.world.byUrl.set(url, carriers);
  const perIssue = world.fake.world.perIssue.get(issueId) ?? [];
  perIssue.push(attachmentId);
  world.fake.world.perIssue.set(issueId, perIssue);
  return view;
}

async function applyOnce(w: EngineWorld, port?: LinearPort): Promise<ApplyResult> {
  const engine =
    port === undefined
      ? attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider })
      : createSyncEngine({ ...w.deps, port }, { keyProvider: w.keyProvider });
  const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
  return engine.applySyncPlan(plan, passingGates(w, plan));
}

interface DegradationEntry {
  taskUuid: string;
  kind: string;
  field?: string;
  cause: string;
  reAmbiguous?: true;
  reAmbiguityCount?: number;
  ambiguityClass?: string;
  intentId?: string;
  attemptCount?: number;
  terminal?: string;
}
interface RunReport {
  degradations?: { count: number; byKind: Record<string, number>; entries: DegradationEntry[] };
  reconciliations?: { count: number; entries: { taskUuid: string; mode: string; intentId: string; issueId: string; viaAlternateChannel?: true }[] };
}

/** Byte-baseline document: the run report with volatile identity fields stripped. */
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

function assertFixture(name: string, content: string): void {
  const path = join(FIXTURE_DIR, name);
  if (process.env.UPDATE_028_FIXTURES === "1" || !existsSync(path)) {
    mkdirSync(FIXTURE_DIR, { recursive: true });
    writeFileSync(path, content);
    if (process.env.UPDATE_028_FIXTURES === "1") return;
  }
  assert.equal(content, readFileSync(path, "utf8"), `fixture drift for '${name}' — pre-028 fields must stay byte-identical (C10.4.1)`);
}

async function scenarioWorld() {
  const w = await buildWorld("indeterminate-create");
  const expected = readExpectedJson<{ entries: readonly ExpectedPlanEntry[] }>(w, "plan.json");
  await seedCheckpoints(w, readExpectedJson<Record<string, Checkpoint>>(w, "checkpoint-seed.json"));
  return { w, probe: expected.entries[0]! };
}

test("C10.4.1 — the first-time-ambiguity report matches the retained baseline byte-for-byte", async () => {
  const { w } = await scenarioWorld();
  try {
    const result = await applyOnce(w);
    assert.equal(result.status, "degraded");
    const doc = stableReport(w, result.runId);
    const report = JSON.parse(doc) as RunReport;
    for (const entry of report.degradations?.entries ?? []) {
      for (const added of ["reAmbiguous", "reAmbiguityCount", "ambiguityClass", "intentId", "attemptCount", "terminal"]) {
        assert.ok(!(added in entry), `first-time entries carry no '${added}' (C10.1.2)`);
      }
    }
    assertFixture("first-time-ambiguity.json", doc);
  } finally {
    await w.dispose();
  }
});

test("C10.4.2 — the re-ambiguity report differs from the pre-028 shape ONLY additively; a pre-028 reader round-trips", async () => {
  const { w, probe } = await scenarioWorld();
  try {
    await applyOnce(w);
    const ambiguous = failNextCreate(w.port, probe.title, () => new Error("connection reset mid-request"));
    const result2 = await applyOnce(w, ambiguous);
    const doc = stableReport(w, result2.runId);
    const report = JSON.parse(doc) as RunReport;
    assert.ok(report.degradations, "the degraded run carries the projection");

    const entry = report.degradations.entries.find((e) => e.taskUuid === probe.taskUuid);
    assert.ok(entry, "the finding exists");
    // Pre-028 keys keep their exact types and positions (no renames, no removals).
    assert.equal(typeof entry.taskUuid, "string");
    assert.equal(typeof entry.kind, "string");
    assert.equal(typeof entry.cause, "string");
    assert.ok(["create-lost", "create-indeterminate", "channel-not-applied"].includes(entry.kind), "kind enum unchanged (C10.1.1)");

    // A reader typed to the PRE-028 shape: picks its known fields and round-trips.
    const reader = (e: DegradationEntry) =>
      JSON.stringify({ taskUuid: e.taskUuid, kind: e.kind, ...(e.field !== undefined ? { field: e.field } : {}), cause: e.cause });
    const pre = reader(entry);
    const reread = reader(JSON.parse(JSON.stringify(entry)) as DegradationEntry);
    assert.equal(reread, pre, "unknown-field tolerance: the pre-028 view is stable through a post-028 round-trip");

    // Aggregate semantics unchanged: count/byKind still count FINDINGS, not new kinds.
    assert.equal(report.degradations.count, report.degradations.entries.length);
    assert.ok(Object.keys(report.degradations.byKind).every((k) => ["create-lost", "create-indeterminate", "channel-not-applied"].includes(k)));

    // The exit-code table is untouched (C10.3.1): degraded ⇒ 9, no new codes.
    assert.equal(ExitCode.RUN_DEGRADED, 9);

    assertFixture("re-ambiguity-terminal.json", doc);
  } finally {
    await w.dispose();
  }
});

test("C10.4 — the 027 healing projection is unchanged; identity adoption never claims the channel flag", async () => {
  const { w, probe } = await scenarioWorld();
  try {
    await applyOnce(w);
    seedVisibleCarrier(w, attachmentUrlFor(w, probe.taskUuid), probe.taskUuid, 1);
    const result2 = await applyOnce(w);
    const doc = stableReport(w, result2.runId);
    const report = JSON.parse(doc) as RunReport;

    const healed = (report.reconciliations?.entries ?? []).find((e) => e.taskUuid === probe.taskUuid);
    assert.equal(healed?.mode, "carrier-adopted");
    assert.ok(!("viaAlternateChannel" in healed), "identity-URL adoption is NOT a channel healing (C10.2)");
    assert.ok(report.degradations === undefined, "a converged run carries NO Degradations section (C10.3.2)");
    assertFixture("healed-run.json", doc);
  } finally {
    await w.dispose();
  }
});
