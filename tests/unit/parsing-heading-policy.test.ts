/**
 * 031 T018 [P] [US2] — extraction policy table (contracts/heading-task-policy.md C3
 * verbatim + C4.2; data-model §3; quickstart scenario c). Pure parse-lane pins over a
 * structural fixture adapter (kiro-shaped grammar + `structuralHeadings: true`):
 *
 *  - `container` — the 021-C1 document-title heading becomes the file's SINGLE rollup
 *    draft (first in file order); other grammar-matching headings become `group` drafts
 *    keeping their grammar-id prefix in the title span; checkbox items are leaves;
 *    rollup is the parent of every group and top-level leaf;
 *  - rollup synthesis with base title `Tasks` when the file has no title heading;
 *  - `structure` — same single rollup, NO group drafts; the group heading's title span
 *    rides the section's checkbox drafts as `groupHeading` (section resets at the next
 *    group heading; leaves above the first group heading carry none);
 *  - C4.2 — the checkbox-leaf set is IDENTICAL between policies; containers never fold
 *    and never count toward leaf depth (leaf depth = 1 + enclosing CHECKLIST chain only);
 *  - non-structural adapters keep byte-unchanged 0.13.x heading treatment under either
 *    policy value (C2.2).
 */
import { test } from "node:test";
import assert from "node:assert/strict";

import { parseTaskFile } from "task-linear-sync/parsing";
import type { TaskFileAdapter } from "task-linear-sync/parsing";
import type { Task } from "task-linear-sync/domain";

import { kiroFixtureAdapter, makeTestConfig } from "../helpers/parsing-fixtures.js";

const structural = { ...kiroFixtureAdapter, structuralHeadings: true } satisfies TaskFileAdapter;
const FILE = ".kiro/specs/auth/tasks.md";

const CC_SDD = [
  "# Implementation Plan",
  "",
  "## 1. Database changes",
  "",
  "- [ ] Add migration",
  "  - [ ] Backfill rows",
  "",
  "## Rollout",
  "",
  "- [ ] Ship flag",
  "",
].join("\n");

const parse = (content: string, adapter: TaskFileAdapter, policy: "container" | "structure", filePath = FILE) =>
  parseTaskFile(filePath, content, adapter, makeTestConfig({ headingTaskPolicy: policy }));

const byTitle = (tasks: readonly Task[], title: string): Task | undefined => tasks.find((t) => t.title === title);

test("031 C3 container — one rollup + group drafts + leaves, rollup parents every group and top-level leaf", () => {
  const { file } = parse(CC_SDD, structural, "container");
  const surviving = file.tasks;
  const rollup = surviving[0];
  assert.ok(rollup, "the file's first task exists");
  assert.equal(rollup.title, "Implementation Plan", "rollup title = the document-title heading's title span");
  assert.equal(rollup.structuralRole, "rollup");
  assert.equal(rollup.parentUuid, undefined, "the rollup is the tree root");

  const group1 = byTitle(surviving, "1. Database changes");
  assert.ok(group1, "group draft keeps the grammar-id prefix in the title span (data-model §5)");
  assert.equal(group1.structuralRole, "group");
  assert.equal(group1.localTaskId, "1");
  assert.equal(group1.parentUuid, rollup.stableUuid, "the rollup is the parent of every group");

  const leaf = byTitle(surviving, "Add migration");
  assert.ok(leaf);
  assert.equal(leaf.structuralRole, undefined, "checkbox leaves carry no role");
  assert.equal(leaf.parentUuid, group1.stableUuid, "the section group is the leaf parent");

  const group2 = byTitle(surviving, "Rollout");
  assert.ok(group2);
  assert.equal(group2.structuralRole, "group");
  const ship = byTitle(surviving, "Ship flag");
  assert.ok(ship);
  assert.equal(ship.parentUuid, group2.stableUuid);

  // C4.2 depth: containers never fold at the default cap 1, leaf depth = 1 + CHECKLIST chain
  // only — `Backfill rows` is the single over-cap checklist draft.
  const foldedTitles = parse(CC_SDD, structural, "container").exclusions.filter((e) => e.reason === "depth-folded");
  assert.equal(foldedTitles.length, 1);
  assert.match(foldedTitles[0]?.text ?? "", /Backfill rows/u);
  assert.ok(byTitle(surviving, "Add migration"), "a top-level checkbox under a group SURVIVES the default cap");
});

test("031 C3 structure — same single rollup, no group drafts, groupHeading rides the section's leaves", () => {
  const { file } = parse(CC_SDD, structural, "structure");
  const rollup = file.tasks[0];
  assert.ok(rollup);
  assert.equal(rollup.structuralRole, "rollup", "the rollup statement is unconditional (C3)");
  assert.ok(!file.tasks.some((t) => t.structuralRole === "group"), "structure mode creates no group drafts");
  assert.ok(!file.tasks.some((t) => t.title === "1. Database changes" || t.title === "Rollout"), "group headings are not tasks");

  const leaf = byTitle(file.tasks, "Add migration");
  assert.ok(leaf);
  assert.equal(leaf.groupHeading, "1. Database changes", "the group heading's title span rides the leaf");
  assert.equal(leaf.parentUuid, rollup.stableUuid, "under structure the leaves parent directly to the rollup");
  const ship = byTitle(file.tasks, "Ship flag");
  assert.equal(ship?.groupHeading, "Rollout");
});

