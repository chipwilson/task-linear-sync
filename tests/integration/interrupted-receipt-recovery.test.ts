/**
 * T026 [P] [US4] (feature 032) — a run interrupted AFTER receipting, BEFORE the
 * read-back (spec Edge Case 3; contracts/receipt-readback-resolution.md C2.3.3;
 * quickstart Scenario 5) over world `interrupted-readback/`.
 *
 * The harness interrupt fires on the first apply-phase port call after the accepted
 * create (call 4 — create is call 3), so the receipt is durable and the run dies
 * mid-mutation. Asserted:
 *  - the receipt row exists with ZERO attestations (latest outcome `unobserved`), and
 *    whatever the crashed run's report lane wrote claims NOTHING about the receipt
 *    (no-read, no resolution — the receipt is not surfaced unverified by a crash);
 *  - a later gated run's PRE-APPLY pass resolves it: with the issue visible ⇒ CLOSED
 *    with a plain verification (NO `delayedVisibility` marker — the previous outcome
 *    was never `absent`); with the issue gone ⇒ the FIRST `create-accepted-then-absent`
 *    finding; and either way the task is NEVER re-dispatched (the receipted
 *    `confirmed-created` intent is permanently spent, 032 FR-004).
 *
 * Hermetic (constitution VI): fake `LinearPort` world, injected clock, harness
 * interruption seam, placeholder identities only (Principle III).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

import type { GateRequest } from "task-linear-sync/gates";
import type { CreateReceipt } from "task-linear-sync/domain";

import { attachEngine, armInterrupt, buildWorld, callsMark, callsOf, type EngineWorld } from "../helpers/engine-harness.js";
import { createSyncEngine } from "../../src/engine/create.js";

function gates(world: EngineWorld, lowConfidencePresent: boolean): GateRequest {
  return { applyFlag: true, confirmationKey: world.config.confirmationKey, acceptLowConfidence: lowConfidencePresent };
}

function singleReceipt(w: EngineWorld): CreateReceipt {
  const files = readdirSync(w.state.paths.receipts).filter((f) => f.endsWith(".json"));
  assert.equal(files.length, 1, "exactly one receipt row");
  return JSON.parse(readFileSync(join(w.state.paths.receipts, files[0]!), "utf8")) as CreateReceipt;
}

/** Run 1 with the interrupt armed one call after the accepted create; returns nothing — it throws. */
async function crashAfterReceipting(w: EngineWorld): Promise<CreateReceipt> {
  const engine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
  const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
  const guard = armInterrupt(w, { phase: "applySyncPlan", atCall: 4 });
  await assert.rejects(
    () => Promise.resolve(engine.applySyncPlan(plan, gates(w, plan.lowConfidencePresent))),
    (err: unknown) => err instanceof Error && err.name === "HarnessInterruptError",
    "the interrupt lands exactly where armed",
  );
  assert.equal(guard.fired, 1, "the injection actually fired (an un-reached atCall would prove nothing)");
  return singleReceipt(w);
}

test("interrupted AFTER receipting — the unobserved receipt exists, the crash report claims nothing, and the next run CLOSES it with a plain verification (no marker)", async () => {
  const w = await buildWorld("interrupted-readback");
  try {
    const receipt = await crashAfterReceipting(w);

    // The crash window: durable acceptance, zero observations, zero claims.
    assert.ok(receipt.issueId, "the acceptance half is durable");
    assert.deepEqual(receipt.attestations, [], "unobserved — the read-back never ran");
    for (const runDir of readdirSync(w.state.paths.reports)) {
      const doc = JSON.parse(readFileSync(join(w.state.paths.reports, runDir, "report.json"), "utf8")) as {
        acceptedCreateLosses?: unknown;
      };
      assert.equal(doc.acceptedCreateLosses, undefined, "the crashed run's report claims NOTHING about the unobserved receipt");
    }

    // Guarantee the issue's visibility (whatever the crash window did to it): the next
    // run resolves the receipt as a PLAIN verification.
    w.fake.world.issues.set(receipt.issueId!, {
      id: receipt.issueId!,
      key: receipt.issueKey ?? "ACME-1001",
      teamKey: "TEAM-A",
      projectId: "proj-alpha",
      title: "sync-demo: Receipt the accepted-create probe",
      description: "re-seeded by the test — the accepted issue is visible again",
      stateType: "todo",
      updatedAt: receipt.serverObservedAt ?? receipt.respondedAt,
      archived: false,
    });
    w.clock.advanceMs(60_000);
    const later = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
    const rePlan = await later.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    const mark = callsMark(w);
    const result = await later.applySyncPlan(rePlan, gates(w, rePlan.lowConfidencePresent));

    const closed = singleReceipt(w);
    assert.equal(closed.attestations.length, 1, "the pre-apply pass resolved it (≤ 1 read)");
    assert.equal(closed.attestations[0]!.outcome, "present", "closed");
    assert.equal(closed.attestations[0]!.delayedVisibility, undefined, "unobserved ⇒ present is PLAIN verification — no marker (C2.2.3)");
    assert.equal(closed.attestations[0]!.trigger, "later-run-reread", "pre-apply pass provenance");
    assert.equal(callsOf(w, "createIssue", mark).length, 0, "the receipted create is permanently spent — never re-dispatched (FR-004)");
    const report = JSON.parse(readFileSync(join(w.state.paths.reports, result.runId, "report.json"), "utf8")) as {
      acceptedCreateLosses?: unknown;
    };
    assert.equal(report.acceptedCreateLosses, undefined, "a closed receipt surfaces NOTHING in this run's report");
  } finally {
    await w.dispose();
  }
});

test("interrupted AFTER receipting — when the accepted issue never materializes, the later run earns the FIRST finding (and still never re-dispatches)", async () => {
  const w = await buildWorld("interrupted-readback");
  try {
    const receipt = await crashAfterReceipting(w);

    // The lost-accept variant: the issue disappears in the crash window.
    w.fake.world.issues.delete(receipt.issueId!);
    w.clock.advanceMs(60_000);
    const later = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
    const rePlan = await later.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    const mark = callsMark(w);
    const result = await later.applySyncPlan(rePlan, gates(w, rePlan.lowConfidencePresent));

    const attested = singleReceipt(w);
    assert.equal(attested.attestations[0]!.outcome, "absent", "the first observation is authoritative absence");
    assert.equal(attested.attestations[0]!.notFound, true, "absence flag");
    const report = JSON.parse(readFileSync(join(w.state.paths.reports, result.runId, "report.json"), "utf8")) as {
      acceptedCreateLosses?: { count: number; entries: Array<{ intentId: string; attestedAbsentAt: string[] }> };
    };
    assert.equal(report.acceptedCreateLosses?.count, 1, "the crash-window receipt becomes THIS run's first loss finding");
    assert.equal(report.acceptedCreateLosses!.entries[0]!.attestedAbsentAt.length, 1, "one absence stamp — the pairing is fresh");
    assert.equal(result.status, "degraded", "the loss degrades the resolving run");
    assert.equal(callsOf(w, "createIssue", mark).length, 0, "and NEVER a second create (FR-004)");
  } finally {
    await w.dispose();
  }
});
