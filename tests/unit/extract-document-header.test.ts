/**
 * 036 T008 [P] [US1] — the `documentHeader` extraction tag (contracts/
 * container-issue-policy.md C2; data-model E1 V1–V3 verbatim; research R4).
 *
 * V1 — the tag is set iff the draft's line is the document-title heading (021 C1:
 *      "first non-blank/non-fenced line, ATX level 1, grammar-matching, yields no
 *      `Local_Task_ID`") "under EVERY adapter"; "mid-file level-1 headings, fenced `#`
 *      lines, and placeholder-title headings never gain the tag".
 * V2 — "a synthesized rollup (lineNumber 0) carries `structuralRole: \"rollup\"` but NOT
 *      `documentHeader` (no line of its own)". A structural rollup taken FROM the title
 *      heading carries BOTH (R4).
 * V3 — tagging is policy-independent: parse output is "byte-identical under `suppress`
 *      and `issues`".
 *
 * Pure unit tier: inline content through `parseTaskFile`, zero fixture I/O (021's
 * parsing-title-heading precedent).
 */
import { test } from "node:test";
import assert from "node:assert/strict";

import { parseTaskFile } from "task-linear-sync/parsing";
import type { TaskFileAdapter } from "task-linear-sync/parsing";
import type { Task } from "task-linear-sync/domain";

import { kiroFixtureAdapter, makeTestConfig, specKitFixtureAdapter } from "../helpers/parsing-fixtures.js";

const PATH = "specs/001-tasks-to-issues/tasks.md";
const structural = { ...kiroFixtureAdapter, structuralHeadings: true } satisfies TaskFileAdapter;

const HEADER_DOC = [
  "# Tasks: Tasks to Tracker Issues", // line 1 — the reported header
  "",
  "**Spec**: 001-tasks-to-issues",
  "**Created**: 2026-01-20",
  "**Total Tasks**: 35",
  "**Estimated Time**: 6-8 hours",
  "",
  "## Phase 1: Project Setup",
  "",
  "- [ ] T001 Create the scaffold",
  "- [ ] T002 Add the config file",
  "",
  "## Phase 2: Core",
  "",
  "- [ ] T003 Implement the engine",
].join("\n");

const tasksAt = (content: string, adapter: TaskFileAdapter, path = PATH, policy?: "suppress" | "issues"): readonly Task[] =>
  parseTaskFile(path, content, adapter, policy === undefined ? makeTestConfig() : makeTestConfig({ containerIssuePolicy: policy })).file.tasks;

test("V1 — spec-kit title heading is tagged documentHeader; children and metadata lines are not", () => {
  const tasks = tasksAt(HEADER_DOC, specKitFixtureAdapter);
  const header = tasks.find((t) => t.lineNumber === 1);
  assert.ok(header, "the title heading is a draft under the 0.13.x heading treatment");
  assert.equal(header.kind, "heading");
  assert.equal(header.documentHeader, true, "the document-title heading carries the 036 tag");

  // No other task — checkbox or heading — carries the tag:
  const others = tasks.filter((t) => t.lineNumber !== 1);
  assert.ok(others.length >= 3, "phases organize, tasks remain");
  for (const task of others) {
    assert.notEqual(task.documentHeader, true, `line ${task.lineNumber} is not the document title`);
  }
  // V1 "never gains the tag": a mid-file level-1 heading keeps ordinary treatment:
  const mid = tasksAt(
    ["# Tasks: First", "", "- [ ] T001 one", "", "# Tasks: Mid-file", "", "- [ ] T002 two"].join("\n"),
    specKitFixtureAdapter,
  );
  assert.equal(mid.find((t) => t.lineNumber === 1)?.documentHeader, true);
  assert.notEqual(mid.find((t) => t.lineNumber === 5)?.documentHeader, true, "mid-file level-1 is structure as before");
});

test("V1 — fenced `#` lines and placeholder-title headings never gain the tag", () => {
  const fenced = tasksAt(["```", "# Tasks: Fenced", "```", "", "- [ ] T001 real"].join("\n"), specKitFixtureAdapter);
  assert.equal(fenced.find((t) => t.lineNumber === 2), undefined, "fenced pseudo-tasks stay non-tasks (021 V2)");

  const placeholder = tasksAt(["# <!-- nothing -->", "", "- [ ] T001 real"].join("\n"), specKitFixtureAdapter);
  assert.equal(
    placeholder.find((t) => t.documentHeader === true),
    undefined,
    "a placeholder title heading is an exclusion, never a draft — so never tagged",
  );
});

test("V2/R4 — a structural rollup FROM the title heading carries BOTH tags; a synthesized rollup only structuralRole", () => {
  const both = tasksAt(HEADER_DOC, structural, ".kiro/specs/auth/tasks.md");
  const rollup = both.find((t) => t.structuralRole === "rollup");
  assert.ok(rollup, "the structural title heading is the file's single rollup");
  assert.equal(rollup.documentHeader, true, "structural rollups carry BOTH tags (R4)");

  const synthesized = tasksAt(["## 1. Database changes", "", "- [ ] T001 Add migration"].join("\n"), structural, ".kiro/specs/auth/tasks.md");
  const synth = synthesized.find((t) => t.structuralRole === "rollup");
  assert.ok(synth, "no title heading ⇒ synthesized rollup leads the list");
  assert.equal(synth.lineNumber, 0);
  assert.notEqual(synth.documentHeader, true, "a synthesized rollup has no line of its own — untagged (V2)");
});

test("V3 — parse output is byte-identical under 'suppress' and 'issues' (policy-independent tag)", () => {
  for (const [adapter, path] of [
    [specKitFixtureAdapter, PATH],
    [structural, ".kiro/specs/auth/tasks.md"],
  ] as const) {
    const suppress = JSON.stringify(tasksAt(HEADER_DOC, adapter, path, "suppress"));
    const issues = JSON.stringify(tasksAt(HEADER_DOC, adapter, path, "issues"));
    assert.equal(suppress, issues, "policy never reaches extraction — the tag set is stable");
    assert.ok(suppress.includes('"documentHeader":true'), "the tag IS present (both policies carry it)");
  }
});
