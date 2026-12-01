/**
 * T007 [P] [US1] (feature 026) — upgrade-churn world: pre-026 legacy checkpoints meet
 * the default `issueTitlePreset` (spec US1 AC2/AC4, SC-001/SC-002/SC-007; FR-001/003/
 * 009/014; data-model §5 row 1; contracts/tracker-title-presentation.md C1–C3).
 *
 * World `feature-prefix-upgrade` (seed `expected/checkpoint-seed.json` first ⇒ sync
 * mode): genuine pre-upgrade state — UNDECORATED checkpoint titles, no
 * `baseTitle`/`featureName` fields, raw tracker titles. Cells:
 *  - run 1 plan: each seeded entry flips to `update` with the title channel, carries the
 *    NEW machine label `title-prefix-changed` (never `title-changed` — C3.1), and
 *    `desiredTitle` equals the decorated write; the create cell carries the decorated,
 *    SCREENED title (FR-009 — the secret-shaped task title lands redacted);
 *  - run 1 apply: one `updateIssue` per seeded task patching ONLY the decorated title;
 *    the create input carries `auth: Rotate [REDACTED] report` (SC-001 + FR-009); the
 *    checkpoint advances atomically — `title`/`baseTitle`/`featureName` together (C2.1);
 *  - run 2 (unchanged inputs): zero title labels, zero title ops (SC-002 — no
 *    progressive prefixing).
 *
 * Hermetic (constitution VI): fake `LinearPort`, injected clock, placeholder
 * identities. Titles prefixed `engine-feature-prefix-upgrade —` (tier pattern `engine-`).
 */
import { test } from "node:test";
import assert from "node:assert/strict";

import type { Checkpoint, Plan } from "task-linear-sync/domain";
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
const UUID_13 = "6115f194-9cb3-5440-84c9-ff780beaef12"; // create cell (secret-shaped title)

const ISSUE_1 = "ac000000-0000-4000-8000-000000000301";
const ISSUE_2 = "ac000000-0000-4000-8000-000000000302";

function gates(world: EngineWorld, plan: Plan): GateRequest {
  return {
    applyFlag: true,
    confirmationKey: world.config.confirmationKey,
    acceptLowConfidence: plan.lowConfidencePresent,
  };
}

async function seededWorld(): Promise<EngineWorld> {
  const w = await buildWorld("feature-prefix-upgrade");
  await seedCheckpoints(w, readExpectedJson<Record<string, Checkpoint>>(w, "checkpoint-seed.json"));
  return w;
}

const titleLabels = (plan: Plan): string[] =>
  plan.entries.flatMap((e) => e.reasons.filter((r) => r === "title-changed" || r === "title-prefix-changed"));

test("engine-feature-prefix-upgrade — run 1 plan: one title-prefix-changed per seeded entry, title channel + decorated desiredTitle; create carries the screened decorated title; labels never co-occur (C3.1, SC-007)", async () => {
  const w = await seededWorld();
  try {
    const engine: SyncEngine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
    const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });

    const e11 = plan.entries.find((e) => e.taskUuid === UUID_11)!;
    const e12 = plan.entries.find((e) => e.taskUuid === UUID_12)!;
    const e13 = plan.entries.find((e) => e.taskUuid === UUID_13)!;

    for (const [label, entry] of [["1.1", e11], ["1.2", e12]] as const) {
      assert.equal(entry.decision, "update", `${label}: upgrade churn flips the cell to update`);
      assert.equal(
        entry.reasons.filter((r) => r === "title-prefix-changed").length,
        1,
        `${label}: exactly ONE prefix reason label (SC-007)`,
      );
      assert.ok(!entry.reasons.includes("title-changed"), `${label}: prefix churn is never labeled title-changed (C3.1)`);
      assert.deepEqual(entry.changedFields, ["title"], `${label}: bounded to the title channel`);
      assert.ok(entry.reasons.includes("no-description-conflict"), `${label}: description side untouched`);
    }
    assert.equal(e11.desiredTitle, "auth: Rotate the alpha report", "desiredTitle is the decorated write");
    assert.equal(e12.desiredTitle, "auth: Rotate the beta report", "desiredTitle is the decorated write");

    // Mutual exclusion holds on EVERY entry of the plan (contract C3.1).
    for (const entry of plan.entries) {
      assert.ok(
        !(entry.reasons.includes("title-changed") && entry.reasons.includes("title-prefix-changed")),
        `entry ${entry.taskUuid} carries BOTH title reason labels`,
      );
    }

    // Create cell: decorated + SCREENED (FR-009) — the secret-shaped title is redacted in
    // the plan's desiredTitle and will be redacted on the create input.
    assert.equal(e13.decision, "create");
    assert.ok(!e13.reasons.includes("title-changed") && !e13.reasons.includes("title-prefix-changed"), "creates emit neither label (C3.3)");
    assert.ok(e13.desiredTitle !== undefined, "create cells carry desiredTitle (C4.1)");
    assert.match(e13.desiredTitle!, /^auth: Rotate .* report$/, "the create desiredTitle is the decorated form");
  } finally {
    await w.dispose();
  }
});

