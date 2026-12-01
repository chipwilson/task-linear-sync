/**
 * T016 [P] [US2] (feature 026) — `issueTitlePreset` validation + precedence
 * (contracts/issue-title-preset.md §1–§3 + "Validation matrix" verbatim; spec US2 AC2,
 * FR-005; research R2; amendment A-026-1).
 *
 * Pinned:
 *  - the validation matrix, row for row: absent ⇒ the built-in default
 *    `"feature-prefixed"`; `"feature-prefixed"` and `"plain"` accepted;
 *    `"Feature-Prefixed"`, `""`, `"decorated"`, `true`, `null`, `{}` REFUSED with the
 *    named diagnostic that identifies the key and the offending value;
 *  - refusal happens AT `loadConfig` — the earliest point common to every surface
 *    (CLI, programmatic engine, worker, MCP, CI action) — so no lane can plan, parse, or
 *    mutate with an unresolved preset, and NO silent default fallback is applied;
 *  - the stable error name maps to the configuration exit code (3), and the diagnostic
 *    message carries only the key and a benign rendering of the value (Principle II);
 *  - deep-merge precedence is unchanged: built-in default → configuration file →
 *    programmatic overrides, and the resolved value is visible on the effective
 *    configuration surface (and therefore on every config-inspection surface, which
 *    print that same resolved document).
 *
 * Hermetic (constitution VI): temp files under the OS temp dir only, placeholder values,
 * zero network and zero tracker calls.
 */
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

import { builtInDefaults, canonicalizeConfig, loadConfig } from "../../src/config/index.js";
import type { ConfigOverrides, ResolvedConfig } from "../../src/config/index.js";
import { exitCodeForError, ExitCode } from "../../src/cli/exit-codes.js";
import { IssueTitlePresetConfigError } from "../../src/config/title-preset.js";

const dir = mkdtempSync(join(tmpdir(), "tls-config-title-preset-"));
after(() => {
  rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
});

/** A config file carrying exactly one key's value (written fresh per case). */
function configFile(name: string, body: unknown): string {
  const path = join(dir, name);
  writeFileSync(path, JSON.stringify(body), "utf8");
  return path;
}

/** The refusal for a given raw preset value, from the programmatic layer. */
function refusal(value: unknown): IssueTitlePresetConfigError {
  try {
    loadConfig({ overrides: { issueTitlePreset: value } as unknown as ConfigOverrides });
  } catch (error) {
    assert.ok(
      error instanceof IssueTitlePresetConfigError,
      `expected IssueTitlePresetConfigError, got ${String(error)}`,
    );
    return error as IssueTitlePresetConfigError;
  }
  assert.fail(`issueTitlePreset ${JSON.stringify(value)} was accepted — the matrix refuses it`);
}

// ─────────────────────────────────────────────── Validation matrix (contract, verbatim)

test("issueTitlePreset — matrix row 'absent': the built-in default resolves to feature-prefixed", () => {
  assert.equal(builtInDefaults.issueTitlePreset, "feature-prefixed", "built-in default (contract §1)");
  assert.equal(loadConfig({}).issueTitlePreset, "feature-prefixed", "no file, no overrides ⇒ default");
  const file = configFile("absent.json", { toolId: "tls-unit" });
  assert.equal(loadConfig({ configFile: file }).issueTitlePreset, "feature-prefixed", "file without the key ⇒ default");
});

test("issueTitlePreset — matrix rows 'feature-prefixed' / 'plain': both accepted, from file and from overrides", () => {
  for (const preset of ["feature-prefixed", "plain"] as const) {
    const file = configFile(`accept-${preset}.json`, { issueTitlePreset: preset });
    assert.equal(loadConfig({ configFile: file }).issueTitlePreset, preset, `file value '${preset}' resolves`);
    assert.equal(
      loadConfig({ overrides: { issueTitlePreset: preset } }).issueTitlePreset,
      preset,
      `programmatic value '${preset}' resolves`,
    );
  }
});

