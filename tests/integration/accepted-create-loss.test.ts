/**
 * T007 [P] [US1] (feature 032) — accepted-create loss through the wired engine
 * (spec US1 AC1–AC4; contracts/receipt-readback-resolution.md C1.2/C2.1/C2.5;
 * contracts/run-report-accepted-create-losses.md C3.1; quickstart Scenario 1) over
 * world `accepted-create-lost/`.
 *
 * The fake ACCEPTS the create for the zero-match task 3.1; the test then deletes the
 * created issue from the fake world at the FIRST targeted `getIssue` of that id — the
 * post-apply read-back — so the run observes an authoritative absence. Asserted:
 *  - the durable receipt lands BEFORE the intent may reach `confirmed-created`
 *    ("no record, no claim", FR-002): acceptance block complete (`issueId`, `issueKey`,
 *    `serverObservedAt`, `requestedAt` ≤ `respondedAt`, `stepIndex`, `attempt: 1`,
 *    team/project, `runId`);
 *  - exactly one `absent` attestation (`notFound: true`, idempotency key
 *    `intentId|runId|same-run-readback`, seq 1) with a read timestamp;
 *  - `report.json` carries `acceptedCreateLosses` with `count: 1` and the entry pairs
 *    BOTH evidence halves (accepted id/key, `acceptedAt`, one `attestedAbsentAt`
 *    stamp, step/attempt); the markdown gains the `## Accepted-Create Losses` section;
 *  - the run verdict is `degraded` (exit 9 through the single existing mapping);
 *  - the read-back issues ZERO create/retry/replay port calls (C2.1 zero-mutation).
 *
 * Hermetic (constitution VI): fake `LinearPort` world, injected clock, placeholder
 * identities only (Principle III). Titles prefixed `accepted-create-loss —`.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import type { GateRequest } from "task-linear-sync/gates";
import type { CreateReceipt } from "task-linear-sync/domain";
import type { ApplyResult, CreateIssueInput, EngineDependencies, LinearPort } from "task-linear-sync/ports";

import { buildWorld, callsMark, callsOf, type EngineWorld } from "../helpers/engine-harness.js";
import { createSyncEngine } from "../../src/engine/create.js";

function gates(world: EngineWorld, lowConfidencePresent: boolean): GateRequest {
  return { applyFlag: true, confirmationKey: world.config.confirmationKey, acceptLowConfidence: lowConfidencePresent };
}

/** Write-order probe: every `writeJson` (rel + serialized value) in call order. */
interface WriteLog {
  readonly writes: Array<{ readonly rel: string; readonly json: string }>;
  readonly store: EngineDependencies["state"];
}

function loggingStore(world: EngineWorld): WriteLog {
  const writes: WriteLog["writes"] = [];
  const base = world.state;
  const store: EngineDependencies["state"] = {
    ...base,
    async writeJson(rel: string, value: unknown): Promise<void> {
      writes.push({ rel, json: JSON.stringify(value) });
      await base.writeJson(rel, value);
    },
  };
  return { writes, store };
}

/**
 * Loss injector: capture the accepted id, then delete the issue from the fake world at
 * the FIRST targeted `getIssue` for that id (the read-back). Earlier reads pass through
 * untouched; landing traffic (upserts/updates) happened before the deletion, so the
 * ONLY observable effect is the read-back resolving authoritative absence.
 */
function lossPort(world: EngineWorld): { port: LinearPort; createdId(): string | null } {
  let createdId: string | null = null;
  let deleted = false;
  const base = world.port;
  const port: LinearPort = {
    ...base,
    async createIssue(input: CreateIssueInput) {
      const view = await base.createIssue(input);
      createdId = view.id;
      return view;
    },
    async getIssue(id: string) {
      if (!deleted && createdId !== null && id === createdId) {
        deleted = true;
        world.fake.world.issues.delete(id);
      }
      return base.getIssue(id);
    },
  };
  return { port, createdId: () => createdId };
}

