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

/**
 * 028 — the reproducibility record linked to the ORIGINAL classification (C9.1.2).
 */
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
 * 030 data-model §2 (contract C17.1.1) — one COMPETING CARRIER of a multi-carrier
 * containment: captured from the same observed candidate set that produced the
 * classification (the containment moment is the only time the full set exists).
 * `issueId` is honest-optional (an observed candidate may lack the durable id);
 * `issueKey`/`title` are always present. Carrier arrays are stable-sorted by `issueKey`.
 */
export interface ContainmentCarrier {
  readonly issueId?: string;
  readonly issueKey: string;
  readonly title: string;
  /**
   * 032 amendment (contracts/run-report-accepted-create-losses.md C3.7, research R12) —
   * carrier attribution, derived AT OBSERVATION TIME and persisted in the snapshot written
   * then: `true` ⇔ the carrier's durable `issueId` matches an accepted-create receipt of
   * the CURRENT run (this run created it — duplicate-storm responsibility with the
   * dispatch path); `false` ⇒ an external/leftover row (predates or bypasses this run),
   * reported as such, never repaired, never touched. A carrier without `issueId` can
   * never match ⇒ false (honest default). ABSENT ⇒ pre-amendment snapshot (era marker —
   * never retro-filled, re-serializes byte-identically).
   */
  readonly receipted?: boolean;
}

/**
 * 029 data-model §2 (contract C12.1) — the structured containment evidence written ONLY
 * at a terminal containment write (post-029). Its PRESENCE is the era marker for
 * remediation eligibility (research D8 — structural, never clock/feature-version).
 * Written exactly once per row (first containment) and never re-pointed (C12.1.1);
 * later retry cycles append evidence SNAPSHOTS as trail entries. Absent ⇒ the row's
 * serialization stays byte-identical (028 additive-optional discipline, C12.1.3) and
 * the row enjoys the unchanged legacy immutability (C12.2.3, clarification Q3).
 * V1 (029 form): search-failure rows never gain the block (FR-010, research D2).
 * V1 (030 amendment, C17.1.1): `class` widens to `"zero-carrier" | "multi-carrier"`;
 * `carriers` is present ⇔ `class === "multi-carrier"` on that snapshot (non-empty,
 * stable-sorted by `issueKey`) — zero-carrier snapshots never gain it. Pre-030
 * multi-carrier rows (count-in-prose only) gain NOTHING retroactively (C17.1.3):
 * absent ⇒ byte-identical.
 */
export interface ContainmentEvidence {
  readonly class: "zero-carrier" | "multi-carrier";
  /** The screened presentation title actually dispatched (what a candidate would carry). */
  readonly dispatchedTitle: string;
  /** Normalized title(s) observed in collision at containment time — stable-sorted; frozen history. */
  readonly collisionTitles: readonly string[];
  /**
   * 030 (C17.1.1) — the competing carrier set, written ONLY by the multi-carrier
   * terminal write and its re-containment snapshots. ABSENT ⇒ serialization omits
   * the key (every pre-030 row re-serializes byte-identically, C17.1.3).
   */
  readonly carriers?: readonly ContainmentCarrier[];
  readonly planRef: {
    /** Durable task identity (positional — never re-minted by a title edit). */
    readonly taskUuid: string;
    /** Source location known at containment time. */
    readonly file?: string;
    readonly line?: number;
  };
  /** ISO-8601, injected clock. */
  readonly containedAt: string;
  readonly containedRunId: string;
}

/** 029 data-model §4 — the ONLY two triggers that may lift a post-029 zero-carrier containment (FR-003). */
export type UncontainmentTrigger = "evidence-change" | "operator-release";

/**
 * 029 data-model §3 — the five NEW append-only trail entry kinds (contract C12.3/C12.4),
 * joined to the existing `ReAmbiguityTrailEntry` vocabulary (whose shape is UNCHANGED —
 * those entries carry no `kind` discriminator). `seq`/`at` discipline mirrors C9.2:
 * `seq` is 1-based append order, `at` is injected-clock ISO-8601, arrays only grow (C12.5.2).
 */
export interface ReleaseRecordedTrailEntry {
  readonly kind: "release-recorded";
  readonly seq: number;
  readonly at: string;
  /** `${intentId}|${releasedRunTokenOrCommandId}` — replay-stable pairing key (C12.3.3). */
  readonly idempotencyKey: string;
  /** Screened operator identity; never credentials (C12.3.4). */
  readonly actor: string;
  /** Optional screened, non-matching prose (C12.3.4). */
  readonly reason?: string;
}

export interface ReleaseConsumedTrailEntry {
  readonly kind: "release-consumed";
  readonly seq: number;
  readonly at: string;
  /** Pairs 1:1 with a `release-recorded` key — a consumed release is never re-honored (C12.3.2). */
  readonly idempotencyKey: string;
  readonly runId: string;
}

