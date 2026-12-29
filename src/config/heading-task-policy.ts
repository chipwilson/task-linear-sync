/**
 * 031 (feature 031, contracts/heading-task-policy.md) — the `headingTaskPolicy`
 * resolution + validation pair. Mirrors the frozen `issueTitlePreset` posture (026):
 * the value is shipped as code, NEVER a config-schema enum (C1.5 — schema.json keeps
 * its additionalProperties: true posture); refusal happens inside `loadConfig` with a
 * named error (C1.3), maps to the configuration exit code, and NEVER falls back
 * silently.
 *
 * C1.2 — exactly two values: `"container"` (the default) and `"structure"`. There is
 * NO `"legacy"` value, NO migration flag, and NO per-feature escape hatch.
 */

/** The policy values (contracts/heading-task-policy.md C1). */
export const HEADING_TASK_POLICIES = ["container", "structure"] as const;
export type HeadingTaskPolicy = (typeof HEADING_TASK_POLICIES)[number];

/** Built-in default — the issue-tree behavior (C1.1; constitution Principle III). */
export const DEFAULT_HEADING_TASK_POLICY: HeadingTaskPolicy = "container";

/** Stable failure-reason vocabulary carried by the named error. */
export type HeadingTaskPolicyFailureReason = "not-a-policy-string";

function describeValue(value: unknown): string {
  if (value === null) return "null";
  if (typeof value === "string") return JSON.stringify(value);
  if (typeof value === "object") return Array.isArray(value) ? "array" : "object";
  return String(value);
}

/**
 * Named configuration failure for `headingTaskPolicy` — mirrors the
 * `IssueTitlePresetConfigError` shape: stable name override, structured fields, a
 * sanitized message identifying the key and the offending value (Principle II).
 */
export class HeadingTaskPolicyConfigError extends Error {
  override readonly name = "HeadingTaskPolicyConfigError";
  readonly key = "headingTaskPolicy" as const;
  readonly value: unknown;
  readonly reason: HeadingTaskPolicyFailureReason;
  constructor(value: unknown, reason: HeadingTaskPolicyFailureReason) {
    super(`configuration key 'headingTaskPolicy' failed: ${reason} (value: ${describeValue(value)})`);
    this.value = value;
    this.reason = reason;
  }
}

/**
 * Resolve the effective policy (C1): ABSENT resolves to the built-in default
 * `"container"`; the two literals pass through; everything else — `"legacy"` included
 * — refuses with `HeadingTaskPolicyConfigError`. No silent fallback (C1.3).
 */
export function validateHeadingTaskPolicy(raw: unknown): HeadingTaskPolicy {
  if (raw === undefined) return DEFAULT_HEADING_TASK_POLICY;
  if (typeof raw === "string" && (HEADING_TASK_POLICIES as readonly string[]).includes(raw)) {
    return raw as HeadingTaskPolicy;
  }
  throw new HeadingTaskPolicyConfigError(raw, "not-a-policy-string");
}
