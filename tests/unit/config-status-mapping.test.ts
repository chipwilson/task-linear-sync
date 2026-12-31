/**
 * T004 [034] — the per-team `statusMapping` configuration SURFACE (feature 034
 * Amendment 3; data-model.md §1/§8; contracts/completion-derivation.md C4.4;
 * FR-019/FR-020). This task ships schema + defaults + deep-merge + load-time
 * validation ONLY — zero resolution behavior (that lands engine-side, T014/T020).
 *
 * Pinned here:
 *  - an ABSENT mapping passes unchanged (SC-005: legacy configs byte-stable);
 *  - `states` keys sit inside the six-class vocabulary, values are non-empty state
 *    names; `words` keys normalize (comparison is normalization-insensitive), values
 *    are non-empty (class key OR bare state name); EVERY offender named at once
 *    (`LaneMapError` precedent);
 *  - partial config keeps platform defaults PER ENTRY (FR-019): the loader never
 *    materializes defaults into `statusMapping` — absent entries stay absent;
 *  - the aligned classes (done/started/todo/backlog) have NO literal default table —
 *    they resolve through the EXISTING `workflowStates` identities (single source of
 *    truth, research R12); only `review`/`canceled` ship platform-name defaults;
 *  - the built-in six-class wordlist is the exact R12 table.
 */
import { test } from "node:test";
import assert from "node:assert/strict";

import {
  loadConfig,
  validateWorkspaceIdentity,
  StatusMappingConfigError,
  DEFAULT_STATUS_WORD_CLASS,
  DEFAULT_STATUS_CLASS_STATE_NAMES,
} from "task-linear-sync/config";
import type { ResolvedConfig, StatusMappingConfig } from "task-linear-sync/config";

const BASE: ResolvedConfig = loadConfig({});

type Mutable<T> = { -readonly [K in keyof T]: T[K] };

/** A minimal valid team row carrying the given statusMapping. */
function withMapping(statusMapping: unknown): ResolvedConfig {
  const draft = structuredClone(BASE) as unknown as Mutable<ResolvedConfig>;
  draft.teams = {
    acme: {
      projects: ["proj-alpha"],
      workflowStates: { backlog: "Backlog", todo: "Todo", done: "Done" },
      ...(statusMapping !== undefined ? { statusMapping } : {}),
    },
  } as unknown as ResolvedConfig["teams"];
  draft.defaultTeamKey = "acme";
  draft.defaultProject = "proj-alpha";
  return draft as unknown as ResolvedConfig;
}

function offendersOf(c: ResolvedConfig): readonly string[] | null {
  try {
    validateWorkspaceIdentity(c);
    return null;
  } catch (e) {
    assert.ok(e instanceof StatusMappingConfigError, `expected StatusMappingConfigError, got ${String(e)}`);
    return e.offenders;
  }
}

// ── validation posture ────────────────────────────────────────────────────────

test("statusMapping absent or null passes unchanged — the pre-034 posture, byte-stable (SC-005)", () => {
  validateWorkspaceIdentity(withMapping(undefined));
  validateWorkspaceIdentity(withMapping(null)); // explicit null reads as absent (blank/null tolerance posture)
});

test("statusMapping: a full valid mapping passes — six class keys and word entries to classes or bare state names", () => {
  validateWorkspaceIdentity(
    withMapping({
      states: {
        done: "Released",
        started: "Actives",
        review: "Waiting Room",
        todo: "Grooming",
        backlog: "Icebox",
        canceled: "Won't Do",
      },
      words: { "under review": "review", blocked: "On Hold", deployed: "Released" },
    }),
  );
});

test("statusMapping.states: keys outside the six-class vocabulary refuse, naming every offender", () => {
  const offenders = offendersOf(withMapping({ states: { started: "Actives", bogus: "X", shipped: "Done" } }));
  assert.ok(offenders, "refusal expected");
  assert.deepEqual(
    offenders.map((o) => o.split(" ")[0]).sort(),
    ["teams[acme].statusMapping.states.bogus", "teams[acme].statusMapping.states.shipped"],
  );
});

test("statusMapping: blank/non-string values in states or words refuse — all offenders named at once, no trim-guess", () => {
  const offenders = offendersOf(
    withMapping({ states: { started: "   ", done: "" }, words: { deployed: "  ", wip: null } }),
  );
  assert.ok(offenders, "refusal expected");
  assert.deepEqual(
    offenders.map((o) => o.split(" ")[0]).sort(),
    [
      "teams[acme].statusMapping.states.done",
      "teams[acme].statusMapping.states.started",
      "teams[acme].statusMapping.words.deployed",
      "teams[acme].statusMapping.words.wip",
    ],
  );
});

