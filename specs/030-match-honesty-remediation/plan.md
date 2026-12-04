# Implementation Plan: Match-Honesty and Remediation Coverage for the Remaining Containment Classes

**Branch**: `030-match-honesty-remediation` | **Date**: 2026-12-04 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/030-match-honesty-remediation/spec.md`

## Summary

Three residual defect classes survive 0.13.0 on title-collision lanes. This plan closes them strictly additively over the 027/028/029 surface:

1. **Match honesty (Defect 1, FR-001…FR-004)** — root cause located: `normalizeTitle` strips only the task's OWN `<featureName>: ` prefix while `scorePair` awards `title-contained`/`title-fuzzy` points to the OTHER feature's look-alike (`src/matching/scoring.ts` L165–190). Fix: a feature-identity gate before the title-credit block (candidate identity from durable metadata, already projected but never consumed, plus an exact decoration-grammar parse); mismatch ⇒ zero title-channel signals — default preset fails CLOSED; `plain` is inert/unchanged. Durable-anchor feature disagreements keep the pair (Constitution II) but suppress the title WRITE and raise a loud degradation finding (additive attributes, no new `kind`).
2. **One carrier per canonical title (Defect 2, FR-005…FR-007)** — one shared pre-create carrier gate + per-run dispatch-claim registry on EVERY dispatch leg (first create, 027 guarded re-dispatch, search-failure/timeout re-attempts, spawned-intent landing); absence requires the existing positive same-run proof; search failure never counts as absence. Tracker-state acceptance: ≤1 issue per normalized canonical title per project, asserted on the fake world.
3. **Multi-carrier remediation (Defect 3, FR-008…FR-014)** — structured competing-carrier evidence (`carriers[]`) captured at the multi-carrier terminal (pre-030 rows stored only a count in prose — recorded fact-correction; they remain evidence-less/frozen per clarification Q1-B); both 029 triggers extended with a class-appropriate evidence-change rule; a resolution-ONLY retry pipeline that owns no dispatch call (adopt on one carrier / `retry-cycle-recontained` / on proven absence of ALL recorded carriers append `reclassified-zero-carrier` and hand the row to 029's machinery via newest-snapshot class, clarification Q2-B); projection names both carriers + both exits; additive CI condition (e) `contained-multi-carrier`; exit 9, condition (d), and converged-report bytes unchanged.

Hard constraints held: no similarity/proximity heuristics or auto title fixes (spec Non-goals), no new exit code or finding `kind`, zero tracker requests attributable to a contained row outside an authorized retry cycle (0.12.0 FR-014), hermetic red-first repros (FR-016, Principle VI).

## Technical Context

**Language/Version**: TypeScript 5.7 (`strict`), ECMAScript-module output, Node.js engine ≥ 20.0.0 (unchanged; constitution "Technology stack")

**Primary Dependencies**: Zero new runtime dependencies — Node built-ins plus the existing single platform transport. All tracker access stays behind `Linear_Port` (`src/ports/linear-port.ts`); NO new port member — the 028 `searchIssueCandidates` capability and the identity ladder are reused, still bounded.

**Storage**: File-based durable state via `StateStore` (`src/state/fs.ts`, atomic write-temp-rename, owner-only, outside the working tree). Create-intent rows (`src/state/intent.ts`, `src/domain/run-records.ts`) gain additive-optional shapes only: `ContainmentEvidence.class` widens to `"multi-carrier"` with an optional `carriers[]`, and one new append-only trail kind `reclassified-zero-carrier`. Operator releases reuse 029's ledger records verbatim (durable, not repository files — Principle I).

**Testing**: Custom runner `scripts/run-tests.mjs` with tiers (`unit`, `contract`, `integration`, `e2e`, `property`) over compiled `.js`; integration tests drive the injected fake `Linear_Port` (`src/tracker/testing/fake-port.ts`) with scripted candidates/failures; assertions on TRACKER STATE (`world.fake.world.issues` + `presentedTitle`) and the request log (`callsOf`, `mutationCalls`); hermetic, zero real tracker requests (Principle VI). All spec repros written red-first (FR-016).

**Target Platform**: Node.js ≥ 20 on Linux CI (GitHub Actions merge-blocking pipeline) and consumer CI runners; CLI, MCP, worker, history-server, and CI action all route through the same engine (Principle V).

**Project Type**: Library + CLI (single package; engine + matching changes, PMS-neutral)

**Performance Goals**: Zero extra tracker requests on unchanged re-runs of a contained row (gate + triggers are pure in-memory over this-run observations, plan content, and ledger; the frozen-row zero-read posture is preserved). A multi-carrier retry cycle costs at most the existing bounded ladder (≤1 alternate-channel attempt per row per run); the dispatch gate adds zero requests (it consumes observations already made).

**Constraints**: One retry cycle per un-containment trigger, never self-renewing; NO dispatch call reachable from the multi-carrier retry pipeline (structural); report/CI/exit surfaces additive-only — no new finding `kind`, no new exit code, condition (d) byte-stable, converged runs byte-identical (FR-013/SC-006); evidence-less (pre-030) rows immutable for state-changing writes exactly as today; `normalizeTitle` and frozen scoring weights byte-unchanged (gate composes ahead of them).

**Scale/Scope**: Fleet shapes of ~500-task lanes with dozens of contained rows; `carriers[]` per row is bounded by the observed candidate set at containment (same cap as classification); projection and decomposition scale linearly per contained intent.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

*Base note: evaluated against ratified constitution v1.1.0 (Principles I–VI + Additional Constraints). VII–IX rows mirror the 028/029 plans' forward-compatibility checks; not new obligations on the 0.x lineage.*

| Principle | Gate assessment | Status |
|-----------|----------------|--------|
| I. Safety First | No new tracker mutation path: the retry pipeline can create nothing; trigger/release actions are out-of-tree durable-state writes; `check`/CI surfacing read-only; screening unchanged for adopted content; the dispatch gate only REFUSES mutations | PASS |
| II. Durable Identity | Feature-identity gating never breaks a durable-uuid pair (anchor disagreements keep the pair — suppress title write + loud finding); multi-carrier remediation preserves `taskUuid` across renames/retries; release keyed to durable identity; identity remains positional, not title-derived | PASS |
| III. Intelligent Defaults | CI condition (e) ships as platform-generic overridable defaults via deep-merge (`fail-on-contained-multi` default true, threshold 0); zero organization-specific literals in defaults/docs/examples | PASS |
| IV. Determinism & Idempotency | Triggers are pure functions of recorded evidence vs current plan titles (no tracker probing, no similarity); class transition idempotency-keyed; gate pure over run observations + claims; reports byte-reproducible; converged-run byte identity preserved | PASS |
| V. One Engine, Additive Surfaces | Gate, retry pipeline, reclassification, and triggers live in the engine behind existing gates; CLI `intent-release` widened by precondition only (thin adapter); no surface reimplements logic; read-only surfaces gain report data only | PASS |
| VI. Test-First & Quality Gates | Every FR/SC maps to automated tests (quickstart.md red-first repros; property sweeps; contract byte-diffs vs retained 0.13.0 fixtures); coverage gates unchanged | PASS |
| VII. PMS-Neutral Core (forward-compat) | Gate/evaluators pure, adapter-free; no transport imports in new core logic | PASS |
| VIII. Declared Attribute Ownership (forward-compat) | Tracker writes limited to existing create/adoption paths (one of which is now GATED); findings/projections are report entities, never tracker write-backs | PASS |
| IX. One Codebase, Per-PMS Packages (forward-compat) | No new dependency or adapter duplication; `Bundle_Audit` posture unchanged | PASS |
| Additional Constraints (Resilience) | "Issue creation MUST never be automatically retried" strengthened: multi-carrier retry owns no dispatch call; a reclassified row can create ONLY under 029's absence-proof-guarded rules with a fresh human trigger; search failure never implies absence | PASS |
| Governance (amendment hygiene) | Two documented amendments in `docs/contract-amendments.md` the same change: 029 C12 "multi-carrier stays permanently frozen" narrowed (evidence-bearing rows, newest-snapshot class); 006/026 title-channel behavior amended by the C15 gate; frozen-surface snapshot updated for additive exports — no silent deviation | PASS (documented amendment) |

**Gate result: PASS — no violations; Complexity Tracking not used.**

Post-Phase-1 re-check (after research.md + data-model.md + contracts/): PASS unchanged — the design adds no new tracker mutation channel (the net new dispatch capability is negative: a gate that refuses creates), no new exit code, no new finding `kind`, no core→transport coupling; durable/report changes are additive-optional, recorded as contract amendments (C15–C18).

## Project Structure

### Documentation (this feature)

```text
specs/030-match-honesty-remediation/
├── plan.md              # This file (/speckit.plan command output)
├── research.md          # Phase 0 output (/speckit.plan command)
├── data-model.md        # Phase 1 output (/speckit.plan command)
├── quickstart.md        # Phase 1 output (/speckit.plan command)
├── contracts/           # Phase 1 output (/speckit.plan command)
│   ├── match-honesty-pairing.md              # C15
│   ├── carrier-uniqueness-gate.md            # C16
│   ├── multicarrier-remediation-ledger.md    # C17 (amends C12, documented)
│   └── run-report-ci-multicarrier.md         # C18
└── tasks.md             # Phase 2 output (/speckit.tasks command - NOT created by /speckit.plan)
```

### Source Code (repository root)

```text
src/
├── titles/
│   └── decorate.ts (or rules.ts)   # export parseFeatureDecoration — exact inverse grammar of
│                                   #   decorateFeaturePrefix; pure; prefixed presets only (C15.1)
├── matching/
│   └── scoring.ts                  # feature-identity gate before the title-credit block:
│                                   #   consume candidate.featureName (projection.ts, unused today);
│                                   #   mismatch ⇒ suppress title-exact/contained/fuzzy (C15.2).
│                                   #   normalize.ts + weights UNTOUCHED
├── engine/
│   ├── classify.ts                 # featureIdentityMismatch: suppress title WRITE, keep pair (C15.3)
│   ├── apply.ts                    # shared carrier gate + per-run dispatch-claim registry on all
│   │   (or dispatch-gate.ts, new)  #   dispatch legs incl. re-check at L1788–1792 (C16);
│   │                               #   multiCarrierRetryPipeline (resolution-only, no dispatch, D7);
│   │                               #   un-containment gate call widened to multi-carrier;
│   │                               #   reclassification handling; projection collect reads carriers
│   ├── reambiguity.ts              # multi-carrier evidence capture at the terminal write +
│   │                               #   fresh carriers[] snapshots on re-containment (C17.1)
│   ├── containment.ts              # evaluateUncontainment multi-carrier branch; newest-snapshot
│   │                               #   class accessors for eligibility (D6, C17.3)
│   ├── release.ts                  # intent-release preconditions widened to evidence-bearing
│   │                               #   multi-carrier rows (C17.2.3)
│   └── report.ts                   # ContainmentEntry.carriers + remediation posture + human clause
│                                   #   for multi-carrier; featureIdentityMismatch degradation attrs (C18, C15.3.3)
├── domain/
│   └── run-records.ts              # ContainmentEvidence: class union + carriers[];
│                                   #   ReclassifiedZeroCarrier trail kind; isKindedTrailEntry
├── state/
│   └── intent.ts                   # uncontainCreateIntent precondition generalization (newest
│                                   #   snapshot); appendReclassificationRecord (terminal-safe,
│                                   #   idempotency-keyed); evidence writers for multi-carrier;
│                                   #   ordinary terminal guards + TERMINAL_RESOLUTIONS UNTOUCHED
├── ci/
│   ├── evaluate.ts                 # ConditionId "contained-multi-carrier" (e), pure (C18.3)
│   ├── settings.ts / main.ts       # fail-on-contained-multi + contained-multi-threshold, env vars
│   └── (action.yml inputs)         # additive inputs mirroring 029 form
└── docs updates (same change): run-report schema notes (carriers, (e)), intents-ledger lifecycle
    vocabulary (multi-carrier exits + class transition + what never lifts), intent-release
    procedure widened, CI condition (e) note + exit table note (unchanged), title-matching
    identity-part rule (plain escape hatch), changelog entry, docs/contract-amendments.md
    entries (C12 narrowing; title-channel gate; report/CI additions; frozen-surface additive
    exports)

