/**
 * 031 T021 [P] [US2] — the policy flip is non-destructive (quickstart scenario d;
 * spec US2 "flipping the policy does not destroy state"; R10 posture).
 *
 * `container ⇄ structure` over the same established tracker:
 *  - group ISSUES are never deleted, archived, or re-titled when the policy stops
 *    (or starts) producing them — the sync simply stops planning against them;
 *  - rollup and leaf identities are policy-invariant (seeds never embed the policy,
 *    data-model §4), so nothing re-keys: zero creates on a pure flip;
 *  - leaf→group parentage established under `container` survives a `structure` run
 *    untouched (no re-parent write);
 *  - the task-file bytes are stable across alternating policies (round trip: mirrors
 *    re-render identically because headings never move, Principle IV).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import type { GateRequest } from "task-linear-sync/gates";
import type { ResolvedConfig } from "task-linear-sync/config";
import type { HeadingTaskPolicy } from "../../src/config/heading-task-policy.js";

import { attachEngine, buildWorld, callsOf, type EngineWorld } from "../helpers/engine-harness.js";
import { createSyncEngine } from "../../src/engine/create.js";

const FILE = ".kiro/specs/auth/tasks.md";
const GROUP_TITLES = ["auth: 1. Database changes", "auth: Rollout"];

const gates = (w: EngineWorld, plan: { lowConfidencePresent: boolean }): GateRequest => ({
  applyFlag: true,
  confirmationKey: w.config.confirmationKey,
  acceptLowConfidence: plan.lowConfidencePresent,
});

/** The same world, run under an explicitly-set headingTaskPolicy. */
function policyEngine(w: EngineWorld, policy: HeadingTaskPolicy) {
  return attachEngine(
    w,
    (deps, o) => createSyncEngine({ ...deps, config: { ...deps.config, headingTaskPolicy: policy } as ResolvedConfig }, o),
    { keyProvider: w.keyProvider },
  );
}

const runOnce = async (w: EngineWorld, policy: HeadingTaskPolicy) => {
  const engine = policyEngine(w, policy);
  const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
  const applied = await engine.applySyncPlan(plan, gates(w, plan));
  return { plan, applied };
};

const issueByTitle = (w: EngineWorld, title: string) =>
  [...w.fake.world.issues.values()].find((i) => i.title === title);

/** Creates for the FEATURE task list only — the worlds also carry the US3 template file. */
const authCreates = (w: EngineWorld) =>
  callsOf(w, "createIssue").filter((r) => (r.args[0] as { title: string }).title.startsWith("auth: ")).length;
/** 031 T031 landed: the open-spec built-in `templates` exclusion drops the fixture's
 *  template-path file at discovery — creates equal the tasks.md rows exactly. */
const TEMPLATE_EXTRA = 0;

test("031 flip d.1 — container then structure: group issues are left alone, nothing re-keys", async () => {
  const w = await buildWorld("cc-sdd-structural");
  try {
    await runOnce(w, "container"); // bootstrap: rollup + 2 groups + 2 leaves
    assert.equal(authCreates(w), 5);
    const groupsBefore = GROUP_TITLES.map((t) => issueByTitle(w, t));
    assert.ok(groupsBefore.every(Boolean), "both group issues exist after the container run");
    const leafCreate = callsOf(w, "createIssue").map((r) => r.args[0] as { title: string; parentId?: string }).find((c) => c.title === "auth: Add migration");
    assert.equal(leafCreate?.parentId, groupsBefore[0]?.id, "leaf parents to its group issue under container");

    await runOnce(w, "structure"); // pure flip
    assert.equal(authCreates(w), 5, "structure run creates nothing — rollup/leaf seeds are policy-invariant");
    assert.equal(callsOf(w, "archiveIssue").length, 0, "group issues are never archived by the flip");
    for (const patch of callsOf(w, "updateIssue").map((r) => r.args[1] as { title?: string })) {
      assert.equal(patch.title, undefined, "no update ever re-titles — group titles survive byte-for-byte (R10)");
    }
    for (const [i, t] of GROUP_TITLES.entries()) {
      const issue = issueByTitle(w, t);
      assert.ok(issue, `'${t}' still present with its exact title`);
      assert.equal(issue.id, groupsBefore[i]?.id);
      assert.notEqual(issue.archived, true);
    }
    for (const patch of callsOf(w, "updateIssue").map((r) => r.args[1] as Record<string, unknown>)) {
      assert.ok(!("parentId" in patch), "the frozen IssueUpdatePatch carries no parent channel — leaf→group parentage is structurally untouched by a flip");
    }
    assert.equal(w.fake.world.issues.size, authCreates(w) + TEMPLATE_EXTRA, "no deletions, no churn — the world never shrinks");

    await runOnce(w, "container"); // flip back — flip-flop stays a no-op
    assert.equal(authCreates(w), 5, "flipping back re-matches the group identities (no re-create)");
    assert.equal(callsOf(w, "archiveIssue").length, 0);
  } finally {
    await w.dispose();
  }
});

test("031 flip d.2 — structure then container: groups are created once, then never touched", async () => {
  const w = await buildWorld("cc-sdd-structure-metadata");
  try {
    await runOnce(w, "structure");
    assert.equal(authCreates(w), 3, "rollup + two leaves");
    assert.equal(issueByTitle(w, GROUP_TITLES[0] as string), undefined, "no group issues under structure");

    await runOnce(w, "container");
    assert.equal(authCreates(w), 5, "the two group issues appear — created exactly once");
    assert.equal(callsOf(w, "archiveIssue").length, 0);

    await runOnce(w, "structure");
    assert.equal(authCreates(w), 5, "flipping back again creates nothing");
    assert.equal(callsOf(w, "archiveIssue").length, 0, "groups are NEVER archived when structure resumes");
    for (const t of GROUP_TITLES) {
      const issue = issueByTitle(w, t);
      assert.ok(issue && issue.archived !== true, `'${t}' untouched`);
    }
  } finally {
    await w.dispose();
  }
});

test("031 flip round trip — task-file bytes are stable across six alternating applies", async () => {
  const w = await buildWorld("cc-sdd-structural");
  try {
    const path = join(w.repositoryRoot, FILE);
    let rendered: string | undefined;
    for (const [cycle, policy] of (["container", "structure", "container", "structure", "container", "structure"] as const).entries()) {
      const { applied } = await runOnce(w, policy);
      assert.equal(applied.status, "applied", `cycle ${cycle + 1} (${policy}) applies cleanly`);
      const content = readFileSync(path, "utf8");
      if (rendered === undefined) {
        rendered = content;
        assert.match(content, /\[SYNC-\d+\]/u, "the first pass renders issue refs");
        continue;
      }
      assert.equal(content, rendered, `cycle ${cycle + 1} (${policy}): zero byte drift under the alternating policy`);
    }
    assert.equal(authCreates(w), 5, "five issues total across six runs — no re-bootstrap");
  } finally {
    await w.dispose();
  }
});
