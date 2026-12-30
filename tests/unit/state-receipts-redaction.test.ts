/**
 * T028 [P] [US4] (feature 032) — receipt lifecycle honesty
 * (contracts/receipt-readback-resolution.md C1.1.4; data-model §8.5; research R2):
 *  - `failureDetail` rides the ledger ONLY screened — a transport error leaking a
 *    credential-shaped token is redacted before it lands on disk;
 *  - the receipt row's content is ids/keys/timestamps/dispatch coordinates ONLY —
 *    no credential surface, no free-form payload;
 *  - rows are NEVER deleted: repeated writer open/write/read cycles and attestation
 *    growth never shrink or remove the ledger (permanent retention).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

import type { GateRequest } from "task-linear-sync/gates";
import type { CreateIssueInput, LinearPort } from "task-linear-sync/ports";
import type { CreateReceipt } from "task-linear-sync/domain";

import { buildWorld, type EngineWorld } from "../helpers/engine-harness.js";
import { createSyncEngine } from "../../src/engine/create.js";
import { createStateStore, readReceipt, appendReceiptAttestation } from "task-linear-sync/state";
import { loadConfig } from "task-linear-sync/config";
import { FakeClock } from "../helpers/test-utils.js";

function gates(world: EngineWorld, lowConfidencePresent: boolean): GateRequest {
  return { applyFlag: true, confirmationKey: world.config.confirmationKey, acceptLowConfidence: lowConfidencePresent };
}

test("failureDetail is SCREENED on the way to disk — a leaked token never reaches the ledger", async () => {
  const w = await buildWorld("read-outage-readback");
  try {
    const base = w.port;
    const port: LinearPort = {
      ...base,
      async getIssue(id: string) {
        throw new Error(`transport failure for ${id} carrying SECRET42771 token`);
      },
    };
    const engine = createSyncEngine({ ...w.deps, port }, { keyProvider: w.keyProvider });
    const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    const result = await engine.applySyncPlan(plan, gates(w, plan.lowConfidencePresent));

    const files = readdirSync(w.state.paths.receipts).filter((f) => f.endsWith(".json"));
    assert.ok(files.length >= 1, "receipts landed");
    for (const f of files) {
      const raw = readFileSync(join(w.state.paths.receipts, f), "utf8");
      assert.ok(!raw.includes("SECRET42771"), "the raw file holds no credential material (C1.1.4)");
      const row = JSON.parse(raw) as CreateReceipt;
      const att = row.attestations.at(-1)!;
      assert.equal(att.outcome, "read-failed");
      assert.match(att.failureDetail ?? "", /\[REDACTED\]/, "the screened sentinel rides the detail");
    }
    void result;
  } finally {
    await w.dispose();
  }
});

test("the receipt row is coordinates-only — an exact, closed set of content keys", async () => {
  const w = await buildWorld("accepted-create-lost");
  try {
    const leaky = w.port;
    const port: LinearPort = {
      ...leaky,
      async createIssue(input: CreateIssueInput) {
        const v = await leaky.createIssue(input);
        // Even a description-carrying request must leave NOTHING free-form on the row.
        return v;
      },
    };
    const engine = createSyncEngine({ ...w.deps, port }, { keyProvider: w.keyProvider });
    const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    await engine.applySyncPlan(plan, gates(w, plan.lowConfidencePresent));

    const files = readdirSync(w.state.paths.receipts).filter((f) => f.endsWith(".json"));
    const row = JSON.parse(readFileSync(join(w.state.paths.receipts, files[0]!), "utf8")) as Record<string, unknown>;
    assert.deepEqual(
      Object.keys(row).sort(),
      [
        "attempt",
        "attestations",
        "createdAt",
        "intentId",
        "issueId",
        "issueKey",
        "planId",
        "requestedAt",
        "respondedAt",
        "runId",
        "schemaVersion",
        "serverObservedAt",
        "stepIndex",
        "targetProject",
        "targetTeamKey",
        "taskUuid",
        "updatedAt",
      ].sort(),
      "ids/keys/timestamps/coordinates ONLY — the row has no credential or content surface",
    );
    const text = JSON.stringify(row);
    for (const forbidden of ["description", "title", "token", "secret", "password", "authorization"]) {
      assert.ok(!text.toLowerCase().includes(forbidden), `no ${forbidden} surface on the row`);
    }
  } finally {
    await w.dispose();
  }
});

test("receipts are NEVER deleted — repeated fresh-store open/write/read cycles and attestation growth only accumulate", async () => {
  const w = await buildWorld("accepted-create-lost");
  try {
    const engine = createSyncEngine({ ...w.deps }, { keyProvider: w.keyProvider });
    const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    await engine.applySyncPlan(plan, gates(w, plan.lowConfidencePresent));
    const files = readdirSync(w.state.paths.receipts).filter((f) => f.endsWith(".json"));
    assert.equal(files.length, 1);
    const intentId = files[0]!.replace(/\.json$/, "");

    // Independent store opens against the SAME root (maintenance-shaped traversal):
    // the row is always still there, never shrunk, and appends only grow it.
    let previousCount = 0;
    for (let cycle = 0; cycle < 3; cycle += 1) {
      const reopened = createStateStore({
        repositoryRoot: w.repositoryRoot,
        config: loadConfig({ overrides: { stateDirectory: w.stateDir } }),
        clock: new FakeClock("2026-12-30T10:00:00.000Z"),
      });
      const row = await readReceipt(reopened, intentId);
      assert.ok(row, `cycle ${String(cycle)}: the row survives the open`);
      assert.ok(row.attestations.length >= previousCount, "attestation history never shrinks");
      previousCount = row.attestations.length;
      const grown = await appendReceiptAttestation(reopened, intentId, {
        runId: `inspect-${String(cycle)}`,
        trigger: "later-run-reread",
        outcome: "absent",
      });
      assert.equal(grown.attestations.length, previousCount + 1, "appends only grow the trail");
    }
    assert.equal(readdirSync(w.state.paths.receipts).filter((f) => f.endsWith(".json")).length, 1, "still exactly the one permanent row");
  } finally {
    await w.dispose();
  }
});
