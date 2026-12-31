/**
 * T023 — integration: `runEnforcement` artifact-direct over the fixture corpus
 * (SC-001; quickstart Scenarios 1–3). 0 FN / 0 FP at defaults, toggle matrix,
 * thresholds, outputs map, artifact-error taxonomy, branch-classification env.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  CiArtifactError,
  resolveSettings,
  runEnforcement,
} from "task-linear-sync/ci";

import type { EnforcementDeps, EnforcementOutcome, EnforcementSettings } from "task-linear-sync/ci";
import type { SecurityScreener } from "task-linear-sync/ports";

import { copyFixtureReport } from "../helpers/ci-harness.js";
import { attachEngine, buildWorld } from "../helpers/engine-harness.js";
import { buildPlanReportJson } from "../../src/engine/report.js";
import { createSyncEngine } from "../../src/engine/create.js";
import { makeScreener } from "../helpers/test-utils.js";

function deps(log: string[][] = []): EnforcementDeps {
  return {
    screener: makeScreener() as unknown as SecurityScreener,
    env: {},
    log: (line, stream) => log.push([stream, line]),
  };
}

function settingsFor(reportPath: string, extra: Record<string, string> = {}): EnforcementSettings {
  return resolveSettings({ cwd: reportPath ? reportPath.replace(/\/[^/]+$/, "/") : "/", flags: { report: reportPath, ...extra } });
}

async function withCorpus<T>(fn: (dir: string) => Promise<T>): Promise<T> {
  const dir = mkdtempSync(join(tmpdir(), "tls-013-enf-"));
  try {
    return await fn(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const PASS_RE = /^task-linear-sync enforcement passed \(unmapped-high-confidence: \d+, unresolved-conflict-block: \d+, spec-drift: \d+, contained-zero-carrier: \d+, contained-multi-carrier: \d+, accepted-create-loss: \d+\)$/;
const FAIL_RE = /^task-linear-sync enforcement failed — /;
const WARNING = "task-linear-sync enforcement warning: unresolved-conflict-block protection skipped — branch context unresolved";

test("defaults fail EXACTLY the violating fixtures and pass all clean ones (0 FN / 0 FP)", async () => {
  await withCorpus(async (dir) => {
    const expectations: Record<string, { status: "pass" | "fail"; a: number; b: number; c: number; d?: number; f?: number }> = {
      "clean.json": { status: "pass", a: 0, b: 0, c: 0 },
      "violates-all-three.json": { status: "fail", a: 1, b: 2, c: 3 },
      "conflict-blocks.json": { status: "pass", a: 0, b: 2, c: 0 },
      "drift-spec-changed.json": { status: "fail", a: 0, b: 0, c: 2 },
      "drift-boundaries.json": { status: "fail", a: 1, b: 0, c: 1 },
      "high-band-null-issue.json": { status: "fail", a: 1, b: 0, c: 0 },
      "unmatched-not-high.json": { status: "pass", a: 0, b: 0, c: 0 },
      // 029 T012: condition (d) — contained zero-carrier rows gate by default.
      "contained-zero-carrier.json": { status: "fail", a: 0, b: 0, c: 0, d: 1 },
      // 032 T017-lineage: condition (f) — accepted-create loss rows gate by default.
      "accepted-create-loss.json": { status: "fail", a: 0, b: 0, c: 0, f: 1 },
    };
    for (const [name, exp] of Object.entries(expectations)) {
      const path = copyFixtureReport(name, dir);
      const log: string[][] = [];
      const outcome = await runEnforcement(settingsFor(path), deps(log));
      assert.equal(outcome.status, exp.status, name);
      assert.deepEqual(
        outcome.evaluation.counts,
        {
          unmappedHighConfidence: exp.a,
          unresolvedConflictBlocks: exp.b,
          specDrift: exp.c,
          containedZeroCarrier: (exp as { d?: number }).d ?? 0,
          containedMultiCarrier: 0,
          acceptedCreateLoss: (exp as { f?: number }).f ?? 0,
        },
        name,
      );
      const emitted = log.map(([, line]) => line);
      if (exp.status === "pass") {
        assert.match(emitted[0] ?? "", PASS_RE, name);
      } else {
        assert.match(emitted[0] ?? "", FAIL_RE, name);
      }
    }
  });
});

test("pass emits the screened pass line on stdout; fail emits the fail line on stderr", async () => {
  await withCorpus(async (dir) => {
    const passLog: string[][] = [];
    const pass = await runEnforcement(settingsFor(copyFixtureReport("clean.json", dir)), deps(passLog));
    assert.equal(passLog[0]?.[0], "stdout");
    assert.match(passLog[0]?.[1] ?? "", PASS_RE);
    assert.equal(pass.summaryLine, passLog[0]?.[1]);

    const failLog: string[][] = [];
    const fail = await runEnforcement(settingsFor(copyFixtureReport("violates-all-three.json", dir)), deps(failLog));
    const failLine = failLog.find(([stream]) => stream === "stderr");
    assert.equal(failLine?.[0], "stderr");
    assert.equal(
      failLine?.[1],
      "task-linear-sync enforcement failed — unmapped-high-confidence: 1; spec-drift: 3",
      "(b) is enabled but untargeted at defaults — skipped, not triggered",
    );
    assert.equal(fail.summaryLine, failLine?.[1]);
  });
});

test("branch classification: PR-shaped context fires (b); push-shaped passes with protectionSkipped warning", async () => {
  await withCorpus(async (dir) => {
    const path = copyFixtureReport("conflict-blocks.json", dir);

    const prLog: string[][] = [];
    const pr = await runEnforcement(
      settingsFor(path, { "protected-branches": "main", branch: "main" }),
      deps(prLog),
    );
    assert.equal(pr.status, "fail");
    assert.deepEqual(pr.evaluation.triggered, [{ condition: "unresolved-conflict-block", count: 2 }]);
    assert.equal(
      pr.summaryLine,
      "task-linear-sync enforcement failed — unresolved-conflict-block: 2",
    );

    const pushLog: string[][] = [];
    const push = await runEnforcement(settingsFor(path), deps(pushLog));
    assert.equal(push.status, "pass");
    assert.equal(push.evaluation.protectionSkipped, true);
    assert.equal(push.evaluation.counts.unresolvedConflictBlocks, 2);
    assert.ok(pushLog.some(([, line]) => line === WARNING), pushLog.map((l) => l[1]).join("\n"));

    // settings resolved from PR-shaped GITHUB_* env carry the same classification.
    const envSettings = resolveSettings({
      cwd: dir,
      flags: { report: path },
      env: { GITHUB_BASE_REF: "main", GITHUB_EVENT_NAME: "pull_request" },
    });
    const viaEnv = await runEnforcement(envSettings, deps());
    assert.equal(viaEnv.status, "fail", "GITHUB_BASE_REF alone protects the target");
  });
});

test("all toggles off: pass despite full-signal fixture, counts still reported", async () => {
  await withCorpus(async (dir) => {
    const path = copyFixtureReport("violates-all-three.json", dir);
    const outcome = await runEnforcement(
      settingsFor(path, {
        "fail-on-unmapped": "false",
        "fail-on-conflicts": "0",
        "fail-on-drift": "false",
        "protected-branches": "main",
        branch: "main",
      }),
      deps(),
    );
    assert.equal(outcome.status, "pass");
    assert.deepEqual(outcome.evaluation.counts, { unmappedHighConfidence: 1, unresolvedConflictBlocks: 2, specDrift: 3, containedZeroCarrier: 0, containedMultiCarrier: 0, acceptedCreateLoss: 0 });
    assert.deepEqual(outcome.evaluation.triggered, []);
  });
});

test("thresholds via settings: at-threshold passes, exceeding fails", async () => {
  await withCorpus(async (dir) => {
    const path = copyFixtureReport("drift-boundaries.json", dir);
    const at = await runEnforcement(
      settingsFor(path, { "unmapped-threshold": "1", "drift-threshold": "1" }),
      deps(),
    );
    assert.equal(at.status, "pass");
    const above = await runEnforcement(settingsFor(path), deps());
    assert.equal(above.status, "fail");
    assert.deepEqual(above.evaluation.triggered, [
      { condition: "unmapped-high-confidence", count: 1 },
      { condition: "spec-drift", count: 1 },
    ]);
  });
});

test("outcome.outputs carries the six action.md outputs", async () => {
  await withCorpus(async (dir) => {
    const path = copyFixtureReport("violates-all-three.json", dir);
    const outcome: EnforcementOutcome = await runEnforcement(settingsFor(path), deps());
    assert.deepEqual(Object.keys(outcome.outputs).sort(), [
      "conflict-count",
      "drift-count",
      "report-json",
      "status",
      "summary",
      "unmapped-count",
    ]);
    assert.equal(outcome.outputs["status"], "fail");
    assert.equal(outcome.outputs["unmapped-count"], "1");
    assert.equal(outcome.outputs["conflict-count"], "2");
    assert.equal(outcome.outputs["drift-count"], "3");
    assert.equal(outcome.outputs["summary"], outcome.summaryLine);
    assert.equal(outcome.outputs["report-json"], path);
    assert.equal(outcome.reportJsonPath, path);
    assert.equal(outcome.planId, "b".repeat(64));
  });
});

test("malformed / not-report / missing artifacts THROW CiArtifactError naming the artifact (never a pass)", async () => {
  await withCorpus(async (dir) => {
    for (const name of ["malformed.json", "not-report.json"]) {
      const path = copyFixtureReport(name, dir);
      await assert.rejects(
        () => runEnforcement(settingsFor(path), deps()),
        (err: unknown) => {
          assert.ok(err instanceof CiArtifactError);
          assert.ok(err.message.includes(path), err.message);
          return true;
        },
        name,
      );
    }
    const missing = join(dir, "absent-report.json");
    await assert.rejects(
      () => runEnforcement(settingsFor(missing), deps()),
      (err: unknown) => err instanceof CiArtifactError && err.message.includes(missing),
    );
  });
});

test("artifact-direct mode spawns nothing: no cliInvoker in deps is sufficient", async () => {
  await withCorpus(async (dir) => {
    const outcome = await runEnforcement(
      settingsFor(copyFixtureReport("high-band-null-issue.json", dir)),
      { screener: makeScreener() as unknown as SecurityScreener, env: {}, log: () => undefined },
    );
    assert.equal(outcome.status, "fail");
  });
});

test("deterministic: identical settings + bytes ⇒ identical outcomes", async () => {
  await withCorpus(async (dir) => {
    const path = copyFixtureReport("violates-all-three.json", dir);
    const first = await runEnforcement(settingsFor(path), deps());
    const second = await runEnforcement(settingsFor(path), deps());
    assert.deepEqual(second, first);
  });
});

// ── 029 T012/T013 — condition (d) end-to-end through runEnforcement (C13.4.2/C13.4.3) ──

test("029 (d): contained fixture fails at defaults; explicit opt-out passes; threshold is strict-exceed", async () => {
  await withCorpus(async (dir) => {
    const path = copyFixtureReport("contained-zero-carrier.json", dir);

    const defLog: string[][] = [];
    const def = await runEnforcement(settingsFor(path), deps(defLog));
    assert.equal(def.status, "fail", "failOnContained defaults TRUE — contained rows gate by default (D7)");
    assert.deepEqual(def.evaluation.triggered, [{ condition: "contained-zero-carrier", count: 1 }]);
    assert.equal(def.summaryLine, "task-linear-sync enforcement failed — contained-zero-carrier: 1");

    // Explicit opt-out: the pass line still REPORTS the count (C13.4.2 — counts ALWAYS).
    const off = await runEnforcement(settingsFor(path, { "fail-on-contained": "false" }), deps());
    assert.equal(off.status, "pass", "documented explicit opt-out (C13.4.3)");
    assert.equal(off.evaluation.counts.containedZeroCarrier, 1, "disabled ⇒ still counted");

    // Threshold is strict-exceed: at-threshold passes.
    const at = await runEnforcement(settingsFor(path, { "contained-threshold": "1" }), deps());
    assert.equal(at.status, "pass", "count must EXCEED containedThreshold");
    const over = await runEnforcement(settingsFor(path, { "contained-threshold": "0" }), deps());
    assert.equal(over.status, "fail");
  });
});

// ── 037 T015 — inherited-surface pin (research R9; spec FR-009): a plan report carrying
// OpenSpec suppressed containers enforces CLEAN — suppressed cells arm no condition and
// the ledger is informational only (036 posture extended to the open-spec lane). ──────

test("037: an open-spec report with suppressed containers enforces CLEAN — suppression arms nothing", async () => {
  await withCorpus(async (dir) => {
    const w = await buildWorld("openspec-heading-less");
    try {
      const engine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
      const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
      await engine.applySyncPlan(plan, {
        applyFlag: true,
        confirmationKey: w.config.confirmationKey,
        acceptLowConfidence: plan.lowConfidencePresent,
      });
      // Steady-state report: replan after apply — converged board, ledger still listed.
      const plan2 = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
      const reportPath = join(dir, "openspec-suppressed.json");
      writeFileSync(reportPath, JSON.stringify(buildPlanReportJson(plan2)), "utf8");

      const log: string[][] = [];
      const outcome = await runEnforcement(settingsFor(reportPath), deps(log));
      assert.equal(outcome.status, "pass", `suppression alone never flips enforcement: ${JSON.stringify(log)}`);
      assert.deepEqual(outcome.evaluation.counts, {
        unmappedHighConfidence: 0,
        unresolvedConflictBlocks: 0,
        specDrift: 0,
        containedZeroCarrier: 0,
        containedMultiCarrier: 0,
        acceptedCreateLoss: 0,
      });
      const text = JSON.stringify(JSON.parse(readFileSync(reportPath, "utf8")));
      assert.ok(text.includes("suppressed-container"), "the report genuinely carries the suppressed cells");
      assert.ok(text.includes("add-tool-command-surface-capabilities: Tasks"), "and the suppressed open-spec container");
    } finally {
      await w.dispose();
    }
  });
});
