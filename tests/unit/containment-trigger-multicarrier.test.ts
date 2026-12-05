/**
 * Feature 030 (T021 [US3]) — the multi-carrier un-containment trigger truth table,
 * data-model §4 VERBATIM (contract C17.3; research D6). The evaluator stays PURE:
 * row evidence + the CURRENT plan's derived titles + runId in, decision out — no
 * tracker access, no clock (C17.3.3); only the gated apply lane ever calls it.
 *
 * Truth table (data-model §4):
 *  | current derived title matches ≥1 recorded `carriers[].title` | no  | remain contained |
 *  | matches ≥1 recorded carrier title                            | yes | un-contain `operator-release` |
 *  | matches NO recorded carrier title (row's task renamed)       | no  | un-contain `evidence-change` |
 *  | matches no recorded carrier title                            | yes | un-contain `operator-release` (consumed anyway) |
 *  | sibling-only rename (row title unchanged)                    | no  | remain contained |
 *  | newest snapshot has no `carriers[]` (legacy)                 | any | remain contained — ALWAYS (V2, D10) |
 * Both triggers hold ⇒ release wins (consumed either way, C17.3.2).
 *
 * Hermetic (constitution VI): hand-built rows and derived-title lists; zero I/O.
 */
import { test } from "node:test";
import assert from "node:assert/strict";

import type { ContainmentEvidence, CreateIntent, CreateIntentTrailEntry } from "task-linear-sync/state";

import { evaluateUncontainment, type CurrentPlanDerivedTitle } from "../../src/engine/containment.js";

const UUID = "0a0b0c0d-3030-4000-8000-000000000021";
const SIBLING = "0a0b0c0d-3030-4000-8000-0000000000b2";
const RUN = "run-030-t021";

const K = "sync-demo: Reconcile the colliding ledger";

/** Post-030 multi-carrier evidence: structured competing carrier set (C17.1.1). */
const MC_BLOCK: ContainmentEvidence = {
  class: "multi-carrier",
  dispatchedTitle: K,
  collisionTitles: ["sync-demo: reconcile the colliding ledger"],
  carriers: [
    { issueId: "iss-acme-5", issueKey: "ACME-5", title: K },
    { issueId: "iss-acme-6", issueKey: "ACME-6", title: K },
  ],
  planRef: { taskUuid: UUID, file: "specs/sync-demo/tasks.md", line: 3 },
  containedAt: "2026-12-04T09:00:00.000Z",
  containedRunId: "run-030-seed",
};

/** Pre-030 multi-carrier evidence: count-in-prose era — NO structured `carriers` (C17.1.3). */
const LEGACY_MC_BLOCK: ContainmentEvidence = {
  class: "multi-carrier",
  dispatchedTitle: K,
  collisionTitles: ["sync-demo: reconcile the colliding ledger"],
  planRef: { taskUuid: UUID, file: "specs/sync-demo/tasks.md", line: 3 },
  containedAt: "2026-11-01T09:00:00.000Z",
  containedRunId: "run-027-era",
};

/**
 * The frozen permanently-contained multi-carrier row (data-model §5, 030-era shape):
 * the dispatch legs (`gateBlockDisposition`, probe ≥2 tail) write the containment block
 * with NO `terminal` field — eligibility is structural, never terminal-vocabulary-based.
 */
function mcRow(block: ContainmentEvidence | undefined, trail: readonly CreateIntentTrailEntry[] = []): CreateIntent {
  return {
    intentId: "int-030-t021",
    runId: "run-030-seed",
    taskUuid: UUID,
    targetTeamKey: "TEAM-A",
    targetProject: "proj-alpha",
    status: "indeterminate",
    createdAt: "2026-12-04T09:00:00.000Z",
    updatedAt: "2026-12-04T09:00:00.000Z",
    ambiguityClass: "multi-carrier",
    resolution: "permanently-contained",
    ambiguityCause: "create outcome indeterminate (2 carriers share the canonical identity — integrity diagnostic)",
    ...(block !== undefined ? { containment: block } : {}),
    ...(trail.length > 0 ? { trail } : {}),
  };
}

function pendingRelease(seq = 1): CreateIntentTrailEntry {
  return {
    kind: "release-recorded",
    seq,
    at: "2026-12-04T10:00:00.000Z",
    idempotencyKey: "int-030-t021|release|1701234567890|0",
    actor: "operator:test",
  };
}

