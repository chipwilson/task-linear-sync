/**
 * Feature 029 (T004) — containment-evidence capture at the zero-carrier TERMINAL write
 * (research D2; contract C12.1; quickstart red-first). Drives `recognizeGuardedAmbiguity`
 * with fake deps (harness world: fake port, temp state, injected clock, test screener):
 *
 *  (a) a zero-carrier termination writes the additive `containment` block EXACTLY ONCE
 *      (first containment only, never re-pointed — C12.1.1) with `collisionTitles`
 *      stable-sorted/deduplicated and `planRef.taskUuid` equal to the row's `taskUuid`
 *      (data-model §2), while `ambiguityCause` prose stays exactly as 028 wrote it (D2);
 *  (b) V1 — non-zero-carrier terminations never gain the block (multi-carrier via the
 *      alternate channel, C11.3.2; search-failure annotation path, D2).
 *
 * Feature 030 (T004) extends the file with the NEWEST-SNAPSHOT evidence accessors
 * (V3/C17.1.2): `newestSnapshot`/`newestCollisionSnapshot` resolve `class` AND
 * `carriers` from the newest trail snapshot when present; the top-level `containment`
 * stays first-containment history, never re-pointed; a `reclassified-zero-carrier`
 * entry makes the newest snapshot zero-carrier (§3, without `carriers`); zero-carrier
 * snapshots never carry `carriers` (V1).
 */
import { test } from "node:test";
import assert from "node:assert/strict";

import type { Plan } from "task-linear-sync/domain";
import type { IssueCandidate, IssueView } from "task-linear-sync/ports";
import type { ContainmentEvidence, CreateIntent, CreateIntentTrailEntry } from "task-linear-sync/state";
import {
  writeCreateIntentBeforeAttempt,
  transitionCreateIntent,
  updateCreateIntentStatus,
  readCreateIntent,
} from "task-linear-sync/state";
import { canonicalAttachmentUrl } from "task-linear-sync/urls";

import { buildWorld, uuidFromLabel, type EngineWorld } from "../helpers/engine-harness.js";
import { newReAmbiguityRunState, recognizeGuardedAmbiguity, reproducibleClause } from "../../src/engine/reambiguity.js";

const UUID = "0a0b0c0d-2222-4000-8000-000000000029";

/** Seed a zero-carrier classified PARENT row (the recorded class recognition compares against). */
async function seedParent(w: EngineWorld, intentId: string, cls: "zero-carrier" | "search-failure"): Promise<void> {
  await writeCreateIntentBeforeAttempt(w.state, {
    intentId,
    runId: "run-t004-parent",
    taskUuid: UUID,
    targetTeamKey: "TEAM-A",
    targetProject: "proj-alpha",
  });
  await transitionCreateIntent(
    w.state,
    intentId,
    {
      status: "indeterminate",
      ambiguityClass: cls,
      resolution: "re-resolvable",
      ambiguityCause: `create outcome indeterminate (${cls === "zero-carrier" ? "no carrier reconciled" : "carrier search failed"})`,
    },
    { kind: "classified", cause: `record-time class ${cls}` },
  );
}

/** Seed a born-of-guarded-attempt SPAWNED row (the row recognition terminates). */
async function seedSpawned(w: EngineWorld, intentId: string, parentId: string): Promise<CreateIntent> {
  await writeCreateIntentBeforeAttempt(w.state, {
    intentId,
    runId: "run-t004-run",
    taskUuid: UUID,
    targetTeamKey: "TEAM-A",
    targetProject: "proj-alpha",
    spawnedFromIntentId: parentId,
    guard: { bornOfGuardedAttempt: true },
  });
  await updateCreateIntentStatus(w.state, intentId, "indeterminate");
  return readCreateIntent(w.state, intentId) as Promise<CreateIntent>;
}

/** A carrier INVISIBLE to identity-URL search — observable only through the alternate channel. */
function seedBlindCarrier(w: EngineWorld, candidate: IssueCandidate, taskUuid: string): void {
  const view: IssueView = {
    id: candidate.id,
    key: `CAR-${candidate.id.slice(-3)}`,
    teamKey: "TEAM-A",
    projectId: "proj-alpha",
    title: candidate.title,
    description: "Placeholder carrier body.\n",
    stateType: "todo",
    updatedAt: "2026-01-01T00:00:03.000Z",
    archived: false,
  };
  w.fake.world.issues.set(view.id, view);
  const attId = `att-t004-${view.id}`;
  w.fake.world.attachments.set(attId, {
    id: attId,
    issueId: view.id,
    url: canonicalAttachmentUrl(w.config, taskUuid),
    title: "task-linear-sync sync state",
    metadata: { taskUuid },
  });
  const perIssue = w.fake.world.perIssue.get(view.id) ?? [];
  perIssue.push(attId);
  w.fake.world.perIssue.set(view.id, perIssue);
}

