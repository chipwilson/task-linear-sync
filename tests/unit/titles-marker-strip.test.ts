/**
 * T022 [P] [US2] — `stripConsumedMarker` grammar unit tests
 * (contracts/title-marker-presentation.md C1 verbatim; data-model §3).
 *
 * Pins: C1.1 removal is "exactly the marker plus its single separating whitespace,
 * applied ONCE"; C1.2 the predicate is the SAME grammar token that fires the C1
 * completion signal (`TRAILING_MARKER_RE`, imported by `titles/` from
 * `parsing/completion.ts` — asserted structurally here, behaviorally by the match
 * table); C1.3 "criteria-complete tasks with no trailing marker, all checklist
 * tasks, and all document tasks pass through byte-identically"; C1.5 verbatim:
 * "`T009: ✅ is not a valid prefix here` is returned unchanged"; C1.6 idempotence
 * `strip(strip(x)) === strip(x)`; and the data-model §3 amendment rule — the strip
 * is INDEPENDENT of any status class: a `started`/`review`/`canceled` status-class
 * heading task still presents a marker-free title ("the state comes from the status
 * line, the clean title from the grammar").
 */
import { test } from "node:test";
import assert from "node:assert/strict";

import * as decorateModule from "../../src/titles/decorate.js";
import { TRAILING_MARKER_RE } from "../../src/parsing/completion.js";
import type { Task } from "../../src/domain/task.js";

// RED-first posture: the member does not exist until T024 — access through a cast so
// the file COMPILES and fails at runtime (a hard TS error would take the whole suite
// down before RED could be observed).
const stripConsumedMarker = (
  decorateModule as unknown as { stripConsumedMarker(title: string, task: Task): string }
).stripConsumedMarker;

function task(kind: Task["kind"], extra: Partial<Task> = {}): Task {
  return {
    stableUuid: "00000000-0000-4000-8000-000000000002",
    kind,
    filePath: "specs/001-x/tasks.md",
    lineNumber: 3,
    frameworkId: "spec-kit",
    title: "Some task",
    childUuids: [],
    taskBody: { startLine: 3, endLine: 4 },
    unresolvedConflict: false,
    ...extra,
  };
}

// ── C1.1/C1.2 — the firing table (byte-exact spans) ──────────────────────────

test("C1.1 — heading + trailing marker: exactly the marker plus its single separating whitespace, ONCE", () => {
  assert.equal(stripConsumedMarker("T004: Ship the report ✅", task("heading")), "T004: Ship the report");
  // Only ONE whitespace is consumed ("applied ONCE"): a second separator byte survives.
  assert.equal(stripConsumedMarker("Ship it  ✅", task("heading")), "Ship it ");
  // A trailing marker glyph with NO separating whitespace is not the grammar token — inert.
  assert.equal(stripConsumedMarker("Ship it✅", task("heading")), "Ship it✅");
  assert.equal(stripConsumedMarker("✅", task("heading")), "✅");
});

test("C1.5 — mid-title markers stay intact verbatim (US2 scenario 4)", () => {
  assert.equal(
    stripConsumedMarker("T009: ✅ is not a valid prefix here", task("heading")),
    "T009: ✅ is not a valid prefix here",
  );
  // Only the trailing token is consumed; a mid-title sibling survives.
  assert.equal(stripConsumedMarker("✅ ship ✅", task("heading")), "✅ ship");
});

test("C1.3 — checklist and document kinds pass through byte-identically, marker or not", () => {
  for (const kind of ["checklist", "document"] as const) {
    assert.equal(stripConsumedMarker("Checked box ✅", task(kind)), "Checked box ✅");
    assert.equal(stripConsumedMarker("No marker", task(kind)), "No marker");
  }
});

test("C1.3 — titles without the grammar token pass through byte-identically (every C1.2 non-firing form)", () => {
  const t = task("heading");
  for (const title of [
    "Criteria complete", // criteria-derived completion, no marker
    "Ship it ✅ ✅", // two glyphs: only the LAST token fires — first survives beside the space
    "Ship it 🔄", // wrong glyph
    "Done ✅ but mid-run", // not trailing
    "", // empty title
  ]) {
    const out = stripConsumedMarker(title, t);
    if (title === "Ship it ✅ ✅") assert.equal(out, "Ship it ✅", "applied ONCE");
    else assert.equal(out, title, `${JSON.stringify(title)} inert`);
  }
});

test("data-model §3 — the strip is INDEPENDENT of the status class: every class presents a marker-free title", () => {
  // "the state comes from the status line, the clean title from the grammar" —
  // the predicate never consults statusValue/statusDefaultClass/completionSignal.
  for (const extra of [
    { statusValue: "in progress", statusDefaultClass: "started" as const },
    { statusValue: "in review", statusDefaultClass: "review" as const },
    { statusValue: "cancelled", statusDefaultClass: "canceled" as const },
    { completionSignal: "marker" as const },
    {},
  ]) {
    assert.equal(
      stripConsumedMarker("Ship the report ✅", task("heading", extra)),
      "Ship the report",
      `class shape ${JSON.stringify(extra)} still strips`,
    );
  }
});

test("C1.6 — idempotence: strip(strip(x)) === strip(x) for every composition-real output", () => {
  // C1.1's "applied ONCE" is byte-exact: ONE span per presentation. Composition can
  // never re-present a residual trailing glyph (C1.4 qualifies AFTER the strip, and
  // the parse predicate consumes the marker as completion), so the fixed-point claim
  // is over the outputs composition actually produces — including the double-separator
  // edge, where one whitespace byte survives as content.
  for (const title of ["Ship ✅", "Ship  ✅", "✅ x", "plain", "T004: Report ✅"]) {
    const once = stripConsumedMarker(title, task("heading"));
    assert.equal(stripConsumedMarker(once, task("heading")), once, title);
  }
  // The pathological double glyph: ONCE semantics removes the trailing span and the
  // sibling survives as content (never re-entered by the composition — C1.4).
  assert.equal(stripConsumedMarker("A ✅ ✅", task("heading")), "A ✅");
});

test("C1.2 — one grammar, no drift seam: `titles/` consumes the parsing marker constant", async () => {
  // The exported grammar is the ONE predicate; structurally prove the titles module
  // imports it (a second hand-rolled regex is exactly the drift seam C1.2 forbids).
  assert.ok(TRAILING_MARKER_RE.source.includes("✅"), "the shared grammar token is the marker");
  const { readFileSync } = await import("node:fs");
  const { join } = await import("node:path");
  const source = readFileSync(join(process.cwd(), "src", "titles", "decorate.ts"), "utf8");
  assert.match(source, /from "\.\.\/parsing\/completion\.js"/u, "decorate.ts imports the parsing grammar constant");
  assert.ok(!/new RegExp\([^)]*✅/u.test(source), "decorate.ts carries no hand-rolled marker regex");
  const barrel = readFileSync(join(process.cwd(), "src", "titles", "index.ts"), "utf8");
  assert.match(barrel, /stripConsumedMarker/u, "the strip is exported from the src/titles barrel (contract C1)");
});
