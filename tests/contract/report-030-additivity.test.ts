/**
 * Feature 030 (T039) — the additive-only contract (C18.4.1, mirrors the 029/028
 * additivity suites; quickstart Scenario 5, SC-006):
 *
 *  - the FIRST-TIME-ambiguity scenario stays byte-identical to the retained
 *    0.13.0-era baseline (`tests/fixtures/reports/028-reambiguity/first-time-ambiguity.json`)
 *    and carries NO 030 surfaces (C18.4.1);
 *  - the ZERO-CARRIER contained lane is untouched by 030: the 029 addition whitelist
 *    still restores the retained baseline bytes EXACTLY, and no 030 field name appears
 *    anywhere on the document (FR-013 — condition-(d)-era semantics byte-stable);
 *  - the evidence-bearing MULTI-CARRIER report gains EXACTLY the registered 030
 *    additions (`carriers` on containment entries plus the evidence-gated `remediation`
 *    posture); stripping exactly them restores the frozen 0.13.0-era rendering, two
 *    identical drives are byte-identical (C18.4.2 smoke), and the full document is
 *    retained under `tests/fixtures/reports/030-additivity/` (regenerate deliberately
 *    with `UPDATE_030_FIXTURES=1` — an amendment act, `UPDATE_029_FIXTURES` precedent);
 *  - a pre-030 count-in-prose multi-carrier row renders the 0.13.0 posture VERBATIM
 *    (`note: "legacy-contained"`, `remediation: []`, carriers omitted — C17.1.3/C18.1.2)
 *    and is byte-stable across unchanged runs;
 *  - a reader typed to the PRE-030 report shape round-trips post-030 reports —
 *    unknown-field tolerance (C13.5.2 carried forward, C18.4.3);
 *  - a fully CONVERGED run emits no 030 surfaces and stays byte-identical to the
 *    retained 0.13.0 converged fixture (`029-additivity/converged-run.json`, SC-006).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import type { Checkpoint, Plan } from "task-linear-sync/domain";
import type { GateRequest } from "task-linear-sync/gates";
import type { ApplyResult, CreateIssueInput, IssueView, LinearPort } from "task-linear-sync/ports";
import { transitionCreateIntent, writeCreateIntentBeforeAttempt } from "task-linear-sync/state";

import {
  attachEngine,
  buildWorld,
  readExpectedJson,
  seedCheckpoints,
  type EngineWorld,
} from "../helpers/engine-harness.js";

import { createSyncEngine } from "../../src/engine/create.js";

const BASELINE_028_DIR = join(process.cwd(), "tests", "fixtures", "reports", "028-reambiguity");
const FIXTURE_DIR_029 = join(process.cwd(), "tests", "fixtures", "reports", "029-additivity");
const FIXTURE_DIR = join(process.cwd(), "tests", "fixtures", "reports", "030-additivity");

/** The seeded multi-carrier lane's canonical title + carrier identities (mirrors the
 *  `seeded-multi-carrier-containment` world, same shape as the T025 escalation suite). */
const K = "sync-demo: Contain the colliding ledger";
const SEED_ID = (n: number): string => `ac000000-0000-4000-8000-0000000003${n}`;

/** The legacy count-in-prose row (same shape as the T029 frozen suite). */
const PROBE = "191a3e7a-54fb-5af1-8b16-04195dee8ec5";
const LEGACY_MC = "int-030-legacy-mc-0001";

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

/** The 028/029 suites' byte-baseline document: volatile identity fields stripped. */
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

/** Remove EXACTLY the registered 029 additions (C13.5.1's whitelist, inherited) plus the
 *  registered 031 addition (`duplicateTitleCensus`, A-031-5 amendment act — always-present
 *  census projection stripped so the retained baselines stay the restoration target). */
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

/**
 * Remove EXACTLY the registered 030 report additions (C18.1.1/C18.1.2/C15.3.3 whitelist):
 * `carriers` on containment entries, the evidence-gated `remediation` posture restored to
 * the frozen `[]` the 0.13.0 renderer produced for multi-carrier rows, the
 * `featureIdentityMismatch`/`expectedFeature`/`actualFeature` attributes on degradation
 * entries, and the always-present 031 `duplicateTitleCensus` (A-031-5 amendment act).
 * Absent fields stay absent — pre-030 documents pass through byte-identically.
 */
