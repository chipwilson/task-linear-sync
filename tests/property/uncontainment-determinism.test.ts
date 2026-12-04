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
 *
 * Feature 030 (T040) extends the file with the MULTI-CARRIER branch:
 *  - the same row + plan bytes ⇒ the same decision — permutation-invariant `carriers`
 *    ordering, clock-invariant evidence timestamps, repeat-call identity (C17.6.1);
 *  - the §4 multi-carrier decision table (carriers match / rename / release wins /
 *    newest-snapshot governs / reclassified rows keep the release-only exit);
 *  - identical inputs + durable state ⇒ byte-identical reports INCLUDING carrier order
 *    and clause text, across two independently built identical worlds (C18.4.2).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import type { CreateIntent, Plan } from "task-linear-sync/domain";
import type { GateRequest } from "task-linear-sync/gates";
import type { ApplyResult, IssueView } from "task-linear-sync/ports";
import { evaluateUncontainment, type CurrentPlanDerivedTitle } from "../../src/engine/containment.js";
import {
  attachEngine,
  buildWorld,
  type EngineWorld,
} from "../helpers/engine-harness.js";
import { createSyncEngine } from "../../src/engine/create.js";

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

test("property — legacy and EVIDENCE-LESS multi-carrier rows always remain contained (C14.1.5, FR-010; C17.6.3)", () => {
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
    // EVIDENCE-LESS multi-carrier (no structured `carriers` on the newest snapshot —
    // the 030 amendment does NOT reach them): the §4 row-6 posture holds under EVERY
    // input, release included (C17.6.3, clarification Q1). Evidence-BEARING rows are
    // exercised by the multi-carrier suites below.
    const multi = {
      ...frozenRow(`int-multi-${iter}`, rowTask, [own], true),
      ambiguityClass: "multi-carrier" as const,
    } as CreateIntent;
    assert.equal(evaluateUncontainment(multi, plan, "run-y").uncontain, false, "multi-carrier WITHOUT carriers never un-contains (C17.6.3)");
  }
});

// ───────────────────────── 030 (T040) — the multi-carrier branch (C17.6.1/C18.4.2)

const OWN = "gen: reconcile the ledger";
const RENAMED = "gen: a freshly renamed ledger";

interface CarrierFixture {
  readonly issueKey: string;
  readonly title: string;
}

/**
 * A post-030 EVIDENCE-BEARING multi-carrier containment row (C17.1.1 shape): the
 * `containment` block stores `class: "multi-carrier"` with a non-empty `carriers`
 * array whose titles normalize-equal the dispatched title (title-collision lineage,
 * C17.3.1). `stamp` shifts EVERY evidence timestamp — a clock-invariance probe.
 */
function frozenMultiRow(
  intentId: string,
  taskUuid: string,
  carriers: readonly CarrierFixture[],
  options: { pendingRelease?: boolean; ownTitle?: string; stamp?: string; trail?: readonly Record<string, unknown>[] } = {},
): CreateIntent {
  const at = options.stamp ?? "2026-01-01T00:00:00.000Z";
  const own = options.ownTitle ?? OWN;
  const base = {
    intentId,
    runId: "run-gen",
    taskUuid,
    targetTeamKey: "acme",
    targetProject: "proj",
    status: "indeterminate" as const,
    createdAt: at,
    updatedAt: at,
    ambiguityClass: "multi-carrier" as const,
    resolution: "permanently-contained" as const,
    containment: {
      class: "multi-carrier" as const,
      dispatchedTitle: own,
      collisionTitles: [own],
      carriers: carriers.map((c) => ({ ...c })),
      planRef: { taskUuid },
      containedAt: at,
      containedRunId: "run-gen",
    },
  };
  const trail: Record<string, unknown>[] = [...(options.trail ?? [])];
  if (options.pendingRelease === true) {
    trail.push({ kind: "release-recorded", seq: trail.length + 1, at, idempotencyKey: `${intentId}|gen`, actor: "operator:test" });
  }
  if (trail.length === 0) return base as unknown as CreateIntent;
  return { ...base, trail } as unknown as CreateIntent;
}

/** A fresh `retry-cycle-recontained` snapshot (C17.1.2 — newest snapshot governs). */
function recontainedTrail(
  intentId: string,
  taskUuid: string,
  carriers: readonly CarrierFixture[],
  dispatchedTitle: string,
  seq = 1,
): Record<string, unknown> {
  return {
    kind: "retry-cycle-recontained",
    seq,
    at: "2026-01-02T00:00:00.000Z",
    trigger: "evidence-change",
    runId: "run-retry",
    evidence: {
      class: "multi-carrier" as const,
      dispatchedTitle,
      collisionTitles: [dispatchedTitle],
      carriers: carriers.map((c) => ({ ...c })),
      planRef: { taskUuid },
      containedAt: "2026-01-02T00:00:00.000Z",
      containedRunId: "run-retry",
    },
  };
}

