/**
 * T017 [US2] — the one-carrier-per-canonical-title property sweep (feature 030
 * C16.4.3, FR-016(3), SC-003): scripted interleavings — timeout-with-carrier,
 * spawned-over-live-row, same-run double-claim on one title — swept over the plan
 * shapes, asserting on EVERY lane:
 *
 *   INV-1 (per-run): at most ONE `createIssue` per canonical title per run;
 *   INV-2 (tracker): at most ONE engine-created issue per canonical title per lane —
 *       and ZERO whenever a carrier for the title pre-existed the dispatch;
 *   INV-3 (determinism): identical scripted inputs ⇒ identical outcomes and report
 *       bytes across two identical drives (Principle IV / C16.4.1).
 *
 * Deterministic pseudo-random lane selection (fixed-seed LCG, property-tier posture:
 * no Math.random, no wall clock). Worlds: `title-uniqueness-sweep` (case-twin double
 * claim + control), `duplicate-carrier-invariant` (clean create + mid-run carrier +
 * timeout), `spawned-intent-over-live-row` (ambiguous row + guarded re-dispatch).
 *
 * Titles prefixed `title-uniqueness-sweep —`.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import type { Plan } from "task-linear-sync/domain";
import type { GateRequest } from "task-linear-sync/gates";
import type { ApplyResult, CreateIssueInput, LinearPort } from "task-linear-sync/ports";
import { normalizeTitle } from "task-linear-sync/matching";

import { attachEngine, buildWorld, callsMark, callsOf, type EngineWorld } from "../helpers/engine-harness.js";
import { createSyncEngine } from "../../src/engine/create.js";

const WORLD = {
  twins: "title-uniqueness-sweep",
  clean: "duplicate-carrier-invariant",
  ambiguous: "spawned-intent-over-live-row",
} as const;

/** Per-world probe: the canonical title the lane watches + a substring for create matching. */
const WATCH = {
  [WORLD.twins]: { key: "sync-demo: Sweep the canonical ledger", includes: "Sweep the canonical ledger" },
  [WORLD.clean]: { key: "sync-demo: Reconcile the quiet index", includes: "Reconcile the quiet index" },
  [WORLD.ambiguous]: { key: "sync-demo: Spawn the phantom carrier", includes: "Spawn the phantom carrier" },
} as const;

interface LaneScript {
  readonly name: string;
  readonly world: (typeof WORLD)[keyof typeof WORLD];
  /** Carriers seeded for the watched title immediately AFTER the run-1 plan is built. */
  readonly seedCarriers: 0 | 1 | 2;
  /** Crash window on the run-1 create: the tracker creates, the engine loses the response. */
  readonly crash: boolean;
  /** The canonical-URL carrier probe times out during run 1. */
  readonly probeTimeout: boolean;
  /** Extra clean runs driven after the scripted lane (posture persistence). */
  readonly tailRuns: number;
}

/** The scripted lane matrix (C16.4.3: timeout-with-carrier, spawned-over-live-row, double-claim). */
const LANES: readonly LaneScript[] = [
  { name: "same-run double-claim on one canonical title", world: WORLD.twins, seedCarriers: 0, crash: false, probeTimeout: false, tailRuns: 0 },
  { name: "clean create, no carrier", world: WORLD.clean, seedCarriers: 0, crash: false, probeTimeout: false, tailRuns: 1 },
  { name: "clean create, one carrier arrives mid-run", world: WORLD.clean, seedCarriers: 1, crash: false, probeTimeout: false, tailRuns: 1 },
  { name: "clean create, two carriers arrive mid-run", world: WORLD.clean, seedCarriers: 2, crash: false, probeTimeout: false, tailRuns: 0 },
  { name: "timeout with a carrier present", world: WORLD.clean, seedCarriers: 1, crash: true, probeTimeout: true, tailRuns: 1 },
  { name: "crash window, no seeded carrier", world: WORLD.clean, seedCarriers: 0, crash: true, probeTimeout: false, tailRuns: 2 },
  { name: "ambiguous row, one carrier appears before the guarded re-dispatch", world: WORLD.ambiguous, seedCarriers: 1, crash: false, probeTimeout: false, tailRuns: 2 },
  { name: "ambiguous row, two carriers appear before the guarded re-dispatch", world: WORLD.ambiguous, seedCarriers: 2, crash: false, probeTimeout: false, tailRuns: 2 },
  { name: "ambiguous row + probe timeout with carriers present", world: WORLD.ambiguous, seedCarriers: 1, crash: false, probeTimeout: true, tailRuns: 1 },
  { name: "ambiguous row, nothing arrives", world: WORLD.ambiguous, seedCarriers: 0, crash: false, probeTimeout: false, tailRuns: 2 },
] as const;

