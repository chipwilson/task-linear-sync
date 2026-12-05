/**
 * Feature 029 (T026) — projection arithmetic, unit level (C13.1.2 / C13.3.1 /
 * C13.3.2): `byClass` counts across classes (a re-ambiguated row is counted under
 * its recorded AMBIGUITY class); `count` = entries = Σ byClass, never double
 * counting a row sighted on both lanes; the decomposition identity
 * `planned = landed + reconciled + containments.count + failed/degraded +
 * excluded` balances over hand-built runs with the projection slotted in; the
 * ABSENT posture (empty set ⇒ `undefined`, never empty-but-present, FR-011); and
 * contained entries expose EXACTLY the additive vocabulary — no surprise keys.
 *
 * Hermetic (constitution VI): hand-built rows and plans; zero I/O.
 */
import { test } from "node:test";
import assert from "node:assert/strict";

import type { CreateIntent, Plan } from "task-linear-sync/domain";
import { buildContainmentsProjection } from "../../src/engine/containment.js";

const uuid = (n: number): string => `0a0b0c0d-2222-4000-8000-0000000000${n.toString(16).padStart(2, "0")}`;

interface RowSpec {
  intentId: string;
  taskUuid: string;
  cls: "zero-carrier" | "multi-carrier" | "search-failure";
  resolution?: "permanently-contained" | "re-resolvable" | "guarded-re-dispatch-granted" | "reconciled-by-adoption";
  block?: boolean;
  reAmbiguous?: boolean;
}

function row(spec: RowSpec): CreateIntent {
  const contained = (spec.resolution ?? "permanently-contained") === "permanently-contained";
  return {
    intentId: spec.intentId,
    runId: "run-hand",
    taskUuid: spec.taskUuid,
    targetTeamKey: "TEAM-A",
    targetProject: "proj-alpha",
    status: "indeterminate",
    createdAt: "2026-01-02T00:00:00.000Z",
    updatedAt: "2026-01-02T00:00:00.000Z",
    ambiguityClass: spec.cls,
    resolution: spec.resolution ?? "permanently-contained",
    ambiguityCause: "hand-built fixture",
    ...(contained && spec.block !== false
      ? {
          terminal: "contained-reambiguated" as const,
          containment: {
            class: "zero-carrier" as const,
            dispatchedTitle: `sync-demo: Task ${spec.taskUuid.slice(-2)}`,
            collisionTitles: [`sync-demo: Task ${spec.taskUuid.slice(-2)}`, `sync-demo: task ${spec.taskUuid.slice(-2)}`],
            planRef: { taskUuid: spec.taskUuid, file: "specs/sync-demo/tasks.md", line: 3 },
            containedAt: "2026-01-02T00:00:00.000Z",
            containedRunId: "run-hand",
          },
        }
      : {}),
    ...(spec.reAmbiguous === true ? { reAmbiguous: true as const, reAmbiguityCount: 2 } : {}),
  } as unknown as CreateIntent;
}

function planWith(taskUuids: readonly string[]): Plan {
  return {
    entries: taskUuids.map((taskUuid, i) => ({
      taskUuid,
      localTaskId: `2.${i + 1}`,
      filePath: "specs/sync-demo/tasks.md",
      desiredTitle: `sync-demo: Task ${taskUuid.slice(-2)}`,
    })),
  } as unknown as Plan;
}

test("byClass counts across classes; re-ambiguated rows count under their ambiguity class (C13.1.2)", () => {
  const rows = [
    row({ intentId: "i1", taskUuid: uuid(1), cls: "zero-carrier" }),
    row({ intentId: "i2", taskUuid: uuid(2), cls: "zero-carrier", reAmbiguous: true }),
    row({ intentId: "i3", taskUuid: uuid(3), cls: "multi-carrier", block: false }),
    row({ intentId: "i4", taskUuid: uuid(4), cls: "search-failure", block: false }),
  ];
  const projection = buildContainmentsProjection(rows, planWith([uuid(1), uuid(2), uuid(3), uuid(4)]));
  assert.ok(projection !== undefined);
  assert.equal(projection.count, 4);
  assert.deepEqual(projection.byClass, { "zero-carrier": 2, "multi-carrier": 1, "search-failure": 1 });
  assert.equal(
    Object.values(projection.byClass).reduce((a, b) => a + b, 0),
    projection.count,
    "byClass sums to count",
  );
  const reRow = projection.entries.find((e) => e.intentId === "i2");
  assert.equal(reRow?.class, "zero-carrier", "the re-ambiguated row counts under its recorded class");
  assert.equal(reRow?.reAmbiguityCount, 2);
});