test("029 T004 — the zero-carrier termination records the containment evidence exactly once, un-repointable", async () => {
  const w = await buildWorld("indeterminate-create");
  try {
    await seedParent(w, "int-t004-parent", "zero-carrier");
    const row = await seedSpawned(w, "int-t004-spawn", "int-t004-parent");
    w.fake.scriptCandidates([]); // zero alternate-channel candidates ⇒ terminal

    const res = await recognizeGuardedAmbiguity(w.deps, newReAmbiguityRunState(), {
      row,
      uuid: UUID,
      runId: "run-t004-run",
      parentClass: "zero-carrier",
      observedClass: "zero-carrier",
      observationKind: "guarded-classification",
      baseCause: "create outcome indeterminate (no carrier reconciled) — subtree skipped, exactly-one-attempt honored, replay permanently prohibited (FR-012)",
      presentedTitle: "Collide: reconcile the ledger",
      teamKey: "TEAM-A",
      project: "proj-alpha",
      containment: {
        collisionTitles: ["zeta: audit the ledger", "alpha: audit the ledger", "collide: reconcile the ledger"],
        file: "specs/sync-demo/tasks.md",
        line: 12,
      },
    });
    assert.equal(res.kind, "terminated");

    const frozen = await readCreateIntent(w.state, "int-t004-spawn");
    assert.ok(frozen, "the row survived the terminal write");
    assert.equal(frozen.terminal, "contained-reambiguated");
    assert.equal(frozen.resolution, "permanently-contained");
    const evidence = frozen.containment;
    assert.ok(evidence !== undefined, "C12.1 — the zero-carrier terminal write records the block");
    assert.equal(evidence.class, "zero-carrier", "V1 — the class is always zero-carrier");
    assert.equal(evidence.dispatchedTitle, "Collide: reconcile the ledger");
    assert.deepEqual(
      [...evidence.collisionTitles],
      ["alpha: audit the ledger", "collide: reconcile the ledger", "zeta: audit the ledger"],
      "stable-sorted, deduplicated (§2)",
    );
    assert.equal(evidence.planRef.taskUuid, frozen.taskUuid, "planRef.taskUuid equals the row's taskUuid (§2)");
    assert.equal(evidence.planRef.file, "specs/sync-demo/tasks.md");
    assert.equal(evidence.planRef.line, 12);
    assert.equal(evidence.containedAt, w.clock.iso());
    assert.equal(evidence.containedRunId, "run-t004-run");
    // D2 — ambiguityCause prose stays exactly as 028 wrote it (the block is machine data).
    const cause = frozen.ambiguityCause ?? "";
    assert.ok(cause.endsWith(reproducibleClause(2)), "028 cause clause untouched");
    assert.ok(!cause.includes("alpha: audit the ledger"), "no titles leak into the prose");

    // A second terminal-path observation (fresh cycle) must NOT re-point the block (C12.1.1).
    w.fake.scriptCandidates([]);
    const again = await recognizeGuardedAmbiguity(w.deps, newReAmbiguityRunState(), {
      row: frozen,
      uuid: UUID,
      runId: "run-t004-run-2",
      parentClass: "zero-carrier",
      observedClass: "zero-carrier",
      observationKind: "retry-classification",
      baseCause: "create outcome indeterminate (no carrier reconciled)",
      presentedTitle: "Collide: reconcile the ledger",
      teamKey: "TEAM-A",
      project: "proj-alpha",
      containment: { collisionTitles: ["totally: new collision"], line: 99 },
    });
    assert.ok(again.kind === "terminated" || again.kind === "annotated");
    const after = await readCreateIntent(w.state, "int-t004-spawn");
    assert.deepEqual(after?.containment, evidence, "the FIRST containment is frozen history — never re-pointed");
  } finally {
    await w.dispose();
  }
});

