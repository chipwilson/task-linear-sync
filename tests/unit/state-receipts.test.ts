/**
 * Feature 032 (T006) — receipt-ledger writer unit tests (C1.5, data-model §1–§2):
 * commit-path durability, acceptance-block "written once, never re-pointed",
 * append-only attestation growth with replay-stable idempotency keys, the
 * latest-outcome / unresolved-set rules, deterministic scan order, the owner-only
 * atomic posture, and the never-deleted lifecycle.
 */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readdirSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

import {
  createStateStore,
  writeCreateReceipt,
  appendReceiptAttestation,
  readReceipt,
  listAllReceipts,
  latestReceiptOutcome,
  unresolvedReceipts,
  receiptIsTargetable,
  receiptAttestationKey,
} from "task-linear-sync/state";
import type { StateStore, CreateReceipt } from "task-linear-sync/state";
import { loadConfig } from "task-linear-sync/config";
import { FakeClock } from "../helpers/test-utils.js";

let scratch: string;

before(() => {
  scratch = mkdtempSync(join(tmpdir(), "tls-032-receipts-"));
});
after(() => {
  rmSync(scratch, { recursive: true, force: true, maxRetries: 3 });
});

function makeStore(name: string, clock: FakeClock): StateStore {
  const repo = join(scratch, `${name}-repo`);
  mkdirSync(repo, { recursive: true });
  return createStateStore({
    repositoryRoot: repo,
    config: loadConfig({ overrides: { stateDirectory: join(scratch, `${name}-state`) } }),
    clock,
  });
}

function baseReceipt(intentId: string, createdAt = "2026-12-30T10:00:00.000Z") {
  return {
    intentId,
    runId: "run-1",
    taskUuid: "0a0b0c0d-0000-4000-8000-000000000032",
    planId: "plan-032",
    issueId: "issue-abc",
    issueKey: "ABC-123",
    serverObservedAt: "2026-12-30T10:00:00.500Z",
    requestedAt: createdAt,
    respondedAt: "2026-12-30T10:00:01.000Z",
    stepIndex: 3,
    attempt: 1,
    targetTeamKey: "acme",
    targetProject: "proj-alpha",
  };
}

test("writeCreateReceipt durably records the acceptance block and resolves post-rename (C1.2.1)", async () => {
  const clock = new FakeClock("2026-12-30T10:00:00.000Z");
  const store = makeStore("durable", clock);
  await store.ensure();
  const receipt = await writeCreateReceipt(store, baseReceipt("int-032-a"));
  assert.equal(receipt.schemaVersion, 1);
  assert.deepEqual(receipt.attestations, []);
  assert.equal(receipt.createdAt, "2026-12-30T10:00:00.000Z");
  const onDisk = await readReceipt(store, "int-032-a");
  assert.ok(onDisk !== null);
  assert.equal(onDisk.issueId, "issue-abc");
  assert.equal(onDisk.issueKey, "ABC-123");
  assert.equal(onDisk.serverObservedAt, "2026-12-30T10:00:00.500Z"); // never a fabricated createdAt (R7)
  assert.ok(onDisk.requestedAt <= onDisk.respondedAt);
  assert.equal(onDisk.stepIndex, 3);
  assert.equal(onDisk.attempt, 1);
  // owner-only file posture (same primitive as the intent ledger)
  const mode = statSync(join(store.paths.receipts, "int-032-a.json")).mode & 0o777;
  assert.equal(mode, 0o600);
});

test("a re-write for the same intent preserves the acceptance block and attestation history (C1.1.3)", async () => {
  const clock = new FakeClock("2026-12-30T10:00:00.000Z");
  const store = makeStore("idempotent", clock);
  await store.ensure();
  await writeCreateReceipt(store, baseReceipt("int-032-b"));
  await appendReceiptAttestation(store, "int-032-b", { runId: "run-1", trigger: "same-run-readback", outcome: "absent" });
  clock.advanceMs(300_000);
  // resumed run re-writes with (even different) acceptance content: the existing block wins
  const again = await writeCreateReceipt(store, { ...baseReceipt("int-032-b"), issueKey: "ABC-999", respondedAt: clock.iso() });
  assert.equal(again.issueKey, "ABC-123"); // written once, never re-pointed
  assert.equal(again.attestations.length, 1); // history carried forward, never clobbered
  assert.equal(again.updatedAt, clock.iso());
});

