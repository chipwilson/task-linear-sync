/**
 * Feature 029 — the operator release surface (contract C14.3; tasks T031/T032).
 *
 * `releaseContainedIntent` is the ONE programmatic writer behind the
 * `intent-release` command: resolve the target (C14.3.1), validate the C14.3.2
 * preconditions with clean diagnostics, and append exactly one `release-recorded`
 * ledger entry (C12.3) through the single store writer. ZERO tracker calls, ZERO
 * repository writes beyond the durable ledger (C14.3.3) — the row stays contained
 * until a gated applying run honors the pending trigger exactly once (C14.2.2).
 * The CLI (`src/cli/commands/intent-release.ts`) is a thin adapter delegating ALL
 * validation here (Principle V, C14.3.4).
 */
import type { CreateIntent } from "../domain/run-records.js";
import type { EngineDependencies } from "../ports/engine.js";
import {
  appendReleaseRecord,
  listAllIntents,
  listIntentsByTask,
  readCreateIntent,
} from "../state/intent.js";
import { EngineError } from "./errors.js";
import { newestSnapshot, reclassifiedToZeroCarrier } from "./containment.js";

// ─────────────────────────────── C14.3 — the operator release surface

/** Result of a granted release: the durable pointers the CLI prints. */
export interface ContainmentReleaseResult {
  readonly intentId: string;
  readonly releaseKey: string;
  readonly actor: string;
  readonly reason?: string;
}

/**
 * C14.3.4 — the ONE writer behind `intent-release` and the programmatic API (Principle
 * V: the CLI is a thin adapter, no divergent validation). Preconditions (C14.3.2, clean
 * diagnostics): the row exists; it carries the post-029 `containment` block; the class
 * is `zero-carrier`; the resolution is `permanently-contained`. Every explicit
 * invocation grants ONE cycle (a fresh idempotency key, C12.3.3 — a prior pending
 * release does not block a fresh invocation). ZERO tracker calls; ONE ledger append
 * (C12.3); the row stays contained until a gated apply honors the trigger (C14.3.3).
 */
export async function releaseContainedIntent(
  deps: EngineDependencies,
  target: { intentId: string } | { taskUuid: string },
  options: { actor: string; reason?: string } = { actor: "operator" },
): Promise<ContainmentReleaseResult> {
  let row: CreateIntent | null;
  if ("intentId" in target) {
    row = await readCreateIntent(deps.state, target.intentId);
    if (row === null) throw new EngineError(`create intent '${target.intentId}' not found`);
  } else {
    const rows = await listIntentsByTask(deps.state, target.taskUuid);
    // C14.3.1 newest-row resolution over the DETERMINISTIC durable order. A task's
    // chain can carry an intermediate guarded-grant row beside the contained row;
    // the release targets the newest PERMANENTLY-CONTAINED row (the only releasable
    // shape). With none, the newest row's own diagnostic honestly explains why.
    const contained = rows.filter((r) => r.resolution === "permanently-contained");
    const pool = contained.length > 0 ? contained : rows;
    row = pool.length > 0 ? pool[pool.length - 1]! : null;
    if (row === null) throw new EngineError(`no create intent is recorded for task '${target.taskUuid}'`);
  }
  if (row.containment === undefined) {
    throw new EngineError(
      `create intent '${row.intentId}' is not a post-029 zero-carrier containment (no containment evidence recorded) — release refused`,
    );
  }
  // 030 T036 (C17.2.3, C17.6.3) — the class check evaluates the NEWEST evidence
  // snapshot: evidence-bearing multi-carrier rows (structured `carriers`) and rows
  // reclassified to zero-carrier (C17.5.2) are releasable with the SAME one-cycle
  // semantics; EVIDENCE-LESS multi-carrier rows (either legacy era) stay structurally
  // frozen. Post-029 zero-carrier rows keep the 029 posture verbatim (FR-013).
  const snap = newestSnapshot(row);
  if (snap !== undefined && snap.class === "multi-carrier" && (snap.carriers?.length ?? 0) === 0) {
    throw new EngineError(
      `create intent '${row.intentId}' is a multi-carrier containment WITHOUT structured carrier evidence ` +
        "(evidence-less rows can never satisfy the release preconditions) — release refused",
    );
  }
  const releasable =
    row.ambiguityClass === "zero-carrier" ||
    (row.ambiguityClass === "multi-carrier" &&
      snap !== undefined &&
      (snap.class === "multi-carrier" ? (snap.carriers?.length ?? 0) > 0 : reclassifiedToZeroCarrier(row)));
  if (!releasable) {
    throw new EngineError(
      `create intent '${row.intentId}' is ${row.ambiguityClass ?? "unclassified"} — only zero-carrier containments are releasable (FR-010)`,
    );
  }
  if (row.resolution !== "permanently-contained") {
    throw new EngineError(
      `create intent '${row.intentId}' is not permanently contained (resolution '${row.resolution ?? "(none)"}') — release refused`,
    );
  }
  // Fresh explicit invocation ⇒ fresh grant key (C12.3.3); a prior un-honored release
  // stays pending and the newest-wins pairing (pendingReleaseOf) honors exactly once.
  const releaseKey = `${row.intentId}|release|${deps.clock.now().getTime()}|${(await releaseNonce(deps))}`;
  const updated = await appendReleaseRecord(deps.state, row.intentId, {
    idempotencyKey: releaseKey,
    actor: options.actor,
    ...(options.reason !== undefined ? { reason: options.reason } : {}),
  });
  return {
    intentId: updated.intentId,
    releaseKey,
    actor: options.actor,
    ...(options.reason !== undefined ? { reason: options.reason } : {}),
  };
}

/**
 * Replay-distinctness nonce WITHOUT environment/randomness in the engine's pure
 * posture: the durable count of existing `release-recorded` entries — an explicit
 * second invocation always produces a distinct key, while tests stay deterministic.
 */
async function releaseNonce(deps: EngineDependencies): Promise<number> {
  // The caller's row is re-read inside appendReleaseRecord; counting from the listing is
  // one extra local read, zero tracker calls.
  let n = 0;
  for (const row of await listAllIntents(deps.state)) {
    for (const entry of row.trail ?? []) {
      if ("kind" in entry && entry.kind === "release-recorded") n += 1;
    }
  }
  return n;
}

