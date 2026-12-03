/**
 * Feature 029 (T014) — the trigger truth table, unit level (data-model §4 verbatim;
 * C14.1): `evaluateUncontainment` is PURE (row evidence + current derived titles +
 * runId in, decision out). Pinned rows: collide + no release ⇒ remain; collide +
 * pending release ⇒ `operator-release`; collide-with-nothing (self OR sibling
 * renamed) + recorded collision ⇒ `evidence-change`; no collision + pending release
 * ⇒ `operator-release` (consumed anyway, C14.1.3); unrelated edits ⇒ remain;
 * legacy rows (no `containment` block) ALWAYS remain (C14.1.5, Q3); multi-carrier
 * rows never un-contain (FR-010); a row absent from the current plan remains
 * contained (no evidence to evaluate); a row that never recorded a sibling
 * collision has no collision to LOSE — evidence-change never applies (Q1).
 *
 * Hermetic (constitution VI): temp state store, fake clock, placeholder identities.
 */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

import {
  appendReleaseRecord,
  createStateStore,
  readCreateIntent,
  transitionCreateIntent,
  writeCreateIntentBeforeAttempt,
} from "task-linear-sync/state";
import type { CreateIntent, StateStore } from "task-linear-sync/state";
import { loadConfig } from "task-linear-sync/config";
import { evaluateUncontainment, type CurrentPlanDerivedTitle } from "../../src/engine/containment.js";

import { FakeClock } from "../helpers/test-utils.js";

let scratch: string;
before(() => {
  scratch = mkdtempSync(join(tmpdir(), "tls-029-trigger-"));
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
    clock: new FakeClock("2026-01-02T00:00:00.000Z"),
  });
}

const TASK = "0a0b0c0d-2222-4000-8000-000000000140";
const SIBLING_TASK = "0a0b0c0d-2222-4000-8000-000000000141";
const TITLE = "sync-demo: Probe the indeterminate gauge";
const SIBLING = "sync-demo: probe the indeterminate gauge"; // collides with TITLE by case-only normalization
const PEACEFUL = "sync-demo: Recalibrate the unrelated dial";

function titles(...pairs: Array<[string, string]>): CurrentPlanDerivedTitle[] {
  return pairs.map(([taskUuid, title]) => ({ taskUuid, title, featureName: "sync-demo" }));
}

const COLLIDING_PLAN = titles([TASK, TITLE], [SIBLING_TASK, SIBLING]);

/** Seed a contained row through the REAL writers; `block: false` yields a legacy row. */
async function containedRow(
  store: StateStore,
  intentId: string,
  options: { cls?: "zero-carrier" | "multi-carrier"; block?: boolean; collision?: readonly string[] | undefined } = {},
): Promise<CreateIntent> {
  const { cls = "zero-carrier", block = true, collision = [TITLE, SIBLING] } = options;
  await store.ensure();
  await writeCreateIntentBeforeAttempt(store, {
    intentId,
    runId: "run-029-trigger",
    taskUuid: TASK,
    targetTeamKey: "TEAM-A",
    targetProject: "proj-alpha",
  });
  await transitionCreateIntent(
    store,
    intentId,
    {
      status: "indeterminate",
      ambiguityClass: cls,
      resolution: "permanently-contained",
      ambiguityCause: cls === "zero-carrier" ? "zero candidates at containment" : "multiple carriers matched",
      ...(block ? { terminal: "contained-reambiguated" as const } : {}),
      ...(block ? { containment: {
        class: "zero-carrier" as const, // evidence blocks are zero-carrier-only (V1)
        dispatchedTitle: TITLE,
        collisionTitles: [...collision],
        planRef: { taskUuid: TASK, file: "specs/sync-demo/tasks.md", line: 3 },
        containedAt: "2026-01-02T00:00:00.000Z",
        containedRunId: "run-029-trigger",
      } } : {}),
    },
    block
      ? { kind: "contained-reambiguated", cause: "029-era containment (evidence block present)" }
      : { kind: "contained", cause: "pre-029-era containment (no evidence block exists)" },
  );
  const stored = await readCreateIntent(store, intentId);
  assert.ok(stored !== null);
  return stored;
}

test("colliding + no release ⇒ REMAIN contained (stillColliding, data-model §4 row 1)", async () => {
  const store = makeStore("collide");
  const row = await containedRow(store, "int-029-t-collide");
  const decision = evaluateUncontainment(row, COLLIDING_PLAN, "run-1");
  assert.equal(decision.uncontain, false);
  assert.equal(decision.trigger, undefined);
  assert.equal(decision.proof.stillColliding, true);
  assert.equal(decision.proof.currentTitle, TITLE);
  assert.equal(decision.proof.pendingReleaseKey, undefined);
});

test("colliding + pending release ⇒ UN-CONTAIN via operator-release, key in proof (§4 row 3)", async () => {
  const store = makeStore("collide-release");
  const row = await containedRow(store, "int-029-t-collide-release");
  const released = await appendReleaseRecord(store, row.intentId, { idempotencyKey: `${row.intentId}|release|1`, actor: "operator:cli" });
  const decision = evaluateUncontainment(released, COLLIDING_PLAN, "run-2");
  assert.equal(decision.uncontain, true);
  assert.equal(decision.trigger, "operator-release");
  assert.equal(decision.proof.pendingReleaseKey, `${row.intentId}|release|1`);
  assert.equal(decision.proof.stillColliding, true, "the release fires even while the collision stands");
});

