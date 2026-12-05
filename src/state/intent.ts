/**
 * Create-intent store (research R10, FR-004). The hard rule: writeCreateIntentBeforeAttempt
 * persists `status: "pending"` durably (atomic write) and resolves ONLY after the rename
 * completes — the caller may not attempt the create before that (crash-window guarantee).
 * Records are keyed by intentId and indexed by taskUuid for 008's reconciliation queries.
 */
import { readdirSync } from "node:fs";

import type {
  AlternateChannelAttempt,
  ContainmentEvidence,
  CreateIntent,
  CreateIntentAmbiguityClass,
  CreateIntentResolution,
  CreateIntentStatus,
  ReAmbiguityTrailEntry,
  RetryCycleLandedTrailEntry,
  RetryCycleRecontainedTrailEntry,
  UncontainmentTrigger,
  ReclassifiedZeroCarrierTrailEntry,
} from "../domain/run-records.js";
import { isKindedTrailEntry } from "../domain/run-records.js";
import type { StateStore } from "./paths.js";

export type {
  AlternateChannelAttempt,
  ContainmentCarrier,
  ContainmentEvidence,
  CreateIntent,
  CreateIntentStatus,
  CreateIntentTrailEntry,
  ReAmbiguityTrailEntry,
  ReclassifiedZeroCarrierTrailEntry,
} from "../domain/run-records.js";

const intentRel = (intentId: string): string => `intents/${intentId}.json`;

/** 027 data-model §1 — terminal resolutions are never rewritten (a transition attempt against one is a defect). */
const TERMINAL_RESOLUTIONS: ReadonlySet<CreateIntentResolution> = new Set<CreateIntentResolution>([
  "permanently-contained",
  "reconciled-by-adoption",
  "guarded-re-dispatch-granted",
]);

/** Fields a 027 lifecycle transition may set (everything else on the row is frozen or clock-owned). */
export type CreateIntentTransitionPatch = Partial<
  Pick<
    CreateIntent,
    "status" | "ambiguityClass" | "resolution" | "ambiguityCause" | "guard" | "spawnedFromIntentId"
  >
>;

/** 028 C9 — the same patch surface plus the additive terminal marker. 029 C12.1 adds the containment evidence. */
export type CreateIntentReAmbiguityPatch = CreateIntentTransitionPatch &
  Pick<Partial<CreateIntent>, "terminal" | "containment">;

/** Persist `status: "pending"` BEFORE the attempt; resolves only after the atomic rename. */
export async function writeCreateIntentBeforeAttempt(
  store: StateStore,
  i: Omit<CreateIntent, "status" | "createdAt" | "updatedAt">,
): Promise<CreateIntent> {
  const now = store.clock.now().toISOString();
  const record: CreateIntent = { ...i, status: "pending", createdAt: now, updatedAt: now };
  await store.writeJson(intentRel(record.intentId), record); // resolves post-rename (atomicWriteJson)
  return record;
}

/** Status transitions are read-modify-atomic-write (updatedAt stamped by the injected clock). */
export async function updateCreateIntentStatus(
  store: StateStore,
  intentId: string,
  status: CreateIntentStatus,
): Promise<void> {
  const existing = await store.readJson<CreateIntent>(intentRel(intentId));
  if (existing === null) {
    throw new Error(`create intent '${intentId}' not found — cannot transition to '${status}'`);
  }
  const updated: CreateIntent = { ...existing, status, updatedAt: store.clock.now().toISOString() };
  await store.writeJson(intentRel(intentId), updated);
}

/**
 * 027 FR-012 — the lifecycle transition writer: applies an additive field patch AND
 * appends one audit entry to the row's `transitions` trail (append-only: entries are
 * only ever added; the row itself is never deleted). Attempts to move a row whose
 * `resolution` is already terminal throw — terminal is terminal (data-model §1).
 * Undefined patch keys are ignored (a transition never erases recorded evidence).
 */
