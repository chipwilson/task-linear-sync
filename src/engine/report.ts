/**
 * Plan/run report artifacts + last-run marker (research R13; plan persistence per
 * contracts/engine-pipeline.md stage 7; frozen `LastRunMarker` — data-model §13 /
 * `src/state/marker.ts`; frozen report schema
 * `specs/002-core-domain-contracts/contracts/plan-report.schema.json`;
 * task T025 implements plan reports (T018/T019/T047), T045 extends with run reports
 * for apply/rollback (T032–T037) and wires both into `createSyncEngine` via T045.
 *
 * Artifacts land at `plans/<planId>.json` (StoredPlan) and `reports/<runId>/report.json`
 * + `report.md` — state directory ONLY, never the repo tree (constitution I). The JSON
 * conforms to the frozen schema (structural content exclusion — content appears only as
 * hashes/summaries); the markdown is sanitized by construction plus a screener pass
 * (project→milestone grouping, separate unmapped section, unresolved-conflict surfacing,
 * security-assertions block). `last-run.json` rides the frozen `writeRunReports`
 * (applies and rollbacks ONLY — plan builds never touch the marker, R13).
 *
 * T025 implementation notes (US1):
 * - {@link buildPlanReportJson} assembles the `PlanReportJson` from a frozen `Plan`
 *   field-for-field to the schema. The schema is `additionalProperties:false` at every
 *   level, so entry/unmapped/routing/alternative objects are rebuilt property-by-property
 *   — no runtime extras can leak, and `RoutingResolution` fields outside the schema
 *   (`tieBreak`, `unassigned`) plus `PlanTaskEntry.match` are dropped by construction.
 * - Milestone grouping: the frozen plan shape carries no phase/milestone field, so the
 *   per-entry grouping key is the entry's `featureName` (the adapter-derived
 *   story/feature grouping — the 001 phase grammar matches `phase|story|milestone N`
 *   headings whose tasks share a feature), falling back to a deterministic
 *   "(no milestone)" bucket. Groups sort project asc → milestone asc; entries keep the
 *   plan's deterministic order.
 * - Conflicts (FR-005): the schema admits no `conflictType` field, so `decision:"conflict"`
 *   entries carry `conflictType` + mapped action + reason as machine-readable `reasons`
 *   labels (data-model §3: "reasons … incl. conflict type + resolved action"); the
 *   markdown renders a dedicated conflicts section from those entries.
 * - `runId`: plan/run ids derive via `deriveRunId` (ops.ts, research R14 convention
 *   `sha256(planId ‖ clock.now().iso ‖ seq)`); {@link derivePlanReportRunId} pins the
 *   plan-report seq discriminator to 0 (one report per plan instant).
 */
import { join } from "node:path";

import {
  canonicalJson,
  type Plan,
  type PlanDecision,
  type PlanTaskEntry,
  type StoredPlan,
  type UnmappedIssue,
} from "../domain/plan.js";
import type { Confidence, MatchAlternative } from "../domain/match.js";
import type { FrameworkId } from "../domain/task.js";
// 039 — discovery's evidence record rides the report seam (DM4 → C5 projection).
import type { BmadDiscoveryEvidence } from "../discovery/types.js";
import type { LastRunMarker } from "../domain/run-records.js";
import type { SecurityScreener } from "../ports/engine.js";
import { ReportScreeningError, writeRunReports } from "../state/marker.js";
import type { StateStore } from "../state/paths.js";
import type { Clock } from "../state/clock.js";
import { EngineError } from "./errors.js";
import { deriveRunId } from "./ops.js";
// 031 C2.2 census parity: the gate's OWN normalization, imported (never re-implemented).
import { normalizeTitle } from "../matching/normalize.js";

export type { LastRunMarker };

/** sha256-hex shape (planId, content hashes) per the frozen schema patterns. */
const SHA256_HEX = /^[0-9a-f]{64}$/;

/** One pass/fail guarantee line of the report's security-assertions block (009 FR-008). */
export interface PlanReportAssertion {
  /** Guarantee label (e.g. "zero-repo-writes", "no-raw-bodies"). */
  readonly guarantee: string;
  readonly status: "pass" | "fail";
  /** Sanitized detail, screened before propagation. */
  readonly detail?: string;
}

/** Routing indication exactly as the frozen report schema admits (no extra fields). */
export interface ReportRouting {
  readonly teamKey: string;
  readonly project: string;
  readonly matchedPrefix: string | null;
  readonly defaulted: boolean;
}

/** Per-task report entry — the complete 009 FR-006 field set; NO raw body/description. */
export interface ReportTaskEntry {
  readonly taskUuid: string;
  readonly issueId?: string | null;
  readonly decision: PlanDecision;
  readonly framework: FrameworkId;
  readonly featureName?: string | null;
  /** Repository-relative POSIX path. */
  readonly filePath: string;
  readonly confidence: Confidence;
  readonly score: number;
  readonly margin: number;
  /** Machine-readable labels; conflicts name type + action + reason (FR-005). */
  readonly reasons: readonly string[];
  /** ≤ 3, descending score, deterministic tie-break. */
  readonly alternatives: readonly MatchAlternative[];
  readonly changedFields: readonly string[];
  /** Content hash in lieu of raw task body or raw issue description. */
  readonly descriptionContentHash: string;
  /** Sanitized, screened line-level change summaries (≤ 512 chars each). */
  readonly expectedMarkdownChanges: readonly string[];
  readonly lowConfidenceGateStatus: "passed" | "failed";
  /** True ⇒ awaiting human resolution of conflict markers (009 FR-007). */
  readonly unresolvedConflict?: boolean;
  /**
   * 026 amendment A-026-3 (C4.2): the screened PRESENTATION title the apply lane writes
   * for this cell — present on create + every title-bearing matched cell, absent on cells
   * that never write a title (unresolved-block skips).
   */
  readonly desiredTitle?: string;
  /** 031 A-031-4 (additive, optional): container tag — structural rollup/group cells only. */
  readonly structuralRole?: "rollup" | "group";
  /** 031 A-031-4 (additive, optional): policy `structure` section heading (screened; display grouping). */
  readonly groupHeading?: string;
  readonly routing?: ReportRouting | null;
  /** Planned canonical/continuation attachment URLs (scheme contract). */
  readonly attachmentUrls?: readonly string[];
}

