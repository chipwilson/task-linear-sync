/**
 * Feature 032 (T017 [P] [US1]) — pure unit tests for CI condition (f)
 * `accepted-create-loss` (contracts/ci-accepted-create-gating.md C4.1/C4.4; mirrors
 * `ci-contained-multi-condition.test.ts`): triggers iff ENABLED AND
 * `acceptedCreateLosses.count` > `acceptedCreateLossThreshold` (default 0); `counts`
 * ALWAYS reports it; `triggered` gains (f) only when enabled — pre-032 (a)–(e)
 * consumers parse unchanged and their decisions stay BYTE-STABLE (additive-only).
 * `unverifiedCount` NEVER counts (unknown ≠ loss, FR-007/FR-016). Settings parse
 * `fail-on-accepted-create-loss` / `TLS_CI_FAIL_ON_ACCEPTED_CREATE_LOSS` (default
 * TRUE) and `accepted-create-loss-threshold` / `TLS_CI_ACCEPTED_CREATE_LOSS_THRESHOLD`
 * (default 0) via the standard deep-merge pattern (C4.1).
 * AMENDMENT (2026-12-30, C4.5): the (f) count is `acceptedCreateLosses.count` PLUS
 * `duplicateCarriers.receiptedCount` — receipted duplicates (this run created them)
 * gate; unreceipted duplicate carriers never contribute (environment signal only).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { randomUUID } from "node:crypto";
import { join } from "node:path";

import { CONDITION_IDS, evaluateConditions, loadReportArtifact, resolveSettings } from "task-linear-sync/ci";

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

function lossReport(n: number | undefined): ParsedReport {
  const base: ParsedReport = { planId: "a".repeat(64), path: "/fixture/report.json", entries: [entry()] };
  return n === undefined ? base : { ...base, acceptedCreateLoss: n };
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

// ── (f) `accepted-create-loss` — pure evaluation (C4.1) ────────────────────────────

test("(f) accepted-create-loss: counted ALWAYS; triggers when enabled and count EXCEEDS threshold", () => {
  const r = evaluateConditions(lossReport(2), condSettings());
  assert.equal(r.counts.acceptedCreateLoss, 2, "count always reported");
  assert.deepEqual(r.triggered.at(-1), { condition: "accepted-create-loss", count: 2 }, "(f) joins the stable order after (e)");

  const at = evaluateConditions(lossReport(2), condSettings({ acceptedCreateLossThreshold: 2 }));
  assert.equal(at.counts.acceptedCreateLoss, 2);
  assert.deepEqual(
    at.triggered.filter((t) => t.condition === "accepted-create-loss"),
    [],
    "at-threshold passes — the count must EXCEED the threshold",
  );

  const off = evaluateConditions(lossReport(3), condSettings({ failOnAcceptedCreateLoss: false }));
  assert.equal(off.counts.acceptedCreateLoss, 3, "disabled ⇒ still counted");
  assert.deepEqual(
    off.triggered.filter((t) => t.condition === "accepted-create-loss"),
    [],
    "explicit opt-out silences (f) (C4.1)",
  );
});

test("(f) with no `acceptedCreateLosses` projection (pre-032 artifact or clean run) ⇒ count 0, never triggered", () => {
  const absent = evaluateConditions(lossReport(undefined), condSettings());
  assert.equal(absent.counts.acceptedCreateLoss, 0, "absent projection reads as zero (ABSENT-not-empty posture)");
  assert.ok(!absent.triggered.some((t) => t.condition === "accepted-create-loss"));
  const zero = evaluateConditions(lossReport(0), condSettings());
  assert.ok(!zero.triggered.some((t) => t.condition === "accepted-create-loss"), "zero never triggers");
});

test("(f) counts ONLY loss pairings — the settings-less legacy shape keeps (a)–(e) decisions byte-stable", () => {
  // A settings object WITHOUT any (f) keys (pre-032 consumer) over a loss report:
  // the `?? true` / `?? 0` posture defaults (f) ON (omission must gate)…
  const legacy = evaluateConditions(lossReport(1), condSettings());
  assert.deepEqual(
    legacy.triggered.filter((t) => t.condition === "accepted-create-loss"),
    [{ condition: "accepted-create-loss", count: 1 }],
    "a pre-032 settings object still gates (f) — environment integrity defaults on",
  );
  // …while (a)–(e) entries ride byte-stably regardless of (f) data (additive-only).
  const five: ParsedReport = {
    planId: "a".repeat(64),
    path: "/fixture/report.json",
    entries: [
      entry({ confidence: "high", issueId: null }),
      entry({ unresolvedConflict: true }),
      entry({ issueId: "TLS-3", reasons: ["conflict:spec-changed"] }),
    ],
    containedZeroCarrier: 1,
    containedMultiCarrier: 1,
  };
  const without = evaluateConditions(five, condSettings());
  const withLoss = evaluateConditions({ ...five, acceptedCreateLoss: 2 }, condSettings());
  assert.deepEqual(
    withLoss.triggered.filter((t) => t.condition !== "accepted-create-loss"),
    without.triggered,
    "(a)–(e) decisions unchanged by (f) data — only (f) is additive",
  );
  assert.deepEqual(withLoss.triggered.at(-1), { condition: "accepted-create-loss", count: 2 }, "(f) last in the stable order");
});

test("(f) stable order: (a)(b)(c)(d)(e)(f) — CONDITION_IDS and triggered agree", () => {
  assert.deepEqual(CONDITION_IDS, [
    "unmapped-high-confidence",
    "unresolved-conflict-block",
    "spec-drift",
    "contained-zero-carrier",
    "contained-multi-carrier",
    "accepted-create-loss",
  ]);
});

test("the unknown lane NEVER fires (f): a report with unverified content and zero losses reads as count 0", () => {
  // The parsed surface carries ONLY the loss count (C4.1/C4.3 — `unverifiedCount` is
  // never read into the (f) input), so an unverified-only report parses to 0 and the
  // condition stays green even with a total read outage (US3).
  const unverifiedOnly = lossReport(0);
  const r = evaluateConditions(unverifiedOnly, condSettings());
  assert.equal(r.counts.acceptedCreateLoss, 0);
  assert.ok(!r.triggered.some((t) => t.condition === "accepted-create-loss"), "unknown ≠ loss — blame stays unattributed");
});

// ── report-input read set (C4.1) ────────────────────────────────────────────────────

test("(f) report input: `acceptedCreateLosses.count` feeds the count; absent projection and `unverifiedCount`-only docs read 0", () => {
  const dir = mkdtempSync(join(tmpdir(), "tls-032-f-read-"));
  const read = (over: Record<string, unknown>): number => {
    const file = join(dir, `${randomUUID()}.json`);
    writeFileSync(file, JSON.stringify({ schemaVersion: 1, planId: "a".repeat(64), groups: [], unmapped: [], ...over }), "utf8");
    return loadReportArtifact(file).acceptedCreateLoss ?? -1;
  };
  assert.equal(read({ acceptedCreateLosses: { count: 3, unverifiedCount: 5, entries: [] } }), 3, "count ONLY");
  assert.equal(read({ acceptedCreateLosses: { count: 0, unverifiedCount: 5, entries: [] } }), 0, "unverifiedCount never enters the read set");
  assert.equal(read({}), 0, "absent projection ⇒ default 0 (additive reader)");
});

// ── 032 amendment (C4.5) — (f) ALSO consumes receipted duplicate carriers ──────────

test("(f) amendment C4.5 report input: count + duplicateCarriers.receiptedCount ADD; unreceipted carriers never contribute", () => {
  const dir = mkdtempSync(join(tmpdir(), "tls-032-f-amend-"));
  const read = (over: Record<string, unknown>): number => {
    const file = join(dir, `${randomUUID()}.json`);
    writeFileSync(file, JSON.stringify({ schemaVersion: 1, planId: "a".repeat(64), groups: [], unmapped: [], ...over }), "utf8");
    return loadReportArtifact(file).acceptedCreateLoss ?? -1;
  };
  // Losses KEEP counting and receipted duplicates ADD (spec: duplicates contribute
  // receipted only — the unreceipted `count − receiptedCount` remainder is environment
  // signal, never a gating input).
  assert.equal(
    read({ acceptedCreateLosses: { count: 2, unverifiedCount: 0, entries: [], duplicateCarriers: { count: 3, receiptedCount: 1, entries: [] } } }),
    3,
    "2 losses + 1 receipted duplicate = 3",
  );
  assert.equal(
    read({ acceptedCreateLosses: { count: 0, unverifiedCount: 0, entries: [], duplicateCarriers: { count: 2, receiptedCount: 0, entries: [] } } }),
    0,
    "external-only duplicates (receiptedCount 0) never move the (f) count",
  );
  assert.equal(
    read({ acceptedCreateLosses: { count: 0, unverifiedCount: 5, entries: [], duplicateCarriers: { count: 2, receiptedCount: 2, entries: [] } } }),
    2,
    "breakdown-only projection is legal; unverifiedCount still never enters",
  );
  assert.equal(
    read({ acceptedCreateLosses: { count: 1, unverifiedCount: 0, entries: [] } }),
    1,
    "pre-amendment artifact (no breakdown) ⇒ contribution 0",
  );
});

test("(f) amendment C4.5 report input: malformed breakdown values are problems, never guesses", () => {
  const dir = mkdtempSync(join(tmpdir(), "tls-032-f-amend-bad-"));
  const problemsFor = (over: Record<string, unknown>): string => {
    const file = join(dir, `${randomUUID()}.json`);
    writeFileSync(file, JSON.stringify({ schemaVersion: 1, planId: "a".repeat(64), groups: [], unmapped: [], ...over }), "utf8");
    try {
      loadReportArtifact(file);
      return "";
    } catch (err) {
      return (err as Error).message;
    }
  };
  assert.match(
    problemsFor({ acceptedCreateLosses: { count: 0, unverifiedCount: 0, entries: [], duplicateCarriers: { count: 2, receiptedCount: "1", entries: [] } } }),
    /acceptedCreateLosses\.duplicateCarriers\.receiptedCount: expected non-negative integer/,
    "a non-integer receiptedCount is a structural problem — (f) never guesses",
  );
  assert.match(
    problemsFor({ acceptedCreateLosses: { count: 0, unverifiedCount: 0, entries: [], duplicateCarriers: "storm" } }),
    /acceptedCreateLosses\.duplicateCarriers: expected object when present/,
  );
});

test("(f) amendment C4.5 evaluation: the additive count gates exactly like a loss count", () => {
  // 1 loss + 1 receipted duplicate = 2 ⇒ (f) reports 2 and triggers at threshold 0.
  const additive = evaluateConditions(lossReport(2), condSettings());
  assert.equal(additive.counts.acceptedCreateLoss, 2);
  assert.deepEqual(additive.triggered.at(-1), { condition: "accepted-create-loss", count: 2 });
  // receiptedCount alone (breakdown-only projection) trips (f) too — this run created
  // duplicates; that is dispatch-path responsibility, gate-worthy.
  const breakdownOnly = evaluateConditions(lossReport(1), condSettings());
  assert.ok(breakdownOnly.triggered.some((t) => t.condition === "accepted-create-loss" && t.count === 1));
});

// ── settings parse (C4.1 — standard deep-merge, zero organization literals) ─────────

test("(f) settings: fail-on-accepted-create-loss defaults TRUE; accepted-create-loss-threshold defaults 0", () => {
  const s = resolveSettings({ cwd: "/" });
  assert.equal(s.failOnAcceptedCreateLoss, true, "omission must gate (same default posture as (d)/(e))");
  assert.equal(s.acceptedCreateLossThreshold, 0);
});

test("(f) settings: booleans + non-negative int thresholds; explicit opt-out honored", () => {
  assert.equal(resolveSettings({ cwd: "/", flags: { "fail-on-accepted-create-loss": "false" } }).failOnAcceptedCreateLoss, false);
  assert.equal(resolveSettings({ cwd: "/", flags: { "fail-on-accepted-create-loss": "0" } }).failOnAcceptedCreateLoss, false);
  assert.equal(resolveSettings({ cwd: "/", flags: { "fail-on-accepted-create-loss": "true" } }).failOnAcceptedCreateLoss, true);
  assert.equal(resolveSettings({ cwd: "/", flags: { "accepted-create-loss-threshold": "3" } }).acceptedCreateLossThreshold, 3);
  assert.throws(
    () => resolveSettings({ cwd: "/", flags: { "fail-on-accepted-create-loss": "yes" } }),
    (err: unknown) => {
      const problems = (err as { problems?: string[] }).problems ?? [];
      return problems.some((p) => /^settings\.fail-on-accepted-create-loss: not a boolean/.test(p));
    },
  );
  assert.throws(
    () => resolveSettings({ cwd: "/", flags: { "accepted-create-loss-threshold": "-1" } }),
    (err: unknown) => {
      const problems = (err as { problems?: string[] }).problems ?? [];
      return problems.some((p) => /settings\.accepted-create-loss-threshold/.test(p));
    },
  );
});

test("(f) settings: TLS_CI_FAIL_ON_ACCEPTED_CREATE_LOSS / TLS_CI_ACCEPTED_CREATE_LOSS_THRESHOLD env fallback; flags win", () => {
  assert.equal(
    resolveSettings({ cwd: "/", env: { TLS_CI_FAIL_ON_ACCEPTED_CREATE_LOSS: "false", TLS_CI_ACCEPTED_CREATE_LOSS_THRESHOLD: "4" } }).failOnAcceptedCreateLoss,
    false,
  );
  assert.equal(
    resolveSettings({ cwd: "/", env: { TLS_CI_FAIL_ON_ACCEPTED_CREATE_LOSS: "false", TLS_CI_ACCEPTED_CREATE_LOSS_THRESHOLD: "4" } }).acceptedCreateLossThreshold,
    4,
  );
  assert.equal(
    resolveSettings({
      cwd: "/",
      env: { TLS_CI_FAIL_ON_ACCEPTED_CREATE_LOSS: "false" },
      flags: { "fail-on-accepted-create-loss": "true" },
    }).failOnAcceptedCreateLoss,
    true,
    "flags > env > defaults (standard deep-merge precedence)",
  );
});