function strip030(docText: string): string {
  const doc = JSON.parse(docText) as Record<string, unknown>;
  delete doc["duplicateTitleCensus"];
  const containments = doc["containments"] as { entries?: Record<string, unknown>[] } | undefined;
  for (const entry of containments?.entries ?? []) {
    delete entry["carriers"];
    if (entry["class"] === "multi-carrier") entry["remediation"] = [];
  }
  const degradations = doc["degradations"] as { entries?: Record<string, unknown>[] } | undefined;
  for (const entry of degradations?.entries ?? []) {
    delete entry["featureIdentityMismatch"];
    delete entry["expectedFeature"];
    delete entry["actualFeature"];
  }
  return JSON.stringify(doc, null, 2) + "\n";
}

/** Fixture governance (`UPDATE_029_FIXTURES` precedent — regeneration is an amendment act). */
function assertFixture(name: string, content: string): void {
  const path = join(FIXTURE_DIR, name);
  if (process.env.UPDATE_030_FIXTURES === "1" || !existsSync(path)) {
    mkdirSync(FIXTURE_DIR, { recursive: true });
    writeFileSync(path, content);
    if (process.env.UPDATE_030_FIXTURES === "1") return;
  }
  assert.equal(content, readFileSync(path, "utf8"), `fixture drift for '${name}' — pre-030 fields must stay byte-identical (C18.4.1)`);
}

/** The retained era's full top-level report vocabulary (union over ALL retained baselines). */
function retainedTopLevelKeys(): Set<string> {
  const keys = new Set<string>();
  for (const name of ["first-time-ambiguity.json", "re-ambiguity-terminal.json", "healed-run.json"]) {
    const baseline = JSON.parse(readFileSync(join(BASELINE_028_DIR, name), "utf8")) as Record<string, unknown>;
    for (const key of Object.keys(baseline)) keys.add(key);
  }
  return keys;
}

async function indeterminateWorld() {
  const w = await buildWorld("indeterminate-create");
  const expected = readExpectedJson<{ entries: readonly { taskUuid: string; localTaskId: string; title: string }[] }>(w, "plan.json");
  await seedCheckpoints(w, readExpectedJson<Record<string, Checkpoint>>(w, "checkpoint-seed.json"));
  return { w, probe: expected.entries[0]! };
}

/** Drive the seeded dual-carrier world to the 030-era multi-carrier containment
 *  (the T016/T025 lane): run 1 takes the scripted create failure; two same-title
 *  issues appear OUTSIDE the engine; run 2 classifies multi-carrier and CONTAINS
 *  with structured evidence (C16.3.2 + C17.1.1 capture). The carriers are then
 *  renamed OUT OF BAND (the T025 discipline) so the FOLLOWING run stays on the
 *  persisted-containment leg — the run report as the operator sees it on every run
 *  (the containment cycle's own report records the terminal write; the persisting
 *  run is the escalated surface C18.1/C18.2 describe, and the surface T025 pins). */
async function drivenMulti(): Promise<{ w: EngineWorld; runId: string }> {
  const w = await buildWorld("seeded-multi-carrier-containment");
  await applyOnce(w);
  const engine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
  const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
  for (const n of [5, 6]) {
    const view: IssueView = {
      id: SEED_ID(n),
      key: `ACME-${n}`,
      teamKey: "TEAM-A",
      projectId: "proj-alpha",
      title: K,
      description: "Imported copy — predates engine management of the project.\n",
      stateType: "todo",
      updatedAt: "2026-01-01T00:00:01.000Z",
      archived: false,
    };
    w.fake.world.issues.set(view.id, view);
  }
  const run2 = await engine.applySyncPlan(plan, passingGates(w, plan));
  assert.equal(run2.status, "degraded", "precondition: the drive reached the multi-carrier containment");
  for (const n of [5, 6]) {
    const issue = w.fake.world.issues.get(SEED_ID(n))!;
    w.fake.world.issues.set(SEED_ID(n), { ...issue, title: `Zorbath imported relic ${String(n)}` });
  }
  w.clock.advanceMs(1000);
  const run3 = await applyOnce(w);
  assert.equal(run3.status, "degraded", "precondition: the persisting containment keeps the run honestly degraded");
  return { w, runId: run3.runId };
}

