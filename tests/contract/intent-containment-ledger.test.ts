/**
 * Feature 029 (T002) — the containment-ledger SHAPE contract (contract C12,
 * data-model §2/§3): the additive-optional `containment` evidence block, the five NEW
 * append-only trail entry kinds, V1 (only zero-carrier rows ever gain the block), and
 * C12.5.3 (a pre-029 fixture row round-trips through the 029 readers and re-serializes
 * BYTE-IDENTICALLY — the absent ⇒ byte-identical discipline).
 *
 * Writer mechanics are pinned by the un-containment-writer unit test (T019) and the
 * e2e release test (T030); this contract pins the durable SHAPE and the era discipline.
 *
 * Feature 030 (T002) extends this file with the C17.1 additive shapes: the widened
 * `ContainmentEvidence.class` union (`"zero-carrier" | "multi-carrier"`), the optional
 * `carriers` member (V1: present ⇔ multi-carrier, non-empty, stable-sorted by `issueKey`;
 * zero-carrier snapshots never gain it; search-failure terminations never gain the block),
 * the append-only `reclassified-zero-carrier` trail kind (data-model §3, C17.5.1), V4
 * (legal ONLY as a trail append — row body fields never rewritten by it), and C17.1.3
 * (every pre-030 fixture row — zero-carrier block AND count-in-prose multi-carrier —
 * re-serializes byte-identically through the 030 readers).
 */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

import type { ContainmentCarrier, ContainmentEvidence, CreateIntent, ReclassifiedZeroCarrierTrailEntry } from "task-linear-sync/state";
import { isKindedTrailEntry } from "task-linear-sync/domain";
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

// ───────────────────────────── 030 (T002) — C17.1 multi-carrier evidence + §3 reclassification

const CARRIERS: readonly ContainmentCarrier[] = [
  { issueId: "iss-proj-12", issueKey: "PROJ-12", title: "Collide: reconcile the ledger" },
  { issueKey: "PROJ-7", title: "Collide: reconcile the ledger" },
];

/** A post-030 multi-carrier snapshot (C17.1.1): widened class + structured carrier set. */
const MULTI_EVIDENCE: ContainmentEvidence = {
  class: "multi-carrier",
  dispatchedTitle: "Collide: reconcile the ledger",
  collisionTitles: ["collide: reconcile the ledger"],
  carriers: CARRIERS,
  planRef: { taskUuid: TASK, file: "specs/demo/tasks.md", line: 7 },
  containedAt: "2026-12-04T09:00:00.000Z",
  containedRunId: "run-030-1",
};

/** V1 (amended, verbatim): `carriers` present ⇔ `class === "multi-carrier"` on that
 *  snapshot — non-empty, stable-sorted by `issueKey`; zero-carrier snapshots never carry it. */
function assertEvidenceV1(ev: ContainmentEvidence, label: string): void {
  if (ev.class === "multi-carrier") {
    assert.ok(ev.carriers !== undefined && ev.carriers.length > 0, `${label}: multi-carrier carries NON-EMPTY carriers (V1)`);
    const keys = ev.carriers.map((c) => c.issueKey);
    for (let i = 1; i < keys.length; i += 1) {
      assert.ok((keys[i - 1] ?? "") <= (keys[i] ?? ""), `${label}: carriers stable-sorted by issueKey`);
    }
    for (const c of ev.carriers) {
      assert.equal(typeof c.issueKey, "string", `${label}: carrier issueKey`);
      assert.equal(typeof c.title, "string", `${label}: carrier title`);
      assert.ok(c.issueId === undefined || typeof c.issueId === "string", `${label}: carrier issueId optional`);
    }
  } else {
    assert.equal(ev.carriers, undefined, `${label}: '${ev.class}' snapshots never carry carriers (V1)`);
  }
}

/** A contained post-030 multi-carrier row built through the shipped durable writers
 *  (the evidence-less C11.3.2 posture, plus the 030 structured block at the terminal write). */
async function containedMultiRow(store: StateStore, intentId: string): Promise<CreateIntent> {
  await writeCreateIntentBeforeAttempt(store, {
    intentId,
    runId: "run-030-seed",
    taskUuid: TASK,
    targetTeamKey: "acme",
    targetProject: "proj-alpha",
  });
  await updateCreateIntentStatus(store, intentId, "indeterminate");
  await recordReAmbiguityObservation(store, intentId, {
    runId: "run-030-1",
    observationKind: "guarded-redispatch-carrier-search",
    class: "multi-carrier",
    trigger: "guarded-redispatch-carrier-search",
    originalClass: "zero-carrier",
    countObservation: false,
    patch: {
      status: "indeterminate",
      ambiguityClass: "multi-carrier",
      resolution: "permanently-contained",
      ambiguityCause: "alternate channel confirmed 2 identity carriers",
      terminal: "contained-reambiguated",
      containment: MULTI_EVIDENCE,
    },
    transition: { kind: "contained-reambiguated", cause: "multi-carrier containment with structured carrier evidence (030 C17.1.1)" },
  });
  return (await readCreateIntent(store, intentId)) as CreateIntent;
}