/** Current-plan derived titles: the row's live title plus one non-colliding sibling. */
function planWith(rowTitle: string, siblingTitle = "sync-demo: Recalibrate the unrelated dial"): CurrentPlanDerivedTitle[] {
  return [
    { taskUuid: UUID, title: rowTitle, featureName: "sync-demo" },
    { taskUuid: SIBLING, title: siblingTitle, featureName: "sync-demo" },
  ];
}

// ── data-model §4 rows 1–2: title matches a recorded carrier ──────────────────────

test("§4 row 1 — title matches a recorded carrier, no release ⇒ REMAIN contained (escalate)", () => {
  const d = evaluateUncontainment(mcRow(MC_BLOCK), planWith(K), RUN);
  assert.equal(d.uncontain, false, "the carriers still compete — nothing lifts");
  assert.equal(d.trigger, undefined);
  assert.equal(d.proof.currentTitle, K);
});

test("§4 row 2 — title matches a recorded carrier + pending release ⇒ un-contain via operator-release", () => {
  const row = mcRow(MC_BLOCK, [pendingRelease()]);
  const d = evaluateUncontainment(row, planWith(K), RUN);
  assert.equal(d.uncontain, true);
  assert.equal(d.trigger, "operator-release");
  assert.equal(d.proof.pendingReleaseKey, "int-030-t021|release|1701234567890|0", "the exact pending key rides the proof (C12.3.2)");
});

// ── data-model §4 rows 3–4: title matches NO recorded carrier (row's task renamed) ──

test("§4 row 3 — row's task renamed, matches no recorded carrier, no release ⇒ un-contain via evidence-change", () => {
  const d = evaluateUncontainment(mcRow(MC_BLOCK), planWith("sync-demo: Reconcile the quiet index"), RUN);
  assert.equal(d.uncontain, true);
  assert.equal(d.trigger, "evidence-change", "the row title no longer matches ANY recorded carrier title (C17.3.1)");
  assert.equal(d.proof.pendingReleaseKey, undefined);
});

test("§4 row 4 — matches no recorded carrier + pending release ⇒ operator-release wins (consumed anyway)", () => {
  const row = mcRow(MC_BLOCK, [pendingRelease()]);
  const d = evaluateUncontainment(row, planWith("sync-demo: Reconcile the quiet index"), RUN);
  assert.equal(d.uncontain, true);
  assert.equal(d.trigger, "operator-release", "release wins when both triggers hold (C17.3.2)");
  assert.equal(d.proof.pendingReleaseKey, "int-030-t021|release|1701234567890|0", "the release is consumed either way");
});

// ── data-model §4 row 5: sibling-only rename (row title still matches) ─────────────

test("§4 row 5 — sibling rename leaves the row title matching a recorded carrier ⇒ REMAIN contained", () => {
  // The sibling task now carries the SAME decorated title the row holds — the recorded
  // carriers still compete for THIS row, so nothing lifts (D6: the collision stands).
  const d = evaluateUncontainment(mcRow(MC_BLOCK), planWith(K, K), RUN);
  assert.equal(d.uncontain, false);
  assert.equal(d.trigger, undefined);
});

// ── data-model §4 row 6: legacy newest snapshot without carriers[] ⇒ ALWAYS remain ──

test("§4 row 6 — newest snapshot WITHOUT carriers[] (legacy) ⇒ remain contained, any inputs (V2/D10)", () => {
  const variants: Array<{ name: string; row: CreateIntent; title: string }> = [
    { name: "matching title, no release", row: mcRow(LEGACY_MC_BLOCK), title: K },
    { name: "matching title, pending release", row: mcRow(LEGACY_MC_BLOCK, [pendingRelease()]), title: K },
    { name: "renamed title, no release", row: mcRow(LEGACY_MC_BLOCK), title: "sync-demo: Renamed away entirely" },
    { name: "renamed title, pending release", row: mcRow(LEGACY_MC_BLOCK, [pendingRelease()]), title: "sync-demo: Renamed away entirely" },
  ];
  for (const v of variants) {
    const d = evaluateUncontainment(v.row, planWith(v.title), RUN);
    assert.equal(d.uncontain, false, `legacy evidence-less row (${v.name}) — ALWAYS remain contained`);
    assert.equal(d.trigger, undefined);
  }
});

