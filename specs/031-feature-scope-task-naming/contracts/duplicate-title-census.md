# Contract: Duplicate-title census — plan-report projection (feature 031)

Noted against feature 031 in `docs/contract-amendments.md` as **A-031-5** (additive
plan-JSON projection + markdown section), together with the implementing change.
Mirrors research R8 and data-model §6. Report-only: nothing in this contract is
transmitted to the tracker, and no gate behavior changes (spec non-goal).

## C1. Projection shape

```ts
interface PlanReportJson { /* …existing members… */
  readonly duplicateTitleCensus: DuplicateTitleCensus;   // ALWAYS present (additive)
}
```

`DuplicateTitleCensus` follows data-model §6 verbatim: `totalGroups` plus per-
(teamKey, project) `groups[]` of `{ normalizedTitle, count, featureNames[] }`, sorted
by normalizedTitle then project for byte-stable output (Principle IV).

## C2. Counting rules

1. Population: every plan entry's presented title (creates + matched entries,
   post-screening) within one team+project container — the same scope the dispatch
   gate uses for carriers.
2. Normalization: the gate's own `normalizeTitle` — census parity with the gate is
   normative: a run with `totalGroups === 0` MUST NOT see a duplicate-hazard
   containment attributable to planned creates (SC-001/SC-005 validation anchor).
3. A title group counts ONLY when its occurrences span ≥2 distinct `featureName`s
   (cross-feature pollution); genuine intra-feature repeats never count (spec edge).
4. Entries without a `featureName` count as one shared pseudo-scope among themselves
   (a repeat between two no-feature tasks IS cross-scope pollution by the same rule).

## C3. Rendering

1. JSON: the projection is always present, including `totalGroups: 0` and empty
   per-project entries — absence is a defect, zero is a result (SC-004).
2. Markdown: a `## Duplicate Title Census` section renders iff `totalGroups ≥ 1`
   (029 containments precedent), one line per group: normalized title, count,
   contributing feature names (screened, as every propagated string).
3. Retained-report-bytes additivity suites re-pin once for the new section with the
   documented regen flag as a recorded amendment act; prior sections stay byte-stable.

## C4. Surfaces and safety

1. Read-only surfaces pass the projection through unchanged: plan JSON, report.md,
   MCP `task_sync_plan`, CI action annotations (it wraps the CLI) — FR-011.
2. The census NEVER blocks, mutates, or reorders the plan: it is pure observation;
   dispatch-gate containment behavior is byte-unchanged (non-goal fence).
3. Screening: every string in the section passes the `Security_Screener` like other
   report text; a blocked finding redacts that content only.

## C5. Non-changes (regression fence)

- `RunContainments` projection, containment lifecycle, exits, and remediation
  vocabulary (029/030) untouched.
- No new exit codes; CI condition set unchanged; history events unchanged.
