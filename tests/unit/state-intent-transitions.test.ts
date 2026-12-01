/**
 * Feature 027 (T002) — `transitionCreateIntent` ledger-writer unit tests
 * (FR-012, contracts/cross-run-reconciliation.md C1): additive-only patching,
 * the append-only transition trail, terminal-resolution refusal, and the
 * legacy-row era discriminator (absent `ambiguityClass` ⇒ never re-touched
 * by the 027 chain walk — proven engine-side in reconcile-adopt tests; here
 * the writer mechanics are pinned).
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
  listIntentsByTask,
} from "task-linear-sync/state";
import type { StateStore } from "task-linear-sync/state";
import { loadConfig } from "task-linear-sync/config";
import { FakeClock } from "../helpers/test-utils.js";

let scratch: string;
const TASKS = ["0a0b0c0d-0000-4000-8000-000000000027","0a0b0c0d-0000-4000-8000-000000000028","0a0b0c0d-0000-4000-8000-000000000029","0a0b0c0d-0000-4000-8000-00000000002a"];
let taskSeq = 0;

before(() => {
  scratch = mkdtempSync(join(tmpdir(), "tls-027-intent-"));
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

async function pendingIntent(store: StateStore, intentId: string) {
  return writeCreateIntentBeforeAttempt(store, {
    intentId,
    runId: "run-1",
    taskUuid: TASKS[taskSeq++ % TASKS.length] ?? TASKS[0]!,
    targetTeamKey: "acme",
    targetProject: "proj-alpha",
  });
}

test("transition classifies a pending row additively and appends the trail entry", async () => {
  const clock = new FakeClock("2026-12-01T09:00:00.000Z");
  const store = makeStore("classify", clock);
  await store.ensure();
  const intent = await pendingIntent(store, "int-027-1");
  const TASK = intent.taskUuid;

  await transitionCreateIntent(
    store,
    "int-027-1",
    { status: "indeterminate", ambiguityClass: "zero-carrier", resolution: "re-resolvable", ambiguityCause: "no carrier reconciled" },
    { kind: "classified", cause: "record-time class zero-carrier — re-resolvable on a later gated run" },
  );

  const [row] = await listIntentsByTask(store, TASK);
  assert.ok(row);
  assert.equal(row.intentId, intent.intentId);
  assert.equal(row.status, "indeterminate");
  assert.equal(row.ambiguityClass, "zero-carrier");
  assert.equal(row.resolution, "re-resolvable");
  assert.equal(row.transitions?.length, 1);
  assert.equal(row.transitions?.[0]?.kind, "classified");
  assert.equal(row.transitions?.[0]?.at, "2026-12-01T09:00:00.000Z");

  clock.advanceMs(5 * 60_000);
  await transitionCreateIntent(
    store,
    "int-027-1",
    { resolution: "guarded-re-dispatch-granted", guard: { evidence: { runId: "run-2", observedAt: "x", recheckAt: "y" } } },
    { kind: "delegated-to-guarded-re-dispatch", cause: "two fresh zero observations" },
  );
  const [row2] = await listIntentsByTask(store, TASK);
  assert.equal(row2?.transitions?.length, 2, "the trail is append-only, never rewritten");
  assert.equal(row2?.transitions?.[0]?.kind, "classified", "the first entry survives byte-for-byte");
  assert.equal(row2?.resolution, "guarded-re-dispatch-granted");
  assert.equal(row2?.guard?.spawnedIntentId, undefined);
});

test("terminal resolutions refuse state-changing rewrites but allow trail-only entries", async () => {
  const clock = new FakeClock("2026-12-01T10:00:00.000Z");
  const store = makeStore("terminal", clock);
  await store.ensure();
  const t2 = await pendingIntent(store, "int-027-2");
  const TASK = t2.taskUuid;
  await transitionCreateIntent(
    store,
    "int-027-2",
    { status: "indeterminate", ambiguityClass: "multi-carrier", resolution: "permanently-contained", ambiguityCause: "2 carriers" },
    { kind: "classified", cause: "duplicate hazard" },
  );

  await assert.rejects(
    () =>
      transitionCreateIntent(
        store,
        "int-027-2",
        { resolution: "re-resolvable" },
        { kind: "contained", cause: "attempted lift" },
      ),
    /terminal .* cannot rewrite/,
    "permanent containment never lifts (FR-007/FR-012)",
  );
  await assert.rejects(
    () => transitionCreateIntent(store, "int-027-2", { status: "confirmed-created" }, { kind: "contained", cause: "attempted adoption" }),
    /terminal .* cannot rewrite/,
    "a contained row is never adopted",
  );

  // Trail-only entries (empty patch) remain legal — the audit keeps recording.
  await transitionCreateIntent(store, "int-027-2", {}, { kind: "re-resolved", cause: "probe failed, nothing consumed" });
  const [row] = await listIntentsByTask(store, TASK);
  assert.equal(row?.resolution, "permanently-contained");
  assert.equal(row?.transitions?.length, 2);
});

test("a re-resolvable row is not terminal; absent resolution (legacy era) never trips the guard", async () => {
  const clock = new FakeClock("2026-12-01T11:00:00.000Z");
  const store = makeStore("re-resolvable", clock);
  await store.ensure();
  const t3 = await pendingIntent(store, "int-027-3");
  const TASK = t3.taskUuid;
  await transitionCreateIntent(
    store,
    "int-027-3",
    { status: "indeterminate", ambiguityClass: "zero-carrier", resolution: "re-resolvable", ambiguityCause: "none" },
    { kind: "classified", cause: "zero-carrier" },
  );
  await transitionCreateIntent(
    store,
    "int-027-3",
    { status: "reconciled", resolution: "reconciled-by-adoption" },
    { kind: "reconciled-by-adoption", cause: "one carrier found on a later run" },
  );
  const [row] = await listIntentsByTask(store, TASK);
  assert.equal(row?.status, "reconciled", "the declared ledger status records the cross-run healing");
  assert.equal(row?.resolution, "reconciled-by-adoption");

  // A legacy row (no ambiguityClass, no resolution — 0.9.0 era) takes a plain
  // transition without the terminal guard ever engaging (FR-002 discriminator).
  const legacy = await pendingIntent(store, "int-027-4");
  assert.equal(legacy.ambiguityClass, undefined);
  await transitionCreateIntent(store, "int-027-4", { status: "indeterminate" }, { kind: "classified", cause: "legacy posture" });
  const [row4] = await listIntentsByTask(store, legacy.taskUuid);
  assert.equal(row4?.status, "indeterminate");
  assert.equal(row4?.ambiguityClass, undefined, "the era discriminator stays exactly as written");
  assert.equal(row4?.resolution, undefined);
});
