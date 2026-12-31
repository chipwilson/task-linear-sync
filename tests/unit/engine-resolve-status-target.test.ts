/**
 * T018 [P] [US4] — `resolveCompletionTarget` resolution-matrix unit tests
 * (contracts/derived-completion-state-ops.md C1.1/C1.2 verbatim; data-model.md §1).
 * Pins: the six-class DEFAULT targets (aligned identities + platform defaults); the
 * `workflowStates` identity alignment and `statusMapping.states` override precedence;
 * `words` SHADOWING ("a user entry SHADOWS the default wordlist for the same normalized
 * value"); word → class routing through `states[class]`; word → bare state name (no
 * class); `null` shadow = unmapped; miss-in-both ⇒ fall-through WITH the unrecognized
 * mark; partial-config default completion; per-team isolation; the sanitized error
 * posture (blank word value / unknown team — never a guess); and `effectiveCompletion`
 * (= target class is `done`).
 */
import { test } from "node:test";
import assert from "node:assert/strict";

import { loadConfig } from "task-linear-sync/config";
import { resolveCompletionTarget, effectiveCompletion, statusClassStateName } from "task-linear-sync/engine";
import type { Task } from "task-linear-sync/domain";

// ── fixture builders ──────────────────────────────────────────────────────────

function heading(extra: Partial<Task>): Task {
  return {
    stableUuid: "00000000-0000-4000-8000-000000000001",
    kind: "heading",
    filePath: "specs/001-x/tasks.md",
    lineNumber: 3,
    frameworkId: "spec-kit",
    title: "Some task",
    childUuids: [],
    taskBody: { startLine: 3, endLine: 4 },
    unresolvedConflict: false,
    ...extra,
  };
}

function statusTask(statusValue: string, statusDefaultClass?: string): Task {
  return heading({ statusValue, ...(statusDefaultClass !== undefined ? { statusDefaultClass } : {}) } as Partial<Task>);
}

// ── configs ───────────────────────────────────────────────────────────────────

// `plain` — no statusMapping at all (C1.2 defaults); `retitled` — aligned identities come
// from the team's OWN workflowStates fields; `custom` — the full six-class retarget +
// word vocabulary (shadow, class routing, bare name, null shadow); `partial` — a
// single-entry mapping (deep-merge: every OTHER entry keeps its default, FR-019);
// `blankword` — a blank word VALUE (resolver-level refusal — constructed past load).
const CONFIG = loadConfig({
  overrides: {
    teams: {
      plain: { projects: ["p"] },
      retitled: {
        projects: ["p"],
        workflowStates: { backlog: "Icebox", todo: "Next", inProgress: "Actives", done: "Released" },
      },
      custom: {
        projects: ["p"],
        statusMapping: {
          states: {
            backlog: "Grooming",
            todo: "Waiting Room",
            started: "Actives",
            review: "Blocked",
            done: "Released",
            canceled: "Won't Do",
          },
          words: {
            "under review": "review", // class entry — routes through states.review
            blocked: "Blocked", // bare name — the team's own state, bypassing classes
            deployed: "Released", // bare name — recognized with NO class
            shipped: null, // explicit null shadow — deliberately UNMAPPED
          },
        },
      },
      partial: {
        projects: ["p"],
        statusMapping: { states: { review: "QA" } },
      },
      shadowdone: {
        projects: ["p"],
        statusMapping: { words: { done: "started", wip: "done" } }, // shadow BOTH directions
      },
    },
  },
} as never);

const BLANK_WORD = loadConfig({
  overrides: { teams: { broken: { projects: ["p"], statusMapping: { words: { ghost: "   " } } } } },
} as never);

// ── C1.2 — default targets ───────────────────────────────────────────────────

