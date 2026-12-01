/**
 * T018 [US2] — SC-002 CENTERPIECE: property-based 10-cycle
 * `deriveTitle → (mirror) → stripTitleForRender → (re-parse) → deriveTitle` round trip.
 *
 * SC-002: "Over a 10-cycle derive→mirror→render round trip, 0 titles gain a duplicated or
 * compounding prefix (idempotent decoration/strip in 100% of fixtures)." The constitution
 * requires this round-trip stability as a property-based test (Principle IV/VI).
 *
 * 026 (T020, US3): rule-composed decorated paths join the property — both presets over
 * the area rule set, an identity-embedding `{featureName}` template and a bare catch-all;
 * the render-back strip order is pinned (the automatic leading `<featureName>: ` prefix
 * comes off FIRST, configured `titleStripPrefixes` apply after it — R6.12, unchanged).
 *
 * Hermetic + deterministic: attributes are drawn from fixture pools by a fixed-seed PRNG
 * (mulberry32); rule presets are paired with the consumer strip presets that invert them
 * (001 R6 informative note). Re-parse is modeled as `task' = { ...task, title: strip(f) }`:
 * `stripTitleForRender` removes exactly the prefixes 004 re-emits from task fields
 * (feature name / issue ref / local ID), so the parsed title equals the stripped title.
 */
import { test } from "node:test";
import assert from "node:assert/strict";

import { deriveTitle } from "../../src/titles/derive.js";
import { stripTitleForRender } from "../../src/titles/strip.js";
import type { Task } from "../../src/domain/task.js";
import type { TitleConfigSlice } from "../../src/titles/types.js";
import { makeTask } from "../fixtures/routing-titles/factories.js";
import {
  allPrefixedTitle,
  areaRuleSet,
  areaStripPrefixes,
  bareCatchAllRules,
  cleanTitlePool,
  decoratedTitle,
  featurePool,
  issuePrefixedTitle,
  localIdPrefixedTitle,
  makeTitleSlice,
  pathPool,
  phasePool,
  unmatchedRules,
} from "../fixtures/routing-titles/title-fixtures.js";

/** Deterministic PRNG (fixed seed) — property inputs vary, results never do. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** (rule preset, matching strip preset) pairs — each strip set inverts its rule set (001 R6 note). */
const CONFIG_PAIRS: ReadonlyArray<readonly [string, TitleConfigSlice]> = [
  ["area-ruleset", makeTitleSlice({ titleRules: areaRuleSet, titleStripPrefixes: areaStripPrefixes })],
  ["pass-through-empty", makeTitleSlice()],
  ["bare-catchall", makeTitleSlice({ titleRules: bareCatchAllRules })],
  ["no-rule-matches", makeTitleSlice({ titleRules: unmatchedRules })],
];

function generateTasks(count: number): Task[] {
  const rng = mulberry32(20261023);
  const pick = <T>(pool: readonly T[]): T => pool[Math.floor(rng() * pool.length)] as T;
  const localPool: Array<string | undefined> = [undefined, "Task 1.2", "T007", "Task 3"];
  const tasks: Task[] = [];
  for (let i = 0; i < count; i++) {
    const kind = pick(["heading", "checklist"] as const);
    const parent = pick([undefined, "uuid-parent-1"]);
    const issue = pick([undefined, { key: "SYNC", number: 7 }]);
    tasks.push(
      makeTask({
        stableUuid: `uuid-prop-${i}`,
        kind,
        ...(kind === "checklist" ? { checked: rng() < 0.5 } : {}),
        filePath: pick(pathPool),
        title: pick(cleanTitlePool),
        featureName: pick(featurePool),
        localTaskId: pick(localPool),
        phase: pick(phasePool),
        ...(parent === undefined ? {} : { parentUuid: parent }),
        ...(issue === undefined ? {} : { issueRef: issue }),
      }),
    );
  }
  return tasks;
}

function countOccurrences(haystack: string, needle: string): number {
  return haystack.split(needle).length - 1;
}

/** One derive→mirror→render-back cycle; returns next-parse task and the mirrored title. */
function cycle(task: Task, cfg: TitleConfigSlice): { readonly mirrored: string; readonly next: Task } {
  const { finalTitle } = deriveTitle(task, cfg);
  const cleaned = stripTitleForRender(finalTitle, task, cfg);
  return { mirrored: finalTitle, next: { ...task, title: cleaned } };
}

