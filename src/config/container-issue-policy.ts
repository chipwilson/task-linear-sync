/**
 * 036 (contracts/container-issue-policy.md C1) — the `containerIssuePolicy`
 * resolution + validation pair. Mirrors the frozen `headingTaskPolicy` posture (031):
 * the value is shipped as code, NEVER a config-schema enum (C1.5 — schema.json keeps
 * its additionalProperties: true posture); refusal happens inside `loadConfig` with a
 * named error (C1.2), maps to the configuration exit code, and NEVER falls back
 * silently.
 *
 * C1.1 — exactly two values: `"suppress"` (the built-in default: container entries —
 * document-header drafts, rollups, groups — never receive tracker mutations) and
 * `"issues"` (the escape hatch reproducing the pre-036 ordinary decision lane
 * byte-for-byte apart from the display-only `documentHeader` tag, C3). There is NO
 * third value, NO `"legacy"` value, NO per-team/per-path scoping (C1.4).
 */

/** The policy values (contracts/container-issue-policy.md C1). */
export const CONTAINER_ISSUE_POLICIES = ["suppress", "issues"] as const;
export type ContainerIssuePolicy = (typeof CONTAINER_ISSUE_POLICIES)[number];

/** Built-in default — containers never become issues (C1.1; constitution Principle III). */
export const DEFAULT_CONTAINER_ISSUE_POLICY: ContainerIssuePolicy = "suppress";

/** Stable failure-reason vocabulary carried by the named error. */
export type ContainerIssuePolicyFailureReason = "not-a-policy-string";

function describeValue(value: unknown): string {
  if (value === null) return "null";
  if (typeof value === "string") return JSON.stringify(value);
  if (typeof value === "object") return Array.isArray(value) ? "array" : "object";
  return String(value);
}

/**
 * Named configuration failure for `containerIssuePolicy` — mirrors the
 * `HeadingTaskPolicyConfigError` shape: stable name override, structured fields, a
 * sanitized message identifying the key and the offending value (Principle II).
 */
export class ContainerIssuePolicyConfigError extends Error {
  override readonly name = "ContainerIssuePolicyConfigError";
  readonly key = "containerIssuePolicy" as const;
  readonly value: unknown;
  readonly reason: ContainerIssuePolicyFailureReason;
  constructor(value: unknown, reason: ContainerIssuePolicyFailureReason) {
    super(`configuration key 'containerIssuePolicy' failed: ${reason} (value: ${describeValue(value)})`);
    this.value = value;
    this.reason = reason;
  }
}

/**
 * Resolve the effective policy (C1): ABSENT resolves to the built-in default
 * `"suppress"`; the two literals pass through; everything else — `"legacy"`, `"none"`,
 * booleans, null included — refuses with `ContainerIssuePolicyConfigError`. No silent
 * fallback (C1.2).
 */
export function validateContainerIssuePolicy(raw: unknown): ContainerIssuePolicy {
  if (raw === undefined) return DEFAULT_CONTAINER_ISSUE_POLICY;
  if (typeof raw === "string" && (CONTAINER_ISSUE_POLICIES as readonly string[]).includes(raw)) {
    return raw as ContainerIssuePolicy;
  }
  throw new ContainerIssuePolicyConfigError(raw, "not-a-policy-string");
}
