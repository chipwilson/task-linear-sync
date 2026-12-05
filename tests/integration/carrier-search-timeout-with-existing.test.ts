/**
 * T014 [US2] — the timeout reversal (feature 030 C16.1.2c, spec US2 AC2): a create whose
 * carrier search TIMES OUT while a carrier exists must never lead a later run to create
 * a second one — the 0.11.0 "failed search never records zero-carrier" rule seen from
 * the other side.
 *
 * Lane 1 (`duplicate-carrier-invariant`): a carrier exists for the canonical title while
 * run 1 dispatches the create; the canonical-URL probe and the candidate-search channel
 * both time out (`scriptFailure` network shape). Pre-gate the crash-window row re-enters
 * the identity-only lanes that never saw the carrier and eventually creates a second one;
 * post-gate the shared gate — fed ONLY by observations the run already made — blocks the
 * dispatch and the existing carrier is HONORED (adopted through ordinary classification).
 * Zero `issueCreate` requests for the canonical title across the whole lane; exactly one
 * carrier at tracker level.
 *
 * Lane 2 pins the ordinary-classification half of AC2: after a crash-window create the
 * later run honors the existing carrier (plan-level pairing adopts it) and never creates
 * a second issue for the title.
 *
 * Hermetic (constitution VI). Titles prefixed `carrier-search-timeout-with-existing —`.
 */
import { test } from "node:test";
import assert from "node:assert/strict";

import type { Plan } from "task-linear-sync/domain";
import type { GateRequest } from "task-linear-sync/gates";
import type { ApplyResult, CreateIssueInput, IssueView, LinearPort } from "task-linear-sync/ports";
import { listIntentsByTask } from "task-linear-sync/state";
import { normalizeTitle } from "task-linear-sync/matching";

import { attachEngine, attachmentUrlFor, buildWorld, callsMark, callsOf, type EngineWorld } from "../helpers/engine-harness.js";
import { createSyncEngine } from "../../src/engine/create.js";

const K = "sync-demo: Reconcile the quiet index";
const SEED_ID = (n: number): string => `ac000000-0000-4000-8000-0000000003${n}`;

const gates = (w: EngineWorld, plan: Plan): GateRequest => ({
  applyFlag: true,
  confirmationKey: w.config.confirmationKey,
  acceptLowConfidence: plan.lowConfidencePresent,
});

async function applyOnce(w: EngineWorld, port?: LinearPort): Promise<ApplyResult> {
  const engine =
    port === undefined
      ? attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider })
      : createSyncEngine({ ...w.deps, port }, { keyProvider: w.keyProvider });
  const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
  return engine.applySyncPlan(plan, gates(w, plan));
}

function seedCarrier(w: EngineWorld, n: number, title: string): IssueView {
  const view: IssueView = {
    id: SEED_ID(n),
    key: `ACME-${n}`,
    teamKey: "TEAM-A",
    projectId: "proj-alpha",
    title,
    description: "Imported copy — identity-blind, created outside the engine.\n",
    stateType: "todo",
    updatedAt: "2026-01-01T00:00:01.000Z",
    archived: false,
  };
  w.fake.world.issues.set(view.id, view);
  return view;
}

const canonicalCount = (w: EngineWorld): number => {
  const k = normalizeTitle(K);
  return [...w.fake.world.issues.values()].filter((i) => normalizeTitle(i.title) === k).length;
};

const okCreates = (w: EngineWorld, mark: number): number =>
  callsOf(w, "createIssue", mark).filter((c) => c.ok && String((c.args[0] as CreateIssueInput).title ?? "").includes("Reconcile the quiet index")).length;

const allCreateRequests = (w: EngineWorld): number =>
  callsOf(w, "createIssue", 0).filter((c) => String((c.args[0] as CreateIssueInput).title ?? "").includes("Reconcile the quiet index")).length;

/** Crash window: the tracker CREATES, the engine never learns the result. */
function lostResponseOnce(port: LinearPort): LinearPort {
  let armed = true;
  return {
    ...port,
    async createIssue(input: CreateIssueInput) {
      const view = await port.createIssue(input);
      if (armed && input.title.includes("Reconcile the quiet index")) {
        armed = false;
        throw new Error("connection reset mid-request");
      }
      return view;
    },
  };
}