test("self rename (collides with nothing) ⇒ UN-CONTAIN via evidence-change (§4 row 2)", async () => {
  const store = makeStore("self");
  const row = await containedRow(store, "int-029-t-self");
  const decision = evaluateUncontainment(row, titles([TASK, PEACEFUL], [SIBLING_TASK, SIBLING]), "run-3");
  assert.equal(decision.uncontain, true);
  assert.equal(decision.trigger, "evidence-change");
  assert.equal(decision.proof.stillColliding, false);
});

test("sibling rename converges identically — evidence-change (C14.1.4, clarification Q1)", async () => {
  const store = makeStore("sibling");
  const row = await containedRow(store, "int-029-t-sibling");
  const decision = evaluateUncontainment(row, titles([TASK, TITLE], [SIBLING_TASK, PEACEFUL]), "run-4");
  assert.equal(decision.uncontain, true);
  assert.equal(decision.trigger, "evidence-change");
});

test("no collision + pending release ⇒ operator-release wins anyway (C14.1.3)", async () => {
  const store = makeStore("both");
  const row = await containedRow(store, "int-029-t-both");
  const released = await appendReleaseRecord(store, row.intentId, { idempotencyKey: `${row.intentId}|release|9`, actor: "operator:cli" });
  const decision = evaluateUncontainment(released, titles([TASK, PEACEFUL]), "run-5");
  assert.equal(decision.uncontain, true);
  assert.equal(decision.trigger, "operator-release", "the pending release is consumed either way");
});

test("unrelated content edits (title unchanged, collision stands) ⇒ REMAIN contained", async () => {
  const store = makeStore("unrelated");
  const row = await containedRow(store, "int-029-t-unrelated");
  // The plan's derived TITLE is the evaluator's whole world: body-only edits leave it.
  const decision = evaluateUncontainment(row, COLLIDING_PLAN, "run-6");
  assert.equal(decision.uncontain, false);
  assert.equal(decision.proof.stillColliding, true);
});

test("legacy rows (no containment block) ALWAYS remain — collision, release or not (C14.1.5, Q3)", async () => {
  const store = makeStore("legacy");
  const legacy = await containedRow(store, "int-029-t-legacy", { block: false });
  assert.equal(legacy.containment, undefined);
  const a = evaluateUncontainment(legacy, COLLIDING_PLAN, "run-7");
  assert.equal(a.uncontain, false, "colliding legacy: remain");
  const b = evaluateUncontainment(legacy, titles([TASK, PEACEFUL]), "run-8");
  assert.equal(b.uncontain, false, "non-colliding legacy: STILL remain (no recorded evidence to compare)");
  const released = await appendReleaseRecord(store, legacy.intentId, { idempotencyKey: `${legacy.intentId}|release|1`, actor: "operator:cli" });
  const c = evaluateUncontainment(released, COLLIDING_PLAN, "run-9");
  assert.equal(c.uncontain, false, "legacy + release: frozen posture wins (release refused upstream at the engine)");
});

test("multi-carrier rows never un-contain (FR-010)", async () => {
  const store = makeStore("multi");
  // Multi-carrier rows carry NO evidence block (V1) — the frozen posture holds on
  // both the era guard and the class guard (FR-010).
  const row = await containedRow(store, "int-029-t-multi", { cls: "multi-carrier", block: false });
  const released = await appendReleaseRecord(store, row.intentId, { idempotencyKey: `${row.intentId}|release|1`, actor: "operator:cli" });
  assert.equal(evaluateUncontainment(row, titles([TASK, PEACEFUL]), "run-10").uncontain, false);
  const decision = evaluateUncontainment(released, COLLIDING_PLAN, "run-11");
  assert.equal(decision.uncontain, false, "even with a release the class guard holds (the release API refuses first)");
});

test("a contained task ABSENT from the current plan ⇒ remain contained (no current evidence)", async () => {
  const store = makeStore("absent");
  const row = await containedRow(store, "int-029-t-absent");
  const decision = evaluateUncontainment(row, titles([SIBLING_TASK, SIBLING]), "run-12");
  assert.equal(decision.uncontain, false);
});

test("a row whose recorded evidence shows NO sibling collision: evidence-change never applies (Q1)", async () => {
  const store = makeStore("nocoll");
  const row = await containedRow(store, "int-029-t-nocoll", { collision: [] });
  // The task now stands alone — but it stood alone when contained too: the collision
  // never existed, so no edit can have REMOVED it. Only operator-release can move it.
  const decision = evaluateUncontainment(row, titles([TASK, TITLE]), "run-13");
  assert.equal(decision.uncontain, false);
  assert.equal(decision.proof.stillColliding, false);
  const released = await appendReleaseRecord(store, row.intentId, { idempotencyKey: `${row.intentId}|release|1`, actor: "operator:cli" });
  assert.equal(evaluateUncontainment(released, titles([TASK, TITLE]), "run-14").trigger, "operator-release");
});
