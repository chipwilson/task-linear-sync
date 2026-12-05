/**
 * Feature 030 (T022 [US3]) — the widened ledger writer, unit level (contract C17.2.2;
 * data-model §5). `uncontainCreateIntent` preconditions GENERALIZE to the NEWEST
 * snapshot: present AND (for multi-carrier) `carriers[]` non-empty AND a valid same-run
 * trigger proof. Class checks evaluate the NEWEST snapshot (enabling the C17.4
 * transition into zero-carrier). Evidence-less rows (any class) are structurally
 * REFUSED (C17.6.3) — writer and release preconditions are the freeze's two guards.
 * `TERMINAL_RESOLUTIONS` and the ordinary terminal guards stay UNTOUCHED —
 * state-changing patches against terminal rows still throw.
 *
 * Hermetic (constitution VI): fake-port world + the durable writers; zero tracker calls.
 */
import { test } from "node:test";
import assert from "node:assert/strict";

import type { ContainmentEvidence, CreateIntent, CreateIntentTrailEntry } from "task-linear-sync/state";
import {
  readCreateIntent,
  recordReAmbiguityObservation,
  transitionCreateIntent,
  uncontainCreateIntent,
  writeCreateIntentBeforeAttempt,
} from "task-linear-sync/state";

import { buildWorld, type EngineWorld } from "../helpers/engine-harness.js";

const UUID = "0a0b0c0d-3030-4000-8000-000000000022";
const K = "sync-demo: Reconcile the colliding ledger";

function mcBlock(taskUuid: string, carriers: ContainmentEvidence["carriers"]): ContainmentEvidence {
  return {
    class: "multi-carrier",
    dispatchedTitle: K,
    collisionTitles: ["sync-demo: reconcile the colliding ledger"],
    ...(carriers !== undefined && carriers.length > 0 ? { carriers } : {}),
    planRef: { taskUuid, file: "specs/sync-demo/tasks.md", line: 3 },
    containedAt: "2026-12-04T09:00:00.000Z",
    containedRunId: "run-030-seed",
  };
}

const MC_CARRIERS: ContainmentEvidence["carriers"] = [
  { issueId: "iss-acme-5", issueKey: "ACME-5", title: K },
  { issueId: "iss-acme-6", issueKey: "ACME-6", title: K },
];

/** Seed a terminal-contained row through the SAME durable writers the engine uses. */
async function seedContainedRow(
  w: EngineWorld,
  intentId: string,
  opts: {
    cls: "zero-carrier" | "multi-carrier";
    block?: ContainmentEvidence;
    resolution?: "permanently-contained" | "re-resolvable";
    terminal?: true;
    trail?: readonly CreateIntentTrailEntry[];
  },
): Promise<CreateIntent> {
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
      ambiguityClass: opts.cls,
      resolution: opts.resolution ?? "permanently-contained",
      ambiguityCause: "create outcome indeterminate",
    },
    { kind: "classified", cause: `record-time class ${opts.cls}` },
  );
  if (opts.block !== undefined || opts.terminal === true) {
    // The terminal containment write rides the SAME atomic recorder the engine uses
    // (non-counting: this seed observes nothing, it records the terminal shape).
    await recordReAmbiguityObservation(w.state, intentId, {
      runId: "run-030-seed",
      observationKind: "seed-terminal",
      class: opts.cls,
      trigger: "guarded-redispatch-carrier-search",
      originalClass: opts.cls,
      countObservation: false,
      patch: {
        status: "indeterminate",
        ambiguityClass: opts.cls,
        resolution: opts.resolution ?? "permanently-contained",
        ambiguityCause: "create outcome indeterminate",
        ...(opts.block !== undefined ? { containment: opts.block } : {}),
        ...(opts.terminal === true ? { terminal: "contained-reambiguated" } : {}),
      },
      transition: { kind: "contained", cause: `seed: ${opts.cls} containment recorded` },
    });
  }
  if (opts.trail !== undefined && opts.trail.length > 0) {
    // Trail rides the same row (append-only vocabulary; the store exposes typed appends
    // for each kind — a raw terminal-safe append is exercised in T023/T024).
    const row = await readCreateIntent(w.state, intentId);
    assert.ok(row !== null);
    await w.state.writeJson(`intents/${intentId}.json`, { ...row, trail: [...(row.trail ?? []), ...opts.trail] });
  }
  const row = await readCreateIntent(w.state, intentId);
  assert.ok(row !== null, "the seeded row persists");
  return row;
}

