/**
 * 031 T029 [P] [US3] — built-in template exclusions (contracts/feature-name-derivation.md
 * C3 verbatim; FR-008; quickstart scenario c.4). Fixture
 * `tests/fixtures/repos/discovery/template-hygiene/`:
 *
 *  - open-spec bare entry `templates` — directory NAME at any depth: both
 *    `openspec/schemas/templates/…` and `openspec/changes/beta/templates/…` vanish;
 *  - kiro prefix entry `.kiro/settings/templates/` — root-relative prefix;
 *  - exclusions apply ONLY while the owning adapter is enabled (C3.1) — with kiro out
 *    of `frameworkAdapters`, a custom adapter claiming `.kiro/` paths discovers the
 *    template file again;
 *  - consumer `skipDirectories: ["vendor"]` "still skips vendor WHILE both built-ins
 *    stay in force" (C3.2) — no merge change;
 *  - excluded paths produce zero discovery entries BEFORE detection, adapter
 *    selection, and parsing (C3.3).
 */
import { test } from "node:test";
import assert from "node:assert/strict";

import { builtInDefaults, deepMerge } from "task-linear-sync/config";
import type { ResolvedConfig } from "task-linear-sync/config";
import { discoverTaskFiles } from "task-linear-sync/discovery";
import type { DiscoveryResult, DiscoveryOverrides } from "task-linear-sync/discovery";

import { fixtureRepoPath } from "../helpers/discovery-fixtures.js";

const walk = (
  config: ResolvedConfig = builtInDefaults,
  overrides?: DiscoveryOverrides,
): Promise<DiscoveryResult> =>
  discoverTaskFiles({
    repositoryRoot: fixtureRepoPath("template-hygiene"),
    config,
    gitContext: false,
    ...(overrides === undefined ? {} : { overrides }),
  });

const filePaths = (r: DiscoveryResult): string[] => r.files.map((f) => f.filePath);

const BUILT_INS = [
  "openspec/changes/beta/templates/tasks.md",
  "openspec/schemas/templates/tasks.md",
  ".kiro/settings/templates/tasks.md",
];

test("031 C3: the template subtrees yield zero discovery entries with zero consumer config", async () => {
  const result = await walk();
  assert.deepEqual(filePaths(result), [
    ".kiro/specs/auth/tasks.md",
    "openspec/changes/alpha/tasks.md",
    "specs/plain/tasks.md",
    "vendor/tasks.md",
  ]);
  for (const excluded of BUILT_INS) {
    assert.ok(!filePaths(result).includes(excluded), `'${excluded}' excluded before detection/selection/parsing (C3.3)`);
  }
});

test("031 C3.2: consumer skipDirectories ['vendor'] still skips vendor WHILE both built-ins stay in force (FR-008)", async () => {
  const config = deepMerge(builtInDefaults, { skipDirectories: ["vendor"] }) as ResolvedConfig;
  const result = await walk(config);
  assert.deepEqual(filePaths(result), [
    ".kiro/specs/auth/tasks.md",
    "openspec/changes/alpha/tasks.md",
    "specs/plain/tasks.md",
  ]);
});

test("031 C3.1: the exclusion set follows the ENABLED pool — a disabled owner contributes nothing", async () => {
  // kiro + open-spec disabled: their entries leave the union. A custom adapter claiming
  // `.kiro/` paths now discovers the kiro template file — the built-in prefix died with
  // its owner. (Nothing claims the openspec trees, so those stay undiscovered either way.)
  const config = deepMerge(builtInDefaults, { frameworkAdapters: ["generic"] }) as ResolvedConfig;
  const acme = {
    id: "acme",
    taskFilePatterns: ["tasks.md"],
    baseDirectories: [".kiro/"],
    headingGrammar: builtInDefaults.headingIdGrammar,
  };
  const result = await walk(config, { customAdapters: [acme] });
  assert.deepEqual(
    filePaths(result).filter((p) => p.startsWith(".kiro/")),
    [".kiro/settings/templates/tasks.md", ".kiro/specs/auth/tasks.md"],
    "kiro disabled ⇒ '.kiro/settings/templates/' excludes nothing",
  );

  // Same custom adapter, built-ins ENABLED: the union applies and the template file vanishes.
  const enabled = await walk(builtInDefaults, { customAdapters: [acme] });
  assert.deepEqual(
    filePaths(enabled).filter((p) => p.startsWith(".kiro/")),
    [".kiro/specs/auth/tasks.md"],
    "kiro enabled ⇒ the built-in prefix stays in force regardless of other adapters",
  );
});
