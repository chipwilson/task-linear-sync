/**
 * T013 [US2] — the duplicate-carrier invariant, asserted at TRACKER level (feature 030
 * quickstart Scenario 3, acceptance 3, SC-003; spec US2 AC1; contract C16.3.1).
 *
 * Two drives, one law: after every lane, the project holds AT MOST ONE issue per
 * normalized canonical title per plan task — no apply path may land a second carrier.
 *
 *  Lane 1 (`duplicate-carrier-invariant`): a clean create whose plan freezes BEFORE a
 *  competing carrier for the same canonical title arrives out of band (mid-run guard
 *  race). The frozen create decision dispatches anyway — the shared gate (C16.1.1)
 *  must block the create on the observed carrier and ADOPT it (C16.1.3), never mint a
 *  second issue for the title.
 *  Lane 2 (`spawned-intent-over-live-row`): the identity-preserving guarded re-dispatch
 *  path driven to exhaustion (permanent containment). The identity-only absence probe
 *  cannot see the imported same-title carriers, so pre-gate the guarded re-dispatch
 *  creates one anyway; post-gate the gate blocks, the row classifies multi-carrier and
 *  contains, and every later run is zero-request.
 *
 * Request-log contract note (T020): blocked/re-routed rows surface ONLY through existing
 * classification vocabularies (landing entries, containment terminals) — this file also
 * pins that no lane issues a `createIssue` for a canonical title that already has an
 * observed carrier (C16.3.3, asserted via the request log, not just reports).
 *
 * Hermetic (constitution VI): fake `LinearPort`, injected clock, placeholder identities.
 * Titles prefixed `duplicate-carrier-invariant —` (tier pattern).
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

const K_T013 = "sync-demo: Reconcile the quiet index";
const K_SPAWN = "sync-demo: Spawn the phantom carrier";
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

/** Seed an identity-blind imported carrier for `title` directly on the fake world. */
function seedCarrier(w: EngineWorld, n: number, title: string, description: string): IssueView {
  const view: IssueView = {
    id: SEED_ID(n),
    key: `ACME-${n}`,
    teamKey: "TEAM-A",
    projectId: "proj-alpha",
    title,
    description,
    stateType: "todo",
    updatedAt: "2026-01-01T00:00:01.000Z",
    archived: false,
  };
  w.fake.world.issues.set(view.id, view);
  return view;
}

/** Tracker-level canonical-title census over the whole project (C16.3.1 currency). */
function canonicalCount(w: EngineWorld, title: string): number {
  const k = normalizeTitle(title);
  return [...w.fake.world.issues.values()].filter((i) => normalizeTitle(i.title) === k).length;
}

/** Issues the ENGINE created this lane (fake mints `TEA-…` keys; seeds are `ACME-…`). */
const engineIssueCount = (w: EngineWorld): number =>
  [...w.fake.world.issues.values()].filter((i) => i.key.startsWith("TEA-")).length;

const okCreates = (w: EngineWorld, mark: number, titleIncludes: string): number =>
  callsOf(w, "createIssue", mark).filter((c) => c.ok && String((c.args[0] as CreateIssueInput).title ?? "").includes(titleIncludes)).length;

