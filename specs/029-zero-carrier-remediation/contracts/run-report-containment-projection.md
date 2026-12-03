# Contract C13: Run Report — Containment Escalation Clause and Contained Accounting

**Owns**: additive `report.json` fields (`src/engine/report.ts`), the human report section, `check` output surfacing, and the CI enforcement condition (d) (`src/ci/evaluate.ts`, `src/ci/settings.ts`).
**Consumers**: operators, external integration-test fleet (pinned), `check`/CLI output, `CI_Enforcement_Action`.
**Base**: 025 degradations projection + 027 reconciliations projection + 028 contract C10. Amends none of them.

## C13.1 `containments` projection (additive-optional, top-level)

- C13.1.1 Shape: data-model §6 (`count`, `byClass`, `entries[]`). ABSENT (not empty) when nothing is contained this run.
- C13.1.2 Entries cover EVERY intent terminating or persisting contained in the run's scope — classes `zero-carrier`, `multi-carrier`, `search-failure`-contained, re-ambiguated (counted under its ambiguity class) — including legacy-era rows (FR-007; spec clarification Q3 for visibility scope).
- C13.1.3 `conflictingTitles` and `planRef` are emitted from the row's stored evidence (newest snapshot for post-retry cycles); legacy rows omit them where unstored. Zero tracker reads are performed to build the projection.
- C13.1.4 `remediation` lists the paths actually available for that row: `["source-title-fix","intent-release"]` for post-029 zero-carrier rows; `[]` plus a machine-readable `note: "legacy-contained"` for pre-029 rows (escalation without a false promise — clarification Q3).

## C13.2 Human escalation clause

- C13.2.1 One clause per zero-carrier entry under a dedicated "Contained — remediation required" section, alongside existing reproducible-condition clauses; names plan task (title/location from current plan, falling back to `taskUuid`/`intentId` when the task left the plan), conflicting title(s) where stored, and the remediation steps.
- C13.2.2 Persisting containment keeps the run honestly degraded: existing exit 9 (`RUN_DEGRADED`), Degradations section present, `exitCodeForError` untouched, no new exit code (FR-002).
- C13.2.3 Fully converged runs report byte-identically to 0.12.0 output (additions invisible when nothing is contained — FR-011/SC-005).

## C13.3 Contained accounting and decomposition (FR-008)

- C13.3.1 Reported totals satisfy, for every applying run: `planned = landed + reconciled + contained.count + failed/degraded + excluded-by-documented-rule` (e.g. subtrees skipped under a contained parent, surfaced with a cause). Property test over randomized plans asserts zero unexplained tasks.
- C13.3.2 Existing `degradations` entries keep 025/028 shapes; contained entries gain ONLY additive attributes `contained?: true` and `containmentClass?`. The `kind` enum gains no value. `count`/`byKind` meanings unchanged.
- C13.3.3 `reconciliations` is unchanged from 028 except retry-cycle landings reuse existing modes (`carrier-adopted` | `guarded-re-dispatch-landed`), with `spawnedFromIntentId` lineage already defined there.

## C13.4 `check` surfacing and CI condition (d) (spec clarification Q4)

- C13.4.1 `check` output includes the C13.2 clauses and the `containments` projection (read-only; zero state transitions; check's own exit semantics unchanged — no new codes).
- C13.4.2 `src/ci/evaluate.ts` gains ConditionId `"contained-zero-carrier"` evaluated purely from the report's `containments` projection: triggered when enabled and `byClass["zero-carrier"] > 0` compared against `containedThreshold` (default 0). It joins the stable condition order as (d); `counts` always reports it.
- C13.4.3 Settings: `failOnContained` (default TRUE) + `containedThreshold` via the standard config deep-merge (Principle III); zero organization-specific defaults. Opting out is explicit and documented.
- C13.4.4 Additive-only: consumers pinned to pre-029 CI settings parse `(a)(b)(c)` unchanged; `triggered` gains (d) only when enabled.

## C13.5 Additive-only enforcement (testable)

- C13.5.1 Contract test diffs every pre-029 field of `report.json` against retained 0.12.0 fixtures for equivalent scenarios: byte-identical (SC-005).
- C13.5.2 Unknown-field tolerance: a pre-029 consumer round-trips post-029 reports (report shape is additive-only).
- C13.5.3 Determinism: two runs over identical inputs/durable state emit byte-identical reports including clause text and counts (Principle IV; property test).