const RECLASS: Omit<ReclassifiedZeroCarrierTrailEntry, "seq"> = {
  kind: "reclassified-zero-carrier",
  at: "2026-12-04T10:00:00.000Z",
  runId: "run-030-2",
  idempotencyKey: "int-030-reclass|run-030-2",
  evidence: {
    absentCarrierKeys: ["PROJ-12", "PROJ-7"],
    collisionTitles: ["collide: reconcile the ledger"],
    currentTitle: "Collide: reconcile the ledger",
  },
};

test("030 C17.1.1 — the multi-carrier terminal write stores the widened class plus the structured carrier set (V1)", async () => {
  const clock = new FakeClock("2026-12-04T09:00:00.000Z");
  const store = makeStore("030-multi", clock);
  await store.ensure();
  const row = await containedMultiRow(store, "int-030-multi");

  assert.equal(row.ambiguityClass, "multi-carrier");
  assert.equal(row.resolution, "permanently-contained");
  assert.ok(row.containment !== undefined, "the 030 multi-carrier terminal write records the block (C17.1.1)");
  assert.equal(row.containment.class, "multi-carrier", "the class union gained 'multi-carrier' (V1 amended)");
  assertEvidenceV1(row.containment, "multi-carrier snapshot");
  assert.deepEqual([...(row.containment.carriers ?? [])].map((c) => c.issueKey), ["PROJ-12", "PROJ-7"], "stable-sorted by issueKey");

  // Durable round-trip: the carrier set survives the store bytes unchanged, key order included.
  const reread = await readCreateIntent(store, "int-030-multi");
  assert.deepEqual(reread?.containment, MULTI_EVIDENCE);
  const raw = JSON.parse(readFileSync(join(store.paths.intents, "int-030-multi.json"), "utf8")) as {
    containment: { carriers?: Array<Record<string, unknown>> };
  };
  assert.ok(raw.containment.carriers !== undefined && raw.containment.carriers.length === 2);
  assert.ok(!("issueId" in (raw.containment.carriers[1] ?? {})), "an absent issueId serializes absent");
});

test("030 V1 — zero-carrier rows never gain carriers", async () => {
  const clock = new FakeClock("2026-12-04T09:10:00.000Z");
  const store = makeStore("030-v1-zero", clock);
  await store.ensure();
  const row = await containedRow(store, "int-030-zero", "run-030-z1");

  assert.ok(row.containment !== undefined);
  assert.equal(row.containment.class, "zero-carrier");
  assert.equal(row.containment.carriers, undefined, "the 029 zero-carrier block gains no carrier set");
  assertEvidenceV1(row.containment, "zero-carrier snapshot");
});

test("030 V1 — search-failure terminations never gain the block", async () => {
  const clock = new FakeClock("2026-12-04T09:20:00.000Z");
  const store = makeStore("030-v1-sf", clock);
  await store.ensure();
  await writeCreateIntentBeforeAttempt(store, {
    intentId: "int-030-sf",
    runId: "run-030-sf",
    taskUuid: TASK,
    targetTeamKey: "acme",
    targetProject: "proj-alpha",
  });
  await updateCreateIntentStatus(store, "int-030-sf", "indeterminate");
  await recordReAmbiguityObservation(store, "int-030-sf", {
    runId: "run-030-sf",
    observationKind: "guarded-redispatch-carrier-search",
    class: "search-failure",
    trigger: "guarded-redispatch-carrier-search",
    originalClass: "search-failure",
    countObservation: false,
    patch: {
      status: "indeterminate",
      ambiguityClass: "search-failure",
      resolution: "permanently-contained",
      ambiguityCause: "carrier search failed — containment held without a verdict",
      terminal: "contained-reambiguated",
    },
    transition: { kind: "contained-reambiguated", cause: "search-failure containment" },
  });
  const row = await readCreateIntent(store, "int-030-sf");
  assert.equal(row?.ambiguityClass, "search-failure");
  assert.equal(row?.containment, undefined, "V1: search-failure terminations never gain the block");
});

test("030 data-model §3 / C17.5.1 — the reclassified-zero-carrier trail entry carries the §3 evidence and the intentId|runId idempotency key", async () => {
  const clock = new FakeClock("2026-12-04T10:00:00.000Z");
  const store = makeStore("030-reclass", clock);
  await store.ensure();
  const row = await containedMultiRow(store, "int-030-reclass");
  const trailLenBefore = (row.trail ?? []).length;

  // The 030 writer (`appendReclassificationRecord`, T034) lands with US3; this contract
  // pins the SHAPE: the entry appended into the existing trail vocabulary round-trips
  // through the store and is recognized by `isKindedTrailEntry`.
  const entry: ReclassifiedZeroCarrierTrailEntry = { ...RECLASS, seq: trailLenBefore + 1 };
  await store.writeJson("intents/int-030-reclass.json", { ...row, trail: [...(row.trail ?? []), entry] });

  const after = await readCreateIntent(store, "int-030-reclass");
  const appended = after?.trail?.[trailLenBefore];
  assert.ok(appended !== undefined && isKindedTrailEntry(appended), "the new kind joins the discriminated trail vocabulary");
  assert.equal(appended.kind, "reclassified-zero-carrier");
  assert.equal(appended.seq, trailLenBefore + 1, "seq continues the append order");
  assert.equal(appended.at, RECLASS.at, "at is the injected-clock ISO-8601 stamp");
  assert.equal(appended.idempotencyKey, `${after!.intentId}|${appended.runId}`, "idempotencyKey is ${intentId}|${runId} (C17.5.1)");
  assert.deepEqual([...appended.evidence.absentCarrierKeys], ["PROJ-12", "PROJ-7"]);
  assert.deepEqual([...appended.evidence.collisionTitles], ["collide: reconcile the ledger"]);
  assert.equal(appended.evidence.currentTitle, "Collide: reconcile the ledger");
});

