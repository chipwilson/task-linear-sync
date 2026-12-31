/**
 * 036 T024 [P] [US2] — CLI surface pin (quickstart validation posture; FR-004/009;
 * contracts/suppressed-cell-plan-report.md C5.4 — plan AND run reports carry the same
 * ledger; exit posture untouched: an informational ledger never flips exits).
 *
 * Over the `speckit-header` cli world: `plan` exits SUCCESS, the plan artifacts contain
 * the Suppressed Containers section + JSON projection; `apply --plan --apply --confirm`
 * exits SUCCESS and its RUN artifacts carry the identical projection; only the three
 * task creates touch the port (zero-network fake — the header never transmits).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { ExitCode, runCli } from "../../src/cli/index.js";
import { buildCliWorld, type CliWorld } from "../helpers/cli-harness.js";
import { worldDir } from "../helpers/engine-harness.js";

interface SuppressedReport {
  suppressedContainers?: { containerKind: string; title: string; cleanupCandidate: boolean; issueId?: string }[];
}

function reportPaths(w: CliWorld, id: string): { json: string; md: string } {
  const dir = join(w.stateDir, "reports", id);
  return { json: join(dir, "report.json"), md: join(dir, "report.md") };
}

test("cli 036 — plan and apply artifacts carry the Suppressed Containers ledger; exits unchanged", async () => {
  const w: CliWorld = await buildCliWorld(worldDir("speckit-header"));
  try {
    const { cliContext: planCtx, stderr: planErr } = w.createContext();
    const planned = await runCli(["plan", w.repositoryRoot], planCtx);
    assert.equal(planned.exitCode, ExitCode.SUCCESS, planErr.join("\n"));

    const plans = readdirSync(join(w.stateDir, "plans"));
    assert.equal(plans.length, 1, "one stored plan");
    const planId = plans[0]!.replace(/\.json$/, "");

    const reportDirs = readdirSync(join(w.stateDir, "reports"));
    assert.equal(reportDirs.length, 1, "the plan artifacts live in the single reports/ directory");
    const planPaths = reportPaths(w, reportDirs[0]!);
    const planJson = JSON.parse(readFileSync(planPaths.json, "utf8")) as SuppressedReport;
    assert.ok(planJson.suppressedContainers, "the plan report carries the ledger");
    assert.equal(planJson.suppressedContainers!.length, 1);
    assert.equal(planJson.suppressedContainers![0].containerKind, "document-header");
    assert.equal(planJson.suppressedContainers![0].cleanupCandidate, false, "no pre-existing issue ⇒ no cleanup candidate");
    assert.match(readFileSync(planPaths.md, "utf8"), /## Suppressed Containers/);

    const { cliContext: applyCtx, stderr: applyErr } = w.createContext();
    const applied = await runCli(
      ["bootstrap", w.repositoryRoot, "--plan", planId, "--apply", "--confirm", w.config.confirmationKey, "--accept-low-confidence"],
      applyCtx,
    );
    assert.equal(applied.exitCode, ExitCode.SUCCESS, `the ledger changes no exit semantics — ${applyErr.join("\n")}`);

    const runs = readdirSync(join(w.stateDir, "reports")).filter((d) => !reportDirs.includes(d));
    assert.equal(runs.length, 1, "the apply run added exactly one reports/ directory");
    const runPaths = reportPaths(w, runs[0]!);
    const runJson = JSON.parse(readFileSync(runPaths.json, "utf8")) as SuppressedReport;
    assert.deepEqual(
      runJson.suppressedContainers?.map((r) => [r.containerKind, r.cleanupCandidate]),
      [["document-header", false]],
      "C5.4: the run report rebuilds the identical projection",
    );
    assert.match(readFileSync(runPaths.md, "utf8"), /## Suppressed Containers/);

    assert.equal(w.fake.world.issues.size, 3, "only the three task issues exist — the header never became one");
  } finally {
    await w.dispose();
  }
});
