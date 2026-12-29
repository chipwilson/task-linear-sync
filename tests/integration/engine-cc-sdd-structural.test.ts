/**
 * 031 T019 [P] [US2] — cc-sdd shape through the engine (quickstart scenario c.1/c.2;
 * contracts/structural-issue-tree.md C1–C2; data-model §4–§5).
 *
 * `cc-sdd-structural` (default `container`): exactly ONE rollup issue
 * `auth: Implementation Plan`; the group issue `auth: 1. Database changes` is the LEAF
 * parent (sub-issue plumbing rides the existing parentId chain); leaves are leaves; the
 * nested sub-checkbox still folds under the default depth cap (C4.2); container uuids
 * come from the reserved-namespace identities (rollup `:rollup:<filePath>`, group with
 * grammar id = the id, group without id `:group:<filePath>:<headingOrdinal>`).
 *
 * `cc-sdd-structure-metadata` (`structure`): the same rollup, NO group issues, and
 * nothing group-shaped reaches the fake tracker (data-model §5 — the metadata never
 * leaves the report/tree side).
 */
import { test } from "node:test";
import assert from "node:assert/strict";

import type { GateRequest } from "task-linear-sync/gates";
import type { CreateIssueInput } from "task-linear-sync/ports";

import { attachEngine, buildWorld, callsOf, type EngineWorld } from "../helpers/engine-harness.js";
import { taskStableSeed } from "../../src/domain/task.js";
import { deriveStableUuid } from "../../src/parsing/identity.js";
import { createSyncEngine } from "../../src/engine/create.js";

const FILE = ".kiro/specs/auth/tasks.md";
const uuidFor = (stableIdentity: string): string =>
  deriveStableUuid(taskStableSeed({ frameworkId: "kiro", featureName: "auth", localTaskId: stableIdentity }, { ordinal: 0, filePath: FILE }), "task-linear-sync");

const gates = (w: EngineWorld, plan: { lowConfidencePresent: boolean }): GateRequest => ({
  applyFlag: true,
  confirmationKey: w.config.confirmationKey,
  acceptLowConfidence: plan.lowConfidencePresent,
});

const created = (w: EngineWorld): CreateIssueInput[] => callsOf(w, "createIssue").map((r) => r.args[0] as CreateIssueInput);

test("031 cc-sdd container: one rollup, group as leaf parent, reserved-namespace container identities", async () => {
  const w = await buildWorld("cc-sdd-structural");
  try {
    const engine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
    const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });

    // Shape (template dir yields zero tasks — US3 exclusion rides this world).
    const rollups = plan.entries.filter((e) => e.filePath === FILE && e.desiredTitle === "auth: Implementation Plan");
    assert.equal(rollups.length, 1, "exactly one rollup issue for the feature task list (C1)");
    const titles = plan.entries.filter((e) => e.filePath === FILE).map((e) => e.desiredTitle ?? "");
    assert.deepEqual(
      [...titles].sort(),
      [
        "auth: 1. Database changes",
        "auth: Add migration",
        "auth: Implementation Plan",
        "auth: Rollout",
        "auth: Ship flag",
      ].sort(),
      "rollup + two groups + two leaves; the nested sub-checkbox folds under the default cap (C4.2); templates contribute nothing (FR-008)",
    );

    // Identities (data-model §4): rollup and the UNNUMBERED group use the reserved
    // namespace; the numbered group keeps the heading id as its stable identity.
    const byTitle = new Map(plan.entries.flatMap((e) => (e.desiredTitle !== undefined ? [[e.desiredTitle, e] as const] : [])));
    assert.equal(byTitle.get("auth: Implementation Plan")?.taskUuid, uuidFor(`:rollup:${FILE}`), "rollup uuid from :rollup:<filePath>");
    // `1. Database changes` carries the grammar id — seed identity is the id itself:
    assert.equal(byTitle.get("auth: 1. Database changes")?.taskUuid, uuidFor("1"), "group with grammar id keeps the Local_Task_ID vocabulary");
    // `Rollout` carries no id — reserved namespace with the ascending group ordinal (2nd group → 1):
    assert.equal(byTitle.get("auth: Rollout")?.taskUuid, uuidFor(`:group:${FILE}:1`), "group without id uses :group:<filePath>:<headingOrdinal>");
    // Distinct seeds across every draft of the run (C2.1):
    const uuids = plan.entries.map((e) => e.taskUuid);
    assert.equal(new Set(uuids).size, uuids.length, "every draft in the run holds a distinct seed");

    await engine.applySyncPlan(plan, gates(w, plan));
    const creates = created(w).filter((c) => c.title.startsWith("auth: "));
    assert.equal(creates.length, 5, "the five feature-task-list issues (template hygiene is pinned separately below)");
    const issueByTitle = new Map<string, string>();
    for (const [t] of byTitle) {
      const issue = [...w.fake.world.issues.values()].find((i) => i.title === t);
      if (issue) issueByTitle.set(t, issue.id);
    }
    const leaf = creates.find((c) => c.title === "auth: Add migration");
    assert.ok(leaf);
    assert.equal(leaf.parentId, issueByTitle.get("auth: 1. Database changes"), "the group issue is the leaf's parent (C1 tree via existing parentId plumbing)");
    const group = creates.find((c) => c.title === "auth: 1. Database changes");
    assert.equal(group?.parentId, issueByTitle.get("auth: Implementation Plan"), "groups parent to the rollup");
    // FR-008 (US3): the built-in `.kiro/settings/templates/` exclusion must silence the
    // template file entirely — this pin runs RED until T031 lands (recorded expectation).
    const templateCreates = created(w).filter((c) => !c.title.startsWith("auth: "));
    assert.deepEqual(templateCreates.map((c) => c.title), [], "FR-008: template directories yield zero issues with zero consumer config");
  } finally {
    await w.dispose();
  }
});

test("031 cc-sdd structure: same rollup, no group issues, nothing group-shaped reaches the tracker", async () => {
  const w = await buildWorld("cc-sdd-structure-metadata");
  try {
    const engine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
    const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    await engine.applySyncPlan(plan, gates(w, plan));

    const creates = created(w).filter((c) => c.title.startsWith("auth: "));
    assert.deepEqual(
      creates.map((c) => c.title).sort(),
      ["auth: Add migration", "auth: Implementation Plan", "auth: Ship flag"].sort(),
      "rollup + leaves only — groups are not issues under `structure`",
    );
    for (const input of creates) {
      assert.ok(!/Database changes|Rollout/i.test(input.title), `tracker title '${input.title}' must not be group-shaped`);
      assert.ok(!/structuralRole|groupHeading/u.test(input.description), "container vocabulary never reaches the tracker");
    }
    // FR-008 (US3, red until T031): the template file must contribute nothing.
    assert.deepEqual(created(w).filter((c) => !c.title.startsWith("auth: ")).map((c) => c.title), [], "FR-008 template exclusion");
  } finally {
    await w.dispose();
  }
});
