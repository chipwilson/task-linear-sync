/**
 * T021 [P] [US3] (feature 025) — e2e apply exit-code matrix over the real command
 * surface (contracts/run-verdict-and-exit.md C3): the operator sees honesty in the
 * exit status — 0 clean / 4 gate refusal / 5 aborted / **9 degraded** (NEW) — with
 * the degraded lane still printing the existing counters and report paths BEFORE
 * the code; read-only lanes keep `CHECK_FINDINGS = 8` and NEVER emit 9.
 *
 * Hermetic (constitution VI): `runCli` in-process over fake-port worlds via the 009
 * CLI harness; placeholder identities (Principle III).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { ExitCode, runCli } from "../../src/cli/index.js";
import type { CreateIssueInput, LinearPort } from "task-linear-sync/ports";
import type { Checkpoint } from "task-linear-sync/domain";

import { buildCliWorld, type CliWorld } from "../helpers/cli-harness.js";
import { readExpectedJson, seedCheckpoints } from "../helpers/engine-harness.js";

const engineWorldDir = (name: string): string =>
  fileURLToPath(new URL(`../../../tests/fixtures/engine/worlds/${name}`, import.meta.url));

function onlyPlanId(w: CliWorld): string {
  const plans = readdirSync(join(w.stateDir, "plans"));
  assert.equal(plans.length, 1, `expected one stored plan, found: ${plans.join(", ")}`);
  return (plans[0] as string).replace(/\.json$/, "");
}

async function planOrThrow(w: CliWorld): Promise<string> {
  const { cliContext, stderr } = w.createContext();
  const planned = await runCli(["plan", w.repositoryRoot], cliContext);
  assert.equal(planned.exitCode, ExitCode.SUCCESS, stderr.join("\n"));
  return onlyPlanId(w);
}

test("exit 0 — clean apply converges: SUCCESS with counters and report paths", async () => {
  const w = await buildCliWorld(engineWorldDir("first-run-bootstrap"));
  try {
    const planId = await planOrThrow(w);
    const { cliContext, stdout, stderr } = w.createContext();
    const outcome = await runCli(
      ["bootstrap", w.repositoryRoot, "--plan", planId, "--apply", "--confirm", "ACME", "--accept-low-confidence"],
      cliContext,
    );
    assert.equal(outcome.exitCode, ExitCode.SUCCESS, stderr.join("\n"));
    assert.ok(stdout.some((l) => l.startsWith("applied run")), "the counters line prints");
    assert.ok(stdout.some((l) => l.startsWith("operations:")), "the operation counters print");
    assert.ok(stdout.filter((l) => l.startsWith("report ")).length >= 2, "both report paths print");
  } finally {
    await w.dispose();
  }
});

test("exit 4 — gate refusal unchanged: wrong confirmation key mutates nothing", async () => {
  const w = await buildCliWorld(engineWorldDir("first-run-bootstrap"));
  try {
    const planId = await planOrThrow(w);
    const { cliContext, stderr } = w.createContext();
    const outcome = await runCli(
      ["bootstrap", w.repositoryRoot, "--plan", planId, "--apply", "--confirm", "WRONG"],
      cliContext,
    );
    assert.equal(outcome.exitCode, ExitCode.GATE_REFUSED, stderr.join("\n"));
  } finally {
    await w.dispose();
  }
});

test("exit 5 — fail-mapped action aborts the run: RUN_ABORTED unchanged", async () => {
  const w = await buildCliWorld(engineWorldDir("both-changed"), {
    config: { syncConflictMap: { "both-changed": "fail" } },
  });
  try {
    await seedCheckpoints(w.world, readExpectedJson<Record<string, Checkpoint>>(w.world, "checkpoint-seed.json"));
    const planId = await planOrThrow(w);
    const { cliContext, stderr } = w.createContext();
    const outcome = await runCli(
      ["sync", w.repositoryRoot, "--plan", planId, "--apply", "--confirm", "ACME", "--accept-low-confidence"],
      cliContext,
    );
    assert.equal(outcome.exitCode, ExitCode.RUN_ABORTED, stderr.join("\n"));
  } finally {
    await w.dispose();
  }
});

test("exit 9 — degraded run: counters + report paths print, THEN the degraded exit", async () => {
  const w = await buildCliWorld(engineWorldDir("create-predirective-failure"));
  try {
    // Inject the pre-dispatch identity failure on the parent create (one shot).
    let armed = true;
    const failingPort: LinearPort = {
      ...w.port,
      async createIssue(input: CreateIssueInput) {
        // 026: the dispatched title is the PRESENTED one (`<Feature_Name>: ` by default), so the
        // injector matches the derivation base as a substring.
        if (armed && input.title.includes("Provision the containment probe")) {
          armed = false;
          throw Object.assign(new Error("state type 'completed' for team 'TEAM-A' was not resolved by discovery — unknown workflow state"), {
            name: "TrackerConfigError",
          });
        }
        return w.port.createIssue(input);
      },
    };
    const planId = await planOrThrow(w);
    const { cliContext, stdout, stderr } = w.createContext({ makePort: () => failingPort });
    const outcome = await runCli(
      ["sync", w.repositoryRoot, "--plan", planId, "--apply", "--confirm", "SYNC", "--accept-low-confidence"],
      cliContext,
    );
    assert.equal(outcome.exitCode, ExitCode.RUN_DEGRADED, stderr.join("\n"));
    // The stdout posture is UNCHANGED before the code (report artifacts still written).
    assert.ok(stdout.some((l) => l.startsWith("applied run")), "the run line still prints");
    assert.ok(stdout.some((l) => /^operations: .*failed/.test(l)), "the counters still name the failed cell");
    assert.ok(stdout.filter((l) => l.startsWith("report ")).length >= 2, "report paths still print");
  } finally {
    await w.dispose();
  }
});

test("read-only lanes never emit 9 — plan succeeds, check keeps its own findings code", async () => {
  const w = await buildCliWorld(engineWorldDir("create-predirective-failure"));
  try {
    const planId = await planOrThrow(w);
    assert.match(planId, /^[0-9a-f]{64}$/, "plan ran and stored its plan");

    const { cliContext } = w.createContext();
    const checked = await runCli(["check", w.repositoryRoot], cliContext);
    assert.notEqual(checked.exitCode, ExitCode.RUN_DEGRADED, "check never reports RUN_DEGRADED");
    assert.ok(
      checked.exitCode === ExitCode.SUCCESS || checked.exitCode === ExitCode.CHECK_FINDINGS,
      `check exits 0 (clean) or 8 (findings), got ${checked.exitCode}`,
    );
  } finally {
    await w.dispose();
  }
});

// ── T035 (feature 032) — the accepted-create loss lane exits 9; the unknown lane does not ──

test("exit 9 (032) — an accepted-then-absent create exits RUN_DEGRADED with counters and report paths intact", async () => {
  const w = await buildCliWorld(engineWorldDir("accepted-create-lost"));
  try {
    let acceptedId: string | null = null;
    let hidden = false;
    const lossPort: LinearPort = {
      ...w.port,
      async createIssue(input: CreateIssueInput) {
        const v = await w.port.createIssue(input);
        acceptedId = v.id;
        return v;
      },
      async getIssue(id: string) {
        if (!hidden && acceptedId !== null && id === acceptedId) {
          hidden = true;
          w.world.fake.world.issues.delete(id);
        }
        return w.port.getIssue(id);
      },
    };
    const planId = await planOrThrow(w);
    const { cliContext, stdout, stderr } = w.createContext({ makePort: () => lossPort });
    const outcome = await runCli(
      ["sync", w.repositoryRoot, "--plan", planId, "--apply", "--confirm", "ACME", "--accept-low-confidence"],
      cliContext,
    );
    assert.equal(outcome.exitCode, ExitCode.RUN_DEGRADED, stderr.join("\n"));
    assert.ok(stdout.some((l) => l.startsWith("applied run")), "the run line still prints");
    assert.ok(stdout.filter((l) => l.startsWith("report ")).length >= 2, "report paths still print");
  } finally {
    await w.dispose();
  }
});

test("exit 0 (032) — a total read outage leaves the creates applied and the run UNDEGRADED (unknown ≠ loss)", async () => {
  const w = await buildCliWorld(engineWorldDir("read-outage-readback"));
  try {
    let reads = 0;
    const outagePort: LinearPort = {
      ...w.port,
      async getIssue(id: string) {
        reads += 1;
        throw new Error(`injected total outage on read ${String(reads)} for ${id}`);
      },
    };
    const planId = await planOrThrow(w);
    const { cliContext, stdout, stderr } = w.createContext({ makePort: () => outagePort });
    const outcome = await runCli(
      ["sync", w.repositoryRoot, "--plan", planId, "--apply", "--confirm", "ACME", "--accept-low-confidence"],
      cliContext,
    );
    assert.equal(outcome.exitCode, ExitCode.SUCCESS, stderr.join("\n"));
    assert.ok(stdout.some((l) => l.startsWith("applied run")), "the accepted creates landed");
  } finally {
    await w.dispose();
  }
});
