/**
 * 003 Task Discovery & Framework Adapters — adapter interface + types (data-model §3–§5;
 * contracts/framework-adapter.md is the spec-facing mirror).
 *
 * **FROZEN FOR 004 — amendments only, snapshot-enforced.** Feature 004 imports
 * `FrameworkAdapter` and the built-in `generic` adapter from `task-linear-sync/discovery`
 * and never touches discovery internals or individual adapter files
 * (tests/contract/discovery-surface.test.ts gates this surface; drift is a Wave-2 build
 * break by design — contracts/README.md amendment rule).
 *
 * This file is interface + types ONLY (no behavior): implementations live in
 * `./adapters/*`, selection in `./registry`, merge in `./conventions`.
 */
import type { FrameworkMetadata } from "../domain/task.js";
import type { ResolvedConfig } from "../config/schema.js";
import type { DiscoveredFile, FrameworkIdentity } from "./types.js";

/** Directory context handed to detect()/featureName() — non-symlink regular-file basenames in the task file's directory. */
export interface DetectionContext {
  /** e.g. ".kiro/specs/auth/tasks.md". */
  readonly repoRelativePosixPath: string;
  /** Basenames present in the same dir (missing siblings absent). */
  readonly siblingFileNames: readonly string[];
  /** From ResolvedConfig (frozen). */
  readonly specsBaseDirectories: readonly string[];
}

/** A single adapter's declarative match for a path (+ optional sibling markers). */
export interface DetectionMatch {
  readonly adapterId: string;
  /** The literal path/base-dir pattern that matched; its length is the rank key (research R8). A siblings-only match contributes "". */
  readonly matchedPattern: string;
  readonly via: "path" | "path+siblings" | "siblings";
}

/** Declarative Feature_Name extraction (research R9). */
export type FeatureNameRule =
  /** Immediate parent beneath a base dir (kiro, spec-kit, generic). */
  | { readonly kind: "parent-dir" }
  /** Parent directory or task-file basename when no parent feature directory is present (bmad).
   * 039 A-039-2: optional `structuralSegments` pass-through — walk up past scaffold segments
   * (e.g. BMAD's `stories`, `planning-artifacts`, `implementation-artifacts`) to the feature
   * folder, mirroring 031 C1.2's never-`archive` posture; reaching a base directory or the
   * repo root keeps the basename fallback. Absent ⇒ exact 0.13.x behavior. */
  | { readonly kind: "parent-or-basename"; readonly structuralSegments?: readonly string[] }
  /** Meaningful segment after one of the markers, e.g. ["openspec/","changes/","specs/"] (open-spec). */
  | { readonly kind: "segment-after"; readonly markers: readonly string[] }
  /** Task-file basename with a leading `NNNN-NN-NN-` date prefix and the final extension removed (spec-superpower, 018 R5). */
  | { readonly kind: "date-stripped-basename" }
  /** First path segment after the row's EFFECTIVE base directory (spec-kitty mission — 022 A-022-1, R3). */
  | { readonly kind: "segment-under-base" }
  | { readonly kind: "none" };

/**
 * Per-framework convention bundle — the 003 realization of 002 data-model §3's member list
 * ("003 implements, 004 consumes the interface only"). All fields overridable via
 * DiscoveryOverrides (research R7). Grammars are regex SOURCE strings (consumed by 004);
 * 003 does not parse task content.
 */
