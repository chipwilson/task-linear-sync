/**
 * T015 [P] [US2] (feature 025) — unit title-channel matrix over `buildEntry`
 * (contracts/plan-entry-title-consistency.md C1; research R6): every post-branch
 * outcome for a cell whose classification reports `title-changed` must either gain
 * the `"title"` channel (mutable cells — the conflict-push class is THE fix) or carry
 * exactly one `title-deferred:*` label (frozen cells) — never silent.
 *
 * Matrix rows: {drift update, drift control, conflict-push, conflict-skip,
 * conflict-render-file, skip-unresolved} driven through the shipped plan pipeline
 * over the conflict worlds with per-cell conflict-map overrides (pattern of
 * `tests/integration/engine-conflict-matrix.test.ts`), plus the description-only
 * negative control (FR-009: a description drift never gains a title channel or a
 * deferral label) and the plan-level `title-channel-consistency` assertion (C2).
 *
 * Invariants asserted verbatim (data-model §2):
 *  - I-T1: `"title-changed" ∈ reasons ⇒ "title" ∈ changedFields ∨ ∃ label starting
 *    "title-deferred:"`;
 *  - I-T2: a conflict NEVER removes the title channel from a mutable cell;
 *  - the fleet's 473-row class (drift asserted, no channel, no label) ⇒ ZERO
 *    occurrences in every plan this file builds.
 *
 * Hermetic (constitution VI): fake `LinearPort` worlds, injected clock, placeholder
 * identities (Principle III).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import type { ConfigOverrides } from "task-linear-sync/config";
import type { Checkpoint, Plan, PlanTaskEntry } from "task-linear-sync/domain";

import { attachEngine, buildWorld, readExpectedJson, seedCheckpoints, type EngineWorld } from "../helpers/engine-harness.js";
import { createSyncEngine } from "../../src/engine/create.js";

const TASKS_REL = join("specs", "sync-demo", "tasks.md");

function tasksPath(w: EngineWorld): string {
  return join(w.repositoryRoot, TASKS_REL);
}

/** Rewrite the task file BEFORE planning (the guard hashes live bytes at plan time). */
function rewriteTasks(w: EngineWorld, replace: (src: string) => string): void {
  const file = tasksPath(w);
  writeFileSync(file, replace(readFileSync(file, "utf8")), "utf8");
}

/** Enter sync mode from the world's seeded checkpoints and plan. */
async function planSync(w: EngineWorld): Promise<Plan> {
  await seedCheckpoints(w, readExpectedJson<Record<string, Checkpoint>>(w, "checkpoint-seed.json"));
  const engine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
  return engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
}

/** Entry carrying a `reason:<label>` for `label`, or fail. */
function entryWithReason(plan: Plan, label: string): PlanTaskEntry {
  const entry = plan.entries.find((e) => e.reasons.includes(label));
  assert.ok(entry, `no entry carries reason '${label}'; got ${JSON.stringify(plan.entries.map((e) => e.reasons))}`);
  return entry;
}

/**
 * I-T1 global scan — the 473-row class: entries asserting title drift WITHOUT a
 * title channel and WITHOUT a deferral label. Zero occurrences, everywhere.
 */
function assertTitleChannelHonesty(plan: Plan): void {
  const offenders = plan.entries
    .filter((e) => e.reasons.includes("title-changed"))
    .filter((e) => !e.changedFields.includes("title") && !e.reasons.some((r) => r.startsWith("title-deferred:")))
    .map((e) => e.taskUuid);
  assert.deepEqual(offenders, [], "no cell may assert title drift without a title channel or a title-deferred label (I-T1)");
}

/** The plan-report JSON written by the SAME buildSyncPlan call (reports/<runId>/report.json). */
function planReportJson(w: EngineWorld): { securityAssertions: { guarantee: string; status: string; detail?: string }[] } {
  const reportsRoot = w.state.paths.reports;
  const runIds = readdirSync(reportsRoot);
  assert.equal(runIds.length, 1, "one plan report per plan build");
  return JSON.parse(readFileSync(join(reportsRoot, runIds[0]!, "report.json"), "utf8")) as {
    securityAssertions: { guarantee: string; status: string; detail?: string }[];
  };
}

test("drift path — title-only retitles carry the title channel once (dedup) and keep the frozen/conflict cells honest", async () => {
  const w = await buildWorld("both-changed");
  try {
    // Task 1.1 keeps its fleet conflict (title UNCHANGED); task 1.2 gets the retitle:
    // description identical on both sides ⇒ pure drift update.
    rewriteTasks(w, (src) => src.replace("Hold the beta thread", "Hold the beta thread (retitled)"));
    const plan = await planSync(w);

    const drift = entryWithReason(plan, "title-changed");
    assert.equal(drift.decision, "update", "a drift retitle promotes the cell to update");
    assert.deepEqual(drift.changedFields, ["title"], "exactly one title channel entry (dedup vs the drift-branch push)");
    assert.ok(!drift.reasons.some((r) => r.startsWith("title-deferred:")), "mutable drift ⇒ no deferral label");
    assertTitleChannelHonesty(plan);
    assert.equal(
      planReportJson(w).securityAssertions.some((a) => a.guarantee === "title-channel-consistency"),
      false,
      "no deferral, no assertion entry (C2: only when N ≥ 1)",
    );
  } finally {
    await w.dispose();
  }
});

