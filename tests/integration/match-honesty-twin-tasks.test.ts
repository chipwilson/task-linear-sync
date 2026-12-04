/**
 * T006 [US1] — twin "Tasks" across two features (feature 030, quickstart Scenario 1,
 * acceptance 1, SC-001). Two plan tasks share the base title `Tasks` under `specs/changes/`
 * and `specs/initiatives/`; the tracker pre-seeds the initiatives task's legitimate durable
 * carrier (ACME-2) and a rename-era ORPHAN look-alike (ACME-1, same decorated title, no
 * attachment — the decoration grammar is its only feature component). Pre-030 the
 * `title-contained` leak (39+10 = 49 ≥ plausible floor) ADOPTS the orphan for
 * the changes task — cross-feature pairing with no honesty signal, followed by a bootstrap
 * identity stamp that poisons the next projection. Post-gate (C15.2.2/C15.2.5): the orphan
 * is NOT adopted, the changes task creates its OWN carrier, and the look-alike surfaces
 * ONLY through the existing `unmapped` projection with ZERO title writes on either side.
 *
 * Assertions are on TRACKER STATE (`world.fake.world.issues` titles) and the request log.
 * Hermetic (constitution VI): fake `LinearPort`, injected clock, placeholder identities.
 * Titles prefixed `match-honesty-twin-tasks —` (tier pattern).
 */
import { test } from "node:test";
import assert from "node:assert/strict";

import type { Plan } from "task-linear-sync/domain";
import type { GateRequest } from "task-linear-sync/gates";
import type { IssueUpdatePatch } from "task-linear-sync/ports";
import type { SyncEngine } from "task-linear-sync/ports";

import { attachEngine, buildWorld, callsMark, callsOf, type EngineWorld } from "../helpers/engine-harness.js";
import { createSyncEngine } from "../../src/engine/create.js";

const UUID_CHANGES = "5a1335c2-47c1-5a85-8dd7-269eb1298064";
const UUID_INITIATIVES = "3c9006e5-dba5-559f-aaaa-7b7c05d14bbc";
const ORPHAN = "ac000000-0000-4000-8000-000000000301"; // ACME-1 — wrong-feature look-alike
const OWN_CARRIER = "ac000000-0000-4000-8000-000000000302"; // ACME-2 — initiatives' durable carrier

const gates = (w: EngineWorld, plan: Plan): GateRequest => ({
  applyFlag: true,
  confirmationKey: w.config.confirmationKey,
  acceptLowConfidence: plan.lowConfidencePresent,
});

const trackerTitle = (w: EngineWorld, issueId: string): string | undefined => w.fake.world.issues.get(issueId)?.title;

const titleOps = (w: EngineWorld, mark: number) =>
  callsOf(w, "updateIssue", mark).filter((c) => c.ok && (c.args[1] as IssueUpdatePatch).title !== undefined);

const entryOf = (plan: Plan, uuid: string) => plan.entries.find((e) => e.taskUuid === uuid)!;

test("match-honesty-twin-tasks — run 1: the look-alike is NOT adopted; the changes task creates its own carrier; zero title writes (C15.2.5, acceptance 1)", async () => {
  const w = await buildWorld("match-honesty-twin-tasks");
  try {
    const engine: SyncEngine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
    const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });

    const changes = entryOf(plan, UUID_CHANGES);
    assert.equal(changes.decision, "create", "the gate removes the contained-leak pairing — the task takes the ordinary create path");
    assert.notEqual(changes.match?.issueId, ORPHAN, "the wrong-feature carrier is never the pairing");
    const initiatives = entryOf(plan, UUID_INITIATIVES);
    assert.equal(initiatives.match?.issueId, OWN_CARRIER, "the initiatives task keeps its legitimate durable carrier");
    assert.equal(initiatives.match?.durableIdentity, true, "durable identity is untouched by the gate (C15.2.3)");

    const mark = callsMark(w);
    const res = await engine.applySyncPlan(plan, gates(w, plan));
    assert.equal(res.status, "applied");

    const created = callsOf(w, "createIssue", mark);
    assert.equal(created.length, 1, "exactly one create — the changes task's own carrier");
    assert.match(String((created[0]!.args[0] as { title?: string } | undefined)?.title ?? ""), /^changes: Tasks$/);
    assert.equal(titleOps(w, mark).length, 0, "ZERO title writes anywhere: neither look-alike is rewritten (C15.2.5)");

    assert.equal(trackerTitle(w, ORPHAN), "initiatives: Tasks", "the orphan's tracker title is byte-unchanged");
    assert.equal(trackerTitle(w, OWN_CARRIER), "initiatives: Tasks", "the legitimate carrier is untouched");
    const titles = [...w.fake.world.issues.values()].map((i) => i.title);
    assert.ok(titles.includes("changes: Tasks"), "the changes task's own carrier carries its OWN feature prefix");
    assert.equal(w.fake.world.issues.size, 3, "two seeded look-alikes + one honest create — no adoption, no duplication beyond the create");
  } finally {
    await w.dispose();
  }
});

test("match-honesty-twin-tasks — the look-alike surfaces ONLY through the existing unmapped projection", async () => {
  const w = await buildWorld("match-honesty-twin-tasks");
  try {
    const engine: SyncEngine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
    const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    const unmappedIds = (plan.unmappedIssues ?? []).map((u) => u.issueId);
    assert.ok(unmappedIds.includes(ORPHAN), "the rejected look-alike surfaces via the existing unmapped projection (T012)");
  } finally {
    await w.dispose();
  }
});

test("match-honesty-twin-tasks — to convergence: one carrier per task, zero cross-update events, zero title diffs (SC-001)", async () => {
  const w = await buildWorld("match-honesty-twin-tasks");
  try {
    const engine: SyncEngine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
    const plan1 = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    await engine.applySyncPlan(plan1, gates(w, plan1));

    const mark = callsMark(w);
    const plan2 = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    const res2 = await engine.applySyncPlan(plan2, gates(w, plan2));
    assert.equal(res2.status, "applied");
    assert.equal(callsOf(w, "updateIssue", mark).filter((c) => c.ok).length + callsOf(w, "createIssue", mark).filter((c) => c.ok).length, 0, "run 2 mutates NOTHING");
    assert.deepEqual(
      plan2.entries.flatMap((e) => e.reasons.filter((r) => r === "title-changed" || r === "title-prefix-changed")),
      [],
      "the converged plan carries zero title diffs",
    );

    const changes = entryOf(plan2, UUID_CHANGES);
    const initiatives = entryOf(plan2, UUID_INITIATIVES);
    assert.ok(changes.match !== undefined && initiatives.match !== undefined, "both tasks are paired after convergence");
    assert.notEqual(changes.match!.issueId, initiatives.match!.issueId, "one carrier each — never the same issue");
    assert.equal(trackerTitle(w, changes.match!.issueId), "changes: Tasks");
    assert.equal(trackerTitle(w, initiatives.match!.issueId), "initiatives: Tasks");
  } finally {
    await w.dispose();
  }
});