export interface FrameworkAdapter {
  /** Built-ins are the frozen literals (seven since the 018/017 amendments); custom = any non-empty string outside them (R5). */
  readonly id: FrameworkIdentity;
  /** Basename globs (research R2); effective value after merge (R7). */
  readonly taskFilePatterns: readonly string[];
  /**
   * A-022-1 (022): optional PATH-scoped candidate globs over the full root-relative POSIX
   * path (`*` exactly one segment, `**` zero or more — `compilePathPattern`). They join the
   * traversal candidate union ALONGSIDE the basename matchers; the traversal predicate
   * widens to `(name, relPath)` and basename-only matchers ignore the second argument, so
   * adapters without this member keep byte-identical candidate sets (FR-013).
   */
  readonly taskPathPatterns?: readonly string[];
  /**
   * A-022-2 (022): optional document-unit task rule — the four regex/source strings the 004
   * document pipeline consumes (collection gate, front-matter id/title keys, file-name id).
   * Present ⇒ parsing runs document mode INSTEAD of heading/checklist extraction for this
   * adapter's files (contracts/parsing-api.md rule 13); the value passes through discovery
   * untouched (discovery never interprets it). Absent ⇒ extraction unchanged everywhere.
   */
  readonly documentTaskRule?: {
    readonly collectionPattern: string;
    readonly idKey: string;
    readonly titleKey: string;
    readonly fileNameIdPattern: string;
    /**
     * A-023-2 (023): optional subtask-recognition rule (roster key + anchor/stop regex
     * sources) carried to the 004 document lane verbatim — discovery never interprets
     * it; absent ⇒ the pre-023 single-draft lane is byte-identical for every adapter.
     */
    readonly subtaskRule?: {
      readonly rosterKey: string;
      readonly anchorPattern: string;
      readonly anchorRegionStopPattern: string;
    };
  };
  /**
   * Amended 2026-11-24 by feature 023 (docs/contract-amendments.md, A-023-1): optional
   * file name sought DIRECTLY BENEATH each mission directory as the identity's status
   * event log. Built-in `spec-kitty` ships `"status.events.jsonl"`; absent ⇒ the
   * identity has no status-event source. The file is NOT a task-file pattern: it never
   * joins the candidate union and stays claimed-inert; discovery never reads it (the
   * engine consumes the built-in row value during plan build ONLY — feature contract
   * C6.3). `taskPathPatterns` semantics are UNCHANGED by this member: claims stay
   * broad so artifact files remain claimed by the identity, never `generic`.
   */
  readonly statusEventFileName?: string;
  /** Repo-root-relative POSIX dir patterns; also discovery hints + rank material. */
  readonly baseDirectories: readonly string[];
  /** Declarative markers driving detection (001 R7.2). */
  readonly detection: {
    /** POSIX path startsWith any (segment-bounded "beneath"). */
    readonly pathPrefixes?: readonly string[];
    /** Path substring any (e.g. "openspec/"). */
    readonly pathContains?: readonly string[];
    /** Sibling basename any (e.g. "prd.md"). */
    readonly siblingsAnyOf?: readonly string[];
    /** spec-kit: path AND sibling must match (001 R7.2). */
    readonly requirePathAndSiblings?: boolean;
  };
  readonly featureNameRule: FeatureNameRule;
  /** Regex source (consumed by 004). */
  readonly headingGrammar: string;
  readonly phasePattern?: string;
  readonly summaryPattern?: string;
  readonly rollupPattern?: string;
  /**
   * Checklist-line local-ID span grammar (regex source, `id` named group) — 017 amendment 2.
   * Absent on every pre-017 adapter; consumed by 004 instead of its built-in default.
   */
  readonly checklistIdPattern?: string;
  /** Capability-tag strip grammar for derived titles (regex source) — 017 amendment 2; absent ⇒ no stripping. */
  readonly titleTagPattern?: string;
  /** Default title strip prefixes (FR-007); hook for 005 derivation. */
  readonly titleBehavior?: { readonly stripPrefixes: readonly string[] };
  /** Per-adapter configured sibling doc names (001 R7.5). */
  readonly siblingDocuments: readonly string[];
  /** e.g. ".kiro/hooks/" (001 Glossary Agent_Hooks_Directory). */
  readonly agentHooksDirectory?: string;
  /** Agent-hook template behavior (research R11; consumed by 010). */
  readonly agentHookTemplate?: "kiro-json" | "command-json" | "none";
  /** MUST be empty for "generic" (FR-010: no framework-specific exclusions beyond global summary/rollup defaults). */
  readonly frameworkSpecificExclusions?: readonly string[];
  /**
   * 018 amendment A-018-2 (research R7): when true, `parseTaskFile` composes the stable-seed
   * local-id input as `<task-file basename>\u0000<localTaskId>` so same-feature-name files keep
   * pairwise-distinct identities. Absent/false ⇒ seed inputs byte-identical (SC-005).
   */
  readonly identityFileScope?: boolean;
  /**
   * 031 amendment A-031-3 (contract heading-task-policy.md C2): when true, `parseTaskFile`
   * applies the `headingTaskPolicy` treatment to this adapter's headings — policy
   * `"container"` (default): document-title heading = the file's single rollup draft, other
   * grammar-matching headings = group container drafts; `"structure"`: same single rollup,
   * group headings recorded as `groupHeading` metadata on their section's checkbox drafts.
   * Absent/false ⇒ 0.13.x heading treatment regardless of the policy value (C2.2).
   */
  readonly structuralHeadings?: boolean;