test("V1 — multi-carrier containment via the alternate channel never gains the block", async () => {
  const w = await buildWorld("indeterminate-create");
  try {
    await seedParent(w, "int-t004-parent-mc", "zero-carrier");
    const row = await seedSpawned(w, "int-t004-spawn-mc", "int-t004-parent-mc");
    const c1 = { id: uuidFromLabel("t004/mc-1"), key: "MC-1", title: "Collide: reconcile the ledger" };
    const c2 = { id: uuidFromLabel("t004/mc-2"), key: "MC-2", title: "Collide: reconcile the ledger" };
    seedBlindCarrier(w, c1, UUID);
    seedBlindCarrier(w, c2, UUID);
    w.fake.scriptCandidates([c1, c2]);

    const res = await recognizeGuardedAmbiguity(w.deps, newReAmbiguityRunState(), {
      row,
      uuid: UUID,
      runId: "run-t004-mc",
      parentClass: "zero-carrier",
      observedClass: "zero-carrier",
      observationKind: "guarded-classification",
      baseCause: "create outcome indeterminate",
      presentedTitle: "Collide: reconcile the ledger",
      teamKey: "TEAM-A",
      project: "proj-alpha",
      containment: { collisionTitles: ["collide: reconcile the ledger"] },
    });
    assert.equal(res.kind, "multi-carrier-contained");
    const row2 = await readCreateIntent(w.state, "int-t004-spawn-mc");
    assert.equal(row2?.ambiguityClass, "multi-carrier");
    assert.equal(row2?.containment, undefined, "C12.1.2 — multi-carrier rows never gain the block");
  } finally {
    await w.dispose();
  }
});

test("V1 — a search-failure annotation (never terminates) never gains the block", async () => {
  const w = await buildWorld("indeterminate-create");
  try {
    await seedParent(w, "int-t004-parent-sf", "search-failure");
    const row = await seedSpawned(w, "int-t004-spawn-sf", "int-t004-parent-sf");

    const res = await recognizeGuardedAmbiguity(w.deps, newReAmbiguityRunState(), {
      row,
      uuid: UUID,
      runId: "run-t004-sf",
      parentClass: "search-failure",
      observedClass: "search-failure",
      observationKind: "guarded-classification",
      baseCause: "create outcome indeterminate (carrier search failed)",
      presentedTitle: "Collide: reconcile the ledger",
      teamKey: "TEAM-A",
      project: "proj-alpha",
    });
    assert.equal(res.kind, "annotated");
    const row2 = await readCreateIntent(w.state, "int-t004-spawn-sf");
    assert.equal(row2?.terminal, undefined, "search-failure equality annotates, never terminates (D2)");
    assert.equal(row2?.containment, undefined, "V1 — search-failure rows never gain the block");
  } finally {
    await w.dispose();
  }
});

// ───────────────── 030 (T004) — newest-snapshot evidence accessors (V3 / C17.1.2 / §3)

import { buildContainmentsProjection, newestCollisionSnapshot, newestSnapshot } from "../../src/engine/containment.js";

const T004_UUID = "0a0b0c0d-3030-4000-8000-000000000030";

const FIRST_MC: ContainmentEvidence = {
  class: "multi-carrier",
  dispatchedTitle: "Collide: reconcile the ledger",
  collisionTitles: ["collide: reconcile the ledger"],
  carriers: [
    { issueId: "iss-proj-10", issueKey: "PROJ-10", title: "Collide: reconcile the ledger" },
    { issueKey: "PROJ-9", title: "Collide: reconcile the ledger" },
  ],
  planRef: { taskUuid: T004_UUID, file: "specs/sync-demo/tasks.md", line: 4 },
  containedAt: "2026-12-04T09:00:00.000Z",
  containedRunId: "run-030-a",
};

const FRESH_MC: ContainmentEvidence = {
  ...FIRST_MC,
  collisionTitles: ["collide: audit the ledger"],
  carriers: [
    { issueId: "iss-proj-12", issueKey: "PROJ-12", title: "Collide: audit the ledger" },
    { issueKey: "PROJ-7", title: "Collide: audit the ledger" },
  ],
  containedRunId: "run-030-b",
};

const ZERO_BLOCK: ContainmentEvidence = {
  class: "zero-carrier",
  dispatchedTitle: "Collide: reconcile the ledger",
  collisionTitles: ["collide: audit the ledger", "collide: reconcile the ledger"],
  planRef: { taskUuid: T004_UUID, file: "specs/sync-demo/tasks.md", line: 4 },
  containedAt: "2026-12-04T09:00:00.000Z",
  containedRunId: "run-030-a",
};

