/**
 * T006 [P] [US1] (feature 025) — `resolveCompletionState` truth-table unit tests for
 * `src/engine/completion.ts` (research R1; contracts/create-state-resolution.md C1;
 * data-model §5; TLF-001 root cause: the checked-create path rode a hard-coded
 * `stateType: "done"` that the tracker could not resolve).
 *
 * Pinned behavior:
 * - `resolveCompletionState(config, snapshot, teamKey, checked)` returns the FULL live
 *   snapshot record `{ stateId, stateName, stateType }` — the same shape
 *   `resolveLaneState` returns — composing `desiredCompletionStateName` (configured
 *   per-team NAME) with a snapshot record lookup (exact, case-sensitive, within team).
 * - Fleet signature `{ type: "completed", name: "Done" }` yields `stateType:
 *   "completed"` — NEVER the literal `"done"` (C1.1/C1.4).
 * - Unknown team / missing snapshot state ⇒ sanitized `EngineError` naming ONLY the team
 *   and state identities — never snapshot or config content (identical posture to
 *   `resolveLaneState`; no `defaultTeamKey` fallback on this seam).
 * - C1.4 regression pin (source-level): NO engine code path passes the literal `"done"`
 *   as `stateType` — the engine source tree is scanned for the defect signature.
 *
 * Hermetic (constitution VI): zero network/credentials; snapshots come from the 007
 * in-memory fake via `discoverMetadata`; placeholder identities only (Principle III).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { resolveCompletionState } from "../../src/engine/completion.js";
import { EngineError } from "../../src/engine/errors.js";

import { loadConfig, type ResolvedConfig } from "task-linear-sync/config";
import type { TeamMetadataCollections } from "task-linear-sync/ports";
import { createFakeLinearPort, syntheticUuid, type FakeWorldSeed } from "task-linear-sync/tracker/testing";

const pkgRoot = fileURLToPath(new URL("../../../", import.meta.url));

/** Canary: config/snapshot material that must NEVER leak into an error message. */
const SENTINEL_RAW_CONTENT = "PLACEHOLDER-raw-snapshot-NEVER-IN-ERRORS-f025c1";

function makeConfig(): ResolvedConfig {
  return loadConfig({
    overrides: {
      teams: {
        // The fleet signature: configured done name "Done" (the fleet's team workflow
        // carries { name: "Done", type: "completed" } — the literal "done" resolves to
        // NOTHING there, which is exactly how TLF-001 silently lost every checked create.
        acme: { projects: ["core"], workflowStates: { backlog: "Backlog", done: "Done" } },
        // A differently-named completion state proves per-team configuration is consulted.
        gemini: { projects: ["atlas"], workflowStates: { backlog: "Icebox", done: "Closed — Shipped" } },
        // Configured name the snapshot does NOT carry → sanitized EngineError.
        drifting: { projects: ["edges"], workflowStates: { backlog: "Backlog", done: "Retired Name" } },
        blanked: { projects: ["void"], workflowStates: { backlog: "Backlog", done: "  " } },
      },
      defaultTeamKey: "acme",
      defaultProject: SENTINEL_RAW_CONTENT, // sanitized-failure canary
    },
  });
}

function worldSeed(): FakeWorldSeed {
  return {
    issues: [],
    teams: [
      {
        key: "acme",
        id: syntheticUuid(10),
        projects: [{ id: syntheticUuid(20), name: "Core" }],
        workflowStates: [
          { id: syntheticUuid(30), name: "Backlog", type: "backlog" },
          { id: syntheticUuid(31), name: "Todo", type: "todo" },
          { id: syntheticUuid(32), name: "Done", type: "completed" },
          { id: syntheticUuid(33), name: "In Progress", type: "started" },
        ],
      },
      {
        key: "gemini",
        id: syntheticUuid(11),
        projects: [{ id: syntheticUuid(21), name: "Atlas" }],
        workflowStates: [
          { id: syntheticUuid(40), name: "Icebox", type: "backlog" },
          { id: syntheticUuid(41), name: "Closed — Shipped", type: "completed" },
        ],
      },
      {
        key: "drifting",
        id: syntheticUuid(12),
        projects: [{ id: syntheticUuid(22), name: "Edges" }],
        workflowStates: [
          { id: syntheticUuid(50), name: "Backlog", type: "backlog" },
          { id: syntheticUuid(51), name: "Done", type: "completed" },
        ],
      },
      {
        key: "blanked",
        id: syntheticUuid(13),
        projects: [{ id: syntheticUuid(23), name: "Void" }],
        workflowStates: [{ id: syntheticUuid(60), name: "Backlog", type: "backlog" }],
      },
    ],
  };
}

