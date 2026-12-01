/**
 * T009 [US1] (feature 025) — create-failure taxonomy integration (research R3/R4;
 * data-model §1; contracts/create-state-resolution.md C3; quickstart scenario 3.1/3.3).
 *
 * Part 1 (the `create-predirective-failure` world): an injected error recognized by
 * NAME as `TrackerConfigError` at the create seam (the engine never imports tracker
 * classes — name matching is the frozen convention) is a KNOWN nothing-dispatched
 * failure. Pinned: cell outcome `failed` naming the config failure; intent terminal
 * `failed` (NOT `indeterminate`); ZERO `findIssuesByAttachmentUrl` reconcile calls; the
 * child subtree is skipped; the failed row is never deleted; and a later run RE-ATTEMPTS
 * (replay guard ignores `failed`) and lands under a fresh intent.
 *
 * Part 2 (the existing `indeterminate-create` world): a genuine crash-window failure
 * (an error NOT named `TrackerConfigError`) keeps the FR-012 containment posture
 * byte-identical IN RUN — reconcile ONCE by canonical URL, zero carriers ⇒ terminal
 * `indeterminate`. On resume, feature 027 supersedes the pre-027 stillness: identity is
 * re-examined under the evidence guard, never blindly replayed (re-pin T014).
 *
 * Hermetic (constitution VI): fake port + one thin test-owned decorator at the port seam;
 * zero real calls.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import type { CreateIssueInput, LinearPort } from "task-linear-sync/ports";
import type { CreateIntent } from "task-linear-sync/state";
import type { GateRequest } from "task-linear-sync/gates";

import { attachEngine, buildWorld, callsOf, callsSince, type EngineWorld } from "../helpers/engine-harness.js";
import { createSyncEngine } from "../../src/engine/create.js";

function gates(world: EngineWorld, lowConfidencePresent: boolean): GateRequest {
  return {
    applyFlag: true,
    confirmationKey: world.config.confirmationKey,
    acceptLowConfidence: lowConfidencePresent,
  };
}

function readIntents(world: EngineWorld): CreateIntent[] {
  return readdirSync(world.state.paths.intents)
    .filter((name) => name.endsWith(".json"))
    .map((name) => JSON.parse(readFileSync(join(world.state.paths.intents, name), "utf8")) as CreateIntent);
}

/** A pre-dispatch rejection shaped exactly like the tracker's named config error. */
function trackerConfigErrorShaped(message: string): Error {
  return Object.assign(new Error(message), { name: "TrackerConfigError" });
}

test("pre-dispatch TrackerConfigError ⇒ intent 'failed' (never indeterminate), zero reconcile, subtree skipped, later run re-attempts and lands", async () => {
  const w = await buildWorld("create-predirective-failure");
  try {
    // Thin decorator above the harness-recorded port: fires the named failure ONCE for
    // the checked parent's create — before delegating, so nothing ever dispatches.
    let attempts = 0;
    let armed = true;
    const failingPort: LinearPort = {
      ...w.port,
      async createIssue(input: CreateIssueInput) {
        // 026: the dispatched title is the PRESENTED one (`<Feature_Name>: ` by default), so the
        // injector matches the derivation base as a substring.
        if (input.title.includes("Provision the containment probe")) {
          attempts += 1;
          if (armed) {
            armed = false;
            throw trackerConfigErrorShaped(
              "state type 'completed' for team 'TEAM-A' was not resolved by discovery — unknown workflow state",
            );
          }
        }
        return w.port.createIssue(input);
      },
    };
    const engine = createSyncEngine({ ...w.deps, port: failingPort }, { keyProvider: w.keyProvider });

    // ── Run 1: the parent create is failed pre-dispatch. ────────────────────────────
    const plan1 = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    const applied1 = await engine.applySyncPlan(plan1, gates(w, plan1.lowConfidencePresent));

    const outcomes = new Map(applied1.operations.map((o) => [o.taskUuid, o]));
    assert.ok(applied1.operations.length >= 2, "both create cells were processed");

    const parentOutcome = [...outcomes.values()].find(
      (o) => o.decision === "create" && o.status === "failed" && (o.detail ?? "").includes("TrackerConfigError"),
    );
    assert.ok(
      parentOutcome,
      `a create cell failed naming the config failure; got ${JSON.stringify([...outcomes.values()])}`,
    );
    const skippedChild = [...outcomes.values()].find((o) => o.status === "skipped" && (o.detail ?? "").includes("subtree skipped"));
    assert.ok(skippedChild, "the child is skipped — the parent did not land");
    assert.equal(attempts, 1, "exactly one create attempt (never retried)");

    // Intent: terminal `failed` — NEVER `indeterminate` (FR-003); zero carrier reconciles.
    // The bootstrap heading page ('Containment Probe Plan') lands its own create; the
    // failed parent is the ONLY intent in the refusal posture.
    const intents = readIntents(w);
    assert.equal(intents.length, 2, "two intents: the landed heading page plus the failed parent");
    assert.equal(intents.filter((i) => i.status === "failed").length, 1, "terminal 'failed' status (data-model §1)");
    assert.equal(intents.filter((i) => i.status === "indeterminate").length, 0, "never 'indeterminate' (FR-003)");
    assert.equal(callsOf(w, "findIssuesByAttachmentUrl").length, 0, "the config-error branch skips reconcile entirely (R3)");
    assert.equal(w.fake.world.issues.size, 1, "only the heading page exists tracker-side — the parent and child do not");

    // ── Run 2: replay allowed — the guard ignores `failed`; fresh intent lands. ─────
    w.clock.advanceMs(60_000);
    const plan2 = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    const applied2 = await engine.applySyncPlan(plan2, gates(w, plan2.lowConfidencePresent));
    assert.ok(applied2.operations.length > 0);
    assert.ok(
      applied2.operations.every((o) => o.status === "applied" || (o.status === "skipped" && o.decision === "no-change")),
      `the re-run lands every create cell (the page is a no-change skip): ${JSON.stringify(applied2.operations)}`,
    );
    assert.equal(attempts, 2, "the create RE-ATTEMPTED (replay guard ignores 'failed')");
    const intents2 = readIntents(w);
    assert.equal(intents2.length, 4, "audit-retained: page + failed parent + retried parent + child rows");
    assert.equal(intents2.filter((i) => i.status === "failed").length, 1);
    assert.equal(intents2.filter((i) => i.status === "confirmed-created").length, 3, "page, parent retry, and child all confirmed");
    assert.equal(intents2.filter((i) => i.status === "indeterminate").length, 0, "no indeterminate was ever manufactured");
    assert.equal(w.fake.world.issues.size, 3, "page, parent, and child all landed");
  } finally {
    await w.dispose();
  }
});

