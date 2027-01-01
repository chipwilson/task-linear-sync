/**
 * 031 T007 [US1] — Feature_Name derivation table (quickstart scenario a verbatim;
 * contracts/feature-name-derivation.md C1). Deepest-marker `segment-after`, `archive`
 * pass-through to the dated segment, the never-a-marker-word guard, and the audit-matrix
 * rule re-homes (kiro/spec-kit `segment-under-base`). Zero upstream clones: every path
 * is a hand-authored string.
 */
import { test } from "node:test";
import assert from "node:assert/strict";

import { builtInDefaults } from "task-linear-sync/config";
import { builtInAdapters, createAdapterRegistry } from "task-linear-sync/discovery";
import { applyFeatureNameRule } from "../../src/discovery/conventions.js";

test("031 C1: open-spec deepest-marker table (quickstart scenario a) — one feature per change", () => {
  const open = builtInAdapters["open-spec"];
  assert.equal(open.featureName("openspec/changes/add-init-command/tasks.md"), "add-init-command");
  assert.equal(
    open.featureName("openspec/changes/archive/2026-11-30-rename-api/tasks.md"),
    "2026-11-30-rename-api",
    "C1.2: `archive` directly after a marker passes through to the dated segment (FR-002)",
  );
  assert.equal(open.featureName("openspec/changes/archive/2026-01-01-flush/tasks.md"), "2026-01-01-flush");
  assert.equal(open.featureName("openspec/changes/archive/2026-02-02-flush/tasks.md"), "2026-02-02-flush");
  assert.notEqual(
    open.featureName("openspec/changes/archive/2026-01-01-flush/tasks.md"),
    open.featureName("openspec/changes/archive/2026-02-02-flush/tasks.md"),
    "US1 AC3: two dated same-name archives are two distinct features",
  );
  assert.equal(open.featureName("docs/changes/migrate/tasks.md"), "migrate", "deepest marker without `openspec/`");
  assert.equal(
    open.featureName("openspec/changes/add-init-command/sub/tasks.md"),
    "add-init-command",
    "folder-as-identity: an inner directory never outranks the change folder",
  );
  assert.equal(open.featureName("openspec/changes/tasks.md"), undefined, "C1.4: no feature segment — never the literal marker word");
  assert.equal(open.featureName("openspec/changes/archive/tasks.md"), undefined, "`archive` at the marker end derives nothing");
  assert.equal(open.featureName("openspec/cart/tasks.md"), "cart", "0.13.x pin preserved: meaningful segment after `openspec/`");
  assert.equal(open.featureName("docs/changes/migrate/verify/tasks.md"), "migrate", "deepest marker `changes/` still wins at any depth");
  assert.equal(open.featureName("openspec/changes/add-user-profile/specs/verify/tasks.md"), "verify", "deepest marker occurrence wins (C1, descending i)");
  assert.equal(open.featureName("readme/tasks.md"), undefined, "no marker anywhere ⇒ no Feature_Name");
});

test("031 C1.1: marker declaration order is irrelevant — depth decides", () => {
  const open = builtInAdapters["open-spec"];
  // `specs/` is declared third yet the `changes/` segment above it is shallower: the
  // deepest marker (`specs/`) supplies the candidate.
  assert.equal(open.featureName("openspec/changes/x/specs/y/tasks.md"), "y");
  // With only `openspec/` present, its segment still derives (pre-existing pin).
  assert.equal(open.featureName("openspec/init-project/proposal-tasks.md"), "init-project");
});

test("031 C1.3: the returned segment is never a marker/framework word (open-spec)", () => {
  const open = builtInAdapters["open-spec"];
  const forbidden = new Set(["changes", "openspec", "specs", "templates", "archive"]);
  for (const path of [
    "openspec/changes/tasks.md",
    "openspec/changes/archive/tasks.md",
    "openspec/openspec/tasks.md",
    "openspec/specs/tasks.md",
    "specs/changes/tasks.md",
    "openspec/changes/specs/tasks.md",
  ]) {
    const name = open.featureName(path);
    assert.ok(name === undefined || !forbidden.has(name), `'${path}' must never derive the literal word — derived '${name ?? "undefined"}'`);
  }
});

test("031 R2 audit: kiro re-homed to segment-under-base — feature folder beats inner directories", () => {
  const kiro = builtInAdapters.kiro;
  assert.deepEqual(kiro.featureNameRule, { kind: "segment-under-base" }, "T013 re-home");
  assert.equal(kiro.featureName(".kiro/specs/auth/tasks.md"), "auth", "canonical layout byte-identical result");
  assert.equal(kiro.featureName(".kiro/specs/auth/sub/tasks.md"), "auth", "the 'inner directory outranks the feature folder' defect is closed");
  assert.equal(kiro.featureName(".kiro/specs/tasks.md"), undefined, "directly in the base ⇒ no segment under the base (C1.4 posture)");
  assert.equal(kiro.featureName(".kiro/steering/tasks.md"), undefined, "not beneath the base ⇒ absent, never an error");
});

