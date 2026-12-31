/**
 * Configuration model types (frozen contract — contracts/configuration.md).
 * ResolvedConfig: complete, post-merge, post-defaults. ConfigOverrides: deep-partial twin.
 * Credential *values* are NEVER config — only env-var NAMES are (constitution).
 * Groups per data-model.md §17.
 */
import type { FrameworkId } from "../domain/task.js";
import type { ProjectByPathEntry, TeamIdentity } from "../domain/routing.js";
import type { ConflictResolutionMap } from "../domain/checkpoint.js";
import type { Clock } from "../state/clock.js";

/** Deep-partial twin of ResolvedConfig; arrays replace wholesale, so they stay whole here. */
export type DeepPartial<T> = T extends readonly (infer _U)[]
  ? T
  : T extends object
    ? { [K in keyof T]?: DeepPartial<T[K]> }
    : T;

export interface ScoringWeights {
  readonly durableUuid: number;
  readonly issueRefExact: number;
  readonly titleExact: number;
  readonly titleTokenOverlap: number;
  readonly featureNameMatch: number;
  readonly filePathProximity: number;
  readonly samePhase: number;
  readonly kindMatch: number;
}

export interface ConfidenceFloors {
  /** Band floor for "medium". */
  readonly medium: number;
  /** Band floor for "low" (plausible). */
  readonly plausible: number;
}

export interface CredentialEnvVarNames {
  readonly token: string;
  readonly apiKey: string;
}

export interface WebSurfaceConfig {
  readonly accessControlMode: "private" | "public";
  readonly realtimeSse: boolean;
  /** 15 s default. */
  readonly pollIntervalSeconds: number;
  /** 10 s default. */
  readonly cacheTtlSeconds: number;
  /** toolId-derived env-var NAME. */
  readonly authEnvVarName: string;
  // ── 014 amendment (configuration.md): history resource bounds ──
  /** Display-cache LRU cap; int 1..100000, default 500. */
  readonly maxCacheEntries: number;
  /** Concurrent chain-walk admissions; int 1..64, default 8. */
  readonly maxConcurrentWalks: number;
  /** Concurrent SSE stream admissions; int 1..1000, default 16. */
  readonly maxConcurrentSseStreams: number;
  /** Append `Secure` to the session cookie; default false (explicit TLS-front-door opt-in). */
  readonly secureCookies: boolean;
}

export interface McpSurfaceConfig {
  /** Gated mutating MCP tools ship disabled (constitution I surface posture). */
  readonly mutatingToolsEnabled: boolean;
  readonly transport: "stdio" | "http";
  /** toolId-derived env-var NAME. */
  readonly authEnvVarName: string;
  // ── 014 amendment (configuration.md): plan-reference store bounds ──
  /** Plan-reference session TTL; int 60..86400, default 3600. */
  readonly planReferenceTtlSeconds: number;
  /** Plan-reference store capacity; int 1..100000, default 1000. */
  readonly planReferenceMaxEntries: number;
}

export interface WorkerConfig {
  /** Claim/reclaim thresholds per 001 R13 (behavior 010). */
  readonly claimTimeoutSeconds: number;
  readonly maxConcurrentRuns: number;
}

/** Complete, post-merge, post-defaults configuration. */
export interface ResolvedConfig {
  // ── Tool identity (every derivable value independently overridable — 001 R17.9) ──
  readonly toolId: string;
  /** Uppercased, non-alnum-stripped toolId; derives tool-owned env-var names. */
  readonly envVarPrefix: string;
  /** CLI bin name; defaults to toolId. */
  readonly binName: string;
  /** Default config-file name; `${toolId}.json`. */
  readonly configFileName: string;
  /** Application segment of the platform-default state directory; defaults to toolId. */
  readonly stateDirAppSegment: string;

  // ── Discovery (generic defaults — never routing values) ──
  readonly frameworkAdapters: readonly FrameworkId[];
  /** Basename glob/pattern list. */
  readonly taskFilePatterns: readonly string[];
  readonly specsBaseDirectories: readonly string[];
  readonly skipDirectories: readonly string[];
  /** Configured sibling spec docs; absent siblings omitted without error. */
  readonly siblingDocuments: readonly string[];

  // ── Grammar (regex sources, overridable) ──
  readonly headingIdGrammar: string;
  readonly phasePattern: string;
  readonly summaryPattern: string;
  readonly rollupPattern: string;
  readonly flatChecklistMarkers: readonly string[];
  readonly tabWidth: number;
  /** Task-depth fold cap (020 amendment A-020-1): int 1..64; built-in default 1 — flat
   * board; set 64 for effectively unlimited (pre-020 behavior). Validated at the parsing
   * entry by every lane, never inside `loadConfig` (merge-only). */
  readonly maxTaskIssueDepth?: number;

