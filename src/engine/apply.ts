/**
 * T043 [US2] — `applySyncPlan`: THE single mutating entry (tasks.md T043; contracts/
 * engine-pipeline.md frozen enforcement order; `SyncEngine` docblock in ports/engine.ts).
 *
 * Enforcement order (frozen — do not resequence):
 *  1. gate trio (`APPLY_FLAG_MISSING` / `CONFIRMATION_KEY_MISMATCH` /
 *     `LOW_CONFIDENCE_NOT_ACCEPTED`) plus the state-dir plan-reference check
 *     (`validatePlanReference`) — ALL failures collected into ONE
 *     `ApplyResult{status:"refused", gateFailures}`; NO lock is taken and ZERO port calls
 *     happen on any refusal (the gate stage consults only state, never the tracker);
 *  2. advisory run lock (`acquireRunLock`) — contention ⇒ refusal `LOCK_HELD`; the
 *     holder's `lock.json` is byte-untouched and zero run residue exists (no manifests/,
 *     runs/ or last-run.json);
 *  3. stability re-check — guard-file hashes + HEAD through the frozen
 *     `validatePlanReference` over the stored plan, then a per-issue `getIssue` read-back;
 *     drift ⇒ refusal `PLAN_REFERENCE_STALE` with ZERO mutations (the lock releases via
 *     the finally);
 *  4. journal materialization COMPLETE before the first mutation (`materializeJournal`:
 *     every planned op with its before-snapshots, the full pre-run checkpoint map and
 *     file backups; sealed pair `manifests/<runId>.json` + `runs/<runId>/journal.json`).
 *     With journaling disabled (resolved `journalingEnabled === false`) apply proceeds
 *     UNJOURNALED per spec;
 *  5. mutations in emission order (`emissionOrder`: parents before children, working
 *     order stable) — per task: screen every outbound string → precondition re-check →
 *     mutate → step transition `applied` (after-snapshot + learned target) → page-0
 *     payload rewrite → history event append (payload.ts owns the chain) → in-memory
 *     checkpoint advance;
 *  6. the checkpoint store advances ONLY when mutations landed AND the run was not
 *     aborted (an aborted run leaves the store byte-equal to the seed — the atomic write
 *     follows the last mutation); the run report + `last-run.json` marker record every
 *     executed run; the lock is released on every path (finally).
 *
 * Create ops follow data-model §8 (R10): `writeCreateIntentBeforeAttempt` durably BEFORE
 * the attempt; EXACTLY ONE `createIssue` attempt, never retried; a thrown attempt
 * reconciles ONCE by canonical attachment URL — exactly one carrier ⇒ ADOPT (intent
 * `confirmed-created`, adoption rides an `issue-created` history event, the child proceeds
 * hanging off the adopted issue via the outcomes map); zero or ambiguous carriers ⇒
 * terminal `indeterminate`: the subtree is skipped, the run CONTINUES (containment, not
 * abort — healthy tasks still land), and no replay EVER re-issues the create (resume
 * consults the terminal intent BEFORE any attempt; no second intent is ever written).
 * 025 R3 refines the taxonomy: an error recognized by NAME as `TrackerConfigError` is a
 * known NOTHING-DISPATCHED pre-dispatch failure — the intent goes terminal `failed`
 * (replay allowed — R4), the reconcile is skipped, and `indeterminate` stays reserved for
 * genuine post-dispatch ambiguity. Checked creates resolve their completion state through
 * the live-snapshot name path BEFORE the intent (025 R1) — the hard-coded `stateType:
 * "done"` that silently lost every checked create (TLF-001) is deleted.
 *
 * A mapped `fail` action aborts BEFORE the failing task's mutation ⇒ `status:"aborted"`:
 * applied steps stay journaled `applied`, nothing is auto-rolled-back (R6 — zero
 * `archiveIssue`), the marker records `aborted` and the report carries a FAIL security
 * assertion naming the abort.
 *
 * Screening (R12) covers every outbound string BEFORE transmission: a blocked operation
 * fails with a detail naming CATEGORIES only (never content), blocked content lands in no
 * state file, and the run itself still completes (`status:"applied"`).
 *
 * The engine never advances the injected clock mid-run (determinism; Principle IV).
 */
