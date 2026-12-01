/**
 * Feature 027 — Reconcile Indeterminate Creates (US1/US2/US3/US4): cross-run
 * healing of ambiguous create outcomes through the wired engine.
 *
 * Every run here starts from the genuine 0.9.0 containment shape (world
 * `indeterminate-create`: scripted ONE create failure on the probe, zero
 * carriers seeded ⇒ intent terminal `indeterminate`, class `zero-carrier`,
 * resolution `re-resolvable`) and then exercises what feature 027 does on
 * LATER runs over that same state directory:
 *
 *  1. US1 — one carrier appears between runs ⇒ adopted, never recreated,
 *     ledger row `reconciled`/`reconciled-by-adoption`, report `reconciliations`
 *     projection + `## Reconciliations` section, child subtree resumes.
 *  2. US3 — two carriers ⇒ multi-carrier containment, no guess, honest failed
 *     cell EVERY run, and never re-probed after containment (never lifts).
 *  3. US2 AC4 — guarded re-dispatch refused DEFINITELY before dispatch
 *     (TrackerConfigError) ⇒ spawned row terminal `failed`, a later run
 *     re-attempts as a normal fresh create and lands.
 *  4. US4 AC3 + US2 — a FAILED carrier search observes and consumes nothing
 *     (row stays `re-resolvable`); a later zero/zero run grants the ONE
 *     evidence-guarded re-dispatch, which lands ⇒ `guarded-re-dispatch-landed`.
 *  5. FR-007 — a guarded re-dispatch whose own outcome is ambiguous hardens
 *     to `permanently-contained`: no third attempt is structurally possible;
 *     later runs only surface the honest failed cell.
 *
 * Hermetic (constitution VI): fake `LinearPort` worlds via the shared harness,
 * injected clock, placeholder identities (Principle III). Titles prefixed
 * `reconcile-` (tier pattern `engine-`/integration convention of siblings).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";

import type { Checkpoint, Plan } from "task-linear-sync/domain";
import type { GateRequest } from "task-linear-sync/gates";
import type { ApplyResult, CreateIssueInput, IssueView, LinearPort } from "task-linear-sync/ports";
import type { CreateIntent } from "task-linear-sync/state";
import { listIntentsByTask } from "task-linear-sync/state";

import {
  attachmentUrlFor,
  attachEngine,
  buildWorld,
  callsMark,
  callsOf,
  readExpectedJson,
  seedCheckpoints,
  uuidFromLabel,
  type EngineWorld,
} from "../helpers/engine-harness.js";

import { createSyncEngine } from "../../src/engine/create.js";

// ─────────────────────────────────────────────────────────────────────── helpers

interface ExpectedPlanEntry {
  readonly taskUuid: string;
  readonly localTaskId: string;
  readonly title: string;
}

interface ExpectedPlanFile {
  readonly world: string;
  readonly entries: readonly ExpectedPlanEntry[];
}

function passingGates(world: EngineWorld, plan: Plan): GateRequest {
  return {
    applyFlag: true,
    confirmationKey: world.config.confirmationKey,
    acceptLowConfidence: plan.lowConfidencePresent,
    planReference: plan.planId,
  };
}

/** Seed one carrier issue + attachment at the canonical identity URL (cell-3 idiom). */
function seedCarrier(world: EngineWorld, url: string, taskUuid: string, n: number): IssueView {
  const issueId = uuidFromLabel(`t027/carrier-${n}`);
  const view: IssueView = {
    id: issueId,
    key: `CAR-${800 + n}`,
    teamKey: "TEAM-A",
    projectId: "proj-alpha",
    title: `Reconcile carrier ${n} (027 fixture placeholder)`,
    description: "Placeholder carrier body — the create response was lost; the identity attachment proves it landed.\n",
    stateType: "todo",
    updatedAt: "2026-01-01T00:00:03.000Z",
    archived: false,
  };
  world.fake.world.issues.set(issueId, view);
  const attachmentId = `att-t027-carrier-${n}`;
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

interface RunReportJson {
  status: string;
  reconciliations?: {
    count: number;
    entries: { taskUuid: string; mode: string; intentId: string; issueId: string; spawnedFromIntentId?: string }[];
  };
}

function runReport(w: EngineWorld, runId: string): { json: RunReportJson; markdown: string } {
  const dir = join(w.state.paths.reports, runId);
  return {
    json: JSON.parse(readFileSync(join(dir, "report.json"), "utf8")) as RunReportJson,
    markdown: readFileSync(join(dir, "report.md"), "utf8"),
  };
}

async function intentsFor(w: EngineWorld, taskUuid: string): Promise<CreateIntent[]> {
  return listIntentsByTask(w.state, taskUuid);
}

function outcomeFor(result: ApplyResult, taskUuid: string) {
  return result.operations.find((o) => o.taskUuid === taskUuid);
}

/** Port wrapper that throws `error` for the FIRST `createIssue` whose title matches. */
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

/** Port wrapper whose canonical-URL search throws for `url`. */
function failSearch(port: LinearPort, url: string): LinearPort {
  return {
    ...port,
    async findIssuesByAttachmentUrl(target: string) {
      if (target === url) {
        throw Object.assign(new Error("gateway exploded mid-flight"), { name: "TrackerTransportError" });
      }
      return port.findIssuesByAttachmentUrl(target);
    },
  };
}

/** The indeterminate run 1 (scripted single create failure, zero carriers). */
async function indeterminateRun1(w: EngineWorld): Promise<ApplyResult> {
  const engine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
  const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
  const result = await engine.applySyncPlan(plan, passingGates(w, plan));
  assert.notEqual(result.status, "refused", "run 1 executes");
  return result;
}

async function run2(w: EngineWorld, port?: LinearPort): Promise<ApplyResult> {
  const engine =
    port === undefined
      ? attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider })
      : createSyncEngine({ ...w.deps, port }, { keyProvider: w.keyProvider });
  const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
  return engine.applySyncPlan(plan, passingGates(w, plan));
}

