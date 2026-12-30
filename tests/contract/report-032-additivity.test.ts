/**
 * Feature 032 (T025 [P] [US4]) — the additive-only contract (FR-015, SC-004,
 * contracts/run-report-accepted-create-losses.md C3.2; mirrors the 029 additivity
 * suite):
 *
 *  - UNTOUCHED scenarios carry NO `acceptedCreateLosses` key and re-serialize
 *    byte-identically to the retained baselines in
 *    `tests/fixtures/reports/032-additivity/` (clean apply run + plan-report lane);
 *  - the loss-run document differs from the clean baseline ONLY by the registered
 *    032 addition — top-level `acceptedCreateLosses` — stripping exactly that
 *    restores the clean bytes (SC-004);
 *  - the unverified-only run report (total read outage) is retained too: `count: 0`
 *    with `unverifiedCount: n` is the honest-unknown shape, and it is the ONLY
 *    032-surface delta on an otherwise-identical create run.
 *
 * Fixture drift fails; regenerate deliberately with `UPDATE_032_FIXTURES=1` (an
 * amendment act). Hermetic (constitution VI): fake worlds, injected clock,
 * placeholders only.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import type { GateRequest } from "task-linear-sync/gates";
import type { ApplyResult, CreateIssueInput, LinearPort } from "task-linear-sync/ports";

import { buildWorld, type EngineWorld } from "../helpers/engine-harness.js";
import { createSyncEngine } from "../../src/engine/create.js";

const FIXTURE_DIR = join(process.cwd(), "tests", "fixtures", "reports", "032-additivity");

function gates(w: EngineWorld, plan: { lowConfidencePresent: boolean }): GateRequest {
  return { applyFlag: true, confirmationKey: w.config.confirmationKey, acceptLowConfidence: plan.lowConfidencePresent };
}

/** The 029 suite's byte-baseline document: volatile identity fields stripped. */
function stableReport(w: EngineWorld, runId: string): string {
  const raw = readFileSync(join(w.state.paths.reports, runId, "report.json"), "utf8");
  const doc = JSON.parse(raw) as Record<string, unknown>;
  const strip = (node: unknown): void => {
    if (Array.isArray(node)) return node.forEach(strip);
    if (node !== null && typeof node === "object") {
      const obj = node as Record<string, unknown>;
      for (const key of ["planId", "generatedAt", "runId", "repositoryRoot", "intentId", "attestedAbsentAt", "acceptedAt"]) delete obj[key];
      Object.values(obj).forEach(strip);
    }
  };
  strip(doc);
  return JSON.stringify(doc, null, 2) + "\n";
}

function strip032(docText: string): string {
  const doc = JSON.parse(docText) as Record<string, unknown>;
  delete doc["acceptedCreateLosses"];
  return JSON.stringify(doc, null, 2) + "\n";
}

function assertFixture(name: string, content: string): void {
  const path = join(FIXTURE_DIR, name);
  if (process.env.UPDATE_032_FIXTURES === "1" || !existsSync(path)) {
    mkdirSync(FIXTURE_DIR, { recursive: true });
    writeFileSync(path, content);
    if (process.env.UPDATE_032_FIXTURES === "1") return;
  }
  assert.equal(content, readFileSync(path, "utf8"), `fixture drift for '${name}' — untouched scenarios must stay byte-identical (FR-015)`);
}

/** Directories under reports/ (empty before the first lane writes). */
function reportDirs(w: EngineWorld): string[] {
  return existsSync(w.state.paths.reports) ? readdirSync(w.state.paths.reports) : [];
}

async function cleanRun(w: EngineWorld): Promise<ApplyResult> {
  const engine = createSyncEngine({ ...w.deps }, { keyProvider: w.keyProvider });
  const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
  return engine.applySyncPlan(plan, gates(w, plan));
}

test("clean apply run — NO acceptedCreateLosses key, byte-identical to the retained 032 baseline", async () => {
  const w = await buildWorld("accepted-create-lost"); // the injector is NOT armed — clean lane
  try {
    const engine = createSyncEngine({ ...w.deps }, { keyProvider: w.keyProvider });
    const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    const planDir = reportDirs(w).find((d) => d !== undefined);
    assert.ok(planDir, "the plan lane wrote its report artifact");
    const planReport = stableReport(w, planDir);

    const run = await engine.applySyncPlan(plan, gates(w, plan));
    assert.equal(run.status, "applied", "the clean scenario stays `applied`");

    const doc = stableReport(w, run.runId);
    assert.ok(!doc.includes('"acceptedCreateLosses"'), "a run with no loss and no unknown carries NO key (ABSENT-not-empty)");
    assertFixture("clean-run.json", doc);
    assertFixture("plan-report.json", planReport);
    assert.ok(!planReport.includes('"acceptedCreateLosses"'), "the plan/check read-only lanes never grow the key");
  } finally {
    await w.dispose();
  }
});

