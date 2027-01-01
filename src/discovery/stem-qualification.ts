/**
 * 038 (feature 038, contract superpowers-archive-root.md C1/C4; data-model §2/§4) —
 * internal helpers for the `spec-superpower` archive root:
 *
 *  - archive-claim partition: which claimed files the `archivedPlansPolicy` governs;
 *  - same-stem qualification: when one task-file basename is claimed under MORE THAN ONE
 *    recognized root in the same run, all files but the FIRST (ascending repository-path
 *    order) receive a file-scoped qualifier — the claiming base directory — so their
 *    seed inputs and derived titles stay pairwise-distinct while no document is dropped
 *    and a bare single-occurrence stem keeps its directory-independent identity
 *    (move-stability, C3).
 *
 * Pure and deterministic: every output is a byte function of the claimed set. Not part
 * of the published `task-linear-sync/discovery` surface (003 surface freeze) — an
 * internal discovery lane consumed by `discoverTaskFiles` (and unit tests).
 */
import { isBeneathDirectory } from "./conventions.js";
import type { DiscoveredFile } from "./types.js";

/** The identity whose archive root the policy governs (038 C2.1). */
export const SPEC_SUPERPOWER_ID = "spec-superpower";

/** The archive root completed plans move into (data-model §2). */
export const SPEC_SUPERPOWER_ARCHIVE_ROOT = "docs/archive/plans/";

/** True iff this claimed file is a `spec-superpower` claim beneath the ARCHIVE root —
 * the only claim class `archivedPlansPolicy` governs (contract archived-plans-policy.md C2). */
export function isArchivedSuperpowersClaim(file: Pick<DiscoveredFile, "adapterId" | "filePath">): boolean {
  return file.adapterId === SPEC_SUPERPOWER_ID && isBeneathDirectory(file.filePath, SPEC_SUPERPOWER_ARCHIVE_ROOT);
}

/**
 * Partition claimed files under `archivedPlansPolicy: "exclude"`: archive-root claims are
 * removed BEFORE any read; everything else is kept untouched. Returns the kept files plus
 * the excluded paths (repository-relative, ascending byte order — the caller's input is
 * already sorted). Nothing excluded ⇒ `excluded` is EMPTY (the caller omits the field:
 * absence means absence, never an empty observation).
 */
export function partitionArchiveClaims(files: readonly DiscoveredFile[]): {
  readonly kept: DiscoveredFile[];
  readonly excluded: string[];
} {
  const kept: DiscoveredFile[] = [];
  const excluded: string[] = [];
  for (const file of files) {
    if (isArchivedSuperpowersClaim(file)) excluded.push(file.filePath);
    else kept.push(file);
  }
  excluded.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  return { kept, excluded };
}

/**
 * Same-stem qualification (contract C4): bucket `spec-superpower` claims by task-file
 * BUCKET KEY = basename; order each bucket ascending byte-wise on the repository path;
 * every file after the first gains `identityQualifier` = the claiming base directory
 * (its `detection.matchedPattern` with the trailing slash trimmed — e.g.
 * `docs/superpower…/plans`), consumed by the parse seed lane and the engine title lane.
 * Single-occurrence stems (and every non-superpowers claim) are returned untouched, byte
 * identical — the SC-005 guarantee.
 *
 * `superpowerRoots` are the identity's effective base directories (override-aware): a
 * file qualifies only beneath one of them; the FIRST matching root (list order) is the
 * claiming directory.
 */
export function applySameStemQualifiers(
  files: readonly DiscoveredFile[],
  superpowerRoots: readonly string[],
): DiscoveredFile[] {
  const buckets = new Map<string, DiscoveredFile[]>();
  for (const file of files) {
    if (file.adapterId !== SPEC_SUPERPOWER_ID) continue;
    if (!superpowerRoots.some((root) => isBeneathDirectory(file.filePath, root))) continue;
    const basename = file.filePath.slice(file.filePath.lastIndexOf("/") + 1);
    const bucket = buckets.get(basename);
    if (bucket === undefined) buckets.set(basename, [file]);
    else bucket.push(file);
  }
  const qualifiers = new Map<string, string>();
  for (const bucket of buckets.values()) {
    if (bucket.length < 2) continue;
    const ordered = [...bucket].sort((a, b) => (a.filePath < b.filePath ? -1 : a.filePath > b.filePath ? 1 : 0));
    for (const file of ordered.slice(1)) {
      const root = superpowerRoots.find((candidate) => isBeneathDirectory(file.filePath, candidate));
      if (root === undefined) continue;
      qualifiers.set(file.filePath, root.replace(/\/+$/, ""));
    }
  }
  if (qualifiers.size === 0) return [...files];
  return files.map((file) => {
    const qualifier = qualifiers.get(file.filePath);
    return qualifier === undefined ? file : { ...file, identityQualifier: qualifier };
  });
}
