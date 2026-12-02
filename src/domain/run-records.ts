/**
 * Run-record shapes (frozen — behavior 008/010; shape here).
 * Mirror: data-model.md §10–14, contracts/run-state.md.
 */
import type { Checkpoint } from "./checkpoint.js";

/** Per-step resumability state (008). */
export type AuditStepState = "pending" | "applied" | "rolled-back" | "conflict-halted";

/** One per planned op incl. attachment upserts (target issue, URL, prior metadata). */
export interface AuditOperation {
  readonly opId: string;
  readonly kind: string;
  /** Target issue of the operation. */
  readonly targetIssueId: string;
  /** Deterministic attachment URL touched (canonical or continuation). */
  readonly attachmentUrl?: string;
  /** Attachment metadata prior to the operation (rollback material). */
  readonly priorMetadata?: Readonly<Record<string, string | number>>;
  readonly stepState: AuditStepState;
}

/**
 * Audit manifest (data-model §10). Encryption envelope + expiry rules in state/manifest.ts;
 * a manifest-disabled run has no journal and rollback MUST refuse (gate MANIFEST_UNJOURNALED).
 */
export interface AuditManifest {
  readonly runId: string;
  /** ISO-8601. Drives expiry; duplicated in the unencrypted envelope header (R9). */
  readonly createdAt: string;
  readonly repoRoot: string;
  readonly planId: string;
  /** Rollback material. */
  readonly fileBackups: ReadonlyArray<{
    readonly path: string;
    readonly beforeContentHash: string;
    readonly beforeContent: string;
  }>;
  readonly checkpointBefore: readonly Checkpoint[];
  readonly operations: readonly AuditOperation[];
}

/**
 * 025 R4: `failed` is terminal, audit-retained, and NOT replay-blocking — written ONLY
 * when the create call threw an error recognized by name as `TrackerConfigError` (a
 * nothing-dispatched, pre-dispatch identity failure). The replay guard consults
 * `pending`/`indeterminate` only, so a `failed` intent never blocks a fresh attempt; the
 * row is never deleted (append-only audit posture). `indeterminate` stays reserved for
 * genuine post-dispatch ambiguity (FR-003/FR-009).
 */
export type CreateIntentStatus = "pending" | "confirmed-created" | "indeterminate" | "reconciled" | "failed";

/**
 * 027 FR-001 — record-time classification of an ambiguous create. A FAILED carrier
 * search is its own class: zero results and a failed lookup must never share a terminal
 * (the 0.9.0 collapse this feature heals). Absent on a row ⇒ the row predates feature
 * 027's classification path: it is NEVER re-classified, re-probed, or re-dispatched and
 * keeps the 0.9.0 containment posture byte-identically (FR-002, clarified 2026-12-01).
 */
export type CreateIntentAmbiguityClass = "zero-carrier" | "multi-carrier" | "search-failure";

/**
 * 027 FR-012 — the resolution lifecycle of a recorded ambiguity (paired with
 * `ambiguityClass`; research R3). Terminal values are never rewritten:
 * `re-resolvable` (later gated applies re-attempt identity resolution),
 * `permanently-contained` (multi-carrier, or the ambiguous outcome of a guarded
 * re-dispatch — never adopted, never re-dispatched again),
 * `reconciled-by-adoption` (a later run found exactly one carrier and adopted it),
 * `guarded-re-dispatch-granted` (the original intent's one evidence-guarded re-dispatch
 * was dispatched under a spawned intent — terminal trail for THIS row).
 */
export type CreateIntentResolution =
  | "re-resolvable"
  | "permanently-contained"
  | "reconciled-by-adoption"
  | "guarded-re-dispatch-granted";

/**
 * 027 FR-005/FR-012 — the evidence-guard record. On the GRANTING row: the two fresh
 * same-run zero-carrier observations (re-resolution probe + immediate pre-dispatch
 * re-check) and the spawned intent the re-dispatch rode. On the SPAWNED row:
 * `bornOfGuardedAttempt` marks the row whose ambiguous or interrupted outcome hardens
 * to permanent containment (FR-007 — a second re-dispatch is structurally impossible).
 */