test("titles roundtrip — SC-002 property: 10 cycles keep finalTitle byte-identical from cycle 1", () => {
  const tasks = generateTasks(96);
  assert.equal(tasks.length, 96);
  for (const task of tasks) {
    for (const [name, cfg] of CONFIG_PAIRS) {
      let current = task;
      const first = deriveTitle(current, cfg).finalTitle;
      for (let cycleNumber = 1; cycleNumber <= 10; cycleNumber++) {
        const step = cycle(current, cfg);
        assert.equal(
          step.mirrored,
          first,
          `[${name}] ${task.filePath} "${task.title}" drifted at cycle ${cycleNumber}: ${JSON.stringify(step.mirrored)}`,
        );
        current = step.next;
      }
    }
  }
});

test("titles roundtrip — SC-002: 0 generated titles gain a duplicated or compounding prefix", () => {
  for (const task of generateTasks(96)) {
    for (const [, cfg] of CONFIG_PAIRS) {
      let current = task;
      for (let cycleNumber = 1; cycleNumber <= 10; cycleNumber++) {
        const { mirrored, next } = cycle(current, cfg);
        if (task.featureName !== undefined && task.featureName !== "") {
          assert.equal(
            countOccurrences(mirrored, `${task.featureName}: `),
            1,
            `feature prefix compounded at cycle ${cycleNumber}: ${JSON.stringify(mirrored)}`,
          );
        } else {
          assert.ok(!mirrored.startsWith(": "), `phantom prefix at cycle ${cycleNumber}`);
        }
        const brackets = mirrored.match(/^\[SYNC-\d+\]/g) ?? [];
        assert.ok(brackets.length <= 1, `stacked issue prefixes: ${mirrored}`);
        if (task.localTaskId !== undefined) {
          assert.ok(
            countOccurrences(mirrored, `${task.localTaskId}: `) <= 1 || !mirrored.startsWith(`${task.localTaskId}: `),
            `local-ID prefix stacking at cycle ${cycleNumber}: ${mirrored}`,
          );
        }
        current = next;
      }
    }
  }
});

test("titles no-feature — generated tasks without a Feature_Name are never prefixed (FR-005)", () => {
  for (const task of generateTasks(96).filter((t) => t.featureName === undefined)) {
    for (const [, cfg] of CONFIG_PAIRS) {
      let current = task;
      for (let cycleNumber = 1; cycleNumber <= 10; cycleNumber++) {
        const { mirrored, next } = cycle(current, cfg);
        for (const feature of featurePool) {
          if (feature === undefined) continue;
          assert.ok(!mirrored.startsWith(`${feature}: `), `unexpected feature prefix: ${mirrored}`);
        }
        current = next;
      }
    }
  }
});

test("titles roundtrip — preset prefixed titles normalize once, then stay byte-stable and never compound", () => {
  const presets: Array<{ readonly label: string; readonly title: string; readonly task: Task }> = [
    {
      label: "decorated",
      title: decoratedTitle,
      task: makeTask({ featureName: "user-authentication", title: decoratedTitle }),
    },
    {
      label: "issue-prefixed",
      title: issuePrefixedTitle,
      task: makeTask({ issueRef: { key: "SYNC", number: 7 }, title: issuePrefixedTitle }),
    },
    {
      label: "local-id-prefixed",
      title: localIdPrefixedTitle,
      task: makeTask({ localTaskId: "Task 1.2", title: localIdPrefixedTitle }),
    },
    {
      label: "all-prefixed",
      title: allPrefixedTitle,
      task: makeTask({
        featureName: "user-authentication",
        localTaskId: "Task 1.2",
        issueRef: { key: "SYNC", number: 7 },
        title: allPrefixedTitle,
      }),
    },
  ];
  for (const { label, title, task } of presets) {
    for (const [cfgName, cfg] of CONFIG_PAIRS) {
      let current = { ...task, title };
      const history: string[] = [];
      for (let cycleNumber = 1; cycleNumber <= 10; cycleNumber++) {
        const step = cycle(current, cfg);
        history.push(step.mirrored);
        current = step.next;
      }
      // Converges by cycle 2 and never regrows (strip removes prefixes; nothing stacks).
      const settled = history.slice(1);
      settled.forEach((mirrored, i) =>
        assert.equal(mirrored, settled[0], `[${label}/${cfgName}] unstable after first normalize (cycle ${i + 2}): ${JSON.stringify(history)}`),
      );
      assert.ok(
        history.every((mirrored, i) => i === 0 || mirrored.length <= (history[i - 1]?.length ?? 0)),
        `[${label}/${cfgName}] title grew across cycles (compounding): ${JSON.stringify(history)}`,
      );
    }
  }
});