export async function transitionCreateIntent(
  store: StateStore,
  intentId: string,
  patch: CreateIntentTransitionPatch,
  transition: { kind: string; cause: string },
): Promise<void> {
  const existing = await store.readJson<CreateIntent>(intentRel(intentId));
  if (existing === null) {
    throw new Error(`create intent '${intentId}' not found — cannot apply transition '${transition.kind}'`);
  }
  if (existing.resolution !== undefined && TERMINAL_RESOLUTIONS.has(existing.resolution)) {
    const changesState =
      (patch.status !== undefined && patch.status !== existing.status) ||
      (patch.resolution !== undefined && patch.resolution !== existing.resolution);
    if (changesState) {
      throw new Error(
        `create intent '${intentId}' is terminal ('${existing.resolution}') — transition '${transition.kind}' cannot rewrite it`,
      );
    }
  }
  const applied: CreateIntentTransitionPatch = Object.fromEntries(
    Object.entries(patch).filter(([, value]) => value !== undefined),
  ) as CreateIntentTransitionPatch;
  const now = store.clock.now().toISOString();
  const updated: CreateIntent = {
    ...existing,
    ...applied,
    updatedAt: now,
    transitions: [...(existing.transitions ?? []), { at: now, kind: transition.kind, cause: transition.cause }],
  };
  await store.writeJson(intentRel(intentId), updated);
}

/** Read a single intent row (null when absent). 028 — needed by re-ambiguity recognition. */
export async function readCreateIntent(store: StateStore, intentId: string): Promise<CreateIntent | null> {
  return store.readJson<CreateIntent>(intentRel(intentId));
}

/** One 028 re-ambiguity observation to commit atomically (contracts/reambiguity-ledger.md C9.2). */
export interface ReAmbiguityObservationInput {
  readonly runId: string;
  /** Stable per-recognition discriminator (dedup scope: runId + intentId). */
  readonly observationKind: string;
  readonly class: CreateIntentAmbiguityClass;
  readonly trigger: ReAmbiguityTrailEntry["trigger"];
  /** The ORIGINAL recorded class (C9.1.2 — never re-pointed once recorded). */
  readonly originalClass: CreateIntentAmbiguityClass;
  /** The intent row whose recorded ambiguity was re-observed (guarded-attempt parent). */
  readonly linkedIntentId?: string;
  /** The one bounded alternate-channel outcome (contract C11) — appended as a non-counting entry (C9.2.4). */
  readonly alternateChannel?: AlternateChannelAttempt;
  /**
   * C9.2.4 — when FALSE the call records ONLY the `alternateChannel` trail entry (and
   * the patch/transition): no re-ambiguity flag, no count, no `reAmbiguity` link.
   * Used when the alternate channel's evidence reclassifies the row (multi-carrier
   * containment, C11.3.2) instead of confirming a same-class re-observation.
   */
  readonly countObservation?: boolean;
  /** Extra row fields to commit in the SAME atomic write (terminal classification, cause, marker). */
  readonly patch?: CreateIntentReAmbiguityPatch;
  /** 027-style audit entry appended in the same write. */
  readonly transition?: { kind: string; cause: string };
}

/**
 * 028 research D7 — THE re-ambiguity recorder: observation append AND count increment
 * commit in ONE atomic read-modify-atomic-write, together with the optional terminal
 * classification patch and audit transition, so a crash between observation and count is
 * structurally impossible. The `idempotencyKey` (`intentId|runId|observationKind`) may
 * appear at most once — a replayed run observes nothing twice (C9.2.3). The
 * alternate-channel entry never increments the count (C9.2.4). A row whose 027 resolution
 * is already terminal never has its `status`/`resolution` rewritten here (terminal is
 * terminal — 027 data-model §1 preserved); additive 028 fields only.
 */
