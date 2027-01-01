/**
 * T024 [US4] — real-process proofs for `archivedPlansPolicy` refusal and acceptance
 * (feature 038; contract archived-plans-policy.md C1.2; spec US4-AC1).
 *
 *  1. The REAL CLI bin (`dist/cli/main.js`) meets an invalid policy in a `--config` file
 *     and exits 3 (CONFIGURATION_ERROR) naming the key and reason — the configuration
 *     failure lands before any credential or repository work (config load precedes port
 *     construction in the CLI core).
 *  2. The CLI-core child driver (fake wiring, pattern of cli-bootstrap-refusal.test.ts)
 *     accepts the two legal values and plans cleanly — the refusal is not blanket.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { cliWorldDir, writeDriver } from "../helpers/cli-harness.js";

const pkgRoot = fileURLToPath(new URL("../../../", import.meta.url));
const scratch = mkdtempSync(join(tmpdir(), "tls-038-e2e-"));
test.after(() => rmSync(scratch, { recursive: true, force: true }));

/** A config file: the review-report world's consumer config plus the policy override. */
function configFile(name: string, policy: unknown): string {
  const world = JSON.parse(readFileSync(join(cliWorldDir("review-report"), "world.json"), "utf8")) as {
    config?: Record<string, unknown>;
  };
  const path = join(scratch, name);
  writeFileSync(path, JSON.stringify({ ...(world.config ?? {}), archivedPlansPolicy: policy }), "utf8");
  return path;
}

function runBin(args: string[]): { status: number | null; stderr: string } {
  const r = spawnSync(process.execPath, [join(pkgRoot, "dist", "cli", "main.js"), ...args], {
    encoding: "utf8",
    timeout: 120_000,
  });
  return { status: r.status, stderr: r.stderr };
}

test("the real CLI refuses archivedPlansPolicy: \"legacy\" with exit 3, naming key and reason (C1.2)", () => {
  const cfg = configFile("broken-legacy.json", "legacy");
  const run = runBin(["plan", cliWorldDir("review-report"), "--config", cfg]);
  assert.equal(run.status, 3, `expected CONFIGURATION_ERROR, got ${String(run.status)}\n${run.stderr}`);
  assert.match(run.stderr, /archivedPlansPolicy/u);
  assert.match(run.stderr, /not-a-policy-string/u);
});

test("the real CLI refuses archivedPlansPolicy: true with the same configuration failure", () => {
  const cfg = configFile("broken-bool.json", true);
  const run = runBin(["plan", cliWorldDir("review-report"), "--config", cfg]);
  assert.equal(run.status, 3);
  assert.match(run.stderr, /archivedPlansPolicy/u);
});

function drive(driverPath: string): { status: number | null; err: string } {
  const r = spawnSync(process.execPath, [driverPath], { encoding: "utf8", timeout: 120_000 });
  return { status: r.status, err: r.stderr };
}

for (const policy of ["exclude", "include"] as const) {
  test(`a legal value ("${policy}") loads and plans cleanly — the refusal is not blanket (US4)`, () => {
    const driverPath = join(scratch, `driver-${policy}.mjs`);
    writeDriver({
      driverPath,
      worldDir: cliWorldDir("review-report"),
      argv: ["plan"],
      config: { archivedPlansPolicy: policy },
    });
    const run = drive(driverPath);
    assert.equal(run.status, 0, `expected success, got ${String(run.status)}\n${run.err}`);
    assert.ok(!run.err.includes("ArchivedPlansPolicyConfigError"));
  });
}
