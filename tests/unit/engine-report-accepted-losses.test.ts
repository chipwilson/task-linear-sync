/**
 * T023 [P] [US3] (feature 032) — report assembly units (contracts/
 * run-report-accepted-create-losses.md C3.1/C3.3): the additive `acceptedCreateLosses`
 * key is ABSENT (never an empty object) when the lane passes no projection — covering
 * the read-only plan/check posture — a `count: 0` + `unverifiedCount: n` projection is
 * legal, `unverifiedCount` never inflates `count` or the entries, and the projection
 * rides the assembled report verbatim (the engine owns derivation, report.ts owns
 * assembly).
 */
import { test } from "node:test";
import assert from "node:assert/strict";

import { buildPlanReportJson } from "../../src/engine/report.js";
import type { AcceptedCreateLosses } from "../../src/engine/report.js";
import { derivePlanId } from "task-linear-sync/domain";
import type { Plan, PlanTaskEntry } from "task-linear-sync/domain";
import { sha256Hex } from "../helpers/engine-harness.js";

function makeEntry(taskUuid: string): PlanTaskEntry {
  return {
    taskUuid,
    decision: "create",
    frameworkId: "generic",
    featureName: "032-demo",
    filePath: "specs/032-demo/tasks.md",
    confidence: "high",
    score: 100,
    margin: 30,
    reasons: [],
    alternatives: [],
    changedFields: [],
    descriptionContentHash: sha256Hex("body"),
    expectedMarkdownChanges: [],
    lowConfidenceGateStatus: "passed",
    unresolvedConflict: false,
    routing: { teamKey: "acme", project: "proj-alpha", defaulted: true },
    match: undefined,
  } as PlanTaskEntry;
}

function makePlan(): Plan {
  const withoutId = {
    generatedAt: "2026-12-30T00:00:00.000Z",
    repositoryRoot: "/fixture/repo-032",
    guards: { fileHashes: { "specs/032-demo/tasks.md": sha256Hex("file") }, headCommit: null },
    lowConfidencePresent: false,
    entries: [makeEntry("0a0b0c0d-0000-4000-8000-000000000032")],
    unmappedIssues: [],
  };
  return { planId: derivePlanId(withoutId), ...withoutId };
}

test("projection ABSENT (no empty object) when the lane passes nothing — the read-only posture", () => {
  const report = buildPlanReportJson(makePlan()) as unknown as Record<string, unknown>;
  assert.ok(!("acceptedCreateLosses" in report), "plan/check surfaces carry no key at all");
  const alsoWithout = buildPlanReportJson(makePlan(), { degradations: undefined }) as unknown as Record<string, unknown>;
  assert.ok(!("acceptedCreateLosses" in alsoWithout), "explicit undefined stays ABSENT");
});

test("`count: 0` + `unverifiedCount: n` is a LEGAL present shape — the unknown lane is reportable", () => {
  const projection: AcceptedCreateLosses = { count: 0, unverifiedCount: 2, entries: [] };
  const report = buildPlanReportJson(makePlan(), { acceptedCreateLosses: projection }) as {
    acceptedCreateLosses?: AcceptedCreateLosses;
  };
  assert.ok(report.acceptedCreateLosses, "the key rides when the lane passes a projection");
  assert.equal(report.acceptedCreateLosses!.count, 0);
  assert.equal(report.acceptedCreateLosses!.unverifiedCount, 2, "the unknown rides WITHOUT becoming loss");
  assert.deepEqual(report.acceptedCreateLosses!.entries, [], "zero losses ⇒ zero entries (the pairing rule holds)");
});

test("`unverifiedCount` never inflates `count` and never enters `entries`", () => {
  const projection: AcceptedCreateLosses = {
    count: 1,
    unverifiedCount: 3,
    entries: [
      {
        intentId: "int-a",
        taskUuid: "0a0b0c0d-0000-4000-8000-000000000032",
        stepIndex: 0,
        attempt: 1,
        acceptedAt: "2026-12-30T10:00:01.000Z",
        attestedAbsentAt: ["2026-12-30T10:00:02.000Z"],
      },
    ],
  };
  const report = buildPlanReportJson(makePlan(), { acceptedCreateLosses: projection }) as {
    acceptedCreateLosses?: AcceptedCreateLosses;
  };
  assert.equal(report.acceptedCreateLosses!.entries.length, 1, "entries mirror the LOSS pairings only");
  assert.equal(report.acceptedCreateLosses!.count, report.acceptedCreateLosses!.entries.length, "count === entries.length (C3.1)");
  assert.notEqual(report.acceptedCreateLosses!.count, report.acceptedCreateLosses!.count + report.acceptedCreateLosses!.unverifiedCount);
});

