/**
 * Completion derivation (feature 034; contracts/completion-derivation.md; amendment
 * A-034-0). THE single home of completion/status RECOGNITION (FR-024, research R13):
 * the C1 marker grammar, the C2 folded-criteria conjunction, and the C3 status-line
 * recognizer run here, in the framework-blind parse core, over the FINAL parsed spans
 * of EVERY adapter's tasks (bmad, spec-kit, open-spec, kiro, spec-superpower,
 * spec-kitty, generic) — adapters supply extraction grammar only and never recognize,
 * classify, or resolve status.
 *
 * Records FACTS only — `completionSignal` / `statusValue` / `statusDefaultClass`
 * (completion-derivation.md C4.1). This module NEVER reads the team's `statusMapping`
 * configuration (C4.3: purity + framework neutrality — the same parse serves every
 * team); the engine resolves targets through `resolveCompletionTarget`
 * (src/engine/completion.ts, contracts/derived-completion-state-ops.md C1). Pure:
 * zero I/O, zero clock, zero tracker input (constitution IV).
 */
import type { TaskBodyExtent, StatusClass } from "../domain/task.js";
import { DEFAULT_STATUS_WORD_CLASS } from "../config/defaults.js";
import type { ContentLine } from "./content.js";
import type { TaskDraft } from "./extract.js";

// ── C1 — trailing-marker grammar ──────────────────────────────────────────────

/**
 * C1.1 — the trailing completion marker: a SINGLE trailing U+2705 preceded by
 * whitespace, over the right-trimmed parsed title span. THE grammar constant shared
 * with `src/titles/decorate.ts` (title-marker-presentation.md C1.2 — "one grammar, no
 * drift seam": the signal and the presentation strip cannot disagree). C1.2 non-firing
 * forms fall out of the grammar: variant glyphs (`✔`, `✔️`, `✓`, `☑`) are not U+2705,
 * mid-title/leading markers are not trailing, a title of exactly `✅` lacks the
 * separating whitespace, and `a ✅ ✅` matches once, consuming the last token.
 */
export const TRAILING_MARKER_RE = /[ \t]✅$/u;

/** True iff `title` ends with the C1.1 trailing-marker token. */
export function matchesTrailingMarker(title: string): boolean {
  return TRAILING_MARKER_RE.test(title);
}

// ── C3.1/C3.2 — status-line grammar and value normalization ──────────────────

/**
 * C3.1 — a body line is a STATUS LINE when, after optional leading whitespace, it
 * matches case-insensitively: optional list bullet (`-`/`*`/`+`), optional emphasis
 * markers (`**`/`__`) around the label, the label `Status`, optional closing emphasis,
 * `:`, then a non-empty VALUE to end of line. `- Status: ✅ Complete`,
 * `- **Status:** ✅ Complete`, and `**Status**: Done` match; `Some note about status:
 * fine` does NOT (the label must start the line). The closing emphasis may sit either
 * side of the colon (`**Status**:` and `**Status:**` both decorate the LABEL); an
 * UNOPENED emphasis run is never consumed — it belongs to the VALUE.
 */
const STATUS_LABEL_RE = /^[ \t]*(?:[-*+][ \t]+)?(?:(\*\*|__)[ \t]*)?Status(?:[ \t]*(\*\*|__))?[ \t]*:/iu;

/** The raw VALUE text of a status line when `text` is one, else undefined. */
export function matchStatusLine(text: string): string | undefined {
  const m = STATUS_LABEL_RE.exec(text);
  if (m === null) return undefined;
  const opened = m[1];
  const closedBeforeColon = m[2];
  let rest = text.slice(m[0].length);
  if (opened !== undefined && closedBeforeColon === undefined) {
    // `**Status:** value` — the opening marker's closing partner trails the colon.
    const trailing = new RegExp(`^[ \\t]*[${opened[0]}]{2}`, "u"); // "**" or "__" (class form — `u`-safe)
    const close = trailing.exec(rest);
    if (close !== null) rest = rest.slice(close[0].length);
  }
  rest = rest.replace(/^[ \t]+/u, "").replace(/[ \t]+$/u, "");
  return rest === "" ? undefined : rest; // a non-empty VALUE is part of the grammar
}

/**
 * C3.2 — value normalization: strip emoji and emphasis characters, trim, collapse
 * internal whitespace, strip trailing punctuation, case-fold ⇒ the NORMALIZED VALUE.
 * Shared by the parsing record (`Task.statusValue`) and the config load pass
 * (normalizing `statusMapping.words` keys, data-model.md §8) so word-key comparison is
 * normalization-insensitive on both sides.
 */
export function normalizeStatusValue(raw: string): string {
  let s = raw.replace(/\p{Extended_Pictographic}/gu, " "); // includes U+2705
  s = s.replace(/[\u{FE00}-\u{FE0F}\u{200D}\u{20E3}]/gu, " "); // variation selectors, ZWJ, keycaps
  s = s.replace(/[*_]+/gu, ""); // emphasis characters
  s = s.replace(/\s+/gu, " ").trim();
  s = s.replace(/[\p{P}\p{S}\s]+$/u, ""); // trailing punctuation/symbols
  return s.toLowerCase().trim();
}

/**
 * C3.3 — built-in default-class classification over the recognized value. `done`
 * claims any value CONTAINING U+2705 (checked on the raw matched value — the normalized
 * value has lost the emoji); otherwise the R12 wordlist decides over the NORMALIZED
 * value (parsing data imported from `src/config/defaults.ts`, never a config read).
 * No match ⇒ `undefined`: the value may still resolve through the team's CONFIGURED
 * vocabulary engine-side; only a miss in BOTH vocabularies is final-unrecognized.
 */
