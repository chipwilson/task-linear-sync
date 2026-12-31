/**
 * 036 T007 [P] [US1] — `containerIssuePolicy` validation + precedence
 * (contracts/container-issue-policy.md C1 verbatim; amendment A-036-1).
 *
 * Pinned:
 *  - absent ⇒ the built-in default `"suppress"`; both `"suppress"` and `"issues"`
 *    accepted from the configuration file and from programmatic overrides;
 *  - EVERY other value — `"none"`, `"legacy"`, `""`, `true`, `null`, `{}` — is REFUSED
 *    at `loadConfig` (the earliest point common to every surface) with the named
 *    `ContainerIssuePolicyConfigError`; no silent fallback;
 *  - the stable error name maps to the configuration exit code (3); the message names
 *    ONLY the key and a benign rendering of the value (Principle II);
 *  - deep-merge precedence unchanged: built-in default → configuration file →
 *    programmatic overrides; the resolved value is visible on the effective config.
 *
 * Hermetic (constitution VI): temp files only, zero network, zero tracker calls.
 */
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

import { builtInDefaults, loadConfig } from "../../src/config/index.js";
import type { ConfigOverrides } from "../../src/config/index.js";
import { exitCodeForError, ExitCode } from "../../src/cli/exit-codes.js";
import { ContainerIssuePolicyConfigError } from "../../src/config/container-issue-policy.js";

const dir = mkdtempSync(join(tmpdir(), "tls-config-container-policy-"));
after(() => {
  rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
});

function configFile(name: string, body: unknown): string {
  const path = join(dir, name);
  writeFileSync(path, JSON.stringify(body), "utf8");
  return path;
}

function refusal(value: unknown): ContainerIssuePolicyConfigError {
  try {
    loadConfig({ overrides: { containerIssuePolicy: value } as unknown as ConfigOverrides });
  } catch (error) {
    assert.ok(
      error instanceof ContainerIssuePolicyConfigError,
      `expected ContainerIssuePolicyConfigError, got ${String(error)}`,
    );
    return error as ContainerIssuePolicyConfigError;
  }
  assert.fail(`containerIssuePolicy ${JSON.stringify(value)} was accepted — contract C1.2 refuses it`);
}

test("containerIssuePolicy — absent ⇒ the built-in default 'suppress' (C1.1)", () => {
  assert.equal(builtInDefaults.containerIssuePolicy, "suppress", "built-in default (C1.1)");
  assert.equal(loadConfig({}).containerIssuePolicy, "suppress");
  const file = configFile("absent.json", { toolId: "tls-unit" });
  assert.equal(loadConfig({ configFile: file }).containerIssuePolicy, "suppress");
});

test("containerIssuePolicy — 'suppress' and 'issues' resolve from file and from overrides (C1.1/C1.3)", () => {
  for (const policy of ["suppress", "issues"] as const) {
    const file = configFile(`accept-${policy}.json`, { containerIssuePolicy: policy });
    assert.equal(loadConfig({ configFile: file }).containerIssuePolicy, policy, "file layer");
    assert.equal(loadConfig({ overrides: { containerIssuePolicy: policy } }).containerIssuePolicy, policy, "override layer");
  }
});

test("containerIssuePolicy — EVERY other value is refused at load with the named error (C1.2)", () => {
  for (const value of ["none", "legacy", "off", "", "SUPPRESS", true, false, null, {}, [], 0, 1]) {
    const error = refusal(value);
    assert.equal(error.name, "ContainerIssuePolicyConfigError");
    assert.equal(error.key, "containerIssuePolicy");
    assert.equal(error.reason, "not-a-policy-string");
    assert.equal(exitCodeForError(error), ExitCode.CONFIGURATION_ERROR, "maps to the configuration exit code");
    assert.match(error.message, /containerIssuePolicy/);
    assert.ok(!JSON.stringify(error.message).includes("\n"), "single-line diagnostic");
  }
});

test("containerIssuePolicy — precedence: overrides beat the file beats the built-in default (C1.3)", () => {
  const file = configFile("precedence.json", { containerIssuePolicy: "issues" });
  assert.equal(loadConfig({ configFile: file }).containerIssuePolicy, "issues", "file beats built-in");
  assert.equal(
    loadConfig({ configFile: file, overrides: { containerIssuePolicy: "suppress" } }).containerIssuePolicy,
    "suppress",
    "programmatic override beats the file",
  );
});