test("duplicate-carrier-invariant — mid-run carrier arrival: zero creates for the canonical title, one carrier at tracker level (C16.1.1, C16.1.3, AC1)", async () => {
  const w = await buildWorld("duplicate-carrier-invariant");
  try {
    // The plan freezes with the task unmatched…
    const engine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
    const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    assert.equal(plan.entries[0]!.decision, "create", "precondition: the frozen plan routes the task through the create path");

    // …then a competing carrier for the SAME canonical title arrives out of band.
    seedCarrier(w, 5, K_T013, "Imported copy — created outside the engine before sync managed the project.\n");

    const mark = callsMark(w);
    const res = await engine.applySyncPlan(plan, gates(w, plan));

    // C16.1.1 + C16.3.3: the gate blocks the create — ZERO createIssue for the title.
    assert.equal(okCreates(w, mark, "Reconcile the quiet index"), 0, "request log: no createIssue for a canonical title that has an observed carrier (C16.1.1)");
    // C16.1.3: exactly one observed carrier → ordinary classification ADOPTS it.
    const outcome = res.operations.find((o) => o.taskUuid === plan.entries[0]!.taskUuid);
    assert.equal(outcome?.status, "applied", "the blocked dispatch routes to ordinary classification (adopt) — never a blind create");
    assert.equal(outcome?.issueId, SEED_ID(5), "the row lands on the EXISTING carrier — no second issue for the title");
    // C16.3.1: the tracker-level law.
    assert.equal(canonicalCount(w, K_T013), 1, "at most ONE issue per canonical title in the project");
    assert.equal(engineIssueCount(w), 0, "the engine created NOTHING this lane");
    // The adopted carrier now carries the task's durable identity (ordinary landing).
    const url = attachmentUrlFor(w, plan.entries[0]!.taskUuid);
    const stamped = [...w.fake.world.attachments.values()].some((a) => a.issueId === SEED_ID(5) && a.url === url);
    assert.ok(stamped, "the adopted carrier gains the canonical identity attachment (ordinary classification, 027 landing posture)");

    // Convergence: later runs stay at one carrier with zero creates.
    for (const run of [2, 3]) {
      w.clock.advanceMs(1000);
      const markN = callsMark(w);
      await applyOnce(w);
      assert.equal(callsOf(w, "createIssue", markN).length, 0, `run ${run}: zero createIssue requests`);
      assert.equal(canonicalCount(w, K_T013), 1, `run ${run}: still exactly one carrier for the canonical title`);
    }
  } finally {
    await w.dispose();
  }
});

test("duplicate-carrier-invariant — guarded re-dispatch driven to exhaustion: multi-carrier containment holds, never a third carrier (US2 AC1, FR-005)", async () => {
  const w = await buildWorld("spawned-intent-over-live-row");
  try {
    // Run 1: the scripted single create failure leaves a live ambiguous row, zero carriers.
    await applyOnce(w);
    const uuid = (await buildPlan(w)).entries[0]!.taskUuid;
    const rows1 = await listIntentsByTask(w.state, uuid);
    assert.equal(rows1[0]?.status, "indeterminate", "precondition: run 1 recorded the ambiguity honestly");
    assert.equal(rows1[0]?.resolution, "re-resolvable");

    // Run 2: two carriers for the canonical title appear OUTSIDE the engine AFTER the
    // plan froze — the identity-only absence probe cannot see them.
    const engine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
    const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    const before5 = seedCarrier(w, 5, K_SPAWN, "Imported copy one — predates engine management.\n");
    const before6 = seedCarrier(w, 6, K_SPAWN, "Imported copy two — the imported-collision twin.\n");
    const mark2 = callsMark(w);
    await engine.applySyncPlan(plan, gates(w, plan));

    assert.equal(okCreates(w, mark2, "Spawn the phantom carrier"), 0, "the guarded re-dispatch never creates while the title has carriers (C16.1.2)");
    const rows2 = await listIntentsByTask(w.state, uuid);
    const row = rows2.find((i) => i.intentId === rows2[0]!.intentId)!;
    assert.equal(row.ambiguityClass, "multi-carrier", "the blocked dispatch follows ordinary classification: ≥2 carriers ⇒ multi-carrier (C16.1.3)");
    assert.equal(row.resolution, "permanently-contained", "…and the row contains (escalation through the existing containment vocabulary)");
    assert.deepEqual(w.fake.world.issues.get(SEED_ID(5)), before5, "containment NEVER repairs: carrier one is byte-untouched");
    assert.deepEqual(w.fake.world.issues.get(SEED_ID(6)), before6, "containment NEVER repairs: carrier two is byte-untouched");

    // Exhaustion: later runs stay contained, zero dispatches, no third carrier (FR-014).
    for (const run of [3, 4]) {
      w.clock.advanceMs(1000);
      const markN = callsMark(w);
      await applyOnce(w);
      assert.equal(callsOf(w, "createIssue", markN).length, 0, `run ${run}: zero createIssue for the contained row`);
      assert.equal(engineIssueCount(w), 0, `run ${run}: the engine never minted a carrier on this lane`);
      assert.equal(canonicalCount(w, K_SPAWN), 2, `run ${run}: the mess stays exactly as imported — no third carrier (C16.3.2)`);
    }
  } finally {
    await w.dispose();
  }
});

async function buildPlan(w: EngineWorld): Promise<Plan> {
  const engine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
  return engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
}