test("non-contained resolutions are NOT accounted (frozen set only); empty ⇒ ABSENT (FR-011)", () => {
  const rows = [
    row({ intentId: "i1", taskUuid: uuid(1), cls: "zero-carrier" }),
    row({ intentId: "i2", taskUuid: uuid(2), cls: "zero-carrier", resolution: "re-resolvable", block: false }),
    row({ intentId: "i3", taskUuid: uuid(3), cls: "zero-carrier", resolution: "guarded-re-dispatch-granted", block: false }),
    row({ intentId: "i4", taskUuid: uuid(4), cls: "zero-carrier", resolution: "reconciled-by-adoption", block: false }),
  ];
  const projection = buildContainmentsProjection(rows, planWith([]));
  assert.equal(projection?.count, 1, "only the permanently-contained row is accounted");
  assert.equal(buildContainmentsProjection(rows.slice(1), planWith([])), undefined, "no contained rows ⇒ ABSENT, not empty");
  assert.equal(buildContainmentsProjection([], planWith([])), undefined);
});

test("decomposition identity over hand-built runs: planned = landed + reconciled + contained + failed + excluded (C13.3.1)", () => {
  // A run where two rows are contained (one also degraded-visible), three landed or
  // reconciled, one failed for another reason, one excluded by the documented
  // subtree-skip rule. The projection slotted into the identity must be the SAME
  // contained count the accounting reports (no double counting, no hidden task).
  const plannedTasks = [uuid(1), uuid(2), uuid(3), uuid(4), uuid(5), uuid(6), uuid(7), uuid(8)];
  const containedRows = [
    row({ intentId: "i1", taskUuid: uuid(1), cls: "zero-carrier" }),
    row({ intentId: "i2", taskUuid: uuid(2), cls: "multi-carrier", block: false }),
  ];
  const projection = buildContainmentsProjection(containedRows, planWith(plannedTasks));
  assert.ok(projection !== undefined);

  const landed = 3; // creates/updates that applied cleanly
  const reconciled = 1; // 027 adoption lane
  const failed = 1; // a distinct non-containment degradation
  const excluded = 1; // subtree skipped under a contained parent (documented rule)
  const planned = plannedTasks.length;
  assert.equal(
    planned,
    landed + reconciled + projection.count + failed + excluded,
    "every planned task is explained — zero unexplained (C13.3.1)",
  );

  // A row sighted on BOTH lanes (apply + persisting) still yields ONE entry:
  // joining the same durable rows twice cannot inflate the count.
  const both = buildContainmentsProjection([...containedRows, ...containedRows], planWith(plannedTasks));
  assert.equal(both?.count, projection.count);
  assert.deepEqual(both?.entries.map((e) => e.intentId), projection.entries.map((e) => e.intentId));
});

test("contained entries expose EXACTLY the additive vocabulary — no surprise keys (C13.3.2)", () => {
  const post029 = row({ intentId: "i1", taskUuid: uuid(1), cls: "zero-carrier", reAmbiguous: true });
  const legacy = row({ intentId: "i2", taskUuid: uuid(2), cls: "zero-carrier", block: false });
  const projection = buildContainmentsProjection([post029, legacy], planWith([uuid(1), uuid(2)]));
  assert.ok(projection !== undefined);
  const [p, l] = projection.entries;
  assert.deepEqual(Object.keys(p!).sort(), ["class", "conflictingTitles", "intentId", "planRef", "reAmbiguityCount", "remediation", "taskUuid", "terminal"]);
  // The legacy entry swaps terminal/conflictingTitles/reAmbiguityCount for its honest note.
  const legacyEntry = l as unknown as Record<string, unknown>;
  assert.equal(legacyEntry["note"], "legacy-contained");
  assert.deepEqual(legacyEntry["remediation"], []);
});

