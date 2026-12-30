/**
 * T019 [P] [US2] (feature 032) — eventual visibility through the wired engine
 * (spec US2; contracts/receipt-readback-resolution.md C2.3/C2.4; quickstart
 * Scenario 2) over world `delayed-visibility/`.
 *
 *  - RUN 1 — the create is accepted, then hidden before the read-back (the
 *    accepted-create-lost injector): `absent` attestation + loss finding.
 *  - RUN 2 — the SAME issue id is re-added to the fake world (delayed visibility
 *    materializes). The PRE-APPLY pass closes the receipt: attestation `present`
 *    with `delayedVisibility: true` (the ONLY surface that may append the marker —
 *    C2.2.3); the run-2 report carries NO `acceptedCreateLosses` entry (informational,
 *    durable-only, never degrades), and the run applies clean.
 *  - RUN 3 — the resolved receipt is no longer in the re-read set: the ledger's
 *    attestation trail never grows again (no observation appended) and nothing
 *    re-creates; exactly ONE issue exists for the task across the whole history
 *    (the loss never re-creates).
 *
 * Hermetic (constitution VI): fake `LinearPort` world, injected clock, placeholder
 * identities only (Principle III).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

import type { GateRequest } from "task-linear-sync/gates";
import type { CreateReceipt } from "task-linear-sync/domain";
import type { CreateIssueInput, IssueView, LinearPort } from "task-linear-sync/ports";

import { buildWorld, callsMark, callsOf, type EngineWorld } from "../helpers/engine-harness.js";
import { createSyncEngine } from "../../src/engine/create.js";

function gates(world: EngineWorld, lowConfidencePresent: boolean): GateRequest {
  return { applyFlag: true, confirmationKey: world.config.confirmationKey, acceptLowConfidence: lowConfidencePresent };
}

/** Capture the accepted view; hide the issue at the first targeted read (run 1 only). */
function hidingPort(world: EngineWorld): { port: LinearPort; view(): IssueView | null } {
  let accepted: IssueView | null = null;
  let hidden = false;
  const base = world.port;
  const port: LinearPort = {
    ...base,
    async createIssue(input: CreateIssueInput) {
      const v = await base.createIssue(input);
      accepted = v;
      return v;
    },
    async getIssue(id: string) {
      if (!hidden && accepted !== null && id === accepted.id) {
        hidden = true;
        world.fake.world.issues.delete(id);
      }
      return base.getIssue(id);
    },
  };
  return { port, view: () => accepted };
}

test("delayed visibility — run 1 finds the loss, run 2 CLOSES the receipt with the marker and reports nothing, run 3 reads it no more (one issue ever)", async () => {
  const w = await buildWorld("delayed-visibility");
  try {
    const { port, view } = hidingPort(w);

    // ── Run 1: accepted, hidden at the read-back ⇒ absence + finding. ─────────────────
    const engine1 = createSyncEngine({ ...w.deps, port }, { keyProvider: w.keyProvider });
    const plan1 = await engine1.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    const result1 = await engine1.applySyncPlan(plan1, gates(w, plan1.lowConfidencePresent));
    assert.equal(result1.status, "degraded", "run 1 reports the loss");
    const accepted = view();
    assert.ok(accepted, "the create was accepted");

    const receiptFile = (intentId: string): string => join(w.state.paths.receipts, `${intentId}.json`);
    const run1Receipts = JSON.parse(readFileSync(receiptFile(receiptIntentId(w, result1.runId)), "utf8")) as CreateReceipt;
    assert.equal(run1Receipts.attestations.at(-1)!.outcome, "absent", "run 1 attests absence");
    assert.equal(run1Receipts.attestations.at(-1)!.delayedVisibility, undefined, "the marker belongs to the TURN, not the absence");

    // ── Delayed visibility materializes: the SAME id is visible again. ────────────────
    w.fake.world.issues.set(accepted.id, accepted);

    // ── Run 2: the PRE-APPLY pass closes the receipt with the informational marker. ───
    const engine2 = createSyncEngine({ ...w.deps }, { keyProvider: w.keyProvider });
    const plan2 = await engine2.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    const result2 = await engine2.applySyncPlan(plan2, gates(w, plan2.lowConfidencePresent));
    assert.equal(result2.status, "applied", "a closed receipt never degrades a later run (C2.4)");

    const run2Receipt = JSON.parse(readFileSync(receiptFile(run1Receipts.intentId), "utf8")) as CreateReceipt;
    assert.equal(run2Receipt.attestations.length, 2, "append-only growth: exactly one later-run observation");
    const close = run2Receipt.attestations[1]!;
    assert.equal(close.seq, 2, "1-based append order");
    assert.equal(close.outcome, "present", "the receipt CLOSED");
    assert.equal(close.delayedVisibility, true, "the marker rides the absent ⇒ present turn (C2.2.3)");
    assert.equal(close.trigger, "later-run-reread", "pre-apply pass provenance");
    assert.equal(close.runId, result2.runId, "per-run attribution");
    assert.equal(close.idempotencyKey, `${run1Receipts.intentId}|${result2.runId}|later-run-reread`, "replay-stable key");

    const report2 = JSON.parse(readFileSync(join(w.state.paths.reports, result2.runId, "report.json"), "utf8")) as {
      acceptedCreateLosses?: { entries: unknown[] };
    };
    assert.equal(report2.acceptedCreateLosses, undefined, "run 2 claims NOTHING — the delayed-visibility record is durable-only (C2.4)");
    const markdown2 = readFileSync(join(w.state.paths.reports, result2.runId, "report.md"), "utf8");
    assert.ok(!markdown2.includes("## Accepted-Create Losses"), "no markdown section on the closing run");

    // ── Run 3: resolved receipts leave the re-read set; nothing re-creates. ───────────
    const engine3 = createSyncEngine({ ...w.deps }, { keyProvider: w.keyProvider });
    const plan3 = await engine3.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    const mark = callsMark(w);
    const result3 = await engine3.applySyncPlan(plan3, gates(w, plan3.lowConfidencePresent));
    const after3 = JSON.parse(readFileSync(receiptFile(run1Receipts.intentId), "utf8")) as CreateReceipt;
    assert.equal(after3.attestations.length, 2, "the ledger OBSERVED NOTHING this run — the resolved receipt left the re-read set (C2.3.1)");
    assert.equal(after3.attestations.at(-1)!.runId, result2.runId, "no run-3 observation was appended");
    assert.equal(callsOf(w, "createIssue", mark).length, 0, "and never re-created");
    assert.equal(result3.status, "applied", "run 3 stays clean — no repeated finding");

    // ── Exactly one issue for the task across the WHOLE history. ───────────────────────
    const carriers = [...w.fake.world.issues.values()].filter((i) => i.key === accepted.key);
    assert.equal(carriers.length, 1, "one issue ever — the loss never produced a second carrier");
  } finally {
    await w.dispose();
  }
});

/** The run's single receipt intent id, from the ledger directory (one run, one create). */
function receiptIntentId(world: EngineWorld, runId: string): string {
  for (const file of readdirSync(world.state.paths.receipts)) {
    if (!file.endsWith(".json")) continue;
    const doc = JSON.parse(readFileSync(join(world.state.paths.receipts, file), "utf8")) as CreateReceipt;
    if (doc.runId === runId) return doc.intentId;
  }
  throw new Error(`no receipt row for run '${runId}'`);
}