export async function recordReAmbiguityObservation(
  store: StateStore,
  intentId: string,
  obs: ReAmbiguityObservationInput,
): Promise<CreateIntent> {
  const existing = await store.readJson<CreateIntent>(intentRel(intentId));
  if (existing === null) {
    throw new Error(`create intent '${intentId}' not found — cannot record re-ambiguity observation`);
  }
  const key = `${intentId}|${obs.runId}|${obs.observationKind}`;
  const altKey = `${intentId}|${obs.runId}|alternate-channel-attempt`;
  const trail = existing.trail ?? [];
  const counting = obs.countObservation !== false;
  // Replay dedup reads ONLY the 028 re-observation vocabulary (029 kinded entries carry
  // their own pairing keys and never collide here — C12.3.2/C9.2.3).
  if (trail.some((entry) => !isKindedTrailEntry(entry) && entry.idempotencyKey === (counting ? key : altKey))) {
    return existing; // replay: no double count
  }
  if (existing.resolution !== undefined && TERMINAL_RESOLUTIONS.has(existing.resolution)) {
    const patch = obs.patch ?? {};
    const changesState =
      (patch.status !== undefined && patch.status !== existing.status) ||
      (patch.resolution !== undefined && patch.resolution !== existing.resolution);
    if (changesState) {
      throw new Error(
        `create intent '${intentId}' is terminal ('${existing.resolution}') — re-ambiguity observation cannot rewrite it`,
      );
    }
  }
  const now = store.clock.now().toISOString();
  let seq = trail.length;
  const next = [...trail];
  if (obs.alternateChannel !== undefined) {
    // C9.2.4 — the attempt entry records, never counts.
    next.push({
      seq: ++seq,
      observedAt: obs.alternateChannel.attemptedAt,
      class: obs.class,
      trigger: "alternate-channel-search",
      idempotencyKey: altKey,
      alternateChannel: obs.alternateChannel,
    });
  }
  // C12.1.1 — the containment evidence is written EXACTLY ONCE (first containment) and
  // never re-pointed: a later terminal-path patch against a row that already carries the
  // block cannot move it (later cycles append trail snapshots instead).
  const repointGuard = obs.patch?.containment !== undefined && existing.containment !== undefined;
  const applied = Object.fromEntries(
    Object.entries(obs.patch ?? {}).filter(
      ([key, value]) => value !== undefined && !(repointGuard && key === "containment"),
    ),
  ) as CreateIntentReAmbiguityPatch;
  if (!counting) {
    // C11.3.2 posture — attempt evidence only (multi-carrier containment via the
    // alternate channel): trail + patch, NO re-ambiguity label.
    const evidenceOnly: CreateIntent = {
      ...existing,
      ...applied,
      trail: next,
      updatedAt: now,
      ...(obs.transition !== undefined
        ? { transitions: [...(existing.transitions ?? []), { at: now, kind: obs.transition.kind, cause: obs.transition.cause }] }
        : {}),
    };
    await store.writeJson(intentRel(intentId), evidenceOnly);
    return evidenceOnly;
  }
  next.push({ seq: ++seq, observedAt: now, class: obs.class, trigger: obs.trigger, idempotencyKey: key });
  const updated: CreateIntent = {
    ...existing,
    ...applied,
    reAmbiguous: true,
    // First recognition: the originally recorded observation is count 1, this one 2 (D7).
    reAmbiguityCount: (existing.reAmbiguityCount ?? 1) + 1,
    reAmbiguity: {
      originalClass: existing.reAmbiguity?.originalClass ?? obs.originalClass,
      firstObservedAt: existing.reAmbiguity?.firstObservedAt ?? now,
      lastObservedAt: now,
      ...(obs.alternateChannel !== undefined || existing.reAmbiguity?.alternateChannel !== undefined
        ? { alternateChannel: obs.alternateChannel ?? existing.reAmbiguity?.alternateChannel }
        : {}),
      ...(obs.linkedIntentId !== undefined || existing.reAmbiguity?.linkedIntentId !== undefined
        ? { linkedIntentId: obs.linkedIntentId ?? existing.reAmbiguity?.linkedIntentId }
        : {}),
    },
    trail: next,
    updatedAt: now,
    ...(obs.transition !== undefined
      ? { transitions: [...(existing.transitions ?? []), { at: now, kind: obs.transition.kind, cause: obs.transition.cause }] }
      : {}),
  };
  await store.writeJson(intentRel(intentId), updated);
  return updated;
}

