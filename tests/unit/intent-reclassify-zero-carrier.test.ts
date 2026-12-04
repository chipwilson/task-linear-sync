/**
 * Feature 030 (T023 [US3]) — the class-transition writer, unit level (contract C17.5.1;
 * clarification Q2; data-model §3). `appendReclassificationRecord(store, intentId,
 * evidence, runId)` writes ONE `reclassified-zero-carrier` trail entry:
 *  - TERMINAL-SAFE — it never touches `status`/`resolution`/`terminal` (mirrors the
 *    terminal-safe release/retry-cycle appenders);
 *  - idempotency-keyed `${intentId}|${runId}` — a replay of the same cycle appends
 *    NOTHING (replay-safe);
 *  - V4 — the row body (`ambiguityClass`/`resolution`/`terminal`) is never rewritten;
 *    the class of record lives in the newest snapshot;
 *  - after it, `newestSnapshot().class === "zero-carrier"` and the row is eligible for
 *    029's TWO exits via newest-snapshot class checks (release + un-containment).
 *
 * Hermetic (constitution VI): fake-port world + the durable writers; zero tracker calls.
 */
import { test } from "node:test";
import assert from "node:assert/strict";

import type { ContainmentEvidence, CreateIntent, ReclassifiedZeroCarrierTrailEntry } from "task-linear-sync/state";
import {
  appendReclassificationRecord,
  readCreateIntent,
  recordReAmbiguityObservation,
  transitionCreateIntent,
  uncontainCreateIntent,
  writeCreateIntentBeforeAttempt,
} from "task-linear-sync/state";
import { newestSnapshot } from "../../src/engine/containment.js";
import { releaseContainedIntent } from "../../src/engine/release.js";

import { buildWorld, type EngineWorld } from "../helpers/engine-harness.js";

const UUID = "0a0b0c0d-3030-4000-8000-000000000023";
const K = "sync-demo: Reconcile the colliding ledger";
const CYCLE_RUN = "run-030-cycle";

const MC_BLOCK: ContainmentEvidence = {
  class: "multi-carrier",
  dispatchedTitle: K,
  collisionTitles: ["sync-demo: reconcile the colliding ledger"],
  carriers: [
    { issueId: "iss-acme-5", issueKey: "ACME-5", title: K },
    { issueId: "iss-acme-6", issueKey: "ACME-6", title: K },
  ],
  planRef: { taskUuid: UUID, file: "specs/sync-demo/tasks.md", line: 3 },
  containedAt: "2026-12-04T09:00:00.000Z",
  containedRunId: "run-030-seed",
};

const EVIDENCE = {
  absentCarrierKeys: ["ACME-5", "ACME-6"],
  collisionTitles: ["sync-demo: reconcile the colliding ledger"],
  currentTitle: K,
};

async function seedMcContained(w: EngineWorld, intentId: string): Promise<CreateIntent> {
  await writeCreateIntentBeforeAttempt(w.state, {
    intentId,
    runId: "run-030-seed",
    taskUuid: UUID,
    targetTeamKey: "TEAM-A",
    targetProject: "proj-alpha",
  });
  await transitionCreateIntent(
    w.state,
    intentId,
    {
      status: "indeterminate",
      ambiguityClass: "multi-carrier",
      resolution: "permanently-contained",
      ambiguityCause: "create outcome indeterminate (2 carriers share the canonical identity — integrity diagnostic)",
    },
    { kind: "classified", cause: "record-time class multi-carrier" },
  );
  await recordReAmbiguityObservation(w.state, intentId, {
    runId: "run-030-seed",
    observationKind: "seed-terminal",
    class: "multi-carrier",
    trigger: "guarded-redispatch-carrier-search",
    originalClass: "multi-carrier",
    countObservation: false,
    patch: {
      status: "indeterminate",
      ambiguityClass: "multi-carrier",
      resolution: "permanently-contained",
      ambiguityCause: "create outcome indeterminate",
      containment: MC_BLOCK,
    },
    transition: { kind: "contained", cause: "seed: multi-carrier containment recorded" },
  });
  const row = await readCreateIntent(w.state, intentId);
  assert.ok(row !== null);
  return row;
}

test("C17.5.1 — appendReclassificationRecord writes ONE reclassified-zero-carrier entry with the pairing key", async () => {
  const w = await buildWorld("indeterminate-create");
  try {
    await seedMcContained(w, "int-030-t023-one");
    const updated = await appendReclassificationRecord(w.state, "int-030-t023-one", EVIDENCE, CYCLE_RUN);

    const entries = (updated.trail ?? []).filter(
      (e): e is ReclassifiedZeroCarrierTrailEntry => "kind" in e && e.kind === "reclassified-zero-carrier",
    );
    assert.equal(entries.length, 1, "exactly ONE reclassification entry");
    const entry = entries[0]!;
    assert.equal(entry.seq, (updated.trail ?? []).length, "seq follows the existing append discipline (C12.5.2)");
    assert.equal(entry.runId, CYCLE_RUN, "the authorized retry cycle that observed the absence");
    assert.equal(entry.idempotencyKey, `int-030-t023-one|${CYCLE_RUN}`, "`${intentId}|${runId}` — replay-safe (C17.5.1)");
    assert.equal(entry.at, w.clock.iso(), "injected-clock ISO-8601 stamp");
    assert.deepEqual({ ...entry.evidence }, { ...EVIDENCE }, "the fresh zero-carrier evidence snapshot (§data-model 3)");
  } finally {
    await w.dispose();
  }
});