/** A `reclassified-zero-carrier` transition record (C17.5.1). */
function reclassifiedTrail(intentId: string, seq = 1): Record<string, unknown> {
  return {
    kind: "reclassified-zero-carrier",
    seq,
    at: "2026-01-03T00:00:00.000Z",
    runId: "run-reclass",
    idempotencyKey: `${intentId}|run-reclass`,
    evidence: { absentCarrierKeys: ["GEN-5", "GEN-6"], collisionTitles: [OWN], currentTitle: OWN },
  };
}

test("property — the multi-carrier branch is deterministic, carriers-permutation- and clock-invariant (C17.6.1, C18.4.2)", () => {
  const rand = lcg(0x030);
  for (let iter = 0; iter < 150; iter += 1) {
    const rowTask = "task-row";
    const carrierCount = 2 + Math.floor(rand() * 3);
    const carriers: CarrierFixture[] = Array.from({ length: carrierCount }, (_, i) => ({
      issueKey: `GEN-${String(i)}`,
      title: OWN,
    }));
    const renamed = rand() < 0.4;
    const pending = rand() < 0.5;
    const plan = titles([
      { taskUuid: rowTask, title: renamed ? RENAMED : OWN },
      { taskUuid: "task-sib", title: renamed ? `gen: unrelated ${iter}` : OWN },
      ...Array.from({ length: 2 }, (_, i) => ({ taskUuid: `task-x${i}`, title: `gen: filler ${iter}-${String(i)}` })),
    ]);
    const row = frozenMultiRow(`int-mc-${iter}`, rowTask, carriers, { pendingRelease: pending });

    // Repeat-call identity (pure evaluator — C14.1.4 discipline carried to the new branch).
    const first = evaluateUncontainment(row, plan, "run-a");
    assert.deepEqual(evaluateUncontainment(row, plan, "run-a"), first, "identical inputs ⇒ identical decision (C17.6.1)");
    // Plan-title permutation never changes the decision.
    for (let perm = 0; perm < 4; perm += 1) {
      assert.deepEqual(evaluateUncontainment(row, shuffle(plan, rand), "run-a"), first, "plan-title permutation never changes the decision");
    }
    // CARRIER permutation never changes the decision (stored carrier order is stable-sorted
    // at write time; the decision must not depend on array order — C17.1.1/C17.6.1).
    for (let perm = 0; perm < 4; perm += 1) {
      const rekeyed = frozenMultiRow(`int-mc-${iter}`, rowTask, shuffle(carriers, rand), { pendingRelease: pending });
      assert.deepEqual(evaluateUncontainment(rekeyed, plan, "run-a"), first, "carriers[] permutation never changes the decision");
    }
    // Clock invariance: shifting EVERY evidence timestamp changes nothing (no clock
    // input exists — elapsed time is never a trigger).
    const shifted = frozenMultiRow(`int-mc-${iter}`, rowTask, carriers, {
      pendingRelease: pending,
      stamp: "2027-06-15T13:57:11.234Z",
    });
    assert.deepEqual(evaluateUncontainment(shifted, plan, "run-a"), first, "evidence timestamps never enter the decision (clock-invariance)");

    // The §4 oracle over the randomized state (release wins; a rename away from EVERY
    // recorded carrier title is the evidence change; otherwise the carriers compete).
    assert.equal(first.uncontain, pending || renamed, `iter ${iter}: uncontain ⇔ release or rename`);
    assert.equal(first.trigger, pending ? "operator-release" : renamed ? "evidence-change" : undefined, `iter ${iter}: trigger`);
  }
});

