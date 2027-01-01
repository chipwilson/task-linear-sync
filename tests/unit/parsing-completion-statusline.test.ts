/**
 * T010 [P] [US1] — status-line unit tests (contracts/completion-derivation.md C3;
 * amendments 1–3). Grammar table (C3.1 variants + mid-sentence rejection +
 * first-line-wins), fence/child-region exclusion, normalization table (C3.2), the
 * complete six-class default-class table (C3.3), document-kind inertness (C3.5), and
 * parsing vocabulary-independence (C4.3 — parsing NEVER reads status-mapping config).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { loadConfig } from "task-linear-sync/config";
import {
  parseTaskFile,
  matchStatusLine,
  normalizeStatusValue,
  classifyStatusValue,
} from "task-linear-sync/parsing";
import type { TaskFileAdapter } from "task-linear-sync/parsing";
import { builtInAdapters } from "task-linear-sync/discovery";
import type { Task } from "task-linear-sync/domain";

const SPEC_KIT = builtInAdapters["spec-kit"] as unknown as TaskFileAdapter;
const SPEC_KITTY = builtInAdapters["spec-kitty"] as unknown as TaskFileAdapter;

const CONFIG = loadConfig({});
const CONFIG_CAP2 = loadConfig({ overrides: { maxTaskIssueDepth: 2 } });
const FIXTURE = join("tests", "fixtures", "034-completion", "status-lines", "tasks.md");

function parse(content: string, config = CONFIG): readonly Task[] {
  return parseTaskFile("specs/034-status/tasks.md", content, SPEC_KIT, config).file.tasks;
}

function byId(tasks: readonly Task[], id: string): Task {
  const task = tasks.find((t) => t.localTaskId === id);
  assert.ok(task, `task ${id} present`);
  return task;
}

// ── C3.1 — line grammar table ────────────────────────────────────────────────

test("C3.1 — matching forms", () => {
  assert.equal(matchStatusLine("- Status: ✅ Complete"), "✅ Complete");
  assert.equal(matchStatusLine("- **Status:** ✅ Complete"), "✅ Complete");
  assert.equal(matchStatusLine("**Status**: Done"), "Done");
  assert.equal(matchStatusLine("Status: In Review"), "In Review");
  assert.equal(matchStatusLine("   * Status: __WIP__"), "__WIP__");
  assert.equal(matchStatusLine("+ status: todo"), "todo", "case-insensitive label");
  assert.equal(matchStatusLine("\t- STATUS: Done"), "Done");
});

test("C3.1 — non-matching forms are ordinary content", () => {
  assert.equal(matchStatusLine("Some note about status: fine"), undefined, "the label must start the line");
  assert.equal(matchStatusLine("- Status:"), undefined, "empty value ⇒ not a status line");
  assert.equal(matchStatusLine("- Status:   "), undefined);
  assert.equal(matchStatusLine("- statusly: fine"), undefined);
  assert.equal(matchStatusLine("| Status: table cell |"), undefined, "not a bullet/emphasis/label prefix");
});

// ── C3.2 — normalization table ───────────────────────────────────────────────

test("C3.2 — emoji, emphasis, punctuation and case normalize out of the value", () => {
  assert.equal(normalizeStatusValue("✅ Complete"), "complete");
  assert.equal(normalizeStatusValue("Done ✅"), "done");
  assert.equal(normalizeStatusValue("**Done**"), "done");
  assert.equal(normalizeStatusValue("🔄 In Progress"), "in progress");
  assert.equal(normalizeStatusValue("WIP."), "wip", "trailing punctuation stripped");
  assert.equal(normalizeStatusValue("  To   Do!!  "), "to do", "whitespace collapsed, punctuation stripped");
  assert.equal(normalizeStatusValue("✅"), "", "emoji-only normalizes to nothing — the U+2705 rule still classifies it");
  assert.equal(normalizeStatusValue("IN PROGRESS"), "in progress", "case-folded");
});

// ── C3.3 — six-class default-class table ─────────────────────────────────────

test("C3.3 — every word of all six classes classifies to its default class", () => {
  const table: ReadonlyArray<readonly [string, string]> = [
    ["complete", "done"],
    ["completed", "done"],
    ["done", "done"],
    ["in progress", "started"],
    ["in-progress", "started"],
    ["wip", "started"],
    ["blocked", "started"],
    ["in review", "review"],
    ["review", "review"],
    ["under review", "review"],
    ["todo", "todo"],
    ["to do", "todo"],
    ["pending", "backlog"],
    ["not started", "backlog"],
    ["backlog", "backlog"],
    ["cancelled", "canceled"],
    ["canceled", "canceled"],
    ["failed", "canceled"],
  ];
  for (const [value, cls] of table) {
    assert.equal(classifyStatusValue(value, value), cls, `${value} ⇒ ${cls}`);
  }
});

test("C3.3 — the U+2705 rule claims any value CONTAINING the glyph, over any word", () => {
  assert.equal(classifyStatusValue("✅", ""), "done", "emoji-only value");
  assert.equal(classifyStatusValue("Done ✅", "done"), "done");
  assert.equal(classifyStatusValue("✅ On Fire", "on fire"), "done", "the raw-value rule wins over the wordlist");
  assert.equal(classifyStatusValue("🔄 In Progress", "in progress"), "started", "a non-✅ emoji does not claim done");
});

test("C3.3 — an unrecognized value records the value with NO default class", () => {
  assert.equal(classifyStatusValue("deployed", "deployed"), undefined);
  assert.equal(classifyStatusValue("on fire", "on fire"), undefined);
});

// ── corpus: the six-class fixture under DEFAULT configuration ────────────────

test("corpus — the six classes land with their default records (spec US1 scenarios 7–10)", () => {
  const tasks = parse(readFileSync(FIXTURE, "utf8"));
  const expect: ReadonlyArray<readonly [string, string, string | undefined]> = [
    ["T001", "complete", "done"],
    ["T002", "done", "done"],
    ["T003", "in progress", "started"],
    ["T004", "blocked", "started"],
    ["T005", "wip", "started"],
    ["T006", "in review", "review"],
    ["T007", "under review", "review"],
    ["T008", "to do", "todo"],
    ["T009", "pending", "backlog"],
    ["T010", "not started", "backlog"],
    ["T011", "cancelled", "canceled"],
    ["T012", "deployed", undefined],
    ["T013", "in review", "review"],
  ];
  for (const [id, value, cls] of expect) {
    const task = byId(tasks, id);
    assert.equal(task.statusValue, value, `${id} statusValue`);
    assert.equal(task.statusDefaultClass, cls, `${id} statusDefaultClass`);
  }
});

test("corpus — status NEVER suppresses the content-signal recording (C1.4/C3.4)", () => {
  const tasks = parse(readFileSync(FIXTURE, "utf8"));
  assert.equal(byId(tasks, "T001").completionSignal, "marker");
  assert.equal(byId(tasks, "T003").completionSignal, "marker");
  assert.equal(byId(tasks, "T009").completionSignal, "marker");
});

test("corpus — no status line, no status fields (T014 fenced decoy)", () => {
  const tasks = parse(readFileSync(FIXTURE, "utf8"));
  const t014 = byId(tasks, "T014");
  assert.equal(t014.statusValue, undefined);
  assert.equal(t014.statusDefaultClass, undefined);
});

test("C3.1 — a status line under a CHECKLIST task records on the checklist kind (FR-015)", () => {
  const tasks = parse(readFileSync(FIXTURE, "utf8"));
  const t015 = byId(tasks, "T015");
  assert.equal(t015.kind, "checklist");
  assert.equal(t015.checked, true, "own box is checked — the recorded status line beats it at resolution");
  assert.equal(t015.statusValue, "in progress");
  assert.equal(t015.statusDefaultClass, "started");
});

test("C3 attribution — cap 2: the child region owns its status line; cap 1: it attributes to the surviving parent", () => {
  const at2 = parse(readFileSync(FIXTURE, "utf8"), CONFIG_CAP2);
  assert.equal(byId(at2, "T016").statusValue, undefined, "the parent does not inherit the child's line");
  assert.equal(byId(at2, "16.1").statusValue, "cancelled");
  assert.equal(byId(at2, "16.1").statusDefaultClass, "canceled");

  const at1 = parse(readFileSync(FIXTURE, "utf8"), CONFIG);
  assert.equal(byId(at1, "T016").statusValue, "cancelled", "the folded child's lines belong to the nearest SURVIVING ancestor (data-model §7)");
});

test("C3.5 — document tasks NEVER record a status line (023 C6 lane authority, FR-018)", () => {
  const content = [
    "---",
    "work_package_id: WP042-sync",
    "title: Sync work package",
    "---",
    "",
    "# WP042: Sync",
    "",
    "- Status: ✅ Complete",
    "",
    "The lane-event log stays the SOLE status authority.",
    "",
  ].join("\n");
  const result = parseTaskFile("kitty-specs/001-mission/tasks/WP042-sync.md", content, SPEC_KITTY, CONFIG);
  const doc = result.file.tasks[0];
  assert.ok(doc && doc.kind === "document");
  assert.equal(doc.statusValue, undefined, "status-line text inside a document stays mirrored content");
  assert.equal(doc.statusDefaultClass, undefined);
  assert.equal(doc.completionSignal, undefined);
});

test("C4.3 — parsing NEVER reads status-mapping configuration: the same content parses byte-identically under different team mappings", () => {
  const content = readFileSync(FIXTURE, "utf8");
  const plain = parse(content, CONFIG);
  const configured = parse(
    content,
    loadConfig({
      overrides: {
        teams: {
          acme: {
            statusMapping: {
              states: { started: "Actives", backlog: "Icebox" },
              words: { deployed: "Released", blocked: "On Hold" },
            },
          },
        },
      },
    } as never),
  );
  assert.deepEqual(configured, plain, "config vocabulary changes cannot move a parsing fact");
});

// ── 039 R7 — BMAD story status markers ride the SAME framework-blind lane ────
// (pin, NOT a feature: no new mapping ships; ambiguous values are ignored, never
// invented — contracts/bmad-output-layout.md C2.4; spec FR-005.)

test("039 R7 — bmad story-file status lines parse through the shipped 034 lane (done maps, ready-for-dev does not)", () => {
  const BMAD = builtInAdapters.bmad as unknown as TaskFileAdapter;
  assert.equal(classifyStatusValue("done", normalizeStatusValue("done")), "done", "'Status: done' keeps the existing done class");
  assert.equal(classifyStatusValue("ready-for-dev", normalizeStatusValue("ready-for-dev")), undefined, "the BMAD workflow word has NO built-in class — nothing is invented");

  const content = [
    "# Story 1.1: Checkout",
    "",
    "Status: ready-for-dev",
    "",
    "## Acceptance Criteria",
    "",
    "- [ ] Alpha task",
    "  Status: done",
    "- [ ] Beta task",
    "  Status: ready-for-dev",
    "",
  ].join("\n");
  const result = parseTaskFile("_bmad-output/f/stories/story-1-1-x.md", content, BMAD, CONFIG);
  assert.equal(result.file.tasks.length, 3, "h1 rollup + 2 story checkboxes — the 039 C2.5 h1-only grammar keeps checkboxes at depth 1");
  const rollup = result.file.tasks.find((t) => t.title === "Story 1.1: Checkout");
  const alpha = result.file.tasks.find((t) => t.title === "Alpha task");
  const beta = result.file.tasks.find((t) => t.title === "Beta task");
  assert.equal(rollup?.statusValue, "ready-for-dev", "the file-level status line rides the h1 container as a fact");
  assert.equal(rollup?.statusDefaultClass, undefined, "the BMAD workflow word maps to no state, even on the container");
  assert.equal(alpha?.statusValue, "done", "the first body status line decides (C3.1), framework-blind");
  assert.equal(alpha?.statusDefaultClass, "done", "unambiguous value maps to the EXISTING done state field");
  assert.equal(beta?.statusValue, "ready-for-dev", "the value is recorded as a FACT…");
  assert.equal(beta?.statusDefaultClass, undefined, "…but an ambiguous value gets NO invented class (never a nearest-sounding state)");
});
