/**
 * Feature 039 (T007 [P] [US1]) — the bmad modern-layout discovery matrix
 * (contracts/bmad-output-layout.md C1–C4, C5; data-model shapes B1–B7):
 *  - claims: root-anchored `taskPathPatterns` (`stories/*.md`, `story-*.md`,
 *    `*-story*.md`) fire ONLY under the four built-in bmad roots;
 *  - selection: `_bmad-output/` is a detection path MARKER (C1.2) while a marker-less
 *    `docs/…/story-*.md` stays UNCLAIMED (`null`, A-018-1 — the B7 byte-identity pin);
 *  - naming: structural words never become Feature_Names (C3);
 *  - precedence: a folder `tasks.md` supersedes story files — stories are demoted to
 *    sibling evidence with zero task documents of their own (C4.1);
 *  - templates: BMAD-anchored `**` exclusions skip only bmad-surface template trees (C4.3);
 *  - evidence: `bmadEvidence` records markers/artifacts seen (DM4), markers never
 *    double-counted as artifacts.
 */
import { test } from "node:test";
import assert from "node:assert/strict";

import { builtInDefaults } from "task-linear-sync/config";
import type { ResolvedConfig } from "task-linear-sync/config";
import { builtInAdapters, compilePathPattern, createAdapterRegistry, discoverTaskFiles, selectAdapter } from "task-linear-sync/discovery";
import type { AdapterRegistry, DetectionContext, DiscoveryResult } from "task-linear-sync/discovery";
import { skipByExclusion } from "../../src/discovery/traverse.js";
import { withTempTree } from "../helpers/discovery-fixtures.js";

const registry: AdapterRegistry = createAdapterRegistry(builtInDefaults);

function ctx(path: string, siblingFileNames: readonly string[]): DetectionContext {
  return { repoRelativePosixPath: path, siblingFileNames, specsBaseDirectories: builtInDefaults.specsBaseDirectories };
}

function walk(treeRoot: string, config: ResolvedConfig = builtInDefaults): Promise<DiscoveryResult> {
  return discoverTaskFiles({ repositoryRoot: treeRoot, config, gitContext: false });
}

const CHECKBOX = "- [ ] Do the thing\n";

// ── C1/C2 — claims and selection ─────────────────────────────────────────────

test("039 C1: `_bmad-output/` is a bmad detection path marker (story files select bmad)", () => {
  const record = selectAdapter(
    "_bmad-output/implementation-artifacts/payments/stories/story-1-1-checkout.md",
    ctx("_bmad-output/implementation-artifacts/payments/stories/story-1-1-checkout.md", []),
    registry,
  );
  assert.equal(record?.adapterId, "bmad");
  assert.equal(record?.via, "path");
  assert.equal(record?.matchedPattern, "_bmad-output/");
});

test("039 C2: story naming shapes claim under every built-in root, case-sensitively", () => {
  for (const path of [
    "bmad/f/stories/s.md",
    "bmad/f/story-1-1-x.md",
    "bmad/f/epic-story-tree.md",
    "bmad-method/stories/story-1-1-x.md",
    "_bmad-output/stories/x.md",
    "_bmad-output/f/story-2-1-query.md",
  ]) {
    const record = selectAdapter(path, ctx(path, []), registry);
    assert.equal(record?.adapterId, "bmad", `${path} selects bmad by path marker`);
    const discovered = builtInAdapters.bmad.taskPathPatterns ?? [];
    assert.ok(discovered.length >= 12, "twelve root-anchored story globs declared (research R2)");
  }
  // Case-sensitive grammar: `Story-1-1.md` claims no story pattern (the CANDIDATE gate —
  // a marker folder still selects any file that IS a candidate, so this is asserted at
  // the claim layer, not via selectAdapter).
  const claims = (builtInAdapters.bmad.taskPathPatterns ?? []).map(compilePathPattern);
  assert.ok(
    !claims.some((matches) => matches("_bmad-output/f/Story-1-1.md")),
    "the story grammar is case-sensitive: a capital-S name claims no bmad pattern",
  );
  // …and without a bmad marker anywhere, even a lowercase story name outside the roots is unclaimed.
  assert.equal(selectAdapter("notes/story-1-1-x.md", ctx("notes/story-1-1-x.md", []), registry), null);
});