test("property — the multi-carrier decision table (data-model §4: match / rename / release / newest-snapshot / reclassified)", () => {
  const rowTask = "task-row";
  const mc = [
    { issueKey: "GEN-5", title: OWN },
    { issueKey: "GEN-6", title: OWN },
  ];
  const matchingPlan = titles([
    { taskUuid: rowTask, title: OWN },
    { taskUuid: "task-sib", title: "gen: something else entirely" },
  ]);
  const renamedPlan = titles([
    { taskUuid: rowTask, title: RENAMED },
    { taskUuid: "task-sib", title: "gen: something else entirely" },
  ]);
  const siblingRenamedPlan = titles([
    { taskUuid: rowTask, title: OWN },
    { taskUuid: "task-sib", title: "gen: the sibling moved away" },
  ]);
  const relic = "gen: zorbath imported relic";
  const cases: ReadonlyArray<{
    name: string;
    row: CreateIntent;
    plan: CurrentPlanDerivedTitle[];
    expect: { uncontain: boolean; trigger?: "evidence-change" | "operator-release" };
  }> = [
    {
      name: "row title matches a recorded carrier, no release ⇒ remain contained (§4 row 1)",
      row: frozenMultiRow("int-mc-a", rowTask, mc),
      plan: matchingPlan,
      expect: { uncontain: false },
    },
    {
      name: "matches + pending release ⇒ operator-release wins (§4 row 2, C17.3.2)",
      row: frozenMultiRow("int-mc-b", rowTask, mc, { pendingRelease: true }),
      plan: matchingPlan,
      expect: { uncontain: true, trigger: "operator-release" },
    },
    {
      name: "row renamed away from EVERY carrier title, no release ⇒ evidence-change (§4 row 3, C17.3.1)",
      row: frozenMultiRow("int-mc-c", rowTask, mc),
      plan: renamedPlan,
      expect: { uncontain: true, trigger: "evidence-change" },
    },
    {
      name: "row renamed + pending release ⇒ release wins, consumed either way (§4 row 4)",
      row: frozenMultiRow("int-mc-d", rowTask, mc, { pendingRelease: true }),
      plan: renamedPlan,
      expect: { uncontain: true, trigger: "operator-release" },
    },
    {
      name: "sibling-only rename leaving the row title on a recorded carrier ⇒ remain (§4 row 5)",
      row: frozenMultiRow("int-mc-e", rowTask, mc),
      plan: siblingRenamedPlan,
      expect: { uncontain: false },
    },
    {
      name: "re-containment: the NEWEST snapshot governs — top-level match, fresh carriers renamed-away ⇒ evidence-change (C17.1.2)",
      row: frozenMultiRow("int-mc-f", rowTask, mc, {
        trail: [recontainedTrail("int-mc-f", rowTask, [{ issueKey: "GEN-9", title: relic }], relic)],
      }),
      plan: matchingPlan,
      expect: { uncontain: true, trigger: "evidence-change" },
    },
    {
      name: "re-containment: row title on the NEWEST carrier ⇒ remain (newest snapshot names the competition)",
      row: frozenMultiRow("int-mc-g", rowTask, mc, {
        trail: [recontainedTrail("int-mc-g", rowTask, [{ issueKey: "GEN-9", title: relic }], relic)],
      }),
      plan: titles([
        { taskUuid: rowTask, title: relic },
        { taskUuid: "task-sib", title: "gen: something else entirely" },
      ]),
      expect: { uncontain: false },
    },
    {
      name: "reclassified row without release ⇒ remain contained (C17.5.2 — 029 zero-carrier posture)",
      row: frozenMultiRow("int-mc-h", rowTask, mc, { trail: [reclassifiedTrail("int-mc-h")] }),
      plan: matchingPlan,
      expect: { uncontain: false },
    },
    {
      name: "reclassified row with pending release ⇒ operator-release (029's exit governs, C17.5.2)",
      row: frozenMultiRow("int-mc-i", rowTask, mc, { pendingRelease: true, trail: [reclassifiedTrail("int-mc-i")] }),
      plan: matchingPlan,
      expect: { uncontain: true, trigger: "operator-release" },
    },
  ];
  for (const c of cases) {
    const decision = evaluateUncontainment(c.row, c.plan, "run-x");
    assert.equal(decision.uncontain, c.expect.uncontain, c.name);
    assert.equal(decision.trigger, c.expect.trigger, `${c.name} — trigger`);
    // Purity again, case by case: the same bytes twice.
    assert.deepEqual(evaluateUncontainment(c.row, c.plan, "run-x"), decision, `${c.name} — repeat call`);
  }
});

// ───────────────── C18.4.2 — byte-identical reports from identical worlds

/** The multi-carrier drive (the T025/T039 lane) returning the PERSISTING run's pair
 *  (report.json + report.md bytes, volatile identity fields stripped from the JSON). */