  /** Pure predicate. Returns the best match for this adapter, or null. Deterministic; no I/O (ctx is pre-supplied). */
  detect(candidatePath: string, ctx: DetectionContext): DetectionMatch | null;
  /** Derived feature name from the path alone, or undefined when underivable (never throws). */
  featureName(relPath: string): string | undefined;
}

/** Deterministic detection outcome recorded on every DiscoveredFile (data-model §4). */
export interface DetectionRecord {
  readonly adapterId: string;
  readonly frameworkId: FrameworkIdentity;
  readonly matchedPattern: string;
  readonly via: "explicit" | "path" | "path+siblings" | "siblings" | "fallback";
  /** Adapter ids that matched, sorted alphabetically. */
  readonly candidates: readonly string[];
}

/** The enabled-adapter pool + selection inputs (data-model §4).
 * Selection (`selectAdapter`) and registry construction (`createAdapterRegistry`) are
 * declared in contracts/framework-adapter.md as part of this contract's surface; they are
 * implemented in `./registry.ts` (this file is interface + types ONLY, no behavior). */
export interface AdapterRegistry {
  readonly enabledAdapters: readonly FrameworkAdapter[];
  /** Built-in default ["kiro","open-spec","spec-kit","bmad","spec-superpower","spec-kitty","generic"]; overridable (FR-011). */
  readonly precedence: readonly string[];
  readonly selectionOverride?: FrameworkIdentity | ((fp: string, c: DetectionContext) => FrameworkIdentity | undefined);
  /** Frozen 002 merged config; read-only. */
  readonly config: ResolvedConfig;
}

/**
 * Selection (data-model §4). Rank: (1) longest matchedPattern, (2) index in precedence list,
 * (3) alphabetical. Precedence default = ["kiro","open-spec","spec-kit","bmad","spec-superpower",
 * "spec-kitty","generic"] — the spec's fixed marker precedence, overridable via overrides.precedence.
 * Zero matches → generic (via: "fallback") only while the basename still matches generic's
 * effective patterns; otherwise unclaimed (`null`, A-018-1). overrides.selection short-circuits
 * (via: "explicit").
 */
export declare function selectAdapter(filePath: string, ctx: DetectionContext, registry: AdapterRegistry): DetectionRecord | null;

/**
 * Build the registry from the frozen config + optional programmatic overrides (highest
 * precedence layer, research R7). Adds custom adapters (validated: id + path/base-dir patterns
 * + heading grammar; missing any → CustomAdapterError listing every miss). Applies per-adapter
 * convention overrides (deep-merged, arrays replace).
 */
export declare function createAdapterRegistry(config: ResolvedConfig, overrides?: DiscoveryOverrides): AdapterRegistry;

/** FR-011 minimal custom adapter: at least id, path/base-directory patterns, heading grammar. */
export interface CustomAdapterDescriptor {
  /** Non-empty; not a built-in id (data-model §5) unless `shadowBuiltInId` opts in. */
  readonly id: FrameworkIdentity;
  readonly taskFilePatterns: readonly string[];
  readonly baseDirectories: readonly string[];
  /** Regex source (required minimum; compiled at registration). */
  readonly headingGrammar: string;
  /** Default: derived pathPrefixes from baseDirectories. */
  readonly detection?: FrameworkAdapter["detection"];
  /** Default: { kind: "none" }. */
  readonly featureNameRule?: FeatureNameRule;
  /** Defaults to the global grammar values when absent. */
  readonly phasePattern?: string;
  readonly summaryPattern?: string;
  readonly rollupPattern?: string;
  /** 017 amendment 2 members — carried verbatim onto the custom row when declared. */
  readonly checklistIdPattern?: string;
  readonly titleTagPattern?: string;
  /** A-022-2 (022): document-unit task rule — carried verbatim onto the custom row when declared. */
  readonly documentTaskRule?: FrameworkAdapter["documentTaskRule"];
  /** A-023-1 (023): status-event file name — carried verbatim onto the custom row when declared. */
  readonly statusEventFileName?: string;
  readonly titleBehavior?: { readonly stripPrefixes: readonly string[] };
  /** Defaults to the configured `siblingDocuments` when absent. */
  readonly siblingDocuments?: readonly string[];
  readonly agentHooksDirectory?: string;
  readonly agentHookTemplate?: "kiro-json" | "command-json" | "none";
  /** 031 A-031-3: structural-heading flag — carried verbatim onto the custom row when declared. */
  readonly structuralHeadings?: boolean;
  /** Explicit opt-in to register an id shadowing a built-in (data-model §5); rejected without it. */
  readonly shadowBuiltInId?: boolean;
}

