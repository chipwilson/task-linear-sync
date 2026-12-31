/**
 * T027 [P] [US4] (feature 032) — lane-state inspection (contracts/
 * receipt-readback-resolution.md C1.4; FR-013; SC-005; spec US4): joining the
 * `receipts/` ledger with the `intents/` ledger by `taskUuid` THROUGH THE STATE STORE
 * ALONE answers, for every terminal scenario of US1–US3:
 *   receipted-and-accepted?  the accepted id?  the verification outcome?
 * and distinguishes never-dispatched (no receipt, no intent) from
 * accepted-but-unreceiptable (unclassified `indeterminate` intent, NO receipt row)
 * from each read-back resolution — no external tooling, no tracker access.
 */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

import {
  createStateStore,
  writeCreateIntentBeforeAttempt,
  transitionCreateIntent,
  updateCreateIntentStatus,
  listIntentsByTask,
  writeCreateReceipt,
  appendReceiptAttestation,
  latestReceiptOutcome,
  readReceipt,
} from "task-linear-sync/state";
import type { StateStore } from "task-linear-sync/state";
import { loadConfig } from "task-linear-sync/config";
import { FakeClock } from "../helpers/test-utils.js";

let scratch: string;
before(() => {
  scratch = mkdtempSync(join(tmpdir(), "tls-032-lane-"));
});
after(() => {
  rmSync(scratch, { recursive: true, force: true, maxRetries: 3 });
});

function makeStore(name: string): StateStore {
  const repo = join(scratch, `${name}-repo`);
  mkdirSync(repo, { recursive: true });
  return createStateStore({
    repositoryRoot: repo,
    config: loadConfig({ overrides: { stateDirectory: join(scratch, `${name}-state`) } }),
    clock: new FakeClock("2026-12-30T10:00:00.000Z"),
  });
}

const TASK = "0a0b0c0d-0000-4000-8000-000000000033";

async function seedIntent(store: StateStore, intentId: string): Promise<void> {
  await writeCreateIntentBeforeAttempt(store, {
    intentId,
    runId: "run-1",
    taskUuid: TASK,
    targetTeamKey: "TEAM-A",
    targetProject: "proj-alpha",
  });
}

async function seedReceipt(store: StateStore, intentId: string): Promise<void> {
  await seedIntent(store, intentId);
  await updateCreateIntentStatus(store, intentId, "confirmed-created");
  await writeCreateReceipt(store, {
    intentId,
    runId: "run-1",
    taskUuid: TASK,
    planId: "plan-032",
    issueId: "issue-accepted-1",
    issueKey: "ACME-1001",
    requestedAt: "2026-12-30T10:00:00.000Z",
    respondedAt: "2026-12-30T10:00:01.000Z",
    stepIndex: 0,
    attempt: 1,
    targetTeamKey: "TEAM-A",
    targetProject: "proj-alpha",
  });
}

/** The C1.4 answer computed from the STATE ALONE — the exact lane-state question set. */
async function laneAnswer(store: StateStore): Promise<{
  dispatched: boolean;
  receiptedAndAccepted: boolean;
  acceptedIssueId: string | null;
  verificationOutcome: string | null;
  unreceiptableAccept: boolean;
}> {
  const intents = await listIntentsByTask(store, TASK);
  const dispatched = intents.length > 0;
  let receiptedAndAccepted = false;
  let acceptedIssueId: string | null = null;
  let verificationOutcome: string | null = null;
  for (const intent of intents) {
    const receipt = await readReceipt(store, intent.intentId);
    if (receipt !== null) {
      receiptedAndAccepted = true;
      acceptedIssueId = receipt.issueId ?? null;
      verificationOutcome = latestReceiptOutcome(receipt);
    }
  }
  const unreceiptableAccept =
    dispatched && !receiptedAndAccepted && intents.some((i) => i.status === "indeterminate" && i.ambiguityClass === undefined);
  return { dispatched, receiptedAndAccepted, acceptedIssueId, verificationOutcome, unreceiptableAccept };
}