/** `report.json` document — conforms field-for-field to the frozen plan-report schema. */
export interface PlanReportJson {
  readonly schemaVersion: 1;
  /** sha256 over canonicalized plan JSON; doubles as Plan_Reference. */
  readonly planId: string;
  /** ISO-8601. */
  readonly generatedAt: string;
  readonly repositoryRoot?: string;
  readonly guards: {
    readonly fileHashes: Readonly<Record<string, string>>;
    readonly headCommit: string | null;
  };
  readonly lowConfidencePresent?: boolean;
  /** ≥ 1 discrete pass/fail assertion. */
  readonly securityAssertions: readonly PlanReportAssertion[];
  /** Grouped project → milestone; empty for a zero-task plan. */
  readonly groups: ReadonlyArray<{
    readonly project: string;
    readonly milestone: string;
    readonly entries: readonly ReportTaskEntry[];
  }>;
  /** Issues with no task mapping, separate section (009 FR-007). */
  readonly unmapped: readonly UnmappedIssue[];
  /** 025 T024 — apply-run only: degradations projection; ABSENT on clean runs and plans. */
  readonly degradations?: RunDegradations;
  /** 027 T006 — apply-run only: healings projection; ABSENT on runs that healed nothing and on plans. */
  readonly reconciliations?: RunReconciliations;
  /**
   * 029 T026 (A-029-1) — containment escalation + accounting; present on applying runs
   * AND the read-only plan/check shapes iff ≥1 contained intent is observable, ABSENT
   * (not empty) otherwise (byte-identity for converged states, FR-011).
   */
  readonly containments?: RunContainments;
  /**
   * 032 amendment A-032-1 — accepted-create loss + unverified evidence projection;
   * APPLY RUNS ONLY, present iff the run observed ≥1 accepted-then-absent pairing or
   * ≥1 unverified receipt, ABSENT (not empty) otherwise (FR-010/FR-015).
   */
  readonly acceptedCreateLosses?: AcceptedCreateLosses;
  /**
   * 031 T006 (A-031-5, contract duplicate-title-census.md C1/C3.1) — read-only
   * duplicate-title census over every planned entry's presented title, per team+project.
   * ALWAYS present: `totalGroups: 0` is a result, absence is a defect. Nothing here
   * reaches the tracker.
   */
  readonly duplicateTitleCensus: DuplicateTitleCensus;
  /**
   * 036 T006 (A-036-3, contract suppressed-cell-plan-report.md C5) — the ledger of
   * container entries the run keeps OUT of the tracker (one row per suppressed plan
   * cell, plan-entry order). ABSENT (not empty) when nothing is suppressed, so every
   * other report stays byte-identical. Cleanup candidates are informational: this
   * projection never changes `check` exit semantics and nothing here reaches the
   * tracker (FR-007: cleanup is operator-driven).
   */
  readonly suppressedContainers?: readonly SuppressedContainerRow[];
  /**
   * 039 T019 (A-039-3, contract bmad-output-layout.md C5) — the counted BMAD discovery
   * observation: present IFF the run bound ZERO bmad task documents while discovery saw
   * BMAD markers or artifacts. ABSENT (never empty, never `count: 0`) otherwise — the
   * three maintainer states (synced / declared / genuinely-empty) stay mutually exclusive
   * (SC-004). Paths only, never file contents; gates NOTHING (R6c).
   */
  readonly bmadDiscovery?: BmadDiscovery;
  /**
   * 038 T022 (A-038-2, contract archive-exclusion-report.md C1) — the declared archive-
   * exclusion projection (`spec-superpower` documents removed by
   * `archivedPlansPolicy: "exclude"`; `count === files.length`). PRESENT iff the run
   * excluded >=1 archived plan; ABSENT (not empty — no `count: 0`, no empty array)
   * otherwise, so "archived plans excluded" and "no plans exist" stay distinguishable
   * (C2). Copied verbatim from the plan; read-only — nothing reaches the tracker.
   */
  readonly archivedPlanExclusions?: ArchivedPlanExclusions;
}

/** 039 — the additive `bmadDiscovery` projection (contract C5.1). */
export interface BmadDiscovery {
  /** Number of observations; ≥ 1 whenever the key is present. */
  readonly count: number;
  readonly observations: readonly BmadDiscoveryObservation[];
}

/** One `bmadDiscovery` observation — kind is the fixed enumeration (C5.1). */
export interface BmadDiscoveryObservation {
  readonly kind: "markers-seen-no-artifacts" | "artifacts-seen-none-bound";
  /** Root-relative POSIX paths only — never file contents (C5.4). */
  readonly seenPaths: readonly string[];
  /** Fixed enumerated explanation for the kind. */
  readonly reason: string;
}

/** 038: the `archivedPlanExclusions` projection shape (data-model §5). */
export interface ArchivedPlanExclusions {
  readonly count: number;
  /** Repository-relative POSIX paths, ascending byte order. */
  readonly files: readonly string[];
}

/** One `suppressedContainers` ledger row (036 data-model E3). */
export interface SuppressedContainerRow {
  readonly filePath: string;
  /** Durable identity of the suppressed entry — the join key to any pre-existing issue. */
  readonly taskUuid: string;
  readonly containerKind: "document-header" | "rollup" | "group";
  /** Screened presentation title (the cell's display-only `desiredTitle`). */
  readonly title: string;
  readonly framework: FrameworkId;
  readonly featureName?: string;
  /** Present iff the durable identity anchor located an existing tracker issue. */
  readonly issueId?: string;
  readonly teamKey?: string;
  readonly project?: string;
  /** True iff an issue EXISTS for this now-suppressed container — operator cleanup only. */
  readonly cleanupCandidate: boolean;
}

/** Census of cross-feature duplicate presented titles (031 data-model §6). */
export interface DuplicateTitleCensus {
  /** Cross-feature duplicate groups across all planned projects (0 is a result). */
  readonly totalGroups: number;
  /** One entry per planned project carrying ≥1 group; sorted for byte-stable output. */
  readonly projects: ReadonlyArray<{
    readonly teamKey: string;
    readonly project: string;
    readonly groups: ReadonlyArray<{
      /** `normalizeTitle(presented)` — the dispatch gate's canonical form (C2.2 parity). */
      readonly normalizedTitle: string;
      /** Contributing planned entries. */
      readonly count: number;
      /** Distinct Feature_Names: ≥2 for cross-feature groups (C2.3); the sole
       * `(no feature)` sentinel entry when the group is a featureless
       * pseudo-scope repeat (C2.4). */
      readonly featureNames: readonly string[];
    }>;
  }>;
}

/** Written artifact pair (absolute state-directory paths; ApplyResult.reportPaths shape). */
export interface ReportPaths {
  readonly json: string;
  readonly markdown: string;
}

/** Deterministic bucket labels for entries lacking a routing/feature identity. */
const UNASSIGNED_PROJECT = "(unassigned)";
const NO_MILESTONE = "(no milestone)";

/** Grouping-key separator (NUL never occurs in project/feature names). */
const GROUP_SEP = "\u0000";

/** Guard: values shaped like configured personal API keys (secret material) are refused
 *  (same posture as the frozen `writeRunReports`, which plan writes cannot route through
 *  because they must NOT update `last-run.json`). */
function containsSecretShapedMaterial(text: string, personalKeyPrefix: string): boolean {
  if (personalKeyPrefix.length === 0) return false;
  const escaped = personalKeyPrefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`${escaped}[A-Za-z0-9_\\-]{12,}`).test(text);
}

/** Reject ids that could escape `reports/<runId>/` or `plans/<planId>.json` (path safety). */
function assertArtifactId(kind: "runId" | "planId", id: string): void {
  if (!SHA256_HEX.test(id)) {
    throw new EngineError(
      `${kind} must be a 64-char lowercase sha256 hex digest for artifact path safety — got a malformed value`,
    );
  }
}

/** Property names that could carry raw task-body / issue-description free text.
 *  Mirrors the frozen schema-scan rule (T012 / plan-artifact.md § Test obligations):
 *  names containing body|description|content unless hash- or expected-summary-bearing. */