/** FR-011 overridable-convention subset for a known adapter. */
export interface AdapterConventions {
  readonly taskFilePatterns?: readonly string[];
  /** A-022-1 (022): path-scoped candidates; arrays replace wholesale like every list member. */
  readonly taskPathPatterns?: readonly string[];
  /** A-022-2 (022): document-unit task rule; the whole object replaces wholesale (scalars replace). */
  readonly documentTaskRule?: FrameworkAdapter["documentTaskRule"];
  /** A-023-1 (023): status-event file name; scalar replaces wholesale. */
  readonly statusEventFileName?: string;
  readonly baseDirectories?: readonly string[];
  readonly detection?: Partial<FrameworkAdapter["detection"]>;
  readonly headingGrammar?: string;
  readonly phasePattern?: string;
  readonly summaryPattern?: string;
  readonly rollupPattern?: string;
  /** 017 amendment 2 — programmatic override of the two new grammar members (C5.1). */
  readonly checklistIdPattern?: string;
  readonly titleTagPattern?: string;
  readonly titleBehavior?: { readonly stripPrefixes: readonly string[] };
  readonly siblingDocuments?: readonly string[];
  readonly featureNameRule?: FeatureNameRule;
  readonly agentHooksDirectory?: string;
  readonly agentHookTemplate?: "kiro-json" | "command-json" | "none";
  /** 018 A-018-2: per-adapter file-scoped identity toggle (see `FrameworkAdapter.identityFileScope`). */
  readonly identityFileScope?: boolean;
  /** 031 A-031-3: structural-heading flag (see `FrameworkAdapter.structuralHeadings`). */
  readonly structuralHeadings?: boolean;
  /** Programmatic Feature_Name extraction override (research R9); beats `featureNameRule`. */
  readonly featureName?: (relPath: string) => string | undefined;
}

/** Programmatic override layer (highest precedence, research R7). */
export interface DiscoveryOverrides {
  readonly selection?: FrameworkIdentity | ((fp: string, c: DetectionContext) => FrameworkIdentity | undefined);
  /** Override adapter precedence (FR-011). */
  readonly precedence?: readonly string[];
  /** Per-known-adapter convention overrides (deep-merged; arrays replace wholesale). */
  readonly adapters?: Readonly<Record<string, AdapterConventions>>;
  /** FR-011 custom adapters. */
  readonly customAdapters?: readonly CustomAdapterDescriptor[];
}

/** Thrown when a custom adapter descriptor is incomplete (002 fail-fast-and-complete precedent). */
export class CustomAdapterError extends Error {
  override readonly name = "CustomAdapterError";
  readonly adapterId: string;
  /** Every missing required part at once, e.g. ["taskFilePatterns","headingGrammar"]. */
  readonly missing: readonly string[];

  constructor(adapterId: string, missing: readonly string[]) {
    super(
      missing.length > 0
        ? `custom adapter '${adapterId || "(missing id)"}' is not valid — missing/invalid required part(s): ${missing.join(", ")}`
        : `custom adapter '${adapterId}' conflicts with the enabled adapter registry`,
    );
    this.adapterId = adapterId;
    this.missing = missing;
  }
}

/** Thrown when `overrides.selection` (or the generic fallback) names an id outside the enabled pool. */
export class SelectionOverrideError extends Error {
  override readonly name = "SelectionOverrideError";
  readonly requestedId: string;

  constructor(requestedId: string, detail: string) {
    super(`framework selection '${requestedId}' is not selectable: ${detail}`);
    this.requestedId = requestedId;
  }
}

/**
 * Convenience: build the frozen 002 FrameworkMetadata field set from a discovered file
 * (FR-009 input; 008 persists it). For built-in adapters the result is exactly assignable to
 * FrameworkMetadata; custom-adapter ids pass through as strings at runtime (payload JSON is
 * type-independent) — the type-level union widening is the amendment candidate of research R5.
 */
export declare function frameworkMetadataFragment(
  f: DiscoveredFile,
): Omit<FrameworkMetadata, "frameworkId"> & { frameworkId: FrameworkIdentity };
