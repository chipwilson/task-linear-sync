/**
 * Feature 039 (T023 [US4]) — determinism over every 039 bmad world (Principle IV;
 * data-model invariant 4; contract C6.4): two consecutive `buildSyncPlan` runs over
 * unchanged inputs serialize byte-identically (content-derived planId included — the
 * fake clock is fixed, so a drift in discovery ordering, precedence, exclusion, or the
 * `bmadDiscovery` projection shows up as a byte delta).
 */
import { test } from "node:test";
import assert from "node:assert/strict";

import { buildWorld, type EngineWorld } from "../helpers/engine-harness.js";
import { createSyncEngine } from "../../src/engine/create.js";

for (const world of ["bmad-trio-docs", "bmad-output-stories", "bmad-mixed-folder", "bmad-method-templates"]) {
  test(`039 determinism: repeated plans over '${world}' are byte-identical`, async () => {
    const w: EngineWorld = await buildWorld(world);
    try {
      const engine = createSyncEngine({ ...w.deps }, { keyProvider: w.keyProvider });
      const first = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
      const second = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
      assert.equal(
        JSON.stringify(second),
        JSON.stringify(first),
        "repeated plan build must be byte-for-byte identical (ordering, identities, projections)",
      );
    } finally {
      await w.dispose();
    }
  });
}
