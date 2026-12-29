/**
 * Built-in `open-spec` adapter row (001 R7.2/R7.5; contracts/framework-adapter.md built-in
 * table; T029). Detection is DISJUNCTIVE: "path contains `openspec/` or `open-spec/` OR
 * sibling markers such as `openspec.json` or `proposal.md`". `Feature_Name` is "the
 * meaningful segment after `openspec/`, `changes/`, or `specs/` where present" — 031
 * A-031-1 defines "meaningful" as DEEPEST (contracts/feature-name-derivation.md C1),
 * with `archive` passing through to the dated change id.
 */
import { builtInDefaults } from "../../config/defaults.js";
import type { FrameworkAdapter } from "../adapter.js";
import { defineFrameworkAdapter, type ResolvedConventions } from "../conventions.js";

export const openSpecConventions: ResolvedConventions = {
  id: "open-spec",
  taskFilePatterns: [...builtInDefaults.taskFilePatterns],
  baseDirectories: ["openspec/", "open-spec/"],
  detection: {
    pathContains: ["openspec/", "open-spec/"],
    siblingsAnyOf: ["openspec.json", "proposal.md"], // requirePathAndSiblings absent → disjunctive
  },
  featureNameRule: { kind: "segment-after", markers: ["openspec/", "changes/", "specs/"] }, // 001 R7.5
  structuralHeadings: true, // 031 T023 (R3): OpenSpec change files carry structural headings — the container policy applies
  headingGrammar: builtInDefaults.headingIdGrammar,
  phasePattern: builtInDefaults.phasePattern,
  summaryPattern: builtInDefaults.summaryPattern,
  rollupPattern: builtInDefaults.rollupPattern,
  titleBehavior: { stripPrefixes: [...builtInDefaults.titleStripPrefixes] },
  siblingDocuments: ["spec.md", "proposal.md", "tasks.md"], // self-path exclusion is handled in discover.ts
  frameworkSpecificExclusions: ["templates"], // 031 T031 (FR-008, contract C3): bare entry — any `…/templates/…` subtree (schemas/templates, changes/<x>/templates) never yields tasks
};

export const openSpecAdapter: FrameworkAdapter = defineFrameworkAdapter(openSpecConventions);
