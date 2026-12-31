/**
 * `decorateFeaturePrefix` — the built-in, default-on, preset-overridable `<Feature_Name>: `
 * decoration applied after every derivation path (research R4; 001 R6.8–R6.11;
 * FR-004/FR-005; 026 contract issue-title-preset.md: `issueTitlePreset` gates WHETHER the
 * decoration is composed, this primitive remains byte-identical in HOW).
 * Detect-then-maybe-prepend on the EXACT prefix is what makes repeated derivations
 * byte-for-byte identical; a fuzzy match is forbidden (it could mangle a legitimately
 * different title — R4 alternatives).
 */
import type { IssueTitlePreset } from "./types.js";
import type { Task } from "../domain/task.js";
import { TRAILING_MARKER_RE } from "../parsing/completion.js";

/**
 * When `featureName` is present: if `baseTitle` already begins with the exact
 * `"<featureName>: "` prefix it is returned unchanged, else the prefix is prepended ONCE.
 * An absent or empty `featureName` adds no prefix (FR-005 / 001 R6.11).
 */
export function decorateFeaturePrefix(baseTitle: string, featureName: string | undefined): string {
  if (featureName === undefined || featureName === "") {
    return baseTitle;
  }
  const prefix = `${featureName}: `;
  return baseTitle.startsWith(prefix) ? baseTitle : `${prefix}${baseTitle}`;
}

/**
 * The EXACT leading-decoration grammar `^([A-Za-z0-9_-]+): ` — the inverse of
 * `decorateFeaturePrefix`'s composition (feature 030 C15.1.1).
 */
const FEATURE_DECORATION_RE = /^([A-Za-z0-9_-]+): /;

/**
 * `parseFeatureDecoration` — recover the Feature_Component a presentation title carries
 * (030 C15.1.1/T009): the captured leading token, BYTE-EXACT (no case folding, no
 * trimming, no similarity), for `feature-prefixed` presets only.
 *
 *  - an ABSENT preset reads the built-in default `"feature-prefixed"` — the same
 *    resolution-layer posture as `applyTitlePreset` (SC-005 byte-equality);
 *  - preset `"plain"` ⇒ always `undefined` (undecorated titles carry no feature
 *    component, so the 030 identity gate is inert there — C15.4.2);
 *  - a title without the leading grammar ⇒ `undefined`.
 */
export function parseFeatureDecoration(
  title: string,
  preset: IssueTitlePreset | undefined,
): string | undefined {
  if (preset !== undefined && preset !== "feature-prefixed") {
    return undefined; // "plain" — nothing is decorated, nothing parses
  }
  return FEATURE_DECORATION_RE.exec(title)?.[1];
}

/**
 * `applyTitlePreset` — the single shared presentation composition (026 contract
 * issue-title-preset.md §4 + tracker-title-presentation.md C1; data-model §2), used by
 * `deriveTitle` and by the engine's presentation lane so plan and apply compose the
 * title with the SAME code path (SC-005 byte-equality):
 *
 *  - preset `"plain"` (and only that literal) returns the base title untouched;
 *  - an ABSENT preset reads the built-in default `"feature-prefixed"` (resolution-layer
 *    posture — a hand-built slice observes the shipped default, never a silent variant);
 *  - an empty/whitespace-only base NEVER receives a prefix-only composition
 *    (`presented === adapterTitle`, C1.3 — the prefix is never written alone);
 *  - otherwise the exact-once `decorateFeaturePrefix` primitive composes the title.
 */
export function applyTitlePreset(
  baseTitle: string,
  featureName: string | undefined,
  preset: IssueTitlePreset | undefined,
): string {
  if (preset !== undefined && preset !== "feature-prefixed") {
    return baseTitle; // "plain" — the pre-026 undecorated presentation (FR-006 escape hatch)
  }
  if (baseTitle.trim() === "") {
    return baseTitle; // no prefix-only title, ever (data-model §2)
  }
  return decorateFeaturePrefix(baseTitle, featureName);
}

/**
 * `stripConsumedMarker` — the 034 presentation strip (contracts/title-marker-presentation.md
 * C1; FR-008/FR-009). Removes the trailing `✅` completion marker from the PRESENTED
 * title iff the task is a heading task and the title ends with the grammar token —
 * exactly the marker plus its single separating whitespace, applied ONCE (C1.1). The
 * grammar constant is IMPORTED from `src/parsing/completion.ts`: the predicate that
 * consumes the marker as a completion signal and the predicate that strips it are the
 * same regex, so the two can never disagree (C1.2 — one grammar, no drift seam).
 *
 * Inert for checklist and document kinds and for every title without the trailing
 * token (C1.3); mid-title glyphs survive verbatim (C1.5); idempotent (C1.6). The
 * predicate is INDEPENDENT of the derived status class (data-model §3): the state
 * comes from the status line, the clean title from the grammar. Render input
 * (`rawBaseTitle`) never passes through here — repository bytes keep the marker (C3).
 */
export function stripConsumedMarker(title: string, task: Task): string {
  if (task.kind !== "heading") return title; // checklist/document kinds are inert (C1.3)
  if (!TRAILING_MARKER_RE.test(title)) return title;
  return title.replace(TRAILING_MARKER_RE, ""); // exact bytes, applied ONCE (C1.1)
}
