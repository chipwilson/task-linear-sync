/**
 * Feature 028 (T004) — the re-ambiguity ledger trail unit tests
 * (contracts/reambiguity-ledger.md C9, research D7). Pins the recorder
 * mechanics: ONE atomic commit for observation append + count increment,
 * monotonic `seq`, the `${intentId}|${runId}|${observationKind}` idempotency
 * key (a replayed run never double-counts, C9.2.3), `alternate-channel-search`
 * entries NEVER counting (C9.2.4), the frozen-terminal refusal, fresh-process
 * replay (C9.2.2), and C9.1.1 additivity (rows without the new fields
 * serialize byte-identically).
 */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

import {
  createStateStore,
  writeCreateIntentBeforeAttempt,
  transitionCreateIntent,
  recordReAmbiguityObservation,
  listIntentsByTask,
} from "task-linear-sync/state";
import type { StateStore } from "task-linear-sync/state";
import type { CreateIntentTrailEntry, ReAmbiguityTrailEntry } from "task-linear-sync/domain";
import { loadConfig } from "task-linear-sync/config";
import { FakeClock } from "../helpers/test-utils.js";

/** Narrow to the 028 re-observation vocabulary (029's kinded entries are never produced here). */
function reObs(entry: CreateIntentTrailEntry | undefined): ReAmbiguityTrailEntry | undefined {
  return entry === undefined || "kind" in entry ? undefined : entry;
}

let scratch: string;
const TASKS = [
  "0a0b0c0d-0000-4000-8000-000000000128",
  "0a0b0c0d-0000-4000-8000-000000000129",
  "0a0b0c0d-0000-4000-8000-00000000012a",
  "0a0b0c0d-0000-4000-8000-00000000012b",
  "0a0b0c0d-0000-4000-8000-00000000012c",
];
let taskSeq = 0;