async function persistingMultiReport(): Promise<{ w: EngineWorld; json: string; clause: string; intentId: string; carriers: readonly string[] }> {
  const w = await buildWorld("seeded-multi-carrier-containment");
  const gates = (plan: Plan): GateRequest => ({
    applyFlag: true,
    confirmationKey: w.config.confirmationKey,
    acceptLowConfidence: plan.lowConfidencePresent,
    planReference: plan.planId,
  });
  const apply = async (): Promise<ApplyResult> => {
    const engine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
    const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    return engine.applySyncPlan(plan, gates(plan));
  };
  await apply();
  const engine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
  const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
  const seed = (n: number, title: string): void => {
    const view: IssueView = {
      id: `ac000000-0000-4000-8000-0000000003${String(n)}`,
      key: `ACME-${String(n)}`,
      teamKey: "TEAM-A",
      projectId: "proj-alpha",
      title,
      description: "Imported copy — predates engine management of the project.\n",
      stateType: "todo",
      updatedAt: "2026-01-01T00:00:01.000Z",
      archived: false,
    };
    w.fake.world.issues.set(view.id, view);
  };
  for (const n of [5, 6]) seed(n, "sync-demo: Contain the colliding ledger");
  await engine.applySyncPlan(plan, gates(plan));
  for (const n of [5, 6]) {
    const issue = w.fake.world.issues.get(`ac000000-0000-4000-8000-0000000003${String(n)}`)!;
    w.fake.world.issues.set(issue.id, { ...issue, title: `Zorbath imported relic ${String(n)}` });
  }
  w.clock.advanceMs(1000);
  const run3 = await apply();
  const raw = JSON.parse(readFileSync(join(w.state.paths.reports, run3.runId, "report.json"), "utf8")) as Record<string, unknown>;
  const entry = (raw["containments"] as { entries: Record<string, unknown>[] }).entries[0]!;
  const intentId = String(entry["intentId"]);
  const carriers = ((entry["carriers"] as { issueKey: string }[]).map((c) => c.issueKey));
  const strip = (node: unknown): void => {
    if (Array.isArray(node)) return node.forEach(strip);
    if (node !== null && typeof node === "object") {
      const obj = node as Record<string, unknown>;
      for (const key of ["planId", "generatedAt", "runId", "repositoryRoot", "intentId", "spawnedFromIntentId"]) delete obj[key];
      Object.values(obj).forEach(strip);
    }
  };
  strip(raw);
  const md = readFileSync(join(w.state.paths.reports, run3.runId, "report.md"), "utf8");
  const clause = md.slice(md.search(/## Contained — Remediation Required/));
  return { w, json: JSON.stringify(raw, null, 2) + "\n", clause, intentId, carriers };
}

test("property — identical inputs + durable state ⇒ byte-identical reports incl. carrier order and clause text (C18.4.2)", async () => {
  const a = await persistingMultiReport();
  try {
    const b = await persistingMultiReport();
    try {
      assert.deepEqual(
        a.carriers,
        [...a.carriers].sort(),
        "carrier order is the stable issueKey sort in the report (C17.1.1/C18.1.1)",
      );
      assert.deepEqual(b.carriers, a.carriers, "identical durable state ⇒ identical carrier order");
      assert.equal(b.json, a.json, "identical inputs + durable state ⇒ byte-identical report.json (C18.4.2)");
      // Clause text is deterministic too; volatile ids (deterministically seeded from the
      // per-world plan identity) are masked — everything else, clause wording and carrier
      // naming included, must be byte-for-byte equal.
      const mask = (text: string, world: { intentId: string }): string => text.split(world.intentId).join("<intent>");
      assert.equal(mask(b.clause, b), mask(a.clause, a), "byte-identical escalation clause (C18.4.2)");
      assert.match(a.clause, /ACME-5/, "the clause names the carriers by key (C18.2.1)");
      assert.match(a.clause, /ACME-6/);
      // And unchanged runs on ONE world stay byte-identical forever (request-silent posture).
      a.w.clock.advanceMs(1000);
      const again = await (async () => {
        const e = attachEngine(a.w, createSyncEngine, { keyProvider: a.w.keyProvider });
        const p = await e.buildSyncPlan({ repositoryRoot: a.w.repositoryRoot });
        return e.applySyncPlan(p, {
          applyFlag: true,
          confirmationKey: a.w.config.confirmationKey,
          acceptLowConfidence: p.lowConfidencePresent,
          planReference: p.planId,
        });
      })();
      const md2 = readFileSync(join(a.w.state.paths.reports, again.runId, "report.md"), "utf8");
      assert.equal(md2.slice(md2.search(/## Contained — Remediation Required/)), a.clause, "unchanged re-run: identical clause bytes");
    } finally {
      await b.w.dispose();
    }
  } finally {
    await a.w.dispose();
  }
});
