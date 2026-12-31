/**
 * Feature 035 T019 [US3] — override-first lock (spec US3-AS1, FR-002): a configured
 * history host drives link rendering AND history routing end-to-end; the localhost
 * default never appears when overridden.
 */
import { test } from "node:test";
import assert from "node:assert/strict";

import { loadConfig } from "task-linear-sync/config";
import { canonicalAttachmentUrl, continuationAttachmentUrl } from "task-linear-sync/urls";
import { parseHistoryRoute } from "task-linear-sync/history-server";

const CUSTOM = "https://history.example.invalid";
const UUID = "ac000000-0000-4000-8000-000000000001";

const config = loadConfig({ overrides: { attachmentBaseHost: CUSTOM } });

test("link-base override — rendered links carry the configured host, never the localhost default", () => {
  const canonical = canonicalAttachmentUrl(config, UUID);
  assert.equal(canonical, `${CUSTOM}/task-linear-sync/${UUID}`);
  assert.equal(continuationAttachmentUrl(config, UUID, 2), `${CUSTOM}/task-linear-sync/${UUID}/2`);
  assert.ok(!canonical.includes("localhost"), "the localhost default never leaks under override");
});

test("link-base override — the history router serves the configured scheme under the custom host", () => {
  assert.deepEqual(parseHistoryRoute(config, `/task-linear-sync/${UUID}`), {
    kind: "match",
    taskUuid: UUID,
    page: 0,
  });
  assert.deepEqual(parseHistoryRoute(config, `/task-linear-sync/${UUID}/2`), {
    kind: "match",
    taskUuid: UUID,
    page: 2,
  });
  assert.equal(parseHistoryRoute(config, "/task-linear-sync/not-a-uuid").kind, "notFound");
  assert.equal(parseHistoryRoute(config, "/elsewhere").kind, "notFound");
});
