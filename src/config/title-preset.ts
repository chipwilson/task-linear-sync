/**
 * `issueTitlePreset` validation (026 contract issue-title-preset.md §3; amendment
 * A-026-1). One workspace-wide key, two presets, built-in default
 * `"feature-prefixed"`. An invalid value (wrong type, unknown string, `null`) is
 * refused BEFORE any task-file read, parse, or tracker call — the load-time gate in
 * `loadConfig` is the earliest common point across every surface (CLI, programmatic
 * `buildSyncPlan`/`applySyncPlan`, worker, MCP, CI action), so no lane can plan,
 * parse, or mutate with an unresolved preset.
 *
 * The diagnostic mirrors the `TaskDepthConfigError` posture (020 precedent): stable
 * `name` override, structured fields, and a sanitized message naming ONLY the key and
 * the offending value — no paths, identifiers, or secrets. `exitCodeForError` maps the
 * stable name to `CONFIGURATION_ERROR` (3). No silent default fallback: a refused
 * value aborts the run (contracts/issue-title-preset.md validation matrix).
 */

/** The two built-in presets (final identifiers per research R2). */
export type IssueTitlePreset = "feature-prefixed" | "plain";

/** Built-in default carried by `builtInDefaults` (constitution III intelligent default). */
export const DEFAULT_ISSUE_TITLE_PRESET: IssueTitlePreset = "feature-prefixed";

/** Every accepted literal (validation matrix, contract §"Validation matrix"). */
export const ISSUE_TITLE_PRESETS: readonly IssueTitlePreset[] = ["feature-prefixed", "plain"];

/** Why a present value was refused. */
export type IssueTitlePresetFailureReason = "not-a-preset-string";

/** Value rendering for the diagnostic: benign, screenable, never a path or identifier. */
function describeValue(value: unknown): string {
  if (typeof value === "string") return JSON.stringify(value);
  if (value === null || value === undefined || typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  try {
    return JSON.stringify(value) ?? String(value);
  } catch {
    return Object.prototype.toString.call(value);
  }
}

/**
 * Named configuration failure for `issueTitlePreset` — mirrors the frozen
 * `ConfigFileError`/`TaskDepthConfigError` posture: stable name override, structured
 * fields, sanitized message identifying the key and the offending value.
 */
export class IssueTitlePresetConfigError extends Error {
  override readonly name = "IssueTitlePresetConfigError";
  readonly key = "issueTitlePreset" as const;
  readonly value: unknown;
  readonly reason: IssueTitlePresetFailureReason;
  constructor(value: unknown, reason: IssueTitlePresetFailureReason) {
    super(`configuration key 'issueTitlePreset' failed: ${reason} (value: ${describeValue(value)})`);
    this.value = value;
    this.reason = reason;
  }
}

/**
 * Resolve the effective preset (contract §2/§3): ABSENT resolves to the built-in
 * default `"feature-prefixed"` (Principle III); the two literals pass through;
 * everything else refuses with `IssueTitlePresetConfigError` — never a silent
 * fallback.
 */
export function validateIssueTitlePreset(raw: unknown): IssueTitlePreset {
  if (raw === undefined) return DEFAULT_ISSUE_TITLE_PRESET;
  if (typeof raw === "string" && (ISSUE_TITLE_PRESETS as readonly string[]).includes(raw)) {
    return raw as IssueTitlePreset;
  }
  throw new IssueTitlePresetConfigError(raw, "not-a-preset-string");
}
