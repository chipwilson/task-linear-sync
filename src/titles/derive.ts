/**
 * `deriveTitle` — the US2 entry point (005 FR-003/FR-004/FR-005;
 * contracts/title-derivation.md § Normative behavior 1–7):
 *
 *   ordered first-match-wins rule scan → pass-through default → preset-gated decoration.
 *
 * The decoration runs AFTER derivation on EVERY outcome (matched rule, no match,
 * pass-through), which is what makes 001 R6.9 hold "regardless of whether a consumer title
 * rule matched, no consumer title rule matched, or the built-in pass-through default
 * produced the title". 026 (contract issue-title-preset.md §4, research R3): the shared
 * `applyTitlePreset` composition gates on `config.issueTitlePreset` — `"feature-prefixed"`
 * (built-in default, absent ⇒ default) decorates, `"plain"` leaves `finalTitle ===
 * baseTitle` with `decorated === false` on every path.
 */
import type { Task } from "../domain/task.js"; // FROZEN 002 — imported, not redefined
import { applyTitlePreset } from "./decorate.js";
import { evaluateGuard } from "./match.js";
import { parseTitleRules } from "./rules.js";
import { renderTemplate } from "./template.js";
import type { TitleConfigSlice, TitleDerivation } from "./types.js";

/** `decorated: true` ⇔ a Feature_Name prefix is present on `finalTitle` (data-model §6). */
function isDecorated(finalTitle: string, featureName: string | undefined): boolean {
  return featureName !== undefined && featureName !== "" && finalTitle.startsWith(`${featureName}: `);
}

/** Derive the tracker title for one task; pure, deterministic, byte-stable per FR-004. */
export function deriveTitle(task: Task, config: TitleConfigSlice): TitleDerivation {
  const prefixed = config.issueTitlePreset === undefined || config.issueTitlePreset === "feature-prefixed";
  for (const rule of parseTitleRules(config.titleRules)) {
    if (rule.when !== undefined && !evaluateGuard(rule.when, task)) {
      continue;
    }
    // First rule whose guard matches (absent guard ⇒ catch-all) — 001 R6.1.
    const { text, unresolved } = renderTemplate(rule.template, task);
    const finalTitle = applyTitlePreset(text, task.featureName, config.issueTitlePreset);
    return {
      finalTitle,
      baseTitle: text,
      matchedRuleIndex: rule.order,
      defaulted: false,
      unresolvedPlaceholders: unresolved,
      // 026 §4: "plain" NEVER reports a decoration, even when the base text happens to
      // carry a prefix-looking front itself (the template belongs to the consumer).
      decorated: prefixed && isDecorated(finalTitle, task.featureName),
    };
  }

  // Built-in pass-through default (001 R6.2/R6.3/R6.7): raw title unchanged, then decorated.
  const finalTitle = applyTitlePreset(task.title, task.featureName, config.issueTitlePreset);
  return {
    finalTitle,
    baseTitle: task.title,
    matchedRuleIndex: -1,
    defaulted: true,
    unresolvedPlaceholders: [],
    decorated: prefixed && isDecorated(finalTitle, task.featureName),
  };
}