test("terminal-safe + V4 — the append NEVER touches status/resolution/terminal or rewrites the row body", async () => {
  const w = await buildWorld("indeterminate-create");
  try {
    const before = await seedMcContained(w, "int-030-t023-safe");
    const updated = await appendReclassificationRecord(w.state, "int-030-t023-safe", EVIDENCE, CYCLE_RUN);
    assert.equal(updated.status, before.status, "status untouched");
    assert.equal(updated.resolution, before.resolution, "resolution untouched (C17.5.3)");
    assert.equal(updated.terminal, before.terminal, "terminal untouched — the row STAYS contained (terminal-safe append)");
    assert.equal(updated.ambiguityClass, "multi-carrier", "V4 — the recorded class stays history");
    assert.deepEqual(updated.containment, MC_BLOCK, "the first containment is never re-pointed (V3)");
    assert.deepEqual(
      (updated.trail ?? []).filter((e) => !("kind" in e)),
      (before.trail ?? []).filter((e) => !("kind" in e)),
      "existing trail entries are byte-retained (append-only)",
    );
  } finally {
    await w.dispose();
  }
});

test("idempotency — replaying the same cycle (intentId|runId) appends NOTHING", async () => {
  const w = await buildWorld("indeterminate-create");
  try {
    await seedMcContained(w, "int-030-t023-replay");
    const first = await appendReclassificationRecord(w.state, "int-030-t023-replay", EVIDENCE, CYCLE_RUN);
    const again = await appendReclassificationRecord(w.state, "int-030-t023-replay", EVIDENCE, CYCLE_RUN);
    assert.deepEqual(again, first, "the replay returns the row unchanged");
    const n = (again.trail ?? []).filter((e) => "kind" in e && e.kind === "reclassified-zero-carrier").length;
    assert.equal(n, 1, "one entry only — never double-counted");
    // A DIFFERENT cycle run id is a distinct key (a later cycle may re-observe).
    const later = await appendReclassificationRecord(w.state, "int-030-t023-replay", EVIDENCE, "run-030-cycle-2");
    assert.equal((later.trail ?? []).filter((e) => "kind" in e && e.kind === "reclassified-zero-carrier").length, 2);
  } finally {
    await w.dispose();
  }
});

test("after the transition the NEWEST snapshot is zero-carrier and the row is eligible for 029's TWO exits", async () => {
  const w = await buildWorld("indeterminate-create");
  try {
    await seedMcContained(w, "int-030-t023-exits");
    const updated = await appendReclassificationRecord(w.state, "int-030-t023-exits", EVIDENCE, CYCLE_RUN);

    const snap = newestSnapshot(updated);
    assert.equal(snap?.class, "zero-carrier", "from the entry on, the class of record is zero-carrier (§3)");
    assert.equal(snap?.carriers, undefined, "zero-carrier snapshots never carry carriers (V1)");
    assert.deepEqual([...(snap?.collisionTitles ?? [])], EVIDENCE.collisionTitles, "the fresh evidence snapshot wins");

    // Exit 1 — intent-release: the release class check evaluates the NEWEST snapshot.
    const release = await releaseContainedIntent(w.deps, { intentId: "int-030-t023-exits" }, { actor: "operator:test" });
    const afterRelease = await readCreateIntent(w.state, "int-030-t023-exits");
    assert.ok(
      (afterRelease?.trail ?? []).some((e) => "kind" in e && e.kind === "release-recorded"),
      `release granted (${release.releaseKey}) under 029 rules`,
    );

    // Exit 2 — the writer accepts the 029 zero-carrier un-containment for this row.
    const uncontained = await uncontainCreateIntent(w.state, "int-030-t023-exits", {
      trigger: "operator-release",
      runId: "run-030-exit",
      currentTitle: K,
      collisionTitlesAtDecision: [],
      pendingReleaseKey: release.releaseKey,
    });
    assert.equal(uncontained.resolution, "re-resolvable", "029's guarded pipeline becomes reachable (a later trigger, not this cycle)");
    assert.equal(uncontained.ambiguityClass, "multi-carrier", "C17.5.3 — history stays append-only and fully replayable");
  } finally {
    await w.dispose();
  }
});