function rawTextBearingProperties(value: unknown, offenders: string[] = []): string[] {
  if (Array.isArray(value)) {
    for (const item of value) rawTextBearingProperties(item, offenders);
    return offenders;
  }
  if (value !== null && typeof value === "object") {
    for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
      const lower = key.toLowerCase();
      const namesRawText =
        /(body|description|content)/.test(lower) && !lower.endsWith("hash") && !lower.startsWith("expected");
      if (namesRawText) offenders.push(key);
      rawTextBearingProperties(child, offenders);
    }
  }
  return offenders;
}

/** Map one frozen plan entry to the schema-shaped report entry FIELD BY FIELD — runtime
 *  extras (e.g. `match`, `RoutingResolution.tieBreak`/`unassigned`) are dropped by
 *  construction (structural exclusion; schema `additionalProperties:false`). */
function toReportEntry(entry: PlanTaskEntry): ReportTaskEntry {
  const reportEntry: ReportTaskEntry = {
    taskUuid: entry.taskUuid,
    issueId: entry.match?.issueId ?? null,
    decision: entry.decision,
    framework: entry.frameworkId,
    featureName: entry.featureName ?? null,
    filePath: entry.filePath,
    confidence: entry.confidence,
    score: entry.score,
    margin: entry.margin,
    reasons: [...entry.reasons],
    alternatives: entry.alternatives.map(
      (alt): MatchAlternative => ({ issueId: alt.issueId, score: alt.score, mapped: alt.mapped }),
    ),
    changedFields: [...entry.changedFields],
    descriptionContentHash: entry.descriptionContentHash,
    expectedMarkdownChanges: [...entry.expectedMarkdownChanges],
    lowConfidenceGateStatus: entry.lowConfidenceGateStatus,
    unresolvedConflict: entry.unresolvedConflict ?? false,
    ...(entry.desiredTitle !== undefined ? { desiredTitle: entry.desiredTitle } : {}),
    // 031 A-031-4: container tags pass through only when present (schema-optional).
    ...(entry.structuralRole !== undefined ? { structuralRole: entry.structuralRole } : {}),
    ...(entry.groupHeading !== undefined ? { groupHeading: entry.groupHeading } : {}),
    routing:
      entry.routing === undefined
        ? null
        : {
            teamKey: entry.routing.teamKey,
            project: entry.routing.project,
            matchedPrefix: entry.routing.matchedPrefix ?? null,
            defaulted: entry.routing.defaulted,
          },
  };
  return reportEntry;
}

/** Cloned 5-field unmapped shape (exact schema `additionalProperties:false` surface). */
function toReportUnmapped(issue: UnmappedIssue): UnmappedIssue {
  return {
    issueId: issue.issueId,
    teamKey: issue.teamKey,
    project: issue.project,
    title: issue.title,
    parentMapped: issue.parentMapped,
  };
}

/**
 * 025 T024 (contracts/run-verdict-and-exit.md C1.3) — apply-only run-report projection
 * of the run's DegradationFindings (data-model §3). ABSENT on clean runs (byte-identical
 * posture, FR-009) and never present on plan reports.
 */
export interface RunDegradations {
  readonly count: number;
  readonly byKind: Readonly<Record<string, number>>;
  readonly entries: ReadonlyArray<{
    readonly taskUuid: string;
    readonly kind: "create-lost" | "create-indeterminate" | "channel-not-applied";
    readonly field?: "title" | "description" | "state";
    readonly cause: string;
    /**
     * 028 contracts/run-report-reambiguity-projection.md C10.1 — additive attributes on
     * EXISTING `create-indeterminate` entries. ABSENT on first-time ambiguities; presence
     * of `reAmbiguous === true` is the machine discriminator (C10.1.2). No `kind` value
     * added, no aggregate meaning changed, no new exit code.
     */
    readonly reAmbiguous?: true;
    readonly reAmbiguityCount?: number;
    readonly ambiguityClass?: "zero-carrier" | "multi-carrier" | "search-failure";
    readonly intentId?: string;
    /** Create dispatches for the intent (original + guarded attempt) — always ≤ 2 (C10.1.3). */
    readonly attemptCount?: number;
    readonly terminal?: "contained-reambiguated";
    /**
     * 029 contract C13.3.2 — additive attributes on EXISTING `create-indeterminate`
     * entries whose intent is CONTAINED: no `kind` value added, count/byKind meanings
     * unchanged, no new exit code. The `containments` projection carries the full
     * escalation; these attributes let consumers join the two surfaces.
     */
    readonly contained?: true;
    readonly containmentClass?: "zero-carrier" | "multi-carrier" | "search-failure";
    /**
     * 030 contract C15.3.3 — additive attributes on the EXISTING `channel-not-applied`
     * entry whose pair carries disagreeing feature components (title write suppressed,
     * loud every run): no `kind` value added, count/byKind meanings unchanged, no new
     * exit code. Presence of `featureIdentityMismatch === true` is the machine
     * discriminator; the components ride byte-exact.
     */
    readonly featureIdentityMismatch?: true;
    readonly expectedFeature?: string;
    readonly actualFeature?: string;
  }>;
}

/**
 * 027 FR-011 (contracts/run-report-reconciliations.md C3) — one healing performed this
 * run: a cross-run carrier adoption, or a guarded re-dispatch that LANDED. Derived from
 * the run, never from durable state reads; consumers distinguish heal modes from the
 * report alone (SC-006).
 */
export interface ReconciliationEntry {
  readonly taskUuid: string;
  readonly mode: "carrier-adopted" | "guarded-re-dispatch-landed";
  readonly intentId: string;
  readonly issueId: string;
  /** Present only for `guarded-re-dispatch-landed` — the original contained intent. */
  readonly spawnedFromIntentId?: string;
  /**
   * 028 contract C10.2 — adoption followed the re-ambiguity ALTERNATE-CHANNEL attempt
   * (contract C11: candidates only propose; the durable identity carrier confirmed).
   * All other reconciliation semantics unchanged; additive-optional only.
   */
  readonly viaAlternateChannel?: true;
}

/** 027 — the additive `reconciliations` projection (ABSENT, not empty, when nothing healed). */
export interface RunReconciliations {
  readonly count: number;
  readonly entries: readonly ReconciliationEntry[];
}

/**
 * 032 amendment A-032-1 (contracts/run-report-accepted-create-losses.md C3.1) — ONE
 * accepted-then-absent observation: the server accepted the create (acceptance half:
 * accepted id/identifier, acceptance timestamp, batch/attempt) and a SUCCESSFUL read
 * reports the issue absent (absence half: every absence-attestation timestamp, oldest
 * first — repeated findings show the growing evidence trail). Requires BOTH halves
 * (FR-016); this pairing is the only surface permitted to attribute loss to the server.
 */
