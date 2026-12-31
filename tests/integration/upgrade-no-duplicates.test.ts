/**
 * Feature 035 T020 [US3] — upgrade without duplicates (spec US3-AS2, SC-005; research
 * R8; docs migration guidance). Issues synced BEFORE the default change carry their
 * page-0 anchor at the legacy placeholder host. After the upgrade (shipped default =
 * `http://localhost:8790`):
 *
 *  - the durable anchor at the legacy URL is no longer URL-eligible under the new
 *    scheme, so pairing continues NON-durable via exact-title signals — no task is
 *    orphaned and no create is planned (SC-005);
 *  - an install that keeps the legacy host pinned in config retains the FULL durable
 *    pairing (the documented chain-continuity posture), proving the guidance works.
 *
 * Placeholder identities + synthetic UUIDs (Principle III).
 */
import { test } from "node:test";
import assert from "node:assert/strict";

import { loadConfig } from "task-linear-sync/config";
import type { AttachmentView, IssueView } from "task-linear-sync/ports";
import type { RoutingResolution, Task } from "task-linear-sync/domain";
import { serializeSyncStatePayload } from "task-linear-sync/domain";
import { projectCandidates, matchAllTasks } from "task-linear-sync/matching";
import { LEGACY_LINK_BASE_DEFAULT } from "../helpers/test-utils.js";
import { makeTask } from "../helpers/matching-factory.js";

const TASK_UUID = "0f1e2d3c-4b5a-4978-8675-4321fedcb301";
const TITLE = "Rotate deployment keys";
const ROUTING: RoutingResolution = { teamKey: "acme-team", project: "proj-alpha", defaulted: false };

/** The page-0 anchor payload the PRE-upgrade sync wrote. */
const anchorPayload = serializeSyncStatePayload({
  taskUuid: TASK_UUID,
  frameworkMetadata: { frameworkId: "spec-kit", filePath: "specs/demo-feature/tasks.md" },
  descriptionContentHash: "0".repeat(64),
  cursors: { lastSyncAt: "2026-01-01T00:00:00.000Z" },
  history: [],
});

/** The issue exactly as tracker content stands BEFORE the upgrade. */
const syncedIssue: IssueView = {
  id: "i-900",
  key: "ENG-900",
  teamKey: "acme-team",
  projectId: "proj-alpha",
  title: TITLE,
  description: "Body text for Rotate deployment keys",
  stateType: "todo",
  updatedAt: "2026-01-02T00:00:00.000Z",
  archived: false,
};
const legacyAttachment: AttachmentView = {
  id: "att-900",
  url: `${LEGACY_LINK_BASE_DEFAULT}/task-linear-sync/${TASK_UUID}`,
  title: "task-linear-sync sync state",
  metadata: { "__task-linear-sync": anchorPayload },
};

const issues = [syncedIssue];
const attachmentsByIssue: Record<string, readonly AttachmentView[]> = { "i-900": [legacyAttachment] };

function pair(config: ReturnType<typeof loadConfig>) {
  const candidates = projectCandidates({ issues, attachmentsByIssue: { ...attachmentsByIssue }, config });
  const task = makeTask({
    stableUuid: TASK_UUID,
    title: TITLE,
    frameworkId: "spec-kit" as Task["frameworkId"],
    filePath: "specs/demo-feature/tasks.md",
  });
  return matchAllTasks([{ task, routing: ROUTING }], candidates, config);
}

test("upgrade (035) — no duplicates: pairing survives the default change, nothing is orphaned (SC-005)", () => {
  const config = loadConfig({}); // the shipped default AFTER the flip: localhost
  const result = pair(config);
  assert.deepEqual(result.unresolved, [], "no task orphaned ⇒ a plan would create no replacement issue");
  assert.equal(result.matches.length, 1);
  assert.equal(result.matches[0]?.issueId, "i-900");
  assert.equal(result.matches[0]?.durableIdentity, false, "honesty: the moved anchor is no longer URL-eligible");
});

test("upgrade (035) — pinning the legacy host keeps the FULL durable pairing (migration guidance)", () => {
  const config = loadConfig({ overrides: { attachmentBaseHost: LEGACY_LINK_BASE_DEFAULT } });
  const result = pair(config);
  assert.equal(result.matches.length, 1);
  assert.equal(result.matches[0]?.issueId, "i-900");
  assert.equal(result.matches[0]?.durableIdentity, true, "pinned host keeps the anchor authoritative");
  assert.equal(result.matches[0]?.confidence, "high");
});