// ───────── 030 (T031) — multi-carrier entries: carriers + remediation posture (C18.1)

import type { ContainmentEvidence, CreateIntentTrailEntry } from "task-linear-sync/state";

const MC_K = "sync-demo: Contain the colliding ledger";

function mcBlock(carriers: ContainmentEvidence["carriers"]): ContainmentEvidence {
  return {
    class: "multi-carrier",
    dispatchedTitle: MC_K,
    collisionTitles: ["sync-demo: contain the colliding ledger"],
    ...(carriers !== undefined && carriers.length > 0 ? { carriers } : {}),
    planRef: { taskUuid: uuid(9), file: "specs/sync-demo/tasks.md", line: 4 },
    containedAt: "2026-12-04T09:00:00.000Z",
    containedRunId: "run-030-hand",
  };
}

/** Hand-built 030-era multi-carrier contained row (dispatch-leg shape: no terminal). */
function mcRow(block: ContainmentEvidence | undefined, trail: readonly CreateIntentTrailEntry[] = []): CreateIntent {
  return {
    intentId: "i-mc",
    runId: "run-030-hand",
    taskUuid: uuid(9),
    targetTeamKey: "TEAM-A",
    targetProject: "proj-alpha",
    status: "indeterminate",
    createdAt: "2026-12-04T09:00:00.000Z",
    updatedAt: "2026-12-04T09:00:00.000Z",
    ambiguityClass: "multi-carrier",
    resolution: "permanently-contained",
    ambiguityCause: "hand-built fixture",
    ...(block !== undefined ? { containment: block } : {}),
    ...(trail.length > 0 ? { trail } : {}),
  };
}

const planMc = planWith([uuid(9)]);

test("030 C18.1 — an evidence-bearing multi-carrier entry renders carriers (stable-sorted by issueKey) + BOTH remediation paths, no note", () => {
  const block = mcBlock([
    { issueId: "iss-b", issueKey: "PROJ-9", title: MC_K },
    { issueId: "iss-a", issueKey: "ACME-5", title: MC_K },
  ]);
  const projection = buildContainmentsProjection([mcRow(block)], planMc);
  assert.ok(projection !== undefined);
  const entry = projection.entries[0]!;
  assert.equal(entry.class, "multi-carrier");
  assert.ok(entry.carriers !== undefined, "C18.1.1 — carriers emitted from the newest snapshot (ledger join, zero tracker reads)");
  assert.deepEqual(entry.carriers.map((c) => c.issueKey), ["ACME-5", "PROJ-9"], "stable-sorted by issueKey (C18.4.2 determinism)");
  assert.deepEqual(entry.carriers.map((c) => c.title), [MC_K, MC_K]);
  assert.deepEqual(entry.remediation, ["source-title-fix", "intent-release"], "BOTH exits for evidence-bearing rows (C18.1.2)");
  assert.equal(entry.note, undefined);
});

test("030 C18.1.2 — after a re-containment the NEWEST snapshot wins; the first containment is never surfaced twice", () => {
  const fresh = mcBlock([
    { issueId: "iss-z", issueKey: "ZZZ-1", title: MC_K },
    { issueId: "iss-m", issueKey: "MID-2", title: MC_K },
  ]);
  const trail: CreateIntentTrailEntry[] = [
    { kind: "retry-cycle-recontained", seq: 1, at: "2026-12-04T10:00:00.000Z", trigger: "evidence-change", runId: "run-030-hand-2", evidence: fresh },
  ];
  const first = mcBlock([
    { issueId: "iss-a", issueKey: "ACME-5", title: MC_K },
    { issueId: "iss-b", issueKey: "ACME-6", title: MC_K },
  ]);
  const projection = buildContainmentsProjection([mcRow(first, trail)], planMc);
  const entry = projection!.entries[0]!;
  assert.deepEqual(entry.carriers?.map((c) => c.issueKey), ["MID-2", "ZZZ-1"], "newest snapshot's carriers, sorted (C17.1.2/C18.2.2)");
});