import { createHash } from "node:crypto";
import { readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import type { Checkpoint } from "../domain/checkpoint.js";
import type { ContainmentCarrier, ContainmentEvidence, CreateIntent, LastRunMarker, UncontainmentTrigger } from "../domain/run-records.js";
import type { Plan, StoredPlan } from "../domain/plan.js";
import type { Task } from "../domain/task.js";
import type { SyncHistoryEvent, SyncHistoryEventKind, SyncStatePayload } from "../domain/state-payload.js";
import { serializeSyncStatePayload } from "../domain/state-payload.js";
import type { FrameworkMetadata, IssueRef } from "../domain/task.js";
import type { GateFailure, GateRequest } from "../gates/gates.js";
import { validatePlanReference } from "../gates/gates.js";
import { acquireRunLock, releaseRunLock } from "../state/lock.js";
import {
  appendReclassificationRecord,
  appendRetryCycleOutcome,
  listIntentsByTask,
  readCreateIntent,
  recordReAmbiguityObservation,
  transitionCreateIntent,
  uncontainCreateIntent,
  updateCreateIntentStatus,
  writeCreateIntentBeforeAttempt,
} from "../state/intent.js";
import {
  appendReceiptAttestation,
  latestReceiptOutcome,
  listAllReceipts,
  readReceipt,
  receiptIsTargetable,
  unresolvedReceipts,
  writeCreateReceipt,
} from "../state/receipts.js";
import type { CreateReceipt } from "../state/receipts.js";
import type { StateStore } from "../state/paths.js";
import type {
  ApplyResult,
  EngineDependencies,
  DegradationFinding,
  OperationOutcome,
  SecurityScreener,
} from "../ports/engine.js";
import type {
  AttachmentMetadata,
  AttachmentView,
  IssueScope,
  IssueUpdatePatch,
  IssueView,
  LinearPort,
  TeamMetadataCollections,
} from "../ports/linear-port.js";
import type { ResolvedConfig } from "../config/schema.js";
import type { FrameworkAdapter } from "../discovery/index.js";
import { createAdapterRegistry } from "../discovery/index.js";
import type { TaskFileAdapter } from "../parsing/index.js";
import { parseTaskFile, renderTaskLines, rollupTitleQualifiers, type LineAssignment } from "../parsing/index.js";
import { resolveRouting } from "../routing/index.js";
import type { RoutingResolution } from "../domain/routing.js";
import { canonicalAttachmentUrl } from "../urls/attachment-url.js";
// 030 T018/T019 (contract C16): the shared carrier-uniqueness gate + per-run claim registry.
import type { CarrierGateObservation, CarrierGateRunState } from "./dispatch-gate.js";
import {
  carrierGateKey,
  checkCarrierGate,
  claimDispatch,
  newCarrierGateRunState,
  releaseDispatchClaim,
} from "./dispatch-gate.js";
import { normalizeTitle } from "../matching/normalize.js";
import {
  newReAmbiguityRunState,
  recognizeGuardedAmbiguity,
  recordedClassOf,
  reproducibleClause,
  rowReAmbiguityAttributes,
  type ReAmbiguityRunState,
} from "./reambiguity.js";
import {
  collectRunContainments,
  currentCollisionTitles,
  evaluateUncontainment,
  newestSnapshot,
  planDerivedTitles,
  type CurrentPlanDerivedTitle,
} from "./containment.js";
import { deriveTitle } from "../titles/index.js";
import { applyTitlePreset, parseFeatureDecoration } from "../titles/decorate.js";
import { derivedPresentationTitle } from "./derived-title.js";
import { discoverTaskFiles } from "../discovery/index.js";
import type { BmadDiscoveryEvidence } from "../discovery/types.js";
import type { MatchCandidate, TaskMatchInput } from "../matching/index.js";
import { matchAllTasks } from "../matching/index.js";
import { DurableIdentityCollisionError, projectCandidates } from "../matching/index.js";
import type { Match } from "../domain/match.js";
import type { ResolvedEngineOptions } from "./options.js";
import { resolveScreener } from "./options.js";
import type { PlannedOp, PlannedOpDraft } from "./ops.js";
import {
  assignOpOrdinals,
  createIssueAfterSnapshot,
  deriveRunId,
  emissionOrder,
  historyKindForStateChange,
  historyKindForUpdatedField,
  planCreateIssueOp,
  planRenderFileOp,
  planUpdateIssueOp,
  planUpsertAttachmentOp,
} from "./ops.js";
import type { JournalArtifacts } from "./journal.js";
import { materializeJournal, recordStepTransition } from "./journal.js";
import type { AttachmentRunContext } from "./payload.js";
import {
  appendHistoryEvent,
  computeRolloverSplit,
  PayloadScreeningError,
  readPageZeroPayload,
  rewritePageZeroPayload,
} from "./payload.js";
import { historyPageAddress, parseHistoryPageRecord, serializeHistoryPageRecord } from "./history-page.js";
import { EngineError } from "./errors.js";
import { readCheckpointStore, writeCheckpointStore } from "./mode.js";
import { assertBootstrapStateMapping } from "./state-validation.js";
import {
  buildPlanReportJson,
  renderPlanReportMarkdown,
  writeRunReportWithMarker,
  type AcceptedCreateLossEntry,
  type AcceptedCreateLosses,
  type DuplicateCarriers,
  type PlanReportAssertion,
  type ReconciliationEntry,
  type RunDegradations,
} from "./report.js";
import { desiredCompletionStateName, resolveCompletionStateByName, resolveCompletionTarget, resolveLaneState, resolveWorkflowStateId, stateMappingActive } from "./completion.js";
import { resolveConfiguredNormalizer } from "./classify.js";
import { normalizedContentHash } from "./normalize.js";
import { synthesizeConflictMarkerBlock } from "./markers.js";

// ─────────────────────────────────────────────────────────────── run types

/** Mutable builder alias for the readonly `IssueUpdatePatch` (frozen shape; local alias only). */
type MutablePatch = { -readonly [K in keyof IssueUpdatePatch]: IssueUpdatePatch[K] };

/** One task's apply-side flow: live-derived task material joined to its frozen entry. */
interface TaskFlow {
  readonly task: Task;
  readonly filePath: string;
  readonly routing: RoutingResolution;
  /** Mirror region — the section body BELOW the task line (pinned cross-lane decision 1). */
  readonly specSection: string;
  /** Undecorated presentation base (checkpoint `baseTitle` material; 026 C1). */
  readonly baseTitle: string;
  /** 026 C1: preset-gated presentation title — the ONLY tracker title value (create/patch/checkpoint). */
  readonly presentedTitle: string;
  /** Base title before adapter tag stripping — the file-line rewrite material (017 C3.5/C3.8). */
  readonly rawBaseTitle: string;
  /** 017 amendment 2: the selected adapter's local-id grammar for write-back rendering. */
  readonly checklistIdPattern: string | undefined;
  readonly entry: Plan["entries"][number];
  /** Live matched issue (fresh deterministic match at apply time). */
  readonly issue: IssueView | undefined;
  readonly checkpoint: Checkpoint | undefined;
  /** The plan's `action:<a>` label (conflict cells), when present. */
  readonly action: string | undefined;
  /** `degraded:true` label — the effect collapses to report-only (never a mutation). */
  readonly degraded: boolean;
  /** Matrix §4 freeze — the cell mutates NOTHING. */
  readonly frozen: boolean;
  /** Plan-side label: completion validation failed (surfaced, never mutated). */
  readonly completionValidationFailed: boolean;
}

/** Mutable per-run context (post-lock, post-stability). */
interface RunContext {
  readonly deps: EngineDependencies;
  readonly options: ResolvedEngineOptions;
  readonly screener: SecurityScreener;
  readonly plan: Plan;
  readonly runId: string;
  readonly config: ResolvedConfig;
  readonly flows: readonly TaskFlow[];
  readonly byUuid: ReadonlyMap<string, TaskFlow>;
  readonly ctx: AttachmentRunContext;
  readonly journal: JournalArtifacts | null;
  readonly outcomes: Map<string, OperationOutcome>;
  readonly checkpointMap: Record<string, Checkpoint>;
  readonly nowIso: string;
  readonly fileBackups: Map<string, string>;
  readonly mirrorHash: Map<string, string>;
  readonly normalizer: ReturnType<typeof resolveConfiguredNormalizer>;
  snapshot: ReadonlyArray<TeamMetadataCollections>;
  /**
   * Per-file `render-file` splices landed this run, in ORIGINAL line coordinates
   * `{ bodyStart, bodyEnd, landed }` (1-based, body = lines below the task line).
   * The mirror-region line model is pinned to the pristine file, so a second render of
   * the same file must shift its splice by the cumulative line delta of earlier renders
   * above it (matrix §2 renders marker blocks top-down per emission order).
   */
  readonly fileRenders: Map<string, Array<{ bodyStart: number; bodyEnd: number; landed: number }>>;
  /**
   * PRE-RUN canonical-attachment metadata keyed by canonical URL, captured once in the
   * run's fresh tracker scan (FR-015 `priorMetadata` — the inverse material rollback
   * re-upserts; an in-run re-read would seal the just-rewritten state instead).
   */
  readonly canonicalPrior: Map<string, AttachmentMetadata | null>;
  /** 039 T020 — discovery's BMAD evidence (ABSENT upstream ⇒ the run report keeps the
   *  prior shape; contract bmad-output-layout.md C5.2). */
  readonly bmadEvidence?: BmadDiscoveryEvidence;
  mutationsLanded: boolean;
  aborted: boolean;
  screeningBlocked: boolean;
  /**
   * 025 T022/T023 — `channel-not-applied` findings collected DURING the mutation pass
   * (a planned channel the apply pass early-returned around; contracts/run-verdict-and-exit.md C2).
   * Outcome-derived findings (`create-lost` / `create-indeterminate`) are seeded at run
   * END by `deriveDegradationFindings` from the cell outcomes (data-model §3) — this list
   * carries only what only the mutation pass can know, in mutation (flow) order.
   */
  degradations: DegradationFinding[];
  /**
   * 027 FR-011 — healings performed THIS run (cross-run carrier adoption or a landed
   * guarded re-dispatch), in flow order. Surfaced additively in the run report's
   * `reconciliations` projection; absent (never empty) when nothing healed.
   */
  reconciliations: ReconciliationEntry[];
  /**
   * 028 — per-run re-ambiguity state (contract C11): the run-shared alternate-channel
   * enumeration cache + taskUuid→attributes mapping feeding the report's additive
   * C10.1 projection. Never read across runs (durable state lives in the intent rows).
   */
  reambig: ReAmbiguityRunState;
  /**
   * 029 C13.1.1 — contained intents SIGHTED this run (newly contained, frozen rows
   * short-circuited, re-contained by a retry cycle): taskUuid → the durable row's
   * intentId + recorded class. Feeds the report's `containments` projection and the
   * additive `contained`/`containmentClass` attributes on `create-indeterminate`
   * findings; the projection itself re-reads the durable rows (recorded facts only).
   */
  containedSightings: Map<string, { intentId: string; class: NonNullable<CreateIntent["ambiguityClass"]> }>;
  /**
   * 029 C14.2 — trigger authorizations consumed THIS run (un-contained intentId →
   * trigger). Each entry authorizes exactly ONE retry cycle; the cycle outcome is
   * appended to the row's trail once the cycle resolves (C12.4). Never persisted.
   */
  retryCycles: Map<string, UncontainmentTrigger>;
  /**
   * 030 C16 — per-run carrier-uniqueness state: the observation ledger (seeded once
   * from the run's fresh tracker scan — observations ALREADY made, zero added requests)
   * + the dispatch-claim registry (keyed by canonical title, C16.2.1). Lives for the
   * run; never persisted; zero cross-run coupling (Principle IV).
   */
  gate: CarrierGateRunState<IssueView>;
  /**
   * 032 C2.1 — receipt rows WRITTEN by this run's create commit path, in dispatch order.
   * The post-apply read-back pass targets exactly these ids (≤ 1 `getIssue` each). Never
   * persisted as a run structure — the durable copy is the receipt ledger itself.
   */
  receiptsWritten: CreateReceipt[];
  /**
   * 032 amendment (C3.7, research R13) — identities this run's dispatch-gate
   * carrier-uniqueness check observed multi-carrier, with each carrier's attribution
   * derived AT OBSERVATION time (R12) and mirrored by the persisted snapshot. Drives the
   * `duplicateCarriers` breakdown on the run report; empty on every untouched lane.
   */
  duplicateCarrierObservations: Array<{ taskUuid: string; carriers: ContainmentCarrier[] }>;
  /**
   * 032 data-model §1 — taskUuid → position in this run's mutation emission order, the
   * receipt's `stepIndex` (batch position). Never persisted as a run structure.
   */
  readonly emissionIndexOf: Map<string, number>;
}

/**
 * The FR-015 prior-metadata posture: the attachment's metadata VERBATIM (the frozen
 * `AttachmentView.metadata` map — namespaced payload record included). Rollback restores
 * this exact map; tests compare it byte-for-byte against the pre-run attachment state.
 */
function preRunPrior(meta: AttachmentMetadata): AttachmentMetadata {
  return { ...meta };
}

/** Pre-planned journal steps keyed `taskUuid:kind`, consumed in ordinal order. */
interface StepLedger {
  readonly byTaskKind: Map<string, PlannedOp[]>;
  readonly consumed: Map<string, number>;
}

// ───────────────────────────────────────────────────────────── entry point

/**
 * The frozen single mutating entry — see the file header for the normative order.
 * Never partially applies: refusals precede any lock or port call, drift precedes any
 * mutation, and every mutation is journalled with its before-snapshot BEFORE it is
 * attempted (complete-before-first-mutation).
 */
export async function applySyncPlan(
  deps: EngineDependencies,
  options: ResolvedEngineOptions,
  plan: Plan,
  gates: GateRequest,
): Promise<ApplyResult> {
  const runId = deriveRunId(plan.planId, deps.clock, 1);

  // ── (1) Gate trio + plan-reference validation — ALL failures together, pre-lock. ───
  const failures: GateFailure[] = [];
  if (gates.applyFlag !== true) {
    failures.push({
      code: "APPLY_FLAG_MISSING",
      detail:
        `apply requires the explicit apply flag — plan '${plan.planId}' stands unapplied; ` +
        "re-invoke with gates.applyFlag = true (the flag is never implied)",
    });
  }
  if (gates.confirmationKey !== deps.config.confirmationKey) {
    failures.push({
      code: "CONFIRMATION_KEY_MISMATCH",
      detail:
        `gates.confirmationKey '${gates.confirmationKey}' does not match the configured confirmationKey — ` +
        "re-invoke with the configured key (the configured value is never echoed here)",
    });
  }
  if (plan.lowConfidencePresent && !gates.acceptLowConfidence) {
    failures.push({
      code: "LOW_CONFIDENCE_NOT_ACCEPTED",
      detail:
        `plan '${plan.planId}' carries low-confidence matches and gates.acceptLowConfidence is false — ` +
        "confirm the matches or re-invoke accepting low confidence",
    });
  }
  // The plan gate reads the stored plan BY THE PRESENTED REFERENCE (never the plan's own
  // id) — an unknown/never-persisted reference is PLAN_REFERENCE_UNKNOWN, pre-lock.
  const stored = await readStoredPlan(deps.state, gates.planReference ?? plan.planId);
  const reference = validatePlanReference(stored, {
    fileHashes: liveGuardHashes(stored, plan),
    headCommit: liveHeadCommit(stored, plan),
  });
  if (!reference.valid) failures.push(reference.failure);
  if (failures.length > 0) return refused(runId, failures); // ZERO port calls, no lock.

  // ── (2) Advisory run lock — contention ⇒ refusal; the loser reports and exits. ─────
  const acquisition = await acquireRunLock(deps.state, runId);
  if (!acquisition.acquired) {
    return refused(runId, [
      {
        code: "LOCK_HELD",
        detail:
          `another sync run holds the advisory lock (holder run '${acquisition.heldBy.runId}', ` +
          `reason: ${acquisition.reason}) — wait for it to finish, then re-apply`,
      },
    ]);
  }
  try {
    return await runUnderLock(deps, options, plan, runId);
  } finally {
    await releaseRunLock(deps.state, acquisition.record);
  }
}

function refused(runId: string, gateFailures: readonly GateFailure[]): ApplyResult {
  return { runId, status: "refused", gateFailures, operations: [] };
}

// ────────────────────────────────────────────────────────── locked body

async function runUnderLock(
  deps: EngineDependencies,
  options: ResolvedEngineOptions,
  plan: Plan,
  runId: string,
): Promise<ApplyResult> {
  const screener = resolveScreener(deps, options);

  // ── (3) Stability re-check: guards (frozen validator) then per-issue read-back. ────
  const stored = await readStoredPlan(deps.state, plan.planId);
  const guards = validatePlanReference(stored, {
    fileHashes: liveGuardHashes(stored, plan),
    headCommit: liveHeadCommit(stored, plan),
  });
  if (!guards.valid) return refused(runId, [guards.failure]);
  const drift = await trackerDrift(deps, plan);
  if (drift.length > 0) {
    return refused(runId, [
      {
        code: "PLAN_REFERENCE_STALE",
        detail: `stability read-back found the tracker moved after planning: ${drift.join("; ")} — rebuild the plan`,
      },
    ]);
  }

  // 032 (contracts/receipt-readback-resolution.md C2.3) — BEFORE doing any work (after
  // the gates, the lock, and the stability re-check; before deriveFlows and any
  // mutation): re-read receipts previously marked absent, unread, or read-failed.
  // Presence CLOSES the receipt (appending the informational `create-delayed-visibility`
  // observation when it was previously absent); continued absence records a FRESH
  // attestation (the finding repeats at report time); a failed read is `create-unverified`
  // — observations only, zero mutations, zero claims (research R8).
  await rereadUnresolvedReceipts(deps, runId, screener);

  // Re-derive the task side exactly like the plan build (discover → parse → route →
  // mirror → title → match), joined by taskUuid to the frozen plan entries.
  const derived = await deriveFlows(deps, plan);
  if ("refusal" in derived) {
    return refused(runId, [
      {
        code: "PLAN_REFERENCE_STALE",
        detail: `stability read-back found the working set moved after planning: ${derived.refusal} — rebuild the plan`,
      },
    ]);
  }

  const storeFile = await readCheckpointStore(deps.state);
  const checkpointMap: Record<string, Checkpoint> = { ...storeFile.checkpoints };

  // ── 024 C4.1 (T015): apply-side bootstrap re-check — the same validator against the
  // pre-mutation snapshot just re-fetched by the stability pass, under the lock and
  // BEFORE the journal (the first file write) or any mutation. It fires only on a
  // bootstrap store (empty checkpoints — the same reality rule as `selectMode`): a
  // workflow that moved between plan build and apply still refuses cleanly (C4.5: no
  // partial state; a corrected re-run succeeds).
  if (Object.keys(checkpointMap).length === 0) {
    assertBootstrapStateMapping(deps.config, derived.snapshot);
  }

  // ── (4) Journal materialized COMPLETE before the first mutation (unjournaled per
  //      spec when journaling is disabled). ───────────────────────────────────────────
  const planned = planOps(deps.config, screener, plan, derived.flows, checkpointMap);
  let journal: JournalArtifacts | null = null;
  if (options.journalingEnabled) {
    journal = await materializeJournal(deps.state, deps.config, options.keyProvider, deps.clock, {
      runId,
      planId: plan.planId,
      repoRoot: plan.repositoryRoot,
      ops: planned.ops,
      fileBackups: planned.fileBackups,
      checkpointBefore: Object.values(checkpointMap),
    });
  }

  const gate = newCarrierGateRunState<IssueView>();
  gate.observations.push(...derived.gateObservations);

  // 032 data-model §1 — the run's mutation emission order doubles as the receipt
  // `stepIndex` (batch position): taskUuid → 0-based position in emission order.
  const orderedTasks = emissionOrder(derived.flows.map((f) => f.task));
  const emissionIndexOf = new Map(orderedTasks.map((t, i) => [t.stableUuid, i]));

  const context: RunContext = {
    deps,
    options,
    screener,
    plan,
    runId,
    config: deps.config,
    flows: derived.flows,
    byUuid: new Map(derived.flows.map((f) => [f.task.stableUuid, f])),
    ctx: { port: deps.port, config: deps.config, clock: deps.clock, screener },
    journal,
    outcomes: new Map(),
    checkpointMap,
    nowIso: deps.clock.now().toISOString(),
    fileBackups: new Map(),
    mirrorHash: new Map(),
    normalizer: resolveConfiguredNormalizer(deps.config.descriptionNormalizationProfile, options.normalizationProfiles),
    snapshot: derived.snapshot,
    fileRenders: new Map(),
    canonicalPrior: derived.canonicalPrior,
    ...(derived.bmadEvidence === undefined ? {} : { bmadEvidence: derived.bmadEvidence }),
    mutationsLanded: false,
    aborted: false,
    screeningBlocked: false,
    degradations: [],
    reconciliations: [],
    reambig: newReAmbiguityRunState(),
    containedSightings: new Map(),
    retryCycles: new Map(),
    gate,
    receiptsWritten: [],
    duplicateCarrierObservations: [],
    emissionIndexOf,
  };
  const ledger = buildLedger(planned.ops);

  // ── (5) Mutations in emission order (parents before children; stable working order). ─
  for (const task of orderedTasks) {
    if (context.aborted) break;
    const flow = context.byUuid.get(task.stableUuid);
    if (flow !== undefined) await applyFlow(context, flow, ledger);
  }

  // ── (6) Checkpoint advance ONLY on landed mutations AND an un-aborted run. ─────────
  if (context.mutationsLanded && !context.aborted) {
    await writeCheckpointStore(deps.state, context.checkpointMap);
  }

  // ── (6b) 032 C2.1 — targeted read-back of EXACTLY this run's receipts, after the
  // mutation pass and before the report: one `getIssue` per receipted id, resolving
  // PRESENT / AUTHORITATIVE ABSENCE / READ FAILED from the null-vs-throw tri-state.
  // Zero mutations; an aborted run reads nothing (its receipts stay `unobserved` and a
  // later run's pre-apply pass resolves them — C2.3.3). ────────────────────────────────
  if (!context.aborted) {
    await readBackRunReceipts(context);
  }
  // 032 C3 — the projection is derived from the durable ledger at report time (the
  // single source of truth, the `collectRunContainments` posture): observations that
  // carry THIS run's id. ABSENT (not empty) when this run observed neither loss nor
  // unknown — untouched scenarios stay byte-identical (FR-015).
  let acceptedCreateLosses = context.aborted
    ? undefined
    : await acceptedCreateLossesProjection(deps.state, runId);
  // 032 amendment (C3.7/R13) — the `duplicateCarriers` breakdown rides the SAME
  // projection; its presence widens the projection-presence rule (a breakdown-only
  // projection is legal). The verdict stays untouched by it (C3.7.5) — a multi-carrier
  // containment already degrades the run honestly (030), and the breakdown adds no count.
  if (!context.aborted) {
    const duplicateCarriers = deriveDuplicateCarriers(context);
    if (duplicateCarriers !== undefined) {
      acceptedCreateLosses = {
        ...(acceptedCreateLosses ?? { count: 0, unverifiedCount: 0, entries: [] }),
        duplicateCarriers,
      };
    }
  }

  const reportPaths = await writeRunReport(context, acceptedCreateLosses);
  // 025 T024 (data-model §4; contracts/run-verdict-and-exit.md C1) — the engine owns the
  // verdict: a completed run with ≥1 finding is `degraded`, never plain `applied`. The
  // aborted lane keeps its shape (C4); `refused` returned earlier at the gates.
  // 032 R9 — an accepted-then-absent LOSS entry (and only a loss entry) degrades too;
  // `create-unverified` and delayed-visibility records never do. No new exit code: the
  // degraded ⇒ RUN_DEGRADED (9) mapping stays the single route (commands/apply.ts).
  const findings = context.aborted ? [] : runDegradationFindings(context);
  return {
    runId,
    status: context.aborted ? "aborted" : deriveRunVerdict(findings, acceptedCreateLosses?.count ?? 0),
    gateFailures: [],
    operations: orderedOutcomes(context),
    ...(reportPaths !== null ? { reportPaths } : {}),
  };
}

// ─────────────────────────────────────────────────────── stability helpers

async function readStoredPlan(store: StateStore, planId: string): Promise<StoredPlan | null> {
  const raw = await store.readJson<StoredPlan>(`plans/${planId}.json`);
  if (raw === null || typeof raw !== "object" || raw.plan === undefined) return null;
  return raw;
}

/** Live hashes for exactly the files the stored plan guarded. */
function liveGuardHashes(stored: StoredPlan | null, plan: Plan): Record<string, string> {
  const guarded = Object.keys((stored?.plan ?? plan).guards.fileHashes);
  const root = (stored?.plan ?? plan).repositoryRoot;
  const out: Record<string, string> = {};
  for (const file of guarded) {
    try {
      out[file] = sha256(readFileSync(join(root, file)));
    } catch {
      // Absent/unreadable ⇒ omitted; the frozen validator reports "guard file missing".
    }
  }
  return out;
}

function liveHeadCommit(stored: StoredPlan | null, plan: Plan): string | null {
  if ((stored?.plan ?? plan).guards.headCommit === null) return null;
  const marker = plan.repositoryRoot.lastIndexOf("/");
  const candidates = [
    join(plan.repositoryRoot, ".git"),
    join(plan.repositoryRoot.slice(0, Math.max(marker, 1)), ".git"),
  ];
  for (const candidate of candidates) {
    try {
      const git = readFileSync(join(candidate, "HEAD"), "utf8").trim();
      const match = /^ref:\s+refs\/heads\/(.+)$/.exec(git);
      if (match === null) return git.length > 0 ? git : null;
      const refs = readFileSync(join(candidate, "refs/heads", match[1]!), "utf8").trim();
      if (refs.length > 0) return refs;
      const packed = readFileSync(join(candidate, "packed-refs"), "utf8");
      const line = packed.split("\n").find((l) => l.endsWith(`refs/heads/${match[1]}`));
      const sha = line?.trim().split(/\s+/)[0];
      if (sha !== undefined) return sha;
    } catch {
      // Try the next candidate; absolute failure falls through to null below.
    }
  }
  return null;
}

/** Per-entry tracker read-back drift descriptors (issue identities only — no content). */
async function trackerDrift(deps: EngineDependencies, plan: Plan): Promise<string[]> {
  const drift: string[] = [];
  for (const entry of plan.entries) {
    if (entry.match === undefined) continue;
    let live: IssueView | null;
    try {
      live = await deps.port.getIssue(entry.match.issueId);
    } catch {
      continue; // An unreachable tracker mirrors the gate posture: not proof of drift.
    }
    if (live === null) drift.push(`issue '${entry.match.issueId}' disappeared after planning`);
  }
  return drift;
}

// ─────────────────────────────────────────────── task-side re-derivation

interface DerivedSide {
  readonly flows: readonly TaskFlow[];
  readonly snapshot: ReadonlyArray<TeamMetadataCollections>;
  readonly fileHashes: Record<string, string>;
  readonly canonicalPrior: Map<string, AttachmentMetadata | null>;
  readonly gateObservations: readonly CarrierGateObservation<IssueView>[];
  /** 039 T020 — discovery's BMAD evidence for the declared-zero report projection. */
  readonly bmadEvidence?: BmadDiscoveryEvidence;
}

async function deriveFlows(
  deps: EngineDependencies,
  plan: Plan,
): Promise<DerivedSide | { refusal: string }> {
  const config = deps.config;
  const discovery = await discoverTaskFiles({
    repositoryRoot: plan.repositoryRoot,
    config,
    gitContext: false,
  });
  const registry = createAdapterRegistry(config);
  const adapterById = new Map<string, FrameworkAdapter>(registry.enabledAdapters.map((a) => [a.id, a]));

  interface Unit {
    task: Task;
    filePath: string;
    specSection: string;
    routing: RoutingResolution;
    baseTitle: string;
    /** 026 C1: preset-gated presentation title — plan and apply compose it with the SAME helper (SC-005). */
    presentedTitle: string;
    /** Base title BEFORE adapter tag stripping — what repository file lines keep (017 C3.5/C3.8). */
    rawBaseTitle: string;
    /** 017 amendment 2: the selected adapter's local-id grammar for write-back rendering. */
    checklistIdPattern: string | undefined;
  }
  const fileHashes: Record<string, string> = {};
  const units: Unit[] = [];
  for (const file of discovery.files) {
    const bytes = readFileSync(join(discovery.root, file.filePath));
    fileHashes[file.filePath] = sha256(bytes);
    const adapter = adapterById.get(file.adapterId);
    if (adapter === undefined) {
      return { refusal: `discovery selected adapter '${file.adapterId}' the registry does not carry` };
    }
    const content = bytes.toString("utf8");
    const rawLines = content.split(/\r\n|\r|\n/);
    const parsed = parseTaskFile(file.filePath, content, adapter as TaskFileAdapter, config);
    const routing = resolveRouting(file.filePath, config);
    for (const task of parsed.file.tasks) {
      const rawBaseTitle = deriveTitle(task, config).baseTitle;
      // 034 C1: the PRESENTED base runs the tag strip then the marker strip; the raw
      // render span above stays byte-untouched (C3 — repository lines keep the marker).
      const baseTitle = derivedPresentationTitle(rawBaseTitle, task, adapter, config);
      units.push({
        task,
        filePath: file.filePath,
        specSection: mirrorRegion(rawLines, task),
        routing,
        // Undecorated presentation base — adapters carrying `titleTagPattern` strip
        // capability tags here (017 C3.5); the file rewrite below keeps the RAW title.
        baseTitle,
        // 026 C1: the tracker title is the preset-gated presented form (same composition
        // the plan lane used — SC-005 byte-equality).
        presentedTitle: applyTitlePreset(baseTitle, task.featureName, config.issueTitlePreset),
        rawBaseTitle,
        checklistIdPattern: adapter.checklistIdPattern,
      });
    }
  }
  // 031 T027: the SAME qualification the plan lane applied (SC-005 byte-equality) —
  // `rawBaseTitle` (the render span) stays unqualified, repository bytes never move.
  {
    const rollupQualifiers = rollupTitleQualifiers(units.map((unit) => unit.task));
    for (const unit of units) {
      const qualifier = rollupQualifiers.get(unit.task.stableUuid);
      if (qualifier === undefined) continue;
      unit.baseTitle += qualifier;
      unit.presentedTitle = applyTitlePreset(unit.baseTitle, unit.task.featureName, config.issueTitlePreset);
    }
  }
  units.sort((a, b) => a.filePath.localeCompare(b.filePath, "en") || a.task.lineNumber - b.task.lineNumber);

  // Working-set agreement with the frozen plan: the exact same task set.
  const planUuids = plan.entries.map((e) => e.taskUuid).sort();
  const unitUuids = units.map((u) => u.task.stableUuid).sort();
  if (planUuids.length !== unitUuids.length || planUuids.some((u, i) => u !== unitUuids[i])) {
    return { refusal: "the scanned task set differs from the plan" };
  }

  // Fresh deterministic match (the entry decisions themselves stay plan-frozen). The
  // attachment scan ALSO seeds the FR-015 pre-run canonical metadata — captured here,
  // before any mutation of the run, so journal priorMetadata/rollback inverse material
  // reflects what existed BEFORE the run, never the run's own rewrites.
  const issues: IssueView[] = [];
  for await (const issue of deps.port.listIssues(issueScope(deps))) issues.push(issue);
  const canonicalUrlSet = new Set(plan.entries.map((e) => canonicalAttachmentUrl(config, e.taskUuid)));
  const attachmentsByIssue: Record<string, readonly AttachmentView[]> = {};
  const canonicalPrior = new Map<string, AttachmentMetadata | null>();
  for (const issue of issues) {
    const all: AttachmentView[] = [];
    let cursor: string | null = null;
    do {
      const page = await deps.port.listAttachments(issue.id, cursor);
      all.push(...page.items);
      cursor = page.nextCursor;
    } while (cursor !== null);
    attachmentsByIssue[issue.id] = all;
    for (const attachment of all) {
      if (canonicalUrlSet.has(attachment.url)) {
        canonicalPrior.set(attachment.url, preRunPrior(attachment.metadata));
      }
    }
  }
  let candidates: MatchCandidate[];
  try {
    candidates = projectCandidates({ issues, attachmentsByIssue, config });
  } catch (error) {
    if (error instanceof DurableIdentityCollisionError) {
      return { refusal: "durable-identity collision detected on the fresh match" };
    }
    throw error;
  }
  const taskInputs: TaskMatchInput[] = units.map((unit) => ({ task: unit.task, routing: unit.routing }));
  const matching = matchAllTasks(taskInputs, candidates, config);
  const issueById = new Map(issues.map((i) => [i.id, i]));
  const matchByTaskUuid = new Map<string, Match>(matching.matches.map((m) => [m.taskUuid, m]));
  const storeFile = await readCheckpointStore(deps.state);
  const snapshot = await deps.port.discoverMetadata(Object.keys(config.teams));

  // 030 T019 (C16.1.1) — carrier observations the run has ALREADY made: every scanned
  // issue, carrying the fresh match's ownership attribution (a carrier PAIRED to another
  // plan task is that task's legitimate sibling carrier; unmapped or self-paired issues
  // with a colliding canonical title block a create for that title). Zero added tracker
  // requests — this reads nothing beyond the scan and matching above.
  const taskByIssueId = new Map(matching.matches.map((m) => [m.issueId, m.taskUuid]));
  const gateObservations: CarrierGateObservation<IssueView>[] = issues.map((issue) => ({
    issueId: issue.id,
    teamKey: issue.teamKey,
    projectId: issue.projectId,
    title: issue.title,
    ...(taskByIssueId.has(issue.id) ? { pairedTaskUuid: taskByIssueId.get(issue.id) } : {}),
    detail: issue,
  }));

  const flows: TaskFlow[] = units.map((unit) => {
    const entry = plan.entries.find((e) => e.taskUuid === unit.task.stableUuid)!;
    const match = matchByTaskUuid.get(unit.task.stableUuid);
    const issue = match === undefined ? undefined : issueById.get(match.issueId);
    const actionLabel = entry.reasons.find((r) => r.startsWith("action:"));
    return {
      task: unit.task,
      filePath: unit.filePath,
      routing: unit.routing,
      specSection: unit.specSection,
      baseTitle: unit.baseTitle,
      presentedTitle: unit.presentedTitle,
      rawBaseTitle: unit.rawBaseTitle,
      checklistIdPattern: unit.checklistIdPattern,
      entry,
      issue,
      checkpoint: storeFile.checkpoints[unit.task.stableUuid],
      action: actionLabel === undefined ? undefined : actionLabel.slice("action:".length),
      degraded: entry.reasons.includes("degraded:true"),
      frozen: entry.unresolvedConflict === true,
      completionValidationFailed: entry.reasons.includes("validation:completion-state"),
    };
  });
  return {
    flows,
    snapshot,
    fileHashes,
    canonicalPrior,
    gateObservations,
    ...(discovery.bmadEvidence === undefined ? {} : { bmadEvidence: discovery.bmadEvidence }),
  };
}

function issueScope(deps: EngineDependencies): IssueScope {
  const perTeam: Record<string, { projects: readonly string[]; ignoredStateTypes: readonly string[] }> = {};
  for (const [teamKey, team] of Object.entries(deps.config.teams)) {
    perTeam[teamKey] = {
      projects: team.projects,
      ignoredStateTypes: team.workflowStates.ignoredTypes ?? ["canceled", "duplicate"],
    };
  }
  return { teamKeys: Object.keys(deps.config.teams), perTeam, pageSize: deps.config.pageSize };
}

/** Pinned cross-lane decision 1 (verbatim build.ts twin): the body BELOW the task line. */
function mirrorRegion(rawLines: readonly string[], task: Task): string {
  // Kept verbatim in step with `build.ts` mirrorRegion — 022 C6.2: document tasks mirror
  // their inclusive extent; every other kind keeps the body-below-the-task-line slice.
  const start = task.kind === "document" ? task.taskBody.startLine : task.taskBody.startLine + 1; // 1-based first mirrored line
  const end = task.taskBody.endLine; // inclusive
  if (start > end) return "";
  // 023 A-023-0/A-023-3 (C2.4): the document-kind slice is the hole-slice of its extent
  // — promoted subtask spans appear ONLY on the child issues. Every other kind and the
  // empty/absent-ranges case stay the contiguous slice byte-for-byte (FR-013).
  const promoted = task.taskBody.promotedRanges;
  if (task.kind === "document" && promoted !== undefined && promoted.length > 0) {
    const kept: string[] = [];
    for (let line = start; line <= end; line += 1) {
      if (!promoted.some(([from, to]) => line >= from && line <= to)) kept.push(rawLines[line - 1] ?? "");
    }
    return kept.join("\n");
  }
  return rawLines.slice(start - 1, end).join("\n");
}

/**
 * The overwrite-spec rendered file content: the task-body region REPLACED by the R4
 * conflict-marker block (local / tracker sides — engine/markers.ts). `null` ⇒ the region
 * already contains a marker block (nested-marker refusal, matrix §4). Shared verbatim
 * between the plan-time render op (before/after hashes) and the live write, so the
 * journal's afterContentHash equals what actually lands.
 *
 * `shift` is the cumulative line delta of EARLIER same-file renders landed this run above
 * this region (RunContext.fileRenders): the 004 line model is pinned to the pristine
 * file, so a second marker write in one file must splice at the SHIFTED position or it
 * would land inside the first marker block.
 */
function overwriteRenderedContent(
  content: string,
  config: ResolvedConfig,
  flow: TaskFlow,
  issue: IssueView,
  shift = 0,
): string | null {
  let block: string;
  try {
    block = synthesizeConflictMarkerBlock({
      toolId: config.toolId,
      filePath: flow.filePath,
      taskLine: flow.task.lineNumber,
      issueKey: issue.key,
      localContent: flow.specSection,
      trackerContent: issue.description,
    });
  } catch {
    return null; // nested marker block already present — refusal
  }
  const start = flow.task.taskBody.startLine + 1 + shift;
  const end = flow.task.taskBody.endLine + shift;
  const lines = content.split("\n");
  if (start <= end && end <= lines.length) {
    lines.splice(start - 1, end - start + 1, ...block.split("\n"));
  }
  return lines.join("\n");
}

/**
 * Per-file splice shift for a `render-file` write (see {@link overwriteRenderedContent}):
 * `null` ⇒ an earlier render this run ALREADY covered this region (nested/covered section
 * ⇒ refusal, matrix §4), else the cumulative line delta of fully-above earlier renders.
 * Regions are tracked in ORIGINAL line coordinates; siblings never overlap.
 */
function renderSpliceShift(
  fileRenders: ReadonlyMap<string, ReadonlyArray<{ bodyStart: number; bodyEnd: number; landed: number }>>,
  filePath: string,
  bodyStart: number,
  bodyEnd: number,
): number | null {
  let shift = 0;
  for (const r of fileRenders.get(filePath) ?? []) {
    if (r.bodyEnd < bodyStart) shift += r.landed - (r.bodyEnd - r.bodyStart + 1);
    else if (r.bodyStart <= bodyEnd) return null; // earlier render covers/overlaps the region
  }
  return shift;
}

/** Record a landed render so later same-file renders shift (or refuse) correctly. */
function recordRender(
  fileRenders: Map<string, Array<{ bodyStart: number; bodyEnd: number; landed: number }>>,
  filePath: string,
  bodyStart: number,
  bodyEnd: number,
  beforeContent: string,
  afterContent: string,
): void {
  const regionLines = bodyEnd - bodyStart + 1;
  const landed = afterContent.split("\n").length - (beforeContent.split("\n").length - regionLines);
  const list = fileRenders.get(filePath) ?? [];
  list.push({ bodyStart, bodyEnd, landed });
  fileRenders.set(filePath, list);
}

// ──────────────────────────────────────────────────────────── execution

async function applyFlow(context: RunContext, flow: TaskFlow, ledger: StepLedger): Promise<void> {
  const uuid = flow.task.stableUuid;
  const decision = flow.entry.decision;

  // Frozen cells (matrix §4), skip-unresolved and no-change cells mutate NOTHING.
  if (decision === "suppressed-container") {
    // 036 T015 (contracts/suppressed-cell-plan-report.md C4): a suppressed container
    // performs ZERO port calls and ZERO repository writes — no title, description,
    // state, metadata, archive, or line-ref render-back — and is never journaled (R7).
    skipOutcome(context, flow, "036 container suppression — the entry names/groups the task list; it never becomes tracker content (contracts/container-issue-policy.md C2)");
    return;
  }
  if (flow.frozen) {
    skipOutcome(context, flow, "unresolved conflict block freezes the cell (matrix §4) — nothing consulted, nothing mutated");
    return;
  }
  if (decision === "no-change") {
    // BOOTSTRAP baseline seeding (SC-001; data-model §1 "one per task with a completed
    // sync"): a MATCHED converged task that carries no checkpoint is bootstrap-seeded —
    // its affecting action is `discovered` (history-log §2) with the §1 canonical page-0
    // rewrite, and the checkpoint enters the store in the final atomic write. A sync-mode
    // no-change task already holds its checkpoint and writes NOTHING (zero-call control).
    if (flow.issue !== undefined && flow.checkpoint === undefined) {
      await landPageZeroAndEvent(context, flow, flow.issue.id, ledger, () => historyEvent(context, flow, "discovered"));
      advanceCheckpoint(context, flow, flow.issue);
      context.outcomes.set(uuid, {
        taskUuid: uuid,
        decision,
        status: "applied",
        issueId: flow.issue.id,
        detail: "converged task bootstrap-seeded — checkpoint baseline written, `discovered` event appended; zero content mutation",
      });
      return;
    }
    skipOutcome(context, flow, "the live state already matches the plan — zero tracker writes");
    return;
  }
  if (decision === "skip-unresolved") {
    skipOutcome(context, flow, "awaiting human resolution of conflict markers — nothing mutated");
    return;
  }


  // A parent that did not LAND this run (indeterminate/failed/skipped create) skips the
  // subtree. Consulted via the OUTCOMES map ONLY — never the checkpoint store (a stale
  // checkpoint must not re-orphan a subtree, and never-landed parents have no
  // checkpoints). A parent whose checkpoint EXISTS predates this run ⇒ established.
  const parentUuid = flow.task.parentUuid;
  if (parentUuid !== undefined) {
    // 036 (contract container-issue-policy.md C2.4; research R6): a SUPPRESSED parent is
    // never a blocker — the container intentionally lands no issue, and its work items
    // still sync (flat). An established pre-036 parent keeps its existing behavior via
    // the checkpoint path below.
    const parentDecision = context.flows.find((f) => f.task.stableUuid === parentUuid)?.entry.decision;
    if (parentDecision === "suppressed-container") {
      // fall through: parentUuid stays set, resolvedParentIssueId yields no issue.
    } else {
      const parentOutcome = context.outcomes.get(parentUuid);
      const establishedBefore = context.checkpointMap[parentUuid] !== undefined;
      if (parentOutcome !== undefined && parentOutcome.status !== "applied" && !establishedBefore) {
        skipOutcome(context, flow, "dependency did not land this run — subtree skipped (zero mutation; indeterminate creates never replay)");
        return;
      }
    }
  }

  // `fail` action ⇒ abort BEFORE this task's mutation (R6; no automatic rollback).
  if (flow.action === "fail") {
    context.aborted = true;
    context.outcomes.set(uuid, {
      taskUuid: uuid,
      decision,
      status: "failed",
      detail:
        "mapped 'fail' action aborted the run before this task's mutation — applied steps remain journaled; " +
        "no automatic rollback (the operator decides)",
    });
    return;
  }

  // Report-only posture (explicit mapping or degraded prefer-newer): surfaced, NOT mutated.
  if (decision === "conflict" && (flow.degraded || flow.action === "report-only")) {
    // history-log.md §2: conflict detection is an AFFECTING action — `report-only` and
    // degraded `prefer-newer` append exactly one `conflict-detected` event (only `skip`
    // is excluded; matrix §2 "History event" column). Zero issue-field/file mutation, but
    // the event rides the task's canonical attachment (payload.ts owns the chain write).
    if (flow.issue !== undefined) {
      await appendHistoryEvent(context.ctx, {
        issueId: flow.issue.id,
        taskUuid: uuid,
        event: historyEvent(context, flow, "conflict-detected", [`action:${flow.action ?? "report-only"}`]),
      });
    }
    context.outcomes.set(uuid, {
      taskUuid: uuid,
      decision,
      status: "skipped",
      ...(flow.issue !== undefined ? { issueId: flow.issue.id } : {}),
      detail: "conflict recorded for the report (report-only posture) — no mutation toward this cell",
    });
    return;
  }

  // Completion validation failure was plan-labeled ⇒ surfaced for the human; zero mutation.
  if (flow.completionValidationFailed) {
    context.outcomes.set(uuid, {
      taskUuid: uuid,
      decision,
      status: "failed",
      ...(flow.issue !== undefined ? { issueId: flow.issue.id } : {}),
      detail: `completion-state validation conflict recorded at plan time (${flow.entry.reasons.find((r) => r.startsWith("reason:")) ?? "reason unlabeled"}) — no mutation toward this cell`,
    });
    return;
  }

  // ── Screen EVERY outbound string BEFORE any transmission (categories-only detail). ──
  const categories = blockCategories(context.screener, [flow.presentedTitle, flow.specSection]);
  if (categories.length > 0) {
    context.screeningBlocked = true;
    context.outcomes.set(uuid, {
      taskUuid: uuid,
      decision,
      ...(flow.issue !== undefined ? { issueId: flow.issue.id } : {}),
      status: "failed",
      detail: `outbound content blocked by security screening (categories: ${categories.join(", ")}) — nothing was transmitted`,
    });
    return;
  }

  if (decision === "create") {
    await runCreateFlow(context, flow, ledger);
    return;
  }
  await runUpdateFlow(context, flow, ledger);
}

function skipOutcome(context: RunContext, flow: TaskFlow, detail: string): void {
  context.outcomes.set(flow.task.stableUuid, {
    taskUuid: flow.task.stableUuid,
    decision: flow.entry.decision,
    status: "skipped",
    detail,
  });
}

/** Distinct blocking categories across a batch of outbound strings. */
function blockCategories(screener: SecurityScreener, values: readonly string[]): string[] {
  const categories = new Set<string>();
  for (const value of values) {
    for (const category of screener.screen(value).blocked) categories.add(category);
  }
  return [...categories];
}

/**
 * The screener's OUTPUT for transmitted strings and sealed snapshots alike (R12):
 * non-blocking findings are redacted (`[redacted:<category>]`) or annotated
 * (`<match>[<category>]`); blocking matches are replaced by `[blocked:<category>]`
 * sentinels — so even a pre-materialized journal step can never seal raw secret
 * material. Transmission of blocking content never happens anyway: the pre-transmission
 * screen in `applyFlow` fails that op first (categories-only detail).
 */
/**
 * 029 C13.1.1 — record a CONTAINED sighting for the run report (the cell stays honest:
 * the failed outcome + degradation are what 025–028 already produced; this only adds
 * the `containments` projection membership and the C13.3.2 join attributes).
 */
function noteContained(
  context: RunContext,
  uuid: string,
  intentId: string,
  cls: NonNullable<CreateIntent["ambiguityClass"]>,
): void {
  context.containedSightings.set(uuid, { intentId, class: cls });
}

/**
 * 029 C14.1.1 — the CURRENT plan's derived normalized titles for the evaluator: frozen
 * plan entries with THIS cell's live derived title substituted (byte-equal to the plan's
 * `desiredTitle` by SC-005; the substitution keeps the collision set honest). Pure
 * plan-side facts: zero tracker reads (C13.1.3).
 */
function runDerivedTitles(context: RunContext, flow: TaskFlow): CurrentPlanDerivedTitle[] {
  const titles = planDerivedTitles(context.plan);
  const current: CurrentPlanDerivedTitle = {
    taskUuid: flow.entry.taskUuid,
    title: flow.presentedTitle,
    ...(flow.task.featureName !== undefined ? { featureName: flow.task.featureName } : {}),
  };
  return titles.some((t) => t.taskUuid === flow.entry.taskUuid)
    ? titles.map((t) => (t.taskUuid === flow.entry.taskUuid ? current : t))
    : [...titles, current];
}

/**
 * 029 C12.1 — the containment-evidence arguments for a guarded-recognition call from
 * the apply lane: the CURRENT collision titles for this row's task + the live source
 * location (no similarity, no guessing — FR-012).
 */
function containmentEvidenceArgs(
  context: RunContext,
  flow: TaskFlow,
  row: CreateIntent,
): { collisionTitles: readonly string[]; file: string; line: number } {
  return {
    collisionTitles: currentCollisionTitles(row, runDerivedTitles(context, flow)),
    file: flow.filePath,
    line: flow.task.lineNumber,
  };
}

/** One OBSERVED carrier normalized for evidence capture (dispatch-gate observation or
 *  identity-probe view — the two sources the multi-carrier classifications are built from). */
interface ObservedCarrier {
  readonly issueId?: string;
  readonly issueKey: string;
  readonly title: string;
}

const issueCarriers = (views: readonly IssueView[]): ObservedCarrier[] =>
  views.map((v) => ({ issueId: v.id, issueKey: v.key, title: v.title }));

const gateCarrierSet = (carriers: readonly CarrierGateObservation<IssueView>[]): ObservedCarrier[] =>
  carriers
    .filter((c) => c.detail !== undefined)
    .map((c) => ({ issueId: c.issueId, issueKey: c.detail!.key, title: c.detail!.title }));

/** Stable ledger form (C18.4.2 determinism): sorted by issueKey, optional keys omitted. */
const sortCarriers = (observed: readonly ObservedCarrier[]): ContainmentCarrier[] =>
  [...observed]
    .sort((a, b) => a.issueKey.localeCompare(b.issueKey, "en"))
    .map((c) => ({ ...(c.issueId !== undefined ? { issueId: c.issueId } : {}), issueKey: c.issueKey, title: c.title }));

/**
 * The additive `containment` block for a containment moment (data-model §2): plan-side
 * facts only (collision titles, live source location — no similarity, FR-012),
 * injected-clock stamp, this run's id. `carriers` rides multi-carrier blocks only and
 * only when non-empty (C17.1.1; V1: zero-carrier blocks never gain carriers).
 */
function buildContainmentBlock(
  context: RunContext,
  flow: TaskFlow,
  row: CreateIntent,
  cls: "zero-carrier" | "multi-carrier",
  carriers: readonly ContainmentCarrier[],
): ContainmentEvidence {
  return {
    class: cls,
    dispatchedTitle: screenText(context.screener, flow.presentedTitle),
    collisionTitles: [...new Set(currentCollisionTitles(row, runDerivedTitles(context, flow)))].sort(),
    ...(cls === "multi-carrier" && carriers.length > 0 ? { carriers } : {}),
    planRef: {
      taskUuid: flow.task.stableUuid,
      file: flow.filePath,
      line: flow.task.lineNumber,
    },
    containedAt: context.deps.clock.now().toISOString(),
    containedRunId: context.runId,
  };
}

/**
 * 030 T032 (contract C17.1.1, research D5) — the multi-carrier TERMINAL write records
 * the additive `containment` block with `class: "multi-carrier"` and the structured
 * `carriers` set captured from the SAME observed candidate set that yields the
 * classification — the containment moment is the only time the full set exists.
 * Stable-sorted by `issueKey` (C18.4.2 determinism); collision titles + plan reference
 * follow the 029 discipline (plan-side facts, live source location — data-model §2).
 * An EMPTY observed set records NOTHING (C17.1.1 non-emptiness — such a row stays an
 * honest evidence-less containment: escalation/accounting only, C17.2.1). The write
 * rides the 029 additive recorder, so the first containment is written EXACTLY once and
 * the repoint guard keeps it frozen history (C12.1.1/C17.1.2); zero-carrier paths are
 * untouched (V1: they gain `carriers` never).
 */
async function recordMultiCarrierEvidence(
  context: RunContext,
  flow: TaskFlow,
  row: CreateIntent,
  observed: readonly ObservedCarrier[],
): Promise<void> {
  if (observed.length === 0) return;
  // 032 amendment (C3.7, research R12) — carrier attribution derived AT OBSERVATION TIME:
  // a carrier whose durable `issueId` matches an accepted-create receipt THIS run wrote
  // (up to this moment) is one this run created — duplicate-storm responsibility with the
  // dispatch path. Everything else is external/leftover (no `issueId` ⇒ no proof ⇒ false,
  // honest default). The derived value rides the persisted snapshot (frozen attribution —
  // later runs never re-derive); carriers are NEVER repaired or touched (C3.2 stays frozen).
  const receiptedIds = new Set(
    context.receiptsWritten.flatMap((r) => (r.issueId !== undefined ? [r.issueId] : [])),
  );
  const carriers = sortCarriers(observed).map((c) => ({
    ...c,
    receipted: c.issueId !== undefined && receiptedIds.has(c.issueId),
  }));
  if (carriers.length >= 2) {
    context.duplicateCarrierObservations.push({ taskUuid: flow.task.stableUuid, carriers });
  }
  const evidence = buildContainmentBlock(context, flow, row, "multi-carrier", carriers);
  await recordReAmbiguityObservation(context.deps.state, row.intentId, {
    runId: context.runId,
    observationKind: "multicarrier-terminal-evidence",
    class: "multi-carrier",
    trigger: "post-dispatch-carrier-search",
    originalClass: row.ambiguityClass ?? "multi-carrier",
    countObservation: false,
    patch: { containment: evidence },
  });
}

/**
 * 029 C12.4/FR-014 — append the retry-cycle OUTCOME to the un-contained row once the
 * authorized cycle resolves: `retry-cycle-landed` (adoption or a landed guarded
 * re-dispatch) or `retry-cycle-recontained` — carrying the FRESH evidence snapshot so
 * escalation names the CURRENT conflicting titles (C12.4.2, FR-005). A still-open cycle
 * (spawned row non-terminal, e.g. crash) records nothing: the outcome is durable in the
 * spawned row and its own reporting; nothing is invented (honesty posture).
 */
async function recordRetryCycleOutcome(
  context: RunContext,
  intentId: string,
  trigger: UncontainmentTrigger,
  uuid: string,
): Promise<void> {
  const after = await readCreateIntent(context.deps.state, intentId);
  if (after === null) return;
  if (after.resolution === "reconciled-by-adoption" || after.status === "reconciled") {
    await appendRetryCycleOutcome(context.deps.state, intentId, {
      kind: "retry-cycle-landed",
      trigger,
      runId: context.runId,
      mode: "carrier-adopted",
    });
    return;
  }
  if (after.resolution === "permanently-contained") {
    await appendRetryCycleOutcome(context.deps.state, intentId, {
      kind: "retry-cycle-recontained",
      trigger,
      runId: context.runId,
      ...(after.containment !== undefined ? { evidence: after.containment } : {}),
    });
    context.containedSightings.set(uuid, { intentId, class: after.ambiguityClass ?? "zero-carrier" });
    return;
  }
  if (after.resolution === "guarded-re-dispatch-granted" && after.guard?.spawnedIntentId !== undefined) {
    const spawned = await readCreateIntent(context.deps.state, after.guard.spawnedIntentId);
    if (spawned !== null && spawned.resolution === "permanently-contained") {
      await appendRetryCycleOutcome(context.deps.state, intentId, {
        kind: "retry-cycle-recontained",
        trigger,
        runId: context.runId,
        // The NEW terminal row's fresh first-containment block (newest snapshot wins).
        ...(spawned.containment !== undefined ? { evidence: spawned.containment } : {}),
      });
      return;
    }
    if (spawned !== null && spawned.status === "confirmed-created") {
      await appendRetryCycleOutcome(context.deps.state, intentId, {
        kind: "retry-cycle-landed",
        trigger,
        runId: context.runId,
        mode: "guarded-re-dispatch-landed",
      });
    }
  }
}

/**
 * 029 C14 — the frozen `contained-reambiguated` posture of a row the run short-circuits
 * (028 behavior byte-identical) + the containment sighting (C13.1.1).
 */
async function frozenContainmentCell(
  context: RunContext,
  uuid: string,
  row: CreateIntent,
  causeFallback: string,
): Promise<void> {
  const attrs = rowReAmbiguityAttributes(row);
  if (attrs !== undefined) context.reambig.findings.set(uuid, attrs);
  noteContained(context, uuid, row.intentId, row.ambiguityClass ?? "zero-carrier");
  context.outcomes.set(uuid, {
    taskUuid: uuid,
    decision: "create",
    status: "failed",
    detail: screenText(context.screener, row.ambiguityCause ?? causeFallback),
  });
}

function screenText(screener: SecurityScreener, text: string): string {  return screener.screen(text).output;
}

/**
 * Error recognition by stable `name` (025 R3) — the frozen cross-module convention from
 * `src/cli/exit-codes.ts`: tracker error classes override `name` at construction, and
 * the engine stays off the tracker's concrete import graph (frozen-imports contract).
 */
function isErrorNamed(error: unknown, ...names: string[]): boolean {
  return error instanceof Error && names.includes(error.name);
}

// ─────────────────────────────────────────────────────────── create flow

async function runCreateFlow(context: RunContext, flow: TaskFlow, ledger: StepLedger): Promise<void> {
  const uuid = flow.task.stableUuid;

  // ── Replay guard / cross-run re-resolution (027 C2.1) FIRST: a terminal `indeterminate`
  //    intent still forbids blind replay (FR-012), but feature 027 walks the task's intent
  //    chain before stopping:
  //      • a `pending` row (incl. a crashed GUARDED re-dispatch) reconciles once by
  //        canonical identity — never re-attempted — and its terminal classification
  //        hardens born-of-guarded-attempt rows to permanent containment (the one guarded
  //        attempt is spent either way — C2.3);
  //      • a LEGACY terminal row (no `ambiguityClass` — written before feature 027) keeps
  //        the 0.9.0 skip posture byte-identically and is never re-probed (FR-002);
  //      • a `re-resolvable` row gets ONE identity probe this run — one carrier adopts,
  //        ≥2 contain, zero goes to the evidence-guarded re-dispatch protocol (C2.2/C2.3);
  //      • terminal-contained rows (`permanently-contained`, `guarded-re-dispatch-granted`)
  //        surface an honest `failed` cell every run they are walked (research R5:
  //        unresolved new-class indeterminates are degradations, not silences).
  //    025 R4 unchanged: a terminal `failed` intent (nothing-dispatched pre-dispatch
  //    refusal) is DELIBERATELY NOT consulted — a failed uuid re-attempts cleanly. ──────
  const intents = await listIntentsByTask(context.deps.state, uuid);
  const open = intents.find((i) => i.status === "pending");
  if (open !== undefined) {
    await reconcilePendingCreate(context, flow, open, ledger);
    return;
  }
  const indeterminates = intents.filter((i) => i.status === "indeterminate");
  const latest = indeterminates.length > 0 ? indeterminates[indeterminates.length - 1] : undefined;
  if (latest !== undefined) {
    const contained = await reResolveIndeterminate(context, flow, latest, intents, ledger);
    if (contained) return;
    // (US2 AC4) a definite nothing-dispatched failure of the guarded re-dispatch: the
    // lane re-attempts NOW as a normal fresh create under a NEW intent (known-failure,
    // replay-allowed posture — the original's guarded attempt remains spent).
  }

  const teamKey = flow.routing.teamKey;
  const projectId = createProject(context, flow);
  // 032 FR-004 (spec US2 AC3) — LOSS NEVER RE-CREATES: when the task's accepted create
  // is durable BOTH ways (intent `confirmed-created` + receipt row) the create is
  // permanently spent, even if the tracker has since lost the issue and the cell
  // re-plans as a create. An honest failed cell rides the run; the loss itself is
  // attributed through the receipt ledger's read-back pass (C2.3), never by silently
  // re-dispatching a second carrier. Pre-032 and adoption rows carry NO receipt —
  // untouched scenarios keep their exact behavior (FR-015).
  for (const row of intents) {
    if (row.status !== "confirmed-created") continue;
    const receipt = await readReceipt(context.deps.state, row.intentId);
    if (receipt === null) continue;
    // 034 (SC-006; state-ops C2): "the tracker no longer shows it" must be TRUE before
    // the loss fires — an issue parked in an IGNORED workflow state (the canceled
    // class's default target, spec scenario 10) is invisible to SYNC but very present
    // on the tracker. A canonical-URL carrier probe distinguishes the two: a carrier
    // exists ⇒ the identity is durable and the cell SKIPS exactly like the 024
    // durable-anchor guard below (converged, zero mutation, no finding — stable status
    // yields zero further changes); no carrier ⇒ the honest 032 FR-004 loss cell,
    // never a re-dispatch.
    const carriers = await carriersFor(context.deps.port, context.config, uuid);
    if (carriers.length > 0) {
      skipOutcome(
        context,
        flow,
        `durable identity already held by ${carriers.length === 1 ? "an issue" : `${carriers.length} issues`} outside the sync scope (ignored workflow state) — no new issue created (Principle II)`,
      );
      return;
    }
    context.outcomes.set(uuid, {
      taskUuid: uuid,
      decision: "create",
      status: "failed",
      detail: screenText(
        context.screener,
        `already created — intent '${row.intentId}' was receipted as accepted (${receipt.issueKey ?? receipt.issueId ?? "id unknown"}) but the tracker no longer shows it; tracked as an accepted-create loss and never re-dispatched (032 FR-004)`,
      ),
    });
    return;
  }
  // (027) title/description screening moved into `dispatchCreateAttempt` — the same
  // values (026: the PRESENTED title), shared with the guarded re-dispatch path.

  // 024 T009 durable-anchor guard: with default-on mapping a mapped lane can place an
  // issue in a state the sync scope EXCLUDES via `ignoredStateTypes` (canceled→
  // "Canceled" is the default path) — the issue stays durable (it holds the canonical
  // identity attachment URL) but invisible to matching, so the task re-plans as a
  // create. The guard fires only for a RE-PLANNED create — a stored checkpoint means the
  // sync minted this identity before, so the canonical URL is already issued. It
  // reconciles by canonical URL BEFORE minting an intent/attempt: a carrier exists ⇒
  // the identity is minted — skip the cell instead of conjuring a duplicate anchor
  // (Constitution II; the ignored-state issue stays deliberately outside sync management,
  // and the run converges — every later plan skips identically with zero mutation).
  // Fresh creates (no checkpoint) keep the existing attempt-then-reconcile flow — the
  // indeterminate-create recovery path pins exactly one attempt (data-model §8) — and
  // pending/terminal intents already returned above (FR-012 replay guard).
  if (flow.checkpoint !== undefined) {
    const carriers = await carriersFor(context.deps.port, context.config, uuid);
    if (carriers.length > 0) {
      skipOutcome(
        context,
        flow,
        `durable identity already held by ${carriers.length === 1 ? "an issue" : `${carriers.length} issues`} outside the sync scope (ignored workflow state) — no new issue created (Principle II)`,
      );
      return;
    }
  }

  // 023 C6.3 / 025 R1 — lane + checked state resolution BEFORE the intent and the single
  // attempt (027: extracted to `resolveCreateStateType`, shared verbatim with the
  // guarded re-dispatch — a dead lane/completion name fails the cell without ever
  // creating an issue; details unchanged).
  const stateResolution = resolveCreateStateType(context, flow);
  if ("failure" in stateResolution) {
    context.outcomes.set(uuid, { taskUuid: uuid, decision: "create", status: "failed", detail: stateResolution.failure });
    return;
  }

  // ── (a) Intent BEFORE attempt (durable; the crash window is an intent without result).
  const intent = await writeCreateIntentBeforeAttempt(context.deps.state, {
    intentId: intentIdFor(context.plan.planId, uuid),
    runId: context.runId,
    taskUuid: uuid,
    targetTeamKey: teamKey,
    targetProject: projectId,
  });

  // ── (b)+(c) EXACTLY ONE attempt + one canonical-identity reconcile, CLASSIFIED (027
  //    US4) — the shared single-attempt posture, reused verbatim by the guarded
  //    re-dispatch (contracts/cross-run-reconciliation.md C2.3 step 5). ────────────────
  await dispatchCreateAttempt(context, flow, intent, ledger, stateResolution.stateType, false);
}

// ────────────────────────── 030 carrier-uniqueness gate wiring (T019, contract C16)

/** Resolve a routing project identity (id OR name) to the issue-side project id. */
function gateProjectId(context: RunContext, teamKey: string, projectIdentity: string): string {
  for (const team of context.snapshot) {
    if (team.teamKey !== teamKey) continue;
    if (team.projects.some((p) => p.id === projectIdentity)) return projectIdentity;
    const byName = team.projects.find((p) => p.name === projectIdentity);
    if (byName !== undefined) return byName.id;
  }
  return projectIdentity;
}

/**
 * The shared gate call (C16.1.2): EVERY dispatch leg evaluates the SAME pure function
 * over this run's observation ledger + claim registry. The registry key and the gate
 * input share the `(targetTeamKey, targetProject, normalizeTitle(presentedTitle))` form
 * (C16.2.1).
 */
function evaluateCarrierGate(
  context: RunContext,
  flow: TaskFlow,
  intent: CreateIntent,
):
  | { readonly blocked: false; readonly key: string }
  | { readonly blocked: true; readonly key: string; readonly carriers: readonly CarrierGateObservation<IssueView>[]; readonly claimed: boolean } {
  const project = gateProjectId(context, intent.targetTeamKey, intent.targetProject);
  const normalized = normalizeTitle(flow.presentedTitle);
  const key = carrierGateKey(intent.targetTeamKey, project, normalized);
  const decision = checkCarrierGate<IssueView>(context.gate.observations, context.gate.claims, {
    teamKey: intent.targetTeamKey,
    project,
    normalizedPresentedTitle: normalized,
    taskUuid: flow.task.stableUuid,
  });
  return decision.decision === "allow"
    ? { blocked: false, key }
    : { blocked: true, key, carriers: decision.carriers, claimed: decision.claimed };
}

/**
 * C16.1.3 + C16.4.2 (T020 audit) — a blocked dispatch follows ORDINARY classification
 * through the EXISTING vocabularies only: exactly one observed carrier → adopt (the same
 * landing posture and terminal writes as the 027 reconcile adoption); ≥2 → multi-carrier
 * permanent containment (the 027/029 posture, never winner-picking); claim-only block →
 * the 029 zero-carrier re-resolvable posture. No new report field, finding kind, or exit
 * code — the row surfaces through the same cells, degradations, and containment entries.
 */
async function gateBlockDisposition(
  context: RunContext,
  flow: TaskFlow,
  intent: CreateIntent,
  ledger: StepLedger,
  carriers: readonly CarrierGateObservation<IssueView>[],
): Promise<void> {
  const uuid = flow.task.stableUuid;
  if (carriers.length === 1) {
    const observed = carriers[0]!;
    const carrier = (await context.deps.port.getIssue(observed.issueId)) ?? observed.detail!;
    await updateCreateIntentStatus(context.deps.state, intent.intentId, "confirmed-created");
    await landIssue(context, flow, carrier, intent.intentId, ledger, true);
    context.outcomes.set(uuid, {
      taskUuid: uuid,
      decision: "create",
      status: "applied",
      issueId: carrier.id,
      detail: "create refused at the dispatch gate — exactly one carrier observed for the canonical title, adopted with no create (030 C16.1.3)",
    });
    return;
  }
  if (carriers.length >= 2) {
    const detail = indeterminateDetail(carriers.length, "create");
    await transitionCreateIntent(
      context.deps.state,
      intent.intentId,
      {
        status: "indeterminate",
        ambiguityClass: "multi-carrier",
        resolution: "permanently-contained",
        ambiguityCause: detail,
      },
      {
        kind: "classified",
        cause: `record-time class multi-carrier — the dispatch gate observed ${String(carriers.length)} carriers for the canonical title: duplicate hazard, permanently contained (US3)`,
      },
    );
    // 030 T032 (C17.1.1) — the terminal write captures the structured carrier set from
    // the SAME gate-observed candidate set that produced this classification.
    await recordMultiCarrierEvidence(context, flow, intent, gateCarrierSet(carriers));
    noteContained(context, uuid, intent.intentId, "multi-carrier");
    context.outcomes.set(uuid, { taskUuid: uuid, decision: "create", status: "failed", detail });
    return;
  }
  // Claim-only block (C16.2.2): this run already dispatched a create for the canonical
  // title — the second claimer routes to the 029 zero-carrier path; a later run
  // re-observes (the registry is per-run, zero cross-run coupling, C16.2.1).
  const detail = indeterminateDetail(0, "create");
  await transitionCreateIntent(
    context.deps.state,
    intent.intentId,
    {
      status: "indeterminate",
      ambiguityClass: "zero-carrier",
      resolution: "re-resolvable",
      ambiguityCause: detail,
    },
    {
      kind: "classified",
      cause: "the canonical title is already claimed by a create dispatched this run (030 C16.2.2) — re-resolvable on a later gated run (US1/US2)",
    },
  );
  context.outcomes.set(uuid, { taskUuid: uuid, decision: "create", status: "failed", detail });
}

/**
 * 027 — the single-attempt create posture, shared by the fresh path and the guarded
 * re-dispatch (C2.3 step 5): (b) EXACTLY ONE `createIssue` (never retried), then (c)
 * one canonical-identity reconcile, CLASSIFIED (FR-001) into zero-carrier /
 * multi-carrier / search-failure. `bornOfGuardedAttempt` marks the row the one guarded
 * re-dispatch rode: its ambiguous outcome hardens to permanent containment (FR-007 —
 * a second re-dispatch is structurally impossible); its definite nothing-dispatched
 * failure takes the existing known-failure replay-allowed posture (US2 AC4).
 */
async function dispatchCreateAttempt(
  context: RunContext,
  flow: TaskFlow,
  intent: CreateIntent,
  ledger: StepLedger,
  stateType: string | undefined,
  bornOfGuardedAttempt: boolean,
  attempt = 1,
): Promise<void> {
  const uuid = flow.task.stableUuid;

  // 030 T019 (C16.1.2a/d) — the SAME gate before EVERY `issueCreate`: it covers the
  // first create of a flow and the spawned-intent landing (both dispatch through this
  // function). Claim BEFORE dispatch so a same-run double-dispatch is structurally
  // impossible (C16.2.2); a definite nothing-landed outcome releases the claim again.
  const gate = evaluateCarrierGate(context, flow, intent);
  if (gate.blocked) {
    await gateBlockDisposition(context, flow, intent, ledger, gate.carriers);
    return;
  }
  claimDispatch(context.gate.claims, gate.key, intent.intentId);

  let view: IssueView | null = null;
  // 032 research R7 — the single dispatch bracketed by injected-clock reads (the local
  // request/response half of the receipt; the port itself stays untouched).
  let requestedAt = context.deps.clock.now().toISOString();
  try {
    const parentId = await resolvedParentIssueId(context, flow);
    requestedAt = context.deps.clock.now().toISOString();
    view = await context.deps.port.createIssue({
      teamKey: intent.targetTeamKey,
      projectId: intent.targetProject,
      title: screenText(context.screener, flow.presentedTitle),
      description: desiredIssueDescription(context, flow),
      ...(stateType !== undefined ? { stateType } : {}),
      ...(parentId !== undefined ? { parentId } : {}),
    });
  } catch (error) {
    if (isErrorNamed(error, "TrackerConfigError")) {
      // 025 R3/T014 — nothing-dispatched pre-dispatch failure: terminal `failed`
      // (audit-retained, replay allowed), reconcile SKIPPED (zero carriers guaranteed).
      // Posture byte-identical; 027 adds only the audit transition on guarded rows.
      const detail = screenText(
        context.screener,
        `create refused before dispatch (TrackerConfigError: ${error instanceof Error ? error.message : String(error)}) — ` +
          "nothing was dispatched, no reconcile is attempted; the intent is terminal 'failed' and a later run re-attempts (025 R3)",
      );
      if (bornOfGuardedAttempt) {
        await transitionCreateIntent(
          context.deps.state,
          intent.intentId,
          { status: "failed" },
          { kind: "known-failure-replay-allowed", cause: detail },
        );
      } else {
        await updateCreateIntentStatus(context.deps.state, intent.intentId, "failed");
      }
      context.outcomes.set(uuid, { taskUuid: uuid, decision: "create", status: "failed", detail });
      // 030 C16.2 — nothing was dispatched: release this run's canonical-title claim so
      // a later legitimate dispatch of the same title (e.g. a sibling task) is not
      // falsely blocked by a create that never existed.
      releaseDispatchClaim(context.gate.claims, gate.key, intent.intentId);
      return;
    }
    view = null; // The outcome is UNKNOWN (crash window) — reconcile, never re-attempt.
  }

  if (view !== null) {
    // 032 C1.2 — "no record, no claim": the accepted response is receipted durably
    // BEFORE the intent may reach `confirmed-created` (the write resolves post-rename).
    // The response content is recorded exactly as returned — id, key, server timestamp
    // (never a fabricated createdAt), step/attempt, target — never a re-minted claim.
    const respondedAt = context.deps.clock.now().toISOString();
    try {
      const receipt = await writeCreateReceipt(context.deps.state, {
        intentId: intent.intentId,
        runId: context.runId,
        taskUuid: uuid,
        planId: context.plan.planId,
        ...(typeof view.id === "string" && view.id.length > 0 ? { issueId: view.id } : {}),
        ...(typeof view.key === "string" && view.key.length > 0 ? { issueKey: view.key } : {}),
        ...(typeof view.updatedAt === "string" && view.updatedAt.length > 0 ? { serverObservedAt: view.updatedAt } : {}),
        requestedAt,
        respondedAt,
        stepIndex: context.emissionIndexOf.get(uuid) ?? 0,
        attempt,
        targetTeamKey: intent.targetTeamKey,
        targetProject: intent.targetProject,
      });
      context.receiptsWritten.push(receipt);
    } catch (error) {
      // C1.2.3 — the server said yes but the run cannot record it: NO `confirmed-created`,
      // no landing, no report claim. The intent takes the UNCLASSIFIED permanent-
      // containment posture (research R4: no class, no resolution — never re-probed,
      // never re-dispatched; the existing replay guard blocks fresh attempts on
      // `indeterminate`; the `"outcome indeterminate"` discriminator keeps today's
      // `create-indeterminate` honesty surface byte-shaped).
      const detail = screenText(
        context.screener,
        `create outcome indeterminate (accepted response could not be receipted: ${error instanceof Error ? error.message : String(error)}) — ` +
          "no record, no claim (032 FR-002): accepted but unreceiptable — permanent containment, the create is never re-dispatched",
      );
      await transitionCreateIntent(
        context.deps.state,
        intent.intentId,
        { status: "indeterminate" },
        { kind: "contained", cause: detail },
      );
      context.outcomes.set(uuid, { taskUuid: uuid, decision: "create", status: "failed", detail });
      return;
    }
    await updateCreateIntentStatus(context.deps.state, intent.intentId, "confirmed-created");
    await landIssue(context, flow, view, intent.intentId, ledger, false);
    context.outcomes.set(uuid, { taskUuid: uuid, decision: "create", status: "applied", issueId: view.id });
    return;
  }

  // (c) Reconcile ONCE by canonical attachment URL (never a second attempt) — 027 US4:
  // the observation is CLASSIFIED; a failed search is never recorded as a zero result.
  const probe = await probeCarriers(context.deps.port, context.config, uuid);
  if ("searchFailure" in probe) {
    const detail = screenText(context.screener, searchFailureDetail("create", probe.searchFailure));
    // 028 US1/D2 — a born row re-observing its parent's RECORDED class is a reproducible
    // condition: annotate the trail + count, but NEVER terminate a search-failure (the
    // 027 rule stands: an unobserved probe hardens nothing). Non-equality ⇒ 027 path.
    if (bornOfGuardedAttempt) {
      const res = await recognizeGuardedAmbiguity(context.deps, context.reambig, {
        row: intent,
        uuid,
        runId: context.runId,
        parentClass: await recordedClassOf(context.deps, intent),
        observedClass: "search-failure",
        observationKind: "guarded-classification",
        baseCause: detail,
        presentedTitle: flow.presentedTitle,
        teamKey: intent.targetTeamKey,
        project: intent.targetProject,
      });
      if (res.kind === "annotated") {
        context.reambig.findings.set(uuid, res.attrs);
        context.outcomes.set(uuid, { taskUuid: uuid, decision: "create", status: "failed", detail });
        return;
      }
    }
    await transitionCreateIntent(
      context.deps.state,
      intent.intentId,
      {
        status: "indeterminate",
        ambiguityClass: "search-failure",
        resolution: bornOfGuardedAttempt ? "permanently-contained" : "re-resolvable",
        ambiguityCause: detail,
      },
      {
        kind: "classified",
        cause: `carrier search failed (${probe.searchFailure}) — no observation recorded; ${
          bornOfGuardedAttempt ? "born of a guarded attempt — permanently contained (FR-007)" : "re-resolvable on a later gated run (US4)"
        }`,
      },
    );
    if (bornOfGuardedAttempt) noteContained(context, uuid, intent.intentId, "search-failure");
    context.outcomes.set(uuid, { taskUuid: uuid, decision: "create", status: "failed", detail });
    return;
  }
  if (probe.carriers.length === 1) {
    const adopted = await context.deps.port.getIssue(probe.carriers[0]!.id);
    const carrier = adopted ?? probe.carriers[0]!;
    await updateCreateIntentStatus(context.deps.state, intent.intentId, "confirmed-created");
    await landIssue(context, flow, carrier, intent.intentId, ledger, true);
    context.outcomes.set(uuid, {
      taskUuid: uuid,
      decision: "create",
      status: "applied",
      issueId: carrier.id,
      detail: "create reconciled by canonical attachment URL — existing issue adopted (FR-012)",
    });
    return;
  }
  // 028 US1/US2 — the recognition point: a guarded re-dispatch whose carrier search
  // re-observes the parent's recorded zero-carrier class is DETERMINISTICALLY
  // re-ambiguating. Order (FR-003): record the observation atomically → ONE bounded
  // alternate-channel attempt → adoption (identity-confirmed carrier, never a create)
  // or the frozen `contained-reambiguated` terminal. Recognition never grants,
  // consumes, or restores a dispatch attempt (FR-007 — the budget already spent).
  if (bornOfGuardedAttempt && probe.carriers.length === 0) {
    const parentClass = await recordedClassOf(context.deps, intent);
    if (parentClass === "zero-carrier") {
      const res = await recognizeGuardedAmbiguity(context.deps, context.reambig, {
        row: intent,
        uuid,
        runId: context.runId,
        parentClass,
        observedClass: "zero-carrier",
        observationKind: "guarded-classification",
        baseCause: indeterminateDetail(0, "create"),
        presentedTitle: flow.presentedTitle,
        teamKey: intent.targetTeamKey,
        project: intent.targetProject,
        // 09 D2 — evidence inputs for the zero-carrier terminal write (plan-side facts).
        containment: containmentEvidenceArgs(context, flow, intent),
      });
      if (res.kind === "adopted") {
        await landIssue(context, flow, res.carrier, intent.intentId, ledger, true);
        context.reambig.findings.delete(uuid);
        context.outcomes.set(uuid, {
          taskUuid: uuid,
          decision: "create",
          status: "applied",
          issueId: res.carrier.id,
          detail: `re-ambiguity alternate channel confirmed the identity carrier (${res.carrier.id}) — adopted with no create (028 US2)`,
        });
        context.reconciliations.push({
          taskUuid: uuid,
          mode: "carrier-adopted",
          intentId: intent.intentId,
          issueId: res.carrier.id,
          viaAlternateChannel: true,
        });
        return;
      }
      if (res.kind === "multi-carrier-contained") {
        // C11.3.2 — channel evidence reclassifies: honest multi-carrier containment.
        noteContained(context, uuid, intent.intentId, "multi-carrier");
        context.outcomes.set(uuid, {
          taskUuid: uuid,
          decision: "create",
          status: "failed",
          detail: indeterminateDetail(2, "create"),
        });
        return;
      }
      if (res.kind === "terminated") {
        context.reambig.findings.set(uuid, res.attrs);
        noteContained(context, uuid, intent.intentId, "zero-carrier");
        context.outcomes.set(uuid, {
          taskUuid: uuid,
          decision: "create",
          status: "failed",
          detail: `${indeterminateDetail(0, "create")}${reproducibleClause(res.attrs.reAmbiguityCount)}`,
        });
        return;
      }
      // "annotated" cannot occur for a zero-carrier observation; defensive fall-through.
    }
  }
  // 030 C16.2 — a record-time ZERO-carrier observation proves nothing landed: release
  // this run's canonical-title claim (the frozen 029 sibling law needs a later create of
  // the same canonical title to proceed). Unproven outcomes keep the claim (C16.1.4).
  if (probe.carriers.length === 0) releaseDispatchClaim(context.gate.claims, gate.key, intent.intentId);
  const detail = indeterminateDetail(probe.carriers.length, "create");
  await transitionCreateIntent(
    context.deps.state,
    intent.intentId,
    {
      status: "indeterminate",
      ambiguityClass: probe.carriers.length >= 2 ? "multi-carrier" : "zero-carrier",
      resolution: probe.carriers.length >= 2 || bornOfGuardedAttempt ? "permanently-contained" : "re-resolvable",
      ambiguityCause: detail,
    },
    {
      kind: "classified",
      cause: `record-time class ${probe.carriers.length >= 2 ? "multi-carrier" : "zero-carrier"} — ${
        bornOfGuardedAttempt
          ? "guarded attempt spent: permanently contained (FR-007)"
          : probe.carriers.length >= 2
            ? "duplicate hazard: permanently contained (US3)"
            : "re-resolvable on a later gated run (US1/US2)"
      }`,
    },
  );
  if (probe.carriers.length >= 2 || bornOfGuardedAttempt) {
    noteContained(context, uuid, intent.intentId, probe.carriers.length >= 2 ? "multi-carrier" : "zero-carrier");
  }
  // 030 T032 (C17.1.1) — the multi-carrier terminal write captures the structured
  // carrier set from the probe observations that produced the classification.
  if (probe.carriers.length >= 2) {
    await recordMultiCarrierEvidence(context, flow, intent, issueCarriers(probe.carriers));
  }
  context.outcomes.set(uuid, { taskUuid: uuid, decision: "create", status: "failed", detail });
}

/**
 * 027 — lane + checked-create state resolution (extracted verbatim from the 025
 * `runCreateFlow` blocks: same precedence, same sanitized details) so the guarded
 * re-dispatch resolves state EXACTLY like a first create would.
 */
function resolveCreateStateType(
  context: RunContext,
  flow: TaskFlow,
): { stateType?: string } | { failure: string } {
  const teamKey = flow.routing.teamKey;
  const createLaneLabel = flow.entry.reasons.find((r) => r.startsWith("lane:"));
  let laneStateType: string | undefined;
  if (createLaneLabel !== undefined && stateMappingActive(context.config, teamKey)) {
    try {
      laneStateType = resolveLaneState(context.config, context.snapshot, teamKey, createLaneLabel.slice("lane:".length))?.stateType;
    } catch {
      return { failure: "lane-state mapping: the live workflow snapshot does not resolve the mapped lane state — no issue was created" };
    }
  }
  // 034 (state-ops C4.1): a task carrying ANY completion/status fact resolves its target
  // through the six-class seam; every target BESIDES the backlog-class name creates
  // directly in its snapshot-resolved REAL state type — never a literal, never
  // backlog-then-move. Open checkbox tasks (fact `false`) keep the unchanged create
  // posture; the fact gate also preserves the legacy posture for tasks routed to an
  // unusable team without completion intent (only intended placements can fail loud).
  const hasCompletionFact =
    flow.task.checked !== undefined ||
    flow.task.completionSignal !== undefined ||
    flow.task.statusValue !== undefined;
  let checkedStateType: string | undefined;
  if (hasCompletionFact && createLaneLabel === undefined && stateMappingActive(context.config, teamKey)) {
    try {
      const target = resolveCompletionTarget(context.config, teamKey, flow.task);
      if (target.stateName !== desiredCompletionStateName(context.config, teamKey, false)) {
        checkedStateType = resolveCompletionStateByName(context.config, context.snapshot, teamKey, target.stateName).stateType;
      }
    } catch {
      return { failure: "completion mapping: the live workflow snapshot does not resolve the configured completion state — no issue was created" };
    }
  }
  return { stateType: laneStateType ?? checkedStateType };
}

// ──────────────────────────────────────────── 027 carrier evidence (research R1)

/**
 * A carrier PROBE result: completed carriers, or EVIDENCE that the search itself
 * failed. A failed lookup is never collapsed into a zero result again (FR-001) — the
 * 0.9.0 `catch { return [] }` swallow was the root of the three-class collapse.
 */
type CarrierProbe = { carriers: IssueView[] } | { searchFailure: string };

async function probeCarriers(port: LinearPort, config: ResolvedConfig, taskUuid: string): Promise<CarrierProbe> {
  try {
    return { carriers: await port.findIssuesByAttachmentUrl(canonicalAttachmentUrl(config, taskUuid)) };
  } catch (error) {
    return { searchFailure: sanitizeProbeFailure(error) };
  }
}

/** Sanitized, bounded search-failure text: stable error NAME + trimmed message, no payloads. */
function sanitizeProbeFailure(error: unknown): string {
  const name = error instanceof Error && error.name.length > 0 ? error.name : "Error";
  const message = error instanceof Error ? error.message : String(error);
  const bounded = message.replace(/\s+/g, " ").slice(0, 180);
  return `${name}: ${bounded}`;
}

/**
 * 027 FR-010/FR-014 — class-honest cause for a FAILED carrier search: keeps the
 * `"outcome indeterminate"` kind discriminator, never says "no carrier reconciled".
 */
function searchFailureDetail(label: string, failure: string): string {
  return (
    `${label} outcome indeterminate (carrier search failed (${failure}) — no observation recorded) — ` +
    "subtree skipped, exactly-one-attempt honored, replay permanently prohibited (FR-012)"
  );
}

function indeterminateDetail(carrierCount: number, label: string): string {
  return (
    `${label} outcome indeterminate (${carrierCount === 0 ? "no carrier reconciled" : `${carrierCount} carriers share the canonical identity — integrity diagnostic`}) — ` +
    "subtree skipped, exactly-one-attempt honored, replay permanently prohibited (FR-012)"
  );
}

/**
 * The 024 durable-anchor guard's view (PRE-dispatch, outside the 027 ambiguity scope,
 * research R1): a failed search is treated as "no carrier" EXACTLY as 0.9.0 did — the
 * byte-identical posture for a create that has not been dispatched.
 */
async function carriersFor(port: LinearPort, config: ResolvedConfig, taskUuid: string): Promise<IssueView[]> {
  const probe = await probeCarriers(port, config, taskUuid);
  return "carriers" in probe ? probe.carriers : [];
}

// ────────────────────────── 027 cross-run reconciliation (contracts C2.1–C2.3)

/**
 * A `pending` intent from a crashed run: reconcile ONCE by canonical identity, NEVER
 * re-attempt. Unreconcilable ⇒ terminal indeterminate, CLASSIFIED (027 US4 groundwork).
 * A row born of a guarded re-dispatch spends the one guarded attempt either way: its
 * terminal hardens to permanent containment (edge case "Interruption during a guarded
 * re-dispatch"; C2.3 step 6).
 */
async function reconcilePendingCreate(
  context: RunContext,
  flow: TaskFlow,
  open: CreateIntent,
  ledger: StepLedger,
): Promise<void> {
  const uuid = flow.task.stableUuid;
  const probe = await probeCarriers(context.deps.port, context.config, uuid);
  if (!("searchFailure" in probe) && probe.carriers.length === 1) {
    const adopted = await context.deps.port.getIssue(probe.carriers[0]!.id);
    if (adopted !== null) {
      await updateCreateIntentStatus(context.deps.state, open.intentId, "confirmed-created");
      await landIssue(context, flow, adopted, open.intentId, ledger, true);
      context.outcomes.set(uuid, {
        taskUuid: uuid,
        decision: "create",
        status: "applied",
        issueId: adopted.id,
        detail: "crashed create reconciled by canonical attachment URL — existing issue adopted (FR-012)",
      });
      // 027 C3: a LANDED guarded re-dispatch recovered from the crash window is a
      // healing the report must surface (mode: guarded-re-dispatch-landed).
      if (open.guard?.bornOfGuardedAttempt === true) {
        context.reconciliations.push({
          taskUuid: uuid,
          mode: "guarded-re-dispatch-landed",
          intentId: open.intentId,
          issueId: adopted.id,
          ...(open.spawnedFromIntentId !== undefined ? { spawnedFromIntentId: open.spawnedFromIntentId } : {}),
        });
      }
      return;
    }
  }
  const born = open.guard?.bornOfGuardedAttempt === true;
  const cls: NonNullable<CreateIntent["ambiguityClass"]> =
    "searchFailure" in probe ? "search-failure" : probe.carriers.length >= 2 ? "multi-carrier" : "zero-carrier";
  const detail =
    "searchFailure" in probe
      ? screenText(context.screener, searchFailureDetail("prior create", probe.searchFailure))
      : indeterminateDetail(probe.carriers.length, "prior create");
  // 028 US1 — a CRASHED guarded attempt re-observing its parent's recorded class at
  // re-classification time is the same reproducible condition (FR-001 covers both
  // legs); class equality decides, never raw text. search-failure equality annotates.
  if (born && (cls === "zero-carrier" || cls === "search-failure")) {
    const parentClass = await recordedClassOf(context.deps, open);
    if (parentClass === cls) {
      const res = await recognizeGuardedAmbiguity(context.deps, context.reambig, {
        row: open,
        uuid,
        runId: context.runId,
        parentClass,
        observedClass: cls,
        observationKind: "crashed-guarded-classification",
        baseCause: detail,
        presentedTitle: flow.presentedTitle,
        teamKey: open.targetTeamKey,
        project: open.targetProject,
        // 029 D2 — evidence inputs for the zero-carrier terminal write (crash leg).
        ...(cls === "zero-carrier" ? { containment: containmentEvidenceArgs(context, flow, open) } : {}),
      });
      if (res.kind === "adopted") {
        await landIssue(context, flow, res.carrier, open.intentId, ledger, true);
        context.reambig.findings.delete(uuid);
        context.outcomes.set(uuid, {
          taskUuid: uuid,
          decision: "create",
          status: "applied",
          issueId: res.carrier.id,
          detail: `re-ambiguity alternate channel confirmed the identity carrier (${res.carrier.id}) — adopted with no create (028 US2)`,
        });
        context.reconciliations.push({
          taskUuid: uuid,
          mode: "carrier-adopted",
          intentId: open.intentId,
          issueId: res.carrier.id,
          viaAlternateChannel: true,
        });
        return;
      }
      if (res.kind === "multi-carrier-contained") {
        noteContained(context, uuid, open.intentId, "multi-carrier");
        context.outcomes.set(uuid, { taskUuid: uuid, decision: "create", status: "failed", detail: indeterminateDetail(2, "prior create") });
        return;
      }
      if (res.kind === "terminated" || res.kind === "annotated") {
        context.reambig.findings.set(uuid, res.attrs);
        if (res.kind === "terminated") noteContained(context, uuid, open.intentId, "zero-carrier");
        context.outcomes.set(uuid, {
          taskUuid: uuid,
          decision: "create",
          status: "failed",
          detail: res.kind === "terminated" ? `${detail}${reproducibleClause(res.attrs.reAmbiguityCount)}` : detail,
        });
        return;
      }
    }
  }
  await transitionCreateIntent(
    context.deps.state,
    open.intentId,
    {
      status: "indeterminate",
      ambiguityClass: cls,
      resolution: cls === "multi-carrier" || born ? "permanently-contained" : "re-resolvable",
      ambiguityCause: detail,
    },
    {
      kind: "classified",
      cause: `crashed intent resolved by observation: ${cls}${
        born ? " — born of a guarded attempt: permanently contained, the one guarded attempt is spent" : ""
      }`,
    },
  );
  if (born) {
    // New-class terminal containment records report honestly every run (research R5).
    context.outcomes.set(uuid, { taskUuid: uuid, decision: "create", status: "failed", detail });
  } else {
    skipOutcome(context, flow, detail);
  }
}

/**
 * The chain walk over the task's latest terminal `indeterminate` row (C2.1/C2.2):
 * legacy containment (byte-identical 0.9.0 skip, zero lookups) → new-class containment
 * (honest per-run failed cell) → re-resolution of a `re-resolvable` row (ONE probe;
 * 1→adopt, ≥2→contain, 0→guard protocol). A search failure observes nothing and
 * consumes nothing (US4 AC3).
 */
async function reResolveIndeterminate(
  context: RunContext,
  flow: TaskFlow,
  row: CreateIntent,
  intents: readonly CreateIntent[],
  ledger: StepLedger,
): Promise<boolean> {
  const uuid = flow.task.stableUuid;

  // 028 C9.3 (frozen terminal — clarification 2026-12-02 Q2): a `contained-reambiguated`
  // row is short-circuited BEFORE any port call. It never re-probes, never re-dispatches,
  // never reopens; it surfaces the same honest failed cell (degradation ⇒ exit 9) with
  // ZERO tracker requests on every later run (FR-014).
  // 029 C14.1.2/C14.2 — the ONE exception, inside a gated applying run ONLY: the pure
  // trigger evaluation happens immediately before the short-circuit. A trigger (evidence
  // change, or a consumed operator release — release wins, C14.1.3) un-contains the row
  // through the single ledger writer and authorizes EXACTLY ONE retry cycle through the
  // ordinary 027 re-resolution pipeline (C14.2.1). Absent a trigger the 028 posture
  // stands byte-identically: zero tracker reads, clause persists (C14.2.4).
  if (row.terminal === "contained-reambiguated") {
    const titles = runDerivedTitles(context, flow);
    const decision = evaluateUncontainment(row, titles, context.runId);
    if (decision.uncontain && decision.trigger !== undefined) {
      const uncontained = await uncontainCreateIntent(context.deps.state, row.intentId, {
        trigger: decision.trigger,
        runId: context.runId,
        currentTitle: decision.proof.currentTitle,
        collisionTitlesAtDecision: currentCollisionTitles(row, titles),
        ...(decision.proof.pendingReleaseKey !== undefined ? { pendingReleaseKey: decision.proof.pendingReleaseKey } : {}),
      });
      context.containedSightings.delete(uuid); // released — escalates again only if RE-contained
      const handled = await reResolvableCreatePipeline(context, flow, uncontained, ledger);
      await recordRetryCycleOutcome(context, row.intentId, decision.trigger, uuid);
      return handled;
    }
    await frozenContainmentCell(context, uuid, row, indeterminateDetail(0, "prior create"));
    return true;
  }

  if (row.ambiguityClass === undefined) {
    // Pre-feature legacy row: 0.9.0 posture byte-identical, never re-probed (FR-002).
    skipOutcome(context, flow, "prior create outcome indeterminate — replay permanently prohibited (FR-012); subtree remains skipped");
    return true;
  }

  if (row.resolution === "guarded-re-dispatch-granted") {
    // US2 AC4: when the spawned re-dispatch failed DEFINITELY (nothing dispatched), a
    // later run re-attempts the create as a normal fresh attempt — fall through.
    const spawned = intents.find((i) => i.intentId === row.guard?.spawnedIntentId);
    if (spawned !== undefined && spawned.status === "failed") return false;
    // 028 — when the guarded attempt RECOGNIZED and froze, the chain-relevant row is
    // the spawned terminal: surface ITS honest cell (clause + attributes), regardless
    // of same-millisecond `createdAt` tie-breaks in the intent listing.
    if (spawned !== undefined && spawned.terminal === "contained-reambiguated") {
      await frozenContainmentCell(context, uuid, spawned, indeterminateDetail(0, "prior create"));
      return true;
    }
    // 028 — an annotated re-ambiguity row (search-failure trail) carries its attributes.
    const rowAttrs = rowReAmbiguityAttributes(row);
    if (rowAttrs !== undefined) context.reambig.findings.set(uuid, rowAttrs);
    context.outcomes.set(uuid, {
      taskUuid: uuid,
      decision: "create",
      status: "failed",
      detail: screenText(context.screener, row.ambiguityCause ?? indeterminateDetail(0, "prior create")),
    });
    return true;
  }

  if (row.resolution !== "re-resolvable") {
    // 030 T035 (C17.4, data-model §4) — the multi-carrier trigger check rides the SAME
    // pure evaluation immediately BEFORE the frozen short-circuit, exactly as the 029
    // terminal branch does. Absent a trigger the 0.13.0 posture stands byte-identically:
    // zero tracker reads, clause persists. A trigger un-contains through the single
    // writer and authorizes EXACTLY ONE cycle through the pipeline matching the NEWEST
    // snapshot's class — multi-carrier ⇒ the no-dispatch retry pipeline (C17.4.1);
    // zero-carrier (a reclassified row, C17.5.2) ⇒ the ordinary 029 pipeline.
    if (row.ambiguityClass === "multi-carrier" && row.resolution === "permanently-contained") {
      const titles = runDerivedTitles(context, flow);
      const decision = evaluateUncontainment(row, titles, context.runId);
      if (decision.uncontain && decision.trigger !== undefined) {
        const uncontained = await uncontainCreateIntent(context.deps.state, row.intentId, {
          trigger: decision.trigger,
          runId: context.runId,
          currentTitle: decision.proof.currentTitle,
          collisionTitlesAtDecision: currentCollisionTitles(row, titles),
          ...(decision.proof.pendingReleaseKey !== undefined ? { pendingReleaseKey: decision.proof.pendingReleaseKey } : {}),
        });
        context.containedSightings.delete(uuid); // released — escalates again only if RE-contained
        const handled =
          newestSnapshot(uncontained)?.class === "zero-carrier"
            ? await reResolvableCreatePipeline(context, flow, uncontained, ledger)
            : await multiCarrierRetryPipeline(context, flow, uncontained, decision.trigger, ledger);
        if (newestSnapshot(uncontained)?.class === "zero-carrier") {
          // The 029 wrapper records the reclassified row's cycle outcome verbatim.
          await recordRetryCycleOutcome(context, row.intentId, decision.trigger, uuid);
        }
        return handled;
      }
    }
    // permanently-contained: no adoption, no re-dispatch, ever — but the run says so
    // (failed cell ⇒ finding ⇒ exit 9, research R5). 028 — annotated re-ambiguity rows
    // (search-failure equality, count only) carry their additive attributes here.
    const rowAttrs = rowReAmbiguityAttributes(row);
    if (rowAttrs !== undefined) context.reambig.findings.set(uuid, rowAttrs);
    noteContained(context, uuid, row.intentId, row.ambiguityClass ?? "zero-carrier");
    context.outcomes.set(uuid, {
      taskUuid: uuid,
      decision: "create",
      status: "failed",
      detail: screenText(context.screener, row.ambiguityCause ?? indeterminateDetail(0, "prior create")),
    });
    return true;
  }

  return reResolvableCreatePipeline(context, flow, row, ledger);
}

/**
 * The ordinary 027 re-resolution pipeline over a `re-resolvable` row: ONE probe →
 * 1→adopt, ≥2→contain, 0→the evidence-guarded re-dispatch protocol (C2.3, two fresh
 * same-run zero observations). 029: an un-contained post-029 zero-carrier row re-enters
 * THIS pipeline as its single authorized retry cycle (C14.2.1) — no second dispatch,
 * no second trigger, nothing persists into a later run (C14.2.2).
 */
async function reResolvableCreatePipeline(
  context: RunContext,
  flow: TaskFlow,
  row: CreateIntent,
  ledger: StepLedger,
): Promise<boolean> {
  const uuid = flow.task.stableUuid;
  const probe = await probeCarriers(context.deps.port, context.config, uuid);
  if ("searchFailure" in probe) {
    await transitionCreateIntent(context.deps.state, row.intentId, {}, {
      kind: "re-resolved",
      cause: `re-resolution probe failed (${probe.searchFailure}) — no observation recorded; intent stays re-resolvable (US4 AC3)`,
    });
    context.outcomes.set(uuid, {
      taskUuid: uuid,
      decision: "create",
      status: "failed",
      detail: screenText(context.screener, searchFailureDetail("prior create", probe.searchFailure)),
    });
    return true;
  }
  if (probe.carriers.length === 1) {
    await adoptReResolvedCarrier(context, flow, row, probe.carriers[0]!, ledger, "re-resolution probe");
    return true;
  }
  if (probe.carriers.length >= 2) {
    await containReResolvedObservation(context, row, `re-resolution observed ${probe.carriers.length} carriers sharing the canonical identity`);
    // 030 T032 (C17.1.1) — structured carrier evidence from the same probe set.
    await recordMultiCarrierEvidence(context, flow, row, issueCarriers(probe.carriers));
    context.outcomes.set(uuid, {
      taskUuid: uuid,
      decision: "create",
      status: "failed",
      detail: indeterminateDetail(probe.carriers.length, "prior create"),
    });
    return true;
  }

  // Zero carriers — the evidence-guarded re-dispatch protocol (C2.3): eligibility
  // requires zero-evidence (recorded zero-carrier, or a search-failure whose current
  // observation is zero — an unobserved probe never grants anything).
  // 030 C17.5.2: eligibility reads the CLASS OF RECORD — the newest snapshot (a
  // reclassified row's body stays multi-carrier history, V4; its class of record is
  // zero-carrier, and 029's guarded re-dispatch governs). Rows without a snapshot keep
  // the 029 body-class check verbatim.
  const zeroEvidence = (newestSnapshot(row)?.class ?? row.ambiguityClass) === "zero-carrier" || row.ambiguityClass === "search-failure";
  if (!zeroEvidence) {
    await containReResolvedObservation(context, row, "re-resolution observed zero carriers on a non-zero-evidence row — defensive containment");
    context.outcomes.set(uuid, {
      taskUuid: uuid,
      decision: "create",
      status: "failed",
      detail: indeterminateDetail(0, "prior create"),
    });
    return true;
  }
  const observedAt = context.deps.clock.now().toISOString();

  // Fresh absence re-check IMMEDIATELY before the dispatch, same run (FR-005/FR-008).
  const recheck = await probeCarriers(context.deps.port, context.config, uuid);
  if ("searchFailure" in recheck) {
    await transitionCreateIntent(context.deps.state, row.intentId, {}, {
      kind: "re-resolved",
      cause: `pre-dispatch absence re-check failed (${recheck.searchFailure}) — no observation recorded; eligibility untouched (US4 AC3)`,
    });
    context.outcomes.set(uuid, {
      taskUuid: uuid,
      decision: "create",
      status: "failed",
      detail: screenText(context.screener, searchFailureDetail("prior create", recheck.searchFailure)),
    });
    return true;
  }
  if (recheck.carriers.length === 1) {
    // Guard race (edge case): visibility resolved between the reads — adopt, no dispatch.
    await adoptReResolvedCarrier(context, flow, row, recheck.carriers[0]!, ledger, "guard re-check");
    return true;
  }
  if (recheck.carriers.length >= 2) {
    await containReResolvedObservation(context, row, `guard re-check observed ${recheck.carriers.length} carriers — no dispatch (FR-006)`);
    // 030 T032 (C17.1.1) — structured carrier evidence from the same re-check set.
    await recordMultiCarrierEvidence(context, flow, row, issueCarriers(recheck.carriers));
    context.outcomes.set(uuid, {
      taskUuid: uuid,
      decision: "create",
      status: "failed",
      detail: indeterminateDetail(recheck.carriers.length, "prior create"),
    });
    return true;
  }
  // 030 T019(b) (C16.1.2b/c) — the SHARED gate now adjudicates the guarded re-dispatch
  // in place of the ad-hoc per-leg carrier-existence re-check: the dispatch is judged
  // against ALL of this run's carrier observations (the fresh scan + match attribution)
  // and the run's claim registry, not only the identity-only re-check. On block the row
  // follows ORDINARY classification (C16.1.3): exactly one carrier → adopt, ≥2 →
  // multi-carrier containment, claim-only → containment with the grant spent —
  // existing vocabularies only (C16.4.2), zero added tracker requests.
  const gate = evaluateCarrierGate(context, flow, row);
  if (gate.blocked) {
    if (gate.carriers.length === 1) {
      const observed = gate.carriers[0]!;
      const carrier = (await context.deps.port.getIssue(observed.issueId)) ?? observed.detail!;
      await adoptReResolvedCarrier(context, flow, row, carrier, ledger, "carrier-uniqueness gate");
      return true;
    }
    const count = Math.max(gate.carriers.length, 1);
    await containReResolvedObservation(
      context,
      row,
      gate.carriers.length >= 2
        ? `carrier-uniqueness gate observed ${String(count)} carriers sharing the canonical identity — no dispatch (030 C16.1.3, FR-006)`
        : "the canonical title is already claimed by a create dispatched this run — no dispatch (030 C16.2.2)",
    );
    // 030 T032 (C17.1.1) — the gate-observed candidate set is the observed set that
    // produced this multi-carrier classification; capture it when ≥2.
    if (gate.carriers.length >= 2) {
      await recordMultiCarrierEvidence(context, flow, row, gateCarrierSet(gate.carriers));
    }
    context.outcomes.set(uuid, {
      taskUuid: uuid,
      decision: "create",
      status: "failed",
      detail: indeterminateDetail(count, "prior create"),
    });
    return true;
  }
  const recheckAt = context.deps.clock.now().toISOString();
  await guardedReDispatch(context, flow, row, observedAt, recheckAt, ledger);
  return true;
}

/** C2.2 — adopt the single re-resolved carrier: terminal `reconciled`, subtree resumes THIS run. */
async function adoptReResolvedCarrier(
  context: RunContext,
  flow: TaskFlow,
  row: CreateIntent,
  carrierView: IssueView,
  ledger: StepLedger,
  viaLabel: string,
): Promise<void> {
  const uuid = flow.task.stableUuid;
  const adopted = (await context.deps.port.getIssue(carrierView.id)) ?? carrierView;
  await transitionCreateIntent(
    context.deps.state,
    row.intentId,
    { status: "reconciled", resolution: "reconciled-by-adoption" },
    {
      kind: "reconciled-by-adoption",
      cause: `cross-run ${viaLabel} found exactly one carrier (${adopted.id}) — adopted with no re-dispatch (027 US1)`,
    },
  );
  await landIssue(context, flow, adopted, row.intentId, ledger, true);
  context.outcomes.set(uuid, {
    taskUuid: uuid,
    decision: "create",
    status: "applied",
    issueId: adopted.id,
    detail: `prior create reconciled on a later run by canonical attachment URL — existing issue adopted (${viaLabel}, 027 US1)`,
  });
  context.reconciliations.push({ taskUuid: uuid, mode: "carrier-adopted", intentId: row.intentId, issueId: adopted.id });
}

/** C2.2 — a later ≥2-carrier observation re-classifies the row terminal-contained (containment never lifts). */
async function containReResolvedObservation(context: RunContext, row: CreateIntent, observation: string): Promise<void> {
  await transitionCreateIntent(
    context.deps.state,
    row.intentId,
    { resolution: "permanently-contained", ambiguityClass: "multi-carrier" },
    { kind: "contained", cause: observation },
  );
}

/**
 * 030 T035 (contract C17.4, research D7) — the MULTI-CARRIER retry pipeline, sibling of
 * `reResolvableCreatePipeline` and owned by exactly one authorized trigger. It owns NO
 * dispatch call: there is no `createIssue` anywhere on this path — the pipeline is
 * structurally incapable of a create (C17.4.1). Exhaustive outcomes (C17.4.2):
 *  - probe failure ⇒ honest no-op — the row stays re-resolvable, nothing is recorded,
 *    nothing is concluded (US4 posture, never absence-by-timeout);
 *  - exactly one carrier ⇒ ADOPT and land through the existing 027 adoption path
 *    (`retry-cycle-landed`, `carrier-adopted` reconciliation) — the only landing shape;
 *  - ≥2 carriers ⇒ re-contain LOUDLY: `retry-cycle-recontained` with a FRESH snapshot
 *    naming the CURRENT carriers (the first containment is never re-pointed, V3);
 *  - zero observed carriers ⇒ the recorded set must be PROVEN absent before anything is
 *    concluded: surviving recorded carriers ⇒ re-contain naming them; every recorded
 *    carrier proven absent ⇒ `appendReclassificationRecord` + re-contain with a FRESH
 *    ZERO-carrier snapshot (C17.5.1, clarification Q2) — the observing cycle creates
 *    NOTHING; a create only ever happens later under 029's absence-proof-guarded path.
 * Never guesses: no title edits, no winner-picking, no dispatch (FR-011/FR-012).
 */
async function multiCarrierRetryPipeline(
  context: RunContext,
  flow: TaskFlow,
  row: CreateIntent,
  trigger: UncontainmentTrigger,
  ledger: StepLedger,
): Promise<boolean> {
  const uuid = flow.task.stableUuid;
  const probe = await probeCarriers(context.deps.port, context.config, uuid);
  if ("searchFailure" in probe) {
    await transitionCreateIntent(context.deps.state, row.intentId, {}, {
      kind: "re-resolved",
      cause: `multi-carrier retry cycle probe failed (${probe.searchFailure}) — no observation recorded; the row stays re-resolvable (US4 honesty)`,
    });
    context.outcomes.set(uuid, {
      taskUuid: uuid,
      decision: "create",
      status: "failed",
      detail: screenText(context.screener, searchFailureDetail("prior create", probe.searchFailure)),
    });
    return true;
  }
  if (probe.carriers.length === 1) {
    await adoptReResolvedCarrier(context, flow, row, probe.carriers[0]!, ledger, "multi-carrier retry cycle");
    await appendRetryCycleOutcome(context.deps.state, row.intentId, {
      kind: "retry-cycle-landed",
      trigger,
      runId: context.runId,
      mode: "carrier-adopted",
    });
    return true;
  }
  if (probe.carriers.length >= 2) {
    await reContainMultiCarrier(context, flow, row, trigger, issueCarriers(probe.carriers));
    return true;
  }

  // Zero observed — NOTHING may be concluded until the recorded set is adjudicated
  // against the tracker (C17.5.1: absence is PROVEN, never assumed).
  const recorded = newestSnapshot(row)?.carriers ?? [];
  const survivors: IssueView[] = [];
  const provenAbsent: string[] = [];
  let unprovable = recorded.length === 0;
  for (const carrier of recorded) {
    if (carrier.issueId === undefined) {
      unprovable = true; // no identity to check — absence cannot be proven
      continue;
    }
    try {
      const view = await context.deps.port.getIssue(carrier.issueId);
      if (view !== null && view !== undefined && !view.archived) {
        survivors.push(view);
      } else {
        provenAbsent.push(carrier.issueKey);
      }
    } catch {
      unprovable = true;
    }
  }
  if (survivors.length === 1) {
    // Exactly ONE recorded carrier still stands — the resolution is adoption (C17.4.2:
    // the only landing shape; the recorded identity is checked at the tracker, never
    // assumed from the ledger).
    await adoptReResolvedCarrier(context, flow, row, survivors[0]!, ledger, "multi-carrier retry cycle (recorded carrier)");
    await appendRetryCycleOutcome(context.deps.state, row.intentId, {
      kind: "retry-cycle-landed",
      trigger,
      runId: context.runId,
      mode: "carrier-adopted",
    });
    return true;
  }
  if (survivors.length > 1) {
    // Recorded carriers still compete — the hazard persists: re-contain naming the survivors.
    await reContainMultiCarrier(
      context,
      flow,
      row,
      trigger,
      survivors.map((v) => ({ issueId: v.id, issueKey: v.key, title: v.title })),
    );
    return true;
  }
  if (unprovable) {
    // Absence NOT proven and nothing observed: the recorded evidence stands (carry it
    // forward verbatim — a snapshot nothing disproved is still the newest truth).
    await reContainMultiCarrier(
      context,
      flow,
      row,
      trigger,
      recorded.map((c) => ({ issueId: c.issueId, issueKey: c.issueKey, title: c.title })),
    );
    return true;
  }

  // EVERY recorded carrier proven absent ⇒ the class transition (C17.5.1, Q2): append
  // the reclassification record, then re-contain with a FRESH ZERO-carrier snapshot.
  // This cycle creates nothing (C17.5.1); 029's zero-carrier rules govern from here on
  // (C17.5.2) while the row body stays recorded history (V4).
  await appendReclassificationRecord(
    context.deps.state,
    row.intentId,
    {
      absentCarrierKeys: [...provenAbsent].sort(),
      collisionTitles: [...new Set(currentCollisionTitles(row, runDerivedTitles(context, flow)))].sort(),
      currentTitle: screenText(context.screener, flow.presentedTitle),
    },
    context.runId,
  );
  await transitionCreateIntent(
    context.deps.state,
    row.intentId,
    { status: "indeterminate", resolution: "permanently-contained" },
    {
      kind: "contained",
      cause:
        `reclassified zero-carrier: every recorded carrier proven absent in the authorized retry cycle ` +
        `(${provenAbsent.join(", ")}) — re-contained under 029 accounting, nothing created (030 C17.5.1, Q2)`,
    },
  );
  await appendRetryCycleOutcome(context.deps.state, row.intentId, {
    kind: "retry-cycle-recontained",
    trigger,
    runId: context.runId,
    evidence: buildContainmentBlock(context, flow, row, "zero-carrier", []),
  });
  noteContained(context, uuid, row.intentId, "zero-carrier");
  context.outcomes.set(uuid, {
    taskUuid: uuid,
    decision: "create",
    status: "failed",
    detail: indeterminateDetail(0, "prior create"),
  });
  return true;
}

/** C17.4.2 — the loud re-containment of an authorized multi-carrier retry cycle: the
 *  terminal posture through the EXISTING vocabularies (transition `contained` + trail
 *  `retry-cycle-recontained` carrying the FRESH snapshot), never a re-pointed first
 *  containment (V3), never a create (C17.4.1). */
async function reContainMultiCarrier(
  context: RunContext,
  flow: TaskFlow,
  row: CreateIntent,
  trigger: UncontainmentTrigger,
  observed: readonly ObservedCarrier[],
): Promise<void> {
  const uuid = flow.task.stableUuid;
  await transitionCreateIntent(
    context.deps.state,
    row.intentId,
    { status: "indeterminate", ambiguityClass: "multi-carrier", resolution: "permanently-contained" },
    {
      kind: "contained",
      cause: "authorized multi-carrier retry cycle re-observed competing carriers — re-contained, never re-created (030 C17.4.2)",
    },
  );
  const carriers = sortCarriers(observed);
  await appendRetryCycleOutcome(context.deps.state, row.intentId, {
    kind: "retry-cycle-recontained",
    trigger,
    runId: context.runId,
    ...(carriers.length > 0 ? { evidence: buildContainmentBlock(context, flow, row, "multi-carrier", carriers) } : {}),
  });
  noteContained(context, uuid, row.intentId, "multi-carrier");
  context.outcomes.set(uuid, {
    taskUuid: uuid,
    decision: "create",
    status: "failed",
    detail: indeterminateDetail(Math.max(observed.length, 2), "prior create"),
  });
}

/**
 * C2.3 — the ONE evidence-guarded re-dispatch: the original row goes terminal
 * `guarded-re-dispatch-granted` carrying both same-run zero stamps + the spawned id,
 * and the dispatch rides a NEW intent row (research R4) through the shared
 * single-attempt path. Blind replay is structurally impossible: nothing here dispatches
 * without the two fresh observations the caller just gathered (FR-008).
 */
async function guardedReDispatch(
  context: RunContext,
  flow: TaskFlow,
  row: CreateIntent,
  observedAt: string,
  recheckAt: string,
  ledger: StepLedger,
): Promise<void> {
  const uuid = flow.task.stableUuid;

  // State resolution identical to a first create; unresolvable ⇒ NO grant, NO
  // dispatch, eligibility untouched (a later run re-attempts with fresh evidence).
  const resolution = resolveCreateStateType(context, flow);
  if ("failure" in resolution) {
    context.outcomes.set(uuid, { taskUuid: uuid, decision: "create", status: "failed", detail: resolution.failure });
    return;
  }

  const spawnedIntentId = redispatchIntentIdFor(row.intentId, retryCycleIndex(row));
  await transitionCreateIntent(
    context.deps.state,
    row.intentId,
    {
      resolution: "guarded-re-dispatch-granted",
      guard: {
        ...(row.guard ?? {}),
        evidence: { runId: context.runId, observedAt, recheckAt },
        spawnedIntentId,
      },
    },
    {
      kind: "delegated-to-guarded-re-dispatch",
      cause: "evidence-guarded re-dispatch granted — two fresh zero-carrier observations within the same run, the second immediately preceding the dispatch (FR-005/FR-008)",
    },
  );

  const spawned = await writeCreateIntentBeforeAttempt(context.deps.state, {
    intentId: spawnedIntentId,
    runId: context.runId,
    taskUuid: uuid,
    targetTeamKey: flow.routing.teamKey,
    targetProject: createProject(context, flow),
    spawnedFromIntentId: row.intentId,
    guard: { bornOfGuardedAttempt: true },
  });
  await dispatchCreateAttempt(context, flow, spawned, ledger, resolution.stateType, true, retryCycleIndex(row) + 2);

  // C3 surfacing: a LANDED guarded re-dispatch is a healing the report must show.
  const outcome = context.outcomes.get(uuid);
  if (outcome !== undefined && outcome.status === "applied") {
    context.reconciliations.push({
      taskUuid: uuid,
      mode: "guarded-re-dispatch-landed",
      intentId: spawned.intentId,
      issueId: outcome.issueId ?? "",
      spawnedFromIntentId: row.intentId,
    });
  }
}

/**
 * Deterministic spawned-intent id (research R4): stable per parent, never collides with
 * a plan id. 029 C14.2 — REMEDIATION CYCLES get a cycle-scoped id (the count of the
 * row's `uncontained` trail entries): cycle 0 keeps the historical id BYTE-IDENTICALLY
 * (frozen 027/028 surfaces), while a fresh retry cycle can never overwrite a prior
 * cycle's frozen terminal row.
 */
function redispatchIntentIdFor(parentIntentId: string, cycle = 0): string {
  return createHash("sha256")
    .update(`${parentIntentId}\u0000guarded-redispatch${cycle > 0 ? `\u0000retry-cycle-${cycle}` : ""}`, "utf8")
    .digest("hex");
}

/** The retry-cycle index of a row: its appended `uncontained` trail entries (C14.2). */
function retryCycleIndex(row: CreateIntent): number {
  let n = 0;
  for (const entry of row.trail ?? []) {
    if ("kind" in entry && entry.kind === "uncontained") n += 1;
  }
  return n;
}

/** Deterministic content-derived intent id (stable per plan+task pair). */
function intentIdFor(planId: string, taskUuid: string): string {
  return createHash("sha256").update(`${planId}\u0000intent\u0000${taskUuid}`, "utf8").digest("hex");
}

function createProject(context: RunContext, flow: TaskFlow): string {
  const routed = flow.routing.project;
  if (typeof routed === "string" && routed.length > 0) return routed;
  return context.config.teams[flow.routing.teamKey]?.projects[0] ?? "default";
}

async function resolvedParentIssueId(context: RunContext, flow: TaskFlow): Promise<string | undefined> {
  const parentUuid = flow.task.parentUuid;
  if (parentUuid === undefined) return undefined;
  return context.outcomes.get(parentUuid)?.issueId;
}

/** Land a created/adopted issue: create-step `applied` → page-0 rewrite → `issue-created`. */
async function landIssue(
  context: RunContext,
  flow: TaskFlow,
  view: IssueView,
  intentId: string,
  ledger: StepLedger,
  reconciled: boolean,
): Promise<void> {
  const safeView: IssueView = {
    ...view,
    title: screenText(context.screener, view.title),
    description: screenText(context.screener, view.description),
  };
  const after = createIssueAfterSnapshot(safeView, reconciled);
  const step = takeStep(ledger, planCreateIssueOp({ taskUuid: flow.task.stableUuid, intentId }));
  if (context.journal !== null && step !== null) {
    await recordStepTransition(context.deps.state, context.deps.config, context.options.keyProvider, context.deps.clock, context.runId, {
      opId: step.opId,
      stepState: "applied",
      targetIssueId: view.id,
      afterSnapshot: after,
    });
  }
  context.mutationsLanded = true;
  await landPageZeroAndEvent(context, flow, view.id, ledger, () => historyEvent(context, flow, "issue-created"));
  await landAssignedTaskLine(context, flow, view, ledger);
  advanceCheckpoint(context, flow, view);
}

/**
 * Rewrite the assigned task line in place with the created/adopted issue's reference +
 * derived title through 004 `renderTaskLines` (contracts/engine-pipeline.md stage 5:
 * "Assigned task lines are rewritten via 004 renderTaskLines with the issue reference
 * and derived title"). The write lands on the create task's planned `render-file` step
 * (manifest file backup precedes it — T034 world plan.json). A 004 refusal (target line
 * inside a conflict block / frozen section) SKIPS the rewrite per the frozen rule; the
 * planned step simply never transitions.
 */
async function landAssignedTaskLine(
  context: RunContext,
  flow: TaskFlow,
  view: IssueView,
  ledger: StepLedger,
): Promise<void> {
  const keyMatch = /^(.+)-(\d+)$/.exec(view.key);
  if (keyMatch === null) return;
  if (flow.task.kind === "document") {
    // 022 C6.1/R10: document tasks have no renderable task line — the document itself is
    // the content and repository `tasks/` files are never written. No render assignment,
    // ever; the planned step (if any) stays pending.
    return;
  }
  const abs = join(context.plan.repositoryRoot, flow.filePath);
  let content: string;
  try {
    content = readFileSync(abs, "utf8");
  } catch {
    return; // Unreadable source file — the planned render op stays pending.
  }
  const issueRef: IssueRef = { key: keyMatch[1]!, number: Number(keyMatch[2]) };
  const assignments: readonly LineAssignment[] = [
    // RAW title: capability tags are repository content (017 C3.5); only ISSUE titles are stripped.
    { task: flow.task, desiredTitle: screenText(context.screener, flow.rawBaseTitle), issueRef },
  ];
  let rendered: string;
  try {
    rendered = renderTaskLines(
      flow.filePath,
      content,
      assignments,
      context.config,
      flow.checklistIdPattern === undefined ? {} : { checklistIdPattern: flow.checklistIdPattern },
    ).content;
  } catch {
    return; // 004 refuses a conflict-block/frozen target — skipped, never forced.
  }
  if (rendered === content) return;
  const step = takeStep(
    ledger,
    planRenderFileOp({
      taskUuid: flow.task.stableUuid,
      filePath: flow.filePath,
      beforeContentHash: sha256(content),
      afterContentHash: sha256(rendered),
    }),
  );
  writeRepoFileAtomic(abs, rendered);
  recordRender(context.fileRenders, flow.filePath, flow.task.lineNumber, flow.task.lineNumber, content, rendered);
  if (context.journal !== null && step !== null) {
    await recordStepTransition(context.deps.state, context.deps.config, context.options.keyProvider, context.deps.clock, context.runId, {
      opId: step.opId,
      stepState: "applied",
      afterSnapshot: { kind: "render-file", afterContentHash: sha256(rendered) },
    });
  }
}

// ──────────────────────────────────────────────────────────── update flow

async function runUpdateFlow(context: RunContext, flow: TaskFlow, ledger: StepLedger): Promise<void> {
  const uuid = flow.task.stableUuid;
  const decision = flow.entry.decision;
  const issue = flow.issue;
  if (issue === undefined) {
    context.outcomes.set(uuid, {
      taskUuid: uuid,
      decision,
      status: "failed",
      detail: "matched issue is absent on re-fetch — zero mutations toward this cell",
    });
    return;
  }

  // ── 030 C15.3 — feature-component disagreement ────────────────────────────────────
  // The plan suppressed the title WRITE (neither title rewritten, C15.3.2); surface it
  // LOUD on EVERY run — an additive entry in the EXISTING channel-not-applied vocabulary
  // (the kind enum gains no value) until resolved at the source (C15.3.3). Non-title
  // channels continue below exactly as planned (Constitution II).
  const mismatchLabel = flow.entry.reasons.find((r) => r.startsWith("feature-identity-mismatch:"));
  if (mismatchLabel !== undefined) {
    const parsed = /^feature-identity-mismatch:expected=([^,]+),actual=(.*)$/.exec(mismatchLabel);
    context.degradations.push({
      taskUuid: uuid,
      kind: "channel-not-applied",
      field: "title",
      cause: "feature identity mismatch — the title write was suppressed; resolve the feature folder or the carrier identity at the source",
      ...(parsed !== null
        ? { featureIdentity: { expectedFeature: parsed[1]!, actualFeature: parsed[2]! } }
        : {}),
    });
  }

  // ── overwrite-spec: R4 marker block into the mirror region; the issue is untouched. ─
  if (decision === "conflict" && flow.action === "overwrite-spec") {
    await renderConflictFile(context, flow, issue, ledger);
    return;
  }

  // ── matrix §3 `prefer-newer` winner resolution (tracker-newer ⇒ overwrite-spec). ───
  // Degraded pairs (§3 rows 3–4) never reach here — the plan labels them `degraded:true`
  // and the report-only branch handled them. What survives is a live winner: `spec-changed`
  // (§3 row 1) is the fall-through update below (push the spec section ⇒ the
  // `description-updated` winner effect); a strictly ADVANCING `issue.updatedAt` over the
  // checkpoint's (§3 row 2) is tracker-newer ⇒ the overwrite-spec effect: marker block
  // into the file, zero pushes to the issue.
  if (decision === "conflict" && flow.action === "prefer-newer") {
    const checkpoint = context.checkpointMap[uuid];
    const trackerNewer = checkpoint !== undefined && issue.updatedAt > checkpoint.issueUpdatedAt;
    if (trackerNewer) {
      // 025 T023 (contracts/run-verdict-and-exit.md C2; plan-entry contract C3): the plan
      // could not have known — a PLANNED title channel (025 US2 rides conflict pushes)
      // now early-returns to the render-file effect, and the marker block embeds only the
      // description sides. The title is "planned, not applied": surfaced as a
      // channel-not-applied finding + outcome detail (reporting only — the containment
      // itself keeps its matrix §2 posture, FR-007). The description channel CONVERGES into
      // the marker block; pre-025 classes stay byte-identical, so no finding for it.
      const titlePlanned = flow.entry.changedFields.includes("title");
      await renderConflictFile(
        context,
        flow,
        issue,
        ledger,
        titlePlanned ? "title: planned, not applied (prefer-newer resolved tracker-newer — conflict markers rendered)" : undefined,
      );
      if (titlePlanned) {
        context.degradations.push({
          taskUuid: uuid,
          kind: "channel-not-applied",
          field: "title",
          cause: "prefer-newer resolved tracker-newer — conflict markers rendered",
        });
      }
      return;
    }
  }

  // Precondition re-check builds the patch from LIVE issue vs desired state; the plan's
  // changedFields bounds WHICH channels may ever be patched (R7).
  const changed = flow.entry.changedFields;
  const patch: MutablePatch = {};
  // 023 C6.3 — the entry's `lane:<lane>` label marks a lane-driven state cell; such a
  // cell resolves through the lane map against the LIVE snapshot, never the completion
  // checkbox (the event log is the sole status authority, C6.1).
  const laneLabel = flow.entry.reasons.find((r) => r.startsWith("lane:"));
  const laneDriven = laneLabel !== undefined;
  const screenedTitle = screenText(context.screener, flow.presentedTitle);
  if (changed.includes("title") && issue.title !== screenedTitle) patch.title = screenedTitle;
  if (changed.includes("description")) {
    const desired = desiredIssueDescription(context, flow);
    if (desired !== issue.description) patch.description = desired;
  }
  if (changed.includes("state")) {
    if (laneDriven && !stateMappingActive(context.config, flow.routing.teamKey)) {
      // C3.2 (T024): mapping OFF at apply time ⇒ a lane-driven move never mutates (the
      // plan predates the disable; the live config wins, mirroring `completionStateId`).
      skipOutcome(context, flow, "state-mapping-disabled — configured disable landed after planning; state left untouched");
      return;
    }
    if (laneDriven) {
      let resolved: ReturnType<typeof resolveLaneState> | "conflict" = null;
      try {
        resolved = resolveLaneState(context.config, context.snapshot, flow.routing.teamKey, laneLabel!.slice("lane:".length));
      } catch {
        resolved = "conflict"; // the conflict posture of the completion path — never a guess
      }
      if (resolved === "conflict") {
        context.outcomes.set(uuid, {
          taskUuid: uuid,
          decision,
          status: "failed",
          issueId: issue.id,
          detail: "lane-state mapping: the live workflow snapshot does not resolve the mapped lane state — no mutation toward this cell",
        });
        return;
      }
      // Unmapped at apply time (never reaches here from a plan) ⇒ untouched; live already
      // matches the mapped type ⇒ idempotent, no patch (C6.2).
      if (resolved !== null && issue.stateType !== resolved.stateType) patch.stateTypeId = resolved.stateId;
    } else {
      const stateId = await completionStateId(context, flow);
      if (stateId === "conflict") {
        context.outcomes.set(uuid, {
          taskUuid: uuid,
          decision,
          status: "failed",
          issueId: issue.id,
          detail: "completion mapping: the live workflow snapshot does not resolve the desired state — no mutation toward this cell",
        });
        return;
      }
      if (stateId !== null) patch.stateTypeId = stateId;
    }
  }

  if (Object.keys(patch).length > 0) {
    const updated = await context.deps.port.updateIssue(issue.id, patch);
    context.mutationsLanded = true;
    const step = takeStep(
      ledger,
      planUpdateIssueOp({
        taskUuid: uuid,
        targetIssueId: issue.id,
        priorFields: priorFieldsFor(context, issue, patch),
        patchedFields: patch,
      }),
    );
    if (context.journal !== null && step !== null) {
      await recordStepTransition(context.deps.state, context.deps.config, context.options.keyProvider, context.deps.clock, context.runId, {
        opId: step.opId,
        stepState: "applied",
        targetIssueId: issue.id,
        afterSnapshot: { kind: "update-issue", fields: patch },
      });
    }
    const primary = (["title", "description", "stateTypeId"] as const).find((f) => patch[f] !== undefined)!;
    // Lane-driven state cells append `lane-changed` (A-023-3 additive kind); every other
    // field keeps its frozen mapping — a combined patch still names one primary field.
    const kind = primary === "stateTypeId" ? historyKindForStateChange(laneDriven) : historyKindForUpdatedField(primary);
    // 034 T030: the landed state NAME for the honest journal wording (snapshot lookup,
    // same source as the `stateName:` event reference below).
    const landedStateName =
      patch.stateTypeId === undefined
        ? undefined
        : context.snapshot
            .find((c) => c.teamKey === flow.routing.teamKey)
            ?.workflowStates.find((s) => s.id === patch.stateTypeId)?.name;
    await landPageZeroAndEvent(
      context,
      flow,
      issue.id,
      ledger,
      (landedHash) => historyEvent(context, flow, kind, eventReferences(context, flow, landedHash, patch), landedStateName),
    );
    advanceCheckpoint(context, flow, updated);
    context.outcomes.set(uuid, {
      taskUuid: uuid,
      decision,
      status: "applied",
      issueId: issue.id,
      ...(decision === "conflict" && flow.action !== undefined
        ? { detail: `resolved by the configured action '${flow.action}'` }
        : {}),
    });
    return;
  }

  // Everything already matches live (a checkbox-only completion whose live state re-checks
  // identical, or self-resolved plan drift): the converged posture writes NOTHING — a
  // byte-identical page-0 rewrite would be a duplicate write (FR-015 idempotence).
  advanceCheckpoint(context, flow, issue);
  context.outcomes.set(uuid, { taskUuid: uuid, decision, status: "applied", issueId: issue.id });
}

function priorFieldsFor(context: RunContext, issue: IssueView, patch: IssueUpdatePatch): IssueUpdatePatch {
  // Prior tracker values ride journal material — sanitize through the screener too, so a
  // sealed step can never carry raw secret material (clean values pass through verbatim).
  const prior: MutablePatch = {};
  if (patch.title !== undefined) prior.title = screenText(context.screener, issue.title);
  if (patch.description !== undefined) prior.description = screenText(context.screener, issue.description);
  if (patch.stateTypeId !== undefined) prior.stateTypeId = issue.stateType;
  return prior;
}

async function renderConflictFile(
  context: RunContext,
  flow: TaskFlow,
  issue: IssueView,
  ledger: StepLedger,
  /** 025 T023 — when a planned channel was bounded out by this apply-time winner
   *  resolution, the surface text appended to the outcome detail (reporting only). */
  plannedNotApplied?: string,
): Promise<void> {
  const uuid = flow.task.stableUuid;
  const abs = join(context.plan.repositoryRoot, flow.filePath);
  let content: string;
  try {
    content = readFileSync(abs, "utf8");
  } catch {
    context.outcomes.set(uuid, {
      taskUuid: uuid,
      decision: "conflict",
      status: "failed",
      issueId: issue.id,
      detail: "overwrite-spec refused: the task source file is unreadable — nothing was mutated",
    });
    return;
  }
  backupFile(context, flow.filePath, content);
  const bodyStart = flow.task.taskBody.startLine + 1;
  const bodyEnd = flow.task.taskBody.endLine;
  const shift = renderSpliceShift(context.fileRenders, flow.filePath, bodyStart, bodyEnd);
  const after = shift === null ? null : overwriteRenderedContent(content, context.config, flow, issue, shift);
  if (after === null) {
    context.outcomes.set(uuid, {
      taskUuid: uuid,
      decision: "conflict",
      status: "failed",
      issueId: issue.id,
      detail: "overwrite-spec refused: the section already carries or is covered by a conflict-marker block (matrix §4 nested-marker refusal) — resolve manually",
    });
    return;
  }
  const step = takeStep(ledger, planRenderFileOp({ taskUuid: uuid, filePath: flow.filePath, beforeContentHash: sha256(content), afterContentHash: sha256(after) }));
  writeRepoFileAtomic(abs, after);
  recordRender(context.fileRenders, flow.filePath, bodyStart, bodyEnd, content, after);
  context.mutationsLanded = true;
  if (context.journal !== null && step !== null) {
    await recordStepTransition(context.deps.state, context.deps.config, context.options.keyProvider, context.deps.clock, context.runId, {
      opId: step.opId,
      stepState: "applied",
      afterSnapshot: { kind: "render-file", afterContentHash: sha256(after) },
    });
  }
  await appendHistoryEvent(context.ctx, {
    issueId: issue.id,
    taskUuid: flow.task.stableUuid,
    event: historyEvent(context, flow, "conflict-detected", ["action:overwrite-spec", `rendered:${flow.filePath}`]),
  });
  context.outcomes.set(uuid, {
    taskUuid: uuid,
    decision: "conflict",
    status: "applied",
    issueId: issue.id,
    detail:
      "conflict-marker block rendered into the spec file; the tracker was never mutated (matrix §2 overwrite-spec)" +
      (plannedNotApplied !== undefined ? `; ${plannedNotApplied}` : ""),
  });
}

async function completionStateId(context: RunContext, flow: TaskFlow): Promise<string | null | "conflict"> {
  const teamKey = flow.routing.teamKey;
  // C3.2 (T024): an inactive team never moves state on this seam — a plan built before
  // a config change (or a hand-crafted store) can never smuggle a completion move.
  if (!stateMappingActive(context.config, teamKey)) return null;
  let stateName: string;
  try {
    // 034 (state-ops C1.3): the move targets the RESOLVED six-class placement; an
    // unresolvable target keeps this seam's conflict posture.
    stateName = resolveCompletionTarget(context.config, teamKey, flow.task).stateName;
  } catch {
    return "conflict";
  }
  if (flow.issue?.stateType === stateName) return null; // live state already matches
  try {
    return resolveWorkflowStateId(context.snapshot, teamKey, stateName);
  } catch {
    return "conflict";
  }
}

// ────────────────────────────────────────────────── history pages (payload)

/**
 * Rewrite page 0 authoritatively (payload.ts owns the payload schema + chain). Returns
 * the mirror hash the payload carries — the SAME normalized hash the checkpoint advances
 * to (the attachment-state cross-check compares them).
 */
// ─────────────────────────────────────────────────── page-0 landing (folded)

/** Chain-walk hard bound (mirrors 007/payload.ts `MAX_CHAIN_PAGES`). */
const MAX_CHAIN_PAGES = 1000;

/** payload.ts `screened()` twin: blocking findings throw, non-blocking output wins. */
function screenPayloadField(context: RunContext, text: string, label: string): string {
  const result = context.screener.screen(text);
  if (result.blocked.length > 0) {
    throw new PayloadScreeningError(
      `attachment payload propagation blocked by security screening (${label}): ${result.blocked.join(", ")}`,
    );
  }
  return result.output;
}

function screenFrameworkMetadata(context: RunContext, md: FrameworkMetadata): FrameworkMetadata {
  return {
    // Closed vocabulary (not free text from the spec boundary) — verbatim, as payload.ts does.
    frameworkId: md.frameworkId,
    ...(md.featureName !== undefined
      ? { featureName: screenPayloadField(context, md.featureName, "frameworkMetadata.featureName") }
      : {}),
    filePath: screenPayloadField(context, md.filePath, "frameworkMetadata.filePath"),
    ...(md.localTaskId !== undefined
      ? { localTaskId: screenPayloadField(context, md.localTaskId, "frameworkMetadata.localTaskId") }
      : {}),
  };
}

function presentationOf(config: RunContext["config"]): {
  readonly title: string;
  readonly subtitle?: string;
  readonly iconUrl?: string;
} {
  return {
    title: config.syncAttachmentTitle,
    ...(config.syncAttachmentSubtitle !== undefined ? { subtitle: config.syncAttachmentSubtitle } : {}),
    ...(config.syncAttachmentIconUrl !== undefined ? { iconUrl: config.syncAttachmentIconUrl } : {}),
  };
}

/**
 * Land page 0 AND the task's history event in the minimum number of canonical writes:
 * a task landing on an un-rolled chain (event belongs on page 0) gets EXACTLY ONE
 * canonical `upsertAttachmentByUrl` carrying rewritten metadata + the appended event
 * (integration pin `assertOnePageZeroUpsert`, FR-008); a rolled chain (event belongs on
 * page n>0) rewrites page 0 once and appends at n via the frozen `appendHistoryEvent`.
 * Rollover tails land at page n+1 after the head (crash-safe order, history-log §3);
 * a blocked event description throws `PayloadScreeningError` before any write (R12).
 */
async function landPageZeroAndEvent(
  context: RunContext,
  flow: TaskFlow,
  issueId: string,
  ledger: StepLedger,
  makeEvent: (landedHash: string) => SyncHistoryEvent,
): Promise<string> {
  const uuid = flow.task.stableUuid;
  const config = context.config;
  const hash = mirrorHashFor(context, flow);
  const url = canonicalAttachmentUrl(config, uuid);
  // FR-015 priorMetadata is the PRE-RUN attachment state: captured once at the run's
  // tracker preflight (the same scan the plan's attachment mirror uses) — an in-run
  // re-read would seal the JUST-REWITTEN metadata and blind rollback (§2 inverse).
  const preRun = context.canonicalPrior.get(url);
  const priorMetadata: AttachmentMetadata | null = preRun === undefined || preRun === null ? null : { ...preRun };
  // 030 C15.3.2 — a feature-identity-mismatch cell never wrote its title, so the run must
  // NOT stamp the task's feature identity into the carrier's durable payload either: the
  // pre-existing `frameworkMetadata.featureName` is preserved, keeping the disagreement
  // re-derivable for the persisting loud finding (C15.3.3) until resolved at the source.
  const titleSuppressed = flow.entry.reasons.some((r) => r.startsWith("feature-identity-mismatch:"));
  let preservedFeature: string | undefined;
  if (titleSuppressed && priorMetadata !== null) {
    try {
      const raw = (priorMetadata as Record<string, unknown>)[config.metadataNamespaceKey];
      if (typeof raw === "string") {
        const priorFeature = (JSON.parse(raw) as { frameworkMetadata?: { featureName?: unknown } }).frameworkMetadata?.featureName;
        if (typeof priorFeature === "string") preservedFeature = priorFeature;
      }
    } catch {
      // unparseable prior payload ⇒ nothing to preserve; the task-side identity lands.
    }
  }
  const frameworkMetadata: FrameworkMetadata = {
    frameworkId: flow.task.frameworkId,
    ...(preservedFeature !== undefined
      ? { featureName: preservedFeature }
      : flow.task.featureName !== undefined
        ? { featureName: flow.task.featureName }
        : {}),
    filePath: flow.filePath,
    ...(flow.task.localTaskId !== undefined ? { localTaskId: flow.task.localTaskId } : {}),
  };

  // Chain walk to the last page (frozen §3 step 1 semantics — the chain is never cached).
  const pageZero = await readPageZeroPayload(context.ctx, uuid);
  let n = 0;
  let history = pageZero?.history ?? [];
  for (let page = 1; page <= MAX_CHAIN_PAGES; page += 1) {
    const view = await context.deps.port.getAttachmentByUrl(historyPageAddress(config, uuid, page));
    if (view === null) break;
    const parsed = parseHistoryPageRecord(view, config.metadataNamespaceKey);
    if (parsed === null) break; // no (or unparseable) namespaced record ⇒ absent chain link
    n = page;
    history = parsed.history;
  }
  if (n >= MAX_CHAIN_PAGES) {
    throw new EngineError(
      `history chain for '${uuid}' exceeded ${MAX_CHAIN_PAGES} contiguous pages — inconsistent tracker state`,
    );
  }

  let view: AttachmentView;
  if (n === 0) {
    // FOLDED single canonical write: rewritten metadata + new event, rollover split honored.
    const event = makeEvent(hash);
    const description = screenPayloadField(context, event.description, "history event description");
    const entry: SyncHistoryEvent =
      description === event.description ? event : { ...event, description };
    const split = computeRolloverSplit([...history, entry], config);
    const payload: SyncStatePayload = {
      taskUuid: uuid,
      frameworkMetadata: screenFrameworkMetadata(context, frameworkMetadata),
      descriptionContentHash: hash,
      cursors: { lastSyncAt: context.nowIso },
      history: split.head,
    };
    view = await context.deps.port.upsertAttachmentByUrl({
      issueId,
      url,
      ...presentationOf(config),
      metadata: { [config.metadataNamespaceKey]: serializeSyncStatePayload(payload) },
    });
    if (split.tail.length > 0) {
      await context.deps.port.upsertAttachmentByUrl({
        issueId,
        url: historyPageAddress(config, uuid, 1),
        ...presentationOf(config),
        metadata: serializeHistoryPageRecord({ taskUuid: uuid, page: 1, history: split.tail }, config.metadataNamespaceKey),
      });
    }
  } else {
    view = await rewritePageZeroPayload(context.ctx, {
      issueId,
      taskUuid: uuid,
      frameworkMetadata,
      descriptionContentHash: hash,
    });
    await appendHistoryEvent(context.ctx, { issueId, taskUuid: uuid, event: makeEvent(hash) });
  }

  context.mutationsLanded = true;
  const step = takeStep(
    ledger,
    planUpsertAttachmentOp({
      taskUuid: uuid,
      targetIssueId: issueId,
      attachmentUrl: url,
      priorMetadata,
      resultingMetadata: { ...view.metadata } as AttachmentMetadata,
    }),
  );
  if (context.journal !== null && step !== null) {
    await recordStepTransition(context.deps.state, context.deps.config, context.options.keyProvider, context.deps.clock, context.runId, {
      opId: step.opId,
      stepState: "applied",
      targetIssueId: issueId,
      // First writer of the canonical URL: the pre-run state was unknowable at planning
      // time, so the landing transition carries it (FR-015 priorMetadata merge).
      before: priorMetadata,
      afterSnapshot: { kind: "upsert-attachment", metadata: { ...view.metadata } as AttachmentMetadata },
    });
  }
  return hash;
}

/** A run-stamped history event (screened at propagation inside the landing helpers). */
function historyEvent(
  context: RunContext,
  flow: TaskFlow,
  kind: SyncHistoryEventKind,
  references?: readonly string[],
  stateName?: string,
): SyncHistoryEvent {
  const event: SyncHistoryEvent = {
    kind,
    at: context.nowIso,
    description: historyDescription(kind, flow, stateName),
    ...(references !== undefined && references.length > 0 ? { references } : {}),
  };
  return event;
}

function historyDescription(kind: SyncHistoryEventKind, flow: TaskFlow, stateName?: string): string {
  switch (kind) {
    case "issue-created":
      return `issue created${flow.presentedTitle.length > 0 ? ` for '${flow.presentedTitle}'` : ""}`;
    case "title-updated":
      return `title updated to '${flow.presentedTitle}'`;
    case "description-updated":
      return "description updated by the configured conflict action";
    case "checkbox-changed": {
      // 034 T030 (data-model §5, FR-013): the journal names WHAT moved the state.
      // The event kind stays `checkbox-changed` (research R7 — taxonomy unchanged);
      // the wording distinguishes status-driven moves, derived completions, and the
      // legacy pure-checkbox cells (wording byte-identical).
      const derived = flow.entry.reasons.find((r) => r.startsWith("completion-derived:"));
      const statusClass = flow.entry.reasons.find((r) => r.startsWith("status-class:"));
      if (derived === "completion-derived:status" && statusClass !== undefined) {
        const fromLabel = flow.entry.reasons
          .find((r) => r.startsWith("completion:state-name:"))
          ?.slice("completion:state-name:".length);
        return `status moved to ${stateName ?? fromLabel ?? "?"} (class ${statusClass.slice("status-class:".length)})`;
      }
      if (derived === "completion-derived:marker" || derived === "completion-derived:criteria") {
        return `completion changed to done (derived: ${derived.slice("completion-derived:".length)})`;
      }
      return `completion checkbox changed to ${flow.task.checked === true ? "done" : "not-done"}`;
    }
    case "lane-changed":
      return `workflow state moved by the mission status-event log (${flow.entry.reasons.find((r) => r.startsWith("lane:")) ?? "lane"})`;
    case "conflict-detected":
      return "conflict recorded by the configured resolution action";
    case "discovered":
      return "task discovered and baseline seeded (bootstrap)";
    default:
      return `sync event (${kind})`;
  }
}

function eventReferences(
  context: RunContext,
  flow: TaskFlow,
  landedHash: string,
  patch: IssueUpdatePatch,
): string[] {
  void context;
  void flow;
  const refs: string[] = [];
  if (patch.description !== undefined) refs.push(`contentHash:${landedHash}`);
  if (patch.stateTypeId !== undefined) {
    const laneLabel = flow.entry.reasons.find((r) => r.startsWith("lane:"));
    if (laneLabel !== undefined) refs.push(laneLabel); // lane id rides the reference (023, history-log §2)
    refs.push(`stateTypeId:${patch.stateTypeId}`);
    const team = context.snapshot.find((c) => c.teamKey === flow.routing.teamKey);
    const name = team?.workflowStates.find((s) => s.id === patch.stateTypeId)?.name;
    if (name !== undefined) refs.push(`stateName:${name}`);
  }
  return refs;
}

/**
 * Post-action normalized mirror hash. The plan entry hash is authoritative whenever the
 * action's RESULT equals the planned side (guards rejected any drift after planning and
 * the apply-side actions are deterministic): overwrite-linear / linear-wins land the
 * normalized mirror; title/completion-only updates leave the mirrored description
 * content — equal to the live issue description — untouched.
 */
function mirrorHashFor(context: RunContext, flow: TaskFlow): string {
  const cached = context.mirrorHash.get(flow.task.stableUuid);
  if (cached !== undefined) return cached;
  const descriptionOnlyUpdate =
    flow.entry.decision === "update" && !flow.entry.changedFields.includes("description");
  const source = descriptionOnlyUpdate ? (flow.issue?.description ?? flow.specSection) : flow.specSection;
  const hash = normalizedContentHash(context.normalizer, source);
  context.mirrorHash.set(flow.task.stableUuid, hash);
  return hash;
}

// ───────────────────────────────────────────────────────────── journal ops

interface AuditManifestFileBackup {
  readonly path: string;
  readonly beforeContentHash: string;
  readonly beforeContent: string;
}

interface PlannedMaterial {
  readonly ops: readonly PlannedOp[];
  readonly fileBackups: readonly AuditManifestFileBackup[];
}

/**
 * Plan-derived op materialization (complete-before-first-mutation). A `fail`-mapped cell,
 * a frozen cell, a report-only/degraded cell and a completion-validation-failed cell
 * plan NO op (their mutations never happen — their absence also immunizes against
 * checkpoint drift re-planing them into updates). Kind sequences per task
 * (create → page-0 upsert; update → page-0 upsert; render-file alone) match the LIVE
 * emission, so live ops land on their pre-planned steps ordinal-wise.
 */
function planOps(
  config: ResolvedConfig,
  screener: SecurityScreener,
  plan: Plan,
  flows: readonly TaskFlow[],
  checkpointMap: Record<string, Checkpoint>,
): PlannedMaterial {
  const drafts: PlannedOpDraft[] = [];
  const fileBackups: AuditManifestFileBackup[] = [];
  const backedUp = new Set<string>();
  // Cumulative per-file render material for multi-marker files (plan-side twin of
  // RunContext.fileRenders — planned hashes must match what the live writes land).
  const renderContents = new Map<string, string>();
  const planRenders = new Map<string, Array<{ bodyStart: number; bodyEnd: number; landed: number }>>();
  for (const task of emissionOrder(flows.map((f) => f.task))) {
    const flow = flows.find((f) => f.task.stableUuid === task.stableUuid)!;
    const entry = flow.entry;
    const decision = entry.decision;
    if (flow.frozen || decision === "skip-unresolved") continue;
    // 036 T015: a suppressed cell plans NO op (the live twin of the applyFlow guard —
    // planned steps and live emissions stay ordinal-aligned with nothing for this cell).
    if (decision === "suppressed-container") continue;
    if (decision === "no-change") {
      // Bootstrap baseline seeding (applyFlow twin): the canonical page-0 write gets its
      // planned journal step (priorMetadata journalled for every planned attachment
      // create-or-update — history-log §4).
      if (flow.issue !== undefined && flow.checkpoint === undefined) {
        drafts.push(
          planUpsertAttachmentOp({
            taskUuid: task.stableUuid,
            targetIssueId: flow.issue.id,
            attachmentUrl: canonicalAttachmentUrl(config, task.stableUuid),
            priorMetadata: null,
          }),
        );
      }
      continue;
    }
    if (entry.reasons.some((r) => r === "action:fail" || r === "action:skip")) continue;
    if (decision === "conflict" && (flow.degraded || flow.action === "report-only")) continue;
    if (flow.completionValidationFailed) continue;

    if (decision === "create") {
      drafts.push(planCreateIssueOp({ taskUuid: task.stableUuid, attachmentUrl: canonicalAttachmentUrl(config, task.stableUuid) }));
      drafts.push(
        planUpsertAttachmentOp({
          taskUuid: task.stableUuid,
          targetIssueId: "",
          attachmentUrl: canonicalAttachmentUrl(config, task.stableUuid),
          priorMetadata: null,
          // Landing transition carries the learned prior (null ⇒ stays absent: created
          // issues have no pre-run canonical) and the real target via `before`.
        }),
      );
      // Assigned task line re-render (contracts/engine-pipeline.md stage 5; T034 world
      // plan.json): the created issue's ref + derived title are written into the task
      // line via 004 `renderTaskLines` — a `render-file` op whose whole-file backup
      // rides the manifest. The landed issue id is unknowable at plan time, so the
      // planned afterContentHash stands as a placeholder (the applied step records the
      // REAL rendered hash at its transition; a pending/never-landed step re-meets the
      // before arm ⇒ "nothing to undo", journal-rollback §3).
      try {
        const lineBefore = renderContents.get(flow.filePath) ?? readFileSync(join(plan.repositoryRoot, flow.filePath), "utf8");
        if (!backedUp.has(flow.filePath)) {
          backedUp.add(flow.filePath);
          const backup = screenText(screener, lineBefore);
          fileBackups.push({ path: flow.filePath, beforeContentHash: sha256(backup), beforeContent: backup });
        }
        drafts.push(
          planRenderFileOp({
            taskUuid: task.stableUuid,
            filePath: flow.filePath,
            beforeContentHash: sha256(lineBefore),
            afterContentHash: sha256(lineBefore),
          }),
        );
      } catch {
        // Unreadable source file ⇒ no render op planned; the live flow skips the rewrite.
      }
      continue;
    }
    const issueId = flow.issue?.id;
    if (issueId === undefined) continue;
    // Matrix §2/§3 — the overwrite-spec effect (explicit `overwrite-spec`, or the
    // tracker-winner resolution of a live `prefer-newer`, §3 row 2: strictly advancing
    // `issue.updatedAt` over the checkpoint's) renders the marker file and pushes NOTHING.
    const overwriteSpecWins =
      flow.issue !== undefined &&
      (flow.action === "overwrite-spec" ||
        (flow.action === "prefer-newer" &&
          !flow.degraded &&
          flow.checkpoint !== undefined &&
          flow.issue.updatedAt > flow.checkpoint.issueUpdatedAt));
    if (decision === "conflict" && overwriteSpecWins && flow.issue !== undefined) {
      const issueForBlock = flow.issue;
      try {
        const beforeContent = renderContents.get(flow.filePath) ?? readFileSync(join(plan.repositoryRoot, flow.filePath), "utf8");
        if (!backedUp.has(flow.filePath)) {
          backedUp.add(flow.filePath);
          // R12: the sealed manifest is OPENED and plaintext-scanned for secret material —
          // the rollback backup rides the screener's output (sentinel-substituted where
          // findings exist), hashed AS STORED so the manifest stays internally consistent.
          const backup = screenText(screener, beforeContent);
          fileBackups.push({ path: flow.filePath, beforeContentHash: sha256(backup), beforeContent: backup });
        }
        // Later same-file renders plan at the SHIFTED region against the cumulative
        // content, mirroring the live splice order (see `renderSpliceShift`).
        const shift = renderSpliceShift(planRenders, flow.filePath, flow.task.taskBody.startLine + 1, flow.task.taskBody.endLine);
        const afterContent = shift === null ? null : overwriteRenderedContent(beforeContent, config, flow, issueForBlock, shift);
        if (afterContent !== null) {
          drafts.push(
            planRenderFileOp({
              taskUuid: task.stableUuid,
              filePath: flow.filePath,
              beforeContentHash: sha256(beforeContent),
              afterContentHash: sha256(afterContent),
            }),
          );
          renderContents.set(flow.filePath, afterContent);
          recordRender(planRenders, flow.filePath, flow.task.taskBody.startLine + 1, flow.task.taskBody.endLine, beforeContent, afterContent);
        }
        // afterContent === null ⇒ nested-marker refusal: the live flow fails per-task and
        // mutates nothing, so NO render op is planned either.
      } catch {
        // Unreadable ⇒ no render op; the live flow fails loudly with a sanitized detail.
      }
      continue;
    }
    const patched: MutablePatch = {};
    // R12 / T043 header: blocked content lands in NO state file — a field whose source
    // screens `blocked.length > 0` fails pre-transmission at apply time, so its screened
    // text must never ride the journal's planned after-snapshot either. Plan only the
    // fields that can actually transmit (all-but-blocked keeps partial updates intact).
    if (entry.changedFields.includes("title")) {
      const screened = screener.screen(flow.presentedTitle);
      if (screened.blocked.length === 0) patched.title = screened.output;
    }
    if (entry.changedFields.includes("description")) {
      const screened = screener.screen(flow.specSection);
      if (screened.blocked.length === 0) patched.description = screened.output;
    }
    if (entry.changedFields.includes("state")) {
      const name = safeDesiredStateName(config, flow);
      const prior = checkpointMap[task.stableUuid]?.issueStateType ?? flow.issue?.stateType;
      if (name !== null && name !== prior) patched.stateTypeId = "";
    }
    if (Object.keys(patched).length > 0) {
      // The planned before-snapshot carries the PRE-RUN tracker values of exactly the patched
      // fields (journal-rollback.md §1 "complete before-snapshots pre the first mutation") —
      // otherwise the sealed step restores nothing on rollback. Screened like the live-path
      // prior (`priorFieldsFor`), so the journal never seals raw secret material.
      const prior: MutablePatch = {};
      if (flow.issue !== undefined) {
        if (patched.title !== undefined) prior.title = screenText(screener, flow.issue.title);
        if (patched.description !== undefined) prior.description = screenText(screener, flow.issue.description);
        if (patched.stateTypeId !== undefined) prior.stateTypeId = flow.issue.stateType;
      }
      drafts.push(planUpdateIssueOp({ taskUuid: task.stableUuid, targetIssueId: issueId, priorFields: prior, patchedFields: patched }));
      drafts.push(
        planUpsertAttachmentOp({
          taskUuid: task.stableUuid,
          targetIssueId: issueId,
          attachmentUrl: canonicalAttachmentUrl(config, task.stableUuid),
          priorMetadata: null,
        }),
      );
    }
  }
  return { ops: assignOpOrdinals(drafts, plan.planId), fileBackups };
}

function safeDesiredStateName(config: ResolvedConfig, flow: TaskFlow): string | null {
  try {
    // 034 (state-ops C1.3): the journal/rollback before-snapshot names the RESOLVED target.
    return resolveCompletionTarget(config, flow.routing.teamKey, flow.task).stateName;
  } catch {
    return null;
  }
}

function buildLedger(ops: readonly PlannedOp[]): StepLedger {
  const byTaskKind = new Map<string, PlannedOp[]>();
  for (const op of ops) {
    const key = `${op.taskUuid}:${op.kind}`;
    const list = byTaskKind.get(key);
    if (list === undefined) byTaskKind.set(key, [op]);
    else list.push(op);
  }
  for (const list of byTaskKind.values()) list.sort((a, b) => a.ordinal - b.ordinal);
  return { byTaskKind, consumed: new Map() };
}

/** Take the next pre-planned step for this (task, kind) — null when unjournaled. */
function takeStep(ledger: StepLedger, draft: PlannedOpDraft): PlannedOp | null {
  const key = `${draft.taskUuid}:${draft.kind}`;
  const steps = ledger.byTaskKind.get(key);
  if (steps === undefined || steps.length === 0) return null;
  const index = ledger.consumed.get(key) ?? 0;
  ledger.consumed.set(key, index + 1);
  return steps[Math.min(index, steps.length - 1)]!;
}

// ─────────────────────────────────────────────────────────── checkpoints

function advanceCheckpoint(context: RunContext, flow: TaskFlow, view: IssueView): void {
  const uuid = flow.task.stableUuid;
  const featureName = flow.task.featureName;
  // 030 C15.3.2 — a feature-identity-mismatch cell NEVER wrote its title, so the record
  // describes the CARRIER's identity (what the tracker actually holds), never the
  // unwritten desired title. The checkpoint stays honest; the disagreement (and the
  // loud finding) therefore persists until resolved at the source (C15.3.3).
  const titleSuppressed = flow.entry.reasons.some((r) => r.startsWith("feature-identity-mismatch:"));
  const carrierFeature = titleSuppressed
    ? parseFeatureDecoration(view.title, context.config.issueTitlePreset)
    : undefined;
  // 026 FR-010 / C2.1: `featureName` is recorded ONLY when the feature identity actually
  // participated in the presentation title — the record describes what was WRITTEN
  // (a `plain`-preset write composes no identity, so none is recorded).
  const identityComposed =
    context.config.issueTitlePreset !== "plain" &&
    featureName !== undefined &&
    featureName !== "" &&
    flow.presentedTitle.trim() !== "";
  // 034 A-034-0 (data-model §4; state-ops C3.1): a task carrying ANY completion/status
  // fact records the RESOLVED placement — `checked` = done-class boolean
  // (`effectiveCompletion`) AND `completionState` = the resolved workflow-state NAME
  // (stored NAME makes author edits AND operator retargets drift-detectable, FR-017a).
  // Fact-free tasks write nothing new (byte-stable stores, SC-005); a mapping-INACTIVE
  // run keeps the legacy boolean write verbatim (024 disabled posture). Defensive: a
  // resolution failure AFTER a landed mutation must never throw — legacy write stands.
  const hasCompletionFact =
    flow.task.checked !== undefined ||
    flow.task.completionSignal !== undefined ||
    flow.task.statusValue !== undefined;
  let completionWrite: { checked: boolean; completionState?: string } | undefined;
  if (hasCompletionFact && stateMappingActive(context.config, flow.routing.teamKey)) {
    try {
      const target = resolveCompletionTarget(context.config, flow.routing.teamKey, flow.task);
      completionWrite = { checked: target.statusClass === "done", completionState: target.stateName };
    } catch {
      completionWrite = flow.task.checked !== undefined ? { checked: flow.task.checked } : undefined;
    }
  }
  const completionFields =
    completionWrite !== undefined
      ? {
          checked: completionWrite.checked,
          ...(completionWrite.completionState !== undefined ? { completionState: completionWrite.completionState } : {}),
        }
      : hasCompletionFact && flow.task.checked !== undefined && completionWrite === undefined
        ? { checked: flow.task.checked }
        : {};
  context.checkpointMap[uuid] = {
    taskUuid: uuid,
    issueId: view.id,
    ...completionFields,
    // 026 C2.1: a title-advancing write sets all three title fields ATOMICALLY —
    // title/baseTitle/featureName together (a partial update is a defect).
    // The SCREENED PRESENTED title — what the tracker actually holds (R12; C2.3).
    title: screenText(context.screener, titleSuppressed ? view.title : flow.presentedTitle),
    // The SCREENED UNDECORATED write — the classification input for the 026 taxonomy (C2).
    baseTitle: screenText(
      context.screener,
      titleSuppressed
        ? carrierFeature !== undefined
          ? view.title.slice(carrierFeature.length + ": ".length)
          : view.title
        : flow.baseTitle,
    ),
    ...(titleSuppressed
      ? carrierFeature !== undefined
        ? { featureName: carrierFeature }
        : {}
      : identityComposed && featureName !== undefined
        ? { featureName }
        : {}),
    issueUpdatedAt: view.updatedAt,
    issueStateType: view.stateType,
    descriptionContentHash: mirrorHashFor(context, flow),
  };
}

/**
 * The desired tracker description for a mutating action: every action lands the rendered
 * SPEC-side mirror region (the section body below the task line — pinned cross-lane
 * decision 1), POST-SCREENER (R12 — the transmitted string is the screener's output:
 * redacted/annotated, never raw). Blocking content never reaches the port: the
 * pre-transmission screen in `applyFlow` fails that op first; overwrite-spec never
 * mutates the issue and never reaches this helper.
 */
function desiredIssueDescription(context: RunContext, flow: TaskFlow): string {
  return screenText(context.screener, flow.specSection);
}

// ───────────────────────────────────────────────────────────────── report

// ──────────────────────────── 032 accepted-create receipts (contracts/receipt-readback-resolution.md)

/**
 * 032 C2.1 — resolve ONE receipt's accepted id through the existing targeted-get read
 * channel and append the honest tri-state attestation: a returned view ⇒ PRESENT; a
 * null (the port's `notFoundMeansNull` posture) ⇒ AUTHORITATIVE ABSENCE; a throw ⇒
 * READ FAILED (never recorded as absence — the `probeCarriers` discipline). ≤ 1 read
 * per receipt; zero tracker mutations; rate-limit/retry posture comes from the port
 * layer (the same one every other read pass rides).
 */
async function attestReceiptByGet(
  deps: EngineDependencies,
  screener: SecurityScreener,
  receipt: CreateReceipt,
  runId: string,
  trigger: "same-run-readback" | "later-run-reread",
): Promise<void> {
  // C1.3.2 — no usable accepted id ⇒ nothing to target: the receipt is never read and
  // never loss; the projection surfaces it as `create-unverified`.
  if (!receiptIsTargetable(receipt)) return;
  const previous = latestReceiptOutcome(receipt);
  try {
    const found = await deps.port.getIssue(receipt.issueId as string);
    await appendReceiptAttestation(deps.state, receipt.intentId, {
      runId,
      trigger,
      outcome: found !== null ? "present" : "absent",
      // C2.2.3 — the informational `create-delayed-visibility` marker rides ONLY the
      // turn of a PREVIOUSLY-ABSENT receipt into presence (never a fresh verification).
      ...(found !== null && previous === "absent" ? { delayedVisibility: true as const } : {}),
    });
  } catch (error) {
    await appendReceiptAttestation(deps.state, receipt.intentId, {
      runId,
      trigger,
      outcome: "read-failed",
      failureDetail: screenText(
        screener,
        `targeted read-back failed (${error instanceof Error ? error.message : String(error)})`,
      ),
    });
  }
}

/** 032 C2.1 — post-apply read-back of EXACTLY this run's receipts (the ids it receipted). */
async function readBackRunReceipts(context: RunContext): Promise<void> {
  for (const receipt of context.receiptsWritten) {
    await attestReceiptByGet(context.deps, context.screener, receipt, context.runId, "same-run-readback");
  }
}

/**
 * 032 C2.3 — pre-apply re-read of unresolved receipts (latest outcome absent /
 * read-failed / unobserved), BEFORE any work, at ≤ 1 `getIssue` each. Aborted runs
 * surface nothing (no report) while attestations stay durable — observations, not claims.
 */
async function rereadUnresolvedReceipts(deps: EngineDependencies, runId: string, screener: SecurityScreener): Promise<void> {
  for (const receipt of unresolvedReceipts(await listAllReceipts(deps.state))) {
    await attestReceiptByGet(deps, screener, receipt, runId, "later-run-reread");
  }
}

/**
 * 032 C3.1/FR-016 — the report projection, derived from the DURABLE ledger at report
 * time (single source of truth; the `collectRunContainments` posture). A loss entry
 * REQUIRES the evidence pair — durable receipt + a successful `absent` observation
 * carrying THIS run (C2.2.1: the ONLY surface permitted to attribute loss to the
 * server). Unknowns ride `unverifiedCount` and blame nobody, never counted as loss;
 * delayed-visibility records never enter the projection. ABSENT (undefined) when this
 * run carries neither — untouched reports stay byte-identical (FR-015).
 */
export async function acceptedCreateLossesProjection(
  state: StateStore,
  runId: string,
): Promise<AcceptedCreateLosses | undefined> {
  const entries: AcceptedCreateLossEntry[] = [];
  let unverifiedCount = 0;
  for (const receipt of await listAllReceipts(state)) {
    const thisRun = receipt.attestations.filter((a) => a.runId === runId);
    if (thisRun.some((a) => a.outcome === "absent")) {
      entries.push({
        intentId: receipt.intentId,
        taskUuid: receipt.taskUuid,
        ...(receipt.issueId !== undefined ? { issueId: receipt.issueId } : {}),
        ...(receipt.issueKey !== undefined ? { issueKey: receipt.issueKey } : {}),
        stepIndex: receipt.stepIndex,
        attempt: receipt.attempt,
        acceptedAt: receipt.respondedAt,
        // Every absence-attestation timestamp, oldest first — repeated findings show
        // the growing attestation trail (C3.1).
        attestedAbsentAt: receipt.attestations.filter((a) => a.outcome === "absent").map((a) => a.observedAt),
      });
      continue;
    }
    if (thisRun.some((a) => a.outcome === "read-failed")) {
      unverifiedCount += 1;
      continue;
    }
    // C1.3.2 — receipted by THIS run without a usable accepted id: untargetable by
    // construction ⇒ unknown (never read back, never loss).
    if (receipt.runId === runId && !receiptIsTargetable(receipt)) unverifiedCount += 1;
  }
  if (entries.length === 0 && unverifiedCount === 0) return undefined;
  return { count: entries.length, unverifiedCount, entries };
}

/**
 * 032 amendment (C3.7, research R13) — assemble the carrier-attribution breakdown from
 * THIS run's gate observations (values derived at observation time, R12 — never
 * re-derived here). ABSENT (undefined) when the run observed no multi-carrier identity;
 * `count` = total carrier rows, `receiptedCount` = receipted subset; the unreceipted
 * count is derived downstream, never stored.
 */
function deriveDuplicateCarriers(context: RunContext): DuplicateCarriers | undefined {
  const observations = context.duplicateCarrierObservations;
  if (observations.length === 0) return undefined;
  const entries = observations.map((o) => ({
    taskUuid: o.taskUuid,
    carriers: o.carriers.map((c) => ({
      ...(c.issueId !== undefined ? { issueId: c.issueId } : {}),
      issueKey: c.issueKey,
      title: c.title,
      receipted: c.receipted === true,
    })),
  }));
  const count = entries.reduce((n, e) => n + e.carriers.length, 0);
  const receiptedCount = entries.reduce(
    (n, e) => n + e.carriers.filter((c) => c.receipted).length,
    0,
  );
  return { count, receiptedCount, entries };
}

async function writeRunReport(
  context: RunContext,
  acceptedCreateLosses: AcceptedCreateLosses | undefined,
): Promise<LastRunMarker["reportPaths"]> {
  // 025 T024 — the findings drive BOTH the JSON projection and the markdown section;
  // aborted runs report none (C4 keeps the aborted report shape byte-stable).
  const findings = context.aborted ? [] : runDegradationFindings(context);
  // 027 T006/C3 — the healing projection is ABSENT (not empty) when nothing healed.
  const reconciliations =
    !context.aborted && context.reconciliations.length > 0
      ? { count: context.reconciliations.length, entries: [...context.reconciliations] }
      : undefined;
  // 029 T026 (C13.1.1) — containment escalation/accounting from the durable rows the
  // run sighted; ABSENT (not empty) when nothing is contained (byte-identity, FR-011).
  const containments = context.aborted
    ? undefined
    : await collectRunContainments(context.deps, context.plan, [...context.containedSightings.values()].map((s) => s.intentId));
  const base = buildPlanReportJson(context.plan, {
    ...(findings.length > 0 ? { degradations: degradationsProjection(findings) } : {}),
    ...(reconciliations !== undefined ? { reconciliations } : {}),
    ...(containments !== undefined ? { containments } : {}),
    // 032 T012 — ABSENT (not empty) when nothing resolved to loss/unverified (byte-identity).
    ...(acceptedCreateLosses !== undefined ? { acceptedCreateLosses } : {}),
    // 039 T020 — the declared-zero BMAD projection threads from the run's discovery.
    ...(context.bmadEvidence !== undefined ? { bmadEvidence: context.bmadEvidence } : {}),
  });
  const report = {
    ...base,
    securityAssertions: [...base.securityAssertions, ...runSecurityAssertions(context, findings)],
  };
  const markdown = renderRunMarkdown(context, report, findings);
  const marker: Omit<LastRunMarker, "reportPaths" | "completedAt"> = {
    runId: context.runId,
    outcome: context.aborted ? "aborted" : "completed",
    notificationSuppressed: false,
  };
  const written = await writeRunReportWithMarker(
    context.deps.state,
    context.runId,
    report,
    markdown,
    context.screener,
    marker,
  );
  return written.reportPaths;
}

function runSecurityAssertions(context: RunContext, findings: readonly DegradationFinding[]): PlanReportAssertion[] {
  const assertions: PlanReportAssertion[] = [
    {
      guarantee: "gates-precede-mutation",
      status: "pass",
      detail: "the run executed only after the gate trio, the advisory lock and the stability read-back passed",
    },
    {
      guarantee: "journal-complete-before-first-mutation",
      status: context.journal !== null ? "pass" : "fail",
      detail:
        context.journal !== null
          ? "every planned op was materialized with its before-snapshot before the first mutation"
          : "journaling disabled — the run applied unjournaled (spec posture)",
    },
    {
      guarantee: "exactly-one-create-attempt",
      status: "pass",
      detail: "every create op attempted createIssue at most once; indeterminate outcomes are never replayed (FR-012)",
    },
    {
      guarantee: "checkpoint-advance-atomic-last",
      status: context.aborted ? "fail" : "pass",
      detail: context.aborted
        ? "the run aborted — the checkpoint store was NOT advanced (rollback material stays consistent with checkpointBefore)"
        : "the checkpoint store advanced once, atomically, after the last landed mutation",
    },
  ];
  if (context.aborted) {
    assertions.push({
      guarantee: "run-abort",
      status: "fail",
      detail:
        "a mapped 'fail' action aborted the run before the failing cell's mutation; applied steps remain journaled; " +
        "no automatic rollback (R6 — the operator decides)",
    });
  }
  if (context.screeningBlocked) {
    assertions.push({
      guarantee: "screening",
      status: "fail",
      detail: "at least one operation was blocked pre-transmission by security screening — categories are named in the operation outcome only",
    });
  }
  // 025 T024 (contracts/run-verdict-and-exit.md C1.4/C2) — self-checking surfacing:
  // FAIL whenever findings exist (no finding may be dropped), with per-kind counts;
  // PASS on a clean verdict (and on aborted runs, whose shape C4 keeps verbatim).
  if (findings.length > 0) {
    const byKind = degradationsProjection(findings).byKind;
    assertions.push({
      guarantee: "convergence-honesty",
      status: "fail",
      detail: `the run did not converge — ${findings.length} degradation(s): ${Object.entries(byKind)
        .map(([kind, count]) => `${kind}=${count}`)
        .join(", ")}`,
    });
  } else {
    assertions.push({
      guarantee: "convergence-honesty",
      status: "pass",
      detail: context.aborted
        ? "the run aborted — the degraded verdict derives for completed runs only; no finding was dropped"
        : "every planned outcome and channel either landed or converged — the run fully converged",
    });
  }
  return assertions;
}

/** 025 T024 — the `degradations` JSON projection (contracts/run-verdict-and-exit.md C1.3). */
function degradationsProjection(findings: readonly DegradationFinding[]): RunDegradations {
  const byKind: Record<string, number> = {};
  for (const finding of findings) byKind[finding.kind] = (byKind[finding.kind] ?? 0) + 1;
  return {
    count: findings.length,
    byKind,
    entries: findings.map((finding) => ({
      taskUuid: finding.taskUuid,
      kind: finding.kind,
      ...(finding.field !== null ? { field: finding.field } : {}),
      cause: finding.cause,
      // 028 C10.1 — additive attributes on the existing entry (ABSENT otherwise; the
      // presence of `reAmbiguous` is the machine discriminator, C10.1.2).
      ...(finding.reambiguity !== undefined
        ? {
            reAmbiguous: true as const,
            reAmbiguityCount: finding.reambiguity.reAmbiguityCount,
            ambiguityClass: finding.reambiguity.ambiguityClass,
            intentId: finding.reambiguity.intentId,
            attemptCount: finding.reambiguity.attemptCount,
            ...(finding.reambiguity.terminal !== undefined ? { terminal: finding.reambiguity.terminal } : {}),
          }
        : {}),
      // 029 C13.3.2 — additive containment join attributes on the existing entry.
      ...(finding.contained !== undefined
        ? { contained: true as const, ...(finding.containmentClass !== undefined ? { containmentClass: finding.containmentClass } : {}) }
        : {}),
      // 030 C15.3.3 — additive feature-identity-mismatch attributes on the existing entry
      // (the presence of `featureIdentityMismatch` is the machine discriminator; the kind
      // vocabulary and aggregate meaning are unchanged).
      ...(finding.featureIdentity !== undefined
        ? {
            featureIdentityMismatch: true as const,
            expectedFeature: finding.featureIdentity.expectedFeature,
            actualFeature: finding.featureIdentity.actualFeature,
          }
        : {}),
    })),
  };
}

function renderRunMarkdown(
  context: RunContext,
  report: ReturnType<typeof buildPlanReportJson>,
  findings: readonly DegradationFinding[],
): string {
  const lines = [
    `# Sync Run Report — ${context.runId}`,
    "",
    `- Plan: \`${context.plan.planId}\``,
    `- Outcome: **${context.aborted ? "aborted" : deriveRunVerdict(findings, report.acceptedCreateLosses?.count ?? 0)}**`,
    "",
    "## Operations",
    "",
  ];
  for (const o of orderedOutcomes(context)) {
    lines.push(
      `- \`${o.taskUuid}\` — ${o.decision} → **${o.status}**` +
        (o.issueId !== undefined ? ` (issue \`${o.issueId}\`)` : "") +
        (o.detail !== undefined ? ` — ${o.detail}` : ""),
    );
  }
  // 025 T024 — one bullet per finding (kind, taskUuid, field if any, sanitized cause);
  // the section is ABSENT (not empty) when the run converged (FR-009).
  if (findings.length > 0) {
    lines.push("", "## Degradations", "");
    for (const f of findings) {
      lines.push(
        `- \`${f.taskUuid}\` — **${f.kind}**${f.field !== null ? ` (\`${f.field}\`)` : ""} — ${f.cause}`,
      );
      // 030 C15.3 — actionable loud posture: the human report names BOTH feature
      // components and the source-side resolution; the finding repeats every run until
      // resolved (the pair and non-title channels continue meanwhile).
      if (f.featureIdentity !== undefined) {
        lines.push(
          `  - Root cause: feature components disagree — plan feature \`${f.featureIdentity.expectedFeature}\` versus carrier feature \`${f.featureIdentity.actualFeature}\` — the title write was suppressed; neither title was rewritten`,
        );
        lines.push(
          "  - Next step: resolve at the source — move the task file under the carrier's feature folder or correct the carrier's recorded identity; the pair and all non-title channels continue, and this finding repeats every run until resolved",
        );
      }
      // 028 FR-004 — actionable degradation: an operator reading only the human report
      // learns the root cause and the next step for a reproducible re-ambiguity.
      if (f.reambiguity !== undefined) {
        lines.push(
          `  - Root cause: identical ambiguity (${f.reambiguity.ambiguityClass}) re-observed on intent \`${f.reambiguity.intentId}\` — a reproducible condition, not a transient (observed ${f.reambiguity.reAmbiguityCount} times)`,
        );
        lines.push(
          f.reambiguity.terminal === "contained-reambiguated"
            ? "  - Next step: investigate this lane's create path (tracker-side); the intent row is terminal `contained-reambiguated` — it will never re-dispatch, re-probe, or reopen (the ledger trail under `intents/` carries the full machine-readable history)"
            : "  - Next step: the row stays annotated only (search-failure observations never harden); the next run's identity probe re-attempts resolution",
        );
      }
    }
  }
  // 027 T006 (C3.3) — one bullet per healing; the section is ABSENT (not empty) when
  // nothing reconciled this run (contracts/run-report-reconciliations.md).
  if (report.reconciliations !== undefined) {
    lines.push("", "## Reconciliations", "");
    for (const r of report.reconciliations.entries) {
      lines.push(
        `- \`${r.taskUuid}\` — **${r.mode}** — issue \`${r.issueId}\` (intent \`${r.intentId}\`)${r.viaAlternateChannel === true ? " — via the 028 alternate channel (identity-confirmed)" : ""}`,
      );
    }
  }
  // 032 C3.3 — renders iff the projection exists: one bullet per loss entry (BOTH
  // evidence halves) + an unverified-count line; nothing else changes in the markdown.
  if (report.acceptedCreateLosses !== undefined) {
    lines.push("", "## Accepted-Create Losses", "");
    for (const e of report.acceptedCreateLosses.entries) {
      lines.push(
        `- \`${e.taskUuid}\` — accepted as \`${e.issueId ?? "?"}\`${e.issueKey !== undefined ? ` (\`${e.issueKey}\`)` : ""} at \`${e.acceptedAt}\` (intent \`${e.intentId}\`, step ${String(e.stepIndex)}, attempt ${String(e.attempt)}) — absent at ${e.attestedAbsentAt.join(", ")} — the server accepted the write and the tracker lost it`,
      );
    }
    if (report.acceptedCreateLosses.unverifiedCount > 0) {
      lines.push(
        `- ${String(report.acceptedCreateLosses.unverifiedCount)} accepted create(s) could not be verified (read failure or missing accepted id) — unknown, no blame attributed (\`create-unverified\`)`,
      );
    }
    // 032 amendment C3.7.4 — the breakdown renders when present: every carrier named with
    // its identifier, observed title, and attribution.
    if (report.acceptedCreateLosses.duplicateCarriers !== undefined) {
      const d = report.acceptedCreateLosses.duplicateCarriers;
      lines.push(
        `- duplicate-carrier attribution — ${String(d.receiptedCount)} of ${String(d.count)} carriers match THIS run's accepted-create receipts; receipted duplicates gate CI condition (f), unreceipted carriers are an environment-condition signal (\`duplicateCarriers\`)`,
      );
      for (const e of d.entries) {
        for (const c of e.carriers) {
          lines.push(
            `  - \`${e.taskUuid}\` — \`${c.issueKey}\` (\`${c.issueId ?? "?"}\`) — "${c.title}" — ${
              c.receipted
                ? "created by this run — dispatch-path responsibility"
                : "external or predates this run — reported as-is, never repaired"
            }`,
          );
        }
      }
    }
  }
  lines.push("", "## Security assertions", "");
  for (const a of report.securityAssertions) {
    lines.push(`- **${a.status}** — ${a.guarantee}${a.detail !== undefined ? `: ${a.detail}` : ""}`);
  }
  return `${lines.join("\n")}\n\n${renderPlanReportMarkdown(report)}`;
}

