/**
 * T033 [P] — marker round-trip property (contracts/title-marker-presentation.md
 * C3.3 verbatim: "for any fixture containing markers, `render(parse(file))` is
 * byte-identical when no title change is planned, and the only bytes that ever
 * change on the task line remain the `[KEY-N]` span and (for checklist kinds) the
 * checkbox state byte"; FR-010). Every 034 corpus file carrying a `✅` marker, a
 * `- Status:` line, or folded criteria is swept across all three properties:
 *
 *   P1 — `parse → render(all lines, no title change) → parse` reproduces identical
 *       task identities: stableUuid, title, kind, and EVERY additive 034 field
 *       (`checked`, `completionSignal`, `statusValue`, `statusDefaultClass`);
 *   P2 — unassigned/untouched lines are byte-identical, and every touched line
 *       differs from its source ONLY by the inserted `[KEY-N] ` token (strip it and
 *       the line is byte-equal); marker glyphs survive on the rendered bytes;
 *   P3 — double render is a byte fixpoint (constitution IV — no progressive
 *       mutation across runs).
 *
 * The 034 strip is a PRESENTATION-only seam (`derivedPresentationTitle`); nothing in
 * this file may ever observe it removing repository bytes. Deterministic (no RNG —
 * the inputs are the committed fixture corpus itself).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

import { loadConfig } from "task-linear-sync/config";
import { parseTaskFile, renderTaskLines, cleanTitle, type LineAssignment, type TaskFileAdapter } from "task-linear-sync/parsing";
import { builtInAdapters } from "task-linear-sync/discovery";
import type { Task } from "task-linear-sync/domain";

const CONFIG = loadConfig({});

const ADAPTER_BY_PREFIX: ReadonlyArray<readonly [string, TaskFileAdapter]> = [
  ["kitty-specs/", builtInAdapters["spec-kitty"] as unknown as TaskFileAdapter],
  [".kiro/", builtInAdapters["kiro"] as unknown as TaskFileAdapter],
  ["docs/superpowers/", builtInAdapters["spec-superpower"] as unknown as TaskFileAdapter],
];

function adapterFor(relPath: string): TaskFileAdapter {
  for (const [prefix, adapter] of ADAPTER_BY_PREFIX) {
    if (relPath.includes(prefix)) return adapter;
  }
  return builtInAdapters["spec-kit"] as unknown as TaskFileAdapter;
}

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...walk(full));
    else if (entry.endsWith(".md")) out.push(full);
  }
  return out;
}

/** The corpus: every committed 034 fixture Markdown containing a marker, status line,
 *  or checklist criteria (the fold inputs the property must hold over). */
function corpus(): Array<{ relPath: string; content: string; adapter: TaskFileAdapter }> {
  const roots = ["tests/fixtures/034-completion", "tests/fixtures/engine/worlds/034-completion", "tests/fixtures/engine/worlds/034-custom-mapping", "tests/fixtures/engine/worlds/034-matrix-default", "tests/fixtures/engine/worlds/034-matrix-custom", "tests/fixtures/engine/worlds/034-title-presentation"];
  const files: Array<{ relPath: string; content: string; adapter: TaskFileAdapter }> = [];
  for (const root of roots) {
    for (const file of walk(root)) {
      const content = readFileSync(file, "utf8");
      if (!/✅/u.test(content) && !/-\s*Status:/iu.test(content)) continue;
      const relPath = file.replace(/\\/g, "/");
      files.push({ relPath, content, adapter: adapterFor(relPath) });
    }
  }
  assert.ok(files.length >= 10, `the corpus spans the whole 034 fixture fleet — saw ${files.length}`);
  return files;
}

function identities(tasks: readonly Task[]) {
  return tasks.map((t) => ({
    uuid: t.stableUuid,
    kind: t.kind,
    title: t.title,
    line: t.lineNumber,
    ...(t.checked !== undefined ? { checked: t.checked } : {}),
    ...(t.completionSignal !== undefined ? { completionSignal: t.completionSignal } : {}),
    ...(t.statusValue !== undefined ? { statusValue: t.statusValue } : {}),
    ...(t.statusDefaultClass !== undefined ? { statusDefaultClass: t.statusDefaultClass } : {}),
  }));
}