test("carrier-search-timeout-with-existing — search times out while a carrier exists: zero creates for the canonical title across ALL runs; the carrier is honored (C16.1.2c, AC2)", async () => {
  const w = await buildWorld("duplicate-carrier-invariant");
  try {
    // Run 1: the carrier for the canonical title EXISTS at dispatch time, and both
    // carrier-search channels time out (network shape, C16.1.4 currency).
    const engine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
    const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    seedCarrier(w, 5, K);
    const uuid = plan.entries[0]!.taskUuid;
    w.fake.scriptFailure("findIssuesByAttachmentUrl", { atCall: 1, kind: "network" });
    w.fake.scriptFailure("searchIssueCandidates", { atCall: 1, kind: "network" });

    const res1 = await engine.applySyncPlan(plan, gates(w, plan));

    // Across the whole lane so far: NO create may ride this dispatch (the gate blocks on
    // the already-observed carrier BEFORE dispatch — timeouts never manufacture absence).
    assert.equal(allCreateRequests(w), 0, "zero createIssue requests for the canonical title — a timed-out search never opens the dispatch (C16.1.1/C16.1.4)");
    // The existing carrier is HONORED: ordinary classification adopts exactly one carrier.
    const outcome1 = res1.operations.find((o) => o.taskUuid === uuid);
    assert.equal(outcome1?.status, "applied", "the row resolves through ordinary classification, not a blind create");
    assert.equal(outcome1?.issueId, SEED_ID(5), "…and lands on the EXISTING carrier");
    assert.equal(canonicalCount(w), 1, "one carrier at tracker level");
    const stamped = [...w.fake.world.attachments.values()].some((a) => a.issueId === SEED_ID(5) && a.url === attachmentUrlFor(w, uuid));
    assert.ok(stamped, "the honored carrier gains the durable identity (adoption, not duplication)");

    // Later runs: nothing more is ever created for the title.
    for (const run of [2, 3]) {
      w.clock.advanceMs(1000);
      await applyOnce(w);
      assert.equal(allCreateRequests(w), 0, `after run ${run}: still zero createIssue requests for the canonical title`);
      assert.equal(canonicalCount(w), 1, `after run ${run}: still one carrier`);
    }
  } finally {
    await w.dispose();
  }
});

test("carrier-search-timeout-with-existing — crash-window create: a later run honors the existing carrier and never creates a second one (AC2 ordinary classification)", async () => {
  const w = await buildWorld("duplicate-carrier-invariant");
  try {
    // Run 1: the create LANDS but the response is lost (crash window); the probe times
    // out, so the row records an unobserved (search-failure) posture — never absence.
    w.fake.scriptFailure("findIssuesByAttachmentUrl", { atCall: 1, kind: "network" });
    await applyOnce(w, lostResponseOnce(w.port));
    assert.equal(canonicalCount(w), 1, "run 1 left exactly one (landed) carrier for the title");

    // Any later run must HONOR it — adopt through the ordinary classification path,
    // never create a second issue for the canonical title (C16.1.2c).
    for (const run of [2, 3]) {
      w.clock.advanceMs(1000);
      const mark = callsMark(w);
      const res = await applyOnce(w);
      assert.equal(okCreates(w, mark), 0, `run ${run}: no create for a title whose carrier exists`);
      assert.equal(canonicalCount(w), 1, `run ${run}: the existing carrier is honored, never duplicated`);
      const cell = res.operations[0];
      assert.notEqual(cell?.status, "failed", `run ${run}: the row converges instead of re-ambiguating into a duplicate`);
    }
    assert.equal(
      [...w.fake.world.issues.values()].filter((i) => i.key.startsWith("TEA-")).length,
      1,
      "exactly the ONE engine create (the crash-window landing) exists — every later run honored it",
    );
    const rows = await listIntentsByTask(w.state, (await buildPlanOnce(w)).entries[0]!.taskUuid);
    assert.ok(rows.length > 0, "the intent chain is durable for audit");
  } finally {
    await w.dispose();
  }
});

async function buildPlanOnce(w: EngineWorld): Promise<Plan> {
  const engine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
  return engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
}
