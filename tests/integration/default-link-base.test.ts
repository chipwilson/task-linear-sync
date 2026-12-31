/**
 * Feature 035 T004 — default link rendering integration test (spec US1-AS1/AS3,
 * FR-001/FR-002; contracts/default-link-base.md §1–§2). Fresh configuration with NO
 * attachmentBaseHost override renders the local-machine base through the frozen
 * builders; a config-file override wins end-to-end (precedence unchanged).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";

import { loadConfig } from "task-linear-sync/config";
import { canonicalAttachmentUrl, continuationAttachmentUrl } from "task-linear-sync/urls";

const UUID = "5b8f1e2a-3c4d-5e6f-7a8b-9c0d1e2f3a4b";

const pkgRoot = fileURLToPath(new URL("../../../", import.meta.url));
const fix = (rel: string): string => new URL(`file://${pkgRoot}tests/fixtures/config/${rel}`).pathname;

test("feature 035 US1-AS1 — default config renders localhost links through the canonical builders", () => {
  const config = loadConfig({});
  assert.equal(
    canonicalAttachmentUrl(config, UUID),
    `http://localhost:8790/task-linear-sync/${UUID}`,
  );
  assert.equal(
    continuationAttachmentUrl(config, UUID, 3),
    `http://localhost:8790/task-linear-sync/${UUID}/3`,
  );
});

test("feature 035 US1-AS3 — a configured link base override wins over the localhost default", () => {
  const config = loadConfig({ overrides: { attachmentBaseHost: "https://history.example.invalid" } });
  assert.equal(
    canonicalAttachmentUrl(config, UUID),
    `https://history.example.invalid/task-linear-sync/${UUID}`,
  );
  // A config-file value (valid-full.json pins one) beats the built-in default.
  const fromFile = loadConfig({ configFile: fix("valid-full.json") });
  assert.equal(
    canonicalAttachmentUrl(fromFile, UUID),
    `https://contoso.example.invalid/task-linear-sync/${UUID}`,
  );
});