export interface CreateIntentGuard {
  readonly bornOfGuardedAttempt?: true;
  readonly evidence?: {
    /** Run that gathered the evidence (both stamps fall inside the SAME run, FR-008). */
    readonly runId: string;
    /** ISO-8601 — re-resolution probe observation (zero carriers). */
    readonly observedAt: string;
    /** ISO-8601 — fresh absence re-check immediately preceding the dispatch. */
    readonly recheckAt: string;
  };
  readonly spawnedIntentId?: string;
}

/** 027 FR-012 — one append-only lifecycle transition entry within a row. */
export interface CreateIntentTransition {
  /** ISO-8601, injected clock. */
  readonly at: string;
  /** `classified` | `re-resolved` | `reconciled-by-adoption` | `guard-granted` | `contained` | `delegated-to-guarded-re-dispatch` | `known-failure-replay-allowed` | `re-ambiguity-observed` | `contained-reambiguated` (028). */
  readonly kind: string;
  /** Audit-quality, sanitized + screened. */
  readonly cause: string;
}

/**
 * 028 contracts/reambiguity-ledger.md C9 — one identical-ambiguity re-observation entry
 * (research D2/D7). Appended ONLY through `appendReAmbiguityObservation` in the SAME
 * atomic write as the count increment; the `idempotencyKey`
 * (`<intentId>|<runId>|<observationKind>`) appears at most once per row, so a resumed or
 * replayed run observes without double-counting. `alternate-channel-search` entries
 * record the attempt outcome and NEVER increment the count (C9.2.4).
 */
export interface ReAmbiguityTrailEntry {
  /** 1-based append order within `trail`. */
  readonly seq: number;
  /** ISO-8601, injected clock. */
  readonly observedAt: string;
  readonly class: CreateIntentAmbiguityClass;
  readonly trigger: "post-dispatch-carrier-search" | "guarded-redispatch-carrier-search" | "alternate-channel-search";
  readonly idempotencyKey: string;
  /** Only on the recognition entry (C11.3.3 — at most one per row for its lifetime). */
  readonly alternateChannel?: AlternateChannelAttempt;
}

/**
 * 028 contract C11 — the ONE bounded alternate-channel candidate-resolution attempt
 * (data-model §3). Constraints: `identityConfirmed <= candidates`; adoption
 * (`outcome: "adopted"`) requires `identityConfirmed === 1` — title/candidate matching
 * only PROPOSES, the durable identity carrier confirms (007 FR-004).
 */
export interface AlternateChannelAttempt {
  readonly attemptedAt: string;
  readonly channel: "capability-search" | "container-enumeration" | "skipped-no-capability";
  readonly candidates: number;
  readonly identityConfirmed: number;
  readonly outcome: "adopted" | "contained-multi-carrier" | "no-confirmation" | "search-failed" | "skipped";
}

/**
 * 028 contract C10.1 — the additive attributes a re-ambiguity run/cell carries toward the
 * report projection (keyed by taskUuid at the outcome site, copied verbatim onto the
 * existing `create-indeterminate` entry — no new `kind`, no aggregate change).
 */
export interface ReAmbiguityAttributes {
  readonly intentId: string;
  readonly reAmbiguityCount: number;
  readonly ambiguityClass: CreateIntentAmbiguityClass;
  /** Create dispatches for the intent chain (original + guarded) — always 2 (C10.1.3). */
  readonly attemptCount: number;
  readonly terminal?: "contained-reambiguated";
}

/** 028 — the reproducibility record linked to the ORIGINAL classification (C9.1.2). */
export interface ReAmbiguityRecord {
  /** The class originally recorded (never re-pointed). */
  readonly originalClass: CreateIntentAmbiguityClass;
  /** ISO-8601 of the FIRST identical-observation recognition. */
  readonly firstObservedAt: string;
  readonly lastObservedAt: string;
  readonly alternateChannel?: AlternateChannelAttempt;
  /** The intent row whose recorded ambiguity was re-observed (the guarded-attempt parent). */
  readonly linkedIntentId?: string;
}