test("accepted-create-loss — run 1 receipts before claiming, attests authoritative absence, reports the loss pairing, degrades, re-dispatches nothing", async () => {
  const w = await buildWorld("accepted-create-lost");
  try {
    const { port, createdId } = lossPort(w);
    const { writes, store } = loggingStore(w);
    const engine = createSyncEngine({ ...w.deps, port, state: store }, { keyProvider: w.keyProvider });
    const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    const cell = plan.entries.find((e) => e.decision === "create");
    assert.ok(cell, "the zero-match task plans as a create cell");

    const mark = callsMark(w);
    const result: ApplyResult = await engine.applySyncPlan(plan, gates(w, plan.lowConfidencePresent));

    // ── Verdict: loss degrades the run (never a silent `applied`). ────────────────────
    assert.equal(result.status, "degraded", "an accepted-then-absent create degrades the run (R9)");

    // ── The receipt row: written durably, acceptance block complete. ──────────────────
    const intentId = cell!.taskUuid; // placeholder; resolved from the ledger below
    const receiptsDir = w.state.paths.receipts;
    const receiptWrites = writes.filter((x) => x.rel.startsWith("receipts/"));
    assert.equal(new Set(receiptWrites.map((x) => x.rel)).size, 1, "exactly one receipts/ row this run");
    assert.ok(receiptWrites.length >= 2, "the read-back append rewrites the same row (append-only growth)");
    const acceptanceWrite = receiptWrites[0]!;
    const receipt = JSON.parse(acceptanceWrite.json) as CreateReceipt;
    assert.ok(receipt.intentId.length > 0 && receipt.intentId !== intentId, "the receipt keys the create intent (not the task uuid)");
    assert.equal(receipt.runId, result.runId, "per-run attribution");
    assert.equal(receipt.taskUuid, cell!.taskUuid, "durable task identity");
    assert.equal(receipt.schemaVersion, 1, "row schema version");
    assert.ok(receipt.issueId && receipt.issueId === createdId(), "the accepted id is the id the server returned");
    assert.ok(receipt.issueKey && /^ACME-\d+$/.test(receipt.issueKey), "the human identifier rides the response");
    assert.ok(receipt.serverObservedAt !== undefined, "the server timestamp rides the response (view.updatedAt, never fabricated)");
    assert.ok(Date.parse(receipt.requestedAt) <= Date.parse(receipt.respondedAt), "requestedAt ≤ respondedAt on the dispatch bracket");
    assert.equal(receipt.stepIndex, 0, "batch position (single-create run)");
    assert.equal(receipt.attempt, 1, "fresh dispatch is attempt 1");
    assert.equal(receipt.targetTeamKey, "TEAM-A", "target team pinned");
    assert.ok(typeof receipt.targetProject === "string" && receipt.targetProject.length > 0, "target project pinned");
    assert.deepEqual(receipt.attestations, [], "the acceptance row carries no verification yet");
    assert.ok(readFileSync(join(receiptsDir, `${receipt.intentId}.json`), "utf8"), "the row is durable on disk at paths.receipts");

    // ── "No record, no claim": receipt write PRECEDES any confirmed-created row. ──────
    const receiptAt = acceptanceWrite;
    const confirmedAt = writes.findIndex(
      (x) => x.rel.startsWith("intents/") && x.rel.includes(receipt.intentId) && x.json.includes("confirmed-created"),
    );
    assert.ok(confirmedAt >= 0, "the intent row reaches confirmed-created this run");
    assert.ok(
      writes.indexOf(receiptAt) < confirmedAt,
      "the receipt write lands BEFORE the intent may claim confirmed-created (FR-002)",
    );

    // ── The read-back attestation (authoritative absence). ─────────────────────────────
    const onDisk = JSON.parse(readFileSync(join(receiptsDir, `${receipt.intentId}.json`), "utf8")) as CreateReceipt;
    assert.equal(onDisk.attestations.length, 1, "exactly one same-run read-back observation");
    const att = onDisk.attestations[0]!;
    assert.equal(att.seq, 1, "1-based append order");
    assert.equal(att.outcome, "absent", "a successful null read is authoritative absence");
    assert.equal(att.notFound, true, "the absence flag rides absent attestations");
    assert.equal(att.trigger, "same-run-readback", "post-apply pass provenance");
    assert.equal(att.runId, result.runId, "per-run attribution");
    assert.ok(Number.isFinite(Date.parse(att.observedAt)), "read timestamp");
    assert.equal(att.idempotencyKey, `${receipt.intentId}|${result.runId}|same-run-readback`, "replay-stable idempotency key");
    assert.equal(att.failureDetail, undefined, "absence is not a read failure");

    // ── The report: JSON projection pairs BOTH evidence halves; markdown section lands. ─
    const reportDir = join(w.state.paths.reports, result.runId);
    const report = JSON.parse(readFileSync(join(reportDir, "report.json"), "utf8")) as {
      acceptedCreateLosses?: {
        count: number;
        unverifiedCount: number;
        entries: Array<{
          intentId: string;
          taskUuid: string;
          issueId?: string;
          issueKey?: string;
          stepIndex: number;
          attempt: number;
          acceptedAt: string;
          attestedAbsentAt: string[];
        }>;
      };
    };
    const losses = report.acceptedCreateLosses;
    assert.ok(losses, "the JSON gains the acceptedCreateLosses projection");
    assert.equal(losses.count, 1, "exactly one loss pairing");
    assert.equal(losses.unverifiedCount, 0, "nothing rode the unknown lane");
    const entry = losses.entries[0]!;
    assert.equal(entry.intentId, receipt.intentId, "durable pointer");
    assert.equal(entry.taskUuid, cell!.taskUuid, "task identity");
    assert.equal(entry.issueId, receipt.issueId, "acceptance half: the accepted id");
    assert.equal(entry.issueKey, receipt.issueKey, "acceptance half: the human identifier");
    assert.equal(entry.stepIndex, 0, "batch position");
    assert.equal(entry.attempt, 1, "dispatch ordinal");
    assert.equal(entry.acceptedAt, receipt.respondedAt, "acceptance timestamp");
    assert.deepEqual(entry.attestedAbsentAt, [att.observedAt], "absence half: exactly one absence stamp");
    const markdown = readFileSync(join(reportDir, "report.md"), "utf8");
    assert.match(markdown, /## Accepted-Create Losses/, "the markdown section renders");
    assert.ok(markdown.includes(receipt.issueKey!) && markdown.includes(cell!.taskUuid), "the bullet names the accepted key and task");
    assert.match(markdown, /- Outcome: \*\*degraded\*\*/, "the verdict line reads degraded");

    // ── Zero-mutation read-back (C2.1/C2.5): no create/retry/replay from the pass. ────
    assert.equal(callsOf(w, "createIssue", mark).length, 1, "exactly ONE create call for the whole run — the read-back never re-dispatches");
  } finally {
    await w.dispose();
  }
});
