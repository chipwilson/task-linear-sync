/**
 * T008 [P] [US1] — marker-grammar unit tests (contracts/completion-derivation.md C1).
 * C1.1 fires on `Task.title` matching `/[ \t]✅$/u` — "a SINGLE trailing U+2705 preceded
 * by whitespace"; every C1.2 non-firing form is pinned verbatim; C1.3 keeps checklist
 * and document tasks inert; C1.4 records the marker even when a status line outranks it.
 * Grammar level (`matchesTrailingMarker` — THE constant shared with the presentation
 * strip) plus corpus level (the spec-kit-legacy fixture through `parseTaskFile`).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { loadConfig } from "task-linear-sync/config";
import { parseTaskFile, matchesTrailingMarker } from "task-linear-sync/parsing";
import type { TaskFileAdapter } from "task-linear-sync/parsing";
import { builtInAdapters } from "task-linear-sync/discovery";
import type { Task } from "task-linear-sync/domain";

// Built-in registry rows carry the wide `FrameworkIdentity`; the parse seam takes the
// frozen `TaskFileAdapter` (the engine narrows the same way via `isBuiltInFrameworkId`).
const SPEC_KIT = builtInAdapters["spec-kit"] as unknown as TaskFileAdapter;
const SPEC_KITTY = builtInAdapters["spec-kitty"] as unknown as TaskFileAdapter;

const CONFIG = loadConfig({});
const FIXTURE = join("tests", "fixtures", "034-completion", "spec-kit-legacy", "specs", "001-legacy", "tasks.md");

function parse(content: string, filePath = "specs/001-legacy/tasks.md"): readonly Task[] {
  return parseTaskFile(filePath, content, SPEC_KIT, CONFIG).file.tasks;
}

function byId(tasks: readonly Task[], id: string): Task {
  const task = tasks.find((t) => t.localTaskId === id);
  assert.ok(task, `task ${id} present`);
  return task;
}

// ── C1.1 / C1.2 — the grammar itself ─────────────────────────────────────────

test("C1.1 — a single trailing U+2705 preceded by whitespace fires", () => {
  assert.ok(matchesTrailingMarker("Create project structure ✅"));
  assert.ok(matchesTrailingMarker("a\t✅")); // tab is whitespace too
  assert.ok(matchesTrailingMarker("a ✅ ✅"), "the LAST token matches (fires ONCE, first ✅ stays title text)");
});

test("C1.2 — variant glyphs are ordinary text", () => {
  for (const title of ["Ship it ✔", "Ship it ✔️", "Ship it ✓", "Ship it ☑"]) {
    assert.ok(!matchesTrailingMarker(title), `${title} must NOT fire`);
  }
});

test("C1.2 — mid-title, leading, and bare-marker titles never fire", () => {
  assert.ok(!matchesTrailingMarker("✅ is not a valid prefix here")); // mid-string
  assert.ok(!matchesTrailingMarker("✅ done")); // leading
  assert.ok(!matchesTrailingMarker("✅")); // exactly the glyph — no separating whitespace
});

// ── corpus level — the spec-kit-legacy fixture ────────────────────────────────

test("fixture: marker-complete heading records completionSignal = marker", () => {
  const tasks = parse(readFileSync(FIXTURE, "utf8"));
  assert.equal(byId(tasks, "T001").completionSignal, "marker");
  assert.equal(byId(tasks, "T001").title, "Create project structure ✅", "the parsed title keeps the marker bytes (strip is presentation-only)");
});

test("fixture: mid-title marker records no signal (T007 decoy)", () => {
  const tasks = parse(readFileSync(FIXTURE, "utf8"));
  assert.equal(byId(tasks, "T007").completionSignal, undefined);
});

test("C1.3 — checklist tasks never receive the marker signal; the title keeps the marker", () => {
  const tasks = parse(readFileSync(FIXTURE, "utf8"));
  const t005 = byId(tasks, "T005");
  assert.equal(t005.kind, "checklist", "the corpus checklist task survives (phase-section parent)");
  assert.equal(t005.checked, true);
  assert.ok(t005.title.endsWith(" ✅"), "marker stays title content/presentation");
  assert.equal(t005.completionSignal, undefined, "own-box is the checklist authority, not the marker");
});

test("C1.4 — with marker AND fully-checked criteria the recorded signal is marker (deterministic tie-break)", () => {
  const tasks = parse(readFileSync(FIXTURE, "utf8"));
  assert.equal(byId(tasks, "T006").completionSignal, "marker", "T006: Done twice ✅ — every criterion also checked");
});

test("C1.4 — the marker is RECORDED even when a status line will outrank it", () => {
  const tasks = parse(
    [
      "### T001: Everything disagrees ✅",
      "- Status: 🔄 In Progress",
      "",
    ].join("\n"),
  );
  const t = byId(tasks, "T001");
  assert.equal(t.completionSignal, "marker", "recording is independent of precedence");
  assert.equal(t.statusValue, "in progress");
  assert.equal(t.statusDefaultClass, "started");
});

test("C1.3 — document tasks never receive the marker signal (spec-kitty work-package)", () => {
  const content = ["---", "work_package_id: WP001-auth", "title: Auth package ✅", "---", "", "Body text.", ""].join("\n");
  const result = parseTaskFile("kitty-specs/001-mission/tasks/WP001-auth.md", content, SPEC_KITTY, CONFIG);
  const doc = result.file.tasks[0];
  assert.ok(doc && doc.kind === "document");
  assert.equal(doc.completionSignal, undefined);
  assert.equal(doc.statusValue, undefined);
});