/** The pre-030 (0.11/0.12-era) multi-carrier shape: count-in-prose ONLY (the T029 fixture). */
async function drivenLegacyMc(): Promise<EngineWorld> {
  const w = await buildWorld("zero-carrier-collision");
  await seedCheckpoints(w, readExpectedJson<Record<string, Checkpoint>>(w, "checkpoint-seed.json"));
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
  return w;
}

interface ContainmentEntryView {
  intentId: string;
  taskUuid: string;
  class: string;
  carriers?: { issueKey: string; title: string }[];
  remediation: string[];
  note?: string;
}
interface RunReport {
  containments?: { count: number; byClass: Record<string, number>; entries: ContainmentEntryView[] };
  degradations?: { count: number; entries: Record<string, unknown>[] };
}

// ─────────────────────────────────────────────────────────── C18.4.1 byte-identity

test("C18.4.1 — the first-time-ambiguity report matches the retained 0.13.0 baseline byte-for-byte and carries NO 030 surfaces", async () => {
  const { w } = await indeterminateWorld();
  try {
    const run = await applyOnce(w);
    assert.equal(run.status, "degraded");
    const doc = stableReport(w, run.runId);
    assert.ok(!doc.includes('"containments"'), "a non-contained run carries NO projection");
    assert.ok(!doc.includes('"carriers"'), "a non-contained run carries NO 030 carrier evidence");
    assert.ok(!doc.includes('"featureIdentityMismatch"'), "no anchor-disagreement attributes without the scenario");
    const baseline = readFileSync(join(BASELINE_028_DIR, "first-time-ambiguity.json"), "utf8");
    assert.equal(doc, baseline, "030 leaves the pre-030 scenario bytes untouched (C18.4.1, SC-006)");
  } finally {
    await w.dispose();
  }
});

test("C18.4.1/FR-013 — the zero-carrier contained lane is untouched: the 029 whitelist still restores the retained bytes exactly", async () => {
  const { w, probe } = await indeterminateWorld();
  try {
    await applyOnce(w);
    const run2 = await applyOnce(w, failNextCreate(w.port, probe.title));
    const doc = stableReport(w, run2.runId);

    // The 029 surfaces are present …
    assert.ok(doc.includes('"containments"'), "the projection is present on the contained run");
    const parsed = JSON.parse(doc) as { containments?: { count: number }; degradations?: { entries: Record<string, unknown>[] } };
    assert.equal(parsed.containments?.count, 1);
    // … and NOTHING 030-shaped rides along (C18.4.1: no field of this document moved).
    assert.ok(!doc.includes('"carriers"'), "zero-carrier entries never gain carriers (V1)");
    assert.ok(!doc.includes('"featureIdentityMismatch"'), "the C15.3 attributes are absent on this lane");
    assert.ok(!doc.includes("reclassified-zero-carrier"), "no class-transition vocabulary leaks here");

    // Stripping EXACTLY the 029 whitelist restores the retained baseline bytes.
    const baseline = readFileSync(join(BASELINE_028_DIR, "re-ambiguity-terminal.json"), "utf8");
    assert.equal(strip029(doc), strip029(baseline), "with the registered additions removed, the report is the retained document");

    // The kind enum gained no value; count/byKind meanings unchanged (C18.4.3).
    const kinds = new Set((parsed.degradations?.entries ?? []).map((e) => String(e["kind"])));
    for (const kind of kinds) {
      assert.ok(["create-lost", "create-indeterminate", "channel-not-applied"].includes(kind), `kind '${kind}' is not pre-030`);
    }
  } finally {
    await w.dispose();
  }
});

// ─────────────────────────────────────────────────── 030-era multi-carrier shape