export interface AcceptedCreateLossEntry {
  readonly intentId: string;
  readonly taskUuid: string;
  /** Honest-optional: absent only when the accepted response carried no usable id. */
  readonly issueId?: string;
  /** The human identifier (e.g. "ABC-123"); honest-optional like `issueId`. */
  readonly issueKey?: string;
  /** Receipt batch position (0-based position in the run's mutation emission order). */
  readonly stepIndex: number;
  /** Intent-chain dispatch ordinal (1 fresh, 2 guarded, retry-cycle n+1). */
  readonly attempt: number;
  /** ISO-8601 acceptance timestamp (the receipt's local `respondedAt`). */
  readonly acceptedAt: string;
  /** Every absence-attestation timestamp, oldest first. */
  readonly attestedAbsentAt: readonly string[];
}

/**
 * 032 — the additive `acceptedCreateLosses` projection (run reports ONLY; ABSENT, not
 * empty, on runs with zero loss AND zero unverified content — untouched scenarios stay
 * byte-identical, FR-015). `count` = loss entries (exactly what CI condition (f)
 * counts); `unverifiedCount` rides the same projection as the honest unknown and is
 * never a loss (FR-007/FR-016). Entries ordered by receipt `(createdAt, intentId)`.
 */
export interface AcceptedCreateLosses {
  readonly count: number;
  readonly unverifiedCount: number;
  readonly entries: readonly AcceptedCreateLossEntry[];
  /**
   * 032 amendment (2026-12-30, contract C3.7, research R13) — carrier attribution: the
   * receipted-vs-not breakdown of the multi-carrier identities THIS run's dispatch-gate
   * carrier-uniqueness check observed. Present ⇔ ≥ 1 multi-carrier identity observed this
   * run; ABSENT otherwise (untouched reports byte-identical). CI condition (f) consumes
   * `receiptedCount` (research R14); unreceipted carriers are environment signal only.
   */
  readonly duplicateCarriers?: DuplicateCarriers;
}

/** 032 amendment C3.7 — one carrier row with its derived attribution (mirrors the
 *  persisted snapshot value verbatim; assembly never re-derives). */
export interface DuplicateCarrierRow {
  readonly issueId?: string;
  readonly issueKey: string;
  readonly title: string;
  readonly receipted: boolean;
}

/** 032 amendment C3.7 — one identity observed multi-carrier this run at the gate. */
export interface DuplicateCarrierEntry {
  readonly taskUuid: string;
  readonly carriers: readonly DuplicateCarrierRow[];
}

/** 032 amendment C3.7 — the breakdown object: `receiptedCount ≤ count`; the unreceipted
 *  count is derived (`count − receiptedCount`), never stored. */
export interface DuplicateCarriers {
  readonly count: number;
  readonly receiptedCount: number;
  readonly entries: readonly DuplicateCarrierEntry[];
}

/**
 * 029 amendment A-029-1 (contracts/run-report-containment-projection.md C13.1) — one
 * CONTAINED intent: escalation (which titles still collide, where the omitted task
 * lives) plus the remediation paths ACTUALLY available for the row. Built from durable
 * ledger rows joined to the current plan — zero tracker reads (C13.1.3).
 */
export interface ContainmentEntry {
  readonly intentId: string;
  readonly taskUuid: string;
  readonly class: "zero-carrier" | "multi-carrier" | "search-failure";
  readonly terminal?: "contained-reambiguated";
  /** Newest stored collision snapshot (C12.4.2); ABSENT for legacy rows without evidence. */
  readonly conflictingTitles?: readonly string[];
  /** 030 C18.1.1 — competing carriers from the NEWEST snapshot (stable-sorted by
   *  `issueKey`); emitted only for evidence-bearing multi-carrier rows, never
   *  fabricated (zero tracker reads). */
  readonly carriers?: readonly { readonly issueKey: string; readonly title: string }[];
  /** Join of the row's plan reference with the current plan (source location). */
  readonly planRef?: { readonly file?: string; readonly line?: number };
  /** Paths actually available: both for post-029 zero-carrier rows; [] when frozen (C13.1.4). */
  readonly remediation: readonly ("source-title-fix" | "intent-release")[];
  /** Pre-029 containment honesty marker: escalation/accounting only, never un-contained (Q3). */
  readonly note?: "legacy-contained";
  readonly reAmbiguityCount?: number;
}

/** 029 — the additive `containments` projection (ABSENT, not empty, when nothing is
 *  contained/observable — converged runs stay byte-identical, FR-011). */
export interface RunContainments {
  readonly count: number;
  readonly byClass: Readonly<Record<string, number>>;
  readonly entries: readonly ContainmentEntry[];
}

/** Options for {@link buildPlanReportJson}. */
export interface PlanReportBuildOptions {
  /** Pipeline-level pass/fail guarantees (e.g. zero-mutation evidence from the build
   *  lane) merged BEFORE the structural assertions the assembler computes itself. */
  readonly assertions?: readonly PlanReportAssertion[];
  /** 025 T024 — apply-lane only: the degradations projection; omitted ⇒ the field is
   *  ABSENT (plan reports never carry it). */
  readonly degradations?: RunDegradations;
  /** 027 T006 — apply-lane only: the reconciliations projection; omitted ⇒ ABSENT. */
  readonly reconciliations?: RunReconciliations;
  /** 029 T026 — apply AND plan/check lanes: the containments projection; omitted ⇒ ABSENT. */
  readonly containments?: RunContainments;
  /** 032 T012 — apply-lane only: the accepted-create losses projection; omitted ⇒ ABSENT. */
  readonly acceptedCreateLosses?: AcceptedCreateLosses;
  /** 031 T006/T015 — the duplicate-title census; OMITTED ⇒ the assembler computes it from
   *  the plan's entries (the projection is ALWAYS present; C3.1). */
  readonly duplicateTitleCensus?: DuplicateTitleCensus;
  /** 039 T019 — discovery's BMAD evidence (DM4); omitted or evidence with zero bmad cells
   *  bound ⇒ `bmadDiscovery` is ABSENT (absent-never-empty, C5.2). */
  readonly bmadEvidence?: BmadDiscoveryEvidence;
}

/**
 * 039 C5 — compose the declared-zero projection from discovery evidence. Present IFF
 * evidence exists AND the plan binds zero bmad task documents; the observation kind
 * degrades from artifacts to markers, and artifacts-kind `seenPaths` name EVERYTHING
 * seen (template skips, claimed-but-empty documents, marker folders — deduplicated,
 * sorted, trailing slashes normalized away).
 */
export function projectBmadDiscovery(
  evidence: BmadDiscoveryEvidence | undefined,
  plan: Plan,
): BmadDiscovery | undefined {
  if (evidence === undefined) return undefined;
  if (evidence.markersSeen.length === 0 && evidence.artifactsSeen.length === 0) return undefined;
  if (plan.entries.some((entry) => entry.frameworkId === "bmad")) return undefined;
  const markers = evidence.markersSeen.map((path) => path.replace(/\/+$/, ""));
  const seen = [...new Set([...evidence.artifactsSeen, ...markers])].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const observations: BmadDiscoveryObservation[] =
    evidence.artifactsSeen.length > 0
      ? [
          {
            kind: "artifacts-seen-none-bound",
            seenPaths: seen,
            reason:
              "BMAD artifacts were sighted under recognized roots but yielded no bindable task documents this run (template trees and grammar-empty documents) — verify the project's BMAD output location and task checkbox grammar",
          },
        ]
      : [
          {
            kind: "markers-seen-no-artifacts",
            seenPaths: seen,
            reason:
              "BMAD marker folders exist at the repository root but no BMAD artifact paths were sighted under recognized roots — verify the project's BMAD output location",
          },
        ];
  return { count: observations.length, observations };
}

