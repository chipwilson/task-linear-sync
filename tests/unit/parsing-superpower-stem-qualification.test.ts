/**
 * T011 [US2] — same-stem qualification for 038 (contract superpowers-archive-root.md C4;
 * data-model §4): when one dated filename stem is claimed under BOTH recognized roots,
 * all files but the first (ascending repository-path order) receive the file-scoped
 * qualifier — archive sorts before live, so the ARCHIVE copy holds the bare stem identity
 * during the transient and the live copy qualifies; resolving the duplicate in either
 * direction restores the survivor to the bare stem identity (spec US2 scenario 3/4).
 * Nothing else on earth changes: single-occurrence stems stay byte-identical (SC-005).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { builtInDefaults } from "task-linear-sync/config";
import { builtInAdapters } from "task-linear-sync/discovery";
import { discoverTaskFiles } from "task-linear-sync/discovery";
import { deriveStableUuid, parseTaskFile, type TaskFileAdapter } from "task-linear-sync/parsing";
import { taskStableSeed } from "task-linear-sync/domain";

import { applySameStemQualifiers } from "../../src/discovery/stem-qualification.js";
import { withTempTree } from "../helpers/discovery-fixtures.js";
import { fixtureRepoPath } from "../helpers/discovery-fixtures.js";
import { makeTestConfig } from "../helpers/parsing-fixtures.js";

const row = builtInAdapters["spec-superpower"];
const adapter = {
  id: "spec-superpower" as const,
  featureName: (filePath: string) => row.featureName(filePath),
  headingGrammar: row.headingGrammar,
  phasePattern: row.phasePattern,
  summaryPattern: row.summaryPattern,
  rollupPattern: row.rollupPattern,
  identityFileScope: row.identityFileScope,
} satisfies TaskFileAdapter;
const cfg = makeTestConfig();

const PLAN = readFileSync(join(fixtureRepoPath("spec-superpower"), "docs", "superpowers", "plans", "2026-11-02-auth.md"), "utf8");

const LIVE = "docs/superpowers/plans/2026-11-02-auth.md";
const ARCHIVE = "docs/archive/plans/2026-11-02-auth.md";

const roots = ["docs/superpowers/plans/", "docs/archive/plans/"];

const claim = (filePath: string) => ({
  filePath,
  frameworkId: "spec-superpower" as const,
  adapterId: "spec-superpower",
  siblingDocuments: [],
  detection: { adapterId: "spec-superpower", frameworkId: "spec-superpower" as const, matchedPattern: filePath.slice(0, filePath.lastIndexOf("/") + 1), via: "path" as const, candidates: ["spec-superpower"] },
});

test("038 C4.1/C4.2 — same stem in both roots: first path (archive) stays BARE, the live copy carries the root qualifier", () => {
  const out = applySameStemQualifiers([claim(LIVE), claim(ARCHIVE)], roots);
  const byPath = new Map(out.map((f) => [f.filePath, f]));
  assert.equal(byPath.get(ARCHIVE)?.identityQualifier, undefined, "ascending path order: docs/archive/… sorts first — it keeps the bare stem identity");
  assert.equal(byPath.get(LIVE)?.identityQualifier, "docs/superpowers/plans", "the later file qualifies with its claiming base directory");
});

test("038 C4.3 — single-occurrence stems (live-only or archive-only) carry NO qualifier anywhere", () => {
  for (const files of [[claim(LIVE)], [claim(ARCHIVE)]]) {
    const out = applySameStemQualifiers(files, roots);
    assert.equal(out.length, 1);
    assert.equal(out[0]?.identityQualifier, undefined);
  }
});

test("038 C4 — discovery end-to-end: only the live copy of a duplicated stem is qualified", async () => {
  await withTempTree(
    "038-same-stem",
    [
      { kind: "file", path: LIVE, content: PLAN },
      { kind: "file", path: ARCHIVE, content: PLAN },
    ],
    async (root) => {
      const result = await discoverTaskFiles({ repositoryRoot: root, config: builtInDefaults, gitContext: false });
      const byPath = new Map(result.files.map((f) => [f.filePath, f]));
      assert.equal(byPath.size, 2, "BOTH documents participate — neither is dropped (C4.2)");
      assert.equal(byPath.get(LIVE)?.identityQualifier, "docs/superpowers/plans");
      assert.equal(byPath.get(ARCHIVE)?.identityQualifier, undefined);
      assert.equal(result.excludedArchivedPlans, undefined, "include — the duplicate is a title/identity concern, not an exclusion");
    },
  );
});

test("038 C4 — qualified seed: distinct UUIDs while the duplicate persists, bare identity restored when it resolves", () => {
  const bareArchive = parseTaskFile(ARCHIVE, PLAN, adapter, cfg);
  const qualifiedLive = parseTaskFile(LIVE, PLAN, adapter, cfg, "docs/superpowers/plans");
  const archiveUuids = bareArchive.file.tasks.map((t) => t.stableUuid);
  const liveUuids = qualifiedLive.file.tasks.map((t) => t.stableUuid);
  assert.ok(archiveUuids.length >= 3);
  assert.equal(liveUuids.length, archiveUuids.length, "the same document shape parses under both lanes");

  // (a) while BOTH exist: no task of one document shares a Stable_UUID with the other.
  for (const uuid of liveUuids) assert.ok(!archiveUuids.includes(uuid), `qualified live uuid ${uuid} must not collide with the archive copy`);

  // (b) the qualified seed is EXACTLY `<basename>␀<qualifier>␀Task N` (data-model §3):
  const featureName = adapter.featureName(LIVE);
  const expected = qualifiedLive.file.tasks.map((task, ordinal) =>
    deriveStableUuid(
      taskStableSeed(
        {
          frameworkId: "spec-superpower",
          featureName,
          localTaskId: `2026-11-02-auth.md\u0000docs/superpowers/plans\u0000${task.localTaskId}`,
        },
        { ordinal, filePath: LIVE },
      ),
      cfg.toolId,
    ),
  );
  assert.deepEqual(liveUuids, expected, "seed INPUT composition per contract C4.2 — `Task.localTaskId` itself stays the bare id");
  assert.deepEqual(
    qualifiedLive.file.tasks.map((t) => t.localTaskId),
    bareArchive.file.tasks.map((t) => t.localTaskId),
    "local ids are untouched by qualification",
  );

  // (c) resolving the duplicate (the live file goes away / loses its qualifier) restores
  // the bare stem identity — the survivor carries what the tracker already holds.
  const liveUnqualified = parseTaskFile(LIVE, PLAN, adapter, cfg);
  assert.deepEqual(
    liveUnqualified.file.tasks.map((t) => t.stableUuid),
    archiveUuids,
    "rank-0 bare identity is the SAME UUID set regardless of which single root survives (C3.1)",
  );

  // (d) determinism: identical inputs ⇒ identical assignments (C4.4).
  const again = parseTaskFile(LIVE, PLAN, adapter, cfg, "docs/superpowers/plans");
  assert.deepEqual(again.file.tasks.map((t) => t.stableUuid), liveUuids);
});
