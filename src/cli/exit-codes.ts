/**
 * T009 — `ExitCode` + pure `exitCodeForError` (contracts/command-surface.md §3;
 * data-model §3; research R3). Total function over the CLI taxonomy (data-model §2)
 * plus the frozen `GateFailureCode` union; no code outside the documented table is
 * producible. Feature 025 (contracts/run-verdict-and-exit.md C3) amends the table with
 * the ONE additive value `RUN_DEGRADED = 9` — returned by the apply handler for a
 * completed-with-degradations run, never by `exitCodeForError` (degraded is a status,
 * never a thrown error). Codes 0–8 keep byte-identical semantics.
 */
import type { GateFailureCode } from "../gates/gates.js";
import {
  GateRefusalError,
  QueueSurfaceUnavailableError,
  ReadOnlyViolationError,
  RunAbortedError,
  UsageError,
} from "./errors.js";

/** Frozen 009 exit vocabulary + the additive 025 row (docs/cli.md reproduces this table verbatim). */
export enum ExitCode {
  SUCCESS = 0,
  UNEXPECTED_ERROR = 1,
  USAGE_ERROR = 2,
  CONFIGURATION_ERROR = 3,
  GATE_REFUSED = 4,
  RUN_ABORTED = 5,
  LOCK_HELD = 6,
  SURFACE_UNAVAILABLE = 7,
  CHECK_FINDINGS = 8,
  /** 025 C3: applying run COMPLETED but ≥1 degradation (failed/indeterminate create or a planned, not-applied channel). */
  RUN_DEGRADED = 9,
}

/**
 * Frozen `GateFailureCode` → exit code (contracts/command-surface.md §3): every frozen
 * code except `LOCK_HELD` is a gate refusal (4); `LOCK_HELD` is retry-later (6).
 * Exhaustive switch — a future frozen-code amendment surfaces as a compile error here.
 */
export function exitCodeForGateFailureCode(code: GateFailureCode): ExitCode {
  switch (code) {
    case "APPLY_FLAG_MISSING":
    case "CONFIRMATION_KEY_MISMATCH":
    case "LOW_CONFIDENCE_NOT_ACCEPTED":
    case "PLAN_REFERENCE_UNKNOWN":
    case "PLAN_REFERENCE_STALE":
    case "MANIFEST_EXPIRED":
    case "MANIFEST_UNJOURNALED":
      return ExitCode.GATE_REFUSED;
    case "LOCK_HELD":
      return ExitCode.LOCK_HELD;
  }
}

function nameOf(error: unknown): string | undefined {
  return error instanceof Error ? error.name : undefined;
}

/** True when `error` is (or duck-matches) one of the named classes. */
function isErrorNamed(error: unknown, ...names: string[]): boolean {
  const name = nameOf(error);
  return name !== undefined && names.includes(name);
}

/**
 * Total pure map from any thrown value to its exit code.
 *
 * Recognition is by the stable error `name` every taxonomy member carries —
 * frozen classes override `name` at construction (EngineError subclasses
 * included), and CLI-owned classes set theirs. Name matching is deliberate:
 * instanceof splits whenever a test or consumer loads the published entry
 * points (`task-linear-sync/*`) while the CLI runs from compiled sources,
 * and the exit contract must hold across both module graphs. Credential
 * preflight failures surface as `TrackerConfigError` — recognized by name so
 * `src/cli` stays off the tracker's concrete classes (data-model §2).
 */
export function exitCodeForError(error: unknown): ExitCode {
  if (error instanceof UsageError || isErrorNamed(error, "UsageError")) return ExitCode.USAGE_ERROR;
  if (
    error instanceof QueueSurfaceUnavailableError ||
    isErrorNamed(error, "QueueSurfaceUnavailableError")
  ) {
    return ExitCode.SURFACE_UNAVAILABLE;
  }
  if (error instanceof GateRefusalError || isErrorNamed(error, "GateRefusalError")) {
    // Complete listing wins: a LOCK_HELD anywhere in the listing signals retry-later.
    const failures: readonly { code: string }[] =
      error instanceof GateRefusalError
        ? error.failures
        : Array.isArray((error as { failures?: unknown }).failures)
          ? (error as { failures: readonly { code: string }[] }).failures
          : [];
    return failures.some((f) => f.code === "LOCK_HELD")
      ? ExitCode.LOCK_HELD
      : ExitCode.GATE_REFUSED;
  }
  if (
    isErrorNamed(error, "ConfigFileError", "MissingIdentityError", "StatePlacementError") ||
    // 020 C6: an invalid maxTaskIssueDepth refuses as a configuration failure.
    isErrorNamed(error, "TaskDepthConfigError") ||
    // 026 (contract issue-title-preset.md §3): an invalid issueTitlePreset refuses as a
    // configuration failure — exit 3, before any read/mutation.
    isErrorNamed(error, "IssueTitlePresetConfigError") ||
    // 031 (contract heading-task-policy.md C1.3): an invalid headingTaskPolicy refuses
    // as a configuration failure — exit 3, before any parse/mutation.
    isErrorNamed(error, "HeadingTaskPolicyConfigError") ||
    // 036 (contract container-issue-policy.md C1.2): an invalid containerIssuePolicy
    // refuses as a configuration failure — exit 3, before any parse/mutation.
    isErrorNamed(error, "ContainerIssuePolicyConfigError") ||
    // 038 (contract archived-plans-policy.md C1.2): an invalid archivedPlansPolicy
    // refuses as a configuration failure — exit 3, before any repository read.
    isErrorNamed(error, "ArchivedPlansPolicyConfigError") ||
    // 024 C4.6: the bootstrap mapping refusal and an unresolvable lane map are
    // configuration failures — exit 3, never the generic run-aborted bucket.
    isErrorNamed(error, "StateMappingBootstrapError", "LaneMapError") ||
    // Credential-preflight diagnostics surface as the tracker's named config error.
    isErrorNamed(error, "TrackerConfigError") ||
    // Feature 035 (serve-command.md §4): the history surface refuses construction on a
    // missing web token or invalid web settings — a configuration failure, exit 3.
    isErrorNamed(error, "HistoryServerConfigError")
  ) {
    return ExitCode.CONFIGURATION_ERROR;
  }
  if (
    error instanceof RunAbortedError ||
    error instanceof ReadOnlyViolationError ||
    // The frozen engine family + report screening all carry stable names.
    isErrorNamed(error, "EngineError", "EngineFailError", "IntegrityError", "JournalError", "ReportScreeningError")
  ) {
    return ExitCode.RUN_ABORTED;
  }
  return ExitCode.UNEXPECTED_ERROR;
}