/**
 * Assemble the schema-shaped `PlanReportJson` from a frozen `Plan` (009 FR-006/007):
 * project→milestone grouping (milestone = entry `featureName` grouping — the frozen plan
 * shape carries no phase field; "(no milestone)" bucket otherwise), separate `unmapped`
 * section, and the security-assertions block (caller-supplied guarantees plus two
 * COMPUTED structural-exclusion assertions: no raw-text-bearing property name, and every
 * description represented only by a sha256-shaped content hash). Deterministic: groups
 * sort project→milestone ascending, entries keep the plan's deterministic order.
 */
export function buildPlanReportJson(plan: Plan, options?: PlanReportBuildOptions): PlanReportJson {
  const grouped = new Map<string, { project: string; milestone: string; entries: ReportTaskEntry[] }>();
  for (const entry of plan.entries) {
    const project = entry.routing?.project ?? UNASSIGNED_PROJECT;
    const milestone = entry.featureName ?? NO_MILESTONE;
    const key = `${project}${GROUP_SEP}${milestone}`;
    let group = grouped.get(key);
    if (group === undefined) {
      group = { project, milestone, entries: [] };
      grouped.set(key, group);
    }
    group.entries.push(toReportEntry(entry));
  }
  const groups = [...grouped.values()].sort(
    (a, b) => a.project.localeCompare(b.project, "en") || a.milestone.localeCompare(b.milestone, "en"),
  );

  return {
    schemaVersion: 1,
    planId: plan.planId,
    generatedAt: plan.generatedAt,
    repositoryRoot: plan.repositoryRoot,
    guards: {
      fileHashes: Object.fromEntries(
        Object.keys(plan.guards.fileHashes)
          .sort((a, b) => a.localeCompare(b, "en"))
          .map((path) => [path, plan.guards.fileHashes[path] ?? ""]),
      ),
      headCommit: plan.guards.headCommit,
    },
    lowConfidencePresent: plan.lowConfidencePresent,
    // Caller-declared pipeline guarantees first, then the assertions computed here.
    securityAssertions: [...(options?.assertions ?? []), ...structuralAssertions(groups)],
    groups,
    unmapped: plan.unmappedIssues.map(toReportUnmapped),
    // 025 T024 — apply-only projection; ABSENT (not empty) when the lane has none.
    ...(options?.degradations !== undefined ? { degradations: options.degradations } : {}),
    // 027 T006 — apply-only healing projection; ABSENT (not empty) when nothing healed.
    ...(options?.reconciliations !== undefined ? { reconciliations: options.reconciliations } : {}),
    // 029 T026 — containment escalation/accounting; ABSENT (not empty) when nothing is
    // observable (converged runs stay byte-identical, FR-011).
    ...(options?.containments !== undefined ? { containments: options.containments } : {}),
    // 032 T012 (A-032-1) — accepted-create losses + unverified count; ABSENT (not empty)
    // when the run resolved neither (untouched reports byte-identical, FR-015).
    ...(options?.acceptedCreateLosses !== undefined ? { acceptedCreateLosses: options.acceptedCreateLosses } : {}),
    // 031 T006/T015 — census projection; ALWAYS present (contract C3.1: zero is a result).
    duplicateTitleCensus: options?.duplicateTitleCensus ?? computeDuplicateTitleCensus(groups),
    // 036 T016/T023 (contract suppressed-cell-plan-report.md C5) — the suppressed-
    // containers ledger; ABSENT (not empty) when nothing is suppressed. Derived from
    // plan entries so EVERY surface (plan reports and apply run reports, which rebuild
    // from the same plan) renders it identically (C5.4, FR-009).
    ...(() => {
      const rows: SuppressedContainerRow[] = [];
      for (const entry of plan.entries) {
        if (entry.decision !== "suppressed-container" || entry.containerKind === undefined) continue;
        const routing = entry.routing;
        rows.push({
          filePath: entry.filePath,
          taskUuid: entry.taskUuid,
          containerKind: entry.containerKind,
          title: entry.desiredTitle ?? "(untitled container)",
          framework: entry.frameworkId,
          ...(entry.featureName !== undefined ? { featureName: entry.featureName } : {}),
          ...(routing !== undefined ? { teamKey: routing.teamKey, project: routing.project } : {}),
          // C5 (durable-identity posture): a title-lane pairing is NOT a cleanup
          // candidate — only an identity-anchor hit names an issue the tool once made.
          ...(entry.match !== undefined && entry.match.durableIdentity === true ? { issueId: entry.match.issueId } : {}),
          cleanupCandidate: entry.match !== undefined && entry.match.durableIdentity === true,
        });
      }
      return rows.length > 0 ? { suppressedContainers: rows } : {};
    })(),
    // 039 T019 (A-039-3, contract bmad-output-layout.md C5) — the declared-zero BMAD
    // observation; ABSENT (never empty) whenever bmad documents bind or no evidence
    // exists (C5.2). Projected at THIS single seam so every surface agrees (C5.3).
    ...(() => {
      const projection = projectBmadDiscovery(options?.bmadEvidence, plan);
      return projection === undefined ? {} : { bmadDiscovery: projection };
    })(),
    // 038 T022 (contract archive-exclusion-report.md C1.2/C2) — the declared archive-
    // exclusion projection copied VERBATIM from the plan; ABSENT (not empty) when nothing
    // was excluded, so every other report stays byte-identical and the two zero-signal
    // states remain distinguishable (C2.1/C2.2). Derived from the plan so every surface
    // (plan reports and apply run reports, which rebuild from the same plan) carries it.
    ...(plan.archivedPlanExclusions !== undefined && plan.archivedPlanExclusions.count > 0
      ? { archivedPlanExclusions: plan.archivedPlanExclusions }
      : {}),
  };
}

/** Census scope sentinel for entries without a Feature_Name (C2.4: they count as ONE
 * shared pseudo-scope among themselves). */
const CENSUS_NO_FEATURE = "(no feature)";

/**
 * Census computation (031 T015; contract duplicate-title-census.md C2): every assembled
 * entry's screened PRESENTED title (`desiredTitle` — creates + matched cells, post-screening,
 * C2.1) within one team+project container, grouped by the dispatch gate's OWN `normalizeTitle`
 * (C2.2 — no local normalization). A title counts only when occurrences span ≥2 distinct
 * Feature_Names (C2.3); entries without a Feature_Name share the pseudo-scope (C2.4).
 * Entries without routing or without a title cell contribute to no container.
 */