/** Hand-built contained row (hermetic, zero I/O — the containment-projection idiom). */
function contained030Row(trail: readonly CreateIntentTrailEntry[], block: ContainmentEvidence | undefined): CreateIntent {
  return {
    intentId: "int-030-t004",
    runId: "run-030-a",
    taskUuid: T004_UUID,
    targetTeamKey: "TEAM-A",
    targetProject: "proj-alpha",
    status: "indeterminate",
    createdAt: "2026-12-04T09:00:00.000Z",
    updatedAt: "2026-12-04T09:00:00.000Z",
    ambiguityClass: block?.class ?? "multi-carrier",
    resolution: "permanently-contained",
    ambiguityCause: "hand-built fixture",
    ...(block !== undefined ? { terminal: "contained-reambiguated" as const, containment: block } : {}),
    ...(trail.length > 0 ? { trail } : {}),
  };
}

const planWith = (): Plan =>
  ({
    entries: [{ taskUuid: T004_UUID, localTaskId: "1.1", filePath: "specs/sync-demo/tasks.md", desiredTitle: "Collide: reconcile the ledger" }],
  }) as unknown as Plan;

test("030 T004 — the NEWEST trail snapshot governs: class and carriers resolve newest-first; the first containment is never re-pointed (V3/C17.1.2)", () => {
  const recontained: CreateIntentTrailEntry = {
    kind: "retry-cycle-recontained",
    seq: 1,
    at: "2026-12-04T10:00:00.000Z",
    trigger: "evidence-change",
    runId: "run-030-b",
    evidence: FRESH_MC,
  };
  const row = contained030Row([recontained], FIRST_MC);

  // Newest snapshot WINS: class + carriers come from the FRESH trail snapshot.
  const snap = newestSnapshot(row);
  assert.ok(snap !== undefined);
  assert.equal(snap.class, "multi-carrier");
  assert.deepEqual([...snap.collisionTitles], [...FRESH_MC.collisionTitles], "newest collision titles win");
  assert.deepEqual([...snap.carriers!], [...FRESH_MC.carriers!], "carriers resolve from the newest trail snapshot");

  // Escalation reads the newest snapshot too (C12.4.2/C13.1.3 discipline preserved).
  const collision = newestCollisionSnapshot(row);
  assert.deepEqual([...(collision?.collisionTitles ?? [])], [...FRESH_MC.collisionTitles]);
  const projection = buildContainmentsProjection([row], planWith());
  assert.deepEqual([...(projection?.entries[0]?.conflictingTitles ?? [])], [...FRESH_MC.collisionTitles], "escalation names the NEWEST snapshot");

  // V3 — the top-level block stays first-containment history, never re-pointed.
  assert.deepEqual(row.containment, FIRST_MC);
  assert.deepEqual([...(newestSnapshot(contained030Row([], FIRST_MC))?.carriers ?? [])], [...FIRST_MC.carriers!], "absent trail snapshots ⇒ the first-containment block resolves");
});

test("030 §3 / C17.5 — a reclassified-zero-carrier trail entry makes the newest snapshot zero-carrier, WITHOUT carriers", () => {
  const trail: CreateIntentTrailEntry[] = [
    { kind: "retry-cycle-recontained", seq: 1, at: "2026-12-04T10:00:00.000Z", trigger: "evidence-change", runId: "run-030-b", evidence: FRESH_MC },
    {
      kind: "reclassified-zero-carrier",
      seq: 2,
      at: "2026-12-04T11:00:00.000Z",
      runId: "run-030-c",
      idempotencyKey: "int-030-t004|run-030-c",
      evidence: {
        absentCarrierKeys: ["PROJ-12", "PROJ-7"],
        collisionTitles: ["collide: audit the ledger"],
        currentTitle: "Collide: reconcile the ledger",
      },
    },
  ];
  const row = contained030Row(trail, FIRST_MC);

  const snap = newestSnapshot(row);
  assert.ok(snap !== undefined);
  assert.equal(snap.class, "zero-carrier", "after the reclassification the NEWEST snapshot is zero-carrier (§3)");
  assert.equal(snap.carriers, undefined, "zero-carrier snapshots never carry carriers (V1)");
  assert.deepEqual([...snap.collisionTitles], ["collide: audit the ledger"], "the fresh zero-carrier evidence snapshot wins");

  // V3/V4 — the transition read nothing away: the block and row body stay frozen history.
  assert.deepEqual(row.containment, FIRST_MC, "the first containment is never re-pointed");
  assert.equal(row.ambiguityClass, "multi-carrier", "V4 — row body class stays recorded history; the class of record lives in the newest snapshot");
});