test("never-dispatched answers NO on every lane question", async () => {
  const store = makeStore("never");
  assert.deepEqual(await laneAnswer(store), {
    dispatched: false,
    receiptedAndAccepted: false,
    acceptedIssueId: null,
    verificationOutcome: null,
    unreceiptableAccept: false,
  });
});

test("accepted-but-unreceiptable is DISTINGUISHED: unclassified indeterminate intent, no receipt row", async () => {
  const store = makeStore("unreceiptable");
  await seedIntent(store, "int-unreceiptable");
  await transitionCreateIntent(store, "int-unreceiptable", { status: "indeterminate" }, {
    kind: "contained",
    cause: "create outcome indeterminate (accepted response could not be receipted)",
  });
  const answer = await laneAnswer(store);
  assert.equal(answer.receiptedAndAccepted, false, "no record ⇒ no claim");
  assert.equal(answer.unreceiptableAccept, true, "the unclassified-indeterminate posture is uniquely identifiable");
  assert.equal(answer.acceptedIssueId, null, "the accepted id is NOT claimable without the receipt");
});

test("receipted-and-PRESENT answers accepted id + verified outcome", async () => {
  const store = makeStore("present");
  await seedReceipt(store, "int-present");
  await appendReceiptAttestation(store, "int-present", { runId: "run-1", trigger: "same-run-readback", outcome: "present" });
  const answer = await laneAnswer(store);
  assert.equal(answer.receiptedAndAccepted, true);
  assert.equal(answer.acceptedIssueId, "issue-accepted-1", "the accepted id answers from durable state alone");
  assert.equal(answer.verificationOutcome, "present");
  assert.equal(answer.unreceiptableAccept, false);
});

test("receipted-and-ABSENT (loss) answers accepted id + authoritative absence", async () => {
  const store = makeStore("absent");
  await seedReceipt(store, "int-absent");
  await appendReceiptAttestation(store, "int-absent", { runId: "run-1", trigger: "same-run-readback", outcome: "absent" });
  const answer = await laneAnswer(store);
  assert.equal(answer.receiptedAndAccepted, true);
  assert.equal(answer.acceptedIssueId, "issue-accepted-1");
  assert.equal(answer.verificationOutcome, "absent", "the loss half is durable — attribution needs no tracker");
});

test("receipted-and-READ-FAILED answers UNKNOWN — never absence", async () => {
  const store = makeStore("failed");
  await seedReceipt(store, "int-failed");
  await appendReceiptAttestation(store, "int-failed", {
    runId: "run-1", trigger: "same-run-readback", outcome: "read-failed", failureDetail: "read timed out",
  });
  assert.equal((await laneAnswer(store)).verificationOutcome, "read-failed", "unknown stays unknown (C2.2.2)");
});

test("delayed-visibility closure reads as CLOSED with the informational marker", async () => {
  const store = makeStore("delayed");
  await seedReceipt(store, "int-delayed");
  await appendReceiptAttestation(store, "int-delayed", { runId: "run-1", trigger: "same-run-readback", outcome: "absent" });
  const closed = await appendReceiptAttestation(store, "int-delayed", {
    runId: "run-2", trigger: "later-run-reread", outcome: "present", delayedVisibility: true,
  });
  assert.equal(latestReceiptOutcome(closed), "present", "closed");
  assert.equal(closed.attestations.at(-1)!.delayedVisibility, true, "the marker survives as the durable event record");
  assert.equal((await laneAnswer(store)).verificationOutcome, "present");
});

test("unobserved (crash-window) receipts answer `unobserved`, distinct from every read outcome", async () => {
  const store = makeStore("unobserved");
  await seedReceipt(store, "int-crash");
  assert.equal((await laneAnswer(store)).verificationOutcome, "unobserved", "accepted, receipted, never read (Edge Case 3)");
});