export function computeDuplicateTitleCensus(
  groups: readonly { readonly entries: readonly ReportTaskEntry[] }[],
): DuplicateTitleCensus {
  const containers = new Map<
    string,
    {
      teamKey: string;
      project: string;
      titles: Map<string, { count: number; features: Set<string>; noFeature: number }>;
    }
  >();
  for (const group of groups) {
    for (const entry of group.entries) {
      // 036 T016 (contract C3.2): suppressed container cells never join the census —
      // their titles may be generic ("Tasks") and they can arm no gate.
      if (entry.decision === "suppressed-container") continue;
      if (entry.desiredTitle === undefined || entry.routing === undefined || entry.routing === null) continue;
      const { teamKey, project } = entry.routing;
      const containerKey = `${teamKey}${GROUP_SEP}${project}`;
      let container = containers.get(containerKey);
      if (container === undefined) {
        container = { teamKey, project, titles: new Map() };
        containers.set(containerKey, container);
      }
      const normalized = normalizeTitle(entry.desiredTitle);
      let cell = container.titles.get(normalized);
      if (cell === undefined) {
        cell = { count: 0, features: new Set(), noFeature: 0 };
        container.titles.set(normalized, cell);
      }
      cell.count += 1;
      if (entry.featureName === undefined || entry.featureName === null) {
        cell.features.add(CENSUS_NO_FEATURE);
        cell.noFeature += 1;
      } else {
        cell.features.add(entry.featureName);
      }
    }
  }
  const projects: Array<{
    teamKey: string;
    project: string;
    groups: DuplicateTitleCensus["projects"][number]["groups"];
  }> = [];
  let totalGroups = 0;
  const ordered = [...containers.values()].sort(
    (a, b) => a.teamKey.localeCompare(b.teamKey, "en") || a.project.localeCompare(b.project, "en"),
  );
  for (const container of ordered) {
    const dupGroups = [...container.titles.entries()]
      .filter(([, cell]) => cell.features.size >= 2 || cell.noFeature >= 2) // C2.3 cross-feature; C2.4 pseudo-scope repeats count
      .sort((a, b) => a[0].localeCompare(b[0], "en")) // normalizedTitle order (byte-stable)
      .map(([normalizedTitle, cell]) => ({
        normalizedTitle,
        count: cell.count,
        featureNames: [...cell.features].sort((a, b) => a.localeCompare(b, "en")),
      }));
    if (dupGroups.length === 0) continue; // projects without groups are absent from the projection
    totalGroups += dupGroups.length;
    projects.push({ teamKey: container.teamKey, project: container.project, groups: dupGroups });
  }
  return { totalGroups, projects };
}

/** Structural-exclusion assertions computed over the assembled group entries. */
function structuralAssertions(
  groups: readonly { readonly entries: readonly ReportTaskEntry[] }[],
): PlanReportAssertion[] {
  const entries = groups.flatMap((group) => [...group.entries]);
  const offenders = rawTextBearingProperties(entries);
  const hashShaped = entries.every((entry) => SHA256_HEX.test(entry.descriptionContentHash));
  return [
    {
      guarantee: "no-raw-body-or-description-fields",
      status: offenders.length === 0 ? "pass" : "fail",
      detail:
        offenders.length === 0
          ? "no report property admits raw task-body or issue-description text; content appears only as hashes and screened summaries"
          : `raw-text-bearing properties detected: ${offenders.join(", ")}`,
    },
    {
      guarantee: "description-material-hashed-only",
      status: hashShaped ? "pass" : "fail",
      detail: hashShaped
        ? "every entry's descriptionContentHash is a sha256 hex digest (structural content exclusion)"
        : "one or more entries carry a descriptionContentHash outside the sha256 hex shape",
    },
  ];
}

/**
 * Persist the `StoredPlan` to `plans/<planId>.json` (required for Plan_Reference
 * validation at apply; `storedAt` from the injected clock). T025 implements.
 */
export async function persistPlan(store: StateStore, plan: Plan): Promise<void> {
  assertArtifactId("planId", plan.planId);
  const stored: StoredPlan = { plan, storedAt: store.clock.now().toISOString() };
  await store.writeJson(`plans/${plan.planId}.json`, stored);
}

/**
 * Render the sanitized markdown report from the JSON artifact (project→milestone groups,
 * separate unmapped section, unresolved-conflict surfacing, security-assertions block;
 * no raw bodies/descriptions by construction — structural exclusion: the renderer only
 * ever sees the schema-shaped document, which admits no raw-text field). Contract test
 * T047 asserts both artifacts.
 */
