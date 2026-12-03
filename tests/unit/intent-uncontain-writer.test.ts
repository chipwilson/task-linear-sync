/**
 * Feature 029 (T019) — the un-containment writer, unit level (C12.2.2 / C12.5 /
 * C12.3.2): `uncontainCreateIntent` is THE ONLY writer permitted to move a terminal
 * zero-carrier row. It throws unless ALL hold — `permanently-contained` ∧
 * `zero-carrier` ∧ `containment` block present ∧ a valid same-run trigger proof
 * (operator-release proofs must name the exact pending key). Success applies
 * `{ resolution: "re-resolvable", status: "indeterminate" }`, clears `terminal`,
 * and appends the `uncontained` trail (+ `release-consumed` for releases) and the
 * `transitions` audit in ONE atomic write (D4); arrays only grow, `seq` is
 * monotonic, the injected clock is the only time source (C12.5.2). The 027/028
 * guards stay UNCHANGED: state-changing patches against terminal rows still throw
 * (C12.2.1). Release pairing: pending ⇔ a `release-recorded` key with no matching
 * `release-consumed`; a consumed key is never pending again (C12.3.2).
 *
 * Hermetic (constitution VI): temp state store + fake clock, placeholder identities.
 */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

import {
  appendReleaseRecord,
  createStateStore,
  pendingReleaseOf,
  readCreateIntent,
  recordReAmbiguityObservation,
  transitionCreateIntent,
  uncontainCreateIntent,
  writeCreateIntentBeforeAttempt,
} from "task-linear-sync/state";
import type { CreateIntent, StateStore, UncontainmentTriggerProof } from "task-linear-sync/state";
import { loadConfig } from "task-linear-sync/config";
import { FakeClock } from "../helpers/test-utils.js";

