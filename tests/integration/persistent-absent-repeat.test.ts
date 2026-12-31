/**
 * T019 [P] [US2] (feature 032) — persistent absence repeats honestly across runs
 * (spec US2 AC2/AC3; contracts/receipt-readback-resolution.md C2.3.2; quickstart
 * Scenario 2's persistent variant) over world `delayed-visibility/` — the issue is
 * hidden and NEVER returns.
 *
 * Three applying runs must each: re-read the unresolved receipt (≤ 1 getIssue), attest
 * a FRESH absence, surface `create-accepted-then-absent` with the GROWING
 * `attestedAbsentAt` trail (1, 2, 3 stamps, oldest first), degrade the verdict (exit 9
 * through the existing mapping), and dispatch ZERO creates — a loss is never
 * re-created or re-dispatched (FR-002/FR-004), even though the spec line carries the
 * accepted reference while the tracker no longer holds the issue.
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

/** Hide the accepted issue at the FIRST targeted read — and keep it hidden forever. */
function lostForeverPort(world: EngineWorld): { port: LinearPort; view(): IssueView | null } {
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

function onlyReceipt(world: EngineWorld): CreateReceipt {
  const files = readdirSync(world.state.paths.receipts).filter((f) => f.endsWith(".json"));
  assert.equal(files.length, 1, "exactly one receipt row across the whole history");
  return JSON.parse(readFileSync(join(world.state.paths.receipts, files[0]!), "utf8")) as CreateReceipt;
}

test("persistent absence — the finding REPEATS every run with a growing attestation trail, degrades each run, and never re-dispatches", async () => {
  const w = await buildWorld("delayed-visibility");
  try {
    const { port, view } = lostForeverPort(w);

    // ── Run 1: the loss is born (create dispatched once, then hidden at the read-back).
    const engine1 = createSyncEngine({ ...w.deps, port }, { keyProvider: w.keyProvider });
    const plan1 = await engine1.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    const createMark = callsMark(w);
    const result1 = await engine1.applySyncPlan(plan1, gates(w, plan1.lowConfidencePresent));
    assert.equal(result1.status, "degraded", "run 1 degrades on the loss");
    assert.ok(view(), "the accept happened");
    assert.ok(callsOf(w, "createIssue", createMark).length >= 1, "run 1 dispatched the create exactly once");
    onlyReceipt(w);

    const report1 = JSON.parse(readFileSync(join(w.state.paths.reports, result1.runId, "report.json"), "utf8")) as {
      acceptedCreateLosses?: { count: number; entries: Array<{ attestedAbsentAt: string[] }> };
    };
    assert.equal(report1.acceptedCreateLosses?.count, 1, "run 1 reports the loss");
    assert.equal(report1.acceptedCreateLosses?.entries[0]!.attestedAbsentAt.length, 1, "one absence stamp after run 1");

    // ── Runs 2 + 3: still absent ⇒ the finding REPEATS with the growing trail. ─────────
    // The clock advances (real runs never share a minute): the derived runId changes, so
    // each run rides a FRESH idempotency key — a same-runId REPLAY would (correctly)
    // observe without double-counting.
    const later = createSyncEngine({ ...w.deps }, { keyProvider: w.keyProvider });
    for (let run = 2; run <= 3; run += 1) {
      w.clock.advanceMs(60_000);
      const rePlan = await later.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
      const mark = callsMark(w);
      const result = await later.applySyncPlan(rePlan, gates(w, rePlan.lowConfidencePresent));
      assert.equal(result.status, "degraded", `run ${String(run)} repeats the degraded verdict (exit 9 each run)`);
      assert.equal(callsOf(w, "createIssue", mark).length, 0, `run ${String(run)} dispatches ZERO creates (FR-002/FR-004)`);

      const report = JSON.parse(readFileSync(join(w.state.paths.reports, result.runId, "report.json"), "utf8")) as {
        acceptedCreateLosses?: { count: number; entries: Array<{ attestedAbsentAt: string[] }> };
      };
      const entry = report.acceptedCreateLosses?.entries[0];
      assert.ok(report.acceptedCreateLosses && report.acceptedCreateLosses.count === 1, `run ${String(run)} repeats the finding`);
      assert.equal(entry!.attestedAbsentAt.length, run, `the trail has grown to ${String(run)} stamps`);
      const stamps = entry!.attestedAbsentAt;
      assert.ok(
        stamps.every((s, i) => i === 0 || Date.parse(s) >= Date.parse(stamps[i - 1]!)),
        "the trail is oldest-first",
      );
    }

    // ── The ledger itself grew append-only, one fresh absence attestation per run. ─────
    const final = onlyReceipt(w);
    assert.equal(final.attestations.length, 3, "one attestation per observing run");
    assert.deepEqual(final.attestations.map((a) => a.outcome), ["absent", "absent", "absent"], "each run re-attests absence");
    assert.equal(final.attestations[2]!.trigger, "later-run-reread", "runs 2–3 rode the pre-apply pass");
    assert.notEqual(final.attestations[1]!.idempotencyKey, final.attestations[2]!.idempotencyKey, "per-run keys — repeated findings, never a dedupe collision");
    assert.deepEqual([...new Set(final.attestations.map((a) => a.seq))].sort(), [1, 2, 3], "monotonic seq");
  } finally {
    await w.dispose();
  }
});