  // ── Routing (CONSUMER-REQUIRED — no defaults exist; validation-required, FR-007) ──
  readonly teams: Readonly<Record<string, TeamIdentity>>;
  readonly projectByPath: readonly ProjectByPathEntry[];
  readonly defaultTeamKey: string;
  readonly defaultProject: string;
  /**
   * 024 A-024-1 (FR-001/FR-007): root task-state-mapping switch, built-in default
   * `true`. When `false` (or per-team `workflowStates.mappingEnabled: false`), the
   * engine derives NO state change from checkbox changes or lane events and affected
   * plan units carry reason `state-mapping-disabled` (contract C3).
   */
  readonly stateMappingEnabled: boolean;

  // ── Matching ──
  readonly scoringWeights: ScoringWeights;
  readonly confidenceFloors: ConfidenceFloors;
  readonly minimumMatchMargin: number;

  // ── Tracker ──
  readonly pageSize: number;
  readonly maxRetries: number;
  readonly concurrency: number;
  /** Personal key PREFIX constant (diagnostics shape); never a token value. */
  readonly personalKeyPrefix: string;
  readonly credentialEnvVarNames: CredentialEnvVarNames;
  readonly completedStateTypes: readonly string[];
  readonly ignoredStateTypes: readonly string[];

  // ── Attachment (URL scheme templates; placeholders {baseHost} {toolId} {uuid} {page}) ──
  readonly attachmentUrlTemplate: string;
  readonly continuationUrlTemplate: string;
  /** Local-machine default (feature 035) — `serve` binds this port by default; override for shared hosting. */
  readonly attachmentBaseHost: string;
  /** `__<toolId>` — must avoid Linear reserved keys title|messages|attributes. */
  readonly metadataNamespaceKey: string;
  /** `<toolId> sync state`. */
  readonly syncAttachmentTitle: string;
  readonly syncAttachmentSubtitle?: string;
  readonly syncAttachmentIconUrl?: string;
  /** Rollover threshold (default 50). */
  readonly historyLogMaxEntries: number;
  /** Optional size rollover threshold. */
  readonly historyLogMaxBytes?: number;

  // ── Sync semantics ──
  /** Default "SYNC"; merged value used for exact-match gates, never compared to a constant (001 R17.7). */
  readonly confirmationKey: string;
  readonly bootstrapConflictMap: ConflictResolutionMap;
  readonly syncConflictMap: ConflictResolutionMap;
  readonly descriptionNormalizationProfile: string;
  readonly titleRules: readonly string[];
  readonly titleStripPrefixes: readonly string[];
  /** Issue-title preset (026 contract issue-title-preset.md; amendment A-026-1): the
   * workspace-wide tracker title form — `"feature-prefixed"` (built-in default: the
   * automatic `<Feature_Name>: ` decoration, applied exactly once) or `"plain"` (the
   * undecorated derived title — the pre-026 release behavior). Workspace-wide per
   * clarification Q5: one value per run, never routable per team or path. An invalid
   * value (wrong type, unknown string, null) is refused at load by
   * `validateIssueTitlePreset` with a named diagnostic naming the key and the
   * offending value (020 `maxTaskIssueDepth` precedent) — never a silent fallback. */
  readonly issueTitlePreset: "feature-prefixed" | "plain";
  /** Structural-heading policy (031 contract heading-task-policy.md C1; amendment A-031-3):
   * how adapters declaring `structuralHeadings: true` treat list headings — `"container"`
   * (built-in default: document-title heading = the file's single rollup issue, group
   * headings = group container issues, checkbox items = leaves) or `"structure"` (same
   * single rollup; group headings become `groupHeading` metadata on their section's leaves,
   * never issues). Governs ONLY adapters carrying the flag; every other adapter keeps
   * 0.13.x heading treatment regardless of this value. Any other value — `"legacy"`
   * included — is refused at load by `validateHeadingTaskPolicy` with a named diagnostic
   * (026 preset precedent). No migration flag, no compatibility value. */
  readonly headingTaskPolicy: "container" | "structure";
  /** Container-issue policy (036 contract container-issue-policy.md C1; amendment
   * A-036-1): how CONTAINER entries — the document-title heading draft (tagged
   * `documentHeader`, EVERY adapter), structural rollups, and structural groups — are
   * treated on the tracker. `"suppress"` (built-in default): the entries stay internal
   * structure and NEVER receive tracker mutations (plan cells carry
   * `"suppressed-container"`; pre-existing issues surface as cleanup candidates,
   * flag-only). `"issues"`: the escape hatch — the pre-036 ordinary decision lane,
   * byte-for-byte apart from the display-only `documentHeader` tag. Any other value is
   * refused at load by `validateContainerIssuePolicy` with a named diagnostic (031
   * precedent); no third value, no per-team/per-path scoping. Governs tracker
   * disposition ONLY — extraction grouping stays `headingTaskPolicy`'s (C4). */
  readonly containerIssuePolicy: "suppress" | "issues";
  /** Archived-plans policy (038 contract archived-plans-policy.md C1; amendment A-038-0):
   * whether `spec-superpower` archive-root claims (`docs/archive/plans/`) participate in
   * discovery. `"include"` (built-in default): archived plan documents parse exactly like
   * live-root plans. `"exclude"`: archive-root claims are removed BEFORE any file read and
   * declared through the counted `archivedPlanExclusions` run-report projection (filenames
   * listed) — never a silent zero. Governs ONLY the `spec-superpower` archive root; every
   * other adapter and the live root are unaffected by the value. Any other value —
   * `"legacy"`, `true`, `null`, `""` included — is refused at load by
   * `validateArchivedPlansPolicy` with a named diagnostic (031/036 precedent); no
   * migration flag, no compatibility value. */
  readonly archivedPlansPolicy: "exclude" | "include";