export function renderPlanReportMarkdown(report: PlanReportJson): string {
  const lines: string[] = [];
  lines.push("# Sync Plan Report", "");
  lines.push(`- Plan: \`${report.planId}\``);
  lines.push(`- Generated: ${report.generatedAt}`);
  lines.push(`- Repository: ${report.repositoryRoot ?? "(unknown)"}`);
  lines.push("");

  lines.push("## Security Assertions", "");
  for (const assertion of report.securityAssertions) {
    const detail = assertion.detail === undefined ? "" : ` — ${assertion.detail}`;
    lines.push(`- ${assertion.status.toUpperCase()} — ${assertion.guarantee}${detail}`);
  }
  lines.push("");

  lines.push("## Task Entries", "");
  lines.push("_Grouped by project, then milestone. Raw task bodies and issue descriptions are");
  lines.push("excluded from this report by design — description material appears only as");
  lines.push("content hashes and screened summaries._", "");
  if (report.groups.length === 0) {
    lines.push("_(no task entries — zero-task plan)_", "");
  }
  for (const group of report.groups) {
    lines.push(`### Project: ${group.project}`, "");
    lines.push(`#### Milestone: ${group.milestone}`, "");
    if (group.entries.length === 0) {
      lines.push("_(no entries)_", "");
    }
    // 031 T028 (structural-issue-tree C5.3): the entry order is already file order —
    // rollup → group → leaf. Under `structure` the leaves additionally group under the
    // groupHeading string FOR DISPLAY ONLY (no persisted tree change).
    let lastGroupHeading: string | undefined;
    for (const entry of group.entries) {
      if (entry.groupHeading !== undefined && entry.groupHeading !== lastGroupHeading) {
        lines.push(`##### Group: ${entry.groupHeading}`, "");
      }
      lastGroupHeading = entry.groupHeading;
      lines.push(...renderEntryLines(entry));
    }
    lines.push("");
  }

  lines.push("## Unresolved Conflicts", "");
  const conflictEntries = report.groups
    .flatMap((group) => [...group.entries])
    .filter((entry) => entry.decision === "conflict" || entry.unresolvedConflict === true);
  if (conflictEntries.length === 0) {
    lines.push("_(none)_", "");
  } else {
    lines.push("Entries awaiting human resolution or resolution-mapped this run (009 FR-007;");
    lines.push("FR-005: each entry names conflict type + action + reason via its reasons):", "");
    for (const entry of conflictEntries) {
      const issue = entry.issueId === null || entry.issueId === undefined ? "" : ` (issue \`${entry.issueId}\`)`;
      const awaiting = entry.unresolvedConflict === true ? " · **AWAITING HUMAN MARKER RESOLUTION**" : "";
      lines.push(`- \`${entry.filePath}\` · task \`${entry.taskUuid}\`${issue} — decision \`${entry.decision}\`${awaiting}`);
      lines.push(
        `  - Reasons: ${entry.reasons.length > 0 ? entry.reasons.map((r) => `\`${r}\``).join("; ") : "(none recorded)"}`,
      );
    }
    lines.push("");
  }

  // 029 T026 (FR-004/FR-005, C13.2) — the escalation section renders ONLY when the
  // projection is present (ABSENT posture keeps every other report byte-identical).
  if (report.containments !== undefined) {
    const c = report.containments;
    lines.push("## Contained — Remediation Required", "");
    lines.push(
      "_Contained create intents whose tasks stay omitted from the tracker (029 FR-004)._", "");
    lines.push(
      "_These cells will NOT converge on their own: each names the CURRENT conflicting titles,_", "");
    lines.push(
      "_the source location of the omitted task, and ONLY the remediation paths actually available_", "");
    lines.push("_for the row. Frozen rows are never re-probed, re-dispatched, or reopened on later_", "");
    lines.push("_runs — they stay exactly here until remediated (FR-005)._", "");
    lines.push("");
    lines.push(
      `Contained: ${c.count} (${Object.keys(c.byClass)
        .sort()
        .map((k) => `${k}=${c.byClass[k]}`)
        .join(", ")})`,
      "",
    );
    for (const entry of c.entries) {
      lines.push(
        `- \`${entry.taskUuid}\` (intent \`${entry.intentId}\`) — class \`${entry.class}\` · **contained — remediation required**`,
      );
      if (entry.conflictingTitles !== undefined && entry.conflictingTitles.length > 0) {
        lines.push(`  - Conflicting titles: ${entry.conflictingTitles.map((t) => `\`${t}\``).join(", ")}`);
      }
      // 030 C18.2.1 — a multi-carrier entry NAMES the competing carriers (key + title)
      // straight from the newest ledger snapshot (zero tracker reads).
      if (entry.carriers !== undefined && entry.carriers.length > 0) {
        lines.push(
          `  - Competing carriers: ${entry.carriers.map((carrier) => `\`${carrier.issueKey}\` — \`${carrier.title}\``).join("; ")}`,
        );
      }
      if (entry.planRef !== undefined) {
        const where =
          entry.planRef.file !== undefined
            ? `\`${entry.planRef.file}\`${entry.planRef.line !== undefined ? ` · line ${entry.planRef.line}` : ""}`
            : `line ${entry.planRef.line}`;
        lines.push(`  - Omitted task source: ${where}`);
      }
      if (entry.reAmbiguityCount !== undefined) {
        lines.push(`  - Reproducible — observed ${entry.reAmbiguityCount} times${entry.terminal !== undefined ? ` · terminal \`${entry.terminal}\`` : ""}`);
      } else if (entry.terminal !== undefined) {
        lines.push(`  - Terminal \`${entry.terminal}\``);
      }
      if (entry.note === "legacy-contained") {
        lines.push("  - Legacy containment (evidence-less): escalation and accounting only — never un-contained (clarification Q3, 030 C17.6.3)");
      }
      if (entry.remediation.length === 0) {
        lines.push("  - Remediation: none available for this class — the containment stands permanently (FR-010)");
      } else if (entry.class === "multi-carrier" && entry.carriers !== undefined && entry.carriers.length > 0) {
        // 030 C18.2.1 — both exits for evidence-bearing multi-carrier rows, with the
        // rename guidance phrased for the carrier shape the entry just named.
        lines.push(
          "  - Remediation: rename the task in its source file (or resolve the duplicate issues out of band) — an evidence change un-contains on the next gated apply,",
        );
        lines.push(
          `    or record one authorized retry cycle now: \`task-linear-sync intent-release ${entry.intentId}\` (zero creates — the retry adopts a single remaining carrier, re-contains a still-competing set, or reclassifies on proven absence)`,
        );
      } else {
        lines.push(
          "  - Remediation: rename the task in its source file so its title no longer collides, then run apply",
        );
        lines.push(`    (\`source-title-fix\`); or record one retry cycle: \`task-linear-sync intent-release ${entry.intentId}\``);
      }
    }
    lines.push("");
  }

  // 031 T015 (FR-010, contract C3.2) — the census section renders IFF ≥1 group: the
  // markdown absence ≠ zero distinction (the JSON projection always carries the result).
  if (report.duplicateTitleCensus.totalGroups >= 1) {
    const census = report.duplicateTitleCensus;
    lines.push("## Duplicate Title Census", "");
    lines.push("_Planned presented titles colliding ACROSS features inside one project (031 FR-010)._");
    lines.push("_Read-only planning projection in the dispatch gate's normalization — nothing here_");
    lines.push("_is transmitted to the tracker._", "");
    lines.push(`Cross-feature duplicate title groups: ${census.totalGroups}`, "");
    for (const project of census.projects) {
      lines.push(`### Project: ${project.project} (team \`${project.teamKey}\`)`, "");
      for (const group of project.groups) {
        lines.push(
          `- \`${group.normalizedTitle}\` ×${group.count} — features: ${group.featureNames.map((f) => `\`${f}\``).join(", ")}`,
        );
      }
      lines.push("");
    }
  }

  // 036 T016 (contract suppressed-cell-plan-report.md C5.2) — the ledger renders IFF
  // the projection is present; cleanup candidates carry their tracker reference and
  // the flag-only posture (the tool never closes/deletes — FR-007).
  if (report.suppressedContainers !== undefined) {
    lines.push("## Suppressed Containers", "");
    lines.push("_Container entries kept OUT of the tracker by `containerIssuePolicy: \"suppress\"` (036)._");
    lines.push("_Rows are informational: they change no exit code and transmit nothing. Cleanup_");
    lines.push("_is operator-driven — the tool never closes, deletes, or updates a candidate._", "");
    for (const row of report.suppressedContainers) {
      const feature = row.featureName === undefined ? "" : ` · feature \`${row.featureName}\``;
      lines.push(`- \`${row.filePath}\` · task \`${row.taskUuid}\` — kind \`${row.containerKind}\`${feature}`);
      lines.push(`  - Title (display only): \`${row.title}\``);
      if (row.cleanupCandidate && row.issueId !== undefined) {
        const where =
          row.teamKey !== undefined && row.project !== undefined ? `team \`${row.teamKey}\` · project \`${row.project}\`` : "";
        lines.push(`  - **Cleanup candidate** — an existing issue \`${row.issueId}\`${where === "" ? "" : ` (${where})`} is never updated again; close or delete it by hand if desired`);
      }
    }
    lines.push("");
  }

  // 039 T019 (contract bmad-output-layout.md C5) — the declared-zero observation renders
  // IFF present; paths only, informational — it gates no exit code and transmits nothing.
  if (report.bmadDiscovery !== undefined) {
    lines.push("## BMAD Discovery", "");
    lines.push("_BMAD evidence was sighted but ZERO bmad task documents bound this run (039)._");
    lines.push("_Informational: no exit code, decision, or remediation changes because of_");
    lines.push("_this section — verify the project's BMAD output location and task grammar._", "");
    for (const observation of report.bmadDiscovery.observations) {
      lines.push(`- \`${observation.kind}\` — ${observation.seenPaths.length} path(s) sighted`);
      lines.push(`  - Reason: ${observation.reason}`);
      for (const path of observation.seenPaths) {
        lines.push(`  - \`${path}\``);
      }
    }
    lines.push("");
  }

  // 038 T022 (contract archive-exclusion-report.md C1.1/C2) — the declared exclusion
  // renders IFF present: the count and the filenames make "archived plans excluded" a
  // self-explanatory report state instead of a silent zero. Read-only; transmits nothing.
  if (report.archivedPlanExclusions !== undefined) {
    lines.push("## Archived Plan Exclusions", "");
    lines.push(
      `_${report.archivedPlanExclusions.count} archived plan${report.archivedPlanExclusions.count === 1 ? "" : "s"} excluded by \`archivedPlansPolicy: "exclude"\` (038)._`,
    );
    lines.push("_Documents beneath `docs/archive/plans/` only — live plans, every other adapter,_", "_and tracker behavior are unaffected._", "");
    for (const file of report.archivedPlanExclusions.files) {
      lines.push(`- \`${file}\``);
    }
    lines.push("");
  }

  lines.push("## Unmapped Issues", "");
  lines.push("_Issues with no task mapping (009 FR-007)._", "");
  if (report.unmapped.length === 0) {
    lines.push("_(none)_", "");
  }
  for (const issue of report.unmapped) {
    const parent = issue.parentMapped ? " · descendant mapped" : "";
    lines.push(`- \`${issue.issueId}\` — ${issue.title} (team \`${issue.teamKey}\` · project \`${issue.project}\`${parent})`);
  }
  lines.push("");
  return lines.join("\n");
}