async function snapshotFor(): Promise<ReadonlyArray<TeamMetadataCollections>> {
  return createFakeLinearPort(worldSeed()).discoverMetadata(["acme", "gemini", "drifting", "blanked"]);
}

test("fleet signature: configured name 'Done' resolves through the snapshot to the REAL type 'completed'", async () => {
  const resolved = resolveCompletionState(makeConfig(), await snapshotFor(), "acme", true);
  assert.deepEqual(resolved, {
    stateId: syntheticUuid(32),
    stateName: "Done",
    stateType: "completed",
  });
  assert.notEqual(resolved.stateType, "done", "the engine never passes the raw literal (C1.4)");
});

test("unchecked resolves the backlog arm through the same name-based path", async () => {
  assert.deepEqual(resolveCompletionState(makeConfig(), await snapshotFor(), "acme", false), {
    stateId: syntheticUuid(30),
    stateName: "Backlog",
    stateType: "backlog",
  });
});

test("per-team configuration: a second team's completion name resolves against ITS OWN record", async () => {
  assert.deepEqual(resolveCompletionState(makeConfig(), await snapshotFor(), "gemini", true), {
    stateId: syntheticUuid(41),
    stateName: "Closed — Shipped",
    stateType: "completed",
  });
});

test("unknown team fails with a sanitized EngineError — no defaultTeamKey fallback on this seam", async () => {
  const snapshot = await snapshotFor();
  assert.throws(
    () => resolveCompletionState(makeConfig(), snapshot, "nosuchteam", true),
    (error: unknown) => {
      assert.ok(error instanceof EngineError);
      assert.match((error as Error).message, /nosuchteam/, "names the offending team");
      assert.ok(!(error as Error).message.includes(SENTINEL_RAW_CONTENT), "config content never echoes");
      return true;
    },
  );
});

test("configured name missing from the live snapshot fails with a sanitized EngineError naming team + state only", async () => {
  const snapshot = await snapshotFor();
  assert.throws(
    () => resolveCompletionState(makeConfig(), snapshot, "drifting", true),
    (error: unknown) => {
      assert.ok(error instanceof EngineError);
      const message = (error as Error).message;
      assert.match(message, /Retired Name/, "names the configured state identity");
      assert.match(message, /drifting/, "names the team");
      assert.ok(!message.includes(syntheticUuid(50)), "snapshot ids/content never echo");
      assert.ok(!message.includes(SENTINEL_RAW_CONTENT));
      return true;
    },
  );
});

test("team the snapshot does not carry fails the same sanitized way (plan-time validation posture)", async () => {
  const snapshot = await createFakeLinearPort(worldSeed()).discoverMetadata(["acme"]);
  assert.throws(() => resolveCompletionState(makeConfig(), snapshot, "gemini", true), EngineError);
});

test("present-but-blank configured name fails through the existing missing branch (no trim-guess)", async () => {
  const snapshot = await snapshotFor();
  assert.throws(() => resolveCompletionState(makeConfig(), snapshot, "blanked", true), EngineError);
});

// ─────────────────────────────── C1.4 source-level regression pin ───────────────────────────────

function listSourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listSourceFiles(full));
    else if (entry.isFile() && entry.name.endsWith(".ts")) out.push(full);
  }
  return out;
}

test("C1.4 pin: no engine source path passes the literal \"done\" as stateType (TLF-001 signature stays dead)", () => {
  const engineDir = join(pkgRoot, "src", "engine");
  assert.ok(existsSync(engineDir));
  const offenders: string[] = [];
  for (const file of listSourceFiles(engineDir)) {
    const source = readFileSync(file, "utf8");
    if (/stateType\s*[:=]\s*["']done["']/.test(source)) offenders.push(file.slice(pkgRoot.length));
  }
  assert.deepEqual(offenders, [], "engine create paths must carry snapshot-resolved real values only");
});