test("039 C1.2 B7: a marker-less `docs/story-1-1.md` stays UNCLAIMED exactly as today (byte-identity)", () => {
  assert.equal(selectAdapter("docs/story-1-1-x.md", ctx("docs/story-1-1-x.md", ["notes.md"]), registry), null, "no bmad marker, no generic basename match ⇒ null (A-018-1)");
  const withMarker = selectAdapter("docs/pay/story-1-1-x.md", ctx("docs/pay/story-1-1-x.md", ["prd.md", "story-1-1-x.md"]), registry);
  assert.equal(withMarker?.adapterId, "bmad", "sibling prd.md is the disjunctive marker — docs stays hint-only but detects");
  assert.equal(withMarker?.via, "siblings");
});

test("039 C3: derived Feature_Names are never structural words (row-level, post-declaration)", () => {
  const bmad = builtInAdapters.bmad;
  assert.equal(bmad.featureName("_bmad-output/implementation-artifacts/payments/stories/story-1-1-checkout.md"), "payments");
  assert.equal(bmad.featureName("_bmad-output/planning-artifacts/search/story-2-1-query.md"), "search");
  assert.equal(bmad.featureName("_bmad-output/stories/story-9-9.md"), "story-9-9", "base reached ⇒ basename fallback");
  for (const forbidden of ["output", "planning-artifacts", "implementation-artifacts", "_bmad-output", "stories", "bmad-method"]) {
    assert.notEqual(bmad.featureName(`_bmad-output/${forbidden}/story-1-1-x.md`), forbidden, `'${forbidden}' never names a feature`);
    assert.notEqual(bmad.featureName(`docs/bmad/${forbidden}/story-1-1-x.md`), forbidden);
  }
});

// ── C4.1 — precedence at the discovery result ────────────────────────────────

test("039 C4.1: folder tasks.md supersedes stories — demoted, zero documents, sibling evidence", async () => {
  await withTempTree(
    "039-precedence",
    [
      { kind: "file", path: "_bmad-output/implementation-artifacts/billing/tasks.md", content: `- [x] Plan the ledger\n${CHECKBOX}` },
      { kind: "file", path: "_bmad-output/implementation-artifacts/billing/stories/story-4-1-invoice.md", content: CHECKBOX },
      { kind: "file", path: "_bmad-output/implementation-artifacts/billing/stories/story-4-2-refund.md", content: CHECKBOX },
      { kind: "file", path: "_bmad-output/implementation-artifacts/nolister/stories/story-5-1-only.md", content: CHECKBOX },
    ],
    async (tree) => {
      const result = await walk(tree);
      const paths = result.files.map((f) => f.filePath);
      assert.deepEqual(paths, [
        "_bmad-output/implementation-artifacts/billing/tasks.md",
        "_bmad-output/implementation-artifacts/nolister/stories/story-5-1-only.md",
      ], "demoted stories are NOT task documents; a folder without tasks.md keeps its stories (C4.1/C4.2)");
      const billing = result.files.find((f) => f.filePath.endsWith("billing/tasks.md"));
      assert.ok(billing);
      assert.equal(billing.featureName, "billing");
      assert.deepEqual(billing.siblingDocuments, [
        "_bmad-output/implementation-artifacts/billing/stories/story-4-1-invoice.md",
        "_bmad-output/implementation-artifacts/billing/stories/story-4-2-refund.md",
      ], "demoted stories ride the sibling-evidence lane (DM3)");
      const nolister = result.files.find((f) => f.filePath.includes("nolister"));
      assert.equal(nolister?.featureName, "nolister", "story-tree naming: folder names the feature");
    },
  );
});

test("039 C4.2: deleting the tasks.md re-binds the stories (content-derived, no stored flag)", async () => {
  await withTempTree(
    "039-rebind",
    [
      { kind: "file", path: "_bmad-output/f/stories/story-1-1-a.md", content: CHECKBOX },
      { kind: "file", path: "_bmad-output/f/stories/story-1-2-b.md", content: CHECKBOX },
    ],
    async (tree) => {
      const result = await walk(tree);
      assert.deepEqual(result.files.map((f) => f.filePath), [
        "_bmad-output/f/stories/story-1-1-a.md",
        "_bmad-output/f/stories/story-1-2-b.md",
      ]);
      assert.ok(result.files.every((f) => f.featureName === "f"), "both stories share the ONE feature folder");
    },
  );
});

