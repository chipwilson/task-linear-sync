/**
 * T008 [US1] (feature 025) — checked-create bootstrap integration over the fake
 * `Linear_Port` (contracts/create-state-resolution.md C1/C1.4; quickstart scenario 1;
 * spec US1 AC1 — TLF-001: EVERY checked task creates, no create is silently lost).
 *
 * Drives the `checked-create-bootstrap` world — the reported
 * `kiro/kiro-ec2autoshutdown`-shaped file (thirteen `- [x]` checklist tasks + the open
 * `# Implementation Plan` title-heading task) — against a team whose completion state is
 * the fleet signature `{ name: "Done", type: "completed" }`, through
 * `buildSyncPlan` → gated `applySyncPlan`.
 *
 * Pinned (post-fix):
 * - exactly 14 issues land in one apply (13 checked + 1 open); ZERO indeterminate intents;
 *   the checked thirteen carry `stateType: "completed"` on their create input and their
 *   created issue;
 * - the open title-heading create carries NO `stateType` at all (FR-009 unchecked pin);
 * - NO create payload anywhere carries the hard-coded literal `"done"` (the deleted
 *   defect signature — C1.4 regression pin);
 * - a same-content re-plan converges (SC-001) and a fresh-plan re-apply is a zero-mutation
 *   no-op.
 *
 * Hermetic (constitution VI): fake world, temp state dir, injected fixed clock, zero real
 * Linear calls.
 */
import { test } from "node:test";
import assert from "node:assert/strict";

import type { CreateIssueInput } from "task-linear-sync/ports";
import type { GateRequest } from "task-linear-sync/gates";

import { attachEngine, buildWorld, callsOf, callsSince, hasCheckpoints, type EngineWorld } from "../helpers/engine-harness.js";
import { applyTitlePreset } from "../../src/titles/decorate.js";
import { createSyncEngine } from "../../src/engine/create.js";

// The thirteen checklist titles + the open title-heading title, file order.
const CHECKED_TITLES: readonly string[] = [
  "Set up project structure and dependencies",
  "Implement configuration management module",
  "Implement logging module",
  "Implement EC2 service module",
  "Create EC2 client wrapper with retry logic",
  "Implement instance discovery functionality",
  "Implement instance shutdown functionality",
  "Implement main Lambda handler",
  "Implement error handling and response formatting",
  "Create IAM policy and deployment configuration",
  "Write integration tests",
  "Add comprehensive error handling tests",
  "Create deployment and monitoring setup",
];
const OPEN_TITLE = "Implementation Plan";

/** The world's feature folder (`.kiro/specs/kiro-ec2autoshutdown/tasks.md`) ⇒ routing identity. */
const FEATURE = "kiro-ec2autoshutdown";

/** 026: create inputs carry the PRESENTED title — derivation base + the shipped preset. */
const present = (base: string): string => applyTitlePreset(base, FEATURE, "feature-prefixed");

function gates(world: EngineWorld, lowConfidencePresent: boolean): GateRequest {
  return {
    applyFlag: true,
    confirmationKey: world.config.confirmationKey,
    acceptLowConfidence: lowConfidencePresent,
  };
}

function createInputs(world: EngineWorld, sinceMark = 0): CreateIssueInput[] {
  return callsOf(world, "createIssue", sinceMark).map((record) => record.args[0] as CreateIssueInput);
}

test("US1 checked-create bootstrap: 14 issues land, checked carry the resolved completed state, zero indeterminate, no literal 'done'", async () => {
  const w = await buildWorld("checked-create-bootstrap");
  try {
    const engine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
    const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });

    // 1. PLAN — fourteen creates (no tracker issues seeded ⇒ every task is a create).
    assert.equal(plan.entries.length, 14, "13 checklist tasks + the title-heading task");
    assert.ok(plan.entries.every((e) => e.decision === "create"), "bootstrap over an empty tracker: all creates");

    // 2. APPLY once.
    const mark = callsMark(w);
    const applied = await engine.applySyncPlan(plan, gates(w, plan.lowConfidencePresent));
    assert.equal(applied.status, "applied");
    assert.ok(applied.operations.length === 14 && applied.operations.every((o) => o.status === "applied"));
    assert.equal(callsSince(w, mark).filter((c) => c.method === "createIssue").length, 14, "exactly 14 creates");

    // 3. C1: the thirteen checked creates carry the snapshot-resolved REAL type "completed".
    const inputs = createInputs(w, mark);
    const byTitle = new Map(inputs.map((i) => [i.title, i]));
    for (const title of CHECKED_TITLES) {
      const input = byTitle.get(present(title));
      assert.ok(input, `checked task '${title}' dispatched a create`);
      assert.equal(input.stateType, "completed", `checked '${title}' → resolved real type (C1.1)`);
    }
    // 4. FR-009: the ONE unchecked create (title heading) omits stateType entirely.
    const open = byTitle.get(present(OPEN_TITLE));
    assert.ok(open, "open title-heading dispatched a create");
    assert.equal(open.stateType, undefined, "unchecked create omits stateType (C3.2 unchecked)");

    // 5. C1.4: NO create payload anywhere carries the hard-coded literal "done" (TLF-001).
    for (const input of inputs) {
      assert.notEqual(input.stateType, "done", `payload for '${input.title}' must never carry the literal "done"`);
    }

    // 6. The created issues actually sit in the completed state (13) / backlog (1 open).
    const created = [...w.fake.world.issues.values()];
    const completedTitles = created.filter((i) => i.stateType === "completed").map((i) => i.title).sort();
    // 026: the landed titles are the presented forms (`kiro-ec2autoshutdown: <base>`).
    assert.deepEqual(completedTitles, CHECKED_TITLES.map(present).sort(), "the checked thirteen landed in 'completed'");

    // 7. ZERO indeterminate intents (FR-001/FR-003 — no silent create-loss).
    const { listIntentsByTask } = await import("task-linear-sync/state");
    for (const entry of plan.entries) {
      const intents = await listIntentsByTask(w.state, entry.taskUuid);
      assert.equal(intents.filter((i) => i.status === "indeterminate").length, 0, `no indeterminate intent for ${entry.taskUuid}`);
      assert.equal(intents.filter((i) => i.status === "confirmed-created").length, 1, `exactly one confirmed create for ${entry.taskUuid}`);
    }

    // 8. SC-001 convergence: same-content re-plan reports zero pending creates/updates,
    //    and a fresh gated re-apply mutates NOTHING (zero createIssue calls in the run).
    const plan2 = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    assert.ok(plan2.entries.every((e) => e.decision === "no-change" || e.decision === "skip-unresolved"), "converged re-plan: nothing pending");
    const mark2 = callsMark(w);
    const applied2 = await engine.applySyncPlan(plan2, gates(w, plan2.lowConfidencePresent));
    assert.equal(applied2.status, "applied");
    assert.equal(callsSince(w, mark2).filter((c) => c.method === "createIssue").length, 0, "re-apply is a zero-mutation no-op");
    assert.ok(await hasCheckpoints(w), "checkpoints seeded after the first landed run");
  } finally {
    await w.dispose();
  }
});

function callsMark(world: EngineWorld): number {
  return world.calls.length;
}
