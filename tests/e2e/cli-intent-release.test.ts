/**
 * Feature 029 (T030) — e2e `intent-release` over the REAL command surface
 * (quickstart Scenario 3; contracts C14.3/C14.4): `intent-release <taskUuid>
 * --reason "..." --json` prints the durable `intentId` + release key and the
 * "next applying run will retry once" statement; preconditions fail with clean
 * diagnostics and ZERO writes (legacy rows and multi-carrier rows are frozen,
 * C14.3.2/FR-010); `taskUuid` matching multiple rows resolves to the NEWEST and
 * prints the resolved `intentId` (C14.3.1); repeated explicit invocations create
 * DISTINCT keys, each granting one cycle (C12.3.3). The release is ledger-only:
 * zero tracker calls, and the row stays honestly contained.
 *
 * The APPLY-side consumption legs (honored exactly once; pending survives an
 * aborted run) live in tests/integration/zero-carrier-convergence.test.ts.
 *
 * Hermetic (constitution VI): `runCli` in-process over fake-port worlds; the
 * contained rows are seeded through the durable ledger writers.
 */
import { test } from "node:test";
import assert from "node:assert/strict";

import { ExitCode, runCli } from "../../src/cli/index.js";
import {
  readCreateIntent,
  recordReAmbiguityObservation,
  transitionCreateIntent,
  writeCreateIntentBeforeAttempt,
} from "task-linear-sync/state";
import type { CreateIntent } from "task-linear-sync/state";

import { buildCliWorld, hashTree, type CliWorld } from "../helpers/cli-harness.js";

const engineWorldDir = (name: string): string =>
  new URL(`../../../tests/fixtures/engine/worlds/${name}`, import.meta.url).pathname;

const TASK = "0a0b0c0d-2222-4000-8000-000000000290";

const EVIDENCE = {
  class: "zero-carrier" as const,
  dispatchedTitle: "sync-demo: Probe the indeterminate gauge",
  collisionTitles: ["sync-demo: Probe the indeterminate gauge", "sync-demo: probe the indeterminate gauge"],
  planRef: { taskUuid: TASK, file: "specs/sync-demo/tasks.md", line: 3 },
  containedAt: "2026-01-02T00:00:00.000Z",
  containedRunId: "run-029-seed",
};

async function world(): Promise<CliWorld> {
  const w = await buildCliWorld(engineWorldDir("indeterminate-create"));
  await w.state.ensure();
  return w;
}

/** Seed a post-029 contained zero-carrier row (the same writers the engine uses). */
async function seedContained(w: CliWorld, intentId: string, taskUuid = TASK): Promise<CreateIntent> {
  await writeCreateIntentBeforeAttempt(w.state, {
    intentId,
    runId: "run-029-seed",
    taskUuid,
    targetTeamKey: "TEAM-A",
    targetProject: "proj-alpha",
  });
  await transitionCreateIntent(
    w.state,
    intentId,
    {
      status: "indeterminate",
      ambiguityClass: "zero-carrier",
      resolution: "re-resolvable",
      ambiguityCause: "create outcome indeterminate (no carrier reconciled)",
    },
    { kind: "classified", cause: "record-time class zero-carrier" },
  );
  return recordReAmbiguityObservation(w.state, intentId, {
    runId: "run-029-seed",
    observationKind: "guarded-classification",
    class: "zero-carrier",
    trigger: "guarded-redispatch-carrier-search",
    originalClass: "zero-carrier",
    patch: {
      status: "indeterminate",
      ambiguityClass: "zero-carrier",
      resolution: "permanently-contained",
      ambiguityCause: "create outcome indeterminate — reproducible — observed 2 times (028 US1)",
      terminal: "contained-reambiguated",
      containment: { ...EVIDENCE, planRef: { ...EVIDENCE.planRef, taskUuid } },
    },
    transition: { kind: "contained-reambiguated", cause: "identical zero-carrier ambiguity re-observed (028 US1)" },
  });
}

