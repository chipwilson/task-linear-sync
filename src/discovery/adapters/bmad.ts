/**
 * Built-in `bmad` adapter row (001 R7.2/R7.5; contracts/framework-adapter.md built-in
 * table; T030). Detection is DISJUNCTIVE and `docs/` is deliberately a BASE directory,
 * NOT a detection marker — "directory names are generic discovery defaults, not routing
 * defaults" (001 R7.8): a `docs/**` task file without bmad markers resolves to `generic`.
 *
 * Feature 039 (A-039-1/A-039-2, contracts/bmad-output-layout.md): current BMAD-method
 * tooling writes project output under `_bmad-output/` (with `planning-artifacts/` and
 * `implementation-artifacts/` subfolders) and keeps checkbox task content in STORY files.
 * The output root is a base directory AND a detection path marker (its name is
 * BMAD-method-specific — C1.2); root-anchored `taskPathPatterns` claim the story naming
 * shapes; `structuralSegments` guards feature naming against scaffold words; the
 * exclusions skip BMAD method/workflow TEMPLATE trees, anchored to the bmad surface so
 * no other adapter's scan changes (FR-009). Existing-root parsing is byte-identical.
 */
import { builtInDefaults } from "../../config/defaults.js";
import type { FrameworkAdapter } from "../adapter.js";
import { defineFrameworkAdapter, type ResolvedConventions } from "../conventions.js";

const BMAD_ROOTS = ["bmad/", "bmad-method/", "docs/", "_bmad-output/"] as const;

/** 039 R2: the three BMAD story naming shapes, root-anchored per built-in root. */
const STORY_SHAPES = ["**/stories/*.md", "**/story-*.md", "**/*-story*.md"] as const;

/**
 * 039 (contract bmad-output-layout.md C2.5; spec US1 AC1) — BMAD heading grammar matches
 * the H1 document title ONLY. BMAD stories/plans nest their checkbox lists under h2+
 * sections ("## Acceptance Criteria"); the default grammar would make those section
 * headings depth-1 tasks and fold the real checkboxes away under the default
 * `maxTaskIssueDepth: 1` — with this grammar the h1 is the (suppressible) container and
 * every checkbox line is a depth-1 task, so a plan's tasks equal the file's checkbox
 * lines. Checklist grammar is framework-universal and unaffected.
 */
const BMAD_HEADING_GRAMMAR =
  "^\\s{0,3}#\\s+(?:(?<id>[0-9]+(?:\\.[0-9]+)*|[A-Za-z][A-Za-z0-9-]*\\d[A-Za-z0-9-]*)[.:]?\\s+)?(?<title>.+)$";

export const bmadConventions: ResolvedConventions = {
  id: "bmad",
  taskFilePatterns: [...builtInDefaults.taskFilePatterns],
  // A-022-1 mechanism (spec-kitty precedent), BMAD shapes (research R2): claims are
  // root-anchored; selection still decides, so a marker-less `docs/**` story stays
  // unclaimed (A-018-1) exactly as today.
  taskPathPatterns: BMAD_ROOTS.flatMap((root) => STORY_SHAPES.map((shape) => `${root}${shape}`)),
  baseDirectories: [...BMAD_ROOTS],
  detection: {
    // `_bmad-output/` is BMAD-method's OWN output marker — a path claim, unlike the
    // hint-only `docs/` (C1.2; spec Assumption).
    pathContains: ["bmad/", "bmad-method/", "_bmad-output/"],
    siblingsAnyOf: ["prd.md", "architecture.md"], // disjunctive with the path marker
  },
  // 039 A-039-2 (contract C3): structural scaffold words pass through — the feature
  // folder names the feature; a structural word is NEVER returned (mirror of 031 C1.2/C1.3).
  // The base names themselves ride the same guard: a path like `_bmad-output/_bmad-output/`
  // must never name the feature either (the base check below compares full directory
  // paths, so a nested same-named folder needs the segment-level pass-through).
  featureNameRule: {
    kind: "parent-or-basename",
    structuralSegments: [
      "output",
      "stories",
      "planning-artifacts",
      "implementation-artifacts",
      "_bmad-output",
      "bmad-method",
    ],
  },
  headingGrammar: BMAD_HEADING_GRAMMAR, // 039 C2.5 — h1-only (see constant doc comment)
  phasePattern: builtInDefaults.phasePattern,
  summaryPattern: builtInDefaults.summaryPattern,
  rollupPattern: builtInDefaults.rollupPattern,
  titleBehavior: { stripPrefixes: [...builtInDefaults.titleStripPrefixes] },
  siblingDocuments: ["requirements.md", "design.md", "architecture.md", "prd.md", "spec.md"], // 001 R7.5 row
  // 039 A-039-1 (contract C4.3): BMAD method/workflow template trees, anchored to the
  // bmad surface — `_bmad/` is the tool install/config folder; `**` spans zero-or-more
  // segments (017 A-3 grammar extension, A-039-1). No bare `templates` entry: this row
  // changes no directory's skip status outside the bmad roots (FR-009).
  frameworkSpecificExclusions: [
    "_bmad/",
    "bmad/**/templates",
    "bmad-method/**/templates",
    "_bmad-output/**/templates",
  ],
};

export const bmadAdapter: FrameworkAdapter = defineFrameworkAdapter(bmadConventions);