before(() => {
  scratch = mkdtempSync(join(tmpdir(), "tls-028-trail-"));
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

async function classifiedRow(store: StateStore, intentId: string) {
  const row = await writeCreateIntentBeforeAttempt(store, {
    intentId,
    runId: "run-1",
    taskUuid: TASKS[taskSeq++ % TASKS.length]!,
    targetTeamKey: "acme",
    targetProject: "proj-alpha",
  });
  await transitionCreateIntent(
    store,
    intentId,
    {
      status: "indeterminate",
      ambiguityClass: "zero-carrier",
      resolution: "re-resolvable",
      ambiguityCause: "create outcome indeterminate (no carrier reconciled)",
    },
    { kind: "classified", cause: "record-time class zero-carrier — re-resolvable" },
  );
  return row;
}

const observation = (runId: string, kind = "guarded-classification") => ({
  runId,
  observationKind: kind,
  class: "zero-carrier" as const,
  trigger: "guarded-redispatch-carrier-search" as const,
  originalClass: "zero-carrier" as const,
});

test("append + count commit atomically; seq is monotonic; counts track observations", async () => {
  const clock = new FakeClock("2026-12-02T09:00:00.000Z");
  const store = makeStore("append", clock);
  await store.ensure();
  const row = await classifiedRow(store, "int-028-1");

  const updated = await recordReAmbiguityObservation(store, "int-028-1", observation("run-2"));
  assert.equal(updated.reAmbiguous, true);
  assert.equal(updated.reAmbiguityCount, 2, "the originally recorded observation is count 1, this one 2 (D7)");
  assert.equal(updated.trail?.length, 1);
  assert.equal(updated.trail?.[0]?.seq, 1);
  assert.equal(reObs(updated.trail?.[0])?.idempotencyKey, "int-028-1|run-2|guarded-classification");
  assert.equal(updated.reAmbiguity?.originalClass, "zero-carrier");
  assert.notEqual(updated.reAmbiguity?.firstObservedAt, undefined);

  const again = await recordReAmbiguityObservation(store, "int-028-1", observation("run-3"));
  assert.equal(again.reAmbiguityCount, 3);
  assert.equal(again.trail?.[1]?.seq, 2, "seq is 1-based append order");

  // The row is durable and the ORIGINAL classification fields were never re-pointed.
  const [read] = await listIntentsByTask(store, row.taskUuid);
  assert.equal(read?.ambiguityClass, "zero-carrier");
  assert.equal(read?.reAmbiguityCount, 3);
});

test("the same idempotencyKey never appears twice — a replayed run does not double-count (C9.2.3)", async () => {
  const clock = new FakeClock("2026-12-02T09:05:00.000Z");
  const store = makeStore("replay", clock);
  await store.ensure();
  await classifiedRow(store, "int-028-2");

  const first = await recordReAmbiguityObservation(store, "int-028-2", observation("run-2"));
  const replay = await recordReAmbiguityObservation(store, "int-028-2", observation("run-2"));
  assert.equal(replay.reAmbiguityCount, 2, "the replay observed nothing");
  assert.equal(replay.trail?.length, 1);
  assert.deepEqual(replay, first);
});

test("alternate-channel entries record but NEVER increment the count (C9.2.4)", async () => {
  const clock = new FakeClock("2026-12-02T09:10:00.000Z");
  const store = makeStore("alt-entry", clock);
  await store.ensure();
  await classifiedRow(store, "int-028-3");

  const updated = await recordReAmbiguityObservation(store, "int-028-3", {
    ...observation("run-2"),
    alternateChannel: {
      attemptedAt: "2026-12-02T09:10:00.000Z",
      channel: "capability-search",
      candidates: 2,
      identityConfirmed: 0,
      outcome: "no-confirmation",
    },
  });
  assert.equal(updated.reAmbiguityCount, 2, "one observation ⇒ count 2 regardless of the attempt entry");
  assert.equal(updated.trail?.length, 2);
  assert.equal(reObs(updated.trail?.[0])?.trigger, "alternate-channel-search");
  assert.equal(reObs(updated.trail?.[1])?.trigger, "guarded-redispatch-carrier-search");
  assert.equal(reObs(updated.trail?.[0])?.alternateChannel?.outcome, "no-confirmation");
  // identityConfirmed ≤ candidates invariant holds in the recorded attempt.
  assert.ok((reObs(updated.trail?.[0])?.alternateChannel?.identityConfirmed ?? 9) <= (reObs(updated.trail?.[0])?.alternateChannel?.candidates ?? 0));
});

test("countObservation:false records ONLY the attempt evidence — no re-ambiguity label (C11.3.2)", async () => {
  const clock = new FakeClock("2026-12-02T09:15:00.000Z");
  const store = makeStore("evidence-only", clock);
  await store.ensure();
  await classifiedRow(store, "int-028-4");

  const updated = await recordReAmbiguityObservation(store, "int-028-4", {
    ...observation("run-2"),
    countObservation: false,
    alternateChannel: {
      attemptedAt: "2026-12-02T09:15:00.000Z",
      channel: "capability-search",
      candidates: 3,
      identityConfirmed: 2,
      outcome: "contained-multi-carrier",
    },
    patch: { status: "indeterminate", ambiguityClass: "multi-carrier", resolution: "permanently-contained" },
    transition: { kind: "contained", cause: "multi-carrier containment unchanged (C11.3.2)" },
  });
  assert.equal(updated.reAmbiguous, undefined, "evidence-only rows are NOT re-ambiguity-labelled");
  assert.equal(updated.reAmbiguityCount, undefined);
  assert.equal(updated.ambiguityClass, "multi-carrier");
  assert.equal(updated.resolution, "permanently-contained");
  assert.equal(updated.trail?.length, 1);
  assert.equal(reObs(updated.trail?.[0])?.trigger, "alternate-channel-search");
});

test("a fresh store instance replays the ordered trail — durable history across processes (C9.2.2)", async () => {
  const clock = new FakeClock("2026-12-02T09:20:00.000Z");
  const store = makeStore("restart", clock);
  await store.ensure();
  const row = await classifiedRow(store, "int-028-5");
  await recordReAmbiguityObservation(store, "int-028-5", {
    ...observation("run-2"),
    patch: { terminal: "contained-reambiguated", resolution: "permanently-contained" },
    transition: { kind: "contained-reambiguated", cause: "frozen" },
  });

  // "Process restart": a NEW StateStore over the same directory.
  const reopened = makeStore("restart", new FakeClock("2026-12-02T10:00:00.000Z"));
  const [durable] = await listIntentsByTask(reopened, row.taskUuid);
  assert.equal(durable?.terminal, "contained-reambiguated");
  assert.deepEqual(
    durable?.transitions?.map((t) => t.kind),
    ["classified", "contained-reambiguated"],
    "the ordered machine-readable history survives",
  );
  assert.equal(durable?.trail?.length, 1);
});

test("a row whose 027 resolution is terminal never has its state rewritten by an observation", async () => {
  const clock = new FakeClock("2026-12-02T09:25:00.000Z");
  const store = makeStore("terminal", clock);
  await store.ensure();
  await classifiedRow(store, "int-028-6");
  await transitionCreateIntent(
    store,
    "int-028-6",
    { resolution: "permanently-contained" },
    { kind: "contained", cause: "027 containment" },
  );
  await assert.rejects(
    () =>
      recordReAmbiguityObservation(store, "int-028-6", {
        ...observation("run-2"),
        patch: { status: "reconciled", resolution: "reconciled-by-adoption" },
      }),
    /terminal .* cannot rewrite/,
  );
});

test("C9.1.1 — rows without the 028 fields serialize byte-identically to the pre-028 shape", async () => {
  const clock = new FakeClock("2026-12-02T09:30:00.000Z");
  const store = makeStore("additive", clock);
  await store.ensure();
  const row = await writeCreateIntentBeforeAttempt(store, {
    intentId: "int-028-7",
    runId: "run-1",
    taskUuid: "0a0b0c0d-0000-4000-8000-00000000012d",
    targetTeamKey: "acme",
    targetProject: "proj-alpha",
  });
  await transitionCreateIntent(
    store,
    "int-028-7",
    { status: "indeterminate", ambiguityClass: "zero-carrier", resolution: "re-resolvable", ambiguityCause: "x" },
    { kind: "classified", cause: "c" },
  );
  const raw = JSON.parse(readFileSync(join(store.paths.intents, "int-028-7.json"), "utf8")) as Record<string, unknown>;
  const keys = Object.keys(raw).sort();
  for (const forbidden of ["reAmbiguous", "reAmbiguityCount", "reAmbiguity", "trail", "terminal"]) {
    assert.ok(!keys.includes(forbidden), `pre-028 row must not carry '${forbidden}'`);
  }
  // And the row still parses through the 028-typed reader unchanged.
  const [typed] = await listIntentsByTask(store, row.taskUuid);
  assert.equal(typed?.intentId, "int-028-7");
});