test("C1.2 — the six default class targets: aligned identities + platform defaults", () => {
  const expect: ReadonlyArray<readonly [string, string]> = [
    ["done", "Done"],
    ["started", "In Progress"],
    ["review", "In Review"],
    ["todo", "Todo"],
    ["backlog", "Backlog"],
    ["canceled", "Canceled"],
  ];
  for (const [cls, name] of expect) {
    const target = resolveCompletionTarget(CONFIG, "plain", statusTask(cls, cls));
    assert.equal(target.stateName, name, `${cls} → ${name}`);
    assert.equal(target.signal, "status");
    assert.equal(target.statusClass, cls);
    assert.equal(target.statusLineUnrecognized, false);
  }
});

test("C1.2 — ALIGNED classes resolve through the team's existing workflowStates identities", () => {
  assert.equal(statusClassStateName(CONFIG, "retitled", "done"), "Released");
  assert.equal(statusClassStateName(CONFIG, "retitled", "backlog"), "Icebox");
  assert.equal(statusClassStateName(CONFIG, "retitled", "started"), "Actives");
  assert.equal(statusClassStateName(CONFIG, "retitled", "todo"), "Next");
  // The two classes WITHOUT an existing identity keep the platform defaults.
  assert.equal(statusClassStateName(CONFIG, "retitled", "review"), "In Review");
  assert.equal(statusClassStateName(CONFIG, "retitled", "canceled"), "Canceled");
});

test("C1.2 — statusMapping.states wins over the aligned identity (FR-019)", () => {
  assert.equal(statusClassStateName(CONFIG, "custom", "done"), "Released"); // same word, but via override
  const other = loadConfig({
    overrides: { teams: { both: { projects: ["p"], workflowStates: { done: "Released" }, statusMapping: { states: { done: "Shipped" } } } } },
  } as never);
  assert.equal(statusClassStateName(other, "both", "done"), "Shipped");
});

// ── C1.1 — the words vocabulary ──────────────────────────────────────────────

test("FR-020 — a config word SHADOWS the default wordlist for the same normalized value", () => {
  // Default `wip` ⇒ started ("In Progress"); the config SHADOWS it to done.
  const wip = resolveCompletionTarget(CONFIG, "shadowdone", statusTask("wip", "started"));
  assert.equal(wip.stateName, "Done");
  assert.equal(wip.statusClass, "done");
  // Default `done` ⇒ done; shadowed to started.
  const done = resolveCompletionTarget(CONFIG, "shadowdone", statusTask("done", "done"));
  assert.equal(done.stateName, "In Progress");
  assert.equal(done.statusClass, "started");
});

test("C1.1 — word → class routes through statusMapping.states[class]", () => {
  const t = resolveCompletionTarget(CONFIG, "custom", statusTask("under review")); // no default class needed
  assert.equal(t.statusClass, "review");
  assert.equal(t.stateName, "Blocked", "routes through the team's states.review");
});

test("C1.1 — word → bare state name: direct target, NO class", () => {
  const t = resolveCompletionTarget(CONFIG, "custom", statusTask("deployed"));
  assert.equal(t.stateName, "Released");
  assert.equal(t.statusClass, undefined, "a bare-name entry carries no class");
  assert.equal(t.statusLineUnrecognized, false, "recognized through CONFIG — never the unrecognized mark (US4-3)");
  assert.equal(effectiveCompletion(CONFIG, "custom", statusTask("deployed")), false, "no done class ⇒ not an effective completion");
});

test("C1.1 — a bare word value equal to a default word shadows it (blocked → team state, not the started class)", () => {
  const t = resolveCompletionTarget(CONFIG, "custom", statusTask("blocked", "started"));
  assert.equal(t.stateName, "Blocked");
  assert.equal(t.statusClass, undefined, "bare name — the default started class is shadowed away");
});

test("C1.1 — an explicit null word entry is deliberately UNMAPPED: fall-through + the mark", () => {
  const bare = resolveCompletionTarget(CONFIG, "custom", statusTask("shipped"));
  assert.equal(bare.statusLineUnrecognized, true);
  assert.equal(bare.stateName, "Grooming", "no content signal ⇒ the backlog-class target (team name)");
  const marked = resolveCompletionTarget(CONFIG, "custom", heading({ statusValue: "shipped", completionSignal: "marker" }) as Partial<Task> as Task);
  assert.equal(marked.stateName, "Released", "the marker decides");
  assert.equal(marked.signal, "marker");
  assert.equal(marked.statusLineUnrecognized, true, "the unrecognized mark persists beside the fall-through");
});

