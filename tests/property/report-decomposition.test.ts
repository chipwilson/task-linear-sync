/**
 * Feature 029 (T027) — property tier: the `containments` report projection decomposes
 * the observed contained set EXACTLY (contract C13.3.1/C13.1.2):
 *  - `count` equals `entries.length`;
 *  - `byClass` sums to `count`, keyed by the recorded classes only, each value ≥ 1;
 *  - the ABSENT posture: an empty contained set yields `undefined`, never an empty
 *    projection (converged runs stay byte-identical, FR-011);
 *  - deterministic: identical inputs ⇒ byte-identical JSON (key order included);
 *    row-order stability comes from the caller (`listAllIntents`).
 */
import { test } from "node:test";
import assert from "node:assert/strict";

import type { CreateIntent, Plan } from "task-linear-sync/domain";
import { buildContainmentsProjection } from "../../src/engine/containment.js";

/** Deterministic LCG PRNG — fixed seed, no clock, no environment. */
function lcg(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

const CLASSES = ["zero-carrier", "multi-carrier", "search-failure"] as const;

function containedRow(i: number): CreateIntent {
  const cls = CLASSES[i % CLASSES.length]!;
  const legacy = i % 4 === 3; // a quarter of the rows are pre-029 (no block)
  return {
    intentId: `int-${String(i).padStart(4, "0")}`,
    runId: "run-prop",
    taskUuid: `0a0b0c0d-0000-4000-8000-${String(i).padStart(12, "0")}`,
    targetTeamKey: "acme",
    targetProject: "proj",
    status: "indeterminate",
    createdAt: `2026-01-${String((i % 28) + 1).padStart(2, "0")}T00:00:00.000Z`,
    updatedAt: "2026-01-29T00:00:00.000Z",
    ambiguityClass: cls,
    resolution: "permanently-contained",
    ...(legacy
      ? {}
      : {
          terminal: "contained-reambiguated" as const,
          containment: {
            class: "zero-carrier" as const,
            dispatchedTitle: `prop: task ${i}`,
            collisionTitles: [`prop: task ${i}`, `prop: sibling ${i}`].sort(),
            planRef: { taskUuid: `0a0b0c0d-0000-4000-8000-${String(i).padStart(12, "0")}` },
            containedAt: "2026-01-02T00:00:00.000Z",
            containedRunId: "run-prop",
          },
        }),
  } as CreateIntent;
}

function emptyPlan(): Plan {
  return {
    planId: "f".repeat(64),
    generatedAt: "2026-01-03T00:00:00.000Z",
    repositoryRoot: "/repo",
    guards: { fileHashes: {}, headCommit: null },
    lowConfidencePresent: false,
    entries: [],
    unmappedIssues: [],
  } as Plan;
}

test("property — count/byClass decompose exactly and the projection is deterministic (C13.3.1)", () => {
  const rand = lcg(0x0293);
  for (let iter = 0; iter < 60; iter += 1) {
    const size = 1 + Math.floor(rand() * 24);
    const rows = Array.from({ length: size }, (_, i) => containedRow(i)).slice(0, size);
    const projection = buildContainmentsProjection(rows, emptyPlan());
    assert.ok(projection !== undefined, "a non-empty contained set projects (never silently empty)");
    assert.equal(projection.count, projection.entries.length, "count equals entries.length");
    assert.equal(projection.entries.length, size, "every contained row is accounted (FR-007: none hidden)");
    let sum = 0;
    for (const [cls, n] of Object.entries(projection.byClass)) {
      assert.ok(CLASSES.includes(cls as (typeof CLASSES)[number]), `class key '${cls}' is a recorded class`);
      assert.ok(n >= 1, "per-class counts are ≥ 1");
      sum += n;
    }
    assert.equal(sum, projection.count, "byClass sums to count");
    // Determinism: byte-identical JSON on every recomputation (key order included).
    const again = buildContainmentsProjection(rows, emptyPlan());
    assert.equal(JSON.stringify(again), JSON.stringify(projection), "identical inputs ⇒ byte-identical projection");
    // Remediation posture: frozen legacy rows offer NO path; post-029 zero-carrier rows both.
    for (const entry of projection.entries) {
      if (entry.note === "legacy-contained") assert.deepEqual(entry.remediation, [], "legacy ⇒ no un-containment path (Q3)");
      if (entry.class === "zero-carrier" && entry.note === undefined) assert.equal(entry.remediation.length, 2, "post-029 zero-carrier ⇒ both paths");
      if (entry.class !== "zero-carrier") assert.deepEqual(entry.remediation, [], "multi-carrier/search-failure frozen (FR-010)");
    }
  }
});

test("property — the ABSENT posture: nothing contained ⇒ no key at all (FR-011)", () => {
  assert.equal(buildContainmentsProjection([], emptyPlan()), undefined, "empty set ⇒ undefined (never empty)");
  const notContained = [
    {
      intentId: "int-open",
      runId: "r",
      taskUuid: "0a0b0c0d-0000-4000-8000-000000000001",
      targetTeamKey: "acme",
      targetProject: "proj",
      status: "indeterminate",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
      ambiguityClass: "zero-carrier",
      resolution: "re-resolvable",
    },
  ] as unknown as CreateIntent[];
  assert.equal(buildContainmentsProjection(notContained, emptyPlan()), undefined, "re-resolvable rows are not containments");
});