/** Assign EVERY heading/checklist task its own current (clean) title with a stable
 *  issue-ref token — "no title change planned"; `checked` is deliberately omitted so
 *  checkbox bytes survive verbatim. Document tasks render nothing (C6.1). */
function identityAssignments(tasks: readonly Task[]): LineAssignment[] {
  let ordinal = 0;
  return tasks
    .filter((t) => t.kind !== "document")
    .map((t) => ({
      task: t,
      desiredTitle: cleanTitle(t.title, {
        confirmationKey: CONFIG.confirmationKey,
        ...(t.localTaskId !== undefined ? { localTaskId: t.localTaskId } : {}),
        titleStripPrefixes: CONFIG.titleStripPrefixes,
      }),
      issueRef: t.issueRef ?? { key: CONFIG.confirmationKey, number: 900 + ordinal++ },
    }));
}

const TOKEN_RE = /\[[A-Z]+-\d+\]\s/u;

test("T033 P1 — parse → render → parse keeps every task identity and every additive 034 field", () => {
  for (const { relPath, content, adapter } of corpus()) {
    const first = parseTaskFile(relPath, content, adapter, CONFIG);
    const rendered = renderTaskLines(relPath, content, identityAssignments(first.file.tasks), CONFIG);
    const second = parseTaskFile(relPath, rendered.content, adapter, CONFIG);
    assert.deepEqual(identities(second.file.tasks), identities(first.file.tasks), `${relPath}: identities round-trip`);
  }
});

test("T033 P2 — only the [KEY-N] span and checkbox bytes move; marker glyphs survive", () => {
  let touched = 0;
  for (const { relPath, content, adapter } of corpus()) {
    const parsed = parseTaskFile(relPath, content, adapter, CONFIG);
    const assignments = identityAssignments(parsed.file.tasks);
    const rendered = renderTaskLines(relPath, content, assignments, CONFIG);
    const beforeLines = content.split(/(?<=\n)/);
    const afterLines = rendered.content.split(/(?<=\n)/);
    assert.equal(afterLines.length, beforeLines.length, `${relPath}: line count preserved`);
    const touchedLines = new Set(assignments.map((a) => a.task.lineNumber));
    for (let i = 0; i < beforeLines.length; i++) {
      if (!touchedLines.has(i + 1)) {
        assert.equal(afterLines[i], beforeLines[i], `${relPath}:${i + 1}: untouched bytes changed`);
        continue;
      }
      touched++;
      const stripped = (afterLines[i] as string).replace(TOKEN_RE, "");
      assert.equal(stripped, beforeLines[i], `${relPath}:${i + 1}: touched line differs beyond the [KEY-N] span`);
    }
    // FR-010: the authored completion signal can never be erased from source bytes.
    for (const task of parsed.file.tasks) {
      if (task.kind === "heading" && task.title.endsWith(" ✅")) {
        assert.ok((afterLines[task.lineNumber - 1] as string).includes("✅"), `${relPath}: marker erased at line ${task.lineNumber}`);
      }
    }
  }
  assert.ok(touched > 25, `the sweep really rendered the corpus (${touched} task lines)`);
});

test("T033 P3 — double render is a byte fixpoint (no progressive mutation)", () => {
  for (const { relPath, content, adapter } of corpus()) {
    const parsed = parseTaskFile(relPath, content, adapter, CONFIG);
    const assignments = identityAssignments(parsed.file.tasks);
    const once = renderTaskLines(relPath, content, assignments, CONFIG);
    const reParsed = parseTaskFile(relPath, once.content, adapter, CONFIG);
    const twice = renderTaskLines(relPath, once.content, identityAssignments(reParsed.file.tasks), CONFIG);
    assert.equal(twice.content, once.content, `${relPath}: re-render is a byte fixpoint`);
  }
});
