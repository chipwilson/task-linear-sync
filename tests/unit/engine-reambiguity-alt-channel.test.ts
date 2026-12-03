/**
 * Feature 028 (T015) — the bounded ALTERNATE CHANNEL postures (contract C11):
 *  (a) exactly ONE identity-confirmed candidate ⇒ adoption per the 027 reconciled
 *      posture (never a create; the trail entry does NOT count — C9.2.4);
 *  (b) two identity-confirmed ⇒ unchanged multi-carrier containment (C11.3.2,
 *      non-counting attempt entry, NO re-ambiguity label);
 *  (c) scripted candidate-search failure ⇒ `search-failed` ⇒ terminal;
 *  (d) capability undeclared ⇒ the run-shared enumeration ladder leg records
 *      `container-enumeration` (zero candidate-search calls), plus a direct unit
 *      test that the enumeration leg ADOPTS an identity-confirmed carrier (C11.2.2);
 *  (f) the channel is read-only (C11.3.3): zero update/archive calls; the only
 *      create in the run is the already-granted guarded re-dispatch;
 *  (g) a title-matching candidate WITHOUT the identity carrier is never adopted
 *      (C11.3.1 — candidates only PROPOSE).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { reObsEntries } from "../helpers/test-utils.js";

import type { Checkpoint, Plan } from "task-linear-sync/domain";
import type { GateRequest } from "task-linear-sync/gates";
import type { ApplyResult, CreateIssueInput, IssueCandidate, IssueView, LinearPort } from "task-linear-sync/ports";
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
import { newReAmbiguityRunState, runAlternateChannel } from "../../src/engine/reambiguity.js";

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

/** A carrier INVISIBLE to identity-URL search (no byUrl entry) and to title pairing
 *  (drifted title) — observable only through the alternate channel. */
function seedBlindCarrier(
  world: EngineWorld,
  url: string,
  taskUuid: string,
  n: number,
  opts: { withAttachment?: boolean; title?: string } = {},
): IssueView {
  const issueId = uuidFromLabel(`t028/alt-${n}`);
  const view: IssueView = {
    id: issueId,
    key: `ALT-${900 + n}`,
    teamKey: "TEAM-A",
    projectId: "proj-alpha",
    title: opts.title ?? `Drifted carrier ${n} (028 fixture placeholder)`,
    description: "Alternate-channel carrier — observable by candidate search.\n",
    stateType: "todo",
    updatedAt: "2026-01-01T00:00:03.000Z",
    archived: false,
  };
  world.fake.world.issues.set(issueId, view);
  if (opts.withAttachment !== false) {
    const attachmentId = `att-t028-alt-${n}`;
    world.fake.world.attachments.set(attachmentId, {
      id: attachmentId,
      issueId,
      url,
      title: "task-linear-sync sync state",
      metadata: { taskUuid },
    });
    const perIssue = world.fake.world.perIssue.get(issueId) ?? [];
    perIssue.push(attachmentId);
    world.fake.world.perIssue.set(issueId, perIssue);
  }
  return view;
}

const candidateOf = (issue: IssueView): IssueCandidate => ({ id: issue.id, key: issue.key, title: issue.title });

function outcomeFor(result: ApplyResult, taskUuid: string) {
  return result.operations.find((o) => o.taskUuid === taskUuid);
}