/** Deterministic LCG PRNG (property-tier posture). */
function lcg(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    if (s === 0) s = 1;
    return s / 0x100000000;
  };
}

function shuffle<T>(items: readonly T[], rand: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

const gates = (w: EngineWorld, plan: Plan): GateRequest => ({
  applyFlag: true,
  confirmationKey: w.config.confirmationKey,
  acceptLowConfidence: plan.lowConfidencePresent,
});

function crashOncePort(port: LinearPort, titleIncludes: string): LinearPort {
  let armed = true;
  return {
    ...port,
    async createIssue(input: CreateIssueInput) {
      const view = await port.createIssue(input);
      if (armed && input.title.includes(titleIncludes)) {
        armed = false;
        throw new Error("connection reset mid-request");
      }
      return view;
    },
  };
}

function seedCarrier(w: EngineWorld, n: number, title: string): void {
  const id = `ac000000-0000-4000-8000-0000000003${n}`;
  w.fake.world.issues.set(id, {
    id,
    key: `ACME-${n}`,
    teamKey: "TEAM-A",
    projectId: "proj-alpha",
    title,
    description: "Imported copy — created outside the engine.\n",
    stateType: "todo",
    updatedAt: "2026-01-01T00:00:01.000Z",
    archived: false,
  });
}

const engineIssuesFor = (w: EngineWorld, key: string): number => {
  const k = normalizeTitle(key);
  return [...w.fake.world.issues.values()].filter((i) => i.key.startsWith("TEA-") && normalizeTitle(i.title) === k).length;
};
/** Canonical (case-folded) equality of a dispatched create title with the watched title. */
const isWatchedCreate = (c: { ok: boolean; args: readonly unknown[] }, key: string): boolean =>
  normalizeTitle(String((c.args[0] as CreateIssueInput).title ?? "")) === normalizeTitle(key);

/** One full lane drive; returns the per-run report JSONs (determinism currency). */
async function driveLane(lane: LaneScript): Promise<{ statuses: string[]; reports: string[] }> {
  const w = await buildWorld(lane.world);
  const watch = WATCH[lane.world];
  const statuses: string[] = [];
  const reports: string[] = [];
  try {
    if (lane.probeTimeout) w.fake.scriptFailure("findIssuesByAttachmentUrl", { atCall: 1, kind: "network" });

    // Run 1 — plan freezes FIRST so mid-run carrier arrivals are outside the plan lane.
    // A crash-window lane rides a port wrapper that loses the create response once.
    const engine = lane.crash
      ? createSyncEngine({ ...w.deps, port: crashOncePort(w.port, watch.includes) }, { keyProvider: w.keyProvider })
      : attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
    const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    for (let n = 0; n < lane.seedCarriers; n += 1) seedCarrier(w, 5 + n, watch.key);
    const mark1 = callsMark(w);
    const res1 = await engine.applySyncPlan(plan, gates(w, plan));
    statuses.push(res1.status);
    reports.push(normalizeReport(w, res1));

    // INV-1 (run 1): at most ONE create per canonical title per run — the double-claim
    // lane makes this bite: the twins share ONE canonical title (case-only variants).
    const run1Creates = callsOf(w, "createIssue", mark1).filter((c) => isWatchedCreate(c, watch.key));
    const perTaskRun1 = new Map<string, number>();
    for (const c of run1Creates) {
      const t = normalizeTitle(String((c.args[0] as CreateIssueInput).title));
      perTaskRun1.set(t, (perTaskRun1.get(t) ?? 0) + 1);
    }
    for (const [k, count] of perTaskRun1) {
      assert.ok(count <= 1, `lane "${lane.name}": run 1 issues at most ONE create per canonical title (${k}) — got ${String(count)} (C16.2.2)`);
    }
    if (lane.seedCarriers > 0) {
      assert.equal(run1Creates.length, 0, `lane "${lane.name}": with a carrier present, ZERO create requests may ride run 1 (C16.1.1)`);
    }

    // Tail runs — clean engines, no further scripting.
    for (let r = 0; r < lane.tailRuns; r += 1) {
      w.clock.advanceMs(1000);
      const tailEngine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
      const tailPlan = await tailEngine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
      const markN = callsMark(w);
      const resN = await tailEngine.applySyncPlan(tailPlan, gates(w, tailPlan));
      statuses.push(resN.status);
      reports.push(normalizeReport(w, resN));
      const tailCreates = callsOf(w, "createIssue", markN).filter((c) => isWatchedCreate(c, watch.key));
      if (lane.seedCarriers > 0) {
        assert.equal(tailCreates.length, 0, `lane "${lane.name}": a title whose carrier exists outside the engine never gains an engine create (C16.3.2)`);
      }
      assert.ok(
        tailCreates.length <= 1,
        `lane "${lane.name}": at most one create per canonical title per tail run (C16.2.2)`,
      );
    }

    // INV-2 (tracker level): ≤1 engine issue per canonical title; 0 when carriers pre-existed.
    assert.ok(
      engineIssuesFor(w, watch.key) <= 1,
      `lane "${lane.name}": at most ONE engine issue for the canonical title (C16.3.1)`,
    );
    if (lane.seedCarriers > 0) {
      assert.equal(engineIssuesFor(w, watch.key), 0, `lane "${lane.name}": the engine adds NOTHING to a colliding title`);
    }
    return { statuses, reports };
  } finally {
    await w.dispose();
  }
}

/**
 * Report bytes with the ENVIRONMENT identity material stripped: the envelope keys and
 * the 64-hex ids derived from `planId` (which hashes the absolute repository root — a
 * random temp path per drive). What remains is the gate-relevant POSTURE: statuses,
 * classifications, terminals, notes, causes, and counts — the C16.4.1 currency.
 */
function normalizeReport(w: EngineWorld, res: ApplyResult): string {
  const raw = JSON.parse(readFileSync(join(w.state.paths.reports, res.runId, "report.json"), "utf8")) as Record<string, unknown>;
  for (const envelope of ["generatedAt", "repositoryRoot", "runId", "planId", "stateDirectory"]) delete raw[envelope];
  return JSON.stringify(raw).replace(/[0-9a-f]{64}/g, "<id>");
}

test("title-uniqueness-sweep — scripted interleavings keep ONE engine carrier per canonical title in 100% of lanes (C16.4.3, SC-003)", async () => {
  const rand = lcg(0x030c16);
  for (const lane of shuffle(LANES, rand)) {
    await driveLane(lane);
  }
});

test("title-uniqueness-sweep — identical scripted inputs ⇒ identical outcomes and report bytes across two drives (Principle IV, C16.4.1)", async () => {
  const rand = lcg(0x030c17);
  for (const lane of shuffle(LANES, rand)) {
    const a = await driveLane(lane);
    const b = await driveLane(lane);
    assert.deepEqual(b.statuses, a.statuses, `lane "${lane.name}": identical run statuses across two identical drives`);
    assert.deepEqual(b.reports, a.reports, `lane "${lane.name}": identical report posture across two identical drives`);
  }
});
