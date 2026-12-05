/**
 * T005 [US1] — feature-identity gate truth table (feature 030, C15 verbatim).
 *
 * The observed leak: `normalizeTitle`'s case-folded decoration strip plus
 * `isContiguousSubsequence` let a task and a candidate whose FEATURE COMPONENTS differ
 * still earn title credit (task `changes: Tasks` vs candidate `initiatives: Tasks` earns
 * `title-contained`). C15.2.2: when both FeatureIdentity values are defined AND
 * different, scorePair skips the ENTIRE title-credit block — no `title-exact`, no
 * `title-contained`, no `title-fuzzy` — and the gate awards NO points of its own.
 * Either side undefined ⇒ the channel behaves EXACTLY as pre-030 (C15.4.2); non-title
 * signals are UNTOUCHED (C15.2.3); `normalize.ts` is byte-unchanged (C15.2.1).
 *
 * Candidate identity resolution (C15.1.1): `candidate.featureName` metadata FIRST,
 * falling back to the EXACT decoration grammar `^([A-Za-z0-9_-]+): ` (no case folding)
 * for `feature-prefixed` presets only; `plain` ⇒ the gate is inert. Near-pairs
 * (`task`/`tasks`, "Evidence Wave"/"Evidence Waves") are DISTINCT identities — no
 * similarity mercy.
 *
 * RED-FIRST note: written against the pre-030 surface — the preset-aware scorePair call
 * goes through a local cast so the file compiles before T010 lands; the
 * `parseFeatureDecoration` import is dynamic so absence fails as an assertion, not a
 * compile error.
 */
import { test } from "node:test";
import assert from "node:assert/strict";

import type { ResolvedConfig } from "task-linear-sync/config";
import type { RoutingResolution } from "task-linear-sync/domain";
import { matchAllTasks, normalizeTitle, resolveWeights, scorePair } from "task-linear-sync/matching";
import type { MatchCandidate, PairScore, TaskMatchInput } from "task-linear-sync/matching";
import { defaultConfig, makeCandidate, makeTask } from "../helpers/matching-factory.js";

type IssueTitlePreset = ResolvedConfig["issueTitlePreset"];

const config = defaultConfig();
const weights = resolveWeights(config);

const routing: RoutingResolution = { teamKey: "TEAM-A", project: "proj-alpha", defaulted: false };

/** 4-arg call site kept compilable pre-T010 (extra arg is ignored pre-implementation). */
const scorePairPreset = scorePair as unknown as (
  input: TaskMatchInput,
  candidate: MatchCandidate,
  resolved: ReturnType<typeof resolveWeights>,
  preset?: IssueTitlePreset,
) => PairScore;

const signalsOf = (pair: PairScore): string[] => pair.contributions.map((c) => c.signal);
const TITLE_SIGNALS = ["title-exact", "title-contained", "title-fuzzy"] as const;
const assertNoTitleCredit = (pair: PairScore, label: string): void => {
  for (const s of TITLE_SIGNALS) {
    assert.ok(!signalsOf(pair).includes(s), `${label}: the gate must suppress '${s}' entirely (C15.2.2)`);
  }
};

const input = (title: string, featureName?: string): TaskMatchInput => ({
  task: makeTask({
    stableUuid: "0f1e2d3c-4b5a-4978-8675-4321fedca101",
    title,
    frameworkId: "generic",
    ...(featureName !== undefined ? { featureName } : {}),
  }),
  routing,
});

const baseCandidate = (over: Partial<MatchCandidate> = {}): MatchCandidate =>
  makeCandidate({
    issueId: "i-0001",
    issueKey: "ACM-7",
    teamKey: "TEAM-A",
    projectRef: "proj-alpha",
    frameworkId: "generic",
    ...over,
  });

// ─────────────────────────── the observed leak is gone (C15.2.2) ───────────────────────────

test("gate leak (C15.2.2): task 'changes: Tasks' vs candidate 'initiatives: Tasks' earns NO title-contained", () => {
  const pair = scorePair(input("changes: Tasks", "changes"), baseCandidate({ title: "initiatives: Tasks" }), weights);
  assertNoTitleCredit(pair, "cross-feature contained leak");
  // Gate awards NO points of its own — total equals the surviving non-title signals only
  // (same-project 10 + same-framework 10).
  assert.deepEqual(signalsOf(pair).sort(), ["same-framework", "same-project"]);
  assert.equal(pair.total, 20);
});

