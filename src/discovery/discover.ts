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
import { lstat } from "node:fs/promises";
import { join } from "node:path";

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
  BmadDiscoveryEvidence,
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
 *
 * 039 (contract bmad-output-layout.md C4.3/C5): when `recordBmadTemplateSkip` is supplied,
 * the bmad-anchored `**` template entries are evaluated FIRST and their hits recorded as
 * evidence — otherwise the shipped bare `templates` NAME matcher (open-spec row) would
 * short-circuit the walk's `.some()` evaluation and the bmad sighting would be lost.
 * Reordering changes no skip DECISION (any matcher firing skips the directory), so every
 * traversal output stays byte-identical; without the callback the order is the prior one.
 */
function skipDirectoryMatchers(
  registry: AdapterRegistry,
  recordBmadTemplateSkip?: (dirPath: string) => void,
): ((dirPath: string, dirName: string) => boolean)[] {
  const exclusions = new Set<string>();
  for (const adapter of registry.enabledAdapters) {
    for (const entry of adapter.frameworkSpecificExclusions ?? []) exclusions.add(entry);
  }
  const bmadTemplateEntries: string[] = [];
  if (recordBmadTemplateSkip !== undefined) {
    for (const entry of exclusions) {
      if (entry.includes("**") && BMAD_TEMPLATE_ENTRY_ROOTS.some((root) => entry.startsWith(root))) {
        bmadTemplateEntries.push(entry);
      }
    }
  }
  const matchers: ((dirPath: string, dirName: string) => boolean)[] = [];
  for (const entry of bmadTemplateEntries) {
    const matches = skipByExclusion(entry);
    matchers.push((dirPath, dirName) => {
      const hit = matches(dirPath, dirName);
      if (hit) recordBmadTemplateSkip?.(dirPath);
      return hit;
    });
  }
  matchers.push(...registry.config.skipDirectories.map((entry) => skipByExclusion(entry)));
  for (const entry of exclusions) {
    if (bmadTemplateEntries.includes(entry)) continue;
    matchers.push(skipByExclusion(entry));
  }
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

/**
 * 039 (evidence recording ONLY — never a skip-decision input): the bmad roots whose
 * `**` template exclusions record a sighting when they fire during traversal.
 */
const BMAD_TEMPLATE_ENTRY_ROOTS = ["bmad/", "bmad-method/", "_bmad-output/"];

/** 039 DM4 — BMAD marker folders probed (lstat, never followed) at the repo root. */
const BMAD_MARKER_DIRS = ["_bmad", "_bmad-output", "bmad"];

/**
 * 039 C4.1 (contract bmad-output-layout.md; data-model DM3) — bmad folder precedence:
 * a folder's checkbox task LIST (`tasks.md`-class basename, i.e. matching the adapter's
 * `taskFilePatterns`) supersedes the STORY documents claiming the same
 * (base directory, Feature_Name) — the stories lose their task-document status and ride
 * the winning list document's `siblingDocuments` evidence lane. Purely content-derived:
 * deleting the list file re-binds the stories on the next discovery (DM3.4), no flag.
 * Scoped to `adapterId === "bmad"` — every other adapter's discovery output is untouched.
 */
function applyBmadFolderPrecedence(files: DiscoveredFile[], registry: AdapterRegistry): void {
  const bmad = registry.enabledAdapters.find((adapter) => adapter.id === "bmad");
  if (bmad === undefined) return;
  const listMatchers = bmad.taskFilePatterns.map(compileNamePattern);
  interface Folder {
    readonly lists: DiscoveredFile[];
    readonly stories: DiscoveredFile[];
  }
  const folders = new Map<string, Folder>();
  for (const file of files) {
    if (file.adapterId !== "bmad") continue;
    const baseRoot = bmad.baseDirectories.find((base) => file.filePath.startsWith(base)) ?? "";
    const key = `${baseRoot}\u0000${file.featureName ?? ""}`;
    const name = file.filePath.slice(file.filePath.lastIndexOf("/") + 1);
    const bucket = folders.get(key) ?? { lists: [], stories: [] };
    (listMatchers.some((matches) => matches(name)) ? bucket.lists : bucket.stories).push(file);
    folders.set(key, bucket);
  }
  const demoted = new Set<DiscoveredFile>();
  const rewritten = new Map<DiscoveredFile, DiscoveredFile>();
  for (const folder of folders.values()) {
    if (folder.lists.length === 0 || folder.stories.length === 0) continue;
    const storyPaths = [...new Set(folder.stories.map((story) => story.filePath))].sort(
      (a, b) => (a < b ? -1 : a > b ? 1 : 0),
    );
    for (const story of folder.stories) demoted.add(story);
    for (const list of folder.lists) {
      const merged = [...new Set([...list.siblingDocuments, ...storyPaths])];
      rewritten.set(list, { ...list, siblingDocuments: merged });
    }
  }
  if (demoted.size === 0) return;
  const next = files.filter((file) => !demoted.has(file)).map((file) => rewritten.get(file) ?? file);
  files.length = 0;
  files.push(...next);
}

/** THE discovery entry point. Read-only: zero writes, zero tracker calls. */
export async function discoverTaskFiles(options: DiscoverOptions): Promise<DiscoveryResult> {
  // Pre-flight first: invalid roots throw BEFORE any traversal or file read (FR-002).
  const root = await canonicalizeRepositoryRoot(options.repositoryRoot);
  const registry = createAdapterRegistry(options.config, options.overrides); // validation errors precede I/O

  // 039 DM4 — evidence collection is active only while the bmad adapter is in the pool;
  // template-exclusion sightings are recorded DURING the single traversal (zero extra
  // directory reads) and marker folders are lstat-probed at the root (contents never read).
  const bmadEnabled = registry.enabledAdapters.some((adapter) => adapter.id === "bmad");
  const artifactsSeen: string[] = [];

  const walk = await traverseRepository({
    root,
    taskFileMatchers: taskFileMatchers(registry),
    skipDirectoryMatchers: skipDirectoryMatchers(registry, bmadEnabled ? (dirPath) => artifactsSeen.push(dirPath) : undefined),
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

  // 039 C4.1 — folder precedence runs AFTER selection, bmad rows only.
  applyBmadFolderPrecedence(files, registry);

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

  // 039 DM4 — assemble the (absent-when-nothing-was-seen) evidence record over the
  // SURVIVING claims. Claimed bmad document paths join `artifactsSeen` (honest by
  // construction: the declared-zero projection fires only when zero bmad task documents
  // BIND, at which point every claimed path yielded zero task records — the engine owns
  // that gate). Archive partitioning and stem qualification never touch bmad rows.
  let bmadEvidence: BmadDiscoveryEvidence | undefined;
  if (bmadEnabled) {
    const markersSeen: string[] = [];
    for (const marker of BMAD_MARKER_DIRS) {
      try {
        if ((await lstat(join(root, marker))).isDirectory()) markersSeen.push(`${marker}/`);
      } catch {
        /* absent — nothing sighted */
      }
    }
    for (const file of resultFiles) if (file.adapterId === "bmad") artifactsSeen.push(file.filePath);
    const sortedUnique = (paths: readonly string[]): string[] =>
      [...new Set(paths)].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    if (markersSeen.length > 0 || artifactsSeen.length > 0) {
      bmadEvidence = { markersSeen: sortedUnique(markersSeen), artifactsSeen: sortedUnique(artifactsSeen) };
    }
  }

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
    // 039 C5 — ABSENT (never empty) when no BMAD evidence exists upstream.
    ...(bmadEvidence === undefined ? {} : { bmadEvidence }),
    ...(excludedArchivedPlans === undefined ? {} : { excludedArchivedPlans }),
  };
}