test("engine-feature-prefix-upgrade — run 1 apply: one title-only patch per seeded task; create input is the SCREENED decorated title (FR-009, SC-001); checkpoint advances all three fields atomically (C2.1)", async () => {
  const w = await seededWorld();
  try {
    const engine: SyncEngine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
    const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    const mark = callsMark(w);
    const result = await engine.applySyncPlan(plan, gates(w, plan));
    assert.equal(result.status, "applied", `healthy upgrade run applies cleanly: ${JSON.stringify(result.operations)}`);

    const titlePatches = callsOf(w, "updateIssue", mark).filter(
      (c) => c.ok && (c.args[1] as IssueUpdatePatch).title !== undefined,
    );
    assert.equal(titlePatches.length, 2, "exactly ACME-1 + ACME-2 receive one title patch");
    const byIssue = new Map(titlePatches.map((c) => [c.args[0] as string, (c.args[1] as IssueUpdatePatch).title]));
    assert.equal(byIssue.get(ISSUE_1), "auth: Rotate the alpha report");
    assert.equal(byIssue.get(ISSUE_2), "auth: Rotate the beta report");
    for (const c of titlePatches) {
      const patch = c.args[1] as IssueUpdatePatch;
      assert.equal(Object.keys(patch).join(), "title", "the upgrade patch is title-only");
    }

    const creates = callsOf(w, "createIssue", mark);
    assert.equal(creates.length, 1, "the create cell lands once");
    const createTitle = (creates[0]!.args[0] as CreateIssueInput).title;
    assert.equal(createTitle, "auth: Rotate [REDACTED] report", "the create input carries the SCREENED decorated title (FR-009)");
    // The decorated write must not leak the secret even in its raw form (screened FIRST).
    assert.ok(!createTitle.includes("SECRET"), "no secret-shaped content reaches the port");

    const store = await readCheckpointStore(w);
    assert.ok(store !== null);
    for (const [uuid, expectedTitle] of [
      [UUID_11, "auth: Rotate the alpha report"],
      [UUID_12, "auth: Rotate the beta report"],
    ] as const) {
      const cp = store.checkpoints[uuid] as Checkpoint;
      assert.equal(cp.title, expectedTitle, "checkpoint.title records the presented write (C2.3)");
      assert.equal(cp.baseTitle, expectedTitle.slice("auth: ".length), "baseTitle records the undecorated write");
      assert.equal(cp.featureName, "auth", "featureName records the feature identity used (FR-010)");
    }
    const cp13 = store.checkpoints[UUID_13] as Checkpoint;
    assert.equal(cp13.title, "auth: Rotate [REDACTED] report", "the created cell records the screened presented title");
    assert.equal(cp13.baseTitle, "Rotate [REDACTED] report");
    assert.equal(cp13.featureName, "auth");
  } finally {
    await w.dispose();
  }
});

test("engine-feature-prefix-upgrade — run 2 over unchanged inputs: zero title labels, zero title operations (SC-002; US1 AC2 tail)", async () => {
  const w = await seededWorld();
  try {
    const engine: SyncEngine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
    const plan1 = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    await engine.applySyncPlan(plan1, gates(w, plan1));

    const plan2 = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    assert.deepEqual(titleLabels(plan2), [], "no title reason label of any kind on run 2");
    for (const entry of plan2.entries) {
      assert.ok(!entry.changedFields.includes("title"), `run 2 entry ${entry.taskUuid} still carries a title channel`);
    }

    const mark = callsMark(w);
    const result2 = await engine.applySyncPlan(plan2, gates(w, plan2));
    assert.equal(result2.status, "applied");
    const lateTitlePatches = callsOf(w, "updateIssue", mark).filter(
      (c) => c.ok && (c.args[1] as IssueUpdatePatch).title !== undefined,
    );
    assert.equal(lateTitlePatches.length, 0, "zero title updates after convergence (no progressive prefixing)");
    assert.equal(callsOf(w, "createIssue", mark).length, 0, "zero creates after convergence");
  } finally {
    await w.dispose();
  }
});

test("engine-feature-prefix-upgrade — plan titles equal the applied writes byte-for-byte (SC-005); read-only plan performed zero mutations (constitution I)", async () => {
  const w = await seededWorld();
  try {
    const engine: SyncEngine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
    const mark = callsMark(w);
    const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    assert.equal(callsOf(w, "updateIssue", mark).length, 0, "plan build issues no updateIssue call");
    assert.equal(callsOf(w, "createIssue", mark).length, 0, "plan build issues no createIssue call");

    await engine.applySyncPlan(plan, gates(w, plan));
    const written = new Map<string, string | undefined>();
    for (const c of callsOf(w, "updateIssue", mark)) {
      if (c.ok && (c.args[1] as IssueUpdatePatch).title !== undefined) written.set(c.args[0] as string, (c.args[1] as IssueUpdatePatch).title);
    }
    const created = callsOf(w, "createIssue", mark).map((c) => (c.args[0] as CreateIssueInput).title);
    for (const entry of plan.entries) {
      if (entry.desiredTitle === undefined) continue;
      if (entry.decision === "create") {
        assert.ok(created.includes(entry.desiredTitle), "the planned create title equals the written create title");
      } else if (entry.changedFields.includes("title")) {
        assert.ok(
          [...written.values()].includes(entry.desiredTitle),
          "the planned title equals the title the apply lane wrote (SC-005)",
        );
      }
    }
  } finally {
    await w.dispose();
  }
});
