/**
 * 003-local discovery record types (data-model.md §1–§2). Extends — never redefines — the
 * frozen 002 entities (`TaskFile`/`Task`/`FrameworkId`/`FrameworkMetadata` are consumed from
 * `../domain/task.js` read-only; ROADMAP rule 2).
 */
import type { FrameworkId } from "../domain/task.js";
import type { ResolvedConfig } from "../config/schema.js";
import type { DetectionRecord, DiscoveryOverrides } from "./adapter.js";

/**
 * Identity vocabulary (003-local, research R5). Built-in adapters use ONLY the frozen
 * FrameworkId literals (widened to seven by the 018/017 amendments — `spec-superpower` and
 * `spec-kitty` join them), so every built-in value is assignable to 002's `TaskFile.frameworkId` /
 * `FrameworkMetadata.frameworkId`. Custom adapter ids (FR-011) are additional strings; the 002
 * union itself changes only via `docs/contract-amendments.md` (widened to include
 * `spec-superpower` by amendment A-018-0, feature 018).
 */
export type FrameworkIdentity = FrameworkId | (string & Record<never, never>);

const BUILT_IN_FRAMEWORK_IDS: readonly string[] = ["bmad", "spec-kit", "open-spec", "kiro", "spec-superpower", "spec-kitty", "generic"];

/** Type guard distinguishing the frozen 002 `FrameworkId` literals from custom identities (R5). */
export function isBuiltInFrameworkId(value: string): value is FrameworkId {
  return BUILT_IN_FRAMEWORK_IDS.includes(value);
}

/** Version-control context (FR-006 / 001 R1.10): each value omitted individually when unavailable. */
export interface GitContext {
  /** 40-hex (lowercase) from HEAD or a resolved ref. */
  readonly headCommit?: string;
  /** Short ref name when HEAD is symbolic. */
  readonly branch?: string;
  /** `[remote "origin"] url`, verbatim. */
  readonly originRemote?: string;
}

/** Sandbox-escape posture (FR-003; 001 R1.5): refused pre-read, no read performed. */
export interface Refusal {
  /** Root-relative POSIX where representable. */
  readonly path: string;
  readonly reason: "escape";
}

/** Non-root, non-escape partial failure (research R10): traversal continues. */
export interface DiscoveryDiagnostic {
  readonly path: string;
  /** e.g. "unreadable-directory", "unparsable-gitfile". */
  readonly condition: string;
}

/**
 * One discovered regular task file (data-model §1). NOT the frozen `TaskFile` entity —
 * it carries no `tasks[]` (004 owns parsing); 004 keeps `filePath`, `frameworkId` (when
 * built-in), `featureName`, `siblingDocuments` byte-identical to this record.
 */
export interface DiscoveredFile {
  /** Root-relative POSIX (FR-004); unique within a result; sorted lexicographically. */
  readonly filePath: string;
  /** Selected per detection (§4); built-in adapters emit exactly the seven frozen literals. */
  readonly frameworkId: FrameworkIdentity;
  /** Winning adapter id (equals frameworkId for built-ins) — diagnostics distinguisher. */
  readonly adapterId: string;
  /** Adapter-extracted (research R9); absent when underivable — never an error. */
  readonly featureName?: string;
  /** Existing configured sibling docs (regular non-symlink files, same directory), in
   * the adapter's configured list order; absent siblings omitted without error (FR-005). */
  readonly siblingDocuments: readonly string[];
  /** How the identity was chosen (transparency for 006/008). */
  readonly detection: DetectionRecord;
  /**
   * 038 (contract superpowers-archive-root.md C4): file-scoped same-stem qualifier —
   * present ONLY on `spec-superpower` files whose task-file basename appears under MORE
   * THAN ONE recognized root in the same run (all but the first, ascending path order).
   * The value is the claiming base directory (trailing slash trimmed, e.g.
   * `docs/superpowers/plans`); parsing composes it into the seed local-id and the derived
   * title so no two tasks share a `Stable_UUID` and neither document is dropped.
   */
  readonly identityQualifier?: string;
}

/**
 * 039 A-039-1 (data-model DM4; contract bmad-output-layout.md C5) — BMAD evidence seen
 * during discovery: `markersSeen` are BMAD marker folders present at the repo root
 * (`_bmad/`, `bmad/`, `_bmad-output/` — existence probed, contents never read here);
 * `artifactsSeen` are template-excluded bmad subtree paths plus claimed bmad
 * task-document paths, deduplicated and sorted. Honest by construction: the declared-zero
 * projection fires only when zero bmad task documents bind, at which point every claimed
 * path yielded zero task records. ABSENT (never empty) when there is no bmad evidence.
 */
export interface BmadDiscoveryEvidence {
  readonly markersSeen: readonly string[];
  readonly artifactsSeen: readonly string[];
}

/** Complete discovery output; all arrays deterministically ordered (SC-002 covers them too). */
export interface DiscoveryResult {
  /** Canonical absolute root (realpath-resolved, FR-001). */
  readonly root: string;
  /** Sorted byte-wise lexicographically on `filePath`; EMPTY array, no error, when nothing matches (FR-004). */
  readonly files: readonly DiscoveredFile[];
  /** Escapes refused pre-read (FR-003 edge case); no read performed. */
  readonly refusals: readonly Refusal[];
  /** Non-root, non-escape partial failures (research R10). */
  readonly diagnostics: readonly DiscoveryDiagnostic[];
  /** Present unless `gitContext: false` requested (FR-006). */
  readonly git?: GitContext;
  /** 039 — BMAD evidence for the declared-zero projection; ABSENT (never empty) without evidence (C5). */
  readonly bmadEvidence?: BmadDiscoveryEvidence;
  /**
   * 038 (contracts/archived-plans-policy.md C2, archive-exclusion-report.md C1): the
   * repository-relative POSIX paths of `spec-superpower` ARCHIVE-root claims removed
   * before any read because `archivedPlansPolicy: "exclude"` — ascending byte order.
   * ABSENT (not empty) under `"include"` and whenever nothing was removed: absence
   * means absence (the acceptedCreateLosses posture — never a silent zero).
   */
  readonly excludedArchivedPlans?: readonly string[];
}

/** Discovery entry options. `config` is the frozen 002 merged config, consumed read-only. */
export interface DiscoverOptions {
  readonly repositoryRoot: string;
  readonly config: ResolvedConfig;
  /** 003's programmatic layer (highest precedence, research R7). */
  readonly overrides?: DiscoveryOverrides;
  /** Default true (FR-006). */
  readonly gitContext?: boolean;
  /** Test-only open observer (SC-003 proof, research R12); records every absolute open. */
  readonly openCountingProbe?: (absolutePath: string) => void;
}

/** Alias for `DiscoverOptions` (data-model §2 / research R1 name; contract code block name is `DiscoverOptions`). */
export type DiscoveryOptions = DiscoverOptions;

/** Thrown by the root pre-flight, aborting with ZERO file reads (FR-002). */
export class DiscoveryRootError extends Error {
  override readonly name = "DiscoveryRootError";
  readonly condition: "missing" | "not-a-directory" | "unreadable";
  readonly requestedPath: string;

  constructor(condition: "missing" | "not-a-directory" | "unreadable", requestedPath: string) {
    super(`repository root '${requestedPath}' failed discovery pre-flight: ${condition}`);
    this.condition = condition;
    this.requestedPath = requestedPath;
  }
}
