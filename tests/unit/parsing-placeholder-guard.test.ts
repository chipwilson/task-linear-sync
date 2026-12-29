/**
 * 031 T030 [P] [US3] — placeholder immunity (research R7; contracts/heading-task-policy.md
 * C4.3 verbatim; FR-009): a heading title span or checkbox title that is "empty after
 * HTML-comment + whitespace removal yields an exclusion (`reason: "placeholder"`), never
 * a draft — under EVERY adapter and policy." The strip runs AFTER issue-ref cleaning;
 * the heading line REMAINS document structure (extent/section binding unchanged), and a
 * structural file whose only heading is a placeholder still synthesizes the rollup.
 * The engine lane (apply creates zero issues from the placeholder file) is pinned by
 * `engine-openspec-corpus.test.ts` (the `_scratch` placeholder world member).
 */
import { test } from "node:test";
import assert from "node:assert/strict";

import { parseTaskFile } from "task-linear-sync/parsing";
import type { TaskFileAdapter } from "task-linear-sync/parsing";

import { genericFixtureAdapter, kiroFixtureAdapter, makeTestConfig } from "../helpers/parsing-fixtures.js";

const structural = { ...kiroFixtureAdapter, structuralHeadings: true } satisfies TaskFileAdapter;
const FILE = "docs/notes/tasks.md";
const SFILE = ".kiro/specs/auth/tasks.md";

const parse = (content: string, adapter: TaskFileAdapter = genericFixtureAdapter, policy: "container" | "structure" = "container") =>
  parseTaskFile(adapter === structural ? SFILE : FILE, content, adapter, makeTestConfig({ headingTaskPolicy: policy }));

test("031 C4.3: a comment-only title heading or checkbox never yields a draft (generic adapter)", () => {
  const { file, exclusions } = parse("# <!-- Task Group Name -->\n\n- [ ] <!-- Task Group Name -->\n");
  assert.deepEqual(file.tasks, [], "zero tasks — placeholders are never drafts (FR-009)");
  const reasons = exclusions.filter((e) => e.reason === "placeholder");
  assert.equal(reasons.length, 2, "one heading + one checklist placeholder exclusion");
  assert.deepEqual(
    [...reasons].sort((a, b) => a.lineNumber - b.lineNumber).map((e) => e.kind),
    ["heading", "checklist"],
  );
});

test("031 C4.3: the same under a structural adapter — both policies", () => {
  for (const policy of ["container", "structure"] as const) {
    const { file, exclusions } = parse("# <!-- Task Group Name -->\n\n- [ ] <!-- Task Group Name -->\n", structural, policy);
    const placeholders = exclusions.filter((e) => e.reason === "placeholder");
    assert.equal(placeholders.length, 2, `${policy}: heading + checkbox placeholders recorded`);
    // research R7: "a rollup synthesizes if the file's only heading was a placeholder" —
    // with the placeholder title heading gone, the real question is whether ANY item
    // survives: here nothing does, so no rollup is invented for an empty task list.
    assert.equal(file.tasks.filter((t) => t.structuralRole === "rollup").length, 0, `${policy}: nothing to lead, no rollup`);
  }
});

test("031 C4.3: a real checkbox next to a placeholder heading — rollup still synthesizes, the line still binds structure", () => {
  const content = "# <!-- Task Group Name -->\n\n## 1. Real work\n\n- [ ] Do it\n";
  const { file, exclusions } = parse(content, structural, "container");
  assert.ok(exclusions.some((e) => e.reason === "placeholder" && e.kind === "heading" && e.lineNumber === 1), "the placeholder title heading is excluded");
  const rollup = file.tasks[0];
  assert.equal(rollup?.structuralRole, "rollup", "the rollup synthesizes when the file's only title heading was a placeholder");
  assert.equal(rollup?.title, "Tasks");
  const leaf = file.tasks.find((t) => t.title === "Do it");
  assert.equal(leaf?.parentUuid, file.tasks.find((t) => t.title === "1. Real work")?.stableUuid, "the real group still parents the leaf");
});

test("031 C4.3: titles with comments AND text are untouched (never over-eager) — only empty-after-strip is a placeholder", () => {
  const { file, exclusions } = parse("- [ ] Ship <!-- behind the flag --> the release\n\n- [x] <!-- A --> Done part\n");
  assert.deepEqual(
    file.tasks.map((t) => t.title),
    ["Ship <!-- behind the flag --> the release", "<!-- A --> Done part"],
    "0.13.x title bytes preserved — the guard only RECOGNIZES, it never rewrites",
  );
  assert.equal(exclusions.filter((e) => e.reason === "placeholder").length, 0);
});

test("031 C4.3: the strip runs AFTER issue-ref cleaning — a bare ref + comment is a placeholder", () => {
  const cfg = makeTestConfig();
  const { file, exclusions } = parse(`- [ ] [${cfg.confirmationKey}-7] <!-- Task Group Name -->\n`);
  assert.deepEqual(file.tasks, [], "ref + comment is empty content after both strips");
  assert.equal(exclusions.filter((e) => e.reason === "placeholder").length, 1);
});

test("031 C4.3: under `structure`, a placeholder checkbox earns the exclusion while the section keeps its groupHeading metadata", () => {
  const content = "# Plan\n\n## 1. Group\n\n- [ ] <!-- Task Group Name -->\n\n- [ ] Real\n";
  const { file, exclusions } = parse(content, structural, "structure");
  assert.equal(exclusions.filter((e) => e.reason === "placeholder").length, 1);
  const real = file.tasks.find((t) => t.title === "Real");
  assert.equal(real?.groupHeading, "1. Group", "section metadata unaffected by the placeholder leaf");
});

test("031 C4.3: multi-comment titles with text stay real drafts, bytes verbatim", () => {
  const { file } = parse("- [ ] <!-- a --><!-- b --> Wire <!-- c --> the wire\n");
  assert.deepEqual(file.tasks.map((t) => t.title), ["<!-- a --><!-- b --> Wire <!-- c --> the wire"]);
});
