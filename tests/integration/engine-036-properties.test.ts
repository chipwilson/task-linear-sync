/**
 * 036 T020 [P] [US3] — property-style invariants over generated task documents
 * (spec US3; contracts/container-issue-policy.md C2/C3/C4; contracts/
 * suppressed-cell-plan-report.md C1.2/C3; mirrors the 024 engine-properties posture).
 *
 * Deterministic generator (seeded PRNG — failures are reproducible): each variant
 * mutates the speckit-header shape (task count, checked mix, mid-file level-1 headings,
 * fenced pseudo-tasks, trailing sections). For EVERY variant both policy worlds plan the
 * same repository, and the pinned invariants are:
 *  1. containment — under `suppress` EVERY `documentHeader` cell is `suppressed-container`
 *     with zero mutation channels; no suppressed cell is create/update/archive;
 *  2. leaf-invariance — the decision map of NON-container cells is identical across the
 *     policy pair (suppression moves structure, never work);
 *  3. escape-hatch shape — under `issues` no cell carries `suppressed-container` or
 *     `containerKind`, and the header cell keeps an ordinary lane decision;
 *  4. gate monotonicity — `lowConfidencePresent` under `suppress` never exceeds the
 *     `issues` run (suppressed cells can only disarm, never arm — C3.1);
 *  5. apply safety — applying the suppress plan never creates an issue whose title is
 *     the presented header title.
 * Hermetic: temp fixture copies + fake port; zero network.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { tmpdir } from "node:os";

import { attachEngine, buildWorld, callsOf, worldDir, type EngineWorld } from "../helpers/engine-harness.js";
import { createSyncEngine } from "../../src/engine/create.js";
import type { CreateIssueInput } from "task-linear-sync/ports";
import type { Plan } from "task-linear-sync/domain";

const WORLD = worldDir("speckit-header");
const FILE = "specs/001-tasks-to-issues/tasks.md";

/** mulberry32 — deterministic PRNG (no Math.random in tests). */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a += 0x6d2b79f5;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function documentFor(r: () => number): string {
  const lines = ["# Tasks: Tasks to Tracker Issues", "", "Spec: 001-tasks-to-issues", "Total Tasks: 35", ""];
  const phases = 1 + Math.floor(r() * 3);
  let n = 1;
  for (let p = 0; p < phases; p += 1) {
    lines.push(`## Phase ${p + 1}: Generated phase`, "");
    const tasks = Math.floor(r() * 4);
    for (let i = 0; i < tasks; i += 1) {
      const checked = r() < 0.3 ? "x" : " ";
      lines.push(`- [${checked}] T${String(n).padStart(3, "0")} Generated task ${n}`);
      n += 1;
    }
    if (r() < 0.4) lines.push("", `# Mid-file level one ${p + 1}`, "", `- [ ] T${String(n).padStart(3, "0")} Under mid heading`, "");
    n += 1;
    lines.push("");
  }
  if (r() < 0.5) lines.push("```", "# Fenced pseudo heading", "```", "");
  return lines.join("\n");
}

async function worldWith(name: string, content: string, policy: "suppress" | "issues"): Promise<EngineWorld> {
  const dir = mkdtempSync(join(tmpdir(), `tls-036-prop-${name}-`));
  cpSync(WORLD, dir, { recursive: true });
  // harness pin: world.json `name` must equal the directory name — retarget it.
  const worldJson = JSON.parse(readFileSync(join(dir, "world.json"), "utf8")) as { name?: string };
  worldJson.name = basename(dir);
  writeFileSync(join(dir, "world.json"), JSON.stringify(worldJson, null, 2), "utf8");
  mkdirSync(join(dir, "repo", "specs", "001-tasks-to-issues"), { recursive: true });
  writeFileSync(join(dir, "repo", FILE), content, "utf8");
  const w = await buildWorld(dir, policy === "suppress" ? undefined : { config: { containerIssuePolicy: "issues" } });
  (w as { __dir?: string }).__dir = dir;
  return w;
}

async function dispose(w: EngineWorld): Promise<void> {
  await w.dispose();
  rmSync((w as { __dir?: string }).__dir ?? "/nonexistent-tls-036", { recursive: true, force: true });
}

test("036 properties — generated documents hold the suppression invariants across the policy pair", async () => {
  const r = rng(0x036c0de);
  for (let iteration = 0; iteration < 8; iteration += 1) {
    const content = documentFor(r);
    const s = await worldWith("s", content, "suppress");
    let i: EngineWorld | undefined;
    try {
      const engineS = attachEngine(s, createSyncEngine, { keyProvider: s.keyProvider });
      const planS = await engineS.buildSyncPlan({ repositoryRoot: s.repositoryRoot });

      // (1) containment
      for (const e of planS.entries) {
        if (e.containerKind === undefined) continue;
        assert.equal(e.decision, "suppressed-container", "container cells are exactly the suppressed disposition");
        assert.deepEqual(e.changedFields, [], `no mutation channels (variant ${iteration})`);
        assert.deepEqual(e.expectedMarkdownChanges, [], `no render-back (variant ${iteration})`);
        assert.equal(e.lowConfidenceGateStatus, "passed");
      }
      const headerS = planS.entries.find((e) => e.documentHeader === true);
      assert.ok(headerS, `every generated document keeps its tagged header cell (variant ${iteration})`);

      // (2) leaf-invariance + (3) escape-hatch shape + (4) gate monotonicity
      i = await worldWith("i", content, "issues");
      const engineI = attachEngine(i, createSyncEngine, { keyProvider: i.keyProvider });
      const planI = await engineI.buildSyncPlan({ repositoryRoot: i.repositoryRoot });

      const leafMap = (plan: Plan): string[] =>
        plan.entries
          .filter((e) => e.documentHeader !== true && e.structuralRole === undefined)
          .map((e) => `${e.taskUuid}:${e.decision}`)
          .sort();
      assert.deepEqual(leafMap(planS), leafMap(planI), `leaf decisions match across policies (variant ${iteration})`);

      assert.ok(
        planI.entries.every((e) => e.decision !== "suppressed-container" && e.containerKind === undefined),
        "policy 'issues' never marks (variant " + iteration + ")",
      );
      const headerI = planI.entries.find((e) => e.documentHeader === true);
      assert.ok(headerI && ["create", "update", "no-change"].includes(headerI.decision), "the header keeps an ordinary lane decision under 'issues'");

      if (planS.lowConfidencePresent) {
        assert.equal(planI.lowConfidencePresent, true, "suppression only disarms gates, never arms (variant " + iteration + ")");
      }

      // (5) apply safety
      const applied = await engineS.applySyncPlan(planS, {
        applyFlag: true,
        confirmationKey: s.config.confirmationKey,
        acceptLowConfidence: planS.lowConfidencePresent,
      });
      assert.equal(applied.status, "applied");
      const headerTitle = headerS.desiredTitle ?? "";
      assert.ok(
        !callsOf(s, "createIssue").some((c) => (c.args[0] as CreateIssueInput).title === headerTitle),
        `the presented header title never becomes an issue (variant ${iteration})`,
      );
    } finally {
      await dispose(s);
      if (i) await dispose(i);
    }
  }
});
