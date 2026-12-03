/**
 * Feature 029 (T002) — the containment-ledger SHAPE contract (contract C12,
 * data-model §2/§3): the additive-optional `containment` evidence block, the five NEW
 * append-only trail entry kinds, V1 (only zero-carrier rows ever gain the block), and
 * C12.5.3 (a pre-029 fixture row round-trips through the 029 readers and re-serializes
 * BYTE-IDENTICALLY — the absent ⇒ byte-identical discipline).
 *
 * Writer mechanics are pinned by the un-containment-writer unit test (T019) and the
 * e2e release test (T030); this contract pins the durable SHAPE and the era discipline.
 */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

import type { ContainmentEvidence, CreateIntent } from "task-linear-sync/state";
import {
  createStateStore,
  writeCreateIntentBeforeAttempt,
  updateCreateIntentStatus,
  transitionCreateIntent,
  recordReAmbiguityObservation,
  readCreateIntent,
  appendReleaseRecord,
  uncontainCreateIntent,
  appendRetryCycleOutcome,
  pendingReleaseOf,
  listAllIntents,
  listIntentsByTask,
} from "task-linear-sync/state";
import type { StateStore } from "task-linear-sync/state";
import { loadConfig } from "task-linear-sync/config";
import { FakeClock } from "../helpers/test-utils.js";

