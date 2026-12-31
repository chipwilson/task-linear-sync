/**
 * Feature 035 T003 — unit locks for the localhost link-base default
 * (contracts/default-link-base.md §1, §3; spec FR-001/FR-009, SC-001).
 * Pins the shipped built-in default value, the DEFAULT_SERVE_PORT interpolation
 * invariant ("the two MUST stay equal; a contract test fails if they diverge"),
 * and the release-scanner pass on the exact default string.
 */
import { test } from "node:test";
import assert from "node:assert/strict";

import { builtInDefaults, DEFAULT_SERVE_PORT } from "task-linear-sync/config";

const secretScan = (await import(
  // The shipped release scanner — same module the packed-archive scan runs (FR-009).
  new URL("../../../scripts/lib/secret-scan.mjs", import.meta.url).href
)) as unknown as { scanText(text: string): Array<{ why: string; hit: string }> };

test("feature 035 — the built-in link base default is the local-machine address", () => {
  assert.equal(builtInDefaults.attachmentBaseHost, "http://localhost:8790");
});

test("feature 035 — the default link base interpolates DEFAULT_SERVE_PORT (no divergence)", () => {
  assert.equal(
    builtInDefaults.attachmentBaseHost,
    `http://localhost:${DEFAULT_SERVE_PORT}`,
    "the default string and the serve bind port share the one constant",
  );
  assert.equal(DEFAULT_SERVE_PORT, 8790);
});

test("feature 035 — the new default passes the release defaults scanner with zero findings", () => {
  const findings = secretScan.scanText(String(builtInDefaults.attachmentBaseHost));
  assert.deepEqual(findings, [], `expected zero scanner findings, got ${JSON.stringify(findings)}`);
});
