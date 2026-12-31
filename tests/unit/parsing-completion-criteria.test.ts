/**
 * T009 [P] [US1] — criteria-conjunction unit tests (contracts/completion-derivation.md
 * C2; data-model.md §7). `S` = the checkbox lines of drafts FOLDED INTO the heading task
 * by the depth cap, attributed through folded parents to the NEAREST SURVIVING ANCESTOR:
 * |S| ≥ 1 ∧ all checked ⇒ `completionSignal = "criteria"`; one unchecked ⇒ silence
 * (marker still applies); |S| = 0 ⇒ never vacuous "all checked"; surviving children are
 * assessed per child, never against the parent (the `maxTaskIssueDepth: 2` corpus pins
 * re-attribution); summary/rollup/placeholder exclusions and the heading's own line sit
 * outside `S`; structural containers never complete from their (surviving) children.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { loadConfig } from "task-linear-sync/config";
import { parseTaskFile } from "task-linear-sync/parsing";
import type { TaskFileAdapter } from "task-linear-sync/parsing";
import { builtInAdapters } from "task-linear-sync/discovery";
import type { Task } from "task-linear-sync/domain";

const SPEC_KIT = builtInAdapters["spec-kit"] as unknown as TaskFileAdapter;
const KIRO = builtInAdapters["kiro"] as unknown as TaskFileAdapter;

const CONFIG = loadConfig({});
const CONFIG_CAP2 = loadConfig({ overrides: { maxTaskIssueDepth: 2 } });

const LEGACY = join("tests", "fixtures", "034-completion", "spec-kit-legacy", "specs", "001-legacy", "tasks.md");
const CAPPED = join("tests", "fixtures", "034-completion", "capped-depth", "specs", "001-legacy", "tasks.md");

function parseSpecKit(content: string, config = CONFIG): readonly Task[] {
  return parseTaskFile("specs/001-legacy/tasks.md", content, SPEC_KIT, config).file.tasks;
}

function byId(tasks: readonly Task[], id: string): Task {
  const task = tasks.find((t) => t.localTaskId === id);
  assert.ok(task, `task ${id} present`);
  return task;
}

// ── corpus: the flat default cap (criteria ARE folded) ───────────────────────

test("C2.1 — all-checked folded criteria fire the criteria signal", () => {
  const tasks = parseSpecKit(readFileSync(LEGACY, "utf8"));
  assert.equal(byId(tasks, "T002").completionSignal, "criteria");
});

test("C2.2 — one unchecked criterion silences the conjunction", () => {
  const tasks = parseSpecKit(readFileSync(LEGACY, "utf8"));
  assert.equal(byId(tasks, "T003").completionSignal, undefined);
});

test("C2.2 — an unchecked set never cancels a marker (OR semantics of the convention)", () => {
  const tasks = parseSpecKit(
    ["### T001: Marked but unfinished ✅", "- [x] done thing", "- [ ] open thing", ""].join("\n"),
  );
  assert.equal(byId(tasks, "T001").completionSignal, "marker");
});

test("C2.3 — no criteria at all is NO signal, never vacuous 'all checked'", () => {
  const tasks = parseSpecKit(readFileSync(LEGACY, "utf8"));
  assert.equal(byId(tasks, "T004").completionSignal, undefined);
});

// ── C2.4 — depth-cap re-attribution (nearest surviving ancestor) ─────────────

test("C2.4 — cap 1: the capped-depth file's criteria fold into the parent (criteria fires)", () => {
  const tasks = parseSpecKit(readFileSync(CAPPED, "utf8"), CONFIG);
  assert.equal(byId(tasks, "T002").completionSignal, "criteria");
});

test("C2.4 — cap 2: criteria are SURVIVING child tasks ⇒ parent sees |S| = 0", () => {
  const tasks = parseSpecKit(readFileSync(CAPPED, "utf8"), CONFIG_CAP2);
  const parent = byId(tasks, "T002");
  assert.equal(parent.completionSignal, undefined, "the parent completes only via marker/status at cap 2");
  const child = tasks.find((t) => t.title === "Add the entrypoint");
  assert.ok(child, "the criterion survives as its own task");
  assert.equal(child.checked, true);
});

test("C2.1 attribution — a folded depth-3 grandchild belongs to its depth-2 parent, NOT the grandparent heading", () => {
  const tasks = parseSpecKit(readFileSync(CAPPED, "utf8"), CONFIG_CAP2);
  // The only folded line is the grandchild under "Add the entrypoint"; attributing it to
  // the heading would light T002 up — it must not (checked above), and the child is a
  // checklist task, so C2 records nothing for it either.
  const child = tasks.find((t) => t.title === "Add the entrypoint");
  assert.ok(child && child.kind === "checklist");
  assert.equal(child.completionSignal, undefined, "C2 is a heading-task rule — checklist tasks never gain criteria signals");
});

test("C2.4 — surviving children are never criteria for the parent (cap 2, all-checked set)", () => {
  const tasks = parseSpecKit(
    ["### T001: Parent", "- [x] child one", "- [x] child two", ""].join("\n"),
    CONFIG_CAP2,
  );
  assert.equal(byId(tasks, "T001").completionSignal, undefined);
  assert.equal(tasks.filter((t) => t.kind === "checklist").length, 2, "both children survive the cap");
});

// ── C2.5 — exclusions stay outside S ─────────────────────────────────────────

test("C2.5 — summary-section checkboxes never count toward S", () => {
  const tasks = parseSpecKit(
    [
      "### T001: Heading before a summary section",
      "## Summary",
      "- [x] summary bullet (excluded — never a criterion)",
      "",
    ].join("\n"),
  );
  assert.equal(byId(tasks, "T001").completionSignal, undefined);
});

test("C2.5 — rollup-pattern checkboxes never count toward S", () => {
  const tasks = parseSpecKit(
    ["### T001: Heading", "- [x] parent rollup summary line", ""].join("\n"), // rollupPattern: \b(?:parent|roll-?up)\b
  );
  assert.equal(byId(tasks, "T001").completionSignal, undefined);
});

test("C2.5 — fenced pseudo-checkboxes never count toward S", () => {
  const tasks = parseSpecKit(
    ["### T001: Heading", "```md", "- [x] fenced decoy", "```", ""].join("\n"),
  );
  assert.equal(byId(tasks, "T001").completionSignal, undefined);
});

// ── structural containers (data-model §7) ────────────────────────────────────

test("data-model §7 — a structural container never completes from its surviving children (kiro)", () => {
  const content = [
    "# Tasks",
    "## 1.0: Group heading",
    "- [x] 1.1: child task",
    "- [x] 1.2: sibling task",
    "",
  ].join("\n");
  const result = parseTaskFile(".kiro/specs/feature/tasks.md", content, KIRO, CONFIG);
  const container = result.file.tasks.find((t) => t.structuralRole === "group");
  assert.ok(container, "the group heading is a container task under the container policy");
  assert.equal(container.completionSignal, undefined, "children are surviving subtasks — never criteria for the container");
});