test("030 V1 — zero-carrier snapshots never carry carriers; a legacy row without evidence resolves NO snapshot", () => {
  const zero = contained030Row([], ZERO_BLOCK);
  const snap = newestSnapshot(zero);
  assert.equal(snap?.class, "zero-carrier");
  assert.equal(snap?.carriers, undefined, "V1 — zero-carrier snapshots never carry carriers");
  assert.deepEqual([...(snap?.collisionTitles ?? [])], [...ZERO_BLOCK.collisionTitles]);

  // Legacy (pre-029) row: no block, no evidence trail — nothing to escalate on (V2 posture).
  const legacy = contained030Row([], undefined);
  assert.equal(newestSnapshot(legacy), undefined);
  assert.equal(newestCollisionSnapshot(legacy), undefined);
});


// ───────── 030 (T024) — MULTI-CARRIER terminal write captures the structured set
// (contract C17.1; research D5; C12.1.2 amended by C17.2.1 for evidence-bearing rows)

import type { Plan as PlanDomain } from "task-linear-sync/domain";
import type { GateRequest } from "task-linear-sync/gates";
import { listIntentsByTask } from "task-linear-sync/state";
import { appendRetryCycleOutcome } from "task-linear-sync/state";
import { attachEngine } from "../helpers/engine-harness.js";
import { createSyncEngine } from "../../src/engine/create.js";

const SEED_MC_ID = (n: number): string => `ac000000-0000-4000-8000-0000000003${n}`;
const SEED_MC_TITLE = "sync-demo: Contain the colliding ledger";

/**
 * Drive the seeded dual-carrier world (the C16.3.2 scenario): run 1 takes the scripted
 * create failure (nothing lands); then TWO same-canonical-title carriers appear OUTSIDE
 * the engine (post-plan-freeze imports, no identity attachments — reachable only through
 * title-observed sets, exactly the fleet's imported-collision shape). Run 2 hits the
 * dispatch-gate block leg — the 030-era multi-carrier TERMINAL write. Returns the row id.
 */
async function driveSeededMultiCarrier(w: EngineWorld): Promise<string> {
  const engine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
  const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
  const gates = (p: PlanDomain): GateRequest => ({
    applyFlag: true,
    confirmationKey: w.config.confirmationKey,
    acceptLowConfidence: p.lowConfidencePresent,
  });
  await engine.applySyncPlan(plan, gates(plan));
  const uuid = plan.entries[0]!.taskUuid;
  const rows1 = await listIntentsByTask(w.state, uuid);
  const intentId = rows1[rows1.length - 1]!.intentId;
  for (const n of [5, 6]) {
    w.fake.world.issues.set(SEED_MC_ID(n), {
      id: SEED_MC_ID(n),
      key: `ACME-${n}`,
      teamKey: "TEAM-A",
      projectId: "proj-alpha",
      title: SEED_MC_TITLE,
      description: "Imported copy — predates engine management of the project.\n",
      stateType: "todo",
      updatedAt: "2026-01-01T00:00:01.000Z",
      archived: false,
    });
  }
  await engine.applySyncPlan(plan, gates(plan));
  return intentId;
}

