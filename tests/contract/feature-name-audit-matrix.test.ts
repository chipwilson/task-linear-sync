/**
 * 031 T008 [US1] — the FR-003 audit matrix (contracts/feature-name-derivation.md C2,
 * normative): NO built-in adapter may derive a literal marker/framework word
 * (`changes`, `openspec`, `specs`, `templates`, `archive`) as a Feature_Name for ANY
 * well-formed path. Row-by-row R2 outcomes (corrections + exemptions) are pinned here;
 * the same outcomes appear in `docs/framework-naming-conventions.md` (FR-012).
 * 016-style framework-consistency suite; hand-authored paths only (025 precedent).
 */
import { test } from "node:test";
import assert from "node:assert/strict";

import { builtInAdapters } from "task-linear-sync/discovery";
import type { FrameworkAdapter } from "task-linear-sync/discovery";

const FORBIDDEN = ["changes", "openspec", "specs", "templates", "archive"] as const;

/** Well-formed paths per adapter — each row's canonical layout plus the nested/edge
 * shapes that exposed the R2 defects (inner-dir outranking, marker-at-end, templates). */
const WELL_FORMED: Readonly<Record<string, readonly string[]>> = {
  "open-spec": [
    "openspec/changes/add-init-command/tasks.md",
    "openspec/changes/archive/2026-11-30-rename-api/tasks.md",
    "openspec/changes/add-init-command/specs/verify/tasks.md",
    "openspec/changes/tasks.md",
    "openspec/changes/archive/tasks.md",
    "openspec/cart/tasks.md",
    "openspec/changes/fix/templates/tasks.md",
    "open-spec/changes/rename-api/tasks.md",
  ],
  kiro: [
    ".kiro/specs/auth/tasks.md",
    ".kiro/specs/auth/sub/tasks.md",
    ".kiro/specs/tasks.md",
    ".kiro/steering/tasks.md",
    ".kiro/specs/fix/templates/tasks.md",
  ],
  "spec-kit": [
    "specs/021-demo/nested/tasks.md",
    "specs/pay/tasks.md",
    "spec/foo/tasks.md",
    "specs/tasks.md",
    "specs/021-demo/specs/tasks.md",
  ],
  bmad: ["bmad/plans/cart/tasks.md", "bmad/cart/tasks.md", "tasks.md", "docs/bmad/epic/tasks.md"],
  "spec-kitty": ["spec-kitty/init-commands/tasks.md", "spec-kitty/tasks.md"],
  "spec-superpower": [
    "superpowers/plans/2026-11-30-rename-api.md",
    "superpowers/plans/rename-api.md",
  ],
  generic: ["specs/foo/tasks.md", "docs/plans/foo/tasks.md", "foo/tasks.md", ".kiro/specs/auth/sub/tasks.md"],
};

test("031 C2 audit matrix: no built-in derives a literal marker/framework word for ANY well-formed path", () => {
  for (const adapter of Object.values(builtInAdapters) as ReadonlyArray<FrameworkAdapter>) {
    for (const path of WELL_FORMED[adapter.id] ?? []) {
      const name = adapter.featureName(path);
      if (name === undefined) continue;
      assert.ok(
        !(FORBIDDEN as readonly string[]).includes(name),
        `adapter '${adapter.id}' derived the literal marker/framework word '${name}' for '${path}' (FR-003 violation)`,
      );
    }
  }
});

test("031 C2 row outcomes (verbatim R2 matrix) — corrections and exemptions", () => {
  // CORRECTED rows: open-spec deepest-marker (incl. archive pass-through), kiro and
  // spec-kit re-homed parent-dir ⇒ segment-under-base.
  assert.equal(builtInAdapters["open-spec"].featureNameRule.kind, "segment-after");
  assert.equal(builtInAdapters["open-spec"].featureName("openspec/changes/archive/2026-11-30-rename-api/tasks.md"), "2026-11-30-rename-api");
  assert.equal(builtInAdapters.kiro.featureNameRule.kind, "segment-under-base");
  assert.equal(builtInAdapters.kiro.featureName(".kiro/specs/auth/sub/tasks.md"), "auth");
  assert.equal(builtInAdapters["spec-kit"].featureNameRule.kind, "segment-under-base");
  assert.equal(builtInAdapters["spec-kit"].featureName("specs/021-demo/nested/tasks.md"), "021-demo");
  // EXEMPT rows (rationale in docs/framework-naming-conventions.md): generic keeps
  // parent-dir (only under a base), bmad keeps parent-or-basename, spec-kitty keeps
  // segment-under-base, spec-superpower keeps date-stripped-basename + identityFileScope.
  assert.equal(builtInAdapters.generic.featureNameRule.kind, "parent-dir");
  assert.equal(builtInAdapters.bmad.featureNameRule.kind, "parent-or-basename");
  assert.equal(builtInAdapters["spec-kitty"].featureNameRule.kind, "segment-under-base");
  assert.equal(builtInAdapters["spec-superpower"].featureNameRule.kind, "date-stripped-basename");
});