test("genuine crash window keeps the in-run indeterminate containment posture byte-identical; resume exams identity and re-dispatches ONLY under the 027 guard (FR-009 scope guard)", async () => {
  const w = await buildWorld("indeterminate-create");
  try {
    const engine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
    const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    const mark = w.calls.length;
    const applied = await engine.applySyncPlan(plan, gates(w, plan.lowConfidencePresent));

    // The injected create failure is NOT named TrackerConfigError ⇒ crash-window path:
    // reconcile ONCE by canonical URL; zero carriers ⇒ terminal indeterminate.
    const indeterminate = [...applied.operations].filter((o) => o.status === "failed" && (o.detail ?? "").includes("outcome indeterminate"));
    assert.equal(indeterminate.length, 1, "exactly one indeterminate containment outcome");
    assert.equal(callsSince(w, mark).filter((c) => c.method === "findIssuesByAttachmentUrl").length, 1, "reconcile ran exactly once");

    const intents = readIntents(w);
    assert.equal(intents.filter((i) => i.status === "indeterminate").length, 1, "terminal indeterminate (unchanged posture)");
    assert.equal(intents.filter((i) => i.status === "failed").length, 0, "the new 'failed' status never leaks into crash windows");

    // Replay stays PROHIBITED for the contained row itself: a fresh run may only
    // re-EXAMINE identity (one probe + the immediate pre-dispatch re-check, 027
    // FR-005/FR-008) and, on recorded zero-evidence, grant the ONE guarded
    // re-dispatch — never a blind replay, never a rewrite of the original row.
    // (Pre-027 expectation re-pin, T009 precedent; T014 — the "ZERO lookups /
    // no second dispatch" stillness survives byte-identically only for LEGACY-era
    // rows, i.e. worlds written before feature 027, pinned by the legacy fixtures.)
    w.clock.advanceMs(60_000);
    const plan2 = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
    const mark2 = w.calls.length;
    await engine.applySyncPlan(plan2, gates(w, plan2.lowConfidencePresent));
    assert.equal(
      callsSince(w, mark2).filter((c) => c.method === "findIssuesByAttachmentUrl").length,
      2,
      "one re-resolution probe + one pre-dispatch absence re-check, same run — nothing more (FR-005/FR-008)",
    );
    const probeCreates = callsSince(w, mark2).filter(
      (c) => c.method === "createIssue" && (c.args[0] as CreateIssueInput).title.includes("Probe the indeterminate gauge"),
    );
    assert.equal(probeCreates.length, 1, "exactly ONE evidence-guarded re-dispatch — never a blind replay (FR-008/FR-012)");
    const intents2 = readIntents(w);
    assert.equal(intents2.filter((i) => i.status === "indeterminate").length, 1, "exactly one indeterminate row remains");
    assert.equal(
      intents2.filter((i) => i.status === "indeterminate")[0]?.resolution,
      "guarded-re-dispatch-granted",
      "the original row is retained as the spent-guard trail, never rewritten into a replay",
    );
  } finally {
    await w.dispose();
  }
});