test("issueTitlePreset — matrix row 'refused': every listed invalid value aborts the load with the named diagnostic (no silent fallback)", () => {
  const refused: readonly unknown[] = ["Feature-Prefixed", "", "decorated", true, null, {}];
  for (const value of refused) {
    const error = refusal(value);
    assert.equal(error.key, "issueTitlePreset", "the diagnostic names the key (contract §3)");
    assert.equal(error.reason, "not-a-preset-string", "one structured reason for a present-but-invalid value");
    assert.deepEqual(error.value, value, "the diagnostic carries the offending value");
    assert.match(error.message, /issueTitlePreset/u, "the message names the key");
    assert.ok(
      error.message.includes(value === null ? "null" : JSON.stringify(value) === "{}" ? "{}" : JSON.stringify(value)),
      `the message names the offending value: ${error.message}`,
    );
    // No silent fallback: the load produced NO configuration at all (already asserted by
    // the throw) and the built-in default object itself was never mutated.
    assert.equal(builtInDefaults.issueTitlePreset, "feature-prefixed", "the built-in default survives every refusal");
  }
});

test("issueTitlePreset — the refusal is the load-time gate: exit code 3 and a sanitized diagnostic (020 precedent)", () => {
  const error = refusal("decorated");
  assert.equal(error.name, "IssueTitlePresetConfigError", "stable name for exit-code mapping");
  assert.equal(exitCodeForError(error), ExitCode.CONFIGURATION_ERROR, "configuration failure ⇒ exit 3");
  assert.equal(exitCodeForError(error), 3, "the frozen code value");
  // Principle II: the message names the key and the value — never a path, identifier or secret.
  assert.ok(!error.message.includes(dir), `diagnostic stays path-free: ${error.message}`);
});

test("issueTitlePreset — a refused value aborts even when the rest of the file is valid (no partial application)", () => {
  const file = configFile("mixed.json", {
    toolId: "tls-unit",
    defaultTeamKey: "TEAM-A",
    defaultProject: "proj-alpha",
    issueTitlePreset: "Feature-Prefixed",
  });
  assert.throws(
    () => loadConfig({ configFile: file }),
    (error: unknown) => error instanceof IssueTitlePresetConfigError && error.key === "issueTitlePreset",
    "the whole load aborts — no half-resolved configuration escapes",
  );
});

// ───────────────────────────────── Precedence: default → file → programmatic (unchanged)

test("issueTitlePreset — precedence default → file → programmatic, with the resolved value on the effective configuration", () => {
  const plainFile = configFile("precedence-plain.json", { issueTitlePreset: "plain" });
  const prefixedFile = configFile("precedence-prefixed.json", { issueTitlePreset: "feature-prefixed" });

  const fromDefault: ResolvedConfig = loadConfig({});
  const fromFile: ResolvedConfig = loadConfig({ configFile: plainFile });
  const fileBeatsDefault = fromFile.issueTitlePreset === "plain" && fromDefault.issueTitlePreset === "feature-prefixed";
  assert.ok(fileBeatsDefault, "the file layer beats the built-in default");

  const overridesBeatFile: ResolvedConfig = loadConfig({
    configFile: plainFile,
    overrides: { issueTitlePreset: "feature-prefixed" },
  });
  assert.equal(overridesBeatFile.issueTitlePreset, "feature-prefixed", "programmatic overrides beat the file");

  const otherWay: ResolvedConfig = loadConfig({ configFile: prefixedFile, overrides: { issueTitlePreset: "plain" } });
  assert.equal(otherWay.issueTitlePreset, "plain", "and the same holds in the other direction");

  // Config-inspection surfaces print THIS resolved document — so the resolved value is
  // visible wherever the effective configuration is surfaced, and it canonicalizes stably.
  assert.match(canonicalizeConfig(otherWay), /"issueTitlePreset":"plain"/u, "the resolved key is part of the canonical document");
  assert.equal(canonicalizeConfig(loadConfig({ configFile: plainFile })), canonicalizeConfig(fromFile), "canonicalization is deterministic (constitution IV)");
});