export interface UncontainedTrailEntry {
  readonly kind: "uncontained";
  readonly seq: number;
  readonly at: string;
  readonly trigger: UncontainmentTrigger;
  /** Audit snapshot of the decision evidence (data-model §3). */
  readonly evidence: {
    readonly currentTitle: string;
    readonly collisionTitlesAtDecision: readonly string[];
  };
  readonly runId: string;
}

export interface RetryCycleLandedTrailEntry {
  readonly kind: "retry-cycle-landed";
  readonly seq: number;
  readonly at: string;
  readonly trigger: UncontainmentTrigger;
  readonly runId: string;
  /** Reuses the existing reconciliation modes (C13.3.3). */
  readonly mode: "carrier-adopted" | "guarded-re-dispatch-landed";
}

export interface RetryCycleRecontainedTrailEntry {
  readonly kind: "retry-cycle-recontained";
  readonly seq: number;
  readonly at: string;
  readonly trigger: UncontainmentTrigger;
  readonly runId: string;
  /**
   * The FRESH evidence snapshot of the re-containment (current collision titles —
   * escalation names the NEWEST snapshot, C12.4.2/FR-005). Absent when the cycle ended
   * without block-shaped evidence; from 030 the snapshot may also be multi-carrier with
   * a structured `carriers` set (C17.1.2).
   */
  readonly evidence?: ContainmentEvidence;
}

/**
 * 030 data-model §3 (contract C17.5.1, clarification Q2) — the class-transition record:
 * appended ONLY by the resolution-only retry cycle when every recorded competing carrier
 * is proven absent (the observing cycle performs ZERO create dispatches). APPEND-ONLY:
 * row `ambiguityClass`/`resolution`/`terminal` are NEVER rewritten by it (V4/C17.5.3) —
 * the class of record lives in the newest snapshot, and from this entry on
 * `newestSnapshot().class === "zero-carrier"` (029's escalation, accounting and two
 * exits govern). `seq`/`at` follow the existing trail discipline (C12.5.2).
 */
export interface ReclassifiedZeroCarrierTrailEntry {
  readonly kind: "reclassified-zero-carrier";
  /** 1-based append order within `trail`. */
  readonly seq: number;
  /** ISO-8601, injected clock. */
  readonly at: string;
  /** The authorized retry cycle that observed the proven absence. */
  readonly runId: string;
  /** `${intentId}|${runId}` — replay-safe (C17.5.1). */
  readonly idempotencyKey: string;
  /** Fresh zero-carrier evidence snapshot (§data-model 3). */
  readonly evidence: {
    /** The recorded carrier keys proven absent in this cycle. */
    readonly absentCarrierKeys: readonly string[];
    /** The competing titles as they became un-carriered. */
    readonly collisionTitles: readonly string[];
    readonly currentTitle: string;
  };
}

/** The `trail[]` union: 028 re-observation entries (kindless, shape unchanged) + the five 029 kinds + the 030 reclassification kind. */
export type CreateIntentTrailEntry =
  | ReAmbiguityTrailEntry
  | ReleaseRecordedTrailEntry
  | ReleaseConsumedTrailEntry
  | UncontainedTrailEntry
  | RetryCycleLandedTrailEntry
  | RetryCycleRecontainedTrailEntry
  | ReclassifiedZeroCarrierTrailEntry;

/** True for a 029/030 discriminated trail entry (028 re-observation entries carry no `kind`). */
export function isKindedTrailEntry(entry: CreateIntentTrailEntry): entry is
  | ReleaseRecordedTrailEntry
  | ReleaseConsumedTrailEntry
  | UncontainedTrailEntry
  | RetryCycleLandedTrailEntry
  | RetryCycleRecontainedTrailEntry
  | ReclassifiedZeroCarrierTrailEntry {
  return "kind" in entry;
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
  /** Append-only, `seq`-ordered trail: 028 re-observation entries + the five 029 kinds (C12.1/C12.3/C12.4) + the 030 `reclassified-zero-carrier` kind (C17.5.1). */
  readonly trail?: readonly CreateIntentTrailEntry[];
  /**
   * Additive terminal marker (C9.3) complementing `status`/027 `resolution`. 028 froze it;
   * 029 contract C12.2.2 narrows the freeze for post-029 zero-carrier rows ONLY, through
   * the single `uncontainCreateIntent` writer — every other state-changing path still throws.
   */
  readonly terminal?: "contained-reambiguated";
  /**
   * 029 (contract C12.1) — structured containment evidence, written ONLY by a
   * zero-carrier terminal write (029) or the 030 multi-carrier terminal write
   * (C17.1.1), exactly once, never re-pointed (V3). Presence is the
   * post-029 era marker (research D8); absence ⇒ unchanged legacy immutability.
   */
  readonly containment?: ContainmentEvidence;
}