test("gate via decoration fallback: undecorated task 'Tasks' vs foreign decorated carrier is suppressed", () => {
  const pair = scorePair(input("Tasks", "changes"), baseCandidate({ title: "initiatives: Tasks" }), weights);
  assertNoTitleCredit(pair, "title-derived foreign feature");
  assert.equal(pair.total, 20);
});

test("metadata first (C15.1.1): candidate.featureName mismatch suppresses even an EXACT plain-title match", () => {
  const pair = scorePair(
    input("Sync the delta report", "changes"),
    baseCandidate({ title: "Sync the delta report", featureName: "initiatives" }),
    weights,
  );
  assert.ok(!signalsOf(pair).includes("title-exact"), "metadata feature disagreement outranks the text");
  assertNoTitleCredit(pair, "metadata-first mismatch");
});

test("near-pairs are distinct identities (C15.2.2): 'task'/'tasks' and 'X'/'Xs' get NO similarity mercy", () => {
  const plural = scorePair(
    input("Review the queue", "tasks"),
    baseCandidate({ title: "task: Review the queue" }),
    weights,
  );
  assertNoTitleCredit(plural, "singular/plural near-pair");
  const waves = scorePair(
    input("Evidence Wave", "evidence-wave"),
    baseCandidate({ title: "evidence-waves: Evidence Waves" }),
    weights,
  );
  assertNoTitleCredit(waves, "near-title feature pair");
});

test("byte-exact decoration grammar, no case folding (C15.1.1): 'Initiatives' is foreign to 'initiatives'", () => {
  const pair = scorePair(input("Tasks", "initiatives"), baseCandidate({ title: "Initiatives: Tasks" }), weights);
  assertNoTitleCredit(pair, "case-differing decoration");
});

// ───────────────────────────── inert when undefined (C15.4.2) ─────────────────────────────

test("candidate feature undefined ⇒ channel behaves EXACTLY as pre-030 (plain candidate keeps exact credit)", () => {
  const pair = scorePair(input("Sync the delta report", "changes"), baseCandidate({ title: "Sync the delta report" }), weights);
  assert.ok(signalsOf(pair).includes("title-exact"));
  assert.equal(pair.total, 60 + 10 + 10);
});

test("task feature undefined ⇒ channel behaves EXACTLY as pre-030 (contained credit survives)", () => {
  const pair = scorePair(input("Tasks"), baseCandidate({ title: "initiatives: Tasks" }), weights);
  assert.ok(signalsOf(pair).includes("title-contained"), "no FeatureIdentity on the task side ⇒ gate inert");
  assert.equal(pair.total, 39 + 10 + 10);
});

test("same-feature pairs keep full credit: metadata match and byte-exact decoration match", () => {
  const viaMetadata = scorePair(
    input("Tasks", "changes"),
    baseCandidate({ title: "changes: Tasks", featureName: "changes" }),
    weights,
  );
  assert.ok(signalsOf(viaMetadata).includes("title-exact"));
  const viaDecoration = scorePair(input("Tasks", "changes"), baseCandidate({ title: "changes: Tasks" }), weights);
  assert.ok(signalsOf(viaDecoration).includes("title-exact"));
});

// ─────────────────────────── non-title signals untouched ───────────────────────────

test("non-title signals are UNTOUCHED on mismatch (C15.2.3): durable/ref/local/project/framework all survive", () => {
  const task = makeTask({
    stableUuid: "0f1e2d3c-4b5a-4978-8675-4321fedca101",
    title: "Sync the delta report",
    frameworkId: "generic",
    featureName: "changes",
    localTaskId: "1.1",
    issueRef: { key: "ACM", number: 7 },
  });
  const pair = scorePair(
    { task, routing },
    baseCandidate({
      title: "initiatives: Sync the delta report",
      featureName: "initiatives",
      durableTaskUuid: task.stableUuid,
      localTaskId: "1.1",
    }),
    weights,
  );
  assertNoTitleCredit(pair, "mismatched-feature pair");
  assert.deepEqual(
    pair.contributions.map((c) => [c.signal, c.points]).sort(),
    [
      ["durable-uuid", 1000],
      ["issue-ref-exact", 500],
      ["local-task-id", 250],
      ["same-framework", 10],
      ["same-project", 10],
    ].sort(),
  );
  assert.equal(pair.total, 1770);
});

