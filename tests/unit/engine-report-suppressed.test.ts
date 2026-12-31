/**
 * 036 T023 [P] [US2] — the `suppressedContainers` projection + markdown + census
 * exclusion (contracts/suppressed-cell-plan-report.md C3/C5; data-model E3/E4).
 *
 * Pinned on hand-built plans (engine-report.test.ts precedent):
 *  - rows appear IFF ≥1 suppressed cell, in plan-entry order (C5.1/C5.3);
 *  - one row per suppressed cell — same filePath twice ⇒ two rows;
 *  - `cleanupCandidate` true iff the cell carries a match, and the row then names
 *    issueId/teamKey/project; absent issueId otherwise;
 *  - `title` is the cell's screened display title;
 *  - the markdown section renders IFF the projection is present and never contains a
 *    placeholder/raw-body string (SC-005 posture);
 *  - census exclusion (C3.2): duplicated SUPPRESSED titles produce zero groups, while a
 *    real cross-feature duplicate in the same plan still reports;
 *  - the crafted report validates against the re-pinned plan-report.schema.json.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { buildPlanReportJson, renderPlanReportMarkdown } from "../../src/engine/report.js";
import type { Plan, PlanTaskEntry } from "task-linear-sync/domain";

import { sha256Hex, uuidFromLabel } from "../helpers/engine-harness.js";

const RAW_BODY_TEXT = "SECRET RECIPE BODY: header body bytes must never surface (SC-005).";
const SHA_BODY = sha256Hex(RAW_BODY_TEXT);

function entry(over: Partial<PlanTaskEntry> & Pick<PlanTaskEntry, "taskUuid" | "decision">): PlanTaskEntry {
  return {
    frameworkId: "spec-kit",
    filePath: "specs/001-alpha/tasks.md",
    confidence: "high",
    score: 120,
    margin: 40,
    reasons: [],
    alternatives: [],
    changedFields: [],
    descriptionContentHash: SHA_BODY,
    expectedMarkdownChanges: [],
    lowConfidenceGateStatus: "passed",
    ...over,
  } as PlanTaskEntry;
}

function suppressed(
  over: Partial<PlanTaskEntry> & Pick<PlanTaskEntry, "taskUuid">,
): PlanTaskEntry {
  return entry({
    decision: "suppressed-container",
    containerKind: "document-header",
    desiredTitle: "001-alpha: Tasks: Alpha",
    featureName: "001-alpha",
    routing: { teamKey: "acme", project: "proj-alpha", matchedPrefix: "specs/001", defaulted: false, tieBreak: "first-by-map-order" },
    ...over,
  });
}

function planOf(entries: readonly PlanTaskEntry[]): Plan {
  return {
    schemaVersion: 1,
    planId: uuidFromLabel("036-report-plan"),
    generatedAt: "2026-01-01T00:00:00.000Z",
    repositoryRoot: "/repo",
    guards: { fileHashes: {}, headCommit: null },
    lowConfidencePresent: false,
    entries: entries as PlanTaskEntry[],
    unmappedIssues: [],
  } as unknown as Plan;
}

interface Row {
  filePath: string;
  taskUuid: string;
  containerKind: string;
  title: string;
  cleanupCandidate: boolean;
  issueId?: string;
  teamKey?: string;
  project?: string;
}

const rows = (plan: Plan): Row[] | undefined =>
  (buildPlanReportJson(plan) as unknown as { suppressedContainers?: Row[] }).suppressedContainers;

test("C5.1 — no suppressed cells ⇒ the projection is ABSENT and no section renders", () => {
  const plan = planOf([
    entry({ taskUuid: uuidFromLabel("plain"), decision: "create", desiredTitle: "001-alpha: Work", featureName: "001-alpha" }),
  ]);
  assert.equal(rows(plan), undefined, "absent, not empty");
  assert.doesNotMatch(renderPlanReportMarkdown(buildPlanReportJson(plan)), /## Suppressed Containers/);
});

test("C5.2/C5.3 — plan-entry order, per-cell rows, cleanup candidates, screening", () => {
  const plan = planOf([
    suppressed({ taskUuid: uuidFromLabel("hdr") }),
    entry({
      taskUuid: uuidFromLabel("task"),
      decision: "create",
      desiredTitle: "001-alpha: Real task",
      featureName: "001-alpha",
      filePath: "specs/001-alpha/tasks.md",
      routing: { teamKey: "acme", project: "proj-alpha", matchedPrefix: "specs/001", defaulted: false, tieBreak: "first-by-map-order" },
    }),
    // same path, second suppressed cell ⇒ second row (one per entry, not per file):
    suppressed({ taskUuid: uuidFromLabel("rollup"), containerKind: "rollup", desiredTitle: "001-alpha: Implementation Plan", featureName: undefined }),
    // cleanup candidate: a suppressed cell whose durable identity matched an issue.
    suppressed({
      taskUuid: uuidFromLabel("hdr2"),
      filePath: "specs/002-beta/tasks.md",
      featureName: "002-beta",
      desiredTitle: "002-beta: Tasks: Beta",
      match: {
        taskUuid: uuidFromLabel("hdr2"),
        issueId: "issue-existing",
        score: 200,
        margin: 120,
        confidence: "high",
        durableIdentity: true,
        reasons: ["durable-uuid"],
        alternatives: [],
      },
      routing: { teamKey: "acme", project: "proj-beta", matchedPrefix: "specs/002", defaulted: false, tieBreak: "first-by-map-order" },
    }),
  ]);
  const list = rows(plan);
  assert.ok(list, "projection present");
  assert.deepEqual(
    list.map((r) => [r.taskUuid, r.containerKind, r.cleanupCandidate]),
    [
      [uuidFromLabel("hdr"), "document-header", false],
      [uuidFromLabel("rollup"), "rollup", false],
      [uuidFromLabel("hdr2"), "document-header", true],
    ],
    "plan-entry order; per-cell rows; cleanupCandidate iff match",
  );
  assert.equal(list[0].title, "001-alpha: Tasks: Alpha", "the screened display title rides the row");
  assert.equal(list[0].issueId, undefined);
  assert.equal(list[2].issueId, "issue-existing", "the cleanup candidate names the existing issue");
  assert.equal(list[2].teamKey, "acme");
  assert.equal(list[2].project, "proj-beta");

  const markdown = renderPlanReportMarkdown(buildPlanReportJson(plan));
  assert.match(markdown, /## Suppressed Containers/);
  assert.match(markdown, /Cleanup candidate/i);
  assert.match(markdown, /issue-existing/);
  assert.ok(!markdown.includes(RAW_BODY_TEXT), "SC-005: no placeholder body content in any artifact");

  // The report must satisfy the re-pinned schema (decision value + projection).
  const reportJson = JSON.parse(JSON.stringify(buildPlanReportJson(plan)));
  assertSchemaValid(reportJson);
});

test("C3.2 — suppressed duplicates never arm the census; real duplicates still report", () => {
  const dup = (uuid: string, feature: string, extra: Partial<PlanTaskEntry> = {}) =>
    suppressed({ taskUuid: uuidFromLabel(uuid), desiredTitle: "Tasks: Same title", featureName: feature, ...extra });
  const onlySuppressed = planOf([
    dup("a", "001-alpha"),
    dup("b", "002-beta"), // same normalized presented title, different features — suppressed
  ]);
  assert.equal((buildPlanReportJson(onlySuppressed) as unknown as { duplicateTitleCensus: { totalGroups: number } }).duplicateTitleCensus.totalGroups, 0, "suppressed cells never join the census");

  const withReal = planOf([
    dup("a", "001-alpha"),
    dup("b", "002-beta"),
    entry({ taskUuid: uuidFromLabel("c"), decision: "create", desiredTitle: "Shared: Same title", featureName: "003-gamma", filePath: "specs/003-gamma/tasks.md", routing: { teamKey: "acme", project: "proj-alpha", matchedPrefix: "specs/003", defaulted: false, tieBreak: "first-by-map-order" } }),
    entry({ taskUuid: uuidFromLabel("d"), decision: "create", desiredTitle: "Shared: Same title", featureName: "004-delta", filePath: "specs/004-delta/tasks.md", routing: { teamKey: "acme", project: "proj-alpha", matchedPrefix: "specs/004", defaulted: false, tieBreak: "first-by-map-order" } }),
  ]);
  const census = (buildPlanReportJson(withReal) as unknown as { duplicateTitleCensus: { totalGroups: number; projects: { groups: { featureNames: string[] }[] }[] } }).duplicateTitleCensus;
  assert.equal(census.totalGroups, 1, "exactly the REAL cross-feature duplicate arms the census");
  assert.deepEqual(census.projects[0].groups[0].featureNames, ["003-gamma", "004-delta"], "suppressed cells contribute nothing to the group");
});

// ─────────────────────────────────────── compact schema gate (T012-subset posture) ──
const schema = JSON.parse(
  readFileSync(
    new URL("specs/002-core-domain-contracts/contracts/plan-report.schema.json", `file://${fileURLToPath(new URL("../../../", import.meta.url))}`),
    "utf8",
  ),
) as JsonSchema;

interface JsonSchema {
  type?: string | string[];
  enum?: unknown[];
  required?: string[];
  additionalProperties?: boolean | JsonSchema;
  properties?: Record<string, JsonSchema>;
  items?: JsonSchema;
  $ref?: string;
  [key: string]: unknown;
}

function validateInto(value: unknown, s: JsonSchema, root: JsonSchema, path: string, errors: string[]): void {
  if (s.$ref) {
    const target = (root as { $defs?: Record<string, JsonSchema> }).$defs?.[/^#\/\$defs\/(.+)$/.exec(s.$ref)![1]];
    assert.ok(target, `unresolved $ref: ${s.$ref}`);
    validateInto(value, target, root, path, errors);
    return;
  }
  if (s.enum && !s.enum.includes(value)) errors.push(`${path}: must be one of ${JSON.stringify(s.enum)}`);
  const types = s.type === undefined ? undefined : Array.isArray(s.type) ? s.type : [s.type];
  if (types) {
    const rawType = value === null ? "null" : Array.isArray(value) ? "array" : typeof value;
    const actual = rawType === "number" && Number.isInteger(value as number) ? "integer" : rawType;
    if (!types.includes(actual) && !(actual === "integer" && types.includes("number"))) {
      errors.push(`${path}: expected ${types.join("|")}, got ${rawType}`);
      return;
    }
  }
  if (Array.isArray(value) && s.items) value.forEach((v, i) => validateInto(v, s.items as JsonSchema, root, `${path}[${i}]`, errors));
  if (value !== null && typeof value === "object" && !Array.isArray(value)) {
    const obj = value as Record<string, unknown>;
    for (const key of s.required ?? []) if (!(key in obj)) errors.push(`${path}: missing required '${key}'`);
    const props = s.properties ?? {};
    for (const [key, v] of Object.entries(obj)) {
      if (props[key]) validateInto(v, props[key], root, `${path}.${key}`, errors);
      else if (s.additionalProperties === false) errors.push(`${path}: additional property '${key}' not allowed`);
    }
  }
}

function assertSchemaValid(reportJson: unknown): void {
  const errors: string[] = [];
  validateInto(reportJson, schema, schema, "$", errors);
  // The compact subset skips pattern/format/date-time keys the full T012 validator pins;
  // the remaining structural guarantees are what A-036-3 touches.
  assert.deepEqual(errors, [], "report with suppressed rows must conform to plan-report.schema.json:\n" + errors.join("\n"));
}

// ── 037 T012 [US3] — open-spec ledger semantics (contracts/openspec-container-
// recognition.md C5; data-model DM4/DM5; SC-004 accounting completeness) ──────────────

const OS_FILE = "openspec/changes/add-tool-command-surface-capabilities/tasks.md";
const OS_FEATURE = "add-tool-command-surface-capabilities";

function openSpecSuppressed(
  over: Partial<PlanTaskEntry> & Pick<PlanTaskEntry, "taskUuid">,
): PlanTaskEntry {
  return suppressed({
    filePath: OS_FILE,
    frameworkId: "open-spec",
    featureName: OS_FEATURE,
    containerKind: "rollup",
    desiredTitle: `${OS_FEATURE}: Tasks`,
    ...over,
  });
}

test("037 C5.1 — open-spec rows account for every suppressed cell; a title-lane pairing NEVER flags (identity-anchor posture)", () => {
  const plan = planOf([
    // rollup suppressed with no match at all: listed, not a candidate (SC-004 accounting).
    openSpecSuppressed({ taskUuid: uuidFromLabel("os-rollup") }),
    // group suppressed with a TITLE-LANE pairing (no durableIdentity): may pair, never flags.
    openSpecSuppressed({
      taskUuid: uuidFromLabel("os-group"),
      containerKind: "group",
      desiredTitle: `${OS_FEATURE}: Tasks`,
      match: {
        taskUuid: uuidFromLabel("os-group"),
        issueId: "issue-title-lane",
        score: 90,
        margin: 40,
        confidence: "high",
        durableIdentity: false,
        reasons: ["title-exact"],
        alternatives: [],
      },
    }),
    // rollup with the durable anchor: THE candidate.
    openSpecSuppressed({
      taskUuid: uuidFromLabel("os-legacy"),
      match: {
        taskUuid: uuidFromLabel("os-legacy"),
        issueId: "issue-anchored",
        score: 200,
        margin: 120,
        confidence: "high",
        durableIdentity: true,
        reasons: ["durable-uuid"],
        alternatives: [],
      },
    }),
  ]);
  const list = rows(plan);
  assert.ok(list, "projection present");
  assert.equal(list.length, 3, "every suppressed open-spec cell yields exactly one row — none silently drops");
  assert.deepEqual(
    list.map((r) => [r.containerKind, r.cleanupCandidate]),
    [
      ["rollup", false],
      ["group", false],
      ["rollup", true],
    ],
    "C5.1 verbatim: title-lane pairings NEVER flag; only the durable-identity anchor raises cleanupCandidate",
  );
  assert.equal(list[0].title, `${OS_FEATURE}: Tasks`, "the composed reported title surfaces for reconciliation");
  assert.equal(list[0].issueId, undefined);
  assert.equal(list[1].issueId, undefined, "a title-lane issue is not named on the row either");
  assert.equal(list[2].issueId, "issue-anchored");
  assertSchemaValid(buildPlanReportJson(plan));
});
