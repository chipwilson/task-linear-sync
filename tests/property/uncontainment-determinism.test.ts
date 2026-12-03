/**
 * Feature 029 (T015) — property tier: the trigger evaluator is PURE and matches the
 * data-model §4 truth table EXACTLY (FR-012, Q1; contract C14.1).
 *
 * Deterministic pseudo-random generation (fixed seed, no clock, no environment):
 *  - permutation invariance — shuffling the plan-title array never changes the decision;
 *  - input independence — the evaluator reads ONLY (row, titles, runId): identical
 *    inputs yield byte-identical decisions across repeated calls;
 *  - the full truth table over (recorded collision?, current collision?, pending
 *    release?) — release wins whenever present; evidence-change requires a RECORDED
 *    collision that has DISAPPEARED; unrelated (non-collision) titles never flip it.
 */
import { test } from "node:test";
import assert from "node:assert/strict";

import type { CreateIntent } from "task-linear-sync/domain";
import { evaluateUncontainment, type CurrentPlanDerivedTitle } from "../../src/engine/containment.js";

/** Deterministic LCG PRNG (property tier posture: no Math.random, no clock). */
function lcg(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

function shuffle<T>(items: readonly T[], rand: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/**
 * A post-029 frozen zero-carrier row. `collisionTitles` follows data-model §2:
 * NON-EMPTY only when a sibling actually collided at containment time (empty ⇒ no
 * recorded collision — evidence-change can never apply, only operator-release).
 */
function frozenRow(
  intentId: string,
  taskUuid: string,
  collisionTitles: readonly string[],
  pendingRelease = false,
  ownTitle = "gen: reconcile the ledger",
): CreateIntent {
  const base = {
    intentId,
    runId: "run-gen",
    taskUuid,
    targetTeamKey: "acme",
    targetProject: "proj",
    status: "indeterminate" as const,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ambiguityClass: "zero-carrier" as const,
    resolution: "permanently-contained" as const,
    terminal: "contained-reambiguated" as const,
    containment: {
      class: "zero-carrier" as const,
      dispatchedTitle: ownTitle,
      collisionTitles: [...collisionTitles].sort(),
      planRef: { taskUuid },
      containedAt: "2026-01-01T00:00:00.000Z",
      containedRunId: "run-gen",
    },
  };
  if (!pendingRelease) return base as CreateIntent;
  return {
    ...base,
    trail: [{ kind: "release-recorded", seq: 1, at: "2026-01-02T00:00:00.000Z", idempotencyKey: `${intentId}|gen`, actor: "operator:test" }],
  } as CreateIntent;
}

function titles(entries: ReadonlyArray<{ taskUuid: string; title: string }>): CurrentPlanDerivedTitle[] {
  return entries.map((e) => ({ ...e }));
}

test("property — evaluation is deterministic and permutation-invariant (C14.1.4)", () => {
  const rand = lcg(0x029);
  for (let iter = 0; iter < 200; iter += 1) {
    const siblingCount = 1 + Math.floor(rand() * 3);
    const rowTask = "task-row";
    const collide = rand() < 0.5;
    const pending = rand() < 0.5;
    const own = "gen: reconcile the ledger";
    const plan = titles([
      { taskUuid: rowTask, title: own },
      { taskUuid: "task-s1", title: collide ? "gen: reconcile the ledger" : `gen: unrelated ${iter}` },
      ...Array.from({ length: siblingCount }, (_, i) => ({ taskUuid: `task-x${i}`, title: `gen: filler ${i}` })),
    ]);
    // §2 semantics: the collision set records a sibling collision only when one stands.
    const collision = collide ? [own, "gen: reconcile the ledger"] : [];
    const row = frozenRow(`int-${iter}`, rowTask, collision, pending);

    const first = evaluateUncontainment(row, plan, "run-a");
    const again = evaluateUncontainment(row, plan, "run-a");
    assert.deepEqual(again, first, "identical inputs ⇒ identical decision (FR-012)");
    for (let perm = 0; perm < 5; perm += 1) {
      const decision = evaluateUncontainment(row, shuffle(plan, rand), "run-a");
      assert.deepEqual(decision, first, "plan-title permutation never changes the decision");
    }
  }
});

test("property — the decision table over collision/release states (data-model §4)", () => {
  const own = "gen: Reconcile the Ledger";
  const sibling = "gen: reconcile the ledger"; // distinct raw title, collision-EQUAL after normalization
  assert.notEqual(sibling, own);
  assert.equal(
    // collision-equality under the matching profile (what `stillColliding` tests):
    sibling.normalize("NFKC").toLowerCase().replace(/[^a-z0-9]+/gu, " ").trim(),
    own.normalize("NFKC").toLowerCase().replace(/[^a-z0-9]+/gu, " ").trim(),
    "the fixture sibling must collide with the row title",
  );
  const rowTask = "task-row";
  const collidingPlan = titles([
    { taskUuid: rowTask, title: own },
    { taskUuid: "task-sib", title: sibling },
  ]);  const cleanPlan = titles([
    { taskUuid: rowTask, title: own },
    { taskUuid: "task-sib", title: "gen: something else entirely" },
  ]);
  // The rename moved the ROW's own title (the sibling no longer matches it).
  const renamedPlan = titles([
    { taskUuid: rowTask, title: "gen: a freshly renamed ledger" },
    { taskUuid: "task-sib", title: "gen: something else entirely" },
  ]);
  const cases: ReadonlyArray<{
    name: string;
    row: CreateIntent;
    plan: CurrentPlanDerivedTitle[];
    expect: { uncontain: boolean; trigger?: "evidence-change" | "operator-release" };
  }> = [
    {
      name: "collision stands, no release ⇒ remain contained",
      row: frozenRow("int-a", rowTask, [own, sibling], false, own),
      plan: collidingPlan,
      expect: { uncontain: false },
    },
    {
      name: "collision stands, release pending ⇒ operator-release wins",
      row: frozenRow("int-b", rowTask, [own, sibling], true, own),
      plan: collidingPlan,
      expect: { uncontain: true, trigger: "operator-release" },
    },
    {
      name: "collision removed by renaming the row task, no release ⇒ evidence-change",
      row: frozenRow("int-c", rowTask, [own, sibling], false, own),
      plan: renamedPlan,
      expect: { uncontain: true, trigger: "evidence-change" },
    },
    {
      name: "recorded collision gone, release pending ⇒ release wins (consumed anyway)",
      row: frozenRow("int-d", rowTask, [own, sibling], true, own),
      plan: cleanPlan,
      expect: { uncontain: true, trigger: "operator-release" },
    },
    {
      name: "no recorded collision + unchanged clean plan ⇒ remain contained (Q1)",
      row: frozenRow("int-e", rowTask, [], false, own),
      plan: cleanPlan,
      expect: { uncontain: false },
    },
    {
      name: "no recorded collision, release pending ⇒ operator-release",
      row: frozenRow("int-f", rowTask, [], true, own),
      plan: cleanPlan,
      expect: { uncontain: true, trigger: "operator-release" },
    },
  ];
  for (const c of cases) {
    const decision = evaluateUncontainment(c.row, c.plan, "run-x");
    assert.equal(decision.uncontain, c.expect.uncontain, c.name);
    assert.equal(decision.trigger, c.expect.trigger, `${c.name} — trigger`);
  }
});

test("property — legacy and multi-carrier rows always remain contained (C14.1.5, FR-010)", () => {
  const rand = lcg(0x0291);
  const own = "gen: reconcile the ledger";
  const rowTask = "task-row";
  for (let iter = 0; iter < 50; iter += 1) {
    const plan = shuffle(
      titles([
        { taskUuid: rowTask, title: own },
        { taskUuid: "task-sib", title: `gen: whatever ${iter}` },
      ]),
      rand,
    );
    // Legacy (no containment block) — even with a pending release trail.
    const legacy = {
      ...frozenRow(`int-legacy-${iter}`, rowTask, [own], true),
      containment: undefined,
    } as CreateIntent;
    assert.equal(evaluateUncontainment(legacy, plan, "run-y").uncontain, false, "legacy rows never un-contain (Q3)");
    // Multi-carrier — never evaluated.
    const multi = {
      ...frozenRow(`int-multi-${iter}`, rowTask, [own], true),
      ambiguityClass: "multi-carrier" as const,
    } as CreateIntent;
    assert.equal(evaluateUncontainment(multi, plan, "run-y").uncontain, false, "multi-carrier never un-contains (FR-010)");
  }
});