// ───────────────────────────────── plain preset ─────────────────────────────────

test("plain preset ⇒ gate inert (C15.4.2): decoration never gates, credit matches pre-030", () => {
  const pair = scorePairPreset(
    input("Tasks", "changes"),
    baseCandidate({ title: "initiatives: Tasks", featureName: "initiatives" }),
    weights,
    "plain",
  );
  assert.ok(signalsOf(pair).includes("title-contained"), "plain titles carry no feature component ⇒ no gate");
  assert.equal(pair.total, 39 + 10 + 10);
});

test("matchAllTasks honors config.issueTitlePreset: the gated pair loses its title signal, the plain-preset pair keeps it", () => {
  const tasks = [input("Tasks", "changes")];
  const candidates = [baseCandidate({ title: "initiatives: Tasks" })];
  const prefixed = matchAllTasks(tasks, candidates, config);
  // Gate: title credit suppressed ⇒ only the alignment signals survive (10 + 10) — the
  // cross-feature pairing is stripped of its ONLY title-driven strength (C15.2.1).
  assert.equal(prefixed.matches.length, 1);
  assert.equal(prefixed.matches[0]!.score, 20);
  assert.equal(prefixed.matches[0]!.confidence, "low");
  const plainCfg = { ...config, issueTitlePreset: "plain" as const };
  const plain = matchAllTasks(tasks, candidates, plainCfg);
  assert.equal(plain.matches.length, 1, "plain preset: gate inert, the pre-030 pairing survives");
  assert.equal(plain.matches[0]!.score, 39 + 10 + 10, "the contained leak rides on only under a non-decorating preset (C15.4.2)");
});

// ────────────────────────────── parseFeatureDecoration ──────────────────────────────

type ParseFn = (title: string, preset: IssueTitlePreset) => string | undefined;
const loadParse = async (): Promise<ParseFn> => {
  const mod = (await import("../../src/titles/decorate.js")) as unknown as { parseFeatureDecoration?: ParseFn };
  assert.equal(typeof mod.parseFeatureDecoration, "function", "T009 must export parseFeatureDecoration from src/titles/decorate.ts");
  return mod.parseFeatureDecoration!;
};

test("parseFeatureDecoration: EXACT inverse grammar of decorateFeaturePrefix, prefixed presets only (C15.1.1, T009)", async () => {
  const parse = await loadParse();
  assert.equal(parse("auth: Implement login", "feature-prefixed"), "auth");
  assert.equal(parse("a-b_1: x", "feature-prefixed"), "a-b_1");
  assert.equal(parse("Auth: Implement login", "feature-prefixed"), "Auth", "no case folding — byte-exact capture");
  assert.equal(parse("auth:Login", "feature-prefixed"), undefined, "grammar requires the ': ' separator");
  assert.equal(parse("Tasks", "feature-prefixed"), undefined, "undecorated title ⇒ undefined");
  assert.equal(parse(": x", "feature-prefixed"), undefined, "empty feature token is not a decoration");
  assert.equal(parse("a b: x", "feature-prefixed"), undefined, "spaces are outside [A-Za-z0-9_-]");
  assert.equal(parse(" auth: x", "feature-prefixed"), undefined, "the decoration must LEAD the title");
  assert.equal(parse("auth: Implement login", "plain"), undefined, "plain preset ⇒ always undefined");
});

// ───────────────────────── normalize.ts byte-unchanged guard (C15.2.1) ─────────────────────────

test("normalizeTitle output is byte-unchanged for all inputs (C15.2.1 — the gate is NOT in normalize)", () => {
  assert.equal(normalizeTitle("auth: Implement login", { featureName: "auth" }), "implement login");
  assert.equal(normalizeTitle("Auth: Implement login", { featureName: "auth" }), "auth: implement login", "byte-exact prefix rule: 'Auth: ' is not 'auth: '");
  assert.equal(normalizeTitle("auth: Implement login", { featureName: "search" }), "auth: implement login");
  assert.equal(normalizeTitle("auth: Implement login"), "auth: implement login");
});
