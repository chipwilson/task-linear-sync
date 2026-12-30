/**
 * T022 [P] [US3] (feature 032) — read outage NEVER fabricates loss
 * (spec US3; contracts/receipt-readback-resolution.md C2.2/C2.3.2; quickstart
 * Scenario 3) over world `read-outage-readback/` (two receipted creates).
 *
 *  - PARTIAL OUTAGE — the first receipt's read-back throws (scripted `getIssue`
 *    failure), the second resolves a clean null: per-receipt resolution (the sibling's
 *    failure is never inherited); the report pairs the CLEAN absence only
 *    (`count: 1`, `unverifiedCount: 1`). A later run where the read SUCCEEDS closes
 *    the read-failed receipt as PLAIN verification — no `delayedVisibility` marker
 *    (that rides only an absent ⇒ present turn) — and only the true absence stays in
 *    the projection.
 *  - READ-FAILED ⇒ ABSENT — the receipt whose read failed, read successfully against
 *    a deleted issue on a later run, earns its FIRST loss entry (both halves now
 *    exist) with a single absence stamp.
 *  - TOTAL OUTAGE — every read-back throws: `count: 0`, `unverifiedCount: n`, no
 *    loss-attribution bullet anywhere, the verdict is NOT degraded by the unknowns
 *    (R9), and CI condition (f) sees zero. A later healthy run closes both receipts
 *    plainly (marker-free) and the projection goes ABSENT.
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
import type { CreateIssueInput, LinearPort } from "task-linear-sync/ports";

import { buildWorld, type EngineWorld } from "../helpers/engine-harness.js";
import { createSyncEngine } from "../../src/engine/create.js";

function gates(world: EngineWorld, lowConfidencePresent: boolean): GateRequest {
  return { applyFlag: true, confirmationKey: world.config.confirmationKey, acceptLowConfidence: lowConfidencePresent };
}

interface RunLosses {
  count?: number;
  unverifiedCount?: number;
  entries?: Array<{ intentId: string; attestedAbsentAt: string[] }>;
}

function reportLosses(w: EngineWorld, runId: string): RunLosses | undefined {
  const doc = JSON.parse(readFileSync(join(w.state.paths.reports, runId, "report.json"), "utf8")) as {
    acceptedCreateLosses?: RunLosses;
  };
  return doc.acceptedCreateLosses;
}

/** Port capturing accepted views by dispatch order; hides the Nth id at its first read. */
function trackingPort(world: EngineWorld): { port: LinearPort; ids(): string[]; armHide(index: number): void } {
  const ids: string[] = [];
  const hideAt = new Map<number, true>();
  const base = world.port;
  const port: LinearPort = {
    ...base,
    async createIssue(input: CreateIssueInput) {
      const v = await base.createIssue(input);
      ids.push(v.id);
      return v;
    },
    async getIssue(id: string) {
      const index = ids.indexOf(id);
      if (index >= 0 && hideAt.has(index)) {
        hideAt.delete(index);
        world.fake.world.issues.delete(id);
      }
      return base.getIssue(id);
    },
  };
  return { port, ids: () => [...ids], armHide: (index) => void hideAt.set(index, true) };
}

function receiptsByBatchOrder(w: EngineWorld): CreateReceipt[] {
  const files = readdirSync(w.state.paths.receipts).filter((f) => f.endsWith(".json"));
  const rows = files.map((f) => JSON.parse(readFileSync(join(w.state.paths.receipts, f), "utf8")) as CreateReceipt);
  rows.sort((a, b) => a.stepIndex - b.stepIndex || (a.intentId < b.intentId ? -1 : 1));
  return rows;
}

test("partial outage — per-receipt resolution: the failed read is unknown, the clean absence is the ONLY loss; a later successful read closes plainly (no marker)", async () => {
  const w = await buildWorld("read-outage-readback");
  try {
    const { port, armHide } = trackingPort(w);
    // The SECOND receipt resolves a clean absence; the FIRST read-back (call 1) throws.
    armHide(1); // the second accepted id disappears at its first read (the read-back)
    w.fake.scriptFailure("getIssue", { atCall: 1, kind: "network" });
    const engine = createSyncEngine({ ...w.deps, port }, { keyProvider: w.keyProvider });
    const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    const result = await engine.applySyncPlan(plan, gates(w, plan.lowConfidencePresent));
    assert.equal(result.status, "degraded", "the clean absence carries the run's degradation");

    const losses = reportLosses(w, result.runId);
    assert.ok(losses);
    assert.equal(losses.count, 1, "ONLY the clean absent pairing counts as loss (C2.2.2)");
    assert.equal(losses.unverifiedCount, 1, "the failed read rides the unknown lane");
    const [r1, r2] = receiptsByBatchOrder(w);
    assert.equal(losses.entries![0]!.intentId, r2!.intentId, "the sibling's failure is never inherited (per-receipt evidence)");
    assert.equal(r1!.attestations.at(-1)!.outcome, "read-failed", "receipt 1: read FAILED — never recorded as absence");
    assert.ok(r1!.attestations.at(-1)!.failureDetail, "the screened failure detail rides");
    assert.equal(r1!.attestations.at(-1)!.notFound, undefined, "read-failed carries NOTFOUND nothing");
    assert.equal(r2!.attestations.at(-1)!.outcome, "absent", "receipt 2: authoritative absence");

    // Later run, healthy reads: the read-failed receipt closes PLAINLY (no marker).
    w.clock.advanceMs(60_000);
    const later = createSyncEngine({ ...w.deps, port }, { keyProvider: w.keyProvider });
    const rePlan = await later.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    const result2 = await later.applySyncPlan(rePlan, gates(w, rePlan.lowConfidencePresent));
    const rows = receiptsByBatchOrder(w);
    const close = rows[0]!.attestations.at(-1)!;
    assert.equal(close.outcome, "present", "receipt 1 resolved present on the healthy re-read");
    assert.equal(close.delayedVisibility, undefined, "read-failed ⇒ present is PLAIN verification — the marker rides only absent ⇒ present (C2.2.3)");
    const losses2 = reportLosses(w, result2.runId);
    assert.equal(losses2!.count, 1, "the true absence still repeats (its issue stayed lost)");
    assert.deepEqual(losses2!.entries!.map((e) => e.intentId), [rows[1]!.intentId], "receipt 1 left the projection — it closed");
  } finally {
    await w.dispose();
  }
});

