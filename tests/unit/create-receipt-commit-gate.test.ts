/**
 * T008 [P] [US1] (feature 032) — "no record, no claim" (spec US1 AC1, FR-002,
 * C1.2.3; research R4) over world `receipt-write-failure/`.
 *
 * The server ACCEPTS the create but the run cannot record it: the `receipts/` writer
 * throws (wrapped StateStore). The commit path must then refuse every claim:
 *  - NO `confirmed-created` — the intent ends `indeterminate` UNCLASSIFIED (no
 *    `ambiguityClass`, no `resolution`): the permanent-containment posture that is
 *    never re-probed and never re-dispatched; the audit trail names the receipt-write
 *    failure;
 *  - the cell reports `failed` with a detail carrying the `"outcome indeterminate"`
 *    discriminator (today's `create-indeterminate` honesty surface, byte-shaped);
 *  - NO receipt row exists, and the report claims NO loss (no durable receipt ⇒ no
 *    evidence pair ⇒ zero blame, `acceptedCreateLosses` ABSENT);
 *  - three further applying runs dispatch ZERO creates for the task (FR-002).
 *
 * Hermetic (constitution VI): fake `LinearPort` world, injected clock, placeholder
 * identities only (Principle III).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import type { GateRequest } from "task-linear-sync/gates";
import type { CreateIntent } from "task-linear-sync/domain";
import type { EngineDependencies } from "task-linear-sync/ports";

import { buildWorld, callsMark, callsOf, type EngineWorld } from "../helpers/engine-harness.js";
import { createSyncEngine } from "../../src/engine/create.js";

function gates(world: EngineWorld, lowConfidencePresent: boolean): GateRequest {
  return { applyFlag: true, confirmationKey: world.config.confirmationKey, acceptLowConfidence: lowConfidencePresent };
}

/** Store whose `receipts/` writes all fail (disk/permission-shaped fault). */
function rejectingStore(world: EngineWorld): EngineDependencies["state"] {
  const base = world.state;
  return {
    ...base,
    async writeJson(rel: string, value: unknown): Promise<void> {
      if (rel.startsWith("receipts/")) throw new Error("injected: receipts volume is read-only");
      await base.writeJson(rel, value);
    },
  };
}

test("accepted response that cannot be receipted ⇒ indeterminate UNCLASSIFIED, no claims, permanent containment across four runs", async () => {
  const w = await buildWorld("receipt-write-failure");
  try {
    const engine = createSyncEngine({ ...w.deps, state: rejectingStore(w) }, { keyProvider: w.keyProvider });
    const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    const cell = plan.entries.find((e) => e.decision === "create");
    assert.ok(cell, "the zero-match task plans as a create cell");

    const result = await engine.applySyncPlan(plan, gates(w, plan.lowConfidencePresent));

    // ── The cell: honest failure carrying the create-indeterminate discriminator. ─────
    const failed = result.operations.find((o) => o.taskUuid === cell!.taskUuid);
    assert.ok(failed, "the cell carries an outcome");
    assert.equal(failed.status, "failed", "accepted-but-unreceiptable is a failed cell, never `applied`");
    assert.match(failed.detail ?? "", /outcome indeterminate/, "the discriminator rides (create-indeterminate posture)");
    assert.match(failed.detail ?? "", /could not be receipted/, "the cause names the receipt-write failure");
    assert.match(failed.detail ?? "", /never re-dispatched/, "the containment promise is stated");

    // ── The intent: terminal indeterminate, UNCLASSIFIED, never confirmed-created. ────
    const intentFiles = readdirSync(w.state.paths.intents).filter((f) => f.endsWith(".json"));
    assert.equal(intentFiles.length, 1, "exactly one intent row this run");
    const intent = JSON.parse(readFileSync(join(w.state.paths.intents, intentFiles[0]!), "utf8")) as CreateIntent;
    assert.equal(intent.status, "indeterminate", "the intent stops at indeterminate");
    assert.notEqual(intent.status, "confirmed-created");
    assert.equal(intent.ambiguityClass, undefined, "UNCLASSIFIED — no ambiguity class is invented");
    assert.equal(intent.resolution, undefined, "no resolution — permanent containment posture (research R4)");
    const trail = JSON.stringify(intent.transitions ?? intent.trail ?? []);
    assert.match(trail, /could not be receipted/, "the audit transition names the receipt-write failure");

    // ── No receipt row exists, and the report claims neither loss nor creation. ────────
    const receiptFiles = existsSync(w.state.paths.receipts)
      ? readdirSync(w.state.paths.receipts).filter((f) => f.endsWith(".json"))
      : [];
    assert.deepEqual(receiptFiles, [], "no record — the receipts/ ledger holds nothing for this accept");
    const report = JSON.parse(readFileSync(join(w.state.paths.reports, result.runId, "report.json"), "utf8")) as {
      acceptedCreateLosses?: unknown;
      degradations?: { byKind: Record<string, number> };
    };
    assert.equal(report.acceptedCreateLosses, undefined, "no durable receipt ⇒ no evidence pair ⇒ zero blame claimed (FR-016)");
    assert.equal(report.degradations?.byKind["create-indeterminate"], 1, "the run reports the indeterminate honestly");
    assert.equal(result.status, "degraded", "indeterminate ⇒ degraded (exit 9, existing mapping)");

    // ── Permanent containment: three further applying runs dispatch ZERO creates. ─────
    const later = createSyncEngine({ ...w.deps }, { keyProvider: w.keyProvider });
    for (let run = 2; run <= 4; run += 1) {
      const rePlan = await later.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
      const mark = callsMark(w);
      await later.applySyncPlan(rePlan, gates(w, rePlan.lowConfidencePresent));
      assert.equal(callsOf(w, "createIssue", mark).length, 0, `run ${String(run)} never re-creates the lost accept (FR-002)`);
    }
  } finally {
    await w.dispose();
  }
});