let scratch: string;
before(() => {
  scratch = mkdtempSync(join(tmpdir(), "tls-029-uncontain-"));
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

const TASK = "0a0b0c0d-2222-4000-8000-000000000190";
const TITLE = "sync-demo: Probe the indeterminate gauge";
const COLLISION = [TITLE, "sync-demo: probe the indeterminate gauge"];

/** Seed a post-029 contained row through the real containment writers. */
async function contained(
  store: StateStore,
  intentId: string,
  over: { cls?: "zero-carrier" | "multi-carrier"; block?: boolean } = {},
): Promise<CreateIntent> {
  const { cls = "zero-carrier", block = true } = over;
  await store.ensure();
  await writeCreateIntentBeforeAttempt(store, {
    intentId,
    runId: "run-029-w",
    taskUuid: TASK,
    targetTeamKey: "TEAM-A",
    targetProject: "proj-alpha",
  });
  await transitionCreateIntent(
    store,
    intentId,
    { status: "indeterminate", ambiguityClass: cls, resolution: "re-resolvable", ambiguityCause: "seed" },
    { kind: "classified", cause: "seed" },
  );
  return recordReAmbiguityObservation(store, intentId, {
    runId: "run-029-w",
    observationKind: "guarded-classification",
    class: cls,
    trigger: "guarded-redispatch-carrier-search",
    originalClass: cls,
    patch: {
      status: "indeterminate",
      ambiguityClass: cls,
      resolution: "permanently-contained",
      ambiguityCause: "contained (029 writer fixture)",
      terminal: "contained-reambiguated",
      ...(block
        ? {
            containment: {
              class: "zero-carrier" as const, // evidence blocks are zero-carrier-only (V1)
              dispatchedTitle: TITLE,
              collisionTitles: [...COLLISION],
              planRef: { taskUuid: TASK, file: "specs/sync-demo/tasks.md", line: 3 },
              containedAt: "2026-01-02T00:00:00.000Z",
              containedRunId: "run-029-w",
            },
          }
        : {}),
    },
    transition: { kind: "contained-reambiguated", cause: "fixture containment" },
  });
}

function proof(over: Partial<UncontainmentTriggerProof> = {}): UncontainmentTriggerProof {
  return {
    trigger: "evidence-change",
    runId: "run-029-decision",
    currentTitle: "sync-demo: Reconcile the quiet index",
    collisionTitlesAtDecision: [],
    ...over,
  };
}

function trailKinds(row: CreateIntent): string[] {
  return (row.trail ?? []).map((e) => ("kind" in e ? String(e.kind) : "re-observation"));
}

test("preconditions (C12.2.2): every leg refused throws and writes NOTHING", async () => {
  const clock = new FakeClock("2026-01-02T00:00:00.000Z");
  const store = makeStore("guards", clock);

  const legacy = await contained(store, "int-029-w-legacy", { block: false });
  await assert.rejects(() => uncontainCreateIntent(store, legacy.intentId, proof()), /containment evidence absent.*un-containment refused/s);

  const multi = await contained(store, "int-029-w-multi", { cls: "multi-carrier", block: false });
  await assert.rejects(() => uncontainCreateIntent(store, multi.intentId, proof()), /class 'multi-carrier'.*un-containment refused/s);

  const ok = await contained(store, "int-029-w-ok");
  // A missing intent is refused too.
  await assert.rejects(() => uncontainCreateIntent(store, "int-029-w-nope", proof()), /not found/);

  // operator-release proof WITHOUT the exact pending key (none pending, and wrong key).
  await assert.rejects(
    () => uncontainCreateIntent(store, ok.intentId, proof({ trigger: "operator-release", pendingReleaseKey: "ghost|release|1" })),
    /no pending operator release matching the trigger proof/,
  );

  // Nothing moved: the good row is still the frozen containment.
  const still = await readCreateIntent(store, ok.intentId);
  assert.equal(still?.resolution, "permanently-contained");
  assert.equal(still?.terminal, "contained-reambiguated");
  assert.equal(trailKinds(still!).filter((k) => k === "uncontained").length, 0);
});

test("success (evidence-change): posture moves, terminal clears, trail + transitions append in one write (D4)", async () => {
  const clock = new FakeClock("2026-01-02T00:00:00.000Z");
  const store = makeStore("evidence", clock);
  const row = await contained(store, "int-029-w-ev");
  const trailBefore = (row.trail ?? []).length;
  const transitionsBefore = (row.transitions ?? []).length;

  clock.advanceMs(60_000);
  const updated = await uncontainCreateIntent(store, row.intentId, proof({ collisionTitlesAtDecision: [] }));

  assert.equal(updated.status, "indeterminate");
  assert.equal(updated.resolution, "re-resolvable");
  assert.equal(updated.terminal, undefined, "terminal cleared (C12.2.2)");
  assert.equal((updated.trail ?? []).length, trailBefore + 1, "exactly one trail append");
  const un = (updated.trail ?? []).at(-1)!;
  assert.ok("kind" in un && un.kind === "uncontained");
  assert.ok("seq" in un && un.seq === trailBefore + 1, "monotonic seq (C12.5.2)");
  assert.ok("at" in un && un.at === "2026-01-02T00:01:00.000Z", "injected clock only");
  assert.ok("evidence" in un && un.evidence.currentTitle === "sync-demo: Reconcile the quiet index", "decision evidence audited");
  assert.equal((updated.transitions ?? []).length, transitionsBefore + 1);
  assert.equal(updated.transitions?.at(-1)?.kind, "uncontained");

  // The durable row agrees with the returned row (single atomic write, nothing
  // partial). Serialization OMITS the cleared `terminal`, so compare without it.
  const reread = await readCreateIntent(store, row.intentId);
  const { terminal: _cleared, ...returned } = updated;
  void _cleared;
  assert.deepEqual(reread, returned);
  assert.equal(reread?.terminal, undefined);
  assert.ok("containment" in reread! && reread.containment !== undefined, "the containment evidence STAYS (append-only history)");

  // Arrays only grow: the original entries survive untouched.
  for (let i = 0; i < trailBefore; i += 1) {
    assert.deepEqual((reread.trail ?? [])[i], (row.trail ?? [])[i]);
  }
});

test("success (operator-release): consumes the pending key — `uncontained` + `release-consumed`, pairing closed (C12.3.2)", async () => {
  const clock = new FakeClock("2026-01-02T00:00:00.000Z");
  const store = makeStore("release", clock);
  const row = await contained(store, "int-029-w-rel");
  const key = `${row.intentId}|release|7`;
  const released = await appendReleaseRecord(store, row.intentId, { idempotencyKey: key, actor: "operator:cli" });
  const pending = pendingReleaseOf(released);
  assert.equal(pending?.idempotencyKey, key, "pending ⇔ recorded key with no consumed pair");

  const updated = await uncontainCreateIntent(store, row.intentId, proof({ trigger: "operator-release", pendingReleaseKey: key }));
  const kinds = trailKinds(updated);
  assert.ok(kinds.includes("uncontained") && kinds.includes("release-consumed"), kinds.join(","));
  const consumed = (updated.trail ?? []).find((e) => "kind" in e && e.kind === "release-consumed");
  assert.ok(consumed !== undefined && "idempotencyKey" in consumed && consumed.idempotencyKey === key);
  assert.equal(pendingReleaseOf(updated), undefined, "the consumed release is never pending again");

  // A consumed release is never re-honored: the row is no longer contained, so ANY
  // further un-containment attempt (same or fresh key) throws at the preconditions.
  await assert.rejects(
    () => uncontainCreateIntent(store, row.intentId, proof({ trigger: "operator-release", pendingReleaseKey: key })),
    /un-containment refused/,
  );
});

test("C12.2.1: the 027/028 terminal guards are UNCHANGED — state-changing patches still throw", async () => {
  const clock = new FakeClock("2026-01-02T00:00:00.000Z");
  const store = makeStore("guards2", clock);
  const row = await contained(store, "int-029-w-frozen");
  await assert.rejects(
    () =>
      transitionCreateIntent(
        store,
        row.intentId,
        { status: "confirmed-created", resolution: "reconciled-by-adoption" },
        { kind: "re-resolved", cause: "should never happen" },
      ),
    /is terminal .* cannot rewrite it/,
  );
  await assert.rejects(
    () =>
      recordReAmbiguityObservation(store, row.intentId, {
        runId: "run-later",
        observationKind: "guarded-classification",
        class: "zero-carrier",
        trigger: "guarded-redispatch-carrier-search",
        originalClass: "zero-carrier",
        patch: { status: "indeterminate", resolution: "re-resolvable", ambiguityCause: "rewrite attempt" },
        transition: { kind: "re-ambiguity-observed", cause: "rewrite attempt" },
      }),
    /is terminal .* re-ambiguity observation cannot rewrite it/,
  );
});
