/**
 * 031 T010 [US1] — census computation unit tests (contract duplicate-title-census.md C2;
 * data-model §6). Pure over assembled report entries: cross-feature counting (C2.3), the
 * featureless pseudo-scope rule (C2.4), intra-feature exclusion, container isolation,
 * deterministic order, and the dispatch-gate NORMALIZATION PARITY (C2.2 — the census keys
 * with the gate's own `normalizeTitle`, asserted against the gate's `canonicalTitleOf`).
 */
import { test } from "node:test";
import assert from "node:assert/strict";

import { computeDuplicateTitleCensus, type ReportTaskEntry } from "../../src/engine/report.js";
import { canonicalTitleOf } from "../../src/engine/dispatch-gate.js";

function entry(over: Partial<ReportTaskEntry> & Pick<ReportTaskEntry, "taskUuid">): ReportTaskEntry {
  return {
    decision: "create",
    framework: "open-spec",
    filePath: `openspec/changes/${over.taskUuid}/tasks.md`,
    confidence: "high",
    score: 1,
    margin: 1,
    reasons: [],
    alternatives: [],
    changedFields: [],
    descriptionContentHash: "a".repeat(64),
    expectedMarkdownChanges: [],
    lowConfidenceGateStatus: "passed",
    routing: { teamKey: "TEAM-A", project: "proj-alpha", matchedPrefix: null, defaulted: true },
    ...over,
  };
}

const groupsOf = (entries: readonly ReportTaskEntry[]) => [{ entries }];

test("031 census C2.3: a cross-feature title pair counts with both featureNames; intra-feature repeats never count", () => {
  const census = computeDuplicateTitleCensus(
    groupsOf([
      entry({ taskUuid: "u1", featureName: "change-alpha", desiredTitle: "Wire the audit log" }),
      entry({ taskUuid: "u2", featureName: "change-beta", desiredTitle: "wire  the Audit Log" }), // normalization collapses case/space
      entry({ taskUuid: "u3", featureName: "change-alpha", desiredTitle: "Stand up metrics" }),
      entry({ taskUuid: "u4", featureName: "change-alpha", desiredTitle: "Stand up metrics" }), // genuine intra-feature repeat
    ]),
  );
  assert.equal(census.totalGroups, 1, "only the cross-feature pair counts");
  const project = census.projects[0];
  assert.ok(project);
  assert.deepEqual(project, {
    teamKey: "TEAM-A",
    project: "proj-alpha",
    groups: [{ normalizedTitle: "wire the audit log", count: 2, featureNames: ["change-alpha", "change-beta"] }],
  });
});

test("031 census C2.4: a repeat between featureless tasks is one shared pseudo-scope — it counts", () => {
  const census = computeDuplicateTitleCensus(
    groupsOf([
      entry({ taskUuid: "u1", featureName: null, desiredTitle: "Shared chore" }),
      entry({ taskUuid: "u2", featureName: undefined, desiredTitle: "Shared chore" }),
    ]),
  );
  assert.equal(census.totalGroups, 1);
  assert.deepEqual(census.projects[0]?.groups[0], {
    normalizedTitle: "shared chore",
    count: 2,
    featureNames: ["(no feature)"],
  });
  // One featureless entry alone is NOT pollution:
  const single = computeDuplicateTitleCensus(groupsOf([entry({ taskUuid: "u1", featureName: null, desiredTitle: "Solo" })]));
  assert.deepEqual(single, { totalGroups: 0, projects: [] });
});

test("031 census: a featureless + named repeat is two distinct scopes — cross-scope pollution", () => {
  const census = computeDuplicateTitleCensus(
    groupsOf([
      entry({ taskUuid: "u1", featureName: null, desiredTitle: "Bump lockfile" }),
      entry({ taskUuid: "u2", featureName: "change-alpha", desiredTitle: "Bump lockfile" }),
    ]),
  );
  assert.equal(census.totalGroups, 1);
  assert.deepEqual(census.projects[0]?.groups[0]?.featureNames, ["(no feature)", "change-alpha"]);
});

