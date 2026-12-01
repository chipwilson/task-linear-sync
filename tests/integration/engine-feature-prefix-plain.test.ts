/**
 * T015 [P] [US2] (feature 026) — the `issueTitlePreset: "plain"` escape hatch
 * (spec US2 AC1/AC2/AC3, SC-004; FR-005/FR-006/FR-007; data-model §5 rows 2–3;
 * contracts/issue-title-preset.md §4 + "Consumer-visible invariants").
 *
 * World `feature-prefix-plain-preset` carries the SAME task/issue material as the
 * upgrade world — legacy (pre-026) UNDECORATED checkpoint seeds and raw tracker titles —
 * with `"plain"` configured. Three things are pinned here:
 *
 *  1. SC-004 byte-identity: under `plain` every plan/checkpoint expectation equals the
 *     PRE-FEATURE pin byte-for-byte — zero title labels, zero title writes on the seeded
 *     cells, the create title exactly the raw derived title, and `desiredTitle` on every
 *     title-bearing cell equal to the undecorated value. The constants below ARE those
 *     pre-feature pins (`tracker-title-presentation.md` C1: `plain` ⇒ the current release),
 *     restated inline exactly as the sibling 026 worlds restate their plan tables.
 *  2. Identity recording stays truthful under `plain` (data-model §3 — the checkpoint
 *     describes what was WRITTEN): a landed `plain` checkpoint carries no `featureName`,
 *     because the feature identity composed no part of the presented title (C2.1).
 *  3. FR-007 flip convergence, BOTH directions, on one continuing world. The affected set is
 *     every title-bearing cell — the two seeded tasks AND the task the baseline run created —
 *     and each flip owes exactly ONE `title-prefix-changed` per affected cell, then zero.
 *     The reverse flip lands the tracker back on the pre-feature bytes, which is the whole
 *     promise of the escape hatch (data-model §5 rows 2–3; never a progressive move).
 *
 * Hermetic (constitution VI): fake `LinearPort`, temp state dir, injected fixed clock,
 * placeholder identities (Principle III). Titles prefixed `engine-feature-prefix-plain —`
 * (tier pattern `engine-`).
 */
import { test } from "node:test";
import assert from "node:assert/strict";

import type { Checkpoint, Plan, PlanTaskEntry } from "task-linear-sync/domain";
import type { GateRequest } from "task-linear-sync/gates";
import type { CreateIssueInput, IssueUpdatePatch } from "task-linear-sync/ports";

import {
  attachEngine,
  buildWorld,
  callsMark,
  callsOf,
  readCheckpointStore,
  readExpectedJson,
  seedCheckpoints,
  type EngineWorld,
} from "../helpers/engine-harness.js";

import { createSyncEngine } from "../../src/engine/create.js";
import type { SyncEngine } from "task-linear-sync/ports";

const UUID_11 = "8bf72d2d-c37f-57ac-8c66-7a3bc0b704c6"; // matched ACME-1
const UUID_12 = "eddeb6d3-c777-5e0b-a282-6ef904267388"; // matched ACME-2

const ISSUE_1 = "ac000000-0000-4000-8000-000000000301";
const ISSUE_2 = "ac000000-0000-4000-8000-000000000302";

/** THE PRE-FEATURE PINS (SC-004): titles exactly as the current release writes them. */
const RAW_11 = "Rotate the alpha report";
const RAW_12 = "Rotate the beta report";
const RAW_13 = "Rotate the gamma report"; // the create cell — no checkpoint, no issue at seed

/** The world routes `specs/auth/tasks.md` under the Feature_Name `auth`. */
const FEATURE = "auth";

/** The presented form of a base title under a preset (contract §"Consumer-visible invariants"). */
const present = (base: string, preset: "feature-prefixed" | "plain"): string =>
  preset === "feature-prefixed" ? `${FEATURE}: ${base}` : base;

/**
 * Re-configure the preset between engine constructions: `deps.config` IS `world.config`
 * (shared reference through `buildWorld`), so every LATER `attachEngine` sees the new value
 * — the in-process equivalent of an operator editing the config file between runs
 * (`engine-spec-kitty-cap-toggle` precedent for the same reconfiguration posture).
 */
function setPreset(world: EngineWorld, preset: "feature-prefixed" | "plain"): void {
  (world.config as { issueTitlePreset: typeof preset }).issueTitlePreset = preset;
}

function gates(world: EngineWorld, plan: Plan): GateRequest {
  return {
    applyFlag: true,
    confirmationKey: world.config.confirmationKey,
    acceptLowConfidence: plan.lowConfidencePresent,
  };
}

async function plainWorld(): Promise<EngineWorld> {
  const w = await buildWorld("feature-prefix-plain-preset");
  await seedCheckpoints(w, readExpectedJson<Record<string, Checkpoint>>(w, "checkpoint-seed.json"));
  return w;
}

const entryOf = (plan: Plan, taskUuid: string): PlanTaskEntry => {
  const entry = plan.entries.find((e) => e.taskUuid === taskUuid);
  assert.ok(entry !== undefined, `plan entry ${taskUuid} exists`);
  return entry!;
};