export function classifyStatusValue(rawValue: string, normalized: string): StatusClass | undefined {
  if (rawValue.includes("✅")) return "done";
  if (normalized === "") return undefined;
  return Object.hasOwn(DEFAULT_STATUS_WORD_CLASS, normalized)
    ? DEFAULT_STATUS_WORD_CLASS[normalized]
    : undefined;
}

// ── C1/C2/C3 combined pass — the facts a parse records per task ──────────────

/** The additive A-034-0 facts one surviving heading/checklist task carries. */
export interface CompletionFacts {
  readonly completionSignal?: "marker" | "criteria";
  readonly statusValue?: string;
  readonly statusDefaultClass?: StatusClass;
}

export interface CompletionPassInput {
  /** The file's terminator-preserving line model. */
  readonly lines: readonly ContentLine[];
  /** Conflict-block interior lines (frozen spans are never signal sources). */
  readonly frozen: ReadonlySet<number>;
  /** Surviving drafts (post 020 fold), ascending line order. */
  readonly surviving: readonly TaskDraft[];
  /** Drafts folded away by the depth cap — their checkbox lines attribute upward. */
  readonly folded: readonly TaskDraft[];
  /** Extents keyed by draft line number (data-model §7 body regions). */
  readonly extents: ReadonlyMap<number, TaskBodyExtent>;
}

/**
 * The single pass producing every A-034-0 fact, keyed by the OWNING draft's line
 * number. Attribution (data-model.md §7): a folded checkbox line belongs to its
 * NEAREST SURVIVING ANCESTOR (walking through folded parents — C2.1/C2.4); a body
 * line belongs to the deepest surviving task whose extent contains it (innermost-owner
 * attribution, C3 Given). `document`-kind tasks never reach this module (their lane
 * is the document pipeline — C3.5, 023 C6 lane authority).
 */
export function deriveCompletionFacts(input: CompletionPassInput): Map<number, CompletionFacts> {
  const { lines, frozen, surviving, folded, extents } = input;
  const out = new Map<number, CompletionFacts>();
  const survivingLines = new Set(surviving.map((d) => d.lineNumber));

  // C2 — criteria tally per nearest surviving HEADING ancestor: |S| ≥ 1 and every
  // line checked ⇒ criteria signal; any unchecked line silences it (C2.2); no folded
  // lines at all ⇒ NO signal, never vacuous "all checked" (C2.3). Folded drafts are
  // always checklist drafts (depth-1 headings never fold), matched with the
  // `flatChecklistMarkers` grammar upstream — fence interiors produced no draft.
  const criteria = new Map<number, { count: number; allChecked: boolean }>();
  for (const draft of folded) {
    let cursor: TaskDraft | null = draft.parent;
    while (cursor !== null && !survivingLines.has(cursor.lineNumber)) cursor = cursor.parent;
    if (cursor === null || cursor.kind !== "heading") continue; // C2 applies to heading tasks; surviving children are assessed per child, never against the parent (C2.4)
    const tally = criteria.get(cursor.lineNumber) ?? { count: 0, allChecked: true };
    tally.count += 1;
    if (draft.checked !== true) tally.allChecked = false;
    criteria.set(cursor.lineNumber, tally);
  }

  // Innermost-owner attribution: ownership over [lineNumber .. extent.endLine],
  // assigned in ascending draft order so a deeper child's span overwrites its
  // parent's within the overlap.
  const ownerAt = new Map<number, number>();
  for (const draft of surviving) {
    const extent = extents.get(draft.lineNumber);
    if (extent === undefined) continue;
    for (let n = Math.max(1, draft.lineNumber); n <= extent.endLine; n++) ownerAt.set(n, draft.lineNumber);
  }

  for (const draft of surviving) {
    if (draft.kind === "document") continue; // C3.5 / C5 — lane-event log is the SOLE authority
    let completionSignal: "marker" | "criteria" | undefined;
    // C1 + C1.4 tie-break (marker beats criteria when both fire); C1.3: heading kind only.
    const markerFired = draft.kind === "heading" && matchesTrailingMarker(draft.title);
    const tally = criteria.get(draft.lineNumber);
    const criteriaFired = draft.kind === "heading" && tally !== undefined && tally.count >= 1 && tally.allChecked;
    if (markerFired) completionSignal = "marker";
    else if (criteriaFired) completionSignal = "criteria";

    // C3 — first status line in the task's own body region B (lines after the task's
    // own line within its extent), excluding fence interiors, frozen interiors, and
    // lines owned by a deeper surviving task.
    const extent = extents.get(draft.lineNumber);
    let statusValue: string | undefined;
    let statusDefaultClass: StatusClass | undefined;
    if (extent !== undefined) {
      for (let n = draft.lineNumber + 1; n <= extent.endLine; n++) {
        const line = lines[n - 1];
        if (line === undefined || line.inFence || frozen.has(n)) continue;
        if (ownerAt.get(n) !== draft.lineNumber) continue; // deeper task owns the line
        const raw = matchStatusLine(line.text);
        if (raw === undefined) continue;
        statusValue = normalizeStatusValue(raw); // only the FIRST status line decides (C3.1)
        statusDefaultClass = classifyStatusValue(raw, statusValue);
        break;
      }
    }

    if (completionSignal === undefined && statusValue === undefined) continue; // no facts ⇒ byte-stable absence (C4.1)
    out.set(draft.lineNumber, {
      ...(completionSignal !== undefined ? { completionSignal } : {}),
      ...(statusValue !== undefined ? { statusValue } : {}),
      ...(statusDefaultClass !== undefined ? { statusDefaultClass } : {}),
    });
  }
  return out;
}