test("C18.4.1/C18.1/C18.2 — the multi-carrier report gains EXACTLY the registered additions; strip-back restores the frozen 0.13.0-era rendering; identical drives are byte-identical", async () => {
  const { w, runId } = await drivenMulti();
  const { w: w2, runId: runId2 } = await drivenMulti();
  try {
    const doc = stableReport(w, runId);
    const doc2 = stableReport(w2, runId2);
    assert.equal(doc2, doc, "C18.4.2 — identical inputs/durable state produce byte-identical reports (contract smoke; the property suite proves it broadly)");

    // The additions are PRESENT and exactly-shaped (C18.1.1/C18.1.2).
    const parsed = JSON.parse(doc) as RunReport;
    assert.ok(parsed.containments !== undefined);
    assert.equal(parsed.containments.count, 1);
    assert.deepEqual(parsed.containments.byClass, { "multi-carrier": 1 }, "byClass semantics unchanged (C18.1.3)");
    const entry = parsed.containments.entries.find((e) => e.class === "multi-carrier")!;
    assert.deepEqual(
      entry.carriers,
      [{ issueKey: "ACME-5", title: K }, { issueKey: "ACME-6", title: K }],
      "carriers named (key + title), stable-sorted by issueKey",
    );
    assert.deepEqual(entry.remediation, ["source-title-fix", "intent-release"], "both exits for evidence-bearing rows");
    assert.equal(entry.note, undefined, "no legacy note on a 030-era row");

    // Stripping EXACTLY the registered additions restores the frozen 0.13.0-era rendering …
    const stripped030 = strip030(doc);
    const after030 = JSON.parse(stripped030) as RunReport;
    const strippedEntry = after030.containments!.entries.find((e) => e.class === "multi-carrier")!;
    assert.equal("carriers" in strippedEntry, false, "carriers is the whole carrier-surface addition");
    assert.deepEqual(strippedEntry.remediation, [], "the 0.13.0 renderer promised NO path for multi-carrier rows");

    // … and with the 029 whitelist then removed, the document's vocabulary stays inside
    // the retained pre-030 era (the same proof the 029 FR-011 test runs).
    const eraStripped = strip029(stripped030);
    assert.ok(!eraStripped.includes('"containments"') && !eraStripped.includes('"contained"'), "029 additions removed cleanly");
    const eraKeys = Object.keys(JSON.parse(eraStripped) as Record<string, unknown>);
    const retained = retainedTopLevelKeys();
    for (const key of eraKeys) {
      assert.ok(retained.has(key), `stripped report gained top-level key '${key}' — vocabulary must stay pre-030`);
    }

    // The full document is retained (fixture governance — an amendment act regenerates).
    assertFixture("multi-carrier-containment.json", doc);
  } finally {
    await w.dispose();
    await w2.dispose();
  }
});

test("C17.1.3/C18.4.1 — a legacy count-in-prose multi-carrier row renders the 0.13.0 posture VERBATIM and is byte-stable across runs", async () => {
  const w = await drivenLegacyMc();
  try {
    let last: string | undefined;
    let containmentsBytes: string | undefined;
    for (let run = 0; run < 3; run += 1) {
      w.clock.advanceMs(1000);
      const r = await applyOnce(w);
      assert.equal(r.status, "degraded", `run ${run}: the legacy row stays an honest, loud containment (exit 9)`);
      const doc = stableReport(w, r.runId);
      const parsed = JSON.parse(doc) as RunReport;
      const entry = parsed.containments!.entries.find((e) => e.class === "multi-carrier" && e.taskUuid === PROBE);
      assert.ok(entry !== undefined, "the legacy row is ACCOUNTED (escalation + contained accounting only)");
      assert.equal("carriers" in entry, false, "carriers OMITTED — never fabricated from prose (C17.1.3)");
      assert.deepEqual(entry.remediation, [], "NO remediation paths — no false promise (C18.1.2)");
      assert.equal(entry.note, "legacy-contained", "the frozen honesty marker renders exactly as 0.13.0");
      assert.ok(!doc.includes('"carriers"'), "no 030 carrier surface anywhere on the document");
      const escalation = JSON.stringify(parsed.containments, null, 2);
      if (containmentsBytes === undefined) containmentsBytes = escalation;
      else assert.equal(escalation, containmentsBytes, `run ${run}: the frozen escalation is byte-stable (row + clause never move)`);
      last = doc;
    }
    // The post-convergence document (sibling create lifecycle settled) is retained whole.
    assertFixture("legacy-multi-carrier-run.json", last!);

    // With the 029 whitelist removed the legacy document stays inside the retained vocabulary.
    const eraKeys = Object.keys(JSON.parse(strip029(last!)) as Record<string, unknown>);
    const retained = retainedTopLevelKeys();
    for (const key of eraKeys) {
      assert.ok(retained.has(key), `stripped legacy report gained top-level key '${key}'`);
    }
  } finally {
    await w.dispose();
  }
});

