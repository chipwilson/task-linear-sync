/**
 * 029 T033 — `intent-release <intentId|taskUuid> [--reason <text>] [--json]`: the thin
 * CLI adapter over `releaseContainedIntent` (C14.3.4 — Principle V: ALL validation is
 * delegated to the engine, zero divergent logic). A granted release is a DURABLE LEDGER
 * append only — no tracker mutation (the command sits outside the read-only guard
 * exactly like `apply`: a durable-state write, not a tracker write; spec Edge Case
 * "Read-only surfaces"). Precondition refusals carry the existing engine diagnostics
 * (exit 5 RUN_ABORTED); a malformed target is usage (exit 2) — the exit-code table is
 * unchanged end to end (C14.4.3).
 * 030 T036: the releasable set widens engine-side (evidence-bearing multi-carrier rows
 * and reclassified rows; evidence-less rows refused with the same clean diagnostics) —
 * the CLI stays a zero-divergence adapter (resolved `intentId` + release key printed).
 */
import { UsageError } from "../errors.js";
import { ExitCode } from "../exit-codes.js";
import type { CommandHandler } from "../index.js";

/** Durable identifiers the command accepts (C14.3.1): a task UUID or a 64-hex intent id. */
const TASK_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const INTENT_ID = /^[0-9a-f]{64}$/;

export const intentReleaseHandler: CommandHandler = async (run) => {
  const positional = run.invocation.positional;
  const target = positional[positional.length - 1] as string;
  if (!TASK_UUID.test(target) && !INTENT_ID.test(target)) {
    throw new UsageError(
      "intent-release expects <intentId> (64-character hex) or <taskUuid> (UUID) — " +
        `got '${target}' (see \`task-linear-sync check\` for contained task identities)`,
      [],
    );
  }
  const reasonFlag = run.invocation.flags["reason"];
  const reason = typeof reasonFlag === "string" ? reasonFlag : undefined;
  // Multi-row taskUuid targets resolve to the NEWEST durable row engine-side
  // (`listIntentsByTask` order, C14.3.1); the printed intentId names the exact row.
  const result = await run.engine.releaseContainedIntent(
    TASK_UUID.test(target) ? { taskUuid: target } : { intentId: target },
    { actor: "operator:cli", ...(reason !== undefined ? { reason } : {}) },
  );
  if (run.invocation.flags["json"] === true) {
    // One parseable JSON object — same posture as `check`'s stdout contract.
    run.out.write(JSON.stringify(result));
    return ExitCode.SUCCESS;
  }
  run.out.write(`released intent ${result.intentId}`);
  run.out.write(`release key: ${result.releaseKey}`);
  run.out.write(
    "the next applying run will retry this intent exactly once (one guarded cycle) and report the outcome honestly",
  );
  return ExitCode.SUCCESS;
};
