/**
 * T012 [US2] — determinism property for 038 same-stem qualification (contract
 * superpowers-archive-root.md C4.4; data-model §4.2; constitution IV): the rank/qualifier
 * assignment is a PURE FUNCTION of the claimed set — input ordering, unrelated additional
 * files, and repeated runs never change which file is bare and which carries which
 * qualifier (and therefore never change derived titles or Stable_UUID pairings).
 */
import { test } from "node:test";
import assert from "node:assert/strict";

import { applySameStemQualifiers } from "../../src/discovery/stem-qualification.js";

const roots = ["docs/superpowers/plans/", "docs/archive/plans/"];

const claim = (filePath: string) => ({
  filePath,
  frameworkId: "spec-superpower" as const,
  adapterId: "spec-superpower",
  siblingDocuments: [],
  detection: { adapterId: "spec-superpower", frameworkId: "spec-superpower" as const, matchedPattern: "", via: "path" as const, candidates: ["spec-superpower"] },
});

/** Deterministic pseudo-shuffle (seeded LCG) — no wall-clock, no Math.random (hermetic). */
function seededShuffle<T>(items: readonly T[], seed: number): T[] {
  const out = [...items];
  let state = (seed >>> 0) || 1;
  for (let i = out.length - 1; i > 0; i--) {
    state = (state * 1103515245 + 12345) >>> 0;
    const j = state % (i + 1);
    [out[i], out[j]] = [out[j] as T, out[i] as T];
  }
  return out;
}

const assignment = (files: ReturnType<typeof claim>[]): string =>
  applySameStemQualifiers(files, roots)
    .map((f) => `${f.filePath}=>${f.identityQualifier ?? "(bare)"}`)
    .sort()
    .join("\n");

test("038 C4.4 — qualifier assignment is invariant under input permutation", () => {
  const universe = [
    claim("docs/archive/plans/2026-11-02-auth.md"),
    claim("docs/superpowers/plans/2026-11-02-auth.md"),
    claim("docs/superpowers/plans/2026-12-01-other.md"),
    claim("docs/archive/plans/2026-12-01-other.md"),
    claim("docs/archive/plans/2026-10-10-lone.md"),
  ];
  const baseline = assignment(seededShuffle(universe, 1));
  // The duplicate lanes resolve exactly as the contract pins: archive sorts first, live qualifies.
  assert.ok(baseline.includes("docs/archive/plans/2026-11-02-auth.md=>(bare)"));
  assert.ok(baseline.includes("docs/superpowers/plans/2026-11-02-auth.md=>docs/superpowers/plans"));
  assert.ok(baseline.includes("docs/archive/plans/2026-10-10-lone.md=>(bare)"), "single-occurrence stems stay bare");

  for (let seed = 1; seed <= 25; seed++) {
    assert.equal(assignment(seededShuffle(universe, seed)), baseline, `seed ${seed} must not change any assignment`);
  }
});

test("038 C4.4 — unrelated additions/removals never re-qualify a settled single-occurrence stem", () => {
  const lone = [claim("docs/superpowers/plans/2026-11-09-x.md")];
  const settled = assignment(lone);
  assert.ok(settled.includes("=>(bare)"));
  for (const extra of [
    claim("docs/archive/reports/2026-11-09-x.md"), // sibling decoy beneath no recognized root
    claim("docs/archive/plans/2026-05-05-unrelated.md"), // a DIFFERENT stem
  ]) {
    const grown = assignment(seededShuffle([...lone, extra], 7));
    assert.ok(grown.includes("docs/superpowers/plans/2026-11-09-x.md=>(bare)"), "the lone stem stays bare next to non-duplicates");
  }
});