/** Seed a pre-029 (legacy) permanently-contained row — NO `containment` block. */
async function seedLegacy(w: CliWorld, intentId: string, cls: "zero-carrier" | "multi-carrier" = "zero-carrier"): Promise<void> {
  await writeCreateIntentBeforeAttempt(w.state, {
    intentId,
    runId: "run-027-era",
    taskUuid: TASK,
    targetTeamKey: "TEAM-A",
    targetProject: "proj-alpha",
  });
  await transitionCreateIntent(
    w.state,
    intentId,
    {
      status: "indeterminate",
      ambiguityClass: cls,
      resolution: "permanently-contained",
      ambiguityCause: cls === "zero-carrier" ? "guarded re-dispatch produced zero candidates" : "multiple carriers matched",
    },
    { kind: "contained", cause: "027-era permanent containment (no evidence block exists)" },
  );
}

test("e2e intent-release (SC-003): --json prints the durable pointers, appends the release, touches NOTHING else", async () => {
  const w = await world();
  try {
    const row = await seedContained(w, "int-029-e29-json");
    const { cliContext, stdout, stderr } = w.createContext();
    const outcome = await runCli(
      ["intent-release", TASK, "--reason", "source title renamed by hand", "--json"],
      cliContext,
    );
    assert.equal(outcome.exitCode, ExitCode.SUCCESS, stderr.join("\n"));
    assert.equal(stdout.length, 1, "--json prints exactly one line");
    const doc = JSON.parse(stdout[0] ?? "{}") as Record<string, unknown>;
    assert.equal(doc["intentId"], row.intentId);
    assert.equal(typeof doc["releaseKey"], "string");
    assert.ok(String(doc["releaseKey"]).startsWith(`${row.intentId}|release|`), "key carries the intent id (C12.3.3)");
    assert.equal(doc["actor"], "operator:cli");
    assert.equal(doc["reason"], "source title renamed by hand");

    const updated = await readCreateIntent(w.state, row.intentId);
    assert.ok(updated !== null);
    const entry = (updated.trail ?? []).find((e) => "kind" in e && e.kind === "release-recorded");
    assert.ok(entry !== undefined, "the release-recorded trail entry exists");
    assert.equal((entry as { idempotencyKey: string }).idempotencyKey, String(doc["releaseKey"]));
    assert.equal(updated.terminal, "contained-reambiguated", "the row stays contained (C12.3.1)");
    assert.equal(updated.resolution, "permanently-contained", "zero state transition beyond the append");
    assert.equal(w.requests().length, 0, "the release is ledger-only: ZERO tracker calls (C14.3.3)");
  } finally {
    await w.dispose();
  }
});

test("e2e intent-release — human output names the intent, the key, and the retry-once statement", async () => {
  const w = await world();
  try {
    const row = await seedContained(w, "int-029-e29-human");
    const { cliContext, stdout, stderr } = w.createContext();
    const outcome = await runCli(["intent-release", TASK, "--reason", "collided sibling removed"], cliContext);
    assert.equal(outcome.exitCode, ExitCode.SUCCESS, stderr.join("\n"));
    assert.ok(stdout.some((l) => l === `released intent ${row.intentId}`), stdout.join("\n"));
    assert.ok(stdout.some((l) => l.startsWith("release key: ")), stdout.join("\n"));
    assert.ok(
      stdout.some((l) => l.includes("exactly once") && l.includes("applying run")),
      "the honest statement: the NEXT applying run retries exactly once",
    );
  } finally {
    await w.dispose();
  }
});

test("e2e intent-release — legacy rows are frozen: clean diagnostic, exit 5, ZERO state writes (C14.3.2, Q3)", async () => {
  const w = await world();
  try {
    await seedLegacy(w, "int-029-e29-legacy");
    const before = hashTree(w.stateDir);
    const { cliContext, stderr } = w.createContext();
    const outcome = await runCli(["intent-release", TASK, "--reason", "please retry"], cliContext);
    assert.equal(outcome.exitCode, ExitCode.RUN_ABORTED, stderr.join("\n"));
    assert.match(stderr.join("\n"), /not a post-029 zero-carrier containment/, "clean precondition diagnostic");
    assert.equal(hashTree(w.stateDir), before, "refusal writes NOTHING (C14.3.2)");
    assert.equal(w.requests().length, 0);
  } finally {
    await w.dispose();
  }
});