test("C1.1 — miss in BOTH vocabularies ⇒ content mechanisms decide + the mark (FR-017)", () => {
  const t = resolveCompletionTarget(CONFIG, "plain", statusTask("on fire"));
  assert.equal(t.statusLineUnrecognized, true);
  assert.equal(t.statusClass, "backlog");
  assert.equal(t.stateName, "Backlog");
  const checked = resolveCompletionTarget(CONFIG, "plain", { ...statusTask("on fire"), checked: true } as Partial<Task> as Task);
  assert.equal(checked.stateName, "Done", "own checkbox decides");
  assert.equal(checked.statusLineUnrecognized, true);
});

// ── FR-019 partial config / isolation / error posture ────────────────────────

test("FR-019 — a partial mapping keeps every unlisted entry's default (deep merge)", () => {
  assert.equal(statusClassStateName(CONFIG, "partial", "review"), "QA");
  assert.equal(statusClassStateName(CONFIG, "partial", "done"), "Done");
  assert.equal(statusClassStateName(CONFIG, "partial", "canceled"), "Canceled");
  assert.equal(statusClassStateName(CONFIG, "partial", "started"), "In Progress");
});

test("FR-021/US4-7 — per-team isolation: the same task resolves only through its own team's config", () => {
  const task = statusTask("deployed");
  assert.equal(resolveCompletionTarget(CONFIG, "custom", task).stateName, "Released");
  assert.equal(resolveCompletionTarget(CONFIG, "plain", task).stateName, "Backlog", "no entry team-side ⇒ unrecognized fall-through");
});

test("C2.3 posture — blank configured word value and unknown team throw the sanitized EngineError (never a guess)", () => {
  assert.throws(() => resolveCompletionTarget(BLANK_WORD, "broken", statusTask("ghost")), /blank|refused/);
  assert.throws(() => resolveCompletionTarget(CONFIG, "no-such-team", statusTask("done")), /unknown team/);
  assert.throws(() => statusClassStateName(CONFIG, "no-such-team", "done"), /unknown team/);
});

// ── effectiveCompletion + no-status-line parity ──────────────────────────────

test("effectiveCompletion = the target class is `done` (C1.1 shorthand)", () => {
  assert.equal(effectiveCompletion(CONFIG, "plain", heading({ completionSignal: "marker" } as Partial<Task> as Task)), true);
  assert.equal(effectiveCompletion(CONFIG, "plain", heading({ completionSignal: "criteria" } as Partial<Task> as Task)), true);
  assert.equal(effectiveCompletion(CONFIG, "plain", heading({})), false);
  assert.equal(effectiveCompletion(CONFIG, "plain", heading({ checked: true } as Partial<Task> as Task)), true);
  assert.equal(effectiveCompletion(CONFIG, "plain", heading({ checked: false } as Partial<Task> as Task)), false);
  assert.equal(effectiveCompletion(CONFIG, "custom", statusTask("deployed")), false, "bare Released is NOT the done class");
  assert.equal(effectiveCompletion(CONFIG, "custom", statusTask("complete", "done")), true, "custom done target 'Released' IS the done class");
});

test("C1.4 — no status line, no facts: the two-class model, team names honored (SC-005 parity)", () => {
  const open = resolveCompletionTarget(CONFIG, "retitled", heading({}));
  assert.equal(open.stateName, "Icebox");
  assert.equal(open.signal, "checkbox");
  assert.equal(open.statusLineUnrecognized, false);
  const done = resolveCompletionTarget(CONFIG, "retitled", heading({ checked: true } as Partial<Task> as Task));
  assert.equal(done.stateName, "Released");
});
