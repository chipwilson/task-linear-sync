/**
 * Engine entry-point signatures (frozen; 008 implements the engine behind these). CLI (009),
 * queue worker (010), and agent tool (012) are callers — the one-engine rule (constitution V)
 * is a contract property, not a suggestion.
 * Mirror: contracts/engine-gates.md.
 */
import type { Plan, PlanDecision } from "../domain/plan.js";
import type { CreateIntentAmbiguityClass, ReAmbiguityAttributes } from "../domain/run-records.js";
import type { GateFailure, GateRequest } from "../gates/gates.js";
import type { LinearPort } from "./linear-port.js";

/** Everything injectable — hermetic (Principle VI). */
export interface EngineDependencies {
  readonly port: LinearPort;
  readonly config: import("../config/schema.js").ResolvedConfig;
  readonly state: import("../state/paths.js").StateStore;
  readonly clock: import("../state/clock.js").Clock;
  readonly screener: SecurityScreener;
}

/** Repository root + mode hint; semantics owned by 008. */
export interface BuildPlanOptions {
  readonly repositoryRoot: string;
  readonly mode?: "bootstrap" | "sync";
}

export interface OperationOutcome {
  readonly taskUuid: string;
  readonly decision: PlanDecision;
  readonly status: "applied" | "skipped" | "failed";
  readonly issueId?: string;
  /** Sanitized, screened. */
  readonly detail?: string;
}

/**
 * One honesty finding of an apply run (025 data-model §3; contracts/run-verdict-and-exit.md).
 * `create-lost` = a failed create (incl. the pre-dispatch `TrackerConfigError` class);
 * `create-indeterminate` = genuine post-dispatch containment; `channel-not-applied` = a
 * plan-asserted mutable channel that neither wrote nor converged during the mutation pass
 * (live-already-equal counts as converged — no finding). Findings are sanitized + screened
 * and append-only per run; they drive the `degraded` verdict (R5) and the report's
 * Degradations section.
 */
export interface DegradationFinding {
  readonly taskUuid: string;
  readonly kind: "create-lost" | "create-indeterminate" | "channel-not-applied";
  /** Set ONLY for `channel-not-applied` (FR-008 per-field visibility); null otherwise. */
  readonly field: "title" | "description" | "state" | null;
  /** Sanitized + screened; names the discriminator (e.g. `TrackerConfigError: …`). */
  readonly cause: string;
  /**
   * 028 contract C10.1 — additive re-ambiguity attributes (present only on recognized
   * `create-indeterminate` findings); projected onto the report entry unchanged.
   */
  readonly reambiguity?: ReAmbiguityAttributes;
  /**
   * 029 contract C13.3.2 — the finding's intent is CONTAINED (presently
   * permanently-contained); additive attributes on the EXISTING entry (no new `kind`,
   * no aggregate-meaning change). The full escalation lives in `containments`.
   */
  readonly contained?: true;
  readonly containmentClass?: CreateIntentAmbiguityClass;
  /**
   * 030 contract C15.3.3 — the cell's pair carries DISAGREEING feature components (plan
   * task `featureName` versus the carrier-derived component), so the title write was
   * suppressed (C15.3.2); additive attributes on the EXISTING `channel-not-applied`
   * entry (no new `kind`, no aggregate-meaning change), present every run until resolved
   * at the source.
   */
  readonly featureIdentity?: { readonly expectedFeature: string; readonly actualFeature: string };
}

export interface ApplyResult {
  readonly runId: string;
  /**
   * `degraded` (025 R5): the run COMPLETED but carries ≥1 DegradationFinding (failed /
   * indeterminate creates, or a planned, not-applied channel). Derived inside the engine
   * — every surface (CLI, programmatic API, queue runner, MCP) passes it through with
   * zero surface-specific logic (constitution V).
   */
  readonly status: "applied" | "degraded" | "aborted" | "refused";
  /** Populated when status === "refused"; all failures reported together (complete listing). */
  readonly gateFailures: readonly GateFailure[];
  readonly operations: readonly OperationOutcome[];
  readonly reportPaths?: { readonly json: string; readonly markdown: string };
}

export interface RollbackResult {
  readonly runId: string;
  readonly status: "rolled-back" | "partial" | "refused";
  /** MANIFEST_UNJOURNALED / MANIFEST_EXPIRED refusals. */
  readonly refusal?: GateFailure;
  readonly reversedOperations: number;
}

/** Security screener surface (behavior owned by the engine run; shape frozen here). */
export interface SecurityScreener {
  /**
   * Blocking findings (secrets/PII classes) ⇒ propagation of affected content is aborted;
   * non-blocking findings (emails, review terms) redact/annotate per constitution.
   */
  screen(text: string): {
    readonly output: string;
    /** Category labels of blocking findings. */
    readonly blocked: readonly string[];
    /** All finding labels (blocking and non-blocking). */
    readonly findings: readonly string[];
  };
}

/**
 * The Sync Engine contract. buildSyncPlan is READ-ONLY: zero tracker mutations, zero
 * repository writes (constitution I). applySyncPlan is THE single mutating entry;
 * enforcement order (normative, engine-gates.md):
 *   1. gates (GateRequest → GateFailure[]; all failures reported together);
 *   2. advisory lock acquisition (run-state.md; LOCK_HELD on loss);
 *   3. plan stability re-check (guards + per-issue snapshot re-fetch → abort, no mutation);
 *   4. manifest complete-before-first-mutation (or MANIFEST_UNJOURNALED refusal for
 *      rollback; manifest-disabled applies proceed unjournaled per spec);
 *   5. mutations (screened, journaled, create-intent-before-attempt, parent-before-child).
 */
export interface SyncEngine {
  buildSyncPlan(o: BuildPlanOptions): Promise<Plan>;
  applySyncPlan(plan: Plan, gates: GateRequest): Promise<ApplyResult>;
  /**
   * Rolls back a journaled run; refuses (MANIFEST_UNJOURNALED / MANIFEST_EXPIRED) rather
   * than proceeding unjournaled. Resumable; history never rewound (008 FR-013..016).
   */
  rollbackRun(runId: string): Promise<RollbackResult>;
  /**
   * 029 C14.3 — grant an operator release for a post-029 contained zero-carrier
   * intent (the `intent-release` command's only delegate). Preconditions throw
   * `EngineError` with clean diagnostics (C14.3.2); ZERO tracker calls (C14.3.3).
   */
  releaseContainedIntent(
    target: { intentId: string } | { taskUuid: string },
    options?: { actor: string; reason?: string },
  ): Promise<{ readonly intentId: string; readonly releaseKey: string; readonly actor: string; readonly reason?: string }>;
}