let scratch: string;
before(() => {
  scratch = mkdtempSync(join(tmpdir(), "tls-029-ledger-"));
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

const TASK = "0a0b0c0d-1111-4000-8000-000000000029";

const EVIDENCE: ContainmentEvidence = {
  class: "zero-carrier",
  dispatchedTitle: "Collide: reconcile the ledger",
  collisionTitles: ["collide: audit the ledger", "collide: reconcile the ledger"],
  planRef: { taskUuid: TASK, file: "specs/demo/tasks.md", line: 7 },
  containedAt: "2026-12-03T09:00:00.000Z",
  containedRunId: "run-029-1",
};

/** A contained zero-carrier row built EXACTLY through the shipped writers. */
async function containedRow(store: StateStore, intentId: string, runId: string): Promise<CreateIntent> {
  await writeCreateIntentBeforeAttempt(store, {
    intentId,
    runId: "run-029-seed",
    taskUuid: TASK,
    targetTeamKey: "acme",
    targetProject: "proj-alpha",
  });
  await transitionCreateIntent(
    store,
    intentId,
    { status: "indeterminate", ambiguityClass: "zero-carrier", resolution: "re-resolvable", ambiguityCause: "create outcome indeterminate (no carrier reconciled)" },
    { kind: "classified", cause: "record-time class zero-carrier — re-resolvable on a later gated run" },
  );
  return recordReAmbiguityObservation(store, intentId, {
    runId,
    observationKind: "guarded-classification",
    class: "zero-carrier",
    trigger: "guarded-redispatch-carrier-search",
    originalClass: "zero-carrier",
    patch: {
      status: "indeterminate",
      ambiguityClass: "zero-carrier",
      resolution: "permanently-contained",
      ambiguityCause: "create outcome indeterminate — reproducible — observed 2 times",
      terminal: "contained-reambiguated",
      containment: EVIDENCE,
    },
    transition: { kind: "contained-reambiguated", cause: "identical zero-carrier ambiguity re-observed (028 US1)" },
  });
}

test("C12.1 — the containment block carries the data-model §2 fields verbatim and round-trips", async () => {
  const clock = new FakeClock("2026-12-03T09:00:00.000Z");
  const store = makeStore("shape", clock);
  await store.ensure();
  const row = await containedRow(store, "int-029-shape", "run-029-1");

  assert.ok(row.containment !== undefined, "containment present on the zero-carrier terminal row");
  assert.equal(row.containment.class, "zero-carrier");
  assert.equal(row.containment.dispatchedTitle, EVIDENCE.dispatchedTitle);
  assert.deepEqual([...row.containment.collisionTitles], [...EVIDENCE.collisionTitles]);
  assert.equal(row.containment.planRef.taskUuid, TASK);
  assert.equal(row.containment.planRef.file, "specs/demo/tasks.md");
  assert.equal(row.containment.planRef.line, 7);
  assert.equal(row.containment.containedAt, "2026-12-03T09:00:00.000Z");
  assert.equal(row.containment.containedRunId, "run-029-1");
  assert.equal(row.taskUuid, row.containment.planRef.taskUuid, "the row identity equals planRef.taskUuid (§2)");

  // Re-read through the store: the durable bytes carry the block unchanged.
  const reread = await readCreateIntent(store, "int-029-shape");
  assert.deepEqual(reread?.containment, EVIDENCE);
});

test("C12.1.1 — the block is written exactly once and never re-pointed by a later terminal-path patch", async () => {
  const clock = new FakeClock("2026-12-03T09:05:00.000Z");
  const store = makeStore("once", clock);
  await store.ensure();
  await containedRow(store, "int-029-once", "run-029-1");

  // A LATER terminal-path patch attempt with different evidence must not move the block.
  await recordReAmbiguityObservation(store, "int-029-once", {
    runId: "run-029-2",
    observationKind: "later-observation",
    class: "zero-carrier",
    trigger: "guarded-redispatch-carrier-search",
    originalClass: "zero-carrier",
    patch: { containment: { ...EVIDENCE, collisionTitles: ["re-pointed title"], containedRunId: "run-029-2" } },
  });
  const row = await readCreateIntent(store, "int-029-once");
  assert.deepEqual(row?.containment, EVIDENCE, "the FIRST containment stays the record (C12.1.1)");
});

test("C12.3/C12.4 — the five new trail entry kinds append through the ledger writers with monotonic seq", async () => {
  const clock = new FakeClock("2026-12-03T10:00:00.000Z");
  const store = makeStore("kinds", clock);
  await store.ensure();
  await containedRow(store, "int-029-kinds", "run-029-1");

  // release-recorded (C12.3.1) …
  await appendReleaseRecord(store, "int-029-kinds", {
    idempotencyKey: "int-029-kinds|cmd-1",
    actor: "operator:chipwilson",
    reason: "competing issue deleted out of band",
  });
  // … consumed by the un-containment that honors it (C12.3.2) + the uncontained entry (C12.2.2) …
  clock.advanceMs(1000);
  await uncontainCreateIntent(store, "int-029-kinds", {
    trigger: "operator-release",
    runId: "run-029-2",
    currentTitle: "collide: reconcile the ledger",
    collisionTitlesAtDecision: ["collide: audit the ledger"],
    pendingReleaseKey: "int-029-kinds|cmd-1",
  });
  // … and the retry-cycle outcome (C12.4.1/C12.4.2).
  clock.advanceMs(1000);
  await appendRetryCycleOutcome(store, "int-029-kinds", {
    kind: "retry-cycle-recontained",
    trigger: "operator-release",
    runId: "run-029-2",
    evidence: { ...EVIDENCE, collisionTitles: ["collide: audit the ledger (renamed)"], containedRunId: "run-029-2" },
  });
  await appendRetryCycleOutcome(store, "int-029-kinds", {
    kind: "retry-cycle-landed",
    trigger: "evidence-change",
    runId: "run-029-3",
    mode: "guarded-re-dispatch-landed",
  });

  const row = await readCreateIntent(store, "int-029-kinds");
  const kinds: string[] = (row?.trail ?? []).map((e) => ("kind" in e ? e.kind : "re-observation"));
  for (const kind of ["release-recorded", "release-consumed", "uncontained", "retry-cycle-recontained", "retry-cycle-landed"]) {
    assert.ok(kinds.includes(kind), `trail carries '${kind}'`);
  }
  const seqs = (row?.trail ?? []).map((e) => e.seq);
  assert.deepEqual(
    [...seqs].sort((a, b) => a - b),
    seqs,
    "seq is monotonic across the merged vocabulary (C12.5.2)",
  );
  // The row moved to the re-resolvable posture; the FIRST containment block was never re-pointed.
  assert.equal(row?.resolution, "re-resolvable");
  assert.equal(row?.terminal, undefined);
  assert.deepEqual(row?.containment, EVIDENCE);
  // Pairing closed: the consumed key leaves nothing pending (C12.3.2).
  assert.equal(pendingReleaseOf(row!), undefined);
});

test("V1 — a multi-carrier / search-failure containment never gains the block (C12.1.2)", async () => {
  const clock = new FakeClock("2026-12-03T11:00:00.000Z");
  const store = makeStore("v1", clock);
  await store.ensure();
  await writeCreateIntentBeforeAttempt(store, {
    intentId: "int-029-multi",
    runId: "run-v1",
    taskUuid: TASK,
    targetTeamKey: "acme",
    targetProject: "proj-alpha",
  });
  await updateCreateIntentStatus(store, "int-029-multi", "indeterminate");
  // C11.3.2 posture — multi-carrier containment via alternate-channel evidence: NO block.
  await recordReAmbiguityObservation(store, "int-029-multi", {
    runId: "run-v1",
    observationKind: "guarded-redispatch-carrier-search",
    class: "zero-carrier",
    trigger: "guarded-redispatch-carrier-search",
    originalClass: "zero-carrier",
    countObservation: false,
    patch: { status: "indeterminate", ambiguityClass: "multi-carrier", resolution: "permanently-contained", ambiguityCause: "alternate channel confirmed 2 identity carriers" },
    transition: { kind: "contained", cause: "multi-carrier permanent containment unchanged (C11.3.2)" },
  });
  const row = await readCreateIntent(store, "int-029-multi");
  assert.equal(row?.ambiguityClass, "multi-carrier");
  assert.equal(row?.resolution, "permanently-contained");
  assert.equal(row?.containment, undefined, "V1: multi-carrier rows never gain the block");
});

test("C12.5.3 — a pre-029 fixture row round-trips through the 029 readers and re-serializes byte-identically", async () => {
  const clock = new FakeClock("2026-12-03T12:00:00.000Z");
  const store = makeStore("roundtrip", clock);
  await store.ensure();

  // Build a 028-era contained row with today's writers (no 029 fields).
  await writeCreateIntentBeforeAttempt(store, {
    intentId: "int-legacy-1",
    runId: "run-legacy",
    taskUuid: TASK,
    targetTeamKey: "acme",
    targetProject: "proj-alpha",
  });
  await transitionCreateIntent(
    store,
    "int-legacy-1",
    { status: "indeterminate", ambiguityClass: "zero-carrier", resolution: "re-resolvable", ambiguityCause: "create outcome indeterminate" },
    { kind: "classified", cause: "record-time class zero-carrier" },
  );
  await recordReAmbiguityObservation(store, "int-legacy-1", {
    runId: "run-legacy",
    observationKind: "guarded-classification",
    class: "zero-carrier",
    trigger: "guarded-redispatch-carrier-search",
    originalClass: "zero-carrier",
    alternateChannel: { attemptedAt: "2026-12-03T12:00:00.000Z", channel: "capability-search", candidates: 0, identityConfirmed: 0, outcome: "no-confirmation" },
    patch: {
      status: "indeterminate",
      ambiguityClass: "zero-carrier",
      resolution: "permanently-contained",
      ambiguityCause: "create outcome indeterminate — reproducible — observed 2 times",
      terminal: "contained-reambiguated",
    },
    transition: { kind: "contained-reambiguated", cause: "identical zero-carrier ambiguity re-observed (028 US1)" },
  });

  const file = join(store.paths.intents, "int-legacy-1.json");
  const before = readFileSync(file, "utf8");

  // Pass the row through the 029 readers and re-serialize verbatim through the store.
  const read = await readCreateIntent(store, "int-legacy-1");
  assert.ok(read !== null);
  assert.equal(read.containment, undefined, "legacy rows carry NO era marker (C12.1.3/Q3)");
  assert.equal(pendingReleaseOf(read), undefined);
  await listAllIntents(store);
  await listIntentsByTask(store, TASK);
  await store.writeJson("intents/int-legacy-1.json", read);

  const after = readFileSync(file, "utf8");
  assert.equal(after, before, "pre-029 rows re-serialize byte-identically through 029 readers (C12.5.3)");
});
