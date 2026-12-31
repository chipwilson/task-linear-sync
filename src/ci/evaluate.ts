/**
 * 013-ci-enforcement-layer pure condition evaluation (T024; data-model §3).
 * Pure function of the parsed report bytes + settings slice: no I/O, no
 * clock, no env. Counts are ALWAYS computed for all four conditions;
 * `triggered` contains enabled-only predicates in stable order (a)(b)(c)(d).
 */

import type { EnforcementSettings } from "./settings.js";
import type { ParsedReport } from "./report-input.js";

export type ConditionId =
  | "unmapped-high-confidence"
  | "unresolved-conflict-block"
  | "spec-drift"
  | "contained-zero-carrier"
  /** 030 T038 (C18.3) — joins the stable order AFTER (d). */
  | "contained-multi-carrier"
  /** 032 T015 (C4.1) — joins the stable order AFTER (e); environment-integrity class. */
  | "accepted-create-loss";

/** Stable display/output order (a)(b)(c)(d)(e)(f) — the summary joins in this order. */
export const CONDITION_IDS: readonly ConditionId[] = [
  "unmapped-high-confidence",
  "unresolved-conflict-block",
  "spec-drift",
  "contained-zero-carrier",
  "contained-multi-carrier",
  "accepted-create-loss",
];

export interface ConditionCounts {
  readonly unmappedHighConfidence: number;
  readonly unresolvedConflictBlocks: number;
  readonly specDrift: number;
  /** 029 C13.4.2 — `containments.byClass["zero-carrier"]` (absent projection ⇒ 0). */
  readonly containedZeroCarrier: number;
  /** 030 C18.3.1 — `containments.byClass["multi-carrier"]` (absent projection ⇒ 0). */
  readonly containedMultiCarrier: number;
  /**
   * 032 C4.1 — `acceptedCreateLosses.count` (accepted-then-absent loss entries ONLY;
   * absent projection ⇒ 0; `unverifiedCount` is NEVER counted — unknown ≠ loss).
   */
  readonly acceptedCreateLoss: number;
}

export interface TriggeredCondition {
  readonly condition: ConditionId;
  readonly count: number;
}

export interface EvaluationResult {
  /** ALWAYS all four counts, enabled or not. */
  readonly counts: ConditionCounts;
  /** Enabled-only triggers, stable order (a)(b)(c)(d). */
  readonly triggered: readonly TriggeredCondition[];
  /** R6: (b) enabled but branch classification impossible. */
  readonly protectionSkipped: boolean;
}

export type ConditionSettings = Pick<
  EnforcementSettings,
  | "failOnUnmapped"
  | "unmappedThreshold"
  | "failOnConflicts"
  | "failOnDrift"
  | "driftThreshold"
  | "failOnContained"
  | "containedThreshold"
  | "failOnContainedMulti"
  | "containedMultiThreshold"
  | "failOnAcceptedCreateLoss"
  | "acceptedCreateLossThreshold"
  | "protectedBranches"
  | "targetBranch"
>;

const SPEC_DRIFT_REASONS: readonly string[] = ["conflict:spec-changed", "conflict:both-changed"];

/** Evaluate the four gating conditions over a parsed report (data-model §3; 029 (d)). */
export function evaluateConditions(
  report: ParsedReport,
  settings: ConditionSettings,
): EvaluationResult {
  let unmappedHighConfidence = 0;
  let unresolvedConflictBlocks = 0;
  let specDrift = 0;

  for (const entry of report.entries) {
    // (a) high band with no mapped issue.
    if (entry.confidence === "high" && entry.issueId === null) {
      unmappedHighConfidence += 1;
    }
    // (b) unresolved marker blocks ONLY (decision "conflict" without the flag: no).
    if (entry.unresolvedConflict === true) {
      unresolvedConflictBlocks += 1;
    }
    // (c) drift on MATCHED entries only (issueId !== null).
    if (
      entry.issueId !== null &&
      (entry.reasons.some((reason) => SPEC_DRIFT_REASONS.includes(reason)) ||
        entry.changedFields.length > 0 ||
        entry.expectedMarkdownChanges.length > 0)
    ) {
      specDrift += 1;
    }
  }

  const counts: ConditionCounts = {
    unmappedHighConfidence,
    unresolvedConflictBlocks,
    specDrift,
    containedZeroCarrier: report.containedZeroCarrier ?? 0,
    containedMultiCarrier: report.containedMultiCarrier ?? 0,
    acceptedCreateLoss: report.acceptedCreateLoss ?? 0,
  };

  // R6 classification: possible only with a known target AND a non-empty protected set.
  const classified = settings.targetBranch !== null && settings.protectedBranches.length > 0;
  const targeted =
    classified && settings.protectedBranches.includes(settings.targetBranch ?? "");
  const protectionSkipped = settings.failOnConflicts && !classified;

  const triggered: TriggeredCondition[] = [];
  if (settings.failOnUnmapped && counts.unmappedHighConfidence > settings.unmappedThreshold) {
    triggered.push({ condition: "unmapped-high-confidence", count: counts.unmappedHighConfidence });
  }
  if (settings.failOnConflicts && targeted && counts.unresolvedConflictBlocks >= 1) {
    triggered.push({ condition: "unresolved-conflict-block", count: counts.unresolvedConflictBlocks });
  }
  if (settings.failOnDrift && counts.specDrift > settings.driftThreshold) {
    triggered.push({ condition: "spec-drift", count: counts.specDrift });
  }
  // (d) 029 C13.4.2 — purely from the report's `containments` projection; the count
  // is ALWAYS reported and the predicate is enabled-only (C13.4.4: pre-029 consumers
  // pinned to (a)(b)(c) parse unchanged).
  if (settings.failOnContained && counts.containedZeroCarrier > settings.containedThreshold) {
    triggered.push({ condition: "contained-zero-carrier", count: counts.containedZeroCarrier });
  }
  // (e) 030 C18.3.1 — the ONLY addition to the table: purely multi-carrier-scoped
  // (`byClass["multi-carrier"]` vs its own threshold), counted ALWAYS, triggered
  // enabled-only. (d)'s predicate and payload above are byte-stable (FR-013); a
  // settings object without the (e) keys keeps 029's default posture (gated).
  if ((settings.failOnContainedMulti ?? true) && counts.containedMultiCarrier > (settings.containedMultiThreshold ?? 0)) {
    triggered.push({ condition: "contained-multi-carrier", count: counts.containedMultiCarrier });
  }
  // (f) 032 C4.1 — ENVIRONMENT-INTEGRITY class: a tracker that drops accepted writes
  // fails here instead of masquerading as a sync-behavior condition. Counted ALWAYS,
  // triggered enabled-only; source is EXCLUSIVELY `acceptedCreateLosses.count` (loss
  // pairings — `unverifiedCount` and delayed-visibility records never fire (f)); a
  // settings object without the (f) keys keeps the default-on posture (?? true / ?? 0).
  if ((settings.failOnAcceptedCreateLoss ?? true) && counts.acceptedCreateLoss > (settings.acceptedCreateLossThreshold ?? 0)) {
    triggered.push({ condition: "accepted-create-loss", count: counts.acceptedCreateLoss });
  }

  return { counts, triggered, protectionSkipped };
}