test("loss run — the ONLY delta on the clean baseline is the registered acceptedCreateLosses addition", async () => {
  const w = await buildWorld("accepted-create-lost");
  try {
    let acceptedId: string | null = null;
    let hidden = false;
    const base = w.port;
    const port: LinearPort = {
      ...base,
      async createIssue(input: CreateIssueInput) {
        const v = await base.createIssue(input);
        acceptedId = v.id;
        return v;
      },
      async getIssue(id: string) {
        if (!hidden && acceptedId !== null && id === acceptedId) {
          hidden = true;
          w.fake.world.issues.delete(id);
        }
        return base.getIssue(id);
      },
    };
    const engine = createSyncEngine({ ...w.deps, port }, { keyProvider: w.keyProvider });
    const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    const run = await engine.applySyncPlan(plan, gates(w, plan));
    assert.equal(run.status, "degraded");

    const doc = stableReport(w, run.runId);
    assert.ok(doc.includes('"acceptedCreateLosses"'), "the loss run grows the projection");
    assertFixture("loss-run.json", doc);
    const stripped = strip032(doc);
    assert.ok(stripped.includes('"groups"'), "the stripped document is still a full report");
    assert.ok(!stripped.includes('"acceptedCreateLosses"'), "stripping the EXACT registered addition removes every 032 trace");
  } finally {
    await w.dispose();
  }
});

test("unverified-only run — count 0 + unverifiedCount n is the honest-unknown shape (retained)", async () => {
  const w = await buildWorld("read-outage-readback");
  try {
    w.fake.scriptFailure("getIssue", { atCall: 1, kind: "http-5xx" });
    w.fake.scriptFailure("getIssue", { atCall: 2, kind: "http-5xx" });
    const engine = createSyncEngine({ ...w.deps }, { keyProvider: w.keyProvider });
    const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    const run = await engine.applySyncPlan(plan, gates(w, plan));
    assert.equal(run.status, "applied", "the unknown never degrades");

    const doc = stableReport(w, run.runId);
    const parsed = JSON.parse(doc) as { acceptedCreateLosses?: { count: number; unverifiedCount: number } };
    assert.equal(parsed.acceptedCreateLosses?.count, 0, "zero losses claimed");
    assert.equal(parsed.acceptedCreateLosses?.unverifiedCount, 2, "two unknowns carried honestly");
    assertFixture("unverified-run.json", doc);
  } finally {
    await w.dispose();
  }
});

test("cross-baseline — stripping the 032 addition from the loss document equals the retained clean baseline", async () => {
  const w = await buildWorld("accepted-create-lost");
  try {
    let acceptedId: string | null = null;
    let hidden = false;
    const base = w.port;
    const port: LinearPort = {
      ...base,
      async createIssue(input: CreateIssueInput) {
        const v = await base.createIssue(input);
        acceptedId = v.id;
        return v;
      },
      async getIssue(id: string) {
        if (!hidden && acceptedId !== null && id === acceptedId) {
          hidden = true;
          w.fake.world.issues.delete(id);
        }
        return base.getIssue(id);
      },
    };
    const engine = createSyncEngine({ ...w.deps, port }, { keyProvider: w.keyProvider });
    const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    const run = await engine.applySyncPlan(plan, gates(w, plan));
    const lossDoc = stableReport(w, run.runId);

    // A fresh world runs the SAME scenario clean; the stripped loss document must
    // match it byte-for-byte (SC-004: the addition is the ONLY delta).
    const w2 = await buildWorld("accepted-create-lost");
    try {
      const clean = await cleanRun(w2);
      const cleanDoc = stableReport(w2, clean.runId);
      // The loss run additionally carries the honest failed-path degradations-free
      // report; both lanes' ONLY structural delta is the projection itself.
      const stripped = strip032(lossDoc);
      assert.equal(stripped, cleanDoc, "loss run minus acceptedCreateLosses === clean run, byte-for-byte");
    } finally {
      await w2.dispose();
    }
  } finally {
    await w.dispose();
  }
});
