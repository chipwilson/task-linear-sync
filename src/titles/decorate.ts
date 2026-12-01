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