/** taskUuid index scan for 008's reconciliation (oldest first, intentId tie-break). */
export async function listIntentsByTask(store: StateStore, taskUuid: string): Promise<CreateIntent[]> {
  let names: string[];
  try {
    names = readdirSync(store.paths.intents);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw e;
  }
  const out: CreateIntent[] = [];
  for (const name of names) {
    if (!name.endsWith(".json")) continue;
    const rec = await store.readJson<CreateIntent>(`intents/${name}`);
    if (rec !== null && rec.taskUuid === taskUuid) out.push(rec);
  }
  // Deterministic DURABLE order (029 C14.3.1): directory order is filesystem luck —
  // the chain walkers and the release resolver need a stable (createdAt, intentId)
  // order so "newest" means the same thing on every machine and every run.
  out.sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.intentId.localeCompare(b.intentId));
  out.sort((a, b) => (a.createdAt === b.createdAt ? a.intentId.localeCompare(b.intentId) : a.createdAt.localeCompare(b.createdAt)));
  return out;
}

// ───────────────────────────────────────────── 029 containment-ledger writers (C12)

/** Next append `seq` in the trail vocabulary (C12.5.2: arrays only grow, monotonic seq). */
function nextTrailSeq(existing: CreateIntent): number {
  return (existing.trail?.length ?? 0) + 1;
}

/** Pending operator release: a `release-recorded` key with no matching `release-consumed`
 *  (C12.3.2 pairing — no mutable pending flag; durable, crash-safe). Oldest pending wins
 *  (stable `seq` order); returns the entry itself. */
export function pendingReleaseOf(existing: CreateIntent): { idempotencyKey: string; seq: number } | undefined {
  const trail = existing.trail ?? [];
  const consumed = new Set<string>();
  for (const entry of trail) {
    if (isKindedTrailEntry(entry) && entry.kind === "release-consumed") consumed.add(entry.idempotencyKey);
  }
  for (const entry of trail) {
    if (isKindedTrailEntry(entry) && entry.kind === "release-recorded" && !consumed.has(entry.idempotencyKey)) {
      return { idempotencyKey: entry.idempotencyKey, seq: entry.seq };
    }
  }
  return undefined;
}

/**
 * C12.3.1 — the terminal-safe operator-release append: ONE `release-recorded` trail
 * entry, NEVER touching `status`/`resolution`/`terminal` (mirrors the 028 evidence-only
 * append posture). Replay-stable: a repeat with the SAME idempotencyKey appends nothing
 * (C12.3.3); distinct explicit invocations carry distinct keys, each granting one cycle.
 * Preconditions (era/class/resolution) are validated by the ENGINE writer
 * (`releaseContainedIntent`, C14.3.2) — this store writer enforces the pairing
 * invariants and the append-only discipline only.
 */
export async function appendReleaseRecord(
  store: StateStore,
  intentId: string,
  release: { idempotencyKey: string; actor: string; reason?: string },
): Promise<CreateIntent> {
  const existing = await store.readJson<CreateIntent>(intentRel(intentId));
  if (existing === null) {
    throw new Error(`create intent '${intentId}' not found — cannot record operator release`);
  }
  const trail = existing.trail ?? [];
  if (trail.some((entry) => isKindedTrailEntry(entry) && entry.kind === "release-recorded" && entry.idempotencyKey === release.idempotencyKey)) {
    return existing; // replay: the key already exists — append nothing (C12.3.3)
  }
  const now = store.clock.now().toISOString();
  const updated: CreateIntent = {
    ...existing,
    trail: [
      ...trail,
      {
        kind: "release-recorded",
        seq: nextTrailSeq(existing),
        at: now,
        idempotencyKey: release.idempotencyKey,
        actor: release.actor,
        ...(release.reason !== undefined ? { reason: release.reason } : {}),
      },
    ],
    // Append-only evidence: updatedAt is clock-owned metadata, never a lifecycle field.
    updatedAt: now,
  };
  await store.writeJson(intentRel(intentId), updated);
  return updated;
}

