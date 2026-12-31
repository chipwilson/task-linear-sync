/**
 * 037 T004 [P] — the OpenSpec extraction-tagging matrix (research R2 S1–S5/S8;
 * contracts/openspec-container-recognition.md C2; data-model DM1/DM2).
 *
 * Pure unit tier (extract-document-header.test.ts precedent): inline content through
 * `parseTaskFile` with an open-spec fixture adapter carrying `structuralHeadings: true`
 * — the shape the shipped `open-spec` built-in row declares (pinned here directly
 * against `openSpecConventions`). Tag vocabulary is policy-independent (036 V3): parse
 * output is byte-identical under `suppress` and `issues`.
 */
import { test } from "node:test";
import assert from "node:assert/strict";

import { parseTaskFile } from "task-linear-sync/parsing";
import type { TaskFileAdapter } from "task-linear-sync/parsing";
import type { Task } from "task-linear-sync/domain";

import { SYNTHESIZED_ROLLUP_TITLE } from "../../src/parsing/extract.js";
import { openSpecConventions } from "../../src/discovery/adapters/open-spec.js";
import { makeTestConfig, openSpecFixtureAdapter } from "../helpers/parsing-fixtures.js";

const PATH = "openspec/changes/add-tool-command-surface-capabilities/tasks.md";
const structural = { ...openSpecFixtureAdapter, structuralHeadings: true } satisfies TaskFileAdapter;

const HEADING_LED = [
  "# Tasks", // line 1 — the S1 document-title heading (level 1, grammar-matching, no id)
  "",
  "Spec: add-tool-command-surface-capabilities",
  "Created: 2026-11-30",
  "",
  "## 1. Add tool command surface types",
  "",
  "- [ ] 1.1 Create the ToolCommandSurface type",
].join("\n");

const HEADING_LESS = [
  "## 1. Add tool command surface types", // opens DIRECTLY at a section — no list-title heading
  "",
  "- [ ] 1.1 Create the ToolCommandSurface type",
].join("\n");

const GROUPS_DOC = [
  "## Follow-up hardening", // id-less group (no digit ⇒ no word-form id either)
  "",
  "- [ ] Backfill integration coverage",
  "",
  "# Tasks", // MID-file level-1 heading — C2.9: classifies by id-lessness (group), never S1
  "",
  "- [ ] Tasks", // C2.8: container-vocabulary text never changes a checklist record's class
  "",
  "## 2.1: Create schema", // ID-bearing — names actual work (C2.4 pin)
  "",
  "- [ ] 2.1.1 Add the migrations table",
].join("\n");

function tasksAt(
  content: string,
  adapter: TaskFileAdapter = structural,
  policy?: "suppress" | "issues",
): readonly Task[] {
  const config = policy === undefined ? makeTestConfig() : makeTestConfig({ containerIssuePolicy: policy });
  return parseTaskFile(PATH, content, adapter, config).file.tasks;
}

test("the shipped open-spec row declares structuralHeadings (the container policy applies)", () => {
  assert.equal(openSpecConventions.structuralHeadings, true, "R2 precondition");
});

test("S1 — document-leading '# Tasks' yields the single rollup tagged BOTH rollup AND documentHeader; metadata lines are never tasks", () => {
  const tasks = tasksAt(HEADING_LED);
  const rollup = tasks.find((t) => t.lineNumber === 1);
  assert.ok(rollup, "the title heading is the file's rollup draft");
  assert.equal(rollup.structuralRole, "rollup");
  assert.equal(rollup.documentHeader, true, "a structural rollup FROM the title heading carries BOTH tags (036 R4)");
  assert.equal(rollup.title, "Tasks");
  // S6: the metadata block beneath the heading stays document structure, never a draft.
  assert.equal(tasks.find((t) => t.title === "Spec: add-tool-command-surface-capabilities"), undefined);
  assert.equal(tasks.find((t) => t.title === "Created: 2026-11-30"), undefined);
  // S5: the checkbox is never container-tagged.
  const leaf = tasks.find((t) => (t.title ?? "").includes("Create the ToolCommandSurface type"));
  assert.ok(leaf, "the checkbox task stands");
  assert.equal(leaf.structuralRole, undefined);
  assert.notEqual(leaf.documentHeader, true);
});

test("S2 — a heading-less file synthesizes the rollup: base title 'Tasks', line 0, NO documentHeader", () => {
  const tasks = tasksAt(HEADING_LESS);
  const synth = tasks.find((t) => t.structuralRole === "rollup");
  assert.ok(synth, "no list-title heading ⇒ the rollup synthesizes as the FIRST draft");
  assert.equal(synth.lineNumber, 0, "it has no line of its own (never renders back)");
  assert.equal(synth.title, SYNTHESIZED_ROLLUP_TITLE);
  assert.equal(SYNTHESIZED_ROLLUP_TITLE, "Tasks", "the base title composing into the reported '<change-id>: Tasks' artifact");
  assert.notEqual(synth.documentHeader, true, "a synthesized rollup carries structuralRole only (036 V2)");
  assert.ok(synth.childUuids.length > 0, "it adopts the parentless drafts");
});

test("S3/S4/S5 — id-less groups (incl. the MID-file '# Tasks') tag group without ids; ID-bearing headings carry localTaskId; checklists stay untagged", () => {
  const tasks = tasksAt(GROUPS_DOC);
  const followUp = tasks.find((t) => t.lineNumber === 1);
  assert.ok(followUp);
  assert.equal(followUp.structuralRole, "group", "`## Follow-up hardening` is an id-less group");
  assert.equal(followUp.localTaskId, undefined);

  const mid = tasks.find((t) => t.lineNumber === 5);
  assert.ok(mid, "the mid-file '# Tasks' heading is a draft");
  assert.equal(mid.structuralRole, "group", "C2.9: a mid-file level-1 heading classifies by id-lessness, never S1");
  assert.notEqual(mid.documentHeader, true, "S1 requires the document-leading position");

  const work = tasks.find((t) => t.lineNumber === 9);
  assert.ok(work);
  assert.equal(work.localTaskId, "2.1", "C2.4: the ID-bearing heading names actual work in the task-id vocabulary");

  const checkboxTasks = tasks.filter((t) => t.checked !== undefined);
  assert.ok(checkboxTasks.some((t) => t.title === "Tasks"), "C2.8: the checkbox literally titled 'Tasks' is a checklist record");
  for (const t of checkboxTasks) {
    assert.equal(t.structuralRole, undefined, "checkbox drafts are never containers");
    assert.notEqual(t.documentHeader, true);
  }
});

test("S8 — fenced '#' lines never classify: no draft, no title-heading candidacy", () => {
  const fenced = tasksAt(["```", "# Tasks", "```", "", "## 1. Real section", "", "- [ ] 1.1 Work"].join("\n"));
  assert.equal(fenced.find((t) => t.lineNumber === 2), undefined, "the fenced '# Tasks' line is non-task text");
  assert.ok(fenced.find((t) => t.structuralRole === "rollup"), "the rollup still synthesizes below the fence");
});

test("policy-independent (036 V3) — parse output is byte-identical under 'suppress' and 'issues'", () => {
  for (const doc of [HEADING_LED, HEADING_LESS, GROUPS_DOC]) {
    assert.equal(
      JSON.stringify(tasksAt(doc, structural, "suppress")),
      JSON.stringify(tasksAt(doc, structural, "issues")),
      "the disposition never reaches extraction — the tag set is stable",
    );
  }
});
