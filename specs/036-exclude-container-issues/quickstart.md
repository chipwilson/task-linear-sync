# Quickstart: Exclude Container Issues From The Tracker

Feature 036 validation guide. Every scenario runs hermetically against the injected fake
`Linear_Port` (zero real tracker calls, placeholder identifiers only); details of the
decision fields live in [contracts/suppressed-cell-plan-report.md](./contracts/suppressed-cell-plan-report.md)
and the config rule in [contracts/container-issue-policy.md](./contracts/container-issue-policy.md);
entity rules in [data-model.md](./data-model.md).

## Prerequisites

```bash
node --version        # ≥ 22.0.0 (033 runtime floor)
npm ci
npm run build         # tsc ESM output
npm run compile:tests # test tree compiled per tsconfig.test.json
```

The scenario fixtures live under `tests/fixtures/036-container-suppression/`; they are
hand-authored corpus reproductions (025 precedent), including the reported feature file
below. No upstream repository clones, no real credentials.

## Scenario A — reported header stops becoming an issue (spec US1 / SC-001)

Fixture `speckit-header/tasks.md` reproduces the report: a `# Tasks: Tasks to GitHub
Issues` heading, a metadata block (`Spec: 001-tasks-to-issues`, `Created: 2026-01-20`,
`Total Tasks: 35`, `Estimated Time: 6-8 hours`), then phase sections with real
checkbox tasks (`T001`–`T003`).

```bash
node scripts/run-tests.mjs --tier integration --grep 036-header
```

Expected:

1. Plan: the header cell has `decision: "suppressed-container"`,
   `containerKind: "document-header"`, `changedFields: []`; every checkbox task has its
   ordinary `create` decision.
2. Apply over the fake port: zero created issues for the header; each checkbox task
   creates exactly one issue; no created description contains the metadata lines
   (`Spec:` / `Created:` / `Total Tasks:` / `Estimated Time:`) — FR-002 assertion.
3. Report: `suppressedContainers` lists the header row with `cleanupCandidate: false`.

## Scenario B — rollup/group containers across structural adapters (US2)

Fixtures: a kiro-style and an open-spec-style file with a title heading plus group
headings and leaves; one file with no list-title heading (synthesized rollup).

```bash
node scripts/run-tests.mjs --tier unit --grep 036-disposition
node scripts/run-tests.mjs --tier integration --grep 036-structural
```

Expected: for `headingTaskPolicy` ∈ {container, structure} × both fixtures, no rollup cell and
no id-less group cell mutates the port (an ID-bearing group heading like `## 2.1:` is
tracked work, not a container — FR-003); the synthesized-rollup file suppresses a row
with `containerKind: "rollup"`; leaf set and their decisions are
identical across the policy pair (031 C4.2 leaf-invariance extended to disposition); a
work-bearing heading task (grammar id present, e.g. `## 2.1: Create schema`) still
creates exactly one issue — FR-003.

## Scenario C — pre-existing container issue becomes a cleanup candidate (US3)

Seed the fake port with an issue carrying the header task's durable-identity carrier
(the attachment-metadata UUID the pre-036 sync would have written).

```bash
node scripts/run-tests.mjs --tier integration --grep 036-cleanup
```

Expected: plan lists `cleanupCandidate: true` with the `issueId`/team/project
reference; apply makes zero port calls for it (no update, close, delete, metadata);
after simulating manual close/delete, a re-run lists no candidate and creates no
replacement issue and no warning.

## Scenario D — idempotence and determinism (SC-003)

```bash
node scripts/run-tests.mjs --tier integration --grep 036-idempotence
node scripts/run-tests.mjs --tier property --grep 036
```

Expected: second consecutive apply over unchanged files reports zero changes; two plan
builds are byte-identical (`planId` equal); property tier asserts the suppressed set is
a function of (file content, policy) only.

## Scenario E — escape hatch and config refusal (FR-008)

```bash
node scripts/run-tests.mjs --tier contract --grep 036-legacy-pin
node scripts/run-tests.mjs --tier unit --grep containerIssuePolicy
```

Expected: with `"containerIssuePolicy": "issues"` the plan reproduces the pre-036
pinned fixture byte-for-byte apart from the display-only `documentHeader` tag; values
like `"none"`/`true`/`null` abort `loadConfig` with `ContainerIssuePolicyConfigError`
at the configuration exit code before any parsing.

## Scenario F — full suite + CLI thin layer

```bash
npm test                       # all tiers, coverage thresholds enforced
node scripts/run-tests.mjs --tier e2e --grep 036   # CLI report shows the
                                                   # "Suppressed containers" section
                                                   # iff rows exist
```

Manual spot-check (placeholders only, `check` is read-only — zero mutations):

```bash
npx task-linear-sync check --config ./example.config.json   # team "example-team"
# expectation: exit code unchanged by suppression alone; report lists the ledger rows
```

## Regression fences to watch

- `headingTaskPolicy` fixtures (031 suite) pass untouched — orthogonal axes (research R3).
- `duplicateTitleCensus` never contains a suppressed cell even when two feature files
  both lead with a "Tasks" rollup (research R5).
- Journal/rollback fixtures: no journal entries reference suppressed cells (R7).
