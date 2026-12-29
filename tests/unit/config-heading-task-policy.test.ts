/**
 * 031 T017 [P] [US2] — `headingTaskPolicy` validation + precedence
 * (contracts/heading-task-policy.md C1 verbatim; data-model §1; amendment A-031-3).
 *
 * Pinned:
 *  - the acceptance matrix: absent ⇒ the built-in default `"container"`; `"container"`
 *    and `"structure"` accepted from file and from programmatic overrides;
 *  - EVERY other value — `"legacy"` INCLUDED (there is NO legacy value and NO migration
 *    flag), `"off"`, `""`, `true`, `null`, `{}` — is REFUSED at `loadConfig` (the earliest
 *    point common to every surface) with the named `HeadingTaskPolicyConfigError`; no
 *    silent fallback, and no lane may parse, plan, or mutate with an unresolved value;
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
import { HeadingTaskPolicyConfigError } from "../../src/config/heading-task-policy.js";

const dir = mkdtempSync(join(tmpdir(), "tls-config-heading-policy-"));
after(() => {
  rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
});

function configFile(name: string, body: unknown): string {
  const path = join(dir, name);
  writeFileSync(path, JSON.stringify(body), "utf8");
  return path;
}

function refusal(value: unknown): HeadingTaskPolicyConfigError {
  try {
    loadConfig({ overrides: { headingTaskPolicy: value } as unknown as ConfigOverrides });
  } catch (error) {
    assert.ok(error instanceof HeadingTaskPolicyConfigError, `expected HeadingTaskPolicyConfigError, got ${String(error)}`);
    return error as HeadingTaskPolicyConfigError;
  }
  assert.fail(`headingTaskPolicy ${JSON.stringify(value)} was accepted — contract C1.2 refuses it`);
}

test("headingTaskPolicy — absent ⇒ the built-in default 'container' (file and override layers)", () => {
  assert.equal(builtInDefaults.headingTaskPolicy, "container", "built-in default (C1.1)");
  assert.equal(loadConfig({}).headingTaskPolicy, "container");
  const file = configFile("absent.json", { toolId: "tls-unit" });
  assert.equal(loadConfig({ configFile: file }).headingTaskPolicy, "container");
});

test("headingTaskPolicy — 'container' and 'structure' resolve from file and from programmatic overrides", () => {
  for (const policy of ["container", "structure"] as const) {
    const file = configFile(`accept-${policy}.json`, { headingTaskPolicy: policy });
    assert.equal(loadConfig({ configFile: file }).headingTaskPolicy, policy);
    assert.equal(loadConfig({ overrides: { headingTaskPolicy: policy } }).headingTaskPolicy, policy);
  }
});

test("headingTaskPolicy — precedence: built-in default → config file → programmatic override", () => {
  const file = configFile("precedence.json", { headingTaskPolicy: "structure" });
  assert.equal(loadConfig({ configFile: file }).headingTaskPolicy, "structure", "file beats the built-in default");
  assert.equal(
    loadConfig({ configFile: file, overrides: { headingTaskPolicy: "container" } }).headingTaskPolicy,
    "container",
    "programmatic overrides beat the file (constitution III)",
  );
});

test("headingTaskPolicy — every other value is refused at load with the named diagnostic — NO silent fallback", () => {
  const refused: readonly unknown[] = ["legacy", "off", "", "Container", true, null, {}, [], 0];
  for (const value of refused) {
    const error = refusal(value);
    assert.equal(error.key, "headingTaskPolicy", "the diagnostic names the key");
    assert.deepEqual(error.value, value, "the diagnostic carries the offending value");
    assert.match(error.message, /headingTaskPolicy/u, "the message names the key");
    assert.ok(!/task-linear-sync|TEAM|token/i.test(error.message), "the message stays benign — key + value only (Principle II)");
  }
  // `"legacy"` explicitly: there is NO compatibility value (C1.2, spec Clarifications 2026-12-29).
  refusal("legacy");
});

test("headingTaskPolicy — the stable name maps to the configuration exit code (3)", () => {
  const error = refusal("off");
  assert.equal(error.name, "HeadingTaskPolicyConfigError", "stable name");
  assert.equal(exitCodeForError(error), ExitCode.CONFIGURATION_ERROR, "020/026 refusal posture");
});

test("headingTaskPolicy — refusal precedes any parsing/mutation surface: loadConfig is the single gate", () => {
  // The refusal fires from the programmatic override layer alone — the engine/CLI/worker/
  // MCP/CI lanes all resolve configuration through loadConfig before any task-file read.
  assert.throws(() => loadConfig({ overrides: { headingTaskPolicy: "legacy" } as unknown as ConfigOverrides }), HeadingTaskPolicyConfigError);
});
