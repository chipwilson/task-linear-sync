/**
 * T019 [P] [US3] (feature 026) — configured `titleRules` compose with the preset
 * (spec US3 AC1/AC2/AC3; FR-005; contracts/issue-title-preset.md §4/§6 "orthogonal and
 * unchanged"; contracts/tracker-title-presentation.md C1; research R3/C1.2 ordering:
 * rule output → automatic decoration → screening).
 *
 * World `feature-prefix-upgrade` (Feature_Name `auth`, legacy undecorated seeds) is
 * re-configured per combination via `buildWorld` config overrides — the in-process
 * equivalent of an operator editing `titleRules`/`issueTitlePreset` between runs:
 *
 *  - template `{title}` (rule output = the raw own text) under `feature-prefixed` ⇒
 *    `desiredTitle` is `auth: <rule output>` — the prefix lands EXACTLY ONCE behind the
 *    rule (US3 AC1);
 *  - template `{featureName}: {title}` (the rule embeds the identity itself) ⇒
 *    `desiredTitle` is `auth: <own text>` EXACTLY ONCE on EITHER preset — "the automatic
 *    decoration never doubles a prefix already at the front" (US3 AC2, exact-front
 *    detection), and `plain` leaves the rule-authored prefix untouched (§6);
 *  - all four combinations announce through the plan report exactly what the derivation
 *    composes (FR-005) — the two matched cells pin the exact bytes, the create cell pins
 *    the screened shape (FR-009: no secret bytes on the announcement).
 *
 * Taxonomy note: with the identity-embedding template the rule output ITSELF differs
 * from the seeded (raw) checkpoint title — the base text genuinely moved, so the churn
 * labels as `title-changed`, never `title-prefix-changed` (C3.1: the prefix label is
 * reserved for moves where the derivation base already matches the record).
 *
 * Hermetic (constitution VI): fake `LinearPort`, temp state dir, fixed clock,
 * placeholder identities (Principle III). Titles prefixed `engine-title-rules-preset —`.
 */
import { test } from "node:test";
import assert from "node:assert/strict";

import type { Checkpoint, Plan } from "task-linear-sync/domain";
import type { ConfigOverrides } from "task-linear-sync/config";

import {
  attachEngine,
  buildWorld,
  readExpectedJson,
  seedCheckpoints,
  type EngineWorld,
} from "../helpers/engine-harness.js";

import { createSyncEngine } from "../../src/engine/create.js";

const UUID_11 = "8bf72d2d-c37f-57ac-8c66-7a3bc0b704c6";
const UUID_12 = "eddeb6d3-c777-5e0b-a282-6ef904267388";

/** The world's two matched derivation bases (raw own texts). */
const BASE_11 = "Rotate the alpha report";
const BASE_12 = "Rotate the beta report";

const entryOf = (plan: Plan, taskUuid: string) => {
  const entry = plan.entries.find((e) => e.taskUuid === taskUuid);
  assert.ok(entry !== undefined, `plan entry ${taskUuid} exists`);
  return entry!;
};

/** Plan over the upgrade world re-configured with `overrides` (legacy seeds first). */
async function planWith(overrides: ConfigOverrides): Promise<{ readonly w: EngineWorld; readonly plan: Plan }> {
  const w = await buildWorld("feature-prefix-upgrade", { config: overrides });
  await seedCheckpoints(w, readExpectedJson<Record<string, Checkpoint>>(w, "checkpoint-seed.json"));
  const engine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
  const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
  return { w, plan };
}

/** The prefix occurs EXACTLY ONCE (never doubled) on every title-bearing announcement. */
const onceOnly = (title: string): void => {
  assert.equal(title.split("auth: ").length - 1, 1, `prefix lands exactly once: ${JSON.stringify(title)}`);
  assert.ok(title.startsWith("auth: "), `the identity rides at the front: ${JSON.stringify(title)}`);
};

test("engine-title-rules-preset — template {title} × feature-prefixed: auth: <rule output> exactly once on every cell (US3 AC1, FR-005)", async () => {
  const { w, plan } = await planWith({ titleRules: ["{title}"] });
  try {
    const e11 = entryOf(plan, UUID_11);
    const e12 = entryOf(plan, UUID_12);
    // Rule output === raw own text; the automatic decoration rides OUTSIDE it, once (R3).
    assert.equal(e11.desiredTitle, `auth: ${BASE_11}`, "plan announcement equals the derivation (FR-005)");
    assert.equal(e12.desiredTitle, `auth: ${BASE_12}`);
    onceOnly(e11.desiredTitle!);
    onceOnly(e12.desiredTitle!);
    // The base itself matches the legacy record ⇒ this is a PREFIX move, not a text move.
    assert.ok(e11.reasons.includes("title-prefix-changed") && !e11.reasons.includes("title-changed"), "C3.1 taxonomy holds under a rule path");
    // The create cell announces the decorated, SCREENED form (FR-009 — no secret bytes).
    const created = plan.entries.find((e) => e.decision === "create")!;
    assert.ok(!created.desiredTitle!.includes("SECRET123"), "screening runs AFTER composition (FR-009)");
    assert.match(created.desiredTitle!, /^auth: Rotate .* report$/, "the create announcement is the decorated rule output");
  } finally {
    await w.dispose();
  }
});

test("engine-title-rules-preset — template {title} × plain: the rule output stands undecorated (contract §4, orthogonal §6)", async () => {
  const { w, plan } = await planWith({ titleRules: ["{title}"], issueTitlePreset: "plain" });
  try {
    assert.equal(entryOf(plan, UUID_11).desiredTitle, BASE_11, "plain announces exactly the rule output");
    assert.equal(entryOf(plan, UUID_12).desiredTitle, BASE_12);
    // The plain announcement equals the legacy record byte-for-byte ⇒ zero title debt.
    for (const uuid of [UUID_11, UUID_12]) {
      const entry = entryOf(plan, uuid);
      assert.equal(entry.decision, "no-change", "plain over the raw seed owes nothing");
      assert.deepEqual([...entry.changedFields], []);
    }
  } finally {
    await w.dispose();
  }
});

test("engine-title-rules-preset — template {featureName}: {title} on EITHER preset lands the identity exactly once — never doubled (US3 AC2)", async () => {
  for (const preset of ["feature-prefixed", "plain"] as const) {
    const { w, plan } = await planWith({ titleRules: ["{featureName}: {title}"], issueTitlePreset: preset });
    try {
      for (const [uuid, base] of [[UUID_11, BASE_11], [UUID_12, BASE_12]] as const) {
        const entry = entryOf(plan, uuid);
        assert.equal(
          entry.desiredTitle,
          `auth: ${base}`,
          `${preset}: the rule composed 'auth: ' and the automatic decoration refused to double it`,
        );
        onceOnly(entry.desiredTitle!);
        // The rule OUTPUT differs from the legacy raw record — the base text genuinely
        // moved, so this is a TEXT move, never the prefix-move label (C3.1).
        assert.ok(entry.reasons.includes("title-changed"), `${preset}: identity-embedding rule changes the BASE (C3.1)`);
        assert.ok(!entry.reasons.includes("title-prefix-changed"), `${preset}: prefix label reserved for pure preset moves`);
      }
      const created = plan.entries.find((e) => e.decision === "create")!;
      assert.ok(!created.desiredTitle!.includes("SECRET123"), "screening runs AFTER composition (FR-009)");
      assert.match(created.desiredTitle!, /^auth: Rotate .* report$/, "even the create lands the identity exactly once");
      onceOnly(created.desiredTitle!);
    } finally {
      await w.dispose();
    }
  }
});
