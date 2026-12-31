/**
 * T023 [US4] — `archivedPlansPolicy` validation pair (feature 038;
 * contracts/archived-plans-policy.md C1; spec US4 Independent Test). Shape mirror of the
 * 031 headingTaskPolicy suite: both values load; EVERYTHING else — `"legacy"`, booleans,
 * `null`, `""`, numbers, arrays, objects — refuses with the named typed error, no silent
 * fallback; omission resolves to the built-in default `"include"`; the resolved value is
 * visible in the effective configuration (deep-merge precedence preserved).
 */
import { test } from "node:test";
import assert from "node:assert/strict";

import {
  ARCHIVED_PLANS_POLICIES,
  ArchivedPlansPolicyConfigError,
  DEFAULT_ARCHIVED_PLANS_POLICY,
  validateArchivedPlansPolicy,
} from "task-linear-sync/config";
import { builtInDefaults } from "task-linear-sync/config";
import { loadConfig } from "task-linear-sync/config";

test("038 C1.1 — exactly two values, built-in default include", () => {
  assert.deepEqual(ARCHIVED_PLANS_POLICIES, ["exclude", "include"]);
  assert.equal(DEFAULT_ARCHIVED_PLANS_POLICY, "include");
  assert.equal(builtInDefaults.archivedPlansPolicy, "include", "the built-in default ships `" + "include` — archived plans are plans");
});

test("038 C1.1 — the two literals pass through byte-identical", () => {
  assert.equal(validateArchivedPlansPolicy("exclude"), "exclude");
  assert.equal(validateArchivedPlansPolicy("include"), "include");
});

test("038 C1.2 — everything else refuses with the typed error (strict string equality; no silent fallback)", () => {
  for (const bad of ["legacy", "", "Include", "INCLUDE", " exclude", true, false, null, 0, 1, [], {}, { value: "include" }, ["include"]]) {
    assert.throws(
      () => validateArchivedPlansPolicy(bad),
      (error: unknown) => {
        assert.ok(error instanceof ArchivedPlansPolicyConfigError, `${String(bad)} must refuse with the named error`);
        assert.equal(error.name, "ArchivedPlansPolicyConfigError");
        assert.equal(error.key, "archivedPlansPolicy");
        assert.equal(error.reason, "not-a-policy-string");
        assert.equal(error.value, bad);
        assert.match(error.message, /configuration key 'archivedPlansPolicy' failed: not-a-policy-string/u);
        return true;
      },
      `${typeof bad === "object" ? JSON.stringify(bad) : String(bad)} must NOT resolve`,
    );
  }
});

test("038 C1 — ABSENT resolves to the built-in default (no diagnostic, no throw)", () => {
  assert.equal(validateArchivedPlansPolicy(undefined), "include");
});

test("038 C1.3 — loadConfig resolves the key through the deep-merge precedence into the effective configuration", () => {
  const base = loadConfig({});
  assert.equal(base.archivedPlansPolicy, "include", "omitted ⇒ default");
  const flipped = loadConfig({ overrides: { archivedPlansPolicy: "exclude" } });
  assert.equal(flipped.archivedPlansPolicy, "exclude", "programmatic override applies");
  assert.throws(
    () => loadConfig({ overrides: { archivedPlansPolicy: "legacy" as unknown as "include" } }),
    (error: unknown) => (error as Error).name === "ArchivedPlansPolicyConfigError",
    "the load-time gate refuses BEFORE any consumer reads the config",
  );
});
