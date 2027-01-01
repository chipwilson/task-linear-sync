# Quickstart: BMAD Modern Output Layout, Story-File Task Docs, Declared Zero

Validation guide for feature 039. Details live in
[`contracts/bmad-output-layout.md`](./contracts/bmad-output-layout.md) (normative rules) and
[`data-model.md`](./data-model.md) (shapes B1–B7, records DM1–DM6); scenario letters map to
research R10's test plan.

## Prerequisites

- Node.js ≥ 22 (033 runtime floor).
- Repo root: `npm ci && npm run build`.
- Hermetic runs only: scenarios use the injected fake `Linear_Port` in the test tier — zero
  real tracker calls. Do NOT point a run at a real tracker to validate this feature.
- Fixture order matters once (R8): the `bmad-trio-docs` baseline is recorded BEFORE the
  behavior changes land; every scenario below validates `main` with 039 merged.

## Scenario A — modern output root syncs (SC-001, US1)

World fixture `tests/fixtures/engine/worlds/bmad-output-stories/`: feature folders under
`_bmad-output/implementation-artifacts/` and `_bmad-output/planning-artifacts/`, each with
`stories/story-1-1-*.md`-style files carrying checkbox lines.

```bash
node dist/src/cli/index.js plan --repo tests/fixtures/engine/worlds/bmad-output-stories/repo \
  --config <workspace-config.json>
```

**Expected** (default configuration — no config keys touched): one plan feature per BMAD
feature folder; task entries == that folder's story checkbox lines; `frameworkId: "bmad"`;
no feature named `output`, `planning-artifacts`, `implementation-artifacts`, or `stories`
appears anywhere in the plan JSON. `apply` then creates exactly one issue per checkbox task;
a second `apply` reports **zero changes**.

Covered by: `tests/integration/engine-039-bmad-output-stories.test.ts`,
`tests/unit/discovery-bmad-039.test.ts`.

## Scenario B — mixed folder: tasks.md wins, no double-count (SC-002, US2)

World fixture `tests/fixtures/engine/worlds/bmad-mixed-folder/`: one feature folder with BOTH
`tasks.md` and `stories/*.md`, overlapping titles, a story with `Status: done`, and a story
with `Status: ready-for-dev`.

**Expected**: the plan's task set equals the `tasks.md`-only set (contract C4.1 — story files
add zero identities); story paths appear as sibling evidence on the feature; `Status: done`
lands on the existing done-equivalent state through the shipped completion mapping, while
`Status: ready-for-dev` leaves state fields untouched (nothing invented, contract C2.4);
overlapping titles resolve via the existing same-title qualification.

Covered by: `tests/integration/engine-039-bmad-mixed-folder.test.ts`,
`tests/unit/engine-completion.test.ts` additions.

## Scenario C — template-only repo: zero records, declared zero (SC-003/SC-004, US3)

World fixture `tests/fixtures/engine/worlds/bmad-method-templates/`: a `_bmad/` config folder,
workflow/template trees with story and plan templates whose checkbox content sits inside
fenced examples and placeholder tokens.

**Expected**: discovery yields ZERO task records and ZERO features (no phantom lanes); the run
report carries the counted `bmadDiscovery` observation (`count ≥ 1`) naming the markers/artifacts
seen and the fixed reason (contract C5.1).

Contrast pins in the same suite: the Scenario A run carries NO `bmadDiscovery` key; a
non-BMAD repo run carries NO key — the key never appears empty-valued (absent-never-empty).

Covered by: `tests/integration/engine-039-bmad-templates.test.ts`,
`tests/contract/engine-plan-report-schema.test.ts` present/absent rows.

## Scenario D — byte-identity regression (SC-005, US4)

World fixture `tests/fixtures/engine/worlds/bmad-trio-docs/`
(`docs/bmad/{prd,architecture,tasks.md}`).

```bash
node --test dist/tests/integration/engine-039-bmad-trio-additivity.test.js
```

**Expected**: discovery + plan output byte-identical to the recorded pre-039 baseline (zero
differing bytes). Also green untouched: `tests/unit/feature-name-031-matrix.test.ts` bmad
probes, every non-bmad fixture, and `tests/contract/discovery-surface.test.ts` (no new barrel
exports).

## Scenario E — full verification gate

```bash
npm test
```

**Expected**: green across all tiers — unit/contract/integration/e2e/property — including
`tests/property/bmad-output-determinism.test.ts` (repeated-plan byte identity, second-apply
zero changes over every bmad world) and the amended `plan-report.schema.json` gate.

## Regression tripwires

- Any plan feature whose `featureName` is a structural word → contract C3 violation; block
  merge (audit-matrix FORBIDDEN probes cover these).
- A mixed folder whose task count exceeds the `tasks.md`-only count → C4.1 double-count leak.
- A `bmadDiscovery` key present on a run that binds bmad tasks, or an empty-valued key →
  C5.2 violation (silent-zero's inverse: noisy-zero).
- A `docs/**` story file with no bmad markers appearing as a `generic` or `bmad` record →
  selection-rule (A-018-1) breach; B7 shape violated.
- Any non-bmad fixture delta vs. its pre-039 baseline → FR-009/SC-005 violation; block merge.