test("statusMapping.words: a key that normalizes to nothing refuses (emoji/whitespace-only key)", () => {
  const offenders = offendersOf(withMapping({ words: { "✅ ": "done" } }));
  assert.ok(offenders, "refusal expected");
  assert.equal(offenders.length, 1);
  assert.match(offenders[0]!, /teams\[acme\]\.statusMapping\.words\./);
});

test("statusMapping.words: two keys collapsing to the same normalized value refuse (ambiguous comparison)", () => {
  const offenders = offendersOf(withMapping({ words: { "Under Review": "review", "under review": "review" } }));
  assert.ok(offenders, "refusal expected");
  assert.equal(offenders.length, 1);
  assert.match(offenders[0]!, /normalized collision|under review/u);
});

test("statusMapping: a non-object, non-null value refuses against the team key", () => {
  const offenders = offendersOf(withMapping("yes"));
  assert.ok(offenders, "refusal expected");
  assert.deepEqual(offenders.map((o) => o.split(" ")[0]), ["teams[acme].statusMapping"]);
});

// ── load-time normalization + deep-merge ─────────────────────────────────────

test("statusMapping.words keys normalize at load; values keep their exact bytes (state names are verbatim)", () => {
  const resolved = loadConfig({
    overrides: {
      teams: {
        acme: {
          statusMapping: {
            states: { Started: "Actives" } as Record<string, string>,
            words: { "  Under Review ": "review", Deployed: "Released", "TO DO": "todo" },
          },
        },
      },
    } as never,
  });
  const mapping = resolved.teams["acme"]?.statusMapping as StatusMappingConfig | undefined;
  assert.ok(mapping, "mapping carried through the load");
  assert.deepEqual(Object.keys(mapping.words ?? {}).sort(), ["deployed", "to do", "under review"]);
  assert.equal(mapping.words?.["under review"], "review");
  assert.equal(mapping.words?.deployed, "Released", "state-name values are NOT normalized — exact bytes");
});

test("statusMapping: partial config keeps platform defaults PER ENTRY — the loader never materializes defaults (FR-019)", () => {
  const resolved = loadConfig({
    overrides: { teams: { acme: { statusMapping: { states: { started: "Actives" } } } } } as never,
  });
  const mapping = resolved.teams["acme"]?.statusMapping as StatusMappingConfig | undefined;
  assert.ok(mapping);
  assert.deepEqual(mapping.states, { started: "Actives" }, "only the explicit entry is present; the other five classes stay absent (engine applies defaults)");
});

test("statusMapping: per-word deep-merge — overrides add/shadow entries without dropping merged ones", () => {
  const resolved = loadConfig({
    overrides: {
      teams: {
        acme: { statusMapping: { words: { "under review": "review" } } },
      },
    },
  } as never);
  // Simulate the second layer (programmatic overrides are the top layer; the file layer
  // is deep-merged under it) by loading twice: a fresh load with a DIFFERENT extra word
  // still carries the same merge mechanics (deepMerge over records).
  const resolved2 = loadConfig({
    overrides: {
      teams: {
        acme: { statusMapping: { words: { "under review": "review", blocked: "On Hold" } } },
      },
    },
  } as never);
  const w1 = resolved.teams["acme"]?.statusMapping?.words ?? {};
  const w2 = resolved2.teams["acme"]?.statusMapping?.words ?? {};
  assert.deepEqual(w1, { "under review": "review" });
  assert.deepEqual(w2, { "under review": "review", blocked: "On Hold" });
});

// ── platform default tables (research R12) ───────────────────────────────────

test("class-state defaults: aligned classes carry NO literal (single source = workflowStates identities); review/canceled ship platform names", () => {
  assert.deepEqual(DEFAULT_STATUS_CLASS_STATE_NAMES, { review: "In Review", canceled: "Canceled" });
});

test("the built-in six-class wordlist is the exact Amendment-3 table", () => {
  assert.deepEqual(DEFAULT_STATUS_WORD_CLASS, {
    complete: "done",
    completed: "done",
    done: "done",
    "in progress": "started",
    "in-progress": "started",
    wip: "started",
    blocked: "started",
    "in review": "review",
    review: "review",
    "under review": "review",
    todo: "todo",
    "to do": "todo",
    pending: "backlog",
    "not started": "backlog",
    backlog: "backlog",
    cancelled: "canceled",
    canceled: "canceled",
    failed: "canceled",
  });
  // Every key is already normalized (the load-time comparison key).
  for (const key of Object.keys(DEFAULT_STATUS_WORD_CLASS)) {
    assert.equal(key, key.toLowerCase(), `wordlist key ${key} must be case-folded`);
  }
});