function orderedOutcomes(context: RunContext): OperationOutcome[] {
  const order = new Map(context.flows.map((f, i) => [f.task.stableUuid, i]));
  return [...context.outcomes.values()].sort((a, b) => (order.get(a.taskUuid) ?? 0) - (order.get(b.taskUuid) ?? 0));
}

// ────────────────────────────────────────────── 025 US3: verdict derivation (T022/T024)

/**
 * 025 data-model §3 (T022) — pure seeding of DegradationFindings from cell outcomes:
 * every `status: "failed"` outcome yields exactly one `create-lost` finding, every
 * indeterminate-containment outcome exactly one `create-indeterminate`. Details are
 * already screened/sanitized at the outcome sites (R12 posture); the derivation adds
 * no new strings beyond the discriminator selection.
 */
export function deriveDegradationFindings(outcomes: readonly OperationOutcome[]): DegradationFinding[] {
  const findings: DegradationFinding[] = [];
  for (const outcome of outcomes) {
    if (outcome.status !== "failed") continue; // applied AND skipped (incl. live-already-equal convergence) yield nothing
    const cause = outcome.detail ?? "operation failed";
    // The containment discriminator is the engine-owned indeterminate detail shape
    // (`indeterminateDetail`); genuine post-dispatch ambiguity reports as
    // `create-indeterminate`, every other failed cell as `create-lost` (data-model §3).
    const kind = cause.includes("outcome indeterminate") ? "create-indeterminate" : "create-lost";
    findings.push({ taskUuid: outcome.taskUuid, kind, field: null, cause });
  }
  return findings;
}