// ────────────────────────────────────────────────────────── reader tolerance

test("C13.5.2/C18.4.3 — a PRE-030 typed reader round-trips post-030 multi-carrier reports (unknown-field tolerance)", async () => {
  const { w, runId } = await drivenMulti();
  try {
    const raw = readFileSync(join(w.state.paths.reports, runId, "report.json"), "utf8");

    // The pre-030 consumer contract: known degradation-entry surface + the 029
    // containment view (typed BEFORE `carriers` existed).
    interface Pre030Entry {
      taskUuid: string;
      kind: string;
      cause: string;
      field?: string;
    }
    interface Pre030Report {
      degradations?: { count: number; byKind: Record<string, number>; entries: Pre030Entry[] };
      containments?: { count: number; entries: { taskUuid: string; class: string; remediation: string[] }[] };
    }
    const post = JSON.parse(raw) as Pre030Report & Record<string, unknown>;
    const view = (doc: Pre030Report): string =>
      JSON.stringify({
        degradations: (doc.degradations?.entries ?? []).map((e) => ({
          taskUuid: e.taskUuid,
          kind: e.kind,
          ...(e.field !== undefined ? { field: e.field } : {}),
          cause: e.cause,
        })),
        containments: (doc.containments?.entries ?? []).map((e) => ({ taskUuid: e.taskUuid, class: e.class, remediation: e.remediation })),
      });
    const before = view(post);
    // Round-trip THROUGH the post-030 superset (parse → re-serialize → parse):
    // the unknown additions are inert to the pre-030 view.
    const after = view(JSON.parse(JSON.stringify(post)) as Pre030Report);
    assert.equal(after, before);
    assert.ok(before.includes("create-indeterminate"), "the pre-030 reader still finds the finding");
    assert.ok(before.includes("multi-carrier"), "the pre-030 reader still reads the containment class");

    // The kind enum gained no value (C18.4.3).
    const kinds = new Set((post.degradations?.entries ?? []).map((e) => String(e["kind"])));
    for (const kind of kinds) {
      assert.ok(["create-lost", "create-indeterminate", "channel-not-applied"].includes(kind), `kind '${kind}' is not pre-030`);
    }
  } finally {
    await w.dispose();
  }
});

// ─────────────────────────────────────────────────────────── converged runs

test("SC-006/FR-011 — a fully CONVERGED run carries zero 030 surfaces and stays byte-identical to the retained 0.13.0 converged fixture", async () => {
  // Collision world driven to containment, then converged by the SIBLING rename
  // (the exact 029 FR-011 lane — the retained `029-additivity` fixture is the reference).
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
    assert.ok(!doc.includes('"carriers"'), "no 030 carrier surface lingers");
    assert.ok(!doc.includes('"featureIdentityMismatch"'), "no 030 anchor attributes linger");
    assert.ok(!doc.includes("reclassified-zero-carrier"), "no transition vocabulary lingers");

    // Byte-identity against the RETAINED 0.13.0 converged fixture (never regenerated
    // from 030 code — drift here is 030 breaking converged-run byte identity, SC-006).
    const retained = readFileSync(join(FIXTURE_DIR_029, "converged-run.json"), "utf8");
    assert.equal(doc, retained, "a fully converged run's report is byte-identical to the 0.13.0 document (C18.4.1, SC-006)");
  } finally {
    await w.dispose();
  }
});