test("030 V4 / C17.5.3 — reclassified-zero-carrier is legal ONLY as a trail append: row ambiguityClass/resolution/terminal are NOT rewritten", async () => {
  const clock = new FakeClock("2026-12-04T10:10:00.000Z");
  const store = makeStore("030-v4", clock);
  await store.ensure();
  const row = await containedMultiRow(store, "int-030-v4");
  const trailLenBefore = (row.trail ?? []).length;
  const transitionsBefore = (row.transitions ?? []).length;

  const entry: ReclassifiedZeroCarrierTrailEntry = { ...RECLASS, seq: trailLenBefore + 1 };
  await store.writeJson("intents/int-030-v4.json", { ...row, trail: [...(row.trail ?? []), entry] });

  const after = await readCreateIntent(store, "int-030-v4");
  assert.ok(after !== null);
  // The row body keeps the recorded (frozen) history verbatim — the class of record
  // lives in the newest snapshot, never in the row body (V4).
  assert.equal(after.ambiguityClass, "multi-carrier", "V4: ambiguityClass NOT rewritten by the transition");
  assert.equal(after.resolution, "permanently-contained", "V4: resolution NOT rewritten by the transition");
  assert.equal(after.terminal, "contained-reambiguated", "V4: terminal NOT rewritten by the transition");
  assert.deepEqual(after.containment, MULTI_EVIDENCE, "V3: the first containment block is frozen history, never re-pointed");
  assert.equal((after.trail ?? []).length, trailLenBefore + 1, "trail only grows");
  assert.equal((after.transitions ?? []).length, transitionsBefore, "the append is trail-only — no other rewrite");
});

test("030 C17.1.3 — every pre-030 fixture row (zero-carrier block AND count-in-prose multi-carrier) re-serializes byte-identically", async () => {
  const clock = new FakeClock("2026-12-04T11:00:00.000Z");
  const store = makeStore("030-roundtrip", clock);
  await store.ensure();

  // (a) pre-030 zero-carrier row WITH the 029 block.
  await containedRow(store, "int-030-rt-zero", "run-030-rt");
  // (b) pre-030 multi-carrier row: count lives in sanitized PROSE, no structured block.
  await writeCreateIntentBeforeAttempt(store, {
    intentId: "int-030-rt-multi",
    runId: "run-030-rt",
    taskUuid: TASK,
    targetTeamKey: "acme",
    targetProject: "proj-alpha",
  });
  await updateCreateIntentStatus(store, "int-030-rt-multi", "indeterminate");
  await recordReAmbiguityObservation(store, "int-030-rt-multi", {
    runId: "run-030-rt",
    observationKind: "guarded-redispatch-carrier-search",
    class: "zero-carrier",
    trigger: "guarded-redispatch-carrier-search",
    originalClass: "zero-carrier",
    countObservation: false,
    patch: {
      status: "indeterminate",
      ambiguityClass: "multi-carrier",
      resolution: "permanently-contained",
      ambiguityCause: "alternate channel confirmed 2 identity carriers",
    },
    transition: { kind: "contained", cause: "multi-carrier permanent containment unchanged (C11.3.2)" },
  });

  for (const intentId of ["int-030-rt-zero", "int-030-rt-multi"]) {
    const file = join(store.paths.intents, `${intentId}.json`);
    const beforeBytes = readFileSync(file, "utf8");
    assert.ok(!beforeBytes.includes('"carriers"'), `${intentId}: pre-030 bytes carry no carrier block`);
    assert.ok(!beforeBytes.includes("reclassified-zero-carrier"), `${intentId}: pre-030 bytes carry no 030 trail kind`);

    // Pass the row through the 030 readers and re-serialize verbatim through the store.
    const read = await readCreateIntent(store, intentId);
    assert.ok(read !== null);
    await listAllIntents(store);
    await listIntentsByTask(store, TASK);
    await store.writeJson(`intents/${intentId}.json`, read);

    assert.equal(readFileSync(file, "utf8"), beforeBytes, `${intentId}: pre-030 rows re-serialize byte-identically through 030 readers (C17.1.3)`);
  }
});