// ── C4.3 — template exclusions, BMAD-anchored ────────────────────────────────

test("039 C4.3 grammar: `**` spans zero-or-more segments; entries stay root-anchored", () => {
  const matcher = skipByExclusion("bmad-method/**/templates");
  assert.ok(matcher("bmad-method/templates", "templates"), "zero intermediate segments");
  assert.ok(matcher("bmad-method/workflows/templates", "templates"), "one segment");
  assert.ok(matcher("bmad-method/a/b/templates/deep", "deep"), "subtree beneath a match");
  assert.ok(!matcher("bmad-methods/templates", "templates"), "root segment must match exactly");
  assert.ok(!matcher("kitty-specs/x/templates", "templates"), "never fires outside the bmad root");
  assert.ok(matcher("bmad-method/workflows/extra/templates", "templates"), "two segments");
  assert.ok(skipByExclusion("_bmad/")("_bmad", "_bmad"), "prefix entry covers the folder itself");
});

test("039 C4.3 behavior: template trees under bmad roots never yield files; non-bmad scans unchanged", async () => {
  await withTempTree(
    "039-templates",
    [
      { kind: "file", path: "bmad-method/workflows/templates/story-template.md", content: "- [ ] {{task}}" },
      { kind: "file", path: "bmad-method/templates/epic-story-template.md", content: "- [ ] {{epic}}" },
      { kind: "file", path: "_bmad/config/bmm/templates/plan-template.md", content: "- [ ] {{plan}}" },
      { kind: "file", path: "_bmad-output/planning-artifacts/f/story-1-1-real.md", content: CHECKBOX },
      { kind: "file", path: "notes/templates/tasks.md", content: CHECKBOX },
    ],
    async (tree) => {
      const result = await walk(tree);
      const paths = result.files.map((f) => f.filePath);
      assert.ok(paths.includes("_bmad-output/planning-artifacts/f/story-1-1-real.md"), "real stories beside templates still bind");
      assert.ok(!paths.some((p) => p.includes("templates/")), "template subtrees yield no files (C4.3)");
      // notes/templates/tasks.md — its skip is the PRE-SHIPPED global `templates` name
      // exclusion (open-spec row, unchanged posture): the bmad entries changed nothing here.
    },
  );
});

// ── DM4 — evidence ───────────────────────────────────────────────────────────

test("039 DM4: markers seen without artifacts record as markers; template skips record as artifacts", async () => {
  await withTempTree(
    "039-evidence-markers",
    [
      { kind: "dir", path: "_bmad/config" },
      { kind: "file", path: "_bmad/config/manifest.json", content: "{}" },
    ],
    async (tree) => {
      const result = await walk(tree);
      assert.equal(result.files.length, 0);
      assert.ok(result.bmadEvidence, "evidence recorded when BMAD markers exist");
      assert.deepEqual(result.bmadEvidence?.markersSeen, ["_bmad/"]);
      assert.deepEqual(result.bmadEvidence?.artifactsSeen, [], "the marker's own exclusion is not double-counted as an artifact");
    },
  );
  await withTempTree(
    "039-evidence-artifacts",
    [
      { kind: "file", path: "bmad-method/workflows/templates/story-template.md", content: "- [ ] {{t}}" },
      { kind: "file", path: "bmad/story-2-1-x.md", content: "prose only, no checkboxes" },
    ],
    async (tree) => {
      const result = await walk(tree);
      const evidence = result.bmadEvidence;
      assert.ok(evidence);
      assert.ok(evidence.artifactsSeen.includes("bmad-method/workflows/templates"), "template skip recorded");
      assert.ok(evidence.artifactsSeen.includes("bmad/story-2-1-x.md"), "claimed zero-grammar story recorded as artifact evidence");
      assert.deepEqual(evidence.markersSeen, ["bmad/"], "the root-level `bmad/` marker is sighted (a marker is never an artifact — no double count)");
    },
  );
});

test("039 C5: no BMAD surface ⇒ NO bmadEvidence key at all (absent-never-empty upstream)", async () => {
  await withTempTree("039-clean", [{ kind: "file", path: "specs/x/tasks.md", content: CHECKBOX }], async (tree) => {
    const result = await walk(tree);
    assert.equal("bmadEvidence" in result, false);
  });
});
