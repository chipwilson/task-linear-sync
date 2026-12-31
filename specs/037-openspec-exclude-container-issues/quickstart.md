# Quickstart: Exclude OpenSpec Container Tasks From The Tracker

Validation guide for feature 037. Details live in
[`contracts/openspec-container-recognition.md`](./contracts/openspec-container-recognition.md)
(matrix) and [`data-model.md`](./data-model.md) (records); scenario letters map to
research R10's test plan.

## Prerequisites

- Node.js ≥ 22 (033 runtime floor).
- Repo root: `npm ci && npm run build`.
- Hermetic runs only: scenarios use the injected fake `Linear_Port` in the test tier —
  zero real tracker calls. Do NOT point a run at a real tracker to validate this
  feature.
- Version note: the reported leak exists in released builds ≤ 0.14.1 (feature 036's
  suppression lane is `Unreleased` there). All scenarios below validate `main`
  (036 + 037); see research R3.

## Scenario A — reported artifact suppressed (SC-001, US1)

Use the world fixture `tests/fixtures/engine/worlds/openspec-change-header/` (a change
folder with `proposal.md` + `tasks.md` in real OpenSpec layout, plus the S7 header-only
folder). Fastest validation is the matching suites via `npm test`; for a manual CLI run,
point at the fixture repo (config per the world's `world.json` `config` row):

```bash
node dist/src/cli/index.js plan --repo tests/fixtures/engine/worlds/openspec-change-header/repo \
  --config <workspace-config.json>
```

**Expected**: the plan JSON contains an entry for the list-title cell with
`decision: "suppressed-container"` and `containerKind` in
{`"document-header"`, `"rollup"`} (heading-led file → `document-header`; file opening at
`## 1. …` → `rollup`); its `desiredTitle` is
`"add-tool-command-surface-capabilities: Tasks"`. Every `- [ ] 1.x …` checkbox task
appears with a create action — nothing else does.

```bash
node dist/src/cli/index.js apply …   # same args
```

**Expected**: port-call journal shows zero creates/updates for the container; one issue
per checkbox task; the run report's `suppressedContainers` ledger lists the container
row (`cleanupCandidate: false` on a fresh fake tracker); a second `apply` reports
**zero changes** (SC-003).

Covered by: `tests/integration/engine-037-openspec-header.test.ts`,
`engine-037-openspec-synthesized.test.ts`.

## Scenario B — grouping sections and work-heading pins (US2)

World fixture `tests/fixtures/engine/worlds/openspec-groups/` (repo change folder with
id-less grouping headings plus an ID-bearing `## 2.1: Create schema` heading with
checkbox children).

**Expected**: id-less headings → `suppressed-container` (`containerKind: "group"`);
the ID-bearing heading and every checkbox get exactly one issue; children of suppressed
sections land normally (contract C2.5).

Covered by: `tests/integration/engine-037-openspec-groups.test.ts`.

## Scenario C — cleanup candidates for legacy issues (US3)

Seed the fake tracker with an issue previously created for the container (durable
identity anchor present — the tests seed it as an earlier pre-suppression run would).

**Expected**: the next plan's ledger row carries `cleanupCandidate: true` + `issueId`;
apply mutates that issue zero times; after manually deleting it, later runs create
nothing new and warn nothing (spec US3.3).

Covered by: extended `tests/unit/engine-report-suppressed.test.ts` + Scenario A suites.

## Scenario D — escape hatch parity (FR-008)

Set `"containerIssuePolicy": "issues"` in the fixture config and re-plan.

**Expected**: byte-for-byte pre-036 OpenSpec output — including a create whose title is
`"add-tool-command-surface-capabilities: Tasks"`; display tags are the only additive
difference (contract C4.2). Any other value refuses at config load
(`ContainerIssuePolicyConfigError`, exit 3 — 036 C1.2 unchanged).

Covered by: `tests/integration/engine-037-openspec-escape-hatch.test.ts`.

## Scenario E — full verification gate

```bash
npm test
```

**Expected**: green across all tiers, including the 036 spec-kit/kiro suites and every
pre-existing all-format corpus byte-identically (FR-010/SC-006 — 036's suites
previously contained zero open-spec cases; 037 adds them without touching other
formats), plus `tests/property/openspec-suppression-determinism.test.ts`
(repeated-plan byte identity, second-apply zero changes, leaf-set invariance).

## Regression tripwires

- A plan where any `open-spec` file yields a create/update whose cell carries
  `containerKind` → contract C2 violation (fix authority, R1).
- A ledger title for an S2 rollup that is not the 026-prefixed `"<change-id>: Tasks"` →
  R6 fixture/derivation break.
- Any spec-kit/kiro plan delta vs. pre-037 baseline → FR-010 violation; block merge.
