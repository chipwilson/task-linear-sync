/**
 * 037 T005 [P] — the C2 shape→disposition matrix as a contract-tier schema pin
 * (contracts/openspec-container-recognition.md C2; FR-001/002; data-model DM2/DM4).
 *
 * Over the three Setup worlds under the shipped default posture:
 *  - `containerKind` is present IFF `decision === "suppressed-container"` (A-036-3
 *    schema rule re-pinned for open-spec cells);
 *  - S1 → document-header, S2 → rollup, S3 → group per file, exactly as the matrix
 *    enumerates (counts and per-file placement included);
 *  - S4/S5 cells carry no container tag and sit in the ordinary decision lane;
 *  - S7 (header-only file): zero mutable cells, exactly one suppressed cell.
 */
import { test } from "node:test";
import assert from "node:assert/strict";

import { attachEngine, buildWorld } from "../helpers/engine-harness.js";
import { createSyncEngine } from "../../src/engine/create.js";

const CHANGE_FILE = "openspec/changes/add-tool-command-surface-capabilities/tasks.md";
const HEADER_ONLY_FILE = "openspec/changes/header-only/tasks.md";
const GROUPS_FILE = "openspec/changes/grouped-sections/tasks.md";

test("schema rule — open-spec cells carry containerKind IFF decision is 'suppressed-container'", async () => {
  for (const world of ["openspec-change-header", "openspec-heading-less", "openspec-groups"]) {
    const w = await buildWorld(world);
    try {
      const engine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
      const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
      const openspec = plan.entries.filter((e) => e.frameworkId === "open-spec");
      assert.ok(openspec.length > 0, `${world}: open-spec cells exist`);
      for (const e of openspec) {
        if (e.decision === "suppressed-container") {
          assert.ok(
            e.containerKind === "document-header" || e.containerKind === "rollup" || e.containerKind === "group",
            `${world}: suppressed cells name their container kind (line ${e.filePath}:${e.taskUuid})`,
          );
          assert.deepEqual(e.changedFields, [], `${world}: suppressed cells clear every mutation channel`);
          assert.deepEqual(e.expectedMarkdownChanges, [], `${world}: suppressed cells plan no render-back`);
        } else {
          assert.equal(e.containerKind, undefined, `${world}: non-suppressed cells never carry a container tag`);
        }
      }
    } finally {
      await w.dispose();
    }
  }
});

test("S1/S7 — heading-led change files suppress one document-header each; the header-only file contributes zero mutable cells", async () => {
  const w = await buildWorld("openspec-change-header");
  try {
    const engine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
    const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });

    const headers = plan.entries.filter((e) => e.containerKind === "document-header");
    assert.deepEqual(
      headers.map((e) => e.filePath).sort(),
      [CHANGE_FILE, HEADER_ONLY_FILE],
      "each '# Tasks'-led file yields exactly one document-header cell (S1; the rollup IS the header line)",
    );
    assert.ok(headers.every((e) => e.decision === "suppressed-container"));
    assert.equal(plan.entries.find((e) => e.containerKind === "rollup" && e.filePath === CHANGE_FILE), undefined);

    const fileCells = plan.entries.filter((e) => e.filePath === HEADER_ONLY_FILE);
    assert.equal(fileCells.length, 1, "S7: the title-heading rollup stands alone");
    assert.equal(fileCells[0].decision, "suppressed-container", "S7: zero mutations — the only cell is suppressed");

    const rolls = plan.entries.filter((e) => e.filePath === CHANGE_FILE && e.decision === "create");
    assert.equal(rolls.length, 6, "the change file's six work items (two ID-bearing sections, four checkboxes) create");
  } finally {
    await w.dispose();
  }
});

test("S2 — the heading-less file synthesizes exactly one rollup cell, suppressed", async () => {
  const w = await buildWorld("openspec-heading-less");
  try {
    const engine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
    const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    const suppressed = plan.entries.filter((e) => e.decision === "suppressed-container");
    assert.deepEqual(
      suppressed.map((e) => e.containerKind),
      ["rollup"],
      "exactly the synthesized rollup suppresses (S2)",
    );
    assert.equal(suppressed[0].filePath, CHANGE_FILE);
    assert.equal(plan.entries.filter((e) => e.filePath === CHANGE_FILE && e.decision === "create").length, 6);
  } finally {
    await w.dispose();
  }
});

test("S3/S4 — grouped-sections files suppress the rollup + both id-less groups; the ID-bearing heading and every checkbox stay mutable", async () => {
  const w = await buildWorld("openspec-groups");
  try {
    const engine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
    const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    const suppressed = plan.entries.filter((e) => e.decision === "suppressed-container");
    assert.deepEqual(
      suppressed.map((e) => e.containerKind),
      ["rollup", "group", "group"],
      "synthesized rollup + 'Follow-up hardening' + MID-file '# Tasks' (C2.9) — plan-entry order",
    );
    assert.ok(suppressed.every((e) => e.filePath === GROUPS_FILE));

    const creates = plan.entries.filter((e) => e.filePath === GROUPS_FILE && e.decision === "create");
    assert.equal(creates.length, 4, "the checkbox literally titled 'Tasks', both section-children, and the ID-bearing '2.1:' heading all keep cells");
    assert.ok(creates.some((e) => (e.desiredTitle ?? "").includes("2.1: Create schema")), "C2.4: ID-bearing headings stay in the ordinary lane");
  } finally {
    await w.dispose();
  }
});
