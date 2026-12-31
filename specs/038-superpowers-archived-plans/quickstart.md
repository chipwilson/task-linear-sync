# Quickstart: Validating Archived Superpowers Plan Support

**Feature**: `038-superpowers-archived-plans`
Behavioral source of truth: the contracts in [`contracts/`](./contracts/); field values:
[data-model.md](./data-model.md); decisions: [research.md](./research.md).

## Prerequisites

- Node.js ≥ 22.0.0, npm (constitution runtime floor, feature 033)
- Repository root: `task-linear-sync` package source (this repo)
- **No Linear credentials are needed for anything below** — all validation runs on the fake
  `Linear_Port` and read-only fixture repos (hermetic by constitution VI).

## 1. Build and full suite

```bash
npm ci
npm test                        # all tiers + coverage gate
```

Expected: green, with every pre-existing framework case untouched — live-only and
planless repos plan byte-identically to 0.14.x (SC-005, spec FR-015).

## 2. Feature-scoped automated proof (acceptance → test map)

| Acceptance (spec) | Test lane |
|---|---|
| Archive-only repo parses: one feature per dated document, never `plans`/`archive`, tasks carry checkboxes | `tests/integration/discovery-superpower-archived.test.ts`, `tests/unit/discovery-conventions-spec-superpower.test.ts` |
| Same stem, either root ⇒ same identity; live→archive move ⇒ update run, 0 creates/0 deletes | `tests/unit/parsing-spec-superpower-identity.test.ts`, `tests/integration/sync-spec-superpower-archive-move.test.ts` |
| `"exclude"` ⇒ zero archived features + counted observation naming files; `"include"` ⇒ features, NO field | `tests/integration/discovery-superpower-archived.test.ts`, `tests/e2e/cli-report-archived-exclusions.test.ts` |
| Invalid policy ⇒ refusal at load, exit 3 | `tests/unit/config-archived-plans-policy.test.ts`, `tests/e2e/cli-config-policy.test.ts` |
| Two zero-signal states distinguishable | `tests/e2e/cli-report-archived-exclusions.test.ts` |
| Template/placeholder exclusion equal under both roots | `tests/integration/discovery-superpower-archived.test.ts` (C5 lane) |
| Same-stem duplicates across roots: both kept, qualified, UUID-unique, reversion on resolve | `tests/unit/parsing-superpower-stem-qualification.test.ts`, `tests/property/discovery-superpower-qualification.test.ts` |

Targeted runs (test-runner passthrough):

```bash
node scripts/run-tests.mjs --tier unit        --test-name-pattern "superpower|archived"
node scripts/run-tests.mjs --tier integration --test-name-pattern "superpower"
node scripts/run-tests.mjs --tier contract    # includes framework-support-consistency
node scripts/run-tests.mjs --tier property    # qualification determinism
```

## 3. Manual scenario — archive-only repo (SC-001, US1)

Fixture: `tests/fixtures/superpowers-archive-only/` containing ONLY
`docs/archive/plans/2026-11-09-auth.md` and `docs/archive/plans/2026-12-02-sync.md`, each with
`### Task N:` headings and step checkboxes.

```bash
node dist/cli/index.js plan --config tests/fixtures/superpowers-archive-only/task-linear-sync.json
```

Expected (default configuration, no `archivedPlansPolicy` key present):

- Two planned features named `auth` and `sync` — no feature named `plans` or `archive`.
- Tasks `Task 1`…`Task N` per document with titles stripped of the `Task N:` span and
  checkbox/lane state mirroring the documents, exactly as live plans render.
- No `archivedPlanExclusions` field anywhere in the plan JSON (absence means absence).

## 4. Manual scenario — move stability (SC-002, US2)

With the fake-port integration lane (§2 move test) or a scratch fixture repo:

1. Plan + apply a repo with `docs/superpowers/plans/2026-11-09-auth.md`.
2. `git mv docs/superpowers/plans/2026-11-09-auth.md docs/archive/plans/2026-11-09-auth.md`
   (content bytes unchanged).
3. Re-run plan + apply.

Expected: identical `Stable_UUID`s before/after the move; the second run reports field updates
only — 0 feature creates and 0 deletes on that identity (no orphans, no duplicates).

Then: place copies of the same filename in BOTH roots. Expected: both documents plan, titles
qualify with ` (docs/archive/plans)` / ` (docs/superpowers/plans)` in ascending path order,
all task UUIDs distinct; delete either copy and the survivor's identity returns to the bare
stem identity.

## 5. Manual scenario — declared exclusion and the two zeros (SC-003, US3/US4)

Same archive fixture, two config flips:

```bash
# exclude
# task-linear-sync.json: { …, "archivedPlansPolicy": "exclude" }
node dist/cli/index.js plan --config …    # plan JSON carries:
#   "archivedPlanExclusions": { "count": 2, "files": ["docs/archive/plans/2026-11-09-auth.md", …] }
# zero archived features in the plan; run report renders "## Archived Plan Exclusions".

# include (default)
node dist/cli/index.js plan --config …    # features present; the field is ABSENT (not null, not count 0).

# invalid value
# "archivedPlansPolicy": "legacy"
node dist/cli/index.js plan --config … ; echo $?   # → 3 (configuration), before any read
```

And the planless zero: a repo with no plan documents in either roots plans to zero features
with NO `archivedPlanExclusions` field — distinguishable from the excluded state by
projection presence alone.

## 6. Documentation gates to eyeball (FR-014)

- `README.md` superpowers subsection + overview row name both roots and the policy.
- `docs/framework-naming-conventions.md` spec-superpower row carries the archive-segment entry
  (`docs/archive/plans/2026-11-09-auth.md` → `auth`; `plans`/`archive` never name a feature).
- `docs/configuration-reference.md` lists `archivedPlansPolicy` with the exit-3 refusal note.
- `CHANGELOG.md` (0.15.0) states the compatibility posture: default-policy repos with archived
  plans gain features/tasks on the next sync (additive), durable-anchor-miss posture noted for
  the same-stem duplicate transient.
- `docs/contract-amendments.md` carries A-038-0/1/2; the 018 contract file shows the amended
  Rules 2/6/7.