// ── T020 [US3] — rule-composed decorated paths join the 10-cycle property
// (026 US3 AC1/AC2/AC3; research R3 ordering rule output → decoration; R6.12 strip
// order: the automatic leading `<featureName>: ` prefix is removed FIRST, configured
// `titleStripPrefixes` still apply AFTER it — src/titles/strip.ts is unchanged).

/** Rule presets crossed with BOTH presets — every pair renders through 026 composition. */
const RULE_PRESET_PAIRS: ReadonlyArray<readonly [string, TitleConfigSlice]> = [
  ["area-ruleset × feature-prefixed", makeTitleSlice({ titleRules: areaRuleSet, titleStripPrefixes: areaStripPrefixes, issueTitlePreset: "feature-prefixed" })],
  ["area-ruleset × plain", makeTitleSlice({ titleRules: areaRuleSet, titleStripPrefixes: areaStripPrefixes, issueTitlePreset: "plain" })],
  ["feature-embed rule × feature-prefixed", makeTitleSlice({ titleRules: ["{featureName}: {title}"], issueTitlePreset: "feature-prefixed" })],
  ["feature-embed rule × plain", makeTitleSlice({ titleRules: ["{featureName}: {title}"], issueTitlePreset: "plain" })],
  ["bare-catchall × feature-prefixed", makeTitleSlice({ titleRules: bareCatchAllRules, issueTitlePreset: "feature-prefixed" })],
  ["bare-catchall × plain", makeTitleSlice({ titleRules: bareCatchAllRules, issueTitlePreset: "plain" })],
];

test("titles roundtrip 026 — rule-composed paths × both presets: 10 cycles stay byte-identical, the identity never compounds (US3 AC1/AC2, SC-002)", () => {
  for (const task of generateTasks(96)) {
    for (const [name, cfg] of RULE_PRESET_PAIRS) {
      // A template embedding {featureName} is authored for tasks that CARRY an identity;
      // the unresolved-attribute grammar for identity-less tasks is 001 R6.5 territory,
      // out of 026 scope.
      if ((cfg.titleRules ?? []).some((rule) => rule.includes("{featureName}"))) {
        if (task.featureName === undefined || task.featureName === "") continue;
      }
      let current = task;
      const first = deriveTitle(current, cfg).finalTitle;
      for (let cycleNumber = 1; cycleNumber <= 10; cycleNumber++) {
        const step = cycle(current, cfg);
        assert.equal(
          step.mirrored,
          first,
          `[${name}] ${task.filePath} "${task.title}" drifted at cycle ${cycleNumber}: ${JSON.stringify(step.mirrored)}`,
        );
        if (task.featureName !== undefined && task.featureName !== "") {
          if (cfg.issueTitlePreset === "plain") {
            // plain composes nothing itself; a rule-authored identity appears once —
            // the property is never COMPOUNDING (0 or 1, never 2+).
            assert.ok(
              countOccurrences(step.mirrored, `${task.featureName}: `) <= 1,
              `[${name}] identity compounded at cycle ${cycleNumber}: ${JSON.stringify(step.mirrored)}`,
            );
          } else {
            // feature-prefixed: exactly once on EITHER template — the rule-embedded
            // `{featureName}` plus the automatic decoration still lands ONE prefix (AC2).
            assert.equal(
              countOccurrences(step.mirrored, `${task.featureName}: `),
              1,
              `[${name}] identity count at cycle ${cycleNumber}: ${JSON.stringify(step.mirrored)}`,
            );
          }
        } else {
          assert.ok(!step.mirrored.startsWith(": "), `[${name}] phantom prefix at cycle ${cycleNumber}`);
        }
        current = step.next;
      }
    }
  }
});