/**
 * Create-intent bookkeeping (FR-004, R10). `pending` persisted durably BEFORE the create
 * attempt; `reconciled` written by 008; indeterminate creates are never auto-replayed.
 * Feature-027 fields are ADDITIVE-optional (research R2): pre-027 rows simply lack them,
 * which is the era discriminator for the FR-002 legacy posture. Rows are never deleted.
 */
export interface CreateIntent {
  /** Unique per attempt. */
  readonly intentId: string;
  readonly runId: string;
  /** Indexed for reconciliation (008). */
  readonly taskUuid: string;
  readonly targetTeamKey: string;
  readonly targetProject: string;
  readonly status: CreateIntentStatus;
  /** ISO-8601, injected clock. */
  readonly createdAt: string;
  /** ISO-8601, injected clock. */
  readonly updatedAt: string;
  /** 027 — record-time ambiguity class (absent ⇒ pre-027 legacy record, FR-002). */
  readonly ambiguityClass?: CreateIntentAmbiguityClass;
  /** 027 — resolution lifecycle marker (research R3). */
  readonly resolution?: CreateIntentResolution;
  /** 027 — audit-quality sanitized cause recorded with the class. */
  readonly ambiguityCause?: string;
  /** 027 — evidence-guard record (FR-005/FR-007/FR-012). */
  readonly guard?: CreateIntentGuard;
  /** 027 — the original intent a guarded re-dispatch row was spawned from (R4). */
  readonly spawnedFromIntentId?: string;
  /** 027 — append-only transition trail within the row (FR-012). */
  readonly transitions?: readonly CreateIntentTransition[];
  /**
   * 028 (contracts/reambiguity-ledger.md C9) — ALL fields below are additive-optional:
   * ABSENT on every pre-028 row and on rows that never re-ambiguate (C9.1.1, absent ⇒
   * serialization byte-identical). `reAmbiguous === true` is the machine discriminator
   * distinguishing a reproducible failure from a first-time ambiguity (contract C10.1.2).
   */
  readonly reAmbiguous?: true;
  /** ≥ 2 whenever `reAmbiguous` is present; monotonic; one increment per atomic append. */
  readonly reAmbiguityCount?: number;
  readonly reAmbiguity?: ReAmbiguityRecord;
  /** Append-only, `seq`-ordered re-observation trail (C9.2). */
  readonly trail?: readonly ReAmbiguityTrailEntry[];
  /**
   * Additive terminal marker (C9.3) complementing `status`/027 `resolution` — frozen by
   * design: never re-probed, never reopened, zero per-run tracker reads.
   */
  readonly terminal?: "contained-reambiguated";
}

/** Dedup-queue record (behavior 010; single deduplicated record, 001 R13 thresholds). */
export interface PendingJob {
  /** ISO-8601, injected clock. */
  readonly enqueuedAt: string;
  readonly trigger: string;
  readonly claim: { readonly workerId: string; readonly claimedAt: string } | null;
}

/** last-run.json — updated whenever a run produces a report (FR-005) / queued run completes (010). */
export interface LastRunMarker {
  readonly runId: string;
  readonly outcome: "completed" | "failed" | "aborted";
  /** ISO-8601, injected clock. */
  readonly completedAt: string;
  readonly reportPaths: { readonly json: string; readonly markdown: string } | null;
  readonly notificationSuppressed: boolean;
}

/** Advisory run lock record at lock.json (acquisition/takeover rules R8 in state/lock.ts). */
export interface RunLockRecord {
  readonly runId: string;
  readonly pid: number;
  /** ISO-8601 UTC, injected clock. */
  readonly acquiredAt: string;
}

/** Hook Definition: scaffolded agent-hook file (framework-specific dir, `command` action). */
export interface HookDefinition {
  readonly action: "command";
  /** Enqueue entry point invoked by the hook. */
  readonly command: string;
  /** Framework-specific directory the definition is scaffolded into. */
  readonly directory: string;
}

/**
 * Hook Block: marker-bounded managed region inside a git hook script — managed start/end
 * marker lines plus enclosed enqueue invocation; content outside markers preserved
 * byte-for-byte (behavior 010; shape frozen here).
 */
export interface HookBlock {
  readonly startMarker: string;
  readonly endMarker: string;
  readonly enclosedCommand: string;
}
