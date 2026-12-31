/**
 * THE discovery entry point (contracts/discovery-api.md; research D1/D3/D4) — read-only
 * orchestration: root pre-flight (FR-002, zero reads on abort) → registry construction
 * (custom-adapter validation happens before any I/O) → single escape-guarded traversal
 * (FR-003) → per-candidate selection + feature name + sibling association (FR-005/FR-009,
 * one shared lstat-filtered listing per directory, research R9) → file-based git context
 * (FR-006) → deterministically ordered result (FR-004/SC-002).
 *
 * Zero writes, zero tracker calls, zero state-directory involvement (Principle I).
 */
import { compileNamePattern, compilePathPattern } from "./patterns.js";
import { canonicalizeRepositoryRoot } from "./root.js";
import { discoverGitContext } from "./git.js";
import { createAdapterRegistry, selectAdapter } from "./registry.js";
import { applySameStemQualifiers, partitionArchiveClaims, SPEC_SUPERPOWER_ID } from "./stem-qualification.js";
import { skipByExclusion, traverseRepository, type WalkCandidate } from "./traverse.js";
import type {
  AdapterRegistry,
  DetectionContext,
} from "./adapter.js";
import type {
  DiscoveredFile,
  DiscoverOptions,
  DiscoveryDiagnostic,
  DiscoveryResult,
  GitContext,
} from "./types.js";

/**
 * Union of the enabled pool's effective task-file matchers: basename globs
 * (`taskFilePatterns`, research R2) and — A-022-1 (022, C1.1) — path-scoped globs
 * (`taskPathPatterns`) over the full root-relative POSIX path, joined ALONGSIDE the
 * basename matchers without widening them (FR-013: other identities' candidate sets
 * unchanged; non-`.md` files stay outside the candidates because no pattern names them).
 */
function taskFileMatchers(registry: AdapterRegistry): ((name: string, relPath: string) => boolean)[] {
  const uniqueNames = new Set<string>();
  const uniquePaths = new Set<string>();
  for (const adapter of registry.enabledAdapters) {
    for (const pattern of adapter.taskFilePatterns) uniqueNames.add(pattern);
    for (const pattern of adapter.taskPathPatterns ?? []) uniquePaths.add(pattern);
  }
  // The traversal calls every matcher `(name, relPath)`: basename matchers consume the
  // first argument, path matchers the SECOND — `compilePathPattern` yields a one-argument
  // `(relPath)` predicate, so it joins the union behind an argument-adapting lambda.
  return [
    ...[...uniqueNames].map(compileNamePattern),
    ...[...uniquePaths].map((pattern) => {
      const matchesPath = compilePathPattern(pattern);
      return (_name: string, relPath: string): boolean => matchesPath(relPath);
    }),
  ];
}

/**
 * Skip set: configured `skipDirectories` names (frozen 002 defaults) at any depth, plus
 * the enabled pool's framework-specific exclusions (empty for `generic`, FR-010).
 */
function skipDirectoryMatchers(registry: AdapterRegistry): ((dirPath: string, dirName: string) => boolean)[] {
  const matchers = registry.config.skipDirectories.map((entry) => skipByExclusion(entry));
  const exclusions = new Set<string>();
  for (const adapter of registry.enabledAdapters) {
    for (const entry of adapter.frameworkSpecificExclusions ?? []) exclusions.add(entry);
  }
  for (const entry of exclusions) matchers.push(skipByExclusion(entry));
  return matchers;
}

/** Existing configured sibling docs in the candidate's directory, in list order (FR-005).
 * The task file's OWN basename is excluded (open-spec lists `tasks.md` as a sibling doc). */
function siblingDocumentsFor(
  dir: string,
  fileName: string,
  listing: readonly string[],
  siblingDocuments: readonly string[],
): string[] {
  const present = new Set(listing);
  return siblingDocuments
    .filter((name) => name !== fileName && present.has(name))
    .map((name) => (dir === "" ? name : `${dir}/${name}`));
}

/** Fixed key insertion order keeps the serialized result byte-identical across runs.
 * Returns `null` for unclaimed candidates (A-018-1): discovery omits them, no diagnostic. */