test("titles roundtrip 026 — strip order: the automatic feature prefix comes off FIRST, configured strip prefixes apply after it (US3 AC3, R6.12)", () => {
  // A delivery-area task: the rule composes "<areaPrefixB>: <title>", the default preset
  // decorates OUTSIDE that — final "user-authentication: <areaPrefixB>: <title>".
  const task = makeTask({
    filePath: "specs/delivery/release.md",
    title: "Emit delivery artifacts",
    featureName: "user-authentication",
  });
  const cfg = makeTitleSlice({ titleRules: areaRuleSet, titleStripPrefixes: areaStripPrefixes });
  const derived = deriveTitle(task, cfg);
  assert.equal(derived.finalTitle, "user-authentication: <areaPrefixB>: Emit delivery artifacts", "rule output, then decoration outside it (R3)");
  // Render-back reaches the RAW parsed title ONLY if the automatic prefix is stripped
  // before the configured "<areaPrefixB>: " (which is no longer at the front otherwise).
  assert.equal(
    stripTitleForRender(derived.finalTitle, task, cfg),
    task.title,
    "US3 AC3: automatic prefix FIRST, configured prefixes after (strip order unchanged)",
  );
  // …and the round trip closes: the render-back title re-derives to the same bytes.
  assert.equal(deriveTitle({ ...task, title: stripTitleForRender(derived.finalTitle, task, cfg) }, cfg).finalTitle, derived.finalTitle);
});

test("titles roundtrip 026 — plain is strip-transparent: render-back never strips what was never composed", () => {
  // Under `plain` nothing was auto-decorated, so step 1 of the strip must not eat a
  // rule-authored (or genuine) leading identity either way the bytes fall — here the
  // rule embeds {featureName}, plain announces it verbatim, and render-back returns the
  // RAW title (step 1 removes the front identity exactly once — never twice).
  const task = makeTask({ filePath: "specs/other/misc.md", title: "Instrument request tracing", featureName: "payments-refund" });
  const cfg = makeTitleSlice({ titleRules: ["{featureName}: {title}"], issueTitlePreset: "plain" });
  const derived = deriveTitle(task, cfg);
  assert.equal(derived.finalTitle, "payments-refund: Instrument request tracing");
  assert.equal(stripTitleForRender(derived.finalTitle, task, cfg), task.title);
  assert.equal(deriveTitle({ ...task, title: stripTitleForRender(derived.finalTitle, task, cfg) }, cfg).finalTitle, derived.finalTitle);
});

test("titles roundtrip — the mirrored tracker title re-derives to itself without any strip (001 R6.10)", () => {
  // 008 stores finalTitle in the tracker; a later derivation that reads it back as the raw
  // title must NOT prepend a second feature prefix.
  for (const task of generateTasks(48)) {
    const cfg = makeTitleSlice();
    const once = deriveTitle(task, cfg).finalTitle;
    const mirroredTask: Task = { ...task, title: once };
    assert.equal(deriveTitle(mirroredTask, cfg).finalTitle, once, `mirror re-derive compounded: ${once}`);
  }
});

test("titles roundtrip — 026 default preset: absent member equals explicit feature-prefixed across the 10-cycle property (issue-title-preset.md §4/§5)", () => {
  // The shipped default IS "feature-prefixed": a slice without the preset member and one
  // carrying it explicitly must be byte-identical on every generated task, every cycle —
  // decoration lands exactly once and never compounds over 10 mirror round trips.
  const absentSlice = makeTitleSlice();
  const explicitSlice = makeTitleSlice({ issueTitlePreset: "feature-prefixed" });
  for (const task of generateTasks(96)) {
    let absent = task;
    let explicit = task;
    for (let cycleNumber = 1; cycleNumber <= 10; cycleNumber++) {
      const a = cycle(absent, absentSlice);
      const b = cycle(explicit, explicitSlice);
      assert.equal(
        a.mirrored,
        b.mirrored,
        `[cycle ${cycleNumber}] absent preset drifted from explicit 'feature-prefixed': ${JSON.stringify([a.mirrored, b.mirrored])}`,
      );
      if (task.featureName !== undefined && task.featureName !== "" && a.mirrored.trim() !== "") {
        assert.equal(
          countOccurrences(a.mirrored, `${task.featureName}: `),
          1,
          `[cycle ${cycleNumber}] default preset must decorate exactly once: ${JSON.stringify(a.mirrored)}`,
        );
      }
      absent = a.next;
      explicit = b.next;
    }
  }
});