/** A valid same-run trigger proof produced by `evaluateUncontainment` (C14.1 / data-model §4). */
export interface UncontainmentTriggerProof {
  readonly trigger: UncontainmentTrigger;
  readonly runId: string;
  readonly currentTitle: string;
  readonly collisionTitlesAtDecision: readonly string[];
  /** Required iff `trigger === "operator-release"` — the exact pending key consumed by this un-containment. */
  readonly pendingReleaseKey?: string;
}

/** Row-body-independent eligibility view of the newest evidence snapshot (the state
 *  layer cannot import the engine accessor, so this mirrors `newestEvidenceSnapshot`
 *  from `src/engine/containment.ts` for the writer preconditions — 030 C17.2.2). */
interface NewestEvidenceEligibility {
  readonly class: "zero-carrier" | "multi-carrier";
  readonly hasCarriers: boolean;
  readonly reclassified: boolean;
}

function newestEvidenceOf(row: CreateIntent): NewestEvidenceEligibility | undefined {
  let latest: NewestEvidenceEligibility | undefined;
  for (const entry of row.trail ?? []) {
    if ("kind" in entry && entry.kind === "retry-cycle-recontained" && entry.evidence !== undefined) {
      latest = {
        class: entry.evidence.class,
        hasCarriers: (entry.evidence.carriers?.length ?? 0) > 0,
        reclassified: latest?.reclassified === true,
      };
    } else if ("kind" in entry && entry.kind === "reclassified-zero-carrier") {
      latest = { class: "zero-carrier", hasCarriers: false, reclassified: true };
    }
  }
  return (
    latest ??
    (row.containment !== undefined
      ? { class: row.containment.class, hasCarriers: (row.containment.carriers?.length ?? 0) > 0, reclassified: false }
      : undefined)
  );
}

/**
 * C12.2.2 (029) / C17.2.2 (030) — THE ONLY writer permitted to move a terminal contained
 * row. Throws unless ALL preconditions hold: `resolution === "permanently-contained"` ∧
 * a structural containment posture ∧ a trigger proof for THIS run.
 * Postures (evaluated on the NEWEST evidence snapshot, never the row body alone):
 *  - 029 zero-carrier (VERBATIM-UNCHANGED): `ambiguityClass === "zero-carrier"` ∧ the
 *    `containment` block present ∧ `terminal === "contained-reambiguated"`;
 *  - 030 multi-carrier: `ambiguityClass === "multi-carrier"` ∧ newest snapshot present
 *    AND (multi-carrier ⇒ `carriers` non-empty; zero-carrier ⇒ reached via a
 *    `reclassified-zero-carrier` entry, C17.5.2) — NO terminal requirement (the 030-era
 *    dispatch legs record containment without one).
 * EVIDENCE-LESS rows (any class) can NEVER satisfy it — writer and release preconditions
 * are the legacy freeze's two guards (C17.6.3). Applies
 * `{ resolution: "re-resolvable", status: "indeterminate" }`, clears `terminal`, and
 * appends the `uncontained` trail entry (+ the paired `release-consumed` when the trigger
 * is an operator release) + a `transitions` audit entry in ONE read-modify-atomic-write
 * (D4, C12.5.1 — no partial release/un-containment state is observable after a crash).
 */