test("031 census: team+project containers isolate; untitled/unrouted entries contribute to no container", () => {
  const census = computeDuplicateTitleCensus(
    groupsOf([
      entry({ taskUuid: "u1", featureName: "a", desiredTitle: "Collide", routing: { teamKey: "TEAM-A", project: "proj-alpha", matchedPrefix: null, defaulted: false } }),
      entry({ taskUuid: "u2", featureName: "b", desiredTitle: "Collide", routing: { teamKey: "TEAM-B", project: "proj-alpha", matchedPrefix: null, defaulted: false } }),
      entry({ taskUuid: "u3", featureName: "c", desiredTitle: "No title cell" }),
      entry({ taskUuid: "u4", featureName: "d", desiredTitle: "No routing", routing: null }),
    ]),
  );
  assert.deepEqual(census, { totalGroups: 0, projects: [] }, "same title in different team containers is not a group; skipped cells never count");
});

test("031 census C2.2 parity: the group key is the gate's OWN canonical form (normalizeTitle)", () => {
  const presented = "Change Alpha: Wire the Audit   Log";
  const census = computeDuplicateTitleCensus(
    groupsOf([
      entry({ taskUuid: "u1", featureName: "change-alpha", desiredTitle: presented }),
      entry({ taskUuid: "u2", featureName: "change-beta", desiredTitle: presented }),
    ]),
  );
  const group = census.projects[0]?.groups[0];
  assert.ok(group);
  assert.equal(group.normalizedTitle, canonicalTitleOf(presented), "census normalization is byte-identical to the dispatch gate's");
});

test("031 census C1: deterministic order — groups by normalizedTitle, projects by team then project", () => {
  const census = computeDuplicateTitleCensus(
    groupsOf([
      entry({ taskUuid: "u1", featureName: "a", desiredTitle: "zeta task", routing: { teamKey: "TEAM-B", project: "proj-z", matchedPrefix: null, defaulted: false } }),
      entry({ taskUuid: "u2", featureName: "b", desiredTitle: "Zeta task", routing: { teamKey: "TEAM-B", project: "proj-z", matchedPrefix: null, defaulted: false } }),
      entry({ taskUuid: "u3", featureName: "c", desiredTitle: "alpha task", routing: { teamKey: "TEAM-A", project: "proj-b", matchedPrefix: null, defaulted: false } }),
      entry({ taskUuid: "u4", featureName: "d", desiredTitle: "Alpha task", routing: { teamKey: "TEAM-A", project: "proj-a", matchedPrefix: null, defaulted: false } }),
      entry({ taskUuid: "u5", featureName: "e", desiredTitle: "Alpha task", routing: { teamKey: "TEAM-A", project: "proj-a", matchedPrefix: null, defaulted: false } }),
      entry({ taskUuid: "u6", featureName: "f", desiredTitle: "mid task", routing: { teamKey: "TEAM-A", project: "proj-a", matchedPrefix: null, defaulted: false } }),
      entry({ taskUuid: "u7", featureName: "g", desiredTitle: "Mid task", routing: { teamKey: "TEAM-A", project: "proj-a", matchedPrefix: null, defaulted: false } }),
    ]),
  );
  assert.deepEqual(
    census.projects.map((p) => `${p.teamKey}/${p.project}`),
    ["TEAM-A/proj-a", "TEAM-B/proj-z"],
    "a project whose titles are singletons is absent — only containers WITH groups render",
  );
  assert.deepEqual(census.projects[0]?.groups.map((g) => g.normalizedTitle), ["alpha task", "mid task"], "groups sorted by normalizedTitle");
  assert.deepEqual(census.projects[1]?.groups.map((g) => g.normalizedTitle), ["zeta task"]);
  assert.equal(census.totalGroups, 3);
});