tests/
├── unit/
│   ├── matching-feature-identity-gate.test.ts     # C15.2 truth table (mismatch/unknown/plain,
│   │                                              #   near-pairs, contained/fuzzy suppression)
│   ├── containment-trigger-multicarrier.test.ts   # C17.3 truth table incl. sibling-only rename
│   ├── intent-uncontain-multicarrier.test.ts      # widened sole-writer preconditions; legacy
│   │                                              #   evidence-less rows structurally refused
│   ├── intent-reclassify-zero-carrier.test.ts     # append-only, idempotency-keyed, terminal-safe
│   ├── classify-feature-mismatch-write.test.ts    # title write suppressed, pair kept (C15.3)
│   ├── dispatch-gate.test.ts                      # claims registry + observation gate pure eval
│   ├── containment-projection.test.ts (extend)    # carriers rendering, remediation posture, sort
│   └── ci-contained-multi-condition.test.ts       # condition (e); (d) byte-stable
├── integration/
│   ├── match-honesty-twin-tasks.test.ts           # acceptance 1 (US1, SC-001)
│   ├── match-honesty-near-title-pair.test.ts      # acceptance 2 (X/Xs, SC-002)
│   ├── duplicate-carrier-invariant.test.ts        # acceptance 3: exhaustion → ≤1 issue/title
│   ├── carrier-search-timeout-with-existing.test.ts  # timeout while carrier exists → honor,
│   │                                              #   never create (C16.1.2c)
│   ├── spawned-intent-over-live-row.test.ts       # gate blocks (C16.2.3)
│   ├── seeded-multi-carrier-containment.test.ts   # contain, no winner, no third (C16.3.2)
│   ├── durable-anchor-feature-mismatch.test.ts    # loud finding, no title write (US1 AC4)
│   ├── multi-carrier-escalation.test.ts           # report names carriers + exits; exit 9; CI (e)
│   ├── multi-carrier-evidence-change.test.ts      # rename → lands or re-contains loudly
│   ├── multi-carrier-release-no-create.test.ts    # intent-release: zero creates, recontained,
│   │                                              #   no self-renew; delete-one → adopt
│   ├── multi-carrier-reclass-zero.test.ts         # delete-both → zero-carrier class, 029 exits,
│   │                                              #   zero creates in the observing cycle
│   └── legacy-count-only-contained.test.ts        # frozen, note legacy-contained, release refused
├── e2e/
│   └── cli-intent-release.test.ts (extend)        # multi-carrier acceptance + evidence-less refusal
├── contract/
│   ├── report-030-additivity.test.ts              # byte-diff vs retained 0.13.0 fixtures (C18.4.1)
│   ├── intent-containment-ledger.test.ts (extend) # multi-carrier block shape; pre-030 row
│   │                                              #   round-trips byte-identical
│   └── frozen-surface.test.ts (extend)            # additive exports registered
└── property/
    ├── uncontainment-determinism.test.ts (extend) # multi branch purity + permutation invariance
    └── title-uniqueness-sweep.test.ts             # scripted interleavings ⇒ ≤1 issue/title (C16.4.3)
```

**Structure Decision**: All behavior lands inside the existing single package, engine-first (Principle V): the matching fix is one pure gate in `scorePair`; the safety invariant is one shared gate + registry in the apply lane; remediation extends the 029 ledger/trigger/report machinery with one new trail kind and one resolution-only pipeline. The CLI/API widen a precondition; `check`/CI consume report data only. No new top-level directories, no new package, no new port member.

## Complexity Tracking

> No constitution violations — not used.