function toDiscoveredFile(candidate: WalkCandidate, registry: AdapterRegistry, ctx: DetectionContext): DiscoveredFile | null {
  const detection = selectAdapter(candidate.filePath, ctx, registry);
  if (detection === null) return null; // A-018-1 — basename matched no enabled rule
  const adapter = registry.enabledAdapters.find((candidateAdapter) => candidateAdapter.id === detection.adapterId);
  const featureName = adapter?.featureName(candidate.filePath);
  const siblingDocuments =
    adapter === undefined
      ? []
      : siblingDocumentsFor(
          candidate.dir,
          candidate.filePath.slice(candidate.filePath.lastIndexOf("/") + 1),
          ctx.siblingFileNames,
          adapter.siblingDocuments,
        );
  return {
    filePath: candidate.filePath,
    frameworkId: detection.frameworkId,
    adapterId: detection.adapterId,
    ...(featureName === undefined ? {} : { featureName }),
    siblingDocuments,
    detection,
  };
}

/** THE discovery entry point. Read-only: zero writes, zero tracker calls. */
export async function discoverTaskFiles(options: DiscoverOptions): Promise<DiscoveryResult> {
  // Pre-flight first: invalid roots throw BEFORE any traversal or file read (FR-002).
  const root = await canonicalizeRepositoryRoot(options.repositoryRoot);
  const registry = createAdapterRegistry(options.config, options.overrides); // validation errors precede I/O

  const walk = await traverseRepository({
    root,
    taskFileMatchers: taskFileMatchers(registry),
    skipDirectoryMatchers: skipDirectoryMatchers(registry),
    ...(options.openCountingProbe === undefined ? {} : { observe: options.openCountingProbe }),
  });

  const files: DiscoveredFile[] = [];
  for (const candidate of walk.candidates) {
    const ctx: DetectionContext = {
      repoRelativePosixPath: candidate.filePath,
      siblingFileNames: walk.regularFileNames.get(candidate.dir) ?? [],
      specsBaseDirectories: registry.config.specsBaseDirectories,
    };
    const discovered = toDiscoveredFile(candidate, registry, ctx);
    if (discovered !== null) files.push(discovered);
  }
  files.sort((a, b) => (a.filePath < b.filePath ? -1 : a.filePath > b.filePath ? 1 : 0));

  // 038 (contract archived-plans-policy.md C2 / superpowers-archive-root.md C4): the
  // archive-policy partition runs AFTER claim and BEFORE any file read (read posture and
  // determinism preserved) — under `"exclude"` the archive-root claims are removed and
  // declared (ascending, repository-relative); `"include"` (default) changes nothing.
  // Then same-stem qualification spans the SURVIVING claims: an excluded archive copy
  // never forces a live document off its bare stem identity.
  let resultFiles = files;
  let excludedArchivedPlans: readonly string[] | undefined;
  if (registry.config.archivedPlansPolicy === "exclude") {
    const partition = partitionArchiveClaims(resultFiles);
    resultFiles = partition.kept;
    if (partition.excluded.length > 0) excludedArchivedPlans = partition.excluded;
  }
  const superpowerAdapter = registry.enabledAdapters.find((adapter) => adapter.id === SPEC_SUPERPOWER_ID);
  resultFiles = applySameStemQualifiers(resultFiles, superpowerAdapter?.baseDirectories ?? []);

  const diagnostics: DiscoveryDiagnostic[] = [...walk.diagnostics];
  let git: GitContext | undefined;
  if (options.gitContext !== false) {
    // Never throws for availability reasons (FR-006); problems land in `diagnostics`.
    git = await discoverGitContext(root, options.openCountingProbe, diagnostics);
  }
  diagnostics.sort(
    (a, b) =>
      (a.path < b.path ? -1 : a.path > b.path ? 1 : 0) ||
      (a.condition < b.condition ? -1 : a.condition > b.condition ? 1 : 0),
  );

  return {
    root,
    files: resultFiles,
    refusals: walk.refusals,
    diagnostics,
    ...(git === undefined ? {} : { git }),
    ...(excludedArchivedPlans === undefined ? {} : { excludedArchivedPlans }),
  };
}