test("e2e intent-release — multi-carrier rows are frozen (FR-010): refused with ZERO writes", async () => {
  const w = await world();
  try {
    await seedLegacy(w, "int-029-e29-multi", "multi-carrier");
    const before = hashTree(w.stateDir);
    const { cliContext, stderr } = w.createContext();
    const outcome = await runCli(["intent-release", TASK], cliContext);
    assert.equal(outcome.exitCode, ExitCode.RUN_ABORTED, stderr.join("\n"));
    assert.match(stderr.join("\n"), /release refused|not a post-029 zero-carrier containment/);
    assert.equal(hashTree(w.stateDir), before);
  } finally {
    await w.dispose();
  }
});

test("e2e intent-release — a taskUuid matching several rows resolves to the NEWEST and prints it (C14.3.1)", async () => {
  const w = await world();
  try {
    await seedContained(w, "int-029-e29-old-0001");
    w.clock.advanceMs(60_000); // durable createdAt order decides the newest row
    const newest = await seedContained(w, "int-029-e29-new-0002");
    const { cliContext, stdout, stderr } = w.createContext();
    const outcome = await runCli(["intent-release", TASK, "--json"], cliContext);
    assert.equal(outcome.exitCode, ExitCode.SUCCESS, stderr.join("\n"));
    const doc = JSON.parse(stdout[0] ?? "{}") as Record<string, unknown>;
    assert.equal(doc["intentId"], newest.intentId, "the newest contained row wins");
  } finally {
    await w.dispose();
  }
});

test("e2e intent-release — two explicit invocations create DISTINCT keys, each granting one cycle (C12.3.3)", async () => {
  const w = await world();
  try {
    const row = await seedContained(w, "int-029-e29-twice");
    for (const line of [0, 1]) {
      const { cliContext, stderr } = w.createContext();
      const outcome = await runCli(["intent-release", TASK, "--json"], cliContext);
      assert.equal(outcome.exitCode, ExitCode.SUCCESS, `invocation ${line}: ${stderr.join("\n")}`);
    }
    const updated = await readCreateIntent(w.state, row.intentId);
    const keys = (updated?.trail ?? [])
      .filter((e) => "kind" in e && e.kind === "release-recorded")
      .map((e) => (e as { idempotencyKey: string }).idempotencyKey);
    assert.equal(keys.length, 2, "two recorded releases");
    assert.notEqual(keys[0], keys[1], "distinct explicit invocations ⇒ distinct keys");
    assert.equal(updated?.terminal, "contained-reambiguated", "the row remains contained between grants");
  } finally {
    await w.dispose();
  }
});

test("e2e intent-release — usage surface: malformed target and missing positional are exit 2", async () => {
  const w = await world();
  try {
    const before = hashTree(w.stateDir);
    const bad = w.createContext();
    const badOutcome = await runCli(["intent-release", "not-an-identifier"], bad.cliContext);
    assert.equal(badOutcome.exitCode, ExitCode.USAGE_ERROR);
    assert.match(bad.stderr.join("\n"), /intentId|taskUuid|Usage|expects/);

    const missing = w.createContext();
    const missingOutcome = await runCli(["intent-release"], missing.cliContext);
    assert.equal(missingOutcome.exitCode, ExitCode.USAGE_ERROR, "the positional is required at parse time");
    assert.equal(hashTree(w.stateDir), before, "usage failures write nothing");
  } finally {
    await w.dispose();
  }
});

// ───────────────────── 030 (T036) — widened operator surface for multi-carrier rows
// (contract C17.2.3; quickstart Scenario 4 `cli-intent-release` leg)

const MC_EVIDENCE = {
  class: "multi-carrier" as const,
  dispatchedTitle: "sync-demo: Contain the colliding ledger",
  collisionTitles: ["sync-demo: contain the colliding ledger"],
  carriers: [
    { issueId: "iss-acme-5", issueKey: "ACME-5", title: "sync-demo: Contain the colliding ledger" },
    { issueId: "iss-acme-6", issueKey: "ACME-6", title: "sync-demo: Contain the colliding ledger" },
  ],
  planRef: { taskUuid: TASK, file: "specs/sync-demo/tasks.md", line: 3 },
  containedAt: "2026-12-04T09:00:00.000Z",
  containedRunId: "run-030-seed",
};

