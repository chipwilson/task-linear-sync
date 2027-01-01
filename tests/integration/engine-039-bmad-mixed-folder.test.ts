/**
 * Feature 039 (T012 [P] [US2]) — mixed folder precedence (spec US2, SC-002; quickstart
 * scenario B; contracts/bmad-output-layout.md C4.1/C4.2; data-model DM3): in a BMAD
 * feature folder holding BOTH `tasks.md` and `stories/*.md`, the `tasks.md` is THE task
 * document — the folder's identity set equals the tasks.md-only set, the stories are
 * demoted to sibling evidence, and deleting the `tasks.md` re-binds the stories
 * (content-derived flip, DM3.4).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { rmSync } from "node:fs";
import { join } from "node:path";

import { discoverTaskFiles } from "../../src/discovery/discover.js";

import { attachEngine, buildWorld } from "../helpers/engine-harness.js";
import { createSyncEngine } from "../../src/engine/create.js";

const TASKS = "_bmad-output/implementation-artifacts/billing/tasks.md";

test("039 US2: tasks.md supersedes stories — no duplicated identities, stories ride sibling evidence", async () => {
  const w = await buildWorld("bmad-mixed-folder");
  try {
    // Discovery tier (DM3): demoted stories are NOT task documents; they are recorded as
    // sibling evidence on the winning tasks document (contract C4.1).
    const discovery = await discoverTaskFiles({ repositoryRoot: w.repositoryRoot, config: w.config, gitContext: false });
    const taskDoc = discovery.files.find((f) => f.filePath === TASKS);
    assert.ok(taskDoc, "billing/tasks.md is the folder's task document");
    assert.deepEqual(taskDoc.siblingDocuments, [
      "_bmad-output/implementation-artifacts/billing/stories/story-4-1-invoice.md",
      "_bmad-output/implementation-artifacts/billing/stories/story-4-2-refund.md",
    ]);
    assert.ok(!discovery.files.some((f) => f.filePath.includes("/stories/") && f.filePath.includes("billing")), "demoted stories produce ZERO task documents");

    // Engine tier (SC-002): the identity set equals the tasks.md-only set.
    const engine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
    const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    const cells = plan.entries.filter((e) => e.frameworkId === "bmad" && e.decision !== "suppressed-container");
    const billing = cells.filter((e) => e.filePath === TASKS);
    assert.equal(billing.length, 6, "SC-002: billing yields exactly the tasks.md checkbox lines — stories add nothing");
    assert.ok(!cells.some((e) => e.desiredTitle !== undefined && /retry guards to invoice dispatch/.test(e.desiredTitle)), "story-only titles never become task records");
    const nolister = cells.filter((e) => e.filePath.includes("nolister"));
    assert.equal(nolister.length, 3, "a folder WITHOUT tasks.md binds its stories (C4.2)");

    // DM3.4 flip: delete the tasks.md from the working tree — the stories re-bind,
    // content-derived, with no stored flag.
    rmSync(join(w.repositoryRoot, TASKS));
    const flipped = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    const flipBilling = flipped.entries.filter(
      (e) => e.frameworkId === "bmad" && e.decision !== "suppressed-container" && e.filePath.includes("billing/stories"),
    );
    assert.equal(flipBilling.length, 7, "4 (story 4.1) + 3 (story 4.2) story checkboxes bind once the tasks.md is gone");

    // T013 (C2.4 / R7 pin): story status lines ride the SHIPPED framework-blind lane —
    // the 034 six-class engine maps `done`, ignores the BMAD workflow word, invents nothing.
    const doneCell = flipBilling.find((e) => /retry guards to invoice dispatch/.test(e.desiredTitle ?? ""));
    assert.ok(doneCell, "the story task with an indented `Status: done` binds");
    assert.ok(
      doneCell!.reasons.includes("completion-derived:status") && doneCell!.reasons.includes("status-class:done"),
      "`Status: done` maps through the existing done class — no new mechanism (C2.4)",
    );
    const unknownCell = flipBilling.find((e) => /refund rate limiter/.test(e.desiredTitle ?? ""));
    assert.ok(unknownCell, "the story task with `Status: ready-for-dev` binds");
    assert.ok(unknownCell!.reasons.includes("status-line-unrecognized"), "the unrecognized value labels the cell exactly as any framework's would");
    assert.ok(
      !unknownCell!.reasons.some((r) => r.startsWith("completion-derived:")),
      "an unrecognized value derives NO completion signal — no state value is invented (FR-005)",
    );
  } finally {
    await w.dispose();
  }
});