async function world(): Promise<EngineWorld> {
  return buildWorld("indeterminate-create");
}

const proofBase = {
  runId: "run-030-uncontain",
  currentTitle: K,
  collisionTitlesAtDecision: [] as readonly string[],
};

test("C17.2.2 — an evidence-bearing multi-carrier row un-contains via a valid trigger proof", async () => {
  const w = await world();
  try {
    await seedContainedRow(w, "int-030-t022-mc", { cls: "multi-carrier", block: mcBlock(UUID, MC_CARRIERS) });
    const updated = await uncontainCreateIntent(w.state, "int-030-t022-mc", {
      ...proofBase,
      trigger: "evidence-change",
      currentTitle: "sync-demo: Reconcile the quiet index",
    });
    assert.equal(updated.status, "indeterminate");
    assert.equal(updated.resolution, "re-resolvable", "027 posture reused — the pipeLINE differs (D7)");
    assert.equal(updated.terminal, undefined, "no freeze survives: the row is un-contained for exactly one authorized cycle");
    assert.equal(updated.ambiguityClass, "multi-carrier", "the recorded class stays history (V4)");
    const un = (updated.trail ?? []).find((e) => "kind" in e && e.kind === "uncontained");
    assert.ok(un !== undefined, "the un-containment appends the `uncontained` trail entry");
    assert.ok((updated.transitions ?? []).some((t) => t.kind === "uncontained"), "the audit transition rides the same write");
  } finally {
    await w.dispose();
  }
});

test("C17.2.2 — the operator-release trigger still requires the EXACT pending release pairing", async () => {
  const w = await world();
  try {
    await seedContainedRow(w, "int-030-t022-rel", {
      cls: "multi-carrier",
      block: mcBlock(UUID, MC_CARRIERS),
      trail: [
        { kind: "release-recorded", seq: 1, at: "2026-12-04T10:00:00.000Z", idempotencyKey: "int-030-t022-rel|release|1|0", actor: "operator:test" },
      ],
    });
    await assert.rejects(
      uncontainCreateIntent(w.state, "int-030-t022-rel", { ...proofBase, trigger: "operator-release" }),
      /no pending operator release|refused/i,
      "a proof without the pending key is refused",
    );
    await assert.rejects(
      uncontainCreateIntent(w.state, "int-030-t022-rel", {
        ...proofBase,
        trigger: "operator-release",
        pendingReleaseKey: "int-030-t022-rel|release|999|9",
      }),
      /no pending operator release|refused/i,
      "a proof with a MISMATCHED key is refused",
    );
    const updated = await uncontainCreateIntent(w.state, "int-030-t022-rel", {
      ...proofBase,
      trigger: "operator-release",
      pendingReleaseKey: "int-030-t022-rel|release|1|0",
    });
    const kinds = (updated.trail ?? []).filter((e) => "kind" in e).map((e) => (e as { kind: string }).kind);
    assert.ok(kinds.includes("uncontained") && kinds.includes("release-consumed"), "the release is consumed in the SAME atomic write");
  } finally {
    await w.dispose();
  }
});

test("C17.6.3 — evidence-less multi-carrier rows are REFUSED structurally (never transition)", async () => {
  const w = await world();
  try {
    // Pre-030 row: no containment block at all.
    await seedContainedRow(w, "int-030-t022-legacy", { cls: "multi-carrier" });
    await assert.rejects(
      uncontainCreateIntent(w.state, "int-030-t022-legacy", { ...proofBase, trigger: "evidence-change" }),
      /refused/i,
      "legacy evidence-less rows can NEVER satisfy the preconditions",
    );
    // Post-029-era multi-carrier row WITH a count-era block (no structured carriers).
    await seedContainedRow(w, "int-030-t022-nocarriers", {
      cls: "multi-carrier",
      block: mcBlock(UUID, undefined),
    });
    await assert.rejects(
      uncontainCreateIntent(w.state, "int-030-t022-nocarriers", { ...proofBase, trigger: "evidence-change" }),
      /refused/i,
      "multi-carrier WITHOUT non-empty carriers[] stays frozen (C17.2.1/C17.6.3)",
    );
    const mid = await readCreateIntent(w.state, "int-030-t022-legacy");
    assert.equal(mid?.resolution, "permanently-contained", "refusal writes NOTHING");
    const mid2 = await readCreateIntent(w.state, "int-030-t022-nocarriers");
    assert.equal(mid2?.resolution, "permanently-contained", "refusal writes NOTHING");
  } finally {
    await w.dispose();
  }
});

