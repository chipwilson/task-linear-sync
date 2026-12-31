/**
 * 038 (feature 038, contracts/archived-plans-policy.md) — the `archivedPlansPolicy`
 * resolution + validation pair. Mirrors the 031 `headingTaskPolicy` / 036
 * `containerIssuePolicy` posture exactly (which the feature spec names as precedent):
 * shipped as code, NEVER a config-schema enum; refusal happens inside `loadConfig` with
 * a named error (C1.2), maps to the configuration exit code (3), and NEVER falls back
 * silently. There is NO `"legacy"` value, NO migration flag, and NO per-feature escape
 * hatch (0.14.0 behavior-shaping-default posture).
 *
 * Scope of effect (C2): `spec-superpower` archive-root claims
 * (`docs/archive/plans/`) ONLY — every other adapter and the live root are unaffected
 * by the value. The built-in default is `"include"`: archived plans are plans.
 */

/** The policy values (contracts/archived-plans-policy.md C1.1). */
export const ARCHIVED_PLANS_POLICIES = ["exclude", "include"] as const;
export type ArchivedPlansPolicy = (typeof ARCHIVED_PLANS_POLICIES)[number];

/** Built-in default — archived plan documents participate (C1.1; constitution Principle III). */
export const DEFAULT_ARCHIVED_PLANS_POLICY: ArchivedPlansPolicy = "include";

/** Stable failure-reason vocabulary carried by the named error. */
export type ArchivedPlansPolicyFailureReason = "not-a-policy-string";

function describeValue(value: unknown): string {
  if (value === null) return "null";
  if (typeof value === "string") return JSON.stringify(value);
  if (typeof value === "object") return Array.isArray(value) ? "array" : "object";
  return String(value);
}

/**
 * Named configuration failure for `archivedPlansPolicy` — mirrors the
 * `HeadingTaskPolicyConfigError` shape: stable name override, structured fields, a
 * sanitized message identifying the key and the offending value (Principle II).
 */
export class ArchivedPlansPolicyConfigError extends Error {
  override readonly name = "ArchivedPlansPolicyConfigError";
  readonly key = "archivedPlansPolicy" as const;
  readonly value: unknown;
  readonly reason: ArchivedPlansPolicyFailureReason;
  constructor(value: unknown, reason: ArchivedPlansPolicyFailureReason) {
    super(`configuration key 'archivedPlansPolicy' failed: ${reason} (value: ${describeValue(value)})`);
    this.value = value;
    this.reason = reason;
  }
}

/**
 * Resolve the effective policy (C1): ABSENT resolves to the built-in default
 * `"include"`; the two literals pass through; everything else — `"legacy"`, booleans,
 * null, the empty string included — refuses with `ArchivedPlansPolicyConfigError`.
 * Strict string equality against the two literals; no silent fallback (C1.2).
 */
export function validateArchivedPlansPolicy(raw: unknown): ArchivedPlansPolicy {
  if (raw === undefined) return DEFAULT_ARCHIVED_PLANS_POLICY;
  if (typeof raw === "string" && (ARCHIVED_PLANS_POLICIES as readonly string[]).includes(raw)) {
    return raw as ArchivedPlansPolicy;
  }
  throw new ArchivedPlansPolicyConfigError(raw, "not-a-policy-string");
}