test("the projection rides VERBATIM — assembly never mutates evidence", () => {
  const projection: AcceptedCreateLosses = {
    count: 1,
    unverifiedCount: 0,
    entries: [
      {
        intentId: "int-b",
        taskUuid: "0a0b0c0d-0000-4000-8000-000000000032",
        issueId: "issue-x",
        issueKey: "ACME-9",
        stepIndex: 4,
        attempt: 2,
        acceptedAt: "2026-12-30T10:00:01.000Z",
        attestedAbsentAt: ["2026-12-30T10:00:02.000Z", "2026-12-31T10:00:02.000Z"],
      },
    ],
  };
  const report = buildPlanReportJson(makePlan(), { acceptedCreateLosses: projection }) as {
    acceptedCreateLosses?: AcceptedCreateLosses;
  };
  assert.deepEqual(report.acceptedCreateLosses, projection, "the engine's evidence reaches the report untouched");
});

// ── 032 amendment C3.7 — the duplicateCarriers breakdown rides VERBATIM ─────────────

test("032 C3.7: the breakdown rides VERBATIM — assembly adds nothing to count/entries (C3.7.5: no degradation, no re-counting)", () => {
  const breakdown = {
    count: 2,
    receiptedCount: 1,
    entries: [
      {
        taskUuid: "0a0b0c0d-0000-4000-8000-000000000032",
        carriers: [
          { issueId: "issue-x", issueKey: "ACME-9", title: "Demo carrier", receipted: true },
          { issueKey: "ACME-10", title: "Demo carrier", receipted: false },
        ],
      },
    ],
  } as const;
  const projection: AcceptedCreateLosses = {
    count: 1,
    unverifiedCount: 0,
    entries: [
      {
        intentId: "int-c",
        taskUuid: "0a0b0c0d-0000-4000-8000-000000000032",
        stepIndex: 0,
        attempt: 1,
        acceptedAt: "2026-12-30T10:00:01.000Z",
        attestedAbsentAt: ["2026-12-30T10:00:02.000Z"],
      },
    ],
    duplicateCarriers: breakdown,
  };
  const report = buildPlanReportJson(makePlan(), { acceptedCreateLosses: projection }) as {
    acceptedCreateLosses?: AcceptedCreateLosses;
  };
  assert.equal(report.acceptedCreateLosses!.count, 1, "receipted duplicates never inflate the LOSS count");
  assert.equal(report.acceptedCreateLosses!.entries.length, 1, "entries stay the loss pairings only");
  assert.deepEqual(report.acceptedCreateLosses!.duplicateCarriers, breakdown, "the breakdown is the observation's mirror, byte-verbatim");
});

test("032 C3.7/R13: a breakdown-only projection ({count 0, unverifiedCount 0, entries [], duplicateCarriers}) is a LEGAL present shape", () => {
  const projection: AcceptedCreateLosses = {
    count: 0,
    unverifiedCount: 0,
    entries: [],
    duplicateCarriers: {
      count: 2,
      receiptedCount: 0,
      entries: [
        {
          taskUuid: "0a0b0c0d-0000-4000-8000-000000000032",
          carriers: [
            { issueKey: "ACME-11", title: "Imported carrier", receipted: false },
            { issueKey: "ACME-12", title: "Imported carrier", receipted: false },
          ],
        },
      ],
    },
  };
  const report = buildPlanReportJson(makePlan(), { acceptedCreateLosses: projection }) as {
    acceptedCreateLosses?: AcceptedCreateLosses;
  };
  assert.equal(report.acceptedCreateLosses!.duplicateCarriers?.receiptedCount, 0, "external-only observations report honestly");
  assert.deepEqual(report.acceptedCreateLosses!.entries, [], "no loss pairing is claimed for a containment-only observation");
});
