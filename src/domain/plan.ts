/**
 * Plan artifact shapes + canonical serialization + planId derivation (frozen — 008 builds,
 * 002 owns the shape and the planId/guard algorithm, research R13).
 * Mirror: contracts/plan-artifact.md, data-model.md §9.
 */
import { createHash } from "node:crypto";

import type { FrameworkId } from "./task.js";
import type { Confidence, Match, MatchAlternative } from "./match.js";
import type { RoutingResolution } from "./routing.js";

/** Deterministic canonical JSON: sorted keys, stable scalar formatting, compact. */
export function canonicalJson(value: unknown): string {
  const sorted = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(sorted);
    if (v !== null && typeof v === "object") {
      const out: Record<string, unknown> = {};
      for (const key of Object.keys(v as Record<string, unknown>).sort()) {
        const value = (v as Record<string, unknown>)[key];
        if (value !== undefined) out[key] = sorted(value);
      }
      return out;
    }
    return v;
  };
  return JSON.stringify(sorted(value));
}

export interface PlanGuards {
  /** sha256 hex per scanned input file, repository-relative POSIX keys. */
  readonly fileHashes: Readonly<Record<string, string>>;
  /** VCS HEAD commit id at plan build; null when HEAD unavailable (001 R1.10 tolerance). */
  readonly headCommit: string | null;
}

export type PlanDecision =
  | "create"
  | "update"
  | "no-change"
  | "conflict"
  | "skip-unresolved"
  | "archive"
  /** 036 A-036-3 (contracts/suppressed-cell-plan-report.md C1): container entries under
   * policy `suppress` — cell present for honest accounting, permanently mutation-free. */
  | "suppressed-container";

/**
 * Field set fixed by 009 FR-006 — frozen.
 * NO raw task body or issue description field exists in the shape (structural exclusion;
 * contracts/plan-report.schema.json). Content appears only as hashes and screened summaries.
 */
export interface PlanTaskEntry {
  readonly taskUuid: string;
  readonly decision: PlanDecision;
  readonly frameworkId: FrameworkId;
  readonly featureName?: string;
  readonly filePath: string;
  readonly confidence: Confidence;
  readonly score: number;
  readonly margin: number;
  readonly reasons: readonly string[];
  /** <= 3, descending score, deterministic tie-break. */
  readonly alternatives: readonly MatchAlternative[];
  /** e.g. ["title","description","state"]. */
  readonly changedFields: readonly string[];
  /** Replaces raw body/description. */
  readonly descriptionContentHash: string;
  /** Sanitized line-level summaries. */
  readonly expectedMarkdownChanges: readonly string[];
  readonly lowConfidenceGateStatus: "passed" | "failed";
  /** Surfaced as awaiting human markers. */
  readonly unresolvedConflict?: boolean;
  /**
   * 026 amendment A-026-3 (additive, optional): the screened presentation title — byte-
   * equal to what the apply lane writes for this cell (SC-005). Present on create cells
   * and every matched cell that can carry a title (including conflict/frozen-deferred
   * cells, whose deferral labels already mark them); OMITTED on cells that never write a
   * title (skipped / unresolved-block skips — contracts/tracker-title-presentation.md C4).
   */
  readonly desiredTitle?: string;
  /**
   * 031 A-031-4 (additive, optional): container tag for structural heading entries —
   * present ONLY on `structuralHeadings` adapters' rollup/group cells (data-model §3).
   */
  readonly structuralRole?: "rollup" | "group";
  /** 031 A-031-4: policy `structure` — enclosing group heading's title span (display grouping). */
  readonly groupHeading?: string;
  /** 036 A-036-2 (additive, optional): document-title heading tag, present under BOTH
   * policies (display-only; mirrors the `structuralRole` ride-along posture). */
  readonly documentHeader?: true;
  /** 036 A-036-3 (additive, optional): container kind — present iff `decision ===
   * "suppressed-container"`; `"document-header"` wins when both recognitions match. */
  readonly containerKind?: "document-header" | "rollup" | "group";
  readonly routing?: RoutingResolution;
  readonly match?: Match;
}

export interface UnmappedIssue {
  readonly issueId: string;
  readonly teamKey: string;
  readonly project: string;
  /** Tracker title is screened. */
  readonly title: string;
  /** Descendant-mapping rule (009 FR-007). */
  readonly parentMapped: boolean;
}

/** Plan build performs zero mutations and zero repo writes (constitution I; 008 SC). */
export interface Plan {
  /** sha256 over canonicalized plan JSON (R13); doubles as the Plan_Reference value. */
  readonly planId: string;
  /** ISO-8601, injected clock. */
  readonly generatedAt: string;
  /** Canonical absolute path. */
  readonly repositoryRoot: string;
  readonly guards: PlanGuards;
  /** Drives the accept-low-confidence gate. */
  readonly lowConfidencePresent: boolean;
  /** Deterministic order. */
  readonly entries: readonly PlanTaskEntry[];
  /** Separate section in reports. */
  readonly unmappedIssues: readonly UnmappedIssue[];
  /**
   * 038 (contract archive-exclusion-report.md C1; amendment A-038-2) — the declared
   * archive-exclusion projection: `spec-superpower` ARCHIVE-root documents removed by
   * `archivedPlansPolicy: "exclude"` (`count === files.length`; repository-relative
   * POSIX paths, ascending). PRESENT iff >=1 was excluded; ABSENT (not empty) otherwise
   * — absence means absence, the acceptedCreateLosses posture. Read-only planning data:
   * nothing here reaches the tracker.
   */
  readonly archivedPlanExclusions?: { readonly count: number; readonly files: readonly string[] };
}

/** Persisted form: plans/<planId>.json in the state directory. */
export interface StoredPlan {
  readonly plan: Plan;
  /** ISO-8601, injected clock. */
  readonly storedAt: string;
}

/** Canonical serialization used for planId: sorted keys, stable formatting (R13). */
export function canonicalizePlanJson(planWithoutId: Omit<Plan, "planId">): string {
  return canonicalJson(planWithoutId);
}

/** planId = sha256(canonicalizePlanJson(planWithoutId)) — re-derivable and drift-detecting. */
export function derivePlanId(planWithoutId: Omit<Plan, "planId">): string {
  return createHash("sha256").update(canonicalizePlanJson(planWithoutId), "utf8").digest("hex");
}
