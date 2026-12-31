/**
 * Task parsing & in-place line rendering — public surface for `task-linear-sync/parsing`.
 *
 * Wave-2 feature 004: pure functions over file content + the consumer-owned adapter
 * interface (002 data-model § 3 subset). ZERO I/O by construction (constitution I):
 * parsing takes content strings in; rendering returns rewritten content strings out.
 * The gated engine (008) is the only writer.
 *
 * The export surface is snapshot-gated by tests/contract/parsing-surface.test.ts;
 * the import boundary by tests/contract/parsing-purity.test.ts.
 */

// ── Adapter-consumption boundary (research R1; contracts/adapter-consumption.md) ──
export type { TaskFileAdapter } from "./adapter.js";

// ── Content model (research R4): shared by parsing AND rendering ──────────────────
export type { ContentLine } from "./content.js";
export { splitLines, lineIsFenced } from "./content.js";

// ── Stable_UUID computation (002 R11: "004 computes, 002 freezes") ─────────────────
export { deriveStableUuid } from "./identity.js";

// ── Conflict-marker detection + renderer freeze set (research R7) ──────────────────
export type { ConflictBlock } from "./conflict.js";
export { scanConflictBlocks, blocksIntersecting, frozenLineSet } from "./conflict.js";

// ── Extraction orchestrator (US1: FR-001…FR-010) ──────────────────────────────────
export type { ExclusionRecord } from "./extract.js";
export type { ParseWarning } from "./warnings.js";
export type { ParseResult } from "./taskfile.js";
export { parseTaskFile, rollupTitleQualifiers } from "./taskfile.js";

// ── Task-depth fold (020): typed lane-entry refusal for `maxTaskIssueDepth` (C6/C10) ─
export { TaskDepthConfigError } from "./depth.js";

// ── Completion derivation (034, A-034-0): THE single recognition home (FR-024) ──────
// The marker grammar constant is shared with `src/titles/decorate.ts` (one grammar, no
// drift seam); the status-line grammar/normalization/classifier are exported for
// verification and for the config load pass (words-key normalization).
export type { CompletionFacts } from "./completion.js";
export {
  TRAILING_MARKER_RE,
  matchesTrailingMarker,
  matchStatusLine,
  normalizeStatusValue,
  classifyStatusValue,
} from "./completion.js";

// ── Title cleaning + in-place line rendering (US2: FR-011…FR-013) ─────────────────
export type { CleanTitleOptions } from "./title.js";
export { cleanTitle } from "./title.js";
export type {
  LineAssignment,
  LineRenderFailureReason,
  RenderOptions,
  RenderedLineChange,
  RenderResult,
} from "./render.js";
export { LineRenderError, renderTaskLines } from "./render.js";