  // ── Run state ──
  /** No default — platform default computed from canonical repo root (state/paths.ts). */
  readonly stateDirectory?: string;
  readonly auditManifestEnabled: boolean;
  readonly auditManifestEncryptionEnabled: boolean;
  readonly manifestExpiryDays: number;
  readonly staleLockTakeoverSeconds: number;
  /** Env-var NAME holding the manifest key (never the key itself). */
  readonly manifestKeyEnvVarName: string;
  /** Logical key id handed to the KeyProvider. */
  readonly manifestKeyId: string;

  // ── Surfaces ──
  readonly managedGitHooks: readonly string[];
  /** Per-framework default supplied by adapters (003); absent until framework selects it. */
  readonly agentHooksDirectory?: string;
  readonly worker: WorkerConfig;
  readonly web: WebSurfaceConfig;
  readonly mcp: McpSurfaceConfig;
}

/** Deep-partial input for file + programmatic sources. */
export type ConfigOverrides = DeepPartial<ResolvedConfig>;

/** Exactly three file failure categories (research R4). */
export type ConfigFailureCategory = "missing" | "unreadable" | "invalid-json";

/** Thrown by loadConfig: names the file path and the failure category (FR-006). */
export class ConfigFileError extends Error {
  override readonly name = "ConfigFileError";
  readonly category: ConfigFailureCategory;
  readonly configFilePath: string;
  /** Parse/OS diagnostic, sanitized. */
  readonly detail?: string;
  constructor(category: ConfigFailureCategory, configFilePath: string, detail?: string) {
    super(`configuration file '${configFilePath}' failed: ${category}${detail ? ` (${detail})` : ""}`);
    this.category = category;
    this.configFilePath = configFilePath;
    this.detail = detail;
  }
}

/** Thrown by validateWorkspaceIdentity: EVERY missing/empty required value, named (FR-007). */
export class MissingIdentityError extends Error {
  override readonly name = "MissingIdentityError";
  readonly missing: readonly string[];
  constructor(missing: readonly string[]) {
    super(`missing required workspace identities: ${missing.join(", ")}`);
    this.missing = missing;
  }
}

/**
 * Thrown by validateWorkspaceIdentity for a malformed `workflowStates.lanes` map
 * (023 amendment A-023-0, preserved for AUTHORED content by 024 amendment A-024-0):
 * EVERY offending entry named at once, keyed `teams[<teamKey>].workflowStates.lanes[...]`.
 * Keys outside the nine-lane vocabulary and blank values fail; absent entries adopt
 * the built-in default table (no partial application).
 */
export class LaneMapError extends Error {
  override readonly name = "LaneMapError";
  readonly offenders: readonly string[];
  constructor(offenders: readonly string[]) {
    super(`invalid workflowStates.lanes mapping: ${offenders.join(", ")} — lane keys must be within the vocabulary (planned, claimed, in_progress, for_review, in_review, approved, done, blocked, canceled) and values must be non-empty workflow-state names`);
    this.offenders = offenders;
  }
}

/**
 * Thrown by validateWorkspaceIdentity for a malformed per-team `statusMapping`
 * (034 amendment A-034-0; contracts/completion-derivation.md C4.4, data-model.md §8):
 * EVERY offending entry named at once, keyed `teams[<teamKey>].statusMapping[...]`.
 * `states` keys must sit inside the six-class vocabulary; `states`/`words` values must
 * be non-empty strings; `words` keys must survive normalization (a key normalizing to
 * nothing, or two keys colliding on one normalized value, is ambiguous comparison —
 * refused, never guessed). An ABSENT (or null) mapping is the pre-034 posture and
 * never fails.
 */
export class StatusMappingConfigError extends Error {
  override readonly name = "StatusMappingConfigError";
  readonly offenders: readonly string[];
  constructor(offenders: readonly string[]) {
    super(
      `invalid statusMapping: ${offenders.join(", ")} — states keys must be within the class vocabulary ` +
        `(done, started, review, todo, backlog, canceled), words keys must normalize to a non-empty value, ` +
        `and every value must be a non-empty class key or workflow-state name`,
    );
    this.offenders = offenders;
  }
}

export interface LoadConfigOptions {
  /** Programmatic layer (highest precedence). */
  readonly overrides?: ConfigOverrides;
  /** Resolved config-file path (defaults + overrides only when absent). */
  readonly configFile?: string;
  /** Environment view for NAME-based lookups; values are never stored into ResolvedConfig. */
  readonly env?: Record<string, string | undefined>;
  /** Injected (R16) — used for derived values only. */
  readonly clock?: Clock;
}