/**
 * 025 data-model §4 (T024) — the engine-owned verdict: `findings.isEmpty ? applied :
 * degraded`. Worst cell wins; surfaces pass the value through with zero
 * surface-specific logic (Principle V).
 * 032 research R9 — an accepted-then-absent LOSS entry (and only a loss entry) also
 * degrades; `create-unverified` and delayed-visibility records NEVER do, and no new
 * exit code exists (degraded ⇒ RUN_DEGRADED 9 through the single existing mapping).
 */
export function deriveRunVerdict(
  findings: readonly DegradationFinding[],
  acceptedCreateLossCount = 0,
): "applied" | "degraded" {
  return findings.length === 0 && acceptedCreateLossCount === 0 ? "applied" : "degraded";
}

/**
 * The run's full finding set (025 T024): outcome-seeded findings (data-model §3) merged
 * with the mutation-pass channel findings, in deterministic cell order (flow order, then
 * per-cell outcome-then-channel). Aborted runs report NONE (C4: the aborted report shape
 * is unchanged; verdict derivation is defined for completed runs only).
 */
function runDegradationFindings(context: RunContext): DegradationFinding[] {
  const findings: DegradationFinding[] = [];
  for (const outcome of orderedOutcomes(context)) {
    // 028 C10.1 — attach the run's re-ambiguity attributes to the (single)
    // `create-indeterminate` finding of the cell — kind/count/byKind semantics unchanged.
    const attrs = context.reambig.findings.get(outcome.taskUuid);
    // 029 C13.3.2 — additive join attributes on the SAME entry when the cell's intent
    // is contained (no new kind, no aggregate change; escalation lives in `containments`).
    const sighting = context.containedSightings.get(outcome.taskUuid);
    const seeded = deriveDegradationFindings([outcome]);
    findings.push(
      ...seeded.map((finding) => {
        if (finding.kind !== "create-indeterminate") return finding;
        const joined: DegradationFinding = {
          ...finding,
          ...(attrs !== undefined ? { reambiguity: attrs } : {}),
          ...(sighting !== undefined ? { contained: true as const, containmentClass: sighting.class } : {}),
        };
        return joined;
      }),
    );
    findings.push(...context.degradations.filter((finding) => finding.taskUuid === outcome.taskUuid));
  }
  return findings;
}

// ────────────────────────────────────────────────────────────────── utils

function sha256(bytes: string | Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

function backupFile(context: RunContext, filePath: string, beforeContent: string): void {
  if (!context.fileBackups.has(filePath)) context.fileBackups.set(filePath, beforeContent);
}

/** Atomic in-place file replacement (temp + rename; owner-only content). */
function writeRepoFileAtomic(absPath: string, content: string): void {
  const tmp = `${absPath}.task-sync-tmp`;
  writeFileSync(tmp, content, "utf8");
  renameSync(tmp, absPath);
}