test("031 C4.2 — the checkbox-leaf set is identical between policy values (grammar freeze)", () => {
  const leavesOf = (policy: "container" | "structure") => {
    const { file, exclusions } = parse(CC_SDD, structural, policy);
    const checklist = file.tasks.filter((t) => t.kind === "checklist").map((t) => `${t.lineNumber}:${t.title}`).sort();
    const folded = exclusions.filter((e) => e.reason === "depth-folded").map((e) => `${e.lineNumber}`).sort();
    return JSON.stringify({ checklist, folded });
  };
  assert.equal(leavesOf("container"), leavesOf("structure"), "same leaves, same fold points, both policies");
});

test("031 spec edge — no list-title heading: the rollup synthesizes with base title 'Tasks' (first draft, parent of all)", () => {
  const content = "## 1. Database changes\n\n- [ ] Add migration\n";
  const { file } = parse(content, structural, "container");
  const rollup = file.tasks[0];
  assert.ok(rollup);
  assert.equal(rollup.structuralRole, "rollup");
  assert.equal(rollup.title, "Tasks", "deterministic synthesis when no title heading exists");
  const group = byTitle(file.tasks, "1. Database changes");
  assert.equal(group?.parentUuid, rollup.stableUuid);
  const leaf = byTitle(file.tasks, "Add migration");
  assert.equal(leaf?.parentUuid, group?.stableUuid);
});

test("031 — checkbox-only structural file: synthesized rollup parents the top-level leaves", () => {
  const { file } = parse("- [ ] One\n- [ ] Two\n", structural, "container");
  assert.equal(file.tasks[0]?.title, "Tasks");
  assert.equal(file.tasks[0]?.structuralRole, "rollup");
  assert.equal(file.tasks[1]?.parentUuid, file.tasks[0]?.stableUuid, "top-level checkbox parent = rollup (C1 tree)");
  assert.equal(file.tasks[2]?.parentUuid, file.tasks[0]?.stableUuid);
});

test("031 — a file with zero extractable items yields no rollup and no tasks", () => {
  const { file } = parse("just prose, no tasks at all\n", structural, "container");
  assert.deepEqual(file.tasks, [], "nothing to lead ⇒ no rollup invented");
});

test("031 C2.2 — non-structural adapters keep byte-unchanged 0.13.x heading treatment under BOTH policies", () => {
  for (const policy of ["container", "structure"] as const) {
    const baseline = parse(CC_SDD, kiroFixtureAdapter, "container"); // 0.13.x behavior
    const underPolicy = parse(CC_SDD, kiroFixtureAdapter, policy);
    assert.deepEqual(underPolicy.file, baseline.file, `policy '${policy}' has no effect without the flag`);
    assert.ok(baseline.file.tasks.every((t) => t.structuralRole === undefined && t.groupHeading === undefined), "no roles, no metadata");
    assert.ok(baseline.file.tasks.some((t) => t.title === "Database changes"), "0.13.x title span (id stripped by the grammar) — no rollup, no synthesis");
  }
});

test("031 — phase/summary organizer headings stay non-tasks under the policy", () => {
  const content = [
    "# Implementation Plan",
    "",
    "## Phase 1: Foundations",
    "",
    "## Summary",
    "",
    "- [ ] Excluded note",
    "",
    "## 2. Real work",
    "",
    "- [ ] Do it",
    "",
  ].join("\n");
  const { file, exclusions } = parse(content, structural, "container");
  assert.ok(!file.tasks.some((t) => /Phase|Summary/i.test(t.title)), "organizers are never drafts");
  assert.ok(exclusions.some((e) => e.reason === "summary-section" && /Excluded note/u.test(e.text)));
  const group = byTitle(file.tasks, "2. Real work");
  assert.ok(group, "grammar-matching non-organizer headings still become groups");
  assert.equal(file.tasks[0]?.structuralRole, "rollup");
});

test("031 C4.2 — containers never fold even under the tightest cap; deep checklist chains still do", () => {
  const deep = ["# Plan", "", "## 1. Group", "", "- [ ] Leaf", "  - [ ] Child", "    - [ ] Grandchild", ""].join("\n");
  const { file, exclusions } = parse(deep, structural, "container");
  assert.ok(file.tasks.some((t) => t.structuralRole === "rollup"), "rollup survives");
  assert.ok(file.tasks.some((t) => t.structuralRole === "group"), "group survives");
  assert.ok(file.tasks.some((t) => t.title === "Leaf"), "depth-1 leaf survives the default cap 1");
  const folded = exclusions.filter((e) => e.reason === "depth-folded");
  assert.equal(folded.length, 2, "Child + Grandchild fold — the CHECKLIST chain budget is unchanged");
});