test("031 R2 audit: spec-kit re-homed to segment-under-base — mission folder wins over lanes", () => {
  const kit = builtInAdapters["spec-kit"];
  assert.deepEqual(kit.featureNameRule, { kind: "segment-under-base" }, "T014 re-home");
  assert.equal(kit.featureName("specs/021-demo/nested/tasks.md"), "021-demo", "quickstart scenario a row");
  assert.equal(kit.featureName("specs/pay/tasks.md"), "pay", "existing pin preserved");
  assert.equal(kit.featureName("spec/foo/tasks.md"), "foo", "existing pin preserved");
  assert.equal(kit.featureName("specs/tasks.md"), undefined, "directly in the base derives nothing");
});

test("031 C4 regression fence: exempted rows keep byte-unchanged semantics", () => {
  // generic stays parent-dir (R2 exemption: parent-dir-IF-UNDER-BASE kept; a path outside
  // the configured bases derives nothing — the exemption is that the rule is NOT re-homed).
  assert.deepEqual(builtInAdapters.generic.featureNameRule.kind, "parent-dir");
  assert.equal(builtInAdapters.generic.featureName("specs/foo/tasks.md"), "foo", "parent-dir under a base — unchanged 0.13.x result");
  assert.equal(builtInAdapters.generic.featureName("docs/plans/foo/tasks.md"), undefined, "outside every base ⇒ absent (unchanged)");
  // bmad keeps parent-or-basename; spec-kitty keeps segment-under-base; spec-superpower
  // keeps date-stripped-basename — R2/C4: untouched by 031.
  assert.deepEqual(builtInAdapters.bmad.featureNameRule.kind, "parent-or-basename");
  assert.deepEqual(builtInAdapters["spec-kitty"].featureNameRule.kind, "segment-under-base");
  assert.deepEqual(builtInAdapters["spec-superpower"].featureNameRule.kind, "date-stripped-basename");
});

test("039 DM6/C3: parent-or-basename structural-segment guard — walk up, never a structural word", () => {
  const bases = ["bmad/", "bmad-method/", "docs/", "_bmad-output/"];
  const rule = {
    kind: "parent-or-basename",
    structuralSegments: [
      "output",
      "stories",
      "planning-artifacts",
      "implementation-artifacts",
      "_bmad-output",
      "bmad-method",
    ],
  } as const;
  // Walk up PAST structural segments to the first meaningful directory.
  assert.equal(applyFeatureNameRule(rule, bases, "_bmad-output/implementation-artifacts/payments/stories/story-1-1.md"), "payments", "C3.2: stories/ passes through to the feature folder");
  assert.equal(applyFeatureNameRule(rule, bases, "_bmad-output/planning-artifacts/search/story-2-1-query.md"), "search");
  assert.equal(applyFeatureNameRule(rule, bases, "_bmad-output/payments/tasks.md"), "payments", "C3.4: non-structural parent is byte-identical to 0.13.x");
  assert.equal(applyFeatureNameRule(rule, bases, "bmad/specs/payment/tasks.md"), "payment", "031 probe reproduced: immediate parent still wins when non-structural");
  // Reaching a base (or the repo root) keeps the basename fallback — never the base name,
  // never a structural word (C3.2/C3.3 mirror of 031 C1.3's never-the-marker-word).
  assert.equal(applyFeatureNameRule(rule, bases, "_bmad-output/stories/story-9-9.md"), "story-9-9", "base reached ⇒ file-as-feature");
  assert.equal(applyFeatureNameRule(rule, bases, "_bmad-output/implementation-artifacts/story-0-0.md"), "story-0-0", "artifacts subfolder directly under the base ⇒ basename");
  assert.equal(applyFeatureNameRule(rule, bases, "_bmad-output/tasks.md"), "tasks", "0.13.x basename rule at the base is preserved");
  for (const forbidden of ["output", "planning-artifacts", "implementation-artifacts", "_bmad-output", "stories"]) {
    for (const path of [
      `_bmad-output/${forbidden}/x.md`,
      `_bmad-output/implementation-artifacts/${forbidden}/story-1-1.md`,
      `docs/bmad/${forbidden}/story-1-1.md`,
    ]) {
      const name = applyFeatureNameRule(rule, bases, path);
      assert.notEqual(name, forbidden, `C3.3: structural/base word '${forbidden}' is never returned (${path})`);
    }
  }
  // Without the guard the rule is the EXACT 0.13.x behavior (031 exemption stays byte-unchanged).
  assert.equal(applyFeatureNameRule({ kind: "parent-or-basename" }, bases, "_bmad-output/implementation-artifacts/payments/stories/story-1-1.md"), "stories", "unguarded rule keeps the immediate parent (inert change)");
});

test("031 C1.5: featureNameOverride keeps absolute precedence over the corrected rule", () => {
  const registry = createAdapterRegistry(builtInDefaults, {
    adapters: { "open-spec": { featureName: () => "override-scope" } },
  });
  const open = registry.enabledAdapters.find((a) => a.id === "open-spec");
  assert.ok(open);
  assert.equal(open.featureName("openspec/changes/add-init-command/tasks.md"), "override-scope");
});