test("attestations append-only: seq 1-based, arrays only grow, idempotencyKey at most once per row (C1.1.3)", async () => {
  const clock = new FakeClock("2026-12-30T10:00:00.000Z");
  const store = makeStore("append", clock);
  await store.ensure();
  await writeCreateReceipt(store, baseReceipt("int-032-c"));
  const a1 = await appendReceiptAttestation(store, "int-032-c", { runId: "run-1", trigger: "same-run-readback", outcome: "read-failed", failureDetail: "[redacted:secret] transport timeout" });
  assert.equal(a1.attestations[0]!.seq, 1);
  assert.equal(a1.attestations[0]!.outcome, "read-failed");
  assert.equal(a1.attestations[0]!.notFound, undefined);
  assert.ok(a1.attestations[0]!.failureDetail !== undefined);
  assert.equal(a1.attestations[0]!.idempotencyKey, receiptAttestationKey("int-032-c", "run-1", "same-run-readback"));

  // replay of the SAME run+trigger appends NOTHING (observes without double-counting)
  const replay = await appendReceiptAttestation(store, "int-032-c", { runId: "run-1", trigger: "same-run-readback", outcome: "present" });
  assert.equal(replay.attestations.length, 1);

  clock.advanceMs(23 * 3_600_000); // next day
  const a2 = await appendReceiptAttestation(store, "int-032-c", { runId: "run-2", trigger: "later-run-reread", outcome: "absent" });
  assert.equal(a2.attestations.length, 2);
  assert.equal(a2.attestations[1]!.seq, 2);
  assert.equal(a2.attestations[1]!.notFound, true); // present ⇔ outcome === "absent"
  assert.equal(a2.attestations[1]!.failureDetail, undefined); // ⇔ outcome === "read-failed"
  assert.equal(latestReceiptOutcome(a2), "absent");
});

test("the delayedVisibility marker is recorded only when the caller asserts the absent→present turn (data-model §2)", async () => {
  const clock = new FakeClock("2026-12-30T10:00:00.000Z");
  const store = makeStore("delayed", clock);
  await store.ensure();
  await writeCreateReceipt(store, baseReceipt("int-032-d"));
  await appendReceiptAttestation(store, "int-032-d", { runId: "run-1", trigger: "same-run-readback", outcome: "absent" });
  const turned = await appendReceiptAttestation(store, "int-032-d", { runId: "run-2", trigger: "later-run-reread", outcome: "present", delayedVisibility: true });
  assert.equal(turned.attestations[1]!.delayedVisibility, true);
  assert.equal(latestReceiptOutcome(turned), "present");
});

test("latestReceiptOutcome: empty history is unobserved; unresolvedReceipts selects absent/read-failed/unobserved (C2.3.1)", async () => {
  const clock = new FakeClock("2026-12-30T10:00:00.000Z");
  const store = makeStore("unresolved", clock);
  await store.ensure();
  await writeCreateReceipt(store, baseReceipt("int-032-e1")); // unobserved
  await writeCreateReceipt(store, { ...baseReceipt("int-032-e2"), issueId: undefined, issueKey: undefined });
  await appendReceiptAttestation(store, "int-032-e1", { runId: "run-1", trigger: "same-run-readback", outcome: "absent" });
  const r1 = await readReceipt(store, "int-032-e1");
  const r2 = (await readReceipt(store, "int-032-e2"))!;
  assert.equal(latestReceiptOutcome(r2), "unobserved");
  assert.equal(receiptIsTargetable(r1!), true);
  assert.equal(receiptIsTargetable(r2), false); // no usable id → never read back (C1.3.2)
  const all = await listAllReceipts(store);
  assert.deepEqual(all.map((r) => r.intentId), ["int-032-e1", "int-032-e2"]); // (createdAt, intentId) order
  assert.deepEqual(unresolvedReceipts(all).map((r) => r.intentId), ["int-032-e1", "int-032-e2"]);
  const present = await appendReceiptAttestation(store, "int-032-e1", { runId: "run-2", trigger: "later-run-reread", outcome: "present", delayedVisibility: true });
  assert.deepEqual(unresolvedReceipts([present]).length, 0); // closed — never re-read
});

test("attestation against an absent row throws — evidence cannot precede the record", async () => {
  const clock = new FakeClock("2026-12-30T10:00:00.000Z");
  const store = makeStore("nofile", clock);
  await store.ensure();
  await assert.rejects(
    appendReceiptAttestation(store, "int-missing", { runId: "run-1", trigger: "same-run-readback", outcome: "absent" }),
    /not found/,
  );
});

test("rows are never deleted: repeated open/write/read cycles keep every receipt (research R2)", async () => {
  const clock = new FakeClock("2026-12-30T10:00:00.000Z");
  const store = makeStore("retain", clock);
  await store.ensure();
  await writeCreateReceipt(store, baseReceipt("int-032-f1"));
  clock.advanceDays(16);
  await writeCreateReceipt(store, { ...baseReceipt("int-032-f2"), runId: "run-2" });
  await listAllReceipts(store); // any maintenance-style read deletes nothing
  assert.deepEqual(readdirSync(store.paths.receipts).sort(), ["int-032-f1.json", "int-032-f2.json"]);
  const all: CreateReceipt[] = await listAllReceipts(store);
  assert.equal(all.length, 2);
});