test("C17.5.2 — class checks evaluate the NEWEST snapshot: a reclassified row un-contains under the zero-carrier rules", async () => {
  const w = await world();
  try {
    await seedContainedRow(w, "int-030-t022-recl", {
      cls: "multi-carrier",
      block: mcBlock(UUID, MC_CARRIERS),
      trail: [
        {
          kind: "reclassified-zero-carrier",
          seq: 1,
          at: "2026-12-04T11:00:00.000Z",
          runId: "run-030-cycle",
          idempotencyKey: "int-030-t022-recl|run-030-cycle",
          evidence: { absentCarrierKeys: ["ACME-5", "ACME-6"], collisionTitles: ["sync-demo: reconcile the colliding ledger"], currentTitle: K },
        },
      ],
    });
    const updated = await uncontainCreateIntent(w.state, "int-030-t022-recl", { ...proofBase, trigger: "evidence-change" });
    assert.equal(updated.resolution, "re-resolvable", "the class of record (newest snapshot) decides — 029's exits open (C17.5.2)");
    assert.equal(updated.ambiguityClass, "multi-carrier", "the row body stays recorded history (C17.5.3)");
  } finally {
    await w.dispose();
  }
});

test("029 posture UNCHANGED — zero-carrier preconditions byte-stable; wrong shapes refused", async () => {
  const w = await world();
  try {
    const zeroBlock: ContainmentEvidence = {
      class: "zero-carrier",
      dispatchedTitle: K,
      collisionTitles: ["sync-demo: reconcile the colliding ledger"],
      planRef: { taskUuid: UUID, file: "specs/sync-demo/tasks.md", line: 3 },
      containedAt: "2026-12-04T09:00:00.000Z",
      containedRunId: "run-030-seed",
    };
    await seedContainedRow(w, "int-030-t022-zero", { cls: "zero-carrier", block: zeroBlock, terminal: true });
    const updated = await uncontainCreateIntent(w.state, "int-030-t022-zero", { ...proofBase, trigger: "evidence-change" });
    assert.equal(updated.resolution, "re-resolvable", "the 029 zero-carrier path is unchanged");

    // Not permanently-contained ⇒ refused (029 guard byte-stable).
    await seedContainedRow(w, "int-030-t022-open", { cls: "zero-carrier", block: zeroBlock, resolution: "re-resolvable" });
    await assert.rejects(
      uncontainCreateIntent(w.state, "int-030-t022-open", { ...proofBase, trigger: "evidence-change" }),
      /refused/i,
    );
  } finally {
    await w.dispose();
  }
});

test("TERMINAL_RESOLUTIONS and the ordinary terminal guards are UNTOUCHED — terminal rows still refuse state-changing patches", async () => {
  const w = await world();
  try {
    await seedContainedRow(w, "int-030-t022-guard", { cls: "multi-carrier", block: mcBlock(UUID, MC_CARRIERS) });
    await assert.rejects(
      transitionCreateIntent(
        w.state,
        "int-030-t022-guard",
        { resolution: "re-resolvable" },
        { kind: "sneaky", cause: "a state-changing patch against the terminal row" },
      ),
      /terminal/i,
      "the sole un-containment writer stays the ONLY permitted path (C17.2.2)",
    );
    await assert.rejects(
      transitionCreateIntent(
        w.state,
        "int-030-t022-guard",
        { status: "reconciled" },
        { kind: "sneaky", cause: "an adoption patch against the terminal row" },
      ),
      /terminal/i,
    );
  } finally {
    await w.dispose();
  }
});