/** The create cell (the only entry without a seeded checkpoint). */
const createEntry = (plan: Plan): PlanTaskEntry => {
  const entries = plan.entries.filter((e) => e.taskUuid !== UUID_11 && e.taskUuid !== UUID_12);
  assert.equal(entries.length, 1, "exactly one create cell in this world");
  return entries[0]!;
};

const titleLabelsOf = (plan: Plan): string[] =>
  plan.entries.flatMap((e) => e.reasons.filter((r) => r === "title-changed" || r === "title-prefix-changed"));

interface PortPatch {
  readonly issueId: string;
  readonly title: string;
}

const titlePatches = (world: EngineWorld, sinceMark: number): readonly PortPatch[] =>
  callsOf(world, "updateIssue", sinceMark)
    .filter((c) => c.ok && (c.args[1] as IssueUpdatePatch).title !== undefined)
    .map((c) => ({ issueId: String(c.args[0]), title: (c.args[1] as IssueUpdatePatch).title as string }));

// ───────────────────────────────────── SC-004: `plain` reproduces the pre-feature release

test("engine-feature-prefix-plain — plain preset: plan is byte-identical to the pre-feature pins (zero title labels, zero title ops, undecorated desiredTitle) (SC-004, FR-005/FR-006)", async () => {
  const w = await plainWorld();
  try {
    assert.equal(w.config.issueTitlePreset, "plain", "the world configures the escape hatch");
    const engine: SyncEngine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
    const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });

    // No title label anywhere: the seeded (undecorated) titles already ARE the plain presented
    // titles, so the 026 taxonomy never fires (data-model §4).
    assert.deepEqual(titleLabelsOf(plan), [], "plain never surfaces a title label over unchanged state");

    for (const [label, uuid, raw] of [["1.1", UUID_11, RAW_11], ["1.2", UUID_12, RAW_12]] as const) {
      const entry = entryOf(plan, uuid);
      assert.equal(entry.decision, "no-change", `${label}: the seeded cell owes nothing under plain`);
      assert.deepEqual([...entry.changedFields], [], `${label}: zero changed fields (pre-feature posture)`);
      assert.equal(entry.desiredTitle, raw, `${label}: desiredTitle equals the pre-feature undecorated value`);
    }

    const created = createEntry(plan);
    assert.equal(created.decision, "create", "1.3 is the create cell");
    assert.equal(created.desiredTitle, RAW_13, "the create announcement is the raw derived title (SC-004)");

    // Apply: zero title writes; the create input carries the RAW title byte-for-byte.
    const mark = callsMark(w);
    const result = await engine.applySyncPlan(plan, gates(w, plan));
    assert.equal(result.status, "applied", `healthy plain run applies cleanly: ${JSON.stringify(result.operations)}`);
    assert.deepEqual(titlePatches(w, mark), [], "plain writes no tracker title at all");

    const creates = callsOf(w, "createIssue", mark).map((c) => c.args[0] as CreateIssueInput);
    assert.equal(creates.length, 1, "the create cell lands one issue");
    assert.equal(creates[0]!.title, RAW_13, "the create title is byte-identical to the pre-feature write");

    // Tracker titles stand exactly where the fixture put them (the pre-feature bytes).
    assert.equal(w.fake.world.issues.get(ISSUE_1)?.title, RAW_11, "ACME-1 title untouched");
    assert.equal(w.fake.world.issues.get(ISSUE_2)?.title, RAW_12, "ACME-2 title untouched");

    // Checkpoint honesty (data-model §3): the landed create record describes what was
    // WRITTEN — no identity participated under plain, so no `featureName` is recorded (C2.1).
    const createdIssue = [...w.fake.world.issues.values()].find((i) => i.title === RAW_13);
    assert.ok(createdIssue !== undefined, "the create landed in the fake tracker under the raw title");
    const store = await readCheckpointStore(w);
    assert.ok(store !== null, "checkpoint store present after the apply");
    const landedCreate = Object.values(store!.checkpoints).find((c) => c.issueId === createdIssue!.id);
    assert.ok(landedCreate !== undefined, "the create cell recorded its checkpoint");
    assert.equal(landedCreate!.title, RAW_13, "title records the plain write");
    assert.equal(landedCreate!.baseTitle, RAW_13, "baseTitle records the raw write");
    assert.equal(landedCreate!.featureName, undefined, "plain composes no identity ⇒ no featureName recorded (C2.1)");
  } finally {
    await w.dispose();
  }
});

test("engine-feature-prefix-plain — plain is a fixpoint: an unchanged second plan owes nothing and the apply mutates nothing (SC-004, FR-007)", async () => {
  const w = await plainWorld();
  try {
    const engine: SyncEngine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
    const plan1 = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    await engine.applySyncPlan(plan1, gates(w, plan1));

    const engine2 = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
    const plan2 = await engine2.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    assert.deepEqual(
      plan2.entries.filter((e) => e.decision !== "no-change"),
      [],
      "the second plan over unchanged inputs is fully quiescent",
    );
    assert.deepEqual(titleLabelsOf(plan2), [], "no title label on the quiescent plan");

    const mark = callsMark(w);
    const result2 = await engine2.applySyncPlan(plan2, gates(w, plan2));
    assert.equal(result2.status, "applied", "the quiescent apply completes");
    assert.deepEqual(callsOf(w, "updateIssue", mark), [], "zero updateIssue calls");
    assert.deepEqual(callsOf(w, "createIssue", mark), [], "zero createIssue calls");
  } finally {
    await w.dispose();
  }
});