test("§4 row 6 — a legacy NEWEST snapshot (trail re-containment without carriers) freezes even beside structured history", () => {
  const row = mcRow(MC_BLOCK, [
    {
      kind: "retry-cycle-recontained",
      seq: 1,
      at: "2026-12-04T11:00:00.000Z",
      trigger: "evidence-change",
      runId: "run-030-older",
      evidence: { ...MC_BLOCK, containedRunId: "run-030-older" },
    },
    {
      // The NEWEST snapshot is evidence-less multi-carrier (a pre-030-style record):
      // remediation eligibility reads the NEWEST snapshot, so the row is frozen (V2).
      kind: "retry-cycle-recontained",
      seq: 2,
      at: "2026-12-04T12:00:00.000Z",
      trigger: "evidence-change",
      runId: "run-030-newest",
      evidence: LEGACY_MC_BLOCK,
    },
  ]);
  const d = evaluateUncontainment(row, planWith("sync-demo: Renamed away entirely"), RUN);
  assert.equal(d.uncontain, false, "newest snapshot without carriers[] ⇒ remain contained — ALWAYS");
});

// ── lineage guard: the rule governs TITLE-COLLISION carriers only ──────────────────

test("C17.3.1/FR-014 — identity-duplicate carriers never sharing the row title keep the 0.13.0 frozen posture (no perpetual auto-trigger)", () => {
  // 027 reconcile shape: carriers carry the task's identity attachment but their OWN
  // titles (never the row's). The row's title never matched a recorded carrier title,
  // so the evidence-change rule ("renaming REMOVED the row from the collision set")
  // has no collision to remove — the row stays frozen regardless of renames (a
  // always-firing trigger would re-probe a contained row every run, violating the
  // zero-request invariant and the 027 never-re-probed posture).
  const dupBlock: ContainmentEvidence = {
    class: "multi-carrier",
    dispatchedTitle: K,
    collisionTitles: [], // no plan-side title collision recorded
    carriers: [
      { issueId: "iss-dup-1", issueKey: "DUP-1", title: "Unrelated carrier one" },
      { issueId: "iss-dup-2", issueKey: "DUP-2", title: "Unrelated carrier two" },
    ],
    planRef: { taskUuid: UUID, file: "specs/sync-demo/tasks.md", line: 3 },
    containedAt: "2026-12-04T09:00:00.000Z",
    containedRunId: "run-030-seed",
  };
  assert.equal(evaluateUncontainment(mcRow(dupBlock), planWith(K), RUN).uncontain, false, "title unchanged ⇒ remain");
  assert.equal(evaluateUncontainment(mcRow(dupBlock), planWith("sync-demo: Renamed away"), RUN).uncontain, false, "rename ⇒ STILL remain (no title-collision lineage)");
  // operator-release remains the one exit for these rows (C17.3.2 class-symmetric).
  const d = evaluateUncontainment(mcRow(dupBlock, [pendingRelease()]), planWith(K), RUN);
  assert.equal(d.uncontain, true, "pending release lifts any evidence-bearing row");
  assert.equal(d.trigger, "operator-release");
});

// ── truth-table guards: non-contained shapes never evaluate ────────────────────────

test("guards — a non-contained or evidence-less row never un-contains (frozen-posture symmetry)", () => {
  const notContained = { ...mcRow(MC_BLOCK), resolution: "re-resolvable" as const, terminal: undefined };
  assert.equal(evaluateUncontainment(notContained, planWith("sync-demo: Renamed away entirely"), RUN).uncontain, false, "resolution guard");
  const noBlock = { ...mcRow(undefined) };
  assert.equal(evaluateUncontainment(noBlock, planWith("sync-demo: Renamed away entirely"), RUN).uncontain, false, "legacy no-block guard (C17.6.3)");
  const offPlan = evaluateUncontainment(mcRow(MC_BLOCK), [{ taskUuid: SIBLING, title: "sync-demo: Something else" }], RUN);
  assert.equal(offPlan.uncontain, false, "a contained task ABSENT from the current plan stays contained (honesty posture)");
});