test("030 C18.1.2 — evidence-LESS multi-carrier rows: note + NO remediation + carriers omitted (both legacy eras)", () => {
  // Pre-029 era: NO block at all (count in prose only).
  const noBlock = mcRow(undefined);
  // 029-era shape: a block exists but stores NO structured carriers.
  const noCarriers = mcRow(mcBlock(undefined));
  const projection = buildContainmentsProjection([noBlock, { ...noCarriers, intentId: "i-mc-2" }], planMc);
  assert.ok(projection !== undefined);
  for (const entry of projection.entries) {
    assert.equal(entry.class, "multi-carrier");
    assert.equal(entry.note, "legacy-contained", "frozen posture — escalation/accounting only (D10)");
    assert.deepEqual(entry.remediation, [], "no false promise of a release that cannot happen");
    assert.equal(entry.carriers, undefined, "carriers never fabricated");
  }
  // The block-less legacy row omits the key ENTIRELY (no undefined-valued keys).
  const raw = projection.entries[0] as unknown as Record<string, unknown>;
  assert.equal("carriers" in raw, false);
});

test("030 C17.5.2 — a reclassified row projects under zero-carrier: class from the NEWEST snapshot, TWO exits, no carriers", () => {
  const trail: CreateIntentTrailEntry[] = [
    {
      kind: "reclassified-zero-carrier",
      seq: 1,
      at: "2026-12-04T11:00:00.000Z",
      runId: "run-030-hand-3",
      idempotencyKey: "i-mc|run-030-hand-3",
      evidence: { absentCarrierKeys: ["ACME-5", "ACME-6"], collisionTitles: [], currentTitle: MC_K },
    },
  ];
  const projection = buildContainmentsProjection([mcRow(mcBlock([
    { issueId: "iss-a", issueKey: "ACME-5", title: MC_K },
    { issueId: "iss-b", issueKey: "ACME-6", title: MC_K },
  ]), trail)], planMc);
  const entry = projection!.entries[0]!;
  assert.equal(entry.class, "zero-carrier", "029 accounting governs from the entry on (C17.5.2)");
  assert.equal(entry.carriers, undefined, "zero-carrier entries carry no carrier set (V1)");
  assert.deepEqual(entry.remediation, ["source-title-fix", "intent-release"], "029's TWO exits");
  assert.equal(entry.note, undefined);
});

test("030 T031 — zero-carrier entries unchanged; byClass/decomposition arithmetic unchanged (C18.1.3)", () => {
  const zero = row({ intentId: "z1", taskUuid: uuid(1), cls: "zero-carrier" });
  const multi = mcRow(mcBlock([{ issueId: "iss-a", issueKey: "ACME-5", title: MC_K }, { issueId: "iss-b", issueKey: "ACME-6", title: MC_K }]));
  const legacyMc = { ...mcRow(undefined), intentId: "m2", taskUuid: uuid(8) };
  const projection = buildContainmentsProjection([zero, multi, legacyMc], planWith([uuid(1), uuid(9), uuid(8)]));
  assert.ok(projection !== undefined);
  assert.deepEqual(projection.byClass, { "zero-carrier": 1, "multi-carrier": 2 }, "byClass counts recorded classes as 029 did");
  assert.equal(Object.values(projection.byClass).reduce((a, b) => a + b, 0), projection.count);
  const z = projection.entries.find((e) => e.intentId === "z1")!;
  assert.deepEqual(Object.keys(z).sort(), ["class", "conflictingTitles", "intentId", "planRef", "remediation", "taskUuid", "terminal"], "the zero-carrier key set is byte-stable (029 posture)");
});