// ───────────────────────────────── FR-007: preset flips, both directions, converge once

test("engine-feature-prefix-plain — flip plain → feature-prefixed → plain: exactly one title-prefix-changed per affected task per flip, then convergence (FR-007, data-model §5 rows 2–3)", async () => {
  const w = await plainWorld();
  try {
    let engine: SyncEngine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });

    // Baseline: plain over the legacy seeds creates the third issue and moves nothing else.
    const baseline = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    await engine.applySyncPlan(baseline, gates(w, baseline));

    // The AFFECTED SET for any flip is every title-bearing cell — the two seeded tasks and the
    // task the baseline run created (its checkpoint recorded the plain write).
    const gammaIssue = [...w.fake.world.issues.values()].find((i) => i.title === RAW_13);
    assert.ok(gammaIssue !== undefined, "the baseline plain apply created the gamma issue");
    const affected: ReadonlyMap<string, string> = new Map([
      [ISSUE_1, RAW_11],
      [ISSUE_2, RAW_12],
      [gammaIssue!.id, RAW_13],
    ]);

    /** One flip: re-configure, plan, pin the ONE-TIME debt, apply, pin the convergence. */
    const runFlip = async (preset: "feature-prefixed" | "plain"): Promise<void> => {
      setPreset(w, preset);
      engine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });

      const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
      const churn = plan.entries.filter((e) => e.reasons.includes("title-prefix-changed"));
      assert.equal(churn.length, affected.size, `${preset}: every title-bearing cell owes the flip — and nothing else`);
      assert.deepEqual(
        plan.entries.flatMap((e) => e.reasons.filter((r) => r === "title-changed")),
        [],
        `${preset}: a flip is a PREFIX move, never a text move (C3.1)`,
      );
      const expectedPatches: string[] = [];
      for (const entry of churn) {
        const issueId = entry.match!.issueId;
        const base = affected.get(issueId);
        assert.ok(base !== undefined, `the churn on ${entry.taskUuid} targets an affected issue (${issueId})`);
        assert.equal(entry.decision, "update", `${entry.taskUuid}: the flip is an update on the SAME issue`);
        assert.equal(
          entry.reasons.filter((r) => r === "title-prefix-changed").length,
          1,
          `${entry.taskUuid}: exactly ONE prefix label per flip (SC-007)`,
        );
        assert.deepEqual([...entry.changedFields], ["title"], `${entry.taskUuid}: bounded to the title channel`);
        assert.equal(entry.desiredTitle, present(base!, preset), `${entry.taskUuid}: the announcement is this preset's write`);
        expectedPatches.push(`${issueId}=${present(base!, preset)}`);
      }

      const mark = callsMark(w);
      const applied = await engine.applySyncPlan(plan, gates(w, plan));
      assert.equal(applied.status, "applied", `${preset}: the flip applies cleanly`);
      assert.deepEqual(
        titlePatches(w, mark).map((p) => `${p.issueId}=${p.title}`).sort(),
        expectedPatches.sort(),
        `${preset}: exactly one title write per affected issue — never a second pass`,
      );
      for (const [issueId, base] of affected) {
        assert.equal(w.fake.world.issues.get(issueId)?.title, present(base, preset), `${issueId}: tracker title is this preset's form`);
      }

      const settled = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
      assert.deepEqual(titleLabelsOf(settled), [], `${preset}: the flip converges — zero title labels afterwards`);
      assert.deepEqual(
        settled.entries.filter((e) => e.decision !== "no-change"),
        [],
        `${preset}: the flip is a fixed point (FR-007 — no progressive prefixing)`,
      );
    };

    await runFlip("feature-prefixed");
    await runFlip("plain");

    // After the reverse flip the checkpoints describe the plain writes: title == baseTitle and
    // NO identity, in both directions of the flip history (C2.1/C2.3 — a partial record is a
    // defect, and `plain` composed no identity).
    const store = await readCheckpointStore(w);
    assert.ok(store !== null, "checkpoint store present");
    for (const [uuid, raw] of [[UUID_11, RAW_11], [UUID_12, RAW_12]] as const) {
      const record: Checkpoint | undefined = store!.checkpoints[uuid];
      assert.ok(record !== undefined, `checkpoint ${uuid} present`);
      assert.equal(record!.title, raw, `${uuid}: title records the plain write`);
      assert.equal(record!.baseTitle, raw, `${uuid}: baseTitle equals the title under plain`);
      assert.equal(record!.featureName, undefined, `${uuid}: no identity recorded for a plain write (C2.1)`);
    }
  } finally {
    await w.dispose();
  }
});