test("conflict-push cell carries the title channel alongside description — THE 473-class fix (I-T2)", async () => {
  const w = await buildWorld("both-changed", {
    config: { syncConflictMap: { "both-changed": "overwrite-linear" } } as ConfigOverrides,
  });
  try {
    rewriteTasks(w, (src) => src.replace("Diverge the alpha thread", "Diverge the alpha thread (retitled)"));
    const plan = await planSync(w);

    const cell = entryWithReason(plan, "conflict:both-changed");
    assert.ok(cell.reasons.includes("action:overwrite-linear"), "map-pushed action");
    assert.equal(cell.decision, "conflict");
    assert.ok(cell.reasons.includes("title-changed"), "the retitle classification rides the conflict cell");
    assert.ok(cell.changedFields.includes("description"), "description channel unchanged");
    assert.ok(cell.changedFields.includes("title"), "I-T2: the conflict NEVER removes the title channel — both ride ONE updateIssue patch");
    assert.ok(!cell.reasons.some((r) => r.startsWith("title-deferred:")), "pushed ⇒ deferred is silent-wrong");
    assertTitleChannelHonesty(plan);
  } finally {
    await w.dispose();
  }
});

test("conflict skip ⇒ exactly one title-deferred:conflict-skip label, zero channels, honest plan assertion", async () => {
  const w = await buildWorld("both-changed", {
    config: { syncConflictMap: { "both-changed": "skip" } } as ConfigOverrides,
  });
  try {
    rewriteTasks(w, (src) => src.replace("Diverge the alpha thread", "Diverge the alpha thread (retitled)"));
    const plan = await planSync(w);

    const cell = entryWithReason(plan, "action:skip");
    assert.ok(cell.reasons.includes("title-changed"));
    assert.deepEqual(cell.changedFields, [], "skip mutates nothing this run");
    const labels = cell.reasons.filter((r) => r.startsWith("title-deferred:"));
    assert.deepEqual(labels, ["title-deferred:conflict-skip"], "exactly one verbatim deferral label");
    assertTitleChannelHonesty(plan);

    const assertion = planReportJson(w).securityAssertions.find((a) => a.guarantee === "title-channel-consistency");
    assert.ok(assertion, "deferral present ⇒ the aggregated assertion entry rides the report (C2)");
    assert.equal(assertion.status, "pass");
    assert.match(assertion.detail ?? "", /conflict-skip/, "cause detail names the deferral class");
  } finally {
    await w.dispose();
  }
});

test("conflict render-file (plan-time overwrite-spec) ⇒ title-deferred:conflict-render-file, freeze semantics intact", async () => {
  const w = await buildWorld("both-changed", {
    config: { syncConflictMap: { "both-changed": "overwrite-spec" } } as ConfigOverrides,
  });
  try {
    rewriteTasks(w, (src) => src.replace("Diverge the alpha thread", "Diverge the alpha thread (retitled)"));
    const plan = await planSync(w);

    const cell = entryWithReason(plan, "action:overwrite-spec");
    assert.equal(cell.decision, "conflict");
    assert.ok(!cell.changedFields.includes("title"), "the marker block renders; the title defers to the post-resolution plan");
    assert.ok(cell.reasons.includes("title-deferred:conflict-render-file"), "verbatim render-file deferral label");
    assertTitleChannelHonesty(plan);
  } finally {
    await w.dispose();
  }
});

test("skip-unresolved freeze cell ⇒ title-deferred:frozen-unresolved-block, freeze semantics byte-verbatim (FR-009)", async () => {
  const w = await buildWorld("unresolved-block");
  try {
    // Re-title the marker-block task (1.2): the frozen cell must NOT gain a channel.
    rewriteTasks(w, (src) => src.replace("Freeze the widget ledger", "Freeze the widget ledger (retitled)"));
    const plan = await planSync(w);

    const frozen = entryWithReason(plan, "frozen-unresolved-block");
    assert.equal(frozen.decision, "skip-unresolved");
    assert.ok(frozen.reasons.includes("title-changed"), "the drift IS asserted — that is the point of the label");
    assert.deepEqual(frozen.changedFields, [], "the freeze never gains a channel");
    const labels = frozen.reasons.filter((r) => r.startsWith("title-deferred:"));
    assert.deepEqual(labels, ["title-deferred:frozen-unresolved-block"], "exactly one verbatim frozen label");
    assertTitleChannelHonesty(plan);
  } finally {
    await w.dispose();
  }
});

test("description-only drift never gains a title-text channel — only 026's one-time prefix churn rides (FR-009 non-regression)", async () => {
  const w = await buildWorld("spec-changed");
  try {
    const plan = await planSync(w);
    for (const entry of plan.entries) {
      // FR-009 non-regression under the 026 lens: description drift must never surface as
      // TEXT churn (`title-changed`) nor earn an unexplained title channel. The only title
      // label this pre-upgrade seeded world may carry is the one-time `title-prefix-changed`
      // (tracker-title-presentation.md C3), and every title channel it opens rides it.
      assert.ok(!entry.reasons.includes("title-changed"), "no title TEXT drift was classified in this world");
      if (entry.changedFields.includes("title")) {
        assert.ok(entry.reasons.includes("title-prefix-changed"), "the title channel rides only the one-time prefix churn");
      }
      assert.ok(!entry.reasons.some((r) => r.startsWith("title-deferred:")), "no deferral label appears anywhere");
    }
    assert.ok(
      plan.entries.every((e) => e.reasons.filter((r) => r === "title-prefix-changed").length === 1),
      "every seeded entry carries exactly one prefix-churn label (SC-007 shape)",
    );
    assert.equal(
      planReportJson(w).securityAssertions.some((a) => a.guarantee === "title-channel-consistency"),
      false,
      "clean plan ⇒ the assertion entry is NOT emitted (byte-identical clean-run posture)",
    );
  } finally {
    await w.dispose();
  }
});