test("read-failed then absent — a later successful read earns the FIRST loss entry with one stamp (both halves now exist)", async () => {
  const w = await buildWorld("read-outage-readback");
  try {
    const { port, ids } = trackingPort(w);
    w.fake.scriptFailure("getIssue", { atCall: 1, kind: "network" }); // receipt 1 read 1 fails
    w.fake.scriptFailure("getIssue", { atCall: 2, kind: "network" }); // receipt 2 read 2 ALSO fails
    const engine = createSyncEngine({ ...w.deps, port }, { keyProvider: w.keyProvider });
    const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    const result = await engine.applySyncPlan(plan, gates(w, plan.lowConfidencePresent));
    assert.equal(reportLosses(w, result.runId)!.count, 0, "a run of only failed reads claims NO loss");

    // Both issues disappear; the next run reads them SUCCESSFULLY as absent.
    for (const id of ids()) w.fake.world.issues.delete(id);
    w.clock.advanceMs(60_000);
    const later = createSyncEngine({ ...w.deps, port }, { keyProvider: w.keyProvider });
    const rePlan = await later.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    const result2 = await later.applySyncPlan(rePlan, gates(w, rePlan.lowConfidencePresent));
    const losses = reportLosses(w, result2.runId);
    assert.equal(losses!.count, 2, "read-failed ⇒ absent yields the FIRST absence attestations — pairings complete");
    assert.equal(
      losses!.entries!.every((e) => e.attestedAbsentAt.length === 1),
      true,
      "first findings carry exactly ONE absence stamp",
    );
    assert.equal(result2.status, "degraded", "the now-paired losses degrade this run");
  } finally {
    await w.dispose();
  }
});

test("total outage — zero loss, unknown only: no loss text, not degraded by the unknowns; a later healthy run closes both plainly", async () => {
  const w = await buildWorld("read-outage-readback");
  try {
    const { port } = trackingPort(w);
    w.fake.scriptFailure("getIssue", { atCall: 1, kind: "http-5xx" });
    w.fake.scriptFailure("getIssue", { atCall: 2, kind: "http-5xx" });
    const engine = createSyncEngine({ ...w.deps, port }, { keyProvider: w.keyProvider });
    const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    const result = await engine.applySyncPlan(plan, gates(w, plan.lowConfidencePresent));

    const losses = reportLosses(w, result.runId)!;
    assert.equal(losses.count, 0, "failed reads fabricate NOTHING — zero loss pairings");
    assert.equal(losses.unverifiedCount, 2, "both receipts ride the unknown lane");
    assert.equal(result.status, "applied", "unknowns never degrade the verdict (R9 — the creates themselves succeeded)");
    const markdown = readFileSync(join(w.state.paths.reports, result.runId, "report.md"), "utf8");
    assert.ok(!/the server accepted the write and the tracker lost it/.test(markdown), "no loss-attribution sentence anywhere (FR-016)");
    assert.match(markdown, /could not be verified \(read failure or missing accepted id\) — unknown, no blame attributed/, "the unverified line renders honestly");

    // Later healthy run: both unresolved receipts close with PLAIN verification.
    w.clock.advanceMs(60_000);
    const later = createSyncEngine({ ...w.deps, port }, { keyProvider: w.keyProvider });
    const rePlan = await later.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    const result2 = await later.applySyncPlan(rePlan, gates(w, rePlan.lowConfidencePresent));
    for (const row of receiptsByBatchOrder(w)) {
      const last = row.attestations.at(-1)!;
      assert.equal(last.outcome, "present", "both receipts CLOSED");
      assert.equal(last.delayedVisibility, undefined, "read-failed ⇒ present never earns the delayed-visibility marker");
    }
    assert.equal(reportLosses(w, result2.runId), undefined, "the projection goes ABSENT once nothing is unresolved");
    assert.equal(result2.status, "applied");
  } finally {
    await w.dispose();
  }
});
