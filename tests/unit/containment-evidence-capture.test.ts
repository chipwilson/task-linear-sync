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
 */
import { test } from "node:test";
import assert from "node:assert/strict";

import type { IssueCandidate, IssueView } from "task-linear-sync/ports";
import type { CreateIntent } from "task-linear-sync/state";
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
  const row = await writeCreateIntentBeforeAttempt(w.state, {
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
