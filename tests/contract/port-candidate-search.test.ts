/**
 * Feature 028 (T014) — the candidate-search port contract (C11.4):
 * fake semantics pinned per C11.1.2 (scope filtering, EXACT-title predicate,
 * `limit`, identity fields only) and the error mapping through the same R12
 * taxonomy (non-create retry posture). The REAL binding's parity statement is
 * the capability's ABSENCE: the frozen R12 document allow-list (structural
 * invariant 3, 007 FR-004) forbids search operations, so the shipping adapter
 * declares no capability and the engine ladder runs leg 2 (bounded `listIssues`
 * enumeration, C11.2.2) — both bindings therefore agree on what is observable
 * through the frozen port.
 */
import { test } from "node:test";
import assert from "node:assert/strict";

import { builtInDefaults } from "task-linear-sync/config";
import { createLinearPort, GRAPHQL_DOCUMENTS, GRAPHQL_OPERATION_NAMES, TrackerError } from "task-linear-sync/tracker";
import { createFakeLinearPort, createRecordedTransport } from "task-linear-sync/tracker/testing";
import { FakeClock, FakeSleeper, fixtureEnv, splitmixRng } from "../helpers/tracker-harness.js";

const seed = {
  issues: [],
  teams: [
    {
      key: "acme-team",
      id: "team-acme",
      projects: [
        { id: "prj-acme-alpha", name: "proj-alpha" },
        { id: "prj-acme-beta", name: "proj-beta" },
      ],
      workflowStates: [
        { id: "st-acme-todo", name: "Todo", type: "unstarted" },
        { id: "st-acme-done", name: "Done", type: "completed" },
        { id: "st-acme-cancel", name: "Canceled", type: "canceled" },
      ],
    },
  ],
};

async function portWithIssues(titles: Array<{ title: string; project?: string; team?: string }>) {
  const port = createFakeLinearPort(seed);
  for (const t of titles) {
    await port.createIssue({
      teamKey: t.team ?? "acme-team",
      projectId: t.project ?? "proj-alpha",
      title: t.title,
      description: "body\n",
    });
  }
  return port;
}

test("candidate search: exact-title predicate on the presentation title — near-misses never match", async () => {
  const port = await portWithIssues([{ title: "Deploy the widget pipeline" }]);
  const hit = await port.searchIssueCandidates!({ teamKey: "acme-team", project: "proj-alpha", title: "Deploy the widget pipeline", limit: 10 });
  assert.equal(hit.length, 1);
  const miss = await port.searchIssueCandidates!({ teamKey: "acme-team", project: "proj-alpha", title: "Deploy the widget", limit: 10 });
  assert.deepEqual(miss, [], "prefix is not equality");
  const miss2 = await port.searchIssueCandidates!({ teamKey: "acme-team", project: "proj-alpha", title: "Deploy the widget pipeline (2026-W47)", limit: 10 });
  assert.deepEqual(miss2, [], "decorated vs undecorated forms are DISTINCT — the predicate is exact");
});

test("candidate search: scope filtering — team AND project must both match", async () => {
  const port = await portWithIssues([{ title: "Shared title" }, { title: "Shared title", project: "proj-beta" }]);
  const alpha = await port.searchIssueCandidates!({ teamKey: "acme-team", project: "proj-alpha", title: "Shared title", limit: 10 });
  assert.equal(alpha.length, 1, "exactly the alpha-project row");
  const byName = await port.searchIssueCandidates!({ teamKey: "acme-team", project: "prj-acme-beta", title: "Shared title", limit: 10 });
  assert.equal(byName.length, 1, "project identities resolve by id or name, never leak across");
  const otherTeam = port.searchIssueCandidates!({ teamKey: "other-team", project: "proj-alpha", title: "Shared title", limit: 10 });
  await assert.rejects(otherTeam, /not found in the fake world/, "unknown teams are config errors — scope never leaks by guessing");
});

test("candidate search: `limit` is enforced at the port", async () => {
  const port = await portWithIssues([{ title: "Dup" }, { title: "Dup" }, { title: "Dup" }]);
  const capped = await port.searchIssueCandidates!({ teamKey: "acme-team", project: "proj-alpha", title: "Dup", limit: 2 });
  assert.equal(capped.length, 2, "at most `limit` candidates come back");
});

test("candidate search: results carry identity fields ONLY — never descriptions (C11.1.2)", async () => {
  const port = await portWithIssues([{ title: "Identity only" }]);
  const found = await port.searchIssueCandidates!({ teamKey: "acme-team", project: "proj-alpha", title: "Identity only", limit: 10 });
  assert.equal(found.length, 1);
  for (const c of found) assert.deepEqual(Object.keys(c).sort(), ["id", "key", "title"], "id/key/title — nothing else crosses the port");
});

test("candidate search: failures map to the same R12 error classes with the non-create retry posture (C11.3.3)", async () => {
  const port = await portWithIssues([{ title: "Flaky" }]);
  port.scriptFailure("searchIssueCandidates", { kind: "http-5xx", atCall: 1 });
  await assert.rejects(
    () => port.searchIssueCandidates!({ teamKey: "acme-team", project: "proj-alpha", title: "Flaky", limit: 10 }),
    (e: unknown) => {
      assert.ok(e instanceof TrackerError);
      assert.equal((e as TrackerError).category, "server");
      assert.ok((e as TrackerError).retryable, "non-create reads keep the standard retry posture");
      return true;
    },
  );
});

test("real binding: the shipping adapter DECLARES no candidate-search capability (R12 allow-list invariant)", () => {
  const sleeper = new FakeSleeper();
  const port = createLinearPort({
    config: { ...builtInDefaults, pageSize: 2 },
    options: {
      transport: createRecordedTransport("/tmp/does-not-need-fixture-for-this-assertion"),
      env: fixtureEnv(),
      clock: new FakeClock("2026-12-02T00:00:00.000Z"),
      rng: splitmixRng(1),
      sleep: sleeper.sleep,
    },
  });
  assert.equal(port.searchIssueCandidates, undefined, "capability undeclared ⇒ the engine ladder uses the bounded enumeration leg (C11.2.2)");
  for (const name of GRAPHQL_OPERATION_NAMES) {
    assert.ok(!/search|candidate/i.test(name), `'${name}' must not exist in the frozen documents`);
    assert.ok(!/search|candidate/i.test(GRAPHQL_DOCUMENTS[name].source), `'${name}' source must not mention search`);
  }
});
