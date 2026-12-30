/**
 * Feature 030 (T030 [US3]) — pure unit tests for CI condition (e)
 * `contained-multi-carrier` (C18.3; mirrors `ci-contained-condition.test.ts`):
 * triggers iff ENABLED AND `containments.byClass["multi-carrier"] >
 * containedMultiThreshold` (default 0); `counts` ALWAYS reports it; `triggered` gains
 * (e) only when enabled — pinned pre-030 settings (a)(b)(c)(d) consumers parse
 * unchanged and condition (d)'s decisions/payload stay BYTE-STABLE (C18.3.1/C18.3.3);
 * settings parse `fail-on-contained-multi` / `TLS_CI_FAIL_ON_CONTAINED_MULTI`
 * (default TRUE) and `contained-multi-threshold` / `TLS_CI_CONTAINED_MULTI_THRESHOLD`
 * (default 0) via the standard deep-merge pattern.
 */
import { test } from "node:test";
import assert from "node:assert/strict";

import { CONDITION_IDS, evaluateConditions, resolveSettings } from "task-linear-sync/ci";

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

function multiReport(n: number | undefined): ParsedReport {
  const base: ParsedReport = { planId: "a".repeat(64), path: "/fixture/report.json", entries: [entry()] };
  return n === undefined ? base : { ...base, containedMultiCarrier: n };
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

// ── (e) `contained-multi-carrier` — pure evaluation (C18.3.1) ─────────────────────

test("(e) contained-multi-carrier: counted ALWAYS; triggers when enabled and count EXCEEDS threshold", () => {
  const r = evaluateConditions(multiReport(2), condSettings());
  assert.equal(r.counts.containedMultiCarrier, 2, "count always reported");
  assert.deepEqual(r.triggered.at(-1), { condition: "contained-multi-carrier", count: 2 }, "(e) joins the stable order after (d)");

  const at = evaluateConditions(multiReport(2), condSettings({ containedMultiThreshold: 2 }));
  assert.equal(at.counts.containedMultiCarrier, 2);
  assert.deepEqual(
    at.triggered.filter((t) => t.condition === "contained-multi-carrier"),
    [],
    "at-threshold passes — the count must EXCEED the threshold",
  );

  const off = evaluateConditions(multiReport(3), condSettings({ failOnContainedMulti: false }));
  assert.equal(off.counts.containedMultiCarrier, 3, "disabled ⇒ still counted");
  assert.deepEqual(
    off.triggered.filter((t) => t.condition === "contained-multi-carrier"),
    [],
    "explicit opt-out silences (e) (C18.3.2)",
  );
});

test("(e) with no `containments` projection (or no multi-carrier rows) ⇒ count 0, never triggered", () => {
  const absent = evaluateConditions(multiReport(undefined), condSettings());
  assert.equal(absent.counts.containedMultiCarrier, 0, "absent projection reads as zero (ABSENT-not-empty posture)");
  assert.ok(!absent.triggered.some((t) => t.condition === "contained-multi-carrier"));
  const zero = evaluateConditions(multiReport(0), condSettings());
  assert.ok(!zero.triggered.some((t) => t.condition === "contained-multi-carrier"), "zero never triggers");
});

test("(e) is PURELY multi-carrier-scoped: zero-carrier counts never fire it, multi counts never fire (d)", () => {
  const zeroOnly: ParsedReport = {
    planId: "a".repeat(64),
    path: "/fixture/report.json",
    entries: [entry()],
    containedZeroCarrier: 4,
  };
  const r1 = evaluateConditions(zeroOnly, condSettings());
  assert.equal(r1.counts.containedMultiCarrier, 0, "(d)'s rows never leak into (e) (C18.3.1)");
  assert.ok(!r1.triggered.some((t) => t.condition === "contained-multi-carrier"));

  const multiOnly = multiReport(1);
  const r2 = evaluateConditions(multiOnly, condSettings());
  assert.equal(r2.counts.containedZeroCarrier, 0, "(e)'s rows never leak into (d) — (d) keeps its exact zero-carrier scope (FR-013)");
  assert.ok(!r2.triggered.some((t) => t.condition === "contained-zero-carrier"));
});

test("(d) payload BYTE-STABLE on existing lanes: legacy settings objects and (d) decisions unchanged (C18.3.3)", () => {
  // A pre-030 settings object (no (e) keys at all) over a (d)-only report: the exact
  // 029-era decision payload.
  const legacy = evaluateConditions({ ...multiReport(undefined), containedZeroCarrier: 3 }, condSettings());
  assert.deepEqual(
    legacy.triggered.filter((t) => t.condition === "contained-zero-carrier"),
    [{ condition: "contained-zero-carrier", count: 3 }],
    "(d) fires exactly as before",
  );
  assert.equal(legacy.counts.containedZeroCarrier, 3);
  // Adding multi-carrier data does not perturb (d)'s entry (additive-only).
  const both = evaluateConditions({ ...multiReport(undefined), containedZeroCarrier: 3, containedMultiCarrier: 5 }, condSettings());
  assert.deepEqual(
    both.triggered.filter((t) => t.condition === "contained-zero-carrier"),
    [{ condition: "contained-zero-carrier", count: 3 }],
    "(d) entry byte-stable regardless of (e) data",
  );
});

test("(e) stable order: (a)(b)(c)(d)(e)(f) — CONDITION_IDS and triggered agree", () => {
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
  const r = evaluateConditions({ ...all, containedZeroCarrier: 1, containedMultiCarrier: 1 }, condSettings());
  assert.deepEqual(
    r.triggered.map((t) => t.condition),
    ["unmapped-high-confidence", "unresolved-conflict-block", "spec-drift", "contained-zero-carrier", "contained-multi-carrier"],
    "all five fire in stable order — (e) joins AFTER (d) (C18.3.1)",
  );
});

// ── settings parse (C18.3.2 — standard deep-merge, zero organization literals) ─────

test("(e) settings: fail-on-contained-multi defaults TRUE; contained-multi-threshold defaults 0", () => {
  const s = resolveSettings({ cwd: "/" });
  assert.equal(s.failOnContainedMulti, true, "omission must gate (same default posture as (d))");
  assert.equal(s.containedMultiThreshold, 0);
});

test("(e) settings: booleans + non-negative int thresholds; explicit opt-out honored", () => {
  assert.equal(resolveSettings({ cwd: "/", flags: { "fail-on-contained-multi": "false" } }).failOnContainedMulti, false);
  assert.equal(resolveSettings({ cwd: "/", flags: { "fail-on-contained-multi": "0" } }).failOnContainedMulti, false);
  assert.equal(resolveSettings({ cwd: "/", flags: { "fail-on-contained-multi": "true" } }).failOnContainedMulti, true);
  assert.equal(resolveSettings({ cwd: "/", flags: { "contained-multi-threshold": "3" } }).containedMultiThreshold, 3);
  assert.throws(
    () => resolveSettings({ cwd: "/", flags: { "fail-on-contained-multi": "yes" } }),
    (err: unknown) => {
      const problems = (err as { problems?: string[] }).problems ?? [];
      return problems.some((p) => /^settings\.fail-on-contained-multi: not a boolean/.test(p));
    },
  );
  assert.throws(
    () => resolveSettings({ cwd: "/", flags: { "contained-multi-threshold": "-1" } }),
    (err: unknown) => {
      const problems = (err as { problems?: string[] }).problems ?? [];
      return problems.some((p) => /settings\.contained-multi-threshold/.test(p));
    },
  );
});

test("(e) settings: TLS_CI_FAIL_ON_CONTAINED_MULTI / TLS_CI_CONTAINED_MULTI_THRESHOLD env fallback; flags win", () => {
  assert.equal(
    resolveSettings({ cwd: "/", env: { TLS_CI_FAIL_ON_CONTAINED_MULTI: "false", TLS_CI_CONTAINED_MULTI_THRESHOLD: "4" } }).failOnContainedMulti,
    false,
  );
  assert.equal(
    resolveSettings({ cwd: "/", env: { TLS_CI_FAIL_ON_CONTAINED_MULTI: "false", TLS_CI_CONTAINED_MULTI_THRESHOLD: "4" } }).containedMultiThreshold,
    4,
  );
  assert.equal(
    resolveSettings({
      cwd: "/",
      env: { TLS_CI_FAIL_ON_CONTAINED_MULTI: "false" },
      flags: { "fail-on-contained-multi": "true" },
    }).failOnContainedMulti,
    true,
    "flags > env > defaults (standard deep-merge precedence)",
  );
});
