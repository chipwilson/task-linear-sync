/**
 * Feature 029 (T007) — pure unit tests for CI condition (d) `contained-zero-carrier`
 * (C13.4.2; mirrors the ci-evaluate style): triggers iff ENABLED AND
 * `containments.byClass["zero-carrier"] > containedThreshold`; `counts` ALWAYS reports
 * condition (d) enabled or not; `triggered` gains (d) only when enabled (C13.4.4 —
 * consumers pinned to pre-029 settings parse (a)(b)(c) unchanged); a report WITHOUT
 * the `containments` projection never triggers; the (a)(b)(c) predicates are
 * byte-identical with and without the (d) inputs.
 */
import { test } from "node:test";
import assert from "node:assert/strict";

import { CONDITION_IDS, evaluateConditions } from "task-linear-sync/ci";

import type { ParsedReport, ReportEntryView } from "task-linear-sync/ci";

type CondSettings = Parameters<typeof evaluateConditions>[1];

function entry(over: Partial<ReportEntryView> = {}): ReportEntryView {
  return {
    issueId: "TLS-1",
    confidence: "high",
    reasons: [],
    changedFields: [],
    expectedMarkdownChanges: [],
    unresolvedConflict: false,
    ...over,
  };
}

function containedReport(n: number | undefined): ParsedReport {
  const base: ParsedReport = { planId: "a".repeat(64), path: "/fixture/report.json", entries: [entry()] };
  return n === undefined ? base : { ...base, containedZeroCarrier: n };
}

function condSettings(over: Partial<CondSettings> = {}): CondSettings {
  return {
    failOnUnmapped: true,
    unmappedThreshold: 0,
    failOnConflicts: true,
    failOnDrift: true,
    driftThreshold: 0,
    failOnContained: true,
    containedThreshold: 0,
    protectedBranches: ["main"],
    targetBranch: "main",
    ...over,
  };
}

// ── 029 T012 — condition (d) `contained-zero-carrier` (C13.4.2) ────────────────────

test("(d) contained-zero-carrier: counted ALWAYS; triggers when enabled and count EXCEEDS threshold", () => {
  const r = evaluateConditions(containedReport(2), condSettings());
  assert.equal(r.counts.containedZeroCarrier, 2, "count always reported (C13.4.2)");
  assert.deepEqual(r.triggered.at(-1), { condition: "contained-zero-carrier", count: 2 }, "(d) joins the stable order LAST");

  const at = evaluateConditions(containedReport(2), condSettings({ containedThreshold: 2 }));
  assert.equal(at.counts.containedZeroCarrier, 2);
  assert.deepEqual(
    at.triggered.filter((t) => t.condition === "contained-zero-carrier"),
    [],
    "at-threshold passes — the count must EXCEED the threshold",
  );

  const off = evaluateConditions(containedReport(3), condSettings({ failOnContained: false }));
  assert.equal(off.counts.containedZeroCarrier, 3, "disabled ⇒ still counted");
  assert.deepEqual(
    off.triggered.filter((t) => t.condition === "contained-zero-carrier"),
    [],
    "disabled ⇒ never triggered",
  );
});

test("(d) with no `containments` projection in the report ⇒ count 0, never triggered", () => {
  const r = evaluateConditions(containedReport(undefined), condSettings());
  assert.equal(r.counts.containedZeroCarrier, 0, "absent projection reads as zero (ABSENT-not-empty posture)");
  assert.ok(!r.triggered.some((t) => t.condition === "contained-zero-carrier"), "zero never triggers");
});

test("(d) stable order: (a)(b)(c)(d) — CONDITION_IDS and triggered agree", () => {
  // 030 amendment A (C18.3.1): (e) `contained-multi-carrier` joins the stable order
  // AFTER (d); 032 C4.1: (f) `accepted-create-loss` joins AFTER (e); (d)'s own decision
  // semantics are unchanged (FR-013).
  assert.deepEqual(CONDITION_IDS, [
    "unmapped-high-confidence",
    "unresolved-conflict-block",
    "spec-drift",
    "contained-zero-carrier",
    "contained-multi-carrier",
    "accepted-create-loss",
  ]);
  const all: ParsedReport = {
    planId: "a".repeat(64),
    path: "/fixture/report.json",
    entries: [
      entry({ confidence: "high", issueId: null }),
      entry({ unresolvedConflict: true }),
      entry({ issueId: "TLS-3", reasons: ["conflict:spec-changed"] }),
    ],
  };
  const r = evaluateConditions({ ...all, containedZeroCarrier: 1 }, condSettings());
  assert.deepEqual(
    r.triggered.map((t) => t.condition),
    ["unmapped-high-confidence", "unresolved-conflict-block", "spec-drift", "contained-zero-carrier"],
    "all four fire in stable order",
  );
});