// ──────────────────────────────────────────────────────────────────────── cells

test("reconcile — US1: carrier appearing between runs is adopted, never recreated; ledger row reconciles; report surfaces the healing (V1, SC-002/SC-006)", async () => {
  const w = await buildWorld("indeterminate-create");
  try {
    const expected = readExpectedJson<ExpectedPlanFile>(w, "plan.json");
    const [probe, child] = expected.entries as [ExpectedPlanEntry, ExpectedPlanEntry];
    await seedCheckpoints(w, readExpectedJson<Record<string, Checkpoint>>(w, "checkpoint-seed.json"));

    const result1 = await indeterminateRun1(w);
    assert.equal(result1.status, "degraded", "run 1 is honest about the indeterminate lane (R5 posture)");
    const probeIntents = await intentsFor(w, probe.taskUuid);
    assert.equal(probeIntents.length, 1);
    const row = probeIntents[0]!;
    assert.equal(row.status, "indeterminate");
    assert.equal(row.ambiguityClass, "zero-carrier");
    assert.equal(row.resolution, "re-resolvable");

    // A carrier shows up BETWEEN runs (nothing is seeded before run 1).
    const carrier = seedCarrier(w, attachmentUrlFor(w, probe.taskUuid), probe.taskUuid, 1);

    const mark = callsMark(w);
    const result2 = await run2(w);
    assert.equal(result2.status, "applied", "the adopted lane lands — the run is complete");

    const probeOp = outcomeFor(result2, probe.taskUuid);
    assert.equal(probeOp?.status, "applied", "the probe cell converges through adoption");
    assert.equal(probeOp?.issueId, carrier.id, "the cell carries the carrier's identifier");
    assert.match(probeOp?.detail ?? "", /adopted/);

    const creates = callsOf(w, "createIssue", mark);
    assert.equal(
      creates.filter((c) => (c.args[0] as CreateIssueInput).title.includes(probe.title)).length,
      0,
      "the carrier's issue is NEVER recreated (SC-002)",
    );
    assert.equal(
      creates.filter((c) => (c.args[0] as CreateIssueInput).title.includes(child.title)).length,
      1,
      "the child subtree RESUMES this run off the adopted parent (US1)",
    );
    assert.equal(
      callsOf(w, "findIssuesByAttachmentUrl", mark).filter((c) => c.args[0] === attachmentUrlFor(w, probe.taskUuid)).length,
      1,
      "exactly one reconciliation probe on the canonical identity",
    );

    const healed = await intentsFor(w, probe.taskUuid);
    assert.equal(healed.length, 1, "adoption rides the ORIGINAL row — no new intent");
    assert.equal(healed[0]!.status, "reconciled", "the declared ledger status records the cross-run healing");
    assert.equal(healed[0]!.resolution, "reconciled-by-adoption");
    assert.ok(healed[0]!.transitions?.some((t) => t.kind === "reconciled-by-adoption"));

    const report = runReport(w, result2.runId);
    assert.equal(report.json.reconciliations?.count, 1);
    assert.deepEqual(report.json.reconciliations?.entries[0], {
      taskUuid: probe.taskUuid,
      mode: "carrier-adopted",
      intentId: row.intentId,
      issueId: carrier.id,
    });
    assert.match(report.markdown, /## Reconciliations/);
  } finally {
    await w.dispose();
  }
});

test("reconcile — US3: two carriers ⇒ permanent containment, no guess, honest failed cell every run, never re-probed once contained (V3)", async () => {
  const w = await buildWorld("indeterminate-create");
  try {
    const expected = readExpectedJson<ExpectedPlanFile>(w, "plan.json");
    const [probe] = expected.entries as [ExpectedPlanEntry];
    await seedCheckpoints(w, readExpectedJson<Record<string, Checkpoint>>(w, "checkpoint-seed.json"));
    await indeterminateRun1(w);

    const url = attachmentUrlFor(w, probe.taskUuid);
    seedCarrier(w, url, probe.taskUuid, 1);
    seedCarrier(w, url, probe.taskUuid, 2);

    const result2 = await run2(w);
    assert.equal(result2.status, "degraded", "the held lane stays visible");
    const probeOp = outcomeFor(result2, probe.taskUuid);
    assert.equal(probeOp?.status, "failed");
    assert.match(probeOp?.detail ?? "", /2 carriers share the canonical identity/);
    assert.ok(!(probeOp?.detail ?? "").includes("no carrier reconciled"), "a ≥2 observation never claims absence");

    const row = (await intentsFor(w, probe.taskUuid))[0]!;
    assert.equal(row.ambiguityClass, "multi-carrier");
    assert.equal(row.resolution, "permanently-contained");
    assert.equal(row.status, "indeterminate", "containment never lifts");

    const mark = callsMark(w);
    const result3 = await run2(w);
    const probeOp3 = outcomeFor(result3, probe.taskUuid);
    assert.equal(probeOp3?.status, "failed", "a contained new-class row says so EVERY run (R5)");
    assert.equal(callsOf(w, "createIssue", mark).length, 0, "permanent containment never re-dispatches (FR-007)");
    assert.equal(
      callsOf(w, "findIssuesByAttachmentUrl", mark).filter((c) => c.args[0] === url).length,
      0,
      "a permanently-contained row is never re-probed",
    );
    assert.ok(runReport(w, result3.runId).json.reconciliations === undefined, "no healing ⇒ the projection is ABSENT");
  } finally {
    await w.dispose();
  }
});

test("reconcile — US2 AC4: guarded re-dispatch refused definitely before dispatch ⇒ spawned row terminal failed; a later run re-attempts fresh and lands", async () => {
  const w = await buildWorld("indeterminate-create");
  try {
    const expected = readExpectedJson<ExpectedPlanFile>(w, "plan.json");
    const [probe, child] = expected.entries as [ExpectedPlanEntry, ExpectedPlanEntry];
    await seedCheckpoints(w, readExpectedJson<Record<string, Checkpoint>>(w, "checkpoint-seed.json"));
    await indeterminateRun1(w);

    // Run 2: zero/zero evidence grants the guard; the dispatch dies DEFINITELY
    // (nothing reached the tracker — TrackerConfigError posture, 025 R3).
    const failing = failNextCreate(w.port, probe.title, () =>
      Object.assign(new Error("state type not resolved by discovery"), { name: "TrackerConfigError" }),
    );
    const mark2 = callsMark(w);
    const result2 = await run2(w, failing);
    assert.equal(
      callsOf(w, "createIssue", mark2).length,
      0,
      "the refused dispatch never reaches the decorated port (nothing dispatched)",
    );
    const probeOp2 = outcomeFor(result2, probe.taskUuid);
    assert.equal(probeOp2?.status, "failed");
    assert.match(probeOp2?.detail ?? "", /refused before dispatch/);

    const rows2 = await intentsFor(w, probe.taskUuid);
    assert.equal(rows2.length, 2, "the re-dispatch rode a NEW intent row (R4)");
    const parent = rows2.find((r) => r.ambiguityClass === "zero-carrier")!;
    const spawned = rows2.find((r) => r.spawnedFromIntentId !== undefined)!;
    assert.equal(parent.resolution, "guarded-re-dispatch-granted");
    assert.ok(parent.guard?.evidence, "both same-run zero stamps recorded (FR-005/FR-008)");
    assert.equal(parent.guard?.evidence?.runId, result2.runId);
    assert.equal(parent.guard?.spawnedIntentId, spawned.intentId);
    assert.ok(parent.transitions?.some((t) => t.kind === "delegated-to-guarded-re-dispatch"));
    assert.equal(
      spawned.intentId,
      createHash("sha256").update(`${parent.intentId}\u0000guarded-redispatch`, "utf8").digest("hex"),
      "the spawned row rides the deterministic guarded-re-dispatch id (R4)",
    );
    assert.equal(spawned.status, "failed", "a definite nothing-dispatched failure is terminal failed");
    assert.equal(spawned.guard?.bornOfGuardedAttempt, true);
    assert.equal(spawned.spawnedFromIntentId, parent.intentId);
    assert.ok(spawned.transitions?.some((t) => t.kind === "known-failure-replay-allowed"));
    assert.equal(spawned.ambiguityClass, undefined, "a definite refusal records no ambiguity class");

    // Run 3 (plain port): granted + spawned-failed ⇒ the lane re-attempts NOW.
    const mark3 = callsMark(w);
    const result3 = await run2(w);
    assert.equal(result3.status, "applied", "the chain falls through to a fresh attempt and converges");
    const probeOp3 = outcomeFor(result3, probe.taskUuid);
    assert.equal(probeOp3?.status, "applied");
    assert.equal(
      callsOf(w, "createIssue", mark3).filter((c) => (c.args[0] as CreateIssueInput).title.includes(probe.title)).length,
      1,
      "exactly one fresh create this run (US2 AC4)",
    );
    assert.equal(
      callsOf(w, "createIssue", mark3).filter((c) => (c.args[0] as CreateIssueInput).title.includes(child.title)).length,
      1,
      "the child subtree converges with the parent",
    );
    const rows3 = await intentsFor(w, probe.taskUuid);
    assert.equal(rows3.length, 3, "original + spent guard + fresh attempt — audit retains all");
    assert.ok(rows3.some((r) => r.status === "confirmed-created"), "the fresh attempt confirms");
  } finally {
    await w.dispose();
  }
});

test("reconcile — US4 AC3: a failed carrier search observes and consumes nothing; the later zero/zero run grants ONE guarded re-dispatch which lands (V2/V6)", async () => {
  const w = await buildWorld("indeterminate-create");
  try {
    const expected = readExpectedJson<ExpectedPlanFile>(w, "plan.json");
    const [probe, child] = expected.entries as [ExpectedPlanEntry, ExpectedPlanEntry];
    await seedCheckpoints(w, readExpectedJson<Record<string, Checkpoint>>(w, "checkpoint-seed.json"));
    await indeterminateRun1(w);
    const url = attachmentUrlFor(w, probe.taskUuid);

    // Run 2: the search itself fails ⇒ NO observation, NO eligibility consumed.
    const mark2 = callsMark(w);
    const result2 = await run2(w, failSearch(w.port, url));
    assert.equal(callsOf(w, "createIssue", mark2).length, 0, "a failed search never dispatches anything");
    const probeOp2 = outcomeFor(result2, probe.taskUuid);
    assert.equal(probeOp2?.status, "failed");
    assert.match(probeOp2?.detail ?? "", /carrier search failed \(TrackerTransportError/);
    assert.match(probeOp2?.detail ?? "", /outcome indeterminate/, "the kind discriminator survives (FR-010)");
    assert.ok(!(probeOp2?.detail ?? "").includes("no carrier reconciled"), "a failed search never claims absence (FR-001)");

    const row2 = (await intentsFor(w, probe.taskUuid))[0]!;
    assert.equal(row2.resolution, "re-resolvable", "search failure consumes nothing (US4 AC3)");
    assert.equal(row2.ambiguityClass, "zero-carrier", "record-time class untouched by a failed probe");
    assert.ok(row2.transitions?.some((t) => t.kind === "re-resolved"));

    // Run 3: healthy search, still zero carriers, recorded zero-evidence ⇒ the
    // ONE evidence-guarded re-dispatch — and it LANDS (world failure spent in run 1).
    const mark3 = callsMark(w);
    const result3 = await run2(w);
    assert.equal(result3.status, "applied");
    const probeOp3 = outcomeFor(result3, probe.taskUuid);
    assert.equal(probeOp3?.status, "applied");
    assert.equal(
      callsOf(w, "findIssuesByAttachmentUrl", mark3).filter((c) => c.args[0] === url).length,
      2,
      "probe + immediate pre-dispatch re-check, same run (FR-005/FR-008)",
    );
    assert.equal(
      callsOf(w, "createIssue", mark3).filter((c) => (c.args[0] as CreateIssueInput).title.includes(probe.title)).length,
      1,
      "exactly one guarded re-dispatch (FR-008)",
    );
    assert.equal(
      callsOf(w, "createIssue", mark3).filter((c) => (c.args[0] as CreateIssueInput).title.includes(child.title)).length,
      1,
      "the subtree lands with the re-dispatched parent (US2)",
    );

    const rows3 = await intentsFor(w, probe.taskUuid);
    assert.equal(rows3.length, 2);
    const parent = rows3.find((r) => r.guard?.spawnedIntentId !== undefined)!;
    const spawned = rows3.find((r) => r.spawnedFromIntentId !== undefined)!;
    assert.ok(parent && spawned, "granting row + spawned row both retained");
    assert.equal(parent.resolution, "guarded-re-dispatch-granted");
    assert.equal(parent.guard?.spawnedIntentId, spawned.intentId);
    assert.equal(parent.guard?.evidence?.runId, result3.runId);
    assert.notEqual(parent.guard?.evidence?.observedAt, undefined);
    assert.notEqual(parent.guard?.evidence?.recheckAt, undefined);
    assert.equal(spawned.spawnedFromIntentId, parent.intentId);
    assert.equal(spawned.guard?.bornOfGuardedAttempt, true);
    assert.equal(spawned.status, "confirmed-created", "the landed re-dispatch confirms");

    const report = runReport(w, result3.runId);
    assert.equal(report.json.reconciliations?.count, 1);
    assert.equal(report.json.reconciliations?.entries[0]?.mode, "guarded-re-dispatch-landed");
    assert.equal(report.json.reconciliations?.entries[0]?.intentId, spawned.intentId);
    assert.equal(report.json.reconciliations?.entries[0]?.spawnedFromIntentId, parent.intentId);
    assert.match(report.markdown, /## Reconciliations/);
  } finally {
    await w.dispose();
  }
});

test("reconcile — FR-007: an ambiguous guarded re-dispatch hardens to permanent containment — no third attempt is structurally possible (V3 guard)", async () => {
  const w = await buildWorld("indeterminate-create");
  try {
    const expected = readExpectedJson<ExpectedPlanFile>(w, "plan.json");
    const [probe] = expected.entries as [ExpectedPlanEntry];
    await seedCheckpoints(w, readExpectedJson<Record<string, Checkpoint>>(w, "checkpoint-seed.json"));
    await indeterminateRun1(w);
    const url = attachmentUrlFor(w, probe.taskUuid);

    // Run 2: the guard IS granted (healthy zero/zero search), but the guarded
    // attempt's own outcome is ambiguous (generic dispatch failure + zero
    // reconcile observation) ⇒ the SPAWNED row hardens permanently (FR-007).
    const ambiguous = failNextCreate(w.port, probe.title, () => new Error("connection reset mid-request"));
    const result2 = await run2(w, ambiguous);
    const probeOp2 = outcomeFor(result2, probe.taskUuid);
    assert.equal(probeOp2?.status, "failed");

    const rows2 = await intentsFor(w, probe.taskUuid);
    assert.equal(rows2.length, 2);
    const parent = rows2.find((r) => r.guard?.spawnedIntentId !== undefined)!;
    const spawned = rows2.find((r) => r.spawnedFromIntentId !== undefined)!;
    assert.ok(parent && spawned, "granting row + spawned row both retained");
    assert.equal(parent.resolution, "guarded-re-dispatch-granted", "the one guarded attempt is SPENT");
    assert.equal(spawned.guard?.bornOfGuardedAttempt, true);
    assert.equal(spawned.resolution, "permanently-contained", "an ambiguous guarded outcome is never re-dispatched again");
    assert.equal(spawned.status, "indeterminate");
    assert.equal(spawned.ambiguityClass, "zero-carrier");

    // Run 3+: both rows terminal-contained — honest failed cell, zero lookups,
    // zero dispatches, forever.
    const mark3 = callsMark(w);
    const result3 = await run2(w);
    const probeOp3 = outcomeFor(result3, probe.taskUuid);
    assert.equal(probeOp3?.status, "failed", "the containment reports honestly every run (R5)");
    assert.equal(callsOf(w, "createIssue", mark3).length, 0);
    assert.equal(callsOf(w, "findIssuesByAttachmentUrl", mark3).filter((c) => c.args[0] === url).length, 0);
  } finally {
    await w.dispose();
  }
});
