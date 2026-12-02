/**
 * Create-intent store (research R10, FR-004). The hard rule: writeCreateIntentBeforeAttempt
 * persists `status: "pending"` durably (atomic write) and resolves ONLY after the rename
 * completes — the caller may not attempt the create before that (crash-window guarantee).
 * Records are keyed by intentId and indexed by taskUuid for 008's reconciliation queries.
 */
import { readdirSync } from "node:fs";

import type {
  AlternateChannelAttempt,
  CreateIntent,
  CreateIntentAmbiguityClass,
  CreateIntentResolution,
  CreateIntentStatus,
  ReAmbiguityTrailEntry,
} from "../domain/run-records.js";
import type { StateStore } from "./paths.js";

export type {
  AlternateChannelAttempt,
  CreateIntent,
  CreateIntentStatus,
  ReAmbiguityTrailEntry,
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

/** 028 C9 — the same patch surface plus the additive terminal marker. */
export type CreateIntentReAmbiguityPatch = CreateIntentTransitionPatch & Pick<Partial<CreateIntent>, "terminal">;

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
  if (trail.some((entry) => entry.idempotencyKey === (counting ? key : altKey))) return existing; // replay: no double count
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
  const applied = Object.fromEntries(
    Object.entries(obs.patch ?? {}).filter(([, value]) => value !== undefined),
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
  out.sort((a, b) => (a.createdAt === b.createdAt ? a.intentId.localeCompare(b.intentId) : a.createdAt.localeCompare(b.createdAt)));
  return out;
}