/**
 * 032 (contracts/create-receipt-ledger.md C1, data-model §1) — the durable acceptance
 * evidence for ONE accepted create response. Written by the create-success commit path
 * ONLY (adoption paths have no create response, so no receipt — C1.3): the receipt is
 * part of the commit gate, an intent reaches `confirmed-created` through the create path
 * only AFTER this row is durable ("no record, no claim", C1.2). Rows live at
 * `receipts/<intentId>.json` in the same lane-state root as the intent ledger, are
 * NEVER deleted, and the acceptance block is written once and never re-pointed.
 */
export interface CreateReceipt {
  /** Receipt-row version (rows are new in 032). */
  readonly schemaVersion: 1;
  /** Row key; pairs 1:1 with the create intent that rode the dispatch. */
  readonly intentId: string;
  /** Run that received the accepted response (per-run attribution). */
  readonly runId: string;
  /** Durable task identity (lane-state inspection index, C1.4). */
  readonly taskUuid: string;
  readonly planId: string;
  // --- server-returned acceptance evidence (exactly what the response carried) ---
  /** view.id; ABSENT only when the response lacked it (→ the receipt resolves unverified, C1.3.2). */
  readonly issueId?: string;
  /** view.key — the human identifier (e.g. "ABC-123"); honest-optional like `issueId`. */
  readonly issueKey?: string;
  /** ISO-8601 server timestamp from the response (`view.updatedAt`) — never a fabricated createdAt (research R7). */
  readonly serverObservedAt?: string;
  // --- local commit-path observations (injected clock) ---
  /** ISO-8601, injected clock — immediately before the create dispatch. */
  readonly requestedAt: string;
  /** ISO-8601, injected clock — immediately after the success return. */
  readonly respondedAt: string;
  // --- dispatch coordinates ---
  /** Position in the run's mutation emission order. */
  readonly stepIndex: number;
  /** Intent-chain dispatch ordinal: 1 fresh, 2 guarded (027), retry-cycle n+1 (029/030). */
  readonly attempt: number;
  readonly targetTeamKey: string;
  readonly targetProject: string;
  /** Append-only verification history: arrays only grow (C1.1.3); `seq` is 1-based append order. */
  readonly attestations: readonly ReceiptAttestation[];
  /** ISO-8601, injected clock (row written; scan sort key). */
  readonly createdAt: string;
  /** ISO-8601, injected clock (last attestation append). */
  readonly updatedAt: string;
}

/**
 * 032 (data-model §2) — one dated verification observation of a receipt's accepted id.
 * The evidence pairing (`absent` attestation + durable receipt) is the ONLY surface
 * permitted to attribute loss to the server (C2.2.1); a failed read is `read-failed`,
 * never recorded as absence (C2.1.2). `idempotencyKey`
 * (`<intentId>|<runId>|<trigger>`) appears at most once per row, so a resumed or
 * replayed run observes without double-counting (C1.1.3).
 */
export interface ReceiptAttestation {
  /** 1-based append order within `attestations`. */
  readonly seq: number;
  /** ISO-8601, injected clock — the read timestamp. */
  readonly observedAt: string;
  /** Observing run (per-run attribution). */
  readonly runId: string;
  readonly trigger: "same-run-readback" | "later-run-reread";
  readonly outcome: "present" | "absent" | "read-failed";
  /** Absence attestation (successful read, no issue for the accepted id); present ⇔ outcome === "absent". */
  readonly notFound?: true;
  /** READ FAILED only: sanitized + screened transport/query detail; present ⇔ outcome === "read-failed". */
  readonly failureDetail?: string;
  /** Informational reclassification marker (C2.2.3, data-model §2); present ⇔ this observation turned a PREVIOUS latest-outcome "absent" into "present" (eventual-consistency class, `create-delayed-visibility`). */
  readonly delayedVisibility?: true;
  /** `${intentId}|${runId}|${trigger}` — replay-stable, at most once per row. */
  readonly idempotencyKey: string;
}

/** The latest recorded verification outcome of a receipt (data-model §2); empty history ⇒ `unobserved` (accepted, receipted, never read back). */
export type ReceiptOutcome = "present" | "absent" | "read-failed" | "unobserved";

/** Receipts whose latest outcome is one of these join every later run's pre-apply re-read set (C2.3.1). */
export const UNRESOLVED_RECEIPT_OUTCOMES: readonly Exclude<ReceiptOutcome, "present">[] = [
  "absent",
  "read-failed",
  "unobserved",
];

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
