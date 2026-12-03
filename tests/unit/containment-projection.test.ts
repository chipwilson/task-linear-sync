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