/** Seed a 030-era evidence-bearing multi-carrier contained row (dispatch-leg shape:
 *  block WITH structured carriers, resolution permanently-contained, NO terminal). */
async function seedMcContained(w: CliWorld, intentId: string, carriers: boolean): Promise<CreateIntent> {
  await writeCreateIntentBeforeAttempt(w.state, {
    intentId,
    runId: "run-030-seed",
    taskUuid: TASK,
    targetTeamKey: "TEAM-A",
    targetProject: "proj-alpha",
  });
  await transitionCreateIntent(
    w.state,
    intentId,
    {
      status: "indeterminate",
      ambiguityClass: "multi-carrier",
      resolution: "permanently-contained",
      ambiguityCause: "create outcome indeterminate (2 carriers share the canonical identity — integrity diagnostic)",
    },
    { kind: "classified", cause: "record-time class multi-carrier" },
  );
  const block = carriers ? MC_EVIDENCE : { ...MC_EVIDENCE, carriers: undefined };
  return recordReAmbiguityObservation(w.state, intentId, {
    runId: "run-030-seed",
    observationKind: "seed-terminal",
    class: "multi-carrier",
    trigger: "guarded-redispatch-carrier-search",
    originalClass: "multi-carrier",
    countObservation: false,
    patch: {
      status: "indeterminate",
      ambiguityClass: "multi-carrier",
      resolution: "permanently-contained",
      ambiguityCause: "create outcome indeterminate (2 carriers share the canonical identity — integrity diagnostic)",
      containment: block,
    },
    transition: { kind: "contained", cause: "seed: multi-carrier containment recorded" },
  });
}

test("e2e intent-release 030 — evidence-bearing multi-carrier rows are ACCEPTED with the same one-cycle semantics (C17.2.3)", async () => {
  const w = await world();
  try {
    const row = await seedMcContained(w, "int-030-e29-mc-ok", true);
    const { cliContext, stdout, stderr } = w.createContext();
    const outcome = await runCli(["intent-release", TASK, "--reason", "single non-creating re-resolution", "--json"], cliContext);
    assert.equal(outcome.exitCode, ExitCode.SUCCESS, stderr.join("\n"));
    const doc = JSON.parse(stdout[0] ?? "{}") as Record<string, unknown>;
    assert.equal(doc["intentId"], row.intentId, "resolved intentId printed");
    assert.equal(typeof doc["releaseKey"], "string", "release key printed");
    assert.ok(String(doc["releaseKey"]).startsWith(`${row.intentId}|release|`), "same key shape as zero-carrier (C12.3.3 reused verbatim)");

    const updated = await readCreateIntent(w.state, row.intentId);
    const entry = (updated?.trail ?? []).find((e) => "kind" in e && e.kind === "release-recorded");
    assert.ok(entry !== undefined, "the release-recorded entry rides the same durable append");
    assert.equal((entry as { idempotencyKey: string }).idempotencyKey, String(doc["releaseKey"]));
    assert.equal(updated?.resolution, "permanently-contained", "the row STAYS contained until a gated apply honors the trigger (C14.3.3)");
    assert.equal(w.requests().length, 0, "ledger-only: ZERO tracker calls (C14.3.3)");
  } finally {
    await w.dispose();
  }
});

test("e2e intent-release 030 — evidence-LESS multi-carrier rows stay frozen: clean diagnostic, exit 5, ZERO writes (C17.6.3)", async () => {
  const w = await world();
  try {
    await seedMcContained(w, "int-030-e29-mc-nocarriers", false);
    const before = hashTree(w.stateDir);
    const { cliContext, stderr } = w.createContext();
    const outcome = await runCli(["intent-release", TASK], cliContext);
    assert.equal(outcome.exitCode, ExitCode.RUN_ABORTED, stderr.join("\n"));
    assert.match(stderr.join("\n"), /release refused|releasable/, "clean existing-style precondition diagnostic");
    assert.equal(hashTree(w.stateDir), before, "refusal writes NOTHING");
    assert.equal(w.requests().length, 0);
  } finally {
    await w.dispose();
  }
});
