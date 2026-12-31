/**
 * Accepted-create receipt store (032; contracts/create-receipt-ledger.md C1). The hard
 * rule (C1.2): the receipt is part of the commit path — an intent reaches
 * `confirmed-created` through the create-success path ONLY after its receipt row is
 * durable ("no record, no claim"). A failed receipt write throws; the CALLER then keeps
 * the intent out of `confirmed-created` (indeterminate, unclassified — research R4).
 *
 * Rows live at `receipts/<intentId>.json` in the same lane-state root the intent ledger
 * owns, follow the same lifecycle posture (owner-only atomic writes; rows are NEVER
 * deleted), and are append-only: the acceptance block is written once and never
 * re-pointed; `attestations` only grows (C1.1.3). Mirror: data-model.md §1–§2.
 */
import { readdirSync } from "node:fs";

import type { CreateReceipt, ReceiptAttestation, ReceiptOutcome } from "../domain/run-records.js";
import { UNRESOLVED_RECEIPT_OUTCOMES } from "../domain/run-records.js";
import type { StateStore } from "./paths.js";

/** Re-exported for consumers of the `task-linear-sync/state` surface (C1.4 inspection API). */
export type { CreateReceipt, ReceiptAttestation, ReceiptOutcome } from "../domain/run-records.js";

const receiptRel = (intentId: string): string => `receipts/${intentId}.json`;

/** 032 C1.1.3 — attestation idempotency pairing key (replayed runs observe without double-counting). */
export const receiptAttestationKey = (intentId: string, runId: string, trigger: ReceiptAttestation["trigger"]): string =>
  `${intentId}|${runId}|${trigger}`;

/**
 * 032 C1.2 — persist the acceptance receipt BEFORE the intent may be marked
 * `confirmed-created`. Resolves only after the atomic rename completes (the same
 * durability guarantee as `writeCreateIntentBeforeAttempt`), so a resolved call IS the
 * commit gate. Idempotent: when a row already exists for the intent (resumed run), the
 * acceptance block of the EXISTING row is preserved (written once, never re-pointed) and
 * only the attestation history carries forward; the write throws on failure — the
 * caller MUST NOT claim `confirmed-created` (C1.2.3).
 */
export async function writeCreateReceipt(
  store: StateStore,
  i: Omit<CreateReceipt, "schemaVersion" | "attestations" | "createdAt" | "updatedAt">,
): Promise<CreateReceipt> {
  const now = store.clock.now().toISOString();
  const existing = await store.readJson<CreateReceipt>(receiptRel(i.intentId));
  const record: CreateReceipt =
    existing !== null
      ? { ...existing, updatedAt: now }
      : { schemaVersion: 1, ...i, attestations: [], createdAt: now, updatedAt: now };
  await store.writeJson(receiptRel(record.intentId), record); // resolves post-rename (atomicWriteJson)
  return record;
}

/** One attestation request; `failureDetail` MUST already be sanitized + screened by the caller. */
export interface ReceiptAttestationInput {
  readonly runId: string;
  readonly trigger: ReceiptAttestation["trigger"];
  readonly outcome: ReceiptAttestation["outcome"];
  /** Screened transport/query detail (READ FAILED only). */
  readonly failureDetail?: string;
  /** C2.2.3 — caller sets when this observation turned a previous latest-outcome `absent` into `present`. */
  readonly delayedVisibility?: true;
}

/**
 * 032 C1.1.3 — append one dated verification observation. Append-only: `seq` is 1-based
 * append order, arrays only grow, and the `idempotencyKey` appears at most once per row
 * — a duplicate observation (resumed/replayed run) appends NOTHING and changes nothing
 * except that the row is left untouched. Absent rows throw (an attestation requires a
 * durable receipt — a row cannot be attested before it exists).
 */
export async function appendReceiptAttestation(
  store: StateStore,
  intentId: string,
  attestation: ReceiptAttestationInput,
): Promise<CreateReceipt> {
  const existing = await store.readJson<CreateReceipt>(receiptRel(intentId));
  if (existing === null) {
    throw new Error(`create receipt '${intentId}' not found — cannot attest outcome '${attestation.outcome}'`);
  }
  const idempotencyKey = receiptAttestationKey(intentId, attestation.runId, attestation.trigger);
  if (existing.attestations.some((a) => a.idempotencyKey === idempotencyKey)) {
    return existing; // replay-stable: at most once per row, nothing double-counts
  }
  const entry: ReceiptAttestation = {
    seq: existing.attestations.length + 1,
    observedAt: store.clock.now().toISOString(),
    runId: attestation.runId,
    trigger: attestation.trigger,
    outcome: attestation.outcome,
    ...(attestation.outcome === "absent" ? { notFound: true as const } : {}),
    ...(attestation.outcome === "read-failed" && attestation.failureDetail !== undefined
      ? { failureDetail: attestation.failureDetail }
      : {}),
    ...(attestation.delayedVisibility === true ? { delayedVisibility: true as const } : {}),
    idempotencyKey,
  };
  const updated: CreateReceipt = {
    ...existing,
    attestations: [...existing.attestations, entry],
    updatedAt: store.clock.now().toISOString(),
  };
  await store.writeJson(receiptRel(intentId), updated);
  return updated;
}

/** Read a single receipt row (null when absent). */
export async function readReceipt(store: StateStore, intentId: string): Promise<CreateReceipt | null> {
  return store.readJson<CreateReceipt>(receiptRel(intentId));
}

/** The latest recorded verification outcome (data-model §2); empty history ⇒ `unobserved`. */
export function latestReceiptOutcome(receipt: CreateReceipt): ReceiptOutcome {
  const last = receipt.attestations[receipt.attestations.length - 1];
  return last === undefined ? "unobserved" : last.outcome;
}

/** True when the receipt's accepted id is targetable by a targeted-get read-back (C1.3.2). */
export function receiptIsTargetable(receipt: CreateReceipt): boolean {
  return typeof receipt.issueId === "string" && receipt.issueId.length > 0;
}

/**
 * All receipt rows, stable-sorted by `(createdAt, intentId)` — the `listAllIntents`
 * precedent (deterministic projection order, data-model §5). Missing directory ⇒ empty
 * (the ledger is created on first receipt).
 */
export async function listAllReceipts(store: StateStore): Promise<CreateReceipt[]> {
  let names: string[];
  try {
    names = readdirSync(store.paths.receipts);
  } catch {
    return [];
  }
  const out: CreateReceipt[] = [];
  for (const name of names) {
    if (!name.endsWith(".json")) continue;
    const rec = await store.readJson<CreateReceipt>(`receipts/${name}`);
    if (rec !== null) out.push(rec);
  }
  out.sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.intentId.localeCompare(b.intentId));
  return out;
}

/**
 * 032 C2.3.1 — receipts a later run re-reads BEFORE doing any work: latest outcome
 * ∈ {absent, read-failed, unobserved}. Closed (`present`) receipts never reappear.
 */
export function unresolvedReceipts(receipts: readonly CreateReceipt[]): CreateReceipt[] {
  const unresolved: typeof receipts[number][] = [];
  for (const receipt of receipts) {
    const outcome = latestReceiptOutcome(receipt);
    if ((UNRESOLVED_RECEIPT_OUTCOMES as readonly ReceiptOutcome[]).includes(outcome)) unresolved.push(receipt);
  }
  return unresolved;
}