test("030 T024 — the multi-carrier terminal write records the structured carrier set (C17.1.1): class, non-empty carriers stable-sorted by issueKey, planRef/stamps; prose shape unchanged", async () => {
  const w = await buildWorld("seeded-multi-carrier-containment");
  try {
    const intentId = await driveSeededMultiCarrier(w);
    const row = await readCreateIntent(w.state, intentId);
    assert.ok(row !== null);
    assert.equal(row.ambiguityClass, "multi-carrier");
    assert.equal(row.resolution, "permanently-contained");

    const evidence = row.containment;
    assert.ok(evidence !== undefined, "C17.1.1 — the multi-carrier terminal write records the block (C12.1.2 amended for evidence-bearing rows)");
    assert.equal(evidence.class, "multi-carrier", "the block names the multi-carrier class");
    assert.ok(evidence.carriers !== undefined && evidence.carriers.length >= 2, "carriers[] captured from the SAME observed candidate set — non-empty");
    const keys = evidence.carriers.map((c) => c.issueKey);
    assert.deepEqual([...keys], [...keys].sort(), "stable-sorted by issueKey (data-model §2)");
    assert.ok(
      evidence.carriers.every((c) => c.title === SEED_MC_TITLE),
      "each carrier records its title at the containment moment — the only time the full set exists (D5)",
    );
    const ids = evidence.carriers.map((c) => c.issueId);
    assert.ok(ids.every((id) => id === undefined || typeof id === "string"), "issueId optional per C17.1.1");
    assert.ok(ids.includes(SEED_MC_ID(5)) && ids.includes(SEED_MC_ID(6)), "both competing carriers are named");
    assert.equal(evidence.planRef.taskUuid, row.taskUuid, "planRef.taskUuid equals the row's taskUuid (§2)");
    assert.ok(typeof evidence.containedAt === "string" && evidence.containedAt.length > 0, "injected-clock stamp");
    assert.ok(typeof evidence.containedRunId === "string" && evidence.containedRunId.length > 0, "containing run id");

    // ambiguityCause prose shape unchanged (the block is the machine surface; 029 D2).
    const cause = row.ambiguityCause ?? "";
    assert.ok(
      /^create outcome indeterminate \(\d+ carriers share the canonical identity — integrity diagnostic\) — subtree skipped, exactly-one-attempt honored, replay permanently prohibited \(FR-012\)$/.test(cause),
      `prose keeps the indeterminateDetail shape verbatim, got: ${cause}`,
    );
    assert.ok(!cause.includes("ACME-"), "no carrier keys leak into the prose");
  } finally {
    await w.dispose();
  }
});

test("030 T024 — V1 stays V1: a zero-carrier terminal write NEVER gains carriers[]", async () => {
  const w = await buildWorld("indeterminate-create");
  try {
    await seedParent(w, "int-t024-parent-zero", "zero-carrier");
    const row = await seedSpawned(w, "int-t024-spawn-zero", "int-t024-parent-zero");
    w.fake.scriptCandidates([]);

    const res = await recognizeGuardedAmbiguity(w.deps, newReAmbiguityRunState(), {
      row,
      uuid: UUID,
      runId: "run-t024-zero",
      parentClass: "zero-carrier",
      observedClass: "zero-carrier",
      observationKind: "guarded-classification",
      baseCause: "create outcome indeterminate (no carrier reconciled)",
      presentedTitle: "Collide: reconcile the ledger",
      teamKey: "TEAM-A",
      project: "proj-alpha",
      containment: { collisionTitles: ["collide: reconcile the ledger"], file: "specs/sync-demo/tasks.md", line: 7 },
    });
    assert.equal(res.kind, "terminated");
    const frozen = await readCreateIntent(w.state, "int-t024-spawn-zero");
    assert.ok(frozen?.containment !== undefined, "029 capture posture unchanged");
    assert.equal(frozen!.containment!.carriers, undefined, "V1 — zero-carrier rows never gain carriers");
  } finally {
    await w.dispose();
  }
});

test("030 T024 — a FRESH re-containment snapshot rides the trail; the first containment is never re-pointed (C17.1.2)", async () => {
  const w = await buildWorld("seeded-multi-carrier-containment");
  try {
    const intentId = await driveSeededMultiCarrier(w);
    const first = await readCreateIntent(w.state, intentId);
    const block = first?.containment;
    assert.ok(block !== undefined, "precondition: the 030 terminal write recorded the block");

    // The authorized-cycle re-containment discipline (as the 029 appender does, and as
    // the multi-carrier retry pipeline will): a FRESH snapshot appends a trail entry…
    const fresh: ContainmentEvidence = {
      ...block,
      carriers: [
        { issueId: SEED_MC_ID(7), issueKey: "ACME-7", title: SEED_MC_TITLE },
        { issueId: SEED_MC_ID(8), issueKey: "ACME-8", title: SEED_MC_TITLE },
      ],
      containedRunId: "run-t024-recontained",
    };
    await appendRetryCycleOutcome(w.state, intentId, {
      kind: "retry-cycle-recontained",
      trigger: "evidence-change",
      runId: "run-t024-recontained",
      evidence: fresh,
    });
    const after = await readCreateIntent(w.state, intentId);
    assert.deepEqual(after?.containment, block, "the FIRST containment is frozen history — never re-pointed");
    assert.deepEqual([...(newestSnapshot(after!)?.carriers ?? [])], [...fresh.carriers!], "escalation/eligibility read the NEWEST snapshot");
  } finally {
    await w.dispose();
  }
});