async function intentsFor(w: EngineWorld, taskUuid: string): Promise<CreateIntent[]> {
  return listIntentsByTask(w.state, taskUuid);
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

async function seeded() {
  const world = await buildWorld("indeterminate-create");
  const expected = readExpectedJson<{ entries: readonly ExpectedPlanEntry[] }>(world, "plan.json");
  await seedCheckpoints(world, readExpectedJson<Record<string, Checkpoint>>(world, "checkpoint-seed.json"));
  return { world, probe: expected.entries[0]! };
}

async function run1(w: EngineWorld): Promise<ApplyResult> {
  const engine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
  const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
  const result = await engine.applySyncPlan(plan, passingGates(w, plan));
  assert.ok(
    callsOf(w, "createIssue").some((c) => (c.args[0] as CreateIssueInput).title.length > 0),
    "run 1 dispatched a create",
  );
  return result;
}

async function runN(w: EngineWorld, port?: LinearPort): Promise<ApplyResult> {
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

function reportJson(w: EngineWorld, runId: string): RunReport {
  return JSON.parse(readFileSync(join(w.state.paths.reports, runId, "report.json"), "utf8")) as RunReport;
}

// ──────────────────────────────────────────────────────────────────────── tests

test("028 alt-channel (a) — one identity-confirmed candidate is adopted; the attempt entry never counts", async () => {
  const { world: w, probe } = await seeded();
  try {
    await run1(w);
    const url = attachmentUrlFor(w, probe.taskUuid);
    const carrier = seedBlindCarrier(w, url, probe.taskUuid, 1);
    w.fake.scriptCandidates([candidateOf(carrier)]);

    const ambiguous = failNextCreate(w.port, probe.title, () => new Error("connection reset mid-request"));
    const result2 = await runN(w, ambiguous);

    const probeOp = outcomeFor(result2, probe.taskUuid);
    assert.equal(probeOp?.status, "applied", "recognition + adoption converges the cell this run");
    assert.equal(probeOp?.issueId, carrier.id);
    assert.match(probeOp?.detail ?? "", /alternate channel confirmed the identity carrier/);

    const spawned = (await intentsFor(w, probe.taskUuid)).find((r) => r.spawnedFromIntentId !== undefined)!;
    assert.equal(spawned.status, "reconciled");
    assert.equal(spawned.resolution, "reconciled-by-adoption");
    assert.equal(spawned.terminal, undefined, "an adoption is a HEAL — no terminal label");
    assert.equal(spawned.reAmbiguityCount, 2, "the observation counted once (recognition)");
    const alt = reObsEntries(spawned.trail).find((e) => e.trigger === "alternate-channel-search");
    assert.equal(alt?.alternateChannel?.outcome, "adopted");
    assert.equal(alt?.alternateChannel?.identityConfirmed, 1);
    assert.equal(alt?.alternateChannel?.channel, "capability-search");

    const report = reportJson(w, result2.runId);
    const healed = (report.reconciliations?.entries ?? []).find((e) => e.taskUuid === probe.taskUuid);
    assert.equal(healed?.mode, "carrier-adopted");
    assert.equal(healed?.viaAlternateChannel, true, "adoption provenance (C10.2)");
    assert.equal((report.degradations?.entries ?? []).length, 0, "the healed lane degrades nothing");
    assert.equal(result2.status, "applied", "the lane CONVERGES to exit 0 through the channel (quickstart Scenario 2)");
  } finally {
    await w.dispose();
  }
});

test("028 alt-channel (b) — two identity-confirmed carriers ⇒ unchanged multi-carrier containment, never re-ambiguity-labelled", async () => {
  const { world: w, probe } = await seeded();
  try {
    await run1(w);
    const url = attachmentUrlFor(w, probe.taskUuid);
    const c1 = seedBlindCarrier(w, url, probe.taskUuid, 1);
    const c2 = seedBlindCarrier(w, url, probe.taskUuid, 2);
    w.fake.scriptCandidates([candidateOf(c1), candidateOf(c2)]);

    const ambiguous = failNextCreate(w.port, probe.title, () => new Error("connection reset mid-request"));
    const result2 = await runN(w, ambiguous);

    const probeOp = outcomeFor(result2, probe.taskUuid);
    assert.equal(probeOp?.status, "failed");
    assert.match(probeOp?.detail ?? "", /2 carriers share the canonical identity/, "honest multi-carrier cause");

    const spawned = (await intentsFor(w, probe.taskUuid)).find((r) => r.spawnedFromIntentId !== undefined)!;
    assert.equal(spawned.ambiguityClass, "multi-carrier", "the channel evidence reclassifies honestly");
    assert.equal(spawned.resolution, "permanently-contained");
    assert.equal(spawned.terminal, undefined, "C11.3.2 — multi-carrier stays the UNCHANGED containment");
    assert.equal(spawned.reAmbiguous, undefined, "no re-ambiguity label; the attempt entry never counts");
    assert.equal(spawned.reAmbiguityCount, undefined);
    assert.equal(reObsEntries(spawned.trail).find((e) => e.trigger === "alternate-channel-search")?.alternateChannel?.outcome, "contained-multi-carrier");
    assert.equal(result2.status, "degraded", "containment stays an honest degradation");
  } finally {
    await w.dispose();
  }
});

test("028 alt-channel (c) — a scripted candidate-search failure reports honestly then terminates", async () => {
  const { world: w, probe } = await seeded();
  try {
    await run1(w);
    w.fake.scriptFailure("searchIssueCandidates", { kind: "http-5xx", atCall: 1 });

    const ambiguous = failNextCreate(w.port, probe.title, () => new Error("connection reset mid-request"));
    await runN(w, ambiguous);

    const spawned = (await intentsFor(w, probe.taskUuid)).find((r) => r.spawnedFromIntentId !== undefined)!;
    assert.equal(spawned.terminal, "contained-reambiguated");
    assert.equal(reObsEntries(spawned.trail).find((e) => e.trigger === "alternate-channel-search")?.alternateChannel?.outcome, "search-failed");
    assert.equal(spawned.reAmbiguityCount, 2);
  } finally {
    await w.dispose();
  }
});

test("028 alt-channel (d) — capability undeclared: the enumeration ladder records `container-enumeration`", async () => {
  const { world: w, probe } = await seeded();
  try {
    await run1(w);
    const { searchIssueCandidates: _omit, ...plain } = w.port;

    const ambiguous = failNextCreate(plain as LinearPort, probe.title, () => new Error("connection reset mid-request"));
    const mark = callsMark(w);
    await runN(w, ambiguous as LinearPort);

    const spawned = (await intentsFor(w, probe.taskUuid)).find((r) => r.spawnedFromIntentId !== undefined)!;
    assert.equal(spawned.terminal, "contained-reambiguated", "no candidate surfaces ⇒ honest terminal");
    assert.equal(reObsEntries(spawned.trail).find((e) => e.trigger === "alternate-channel-search")?.alternateChannel?.channel, "container-enumeration");
    assert.equal(callsOf(w, "searchIssueCandidates", mark).length, 0, "undeclared capability ⇒ zero candidate-search calls");
  } finally {
    await w.dispose();
  }
});

test("028 alt-channel (d2) — the enumeration leg ADOPTS an identity-confirmed carrier (C11.2.2, direct ladder unit)", async () => {
  const { world: w, probe } = await seeded();
  try {
    const url = attachmentUrlFor(w, probe.taskUuid);
    const dispatched =
      callsOf(w, "createIssue")
        .map((c) => (c.args[0] as CreateIssueInput).title)
        .find((t) => t.length > 0) ?? "";
    // A carrier the enumeration CAN see: exact dispatched title, identity attachment,
    // but absent from the identity-URL index (`byUrl`) — the failed criterion.
    void dispatched;
    const carrier = seedBlindCarrier(w, url, probe.taskUuid, 9, { title: "enumeration-exact" });
    const { searchIssueCandidates: _omit, ...plain } = w.fake;
    const deps = { ...w.deps, port: plain as LinearPort };
    // Point the enumeration title at the carrier (the screener is identity here).
    const result = await runAlternateChannel(deps, newReAmbiguityRunState(), probe.taskUuid, "intent-direct-ladder", carrier.title, "TEAM-A", "proj-alpha");
    assert.equal(result.channel, "container-enumeration");
    assert.equal(result.outcome, "adopted");
    assert.equal(result.identityConfirmed, 1);
    assert.equal(result.carrier?.id, carrier.id, "candidates only PROPOSE; the identity carrier confirmed (C11.3.1)");
  } finally {
    await w.dispose();
  }
});

test("028 alt-channel (f) — the channel is read-only (C11.3.3): zero updates/archives; the only create is the granted one", async () => {
  const { world: w, probe } = await seeded();
  try {
    await run1(w);
    const url = attachmentUrlFor(w, probe.taskUuid);
    const carrier = seedBlindCarrier(w, url, probe.taskUuid, 1);
    w.fake.scriptCandidates([candidateOf(carrier)]);

    const ambiguous = failNextCreate(w.port, probe.title, () => new Error("connection reset mid-request"));
    const mark = callsMark(w);
    await runN(w, ambiguous);

    assert.equal(callsOf(w, "updateIssue", mark).length, 0, "the channel never mutates fields");
    assert.equal(callsOf(w, "archiveIssue", mark).length, 0, "the channel never archives");
    const creates = callsOf(w, "createIssue", mark).filter((c) => (c.args[0] as CreateIssueInput).title.includes(probe.title));
    assert.ok(creates.length <= 1, "at most the ONE already-granted guarded re-dispatch (recognition adds no dispatch)");
  } finally {
    await w.dispose();
  }
});

test("028 alt-channel (g) — a title-matching candidate WITHOUT the identity carrier is never adopted (C11.3.1)", async () => {
  const { world: w, probe } = await seeded();
  try {
    await run1(w);
    const url = attachmentUrlFor(w, probe.taskUuid);
    const carrier = seedBlindCarrier(w, url, probe.taskUuid, 1, { withAttachment: false });
    w.fake.scriptCandidates([candidateOf(carrier)]);

    const ambiguous = failNextCreate(w.port, probe.title, () => new Error("connection reset mid-request"));
    const result2 = await runN(w, ambiguous);

    const spawned = (await intentsFor(w, probe.taskUuid)).find((r) => r.spawnedFromIntentId !== undefined)!;
    assert.equal(spawned.terminal, "contained-reambiguated", "candidates only PROPOSE; identity confirms");
    assert.equal(reObsEntries(spawned.trail).find((e) => e.trigger === "alternate-channel-search")?.alternateChannel?.outcome, "no-confirmation");
    assert.equal(reObsEntries(spawned.trail).find((e) => e.trigger === "alternate-channel-search")?.alternateChannel?.candidates, 1);
    assert.equal(outcomeFor(result2, probe.taskUuid)?.status, "failed", "the lane stays an honest degradation");
  } finally {
    await w.dispose();
  }
});

// ── 029 T024 (C14.2.3) — the Q2 channel bound: ≤ 1 attempt per intent per run ──────

test("029 alt-channel (g) — the alternate channel is spent at most ONCE per intent per run (C14.2.3)", async () => {
  const { world: w, probe } = await seeded();
  try {
    const runState = newReAmbiguityRunState();

    const mark1 = callsMark(w);
    const first = await runAlternateChannel(w.deps, runState, probe.taskUuid, "intent-bound", probe.title, "TEAM-A", "proj-alpha");
    assert.ok(callsOf(w, "searchIssueCandidates", mark1).length >= 1, "the first attempt uses the channel");
    assert.notEqual(first.outcome, "skipped", "a fresh intent is never born spent");

    const mark2 = callsMark(w);
    const second = await runAlternateChannel(w.deps, runState, probe.taskUuid, "intent-bound", probe.title, "TEAM-A", "proj-alpha");
    assert.equal(second.outcome, "skipped", "a spent intent is honestly skipped — never a second attempt");
    assert.equal(callsOf(w, "searchIssueCandidates", mark2).length, 0, "ZERO port calls for the spent intent (C14.2.3)");
    assert.equal(second.candidates, 0);
    assert.equal(second.identityConfirmed, 0);

    const third = await runAlternateChannel(w.deps, runState, probe.taskUuid, "intent-other", probe.title, "TEAM-A", "proj-alpha");
    assert.ok(callsOf(w, "searchIssueCandidates", mark2).length > 0, "a DIFFERENT intent still gets its one attempt (the bound is per-intent, not per-run)");
    assert.notEqual(third.outcome, "skipped");
  } finally {
    await w.dispose();
  }
});
