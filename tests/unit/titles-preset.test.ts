/**
 * T006 [US1] — `issueTitlePreset` derivation table (feature 026; contract
 * issue-title-preset.md §4/§5; data-model §2; FR-003/FR-004; R3/R6.1).
 *
 * The default preset (`"feature-prefixed"`, absent ⇒ default) decorates the rule output
 * / pass-through title with `<Feature_Name>: ` EXACTLY ONCE on every rule path (matched,
 * unmatched, pass-through); repeated derivation over unchanged inputs is byte-for-byte
 * identical (contract §5, constitution IV); an already-prefixed input is returned
 * unchanged (exact-front detect, never doubled — FR-003); no `Feature_Name` ⇒ never
 * prefixed (FR-004); an empty/whitespace-only base never receives a prefix-only
 * composition (data-model §2, R6.1); the decoration applies AFTER adapter transforms
 * (C1.2 — the engine composes `applyTitlePreset(adapterDerivedTitle(…), …)`, so the
 * prefix never interferes with tag stripping).
 */
import { test } from "node:test";
import assert from "node:assert/strict";

import { deriveTitle } from "../../src/titles/derive.js";
import { applyTitlePreset } from "../../src/titles/decorate.js";
import type { Task } from "../../src/domain/task.js";
import { makeTask } from "../fixtures/routing-titles/factories.js";
import { makeTitleSlice } from "../fixtures/routing-titles/title-fixtures.js";

/** Slice at the built-in default posture — the preset member may be carried explicitly. */
const defaultSlice = makeTitleSlice(); // preset absent ⇒ "feature-prefixed" (built-in default)
const prefixedSlice = makeTitleSlice({ issueTitlePreset: "feature-prefixed" });

/** A matched-rule slice: guard always matches, template omits the feature name. */
const ruleSlice = makeTitleSlice({ titleRules: ["<areaPrefixC>: {title}"] });
/** A matched-rule slice whose template embeds {featureName} at the front itself. */
const featureRuleSlice = makeTitleSlice({ titleRules: ["{featureName}: {title}"] });

const task = (overrides: Partial<Task> = {}): Task =>
  makeTask({ filePath: "specs/auth/tasks.md", title: "Rotate the alpha report", ...overrides });

// ── default preset × rule paths — decoration lands exactly once (FR-001/FR-003) ──

test("titles-preset US1 — pass-through default under the default preset decorates once", () => {
  const d = deriveTitle(task({ featureName: "auth" }), defaultSlice);
  assert.equal(d.finalTitle, "auth: Rotate the alpha report");
  assert.equal(d.baseTitle, "Rotate the alpha report");
  assert.equal(d.decorated, true);
  assert.equal(d.defaulted, true);
});

test("titles-preset US1 — absent preset member equals explicit 'feature-prefixed' byte-for-byte", () => {
  const a = deriveTitle(task({ featureName: "auth" }), defaultSlice);
  const b = deriveTitle(task({ featureName: "auth" }), prefixedSlice);
  assert.deepEqual(a, b);
});

test("titles-preset US1 — matched rule output is decorated exactly once (US3 AC1)", () => {
  const d = deriveTitle(task({ featureName: "auth" }), ruleSlice);
  assert.equal(d.baseTitle, "<areaPrefixC>: Rotate the alpha report");
  assert.equal(d.finalTitle, "auth: <areaPrefixC>: Rotate the alpha report");
  assert.equal(d.decorated, true);
});

test("titles-preset US1 — already-prefixed derived title is never doubled (FR-003)", () => {
  const d = deriveTitle(task({ featureName: "auth", title: "auth: Rotate the alpha report" }), defaultSlice);
  assert.equal(d.finalTitle, "auth: Rotate the alpha report");
});

test("titles-preset US1 — a rule template embedding {featureName} lands the prefix exactly once (US3 AC2)", () => {
  const d = deriveTitle(task({ featureName: "auth" }), featureRuleSlice);
  assert.equal(d.finalTitle, "auth: Rotate the alpha report"); // never "auth: auth: …"
});