export async function uncontainCreateIntent(
  store: StateStore,
  intentId: string,
  proof: UncontainmentTriggerProof,
): Promise<CreateIntent> {
  const existing = await store.readJson<CreateIntent>(intentRel(intentId));
  if (existing === null) {
    throw new Error(`create intent '${intentId}' not found — cannot un-contain`);
  }
  const snap = newestEvidenceOf(existing);
  const zeroPosture =
    existing.ambiguityClass === "zero-carrier" &&
    existing.containment !== undefined &&
    existing.terminal === "contained-reambiguated";
  const multiPosture =
    existing.ambiguityClass === "multi-carrier" &&
    snap !== undefined &&
    (snap.class === "multi-carrier" ? snap.hasCarriers : snap.reclassified);
  if (existing.resolution !== "permanently-contained" || !(zeroPosture || multiPosture)) {
    if (existing.ambiguityClass === "zero-carrier") {
      throw new Error(
        `create intent '${intentId}' is not an un-containable post-029 zero-carrier containment ` +
          `(resolution '${existing.resolution ?? "(none)"}', class '${existing.ambiguityClass ?? "(none)"}', ` +
          `containment evidence ${existing.containment === undefined ? "absent" : "present"}) — un-containment refused`,
      );
    }
    throw new Error(
      `create intent '${intentId}' is not an un-containable containment ` +
        `(resolution '${existing.resolution ?? "(none)"}', class '${existing.ambiguityClass ?? "(none)"}', ` +
        `newest evidence ${snap === undefined ? "absent" : snap.class === "multi-carrier" ? (snap.hasCarriers ? "multi-carrier with carriers" : "multi-carrier WITHOUT carriers") : "zero-carrier"}` +
        `${snap?.class === "zero-carrier" && !snap.reclassified ? " without a reclassification record" : ""}) — ` +
        "evidence-less rows stay frozen (030 C17.2.2/C17.6.3): un-containment refused",
    );
  }
  if (proof.trigger === "operator-release") {
    const pending = pendingReleaseOf(existing);
    if (proof.pendingReleaseKey === undefined || pending?.idempotencyKey !== proof.pendingReleaseKey) {
      throw new Error(
        `create intent '${intentId}' has no pending operator release matching the trigger proof — un-containment refused`,
      );
    }
  }
  const now = store.clock.now().toISOString();
  const trail = existing.trail ?? [];
  const next = [...trail];
  next.push({
    kind: "uncontained",
    seq: nextTrailSeq(existing),
    at: now,
    trigger: proof.trigger,
    evidence: { currentTitle: proof.currentTitle, collisionTitlesAtDecision: proof.collisionTitlesAtDecision },
    runId: proof.runId,
  });
  if (proof.trigger === "operator-release" && proof.pendingReleaseKey !== undefined) {
    next.push({
      kind: "release-consumed",
      seq: next.length,
      at: now,
      idempotencyKey: proof.pendingReleaseKey,
      runId: proof.runId,
    });
  }
  const updated: CreateIntent = {
    ...existing,
    status: "indeterminate",
    resolution: "re-resolvable",
    terminal: undefined, // C12.2.2 — cleared; absent ⇒ serialization omits the key
    trail: next,
    updatedAt: now,
    transitions: [
      ...(existing.transitions ?? []),
      {
        at: now,
        kind: "uncontained",
        cause:
          `${zeroPosture ? "post-029 zero-carrier" : "multi-carrier"} containment un-contained via '${proof.trigger}' on run ${proof.runId} — ` +
          "returned to the re-resolvable posture; exactly one retry cycle is authorized for this trigger (029 C14.2.1, 030 C17.4.4)",
      },
    ],
  };
  await store.writeJson(intentRel(intentId), updated);
  return updated;
}

/**
 * C12.4.1/FR-014 — append the retry-cycle OUTCOME to the un-contained row's trail
 * (append-only; never touches lifecycle fields). `retry-cycle-landed` reuses the existing
 * reconciliation modes; `retry-cycle-recontained` carries the FRESH evidence snapshot so
 * escalation can name the CURRENT conflicting titles (C12.4.2, FR-005).
 */