/** One task entry as markdown bullet lines — durable ids + machine labels only. */
function renderEntryLines(entry: ReportTaskEntry): string[] {
  const lines: string[] = [];
  const issue = entry.issueId === null || entry.issueId === undefined ? "" : ` (issue \`${entry.issueId}\`)`;
  lines.push(`- \`${entry.filePath}\` · task \`${entry.taskUuid}\`${issue}`);
  const feature =
    entry.featureName === null || entry.featureName === undefined ? "" : ` · feature \`${entry.featureName}\``;
  const awaiting = entry.unresolvedConflict === true ? " · **AWAITING HUMAN MARKER RESOLUTION**" : "";
  lines.push(`  - Decision: \`${entry.decision}\` · framework \`${entry.framework}\`${feature}${awaiting}`);
  // 026 C4.2 — the markdown carries the screened desired title when the cell writes one
  // (byte-equal to the apply-lane write, SC-005; screener-passed like every report string).
  if (entry.desiredTitle !== undefined) {
    lines.push(`  - Desired title: \`${entry.desiredTitle}\``);
  }
  lines.push(
    `  - Confidence: ${entry.confidence} (score ${entry.score}, margin ${entry.margin})` +
      ` · low-confidence gate: ${entry.lowConfidenceGateStatus}`,
  );
  lines.push(`  - Reasons: ${entry.reasons.length > 0 ? entry.reasons.map((r) => `\`${r}\``).join("; ") : "(none)"}`);
  lines.push(`  - Changed fields: ${entry.changedFields.length > 0 ? entry.changedFields.join(", ") : "(none)"}`);
  lines.push(`  - Description content hash: \`${entry.descriptionContentHash}\``);
  if (entry.expectedMarkdownChanges.length > 0) {
    lines.push("  - Expected markdown changes:");
    for (const change of entry.expectedMarkdownChanges) {
      lines.push(`    - ${change}`);
    }
  }
  if (entry.alternatives.length > 0) {
    const alts = entry.alternatives
      .map((alt) => `\`${alt.issueId}\` (score ${alt.score}, ${alt.mapped ? "mapped" : "unmapped"})`)
      .join("; ");
    lines.push(`  - Match alternatives: ${alts}`);
  }
  if (entry.routing !== null && entry.routing !== undefined) {
    const prefix = entry.routing.matchedPrefix === null ? "" : ` · prefix \`${entry.routing.matchedPrefix}\``;
    lines.push(
      `  - Routing: team \`${entry.routing.teamKey}\` · project \`${entry.routing.project}\`${prefix}` +
        ` · defaulted: ${entry.routing.defaulted ? "yes" : "no"}`,
    );
  }
  if (entry.attachmentUrls !== undefined && entry.attachmentUrls.length > 0) {
    lines.push(`  - Attachment URLs: ${entry.attachmentUrls.join(", ")}`);
  }
  return lines;
}

/**
 * Write the paired PLAN report artifacts to `reports/<runId>/` (screened; frozen
 * `writeRunReports` posture — blocking findings refuse the write entirely, and
 * secret-keyed material is refused via the same built-in guard). Plan builds do NOT
 * touch `last-run.json` (only applies/rollbacks produce run markers — R13), which is
 * why this path cannot route through `writeRunReports` itself. T025 implements.
 */
export async function writePlanReportArtifacts(
  store: StateStore,
  runId: string,
  report: PlanReportJson,
  markdown: string,
  screener: SecurityScreener,
): Promise<ReportPaths> {
  assertArtifactId("runId", runId);
  const jsonScreened = screener.screen(canonicalJson(report));
  const markdownScreened = screener.screen(markdown);

  const blocked = [...jsonScreened.blocked, ...markdownScreened.blocked];
  if (blocked.length > 0) {
    throw new ReportScreeningError(
      `plan report propagation blocked by security screening: ${blocked.join(", ")}`,
    );
  }
  const prefix = store.config.personalKeyPrefix;
  if (
    containsSecretShapedMaterial(jsonScreened.output, prefix) ||
    containsSecretShapedMaterial(markdownScreened.output, prefix)
  ) {
    throw new ReportScreeningError("plan report contains secret-keyed material — refusing to write reports");
  }

  const jsonRel = `reports/${runId}/report.json`;
  const markdownRel = `reports/${runId}/report.md`;
  await store.writeText(jsonRel, jsonScreened.output);
  await store.writeText(markdownRel, markdownScreened.output + (markdownScreened.output.endsWith("\n") ? "" : "\n"));
  return { json: join(store.root, jsonRel), markdown: join(store.root, markdownRel) };
}

/**
 * Deterministic plan-report runId under the injected clock (research R13/R14): delegates
 * to `deriveRunId` (ops.ts, `sha256(planId ‖ clock.now().iso ‖ seq)`) with the plan-report
 * discriminator `seq = 0`, so the pipeline and this helper never fork the convention.
 * Throws until T040 implements `deriveRunId` (stub discipline).
 */
export function derivePlanReportRunId(planId: string, clock: Clock): string {
  return deriveRunId(planId, clock, 0);
}

/**
 * Write the paired RUN report (apply/rollback) at `reports/<runId>/` and atomically
 * update `last-run.json` via the frozen `writeRunReports` (frozen `LastRunMarker`,
 * data-model §13; T045; integration T037 asserts the abort marker). Screening and the
 * secret-material guard run inside the frozen writer; US1 plan reports must NOT use this
 * path (no marker for read-only plan runs — R13). Implemented; exercised by T045/US2.
 */
export async function writeRunReportWithMarker(
  store: StateStore,
  runId: string,
  report: PlanReportJson,
  markdown: string,
  screener: SecurityScreener,
  marker: Omit<LastRunMarker, "reportPaths" | "completedAt">,
): Promise<LastRunMarker> {
  assertArtifactId("runId", runId);
  return writeRunReports(store, runId, { json: report, markdown }, screener, marker);
}