test("titles-preset US1 — repeated derivation over unchanged inputs is byte-for-byte identical (contract §5)", () => {
  for (const slice of [defaultSlice, prefixedSlice, ruleSlice, featureRuleSlice]) {
    for (const t of [task({ featureName: "auth" }), task({ featureName: "auth", title: "auth: Rotate the alpha report" })]) {
      const first = deriveTitle(t, slice);
      const again = deriveTitle(t, slice);
      assert.deepEqual(first, again);
    }
  }
});

// ── no Feature_Name — never prefixed (FR-004) ──

test("titles-preset US1 — absent featureName derives no prefix", () => {
  const d = deriveTitle(task({ featureName: undefined }), defaultSlice);
  assert.equal(d.finalTitle, "Rotate the alpha report");
  assert.equal(d.decorated, false);
});

test("titles-preset US1 — empty-string featureName derives no prefix", () => {
  const d = deriveTitle(task({ featureName: "" }), defaultSlice);
  assert.equal(d.finalTitle, "Rotate the alpha report");
  assert.equal(d.decorated, false);
});

// ── empty/whitespace base — the prefix is never written alone (data-model §2, R6.1) ──

test("titles-preset US1 — empty pass-through title receives no prefix-only composition", () => {
  const d = deriveTitle(task({ featureName: "auth", title: "" }), defaultSlice);
  assert.equal(d.finalTitle, "");
});

test("titles-preset US1 — whitespace-only pass-through title receives no prefix-only composition", () => {
  const d = deriveTitle(task({ featureName: "auth", title: "   " }), defaultSlice);
  assert.equal(d.finalTitle, "   ");
});

// ── exact-front detection is verbatim, never fuzzy (spec edge case) ──

test("titles-preset US1 — a similar-but-not-exact prefix still receives the exact prefix", () => {
  // "auth:  Rotate" (double space) does NOT start with the exact "auth: " … it does —
  // "auth: " is a byte prefix of "auth:  Rotate…". Use a genuinely different front.
  const d = deriveTitle(task({ featureName: "auth", title: "auth-X: Rotate" }), defaultSlice);
  assert.equal(d.finalTitle, "auth: auth-X: Rotate");
});

test("titles-preset US1 — feature names with odd characters are used verbatim", () => {
  const d = deriveTitle(task({ featureName: "my feature ", title: "Rotate" }), defaultSlice);
  assert.equal(d.finalTitle, "my feature : Rotate");
});

// ── the shared presentation helper (contract C1: engine composition) ──

test("titles-preset US1 — applyTitlePreset gates on the preset (feature-prefixed decorates, plain passes through)", () => {
  assert.equal(applyTitlePreset("Rotate the alpha report", "auth", "feature-prefixed"), "auth: Rotate the alpha report");
  assert.equal(applyTitlePreset("Rotate the alpha report", "auth", "plain"), "Rotate the alpha report");
  assert.equal(applyTitlePreset("Rotate the alpha report", "auth", undefined), "auth: Rotate the alpha report"); // absent ⇒ default
});

test("titles-preset US1 — applyTitlePreset honors the empty-title guard and the exact-front rule", () => {
  assert.equal(applyTitlePreset("", "auth", "feature-prefixed"), "");
  assert.equal(applyTitlePreset("  ", "auth", "feature-prefixed"), "  ");
  assert.equal(applyTitlePreset("auth: Rotate", "auth", "feature-prefixed"), "auth: Rotate");
});

test("titles-preset US1 — decoration ordering: adapter transform BEFORE decoration (C1.2)", () => {
  // The engine composes applyTitlePreset(adapterDerivedTitle(base, …), featureName) —
  // decoration of an ADAPTER-CLEANED title never re-tags it, and decorateFeaturePrefix
  // itself remains the unchanged primitive the helper delegates to.
  const adapterCleaned = "Rotate the alpha report"; // post-tag-strip form (017 C3.5)
  assert.equal(applyTitlePreset(adapterCleaned, "auth", "feature-prefixed"), `auth: ${adapterCleaned}`);
  // Decorating an already-cleaned title only prepends; the prefix rides OUTSIDE any
  // stripped content, and re-decoration of a prefixed title stays exact-once.
  assert.equal(applyTitlePreset("auth: [wip] Rotate", "auth", "feature-prefixed"), "auth: [wip] Rotate");
});