export async function appendRetryCycleOutcome(
  store: StateStore,
  intentId: string,
  outcome:
    | { kind: "retry-cycle-landed"; trigger: UncontainmentTrigger; runId: string; mode: RetryCycleLandedTrailEntry["mode"] }
    | {
        kind: "retry-cycle-recontained";
        trigger: UncontainmentTrigger;
        runId: string;
        evidence?: ContainmentEvidence;
      },
): Promise<void> {
  const existing = await store.readJson<CreateIntent>(intentRel(intentId));
  if (existing === null) {
    throw new Error(`create intent '${intentId}' not found — cannot append retry-cycle outcome`);
  }
  const now = store.clock.now().toISOString();
  const entry: RetryCycleLandedTrailEntry | RetryCycleRecontainedTrailEntry =
    outcome.kind === "retry-cycle-landed"
      ? { kind: "retry-cycle-landed", seq: nextTrailSeq(existing), at: now, trigger: outcome.trigger, runId: outcome.runId, mode: outcome.mode }
      : {
          kind: "retry-cycle-recontained",
          seq: nextTrailSeq(existing),
          at: now,
          trigger: outcome.trigger,
          runId: outcome.runId,
          ...(outcome.evidence !== undefined ? { evidence: outcome.evidence } : {}),
        };
  const updated: CreateIntent = { ...existing, trail: [...(existing.trail ?? []), entry], updatedAt: now };
  await store.writeJson(intentRel(intentId), updated);
}

/**
 * 030 T034 (C17.5.1, data-model §3) — append the `reclassified-zero-carrier` class
 * transition: ONE atomic read-modify-write, TERMINAL-SAFE (never touches
 * `status`/`resolution`/`terminal` — V4: the row body stays recorded history, the class
 * of record lives in the newest snapshot). Keyed `${intentId}|${runId}`: a replay of the
 * SAME authorized cycle appends NOTHING and returns the row unchanged; a later cycle is
 * a distinct key. From this entry on `newestSnapshot().class === "zero-carrier"` and
 * 029's escalation, accounting and two exits govern the row (C17.5.2).
 */
export async function appendReclassificationRecord(
  store: StateStore,
  intentId: string,
  evidence: ReclassifiedZeroCarrierTrailEntry["evidence"],
  runId: string,
): Promise<CreateIntent> {
  const existing = await store.readJson<CreateIntent>(intentRel(intentId));
  if (existing === null) {
    throw new Error(`create intent '${intentId}' not found — cannot append reclassification record`);
  }
  const idempotencyKey = `${intentId}|${runId}`;
  if (
    (existing.trail ?? []).some(
      (e) => "kind" in e && e.kind === "reclassified-zero-carrier" && e.idempotencyKey === idempotencyKey,
    )
  ) {
    return existing; // replay of the same cycle — nothing appends (C17.5.1)
  }
  const now = store.clock.now().toISOString();
  const entry: ReclassifiedZeroCarrierTrailEntry = {
    kind: "reclassified-zero-carrier",
    seq: nextTrailSeq(existing),
    at: now,
    runId,
    idempotencyKey,
    evidence,
  };
  const updated: CreateIntent = { ...existing, trail: [...(existing.trail ?? []), entry], updatedAt: now };
  await store.writeJson(intentRel(intentId), updated);
  return updated;
}

/** Full `intents/` scan (deterministic order: createdAt, intentId tie-break) for the
 *  read-only containment surfaces (report/check) — read-only, zero tracker reads. */
export async function listAllIntents(store: StateStore): Promise<CreateIntent[]> {
  let names: string[];
  try {
    names = readdirSync(store.paths.intents);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw e;
  }
  const out: CreateIntent[] = [];
  for (const name of names) {
    if (!name.endsWith(".json")) continue;
    const rec = await store.readJson<CreateIntent>(`intents/${name}`);
    if (rec !== null) out.push(rec);
  }
  out.sort((a, b) => (a.createdAt === b.createdAt ? a.intentId.localeCompare(b.intentId) : a.createdAt.localeCompare(b.createdAt)));
  return out;
}
