# Implementation Plan: Remediation Path for Permanently-Contained Zero-Carrier Ambiguity

**Branch**: `029-zero-carrier-remediation` | **Date**: 2026-12-03 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/029-zero-carrier-remediation/spec.md`

## Summary

Feature 028's safeties terminate an intent that re-ambiguates with no carrier found in `resolution: permanently-contained` (`terminal: contained-reambiguated`) — and for that class the task simply never lands, forever, with no report entry. This plan adds, strictly additively over the feature-027/028 surface:

1. **Escalation (FR-001/FR-002)** — a first-class `containments` projection in `report.json` plus a human "Contained — remediation required" clause naming the plan task (identity + source location), the recorded conflicting title(s), and both remediation paths; re-surfaced every applying run while the containment persists; the same clause surfaced read-only by `check` and gated by a new CI enforcement condition (clarification Q4). Exit-code table unchanged (persisting containment keeps exit 9).
2. **Convergence (FR-003…FR-006, FR-012)** — a dedicated 029 ledger writer that is the ONLY path allowed to move a terminal zero-carrier row, opened by exactly two triggers: **source-evidence change** (deterministic comparison of the row's newly-recorded structured collision evidence against the current plan's derived normalized titles — any colliding task's rename counts, clarification Q1) and **operator release** (durable, identity-keyed, one-cycle, never self-renewing; new CLI command + programmatic API). A released row returns to the 027 `re-resolvable` posture and gets exactly one retry cycle per trigger via the existing guarded-spawn pattern; the alternate channel is re-granted per ambiguity-termination event within the one-per-row-per-run bound (clarification Q2).
3. **Accounting (FR-007/FR-008)** — EVERY contained intent (zero-carrier, multi-carrier, re-ambiguated, legacy eras) gains a projection entry with its class; per-class contained counts; planned-total decomposition so "planned N, synced N" reconciles from the report alone.
4. **Era scoping (clarification Q3)** — un-containment applies ONLY to containments recorded after this feature ships, identified structurally by the presence of the new `containment` evidence block on the row; every pre-existing contained record keeps its frozen posture and gains escalation + accounting only.

Hard constraints held: no guessing-based disambiguation (028 invariant, FR-009), multi-carrier stays permanently frozen (FR-010), additive-only report schema / no new `kind` / no new exit codes (FR-011), hermetic fake-port reproductions red-first (FR-015).

## Technical Context

**Language/Version**: TypeScript 5.7 (`strict`), ECMAScript-module output, Node.js engine ≥ 20.0.0 (unchanged; constitution "Technology stack")

**Primary Dependencies**: Zero new runtime dependencies — Node built-ins plus the existing single platform transport. All tracker access stays behind `Linear_Port` (`src/ports/linear-port.ts`); this feature adds NO new port member (the 028 `searchIssueCandidates` capability is reused unchanged, still bounded).

**Storage**: File-based durable state via `StateStore` (`src/state/fs.ts`, atomic write-temp-rename, owner-only, outside the working tree). Create-intent rows `intents/<intentId>.json` (`src/state/intent.ts`) gain additive-optional fields only: a structured `containment` evidence block (era marker + collision evidence), and `release`/`uncontainment` entries in the append-only `trail`. Operator releases are durable ledger records — NOT repository files (constitution Principle I).

**Testing**: Custom runner `scripts/run-tests.mjs` with tiers (`unit`, `contract`, `integration`, `e2e`, property) over compiled `.js`; integration tests drive the injected fake `Linear_Port` (`src/tracker/testing/fake-port.ts`) with scripted results and request-count assertions; hermetic, zero real tracker requests (Principle VI). The spec's deterministic collision repro is written red-first (FR-015).

**Target Platform**: Node.js ≥ 20 on Linux CI (GitHub Actions merge-blocking pipeline) and consumer CI runners; CLI, MCP, worker, history-server, and CI surfaces all route through the same engine (Principle V).

**Project Type**: Library + CLI (single package; engine-only changes, PMS-neutral)

**Performance Goals**: Zero extra tracker requests on unchanged re-runs of a contained row (escalation is computed from the durable row + plan contents alone — 028 frozen-row posture preserved); un-containment evaluation is a pure in-memory comparison over the plan's derived titles; a retry cycle costs at most the existing 027 re-resolution lookups + one bounded alternate-channel attempt + identity confirmations (≤ `CANDIDATE_CAP`/`CONFIRM_PAGE_CAP` unchanged).

**Constraints**: Bounded dispatch — one retry cycle per un-containment trigger; lifetime dispatches and channel lookups per intent grow only in lockstep with human-driven triggers, never an engine loop (clarification Q2). Report/exit surfaces additive-only: no new finding `kind`, no new exit code, byte-identical converged runs (FR-011, SC-005). Multi-carrier stays frozen (FR-010). Legacy contained rows (no `containment` block) stay ledger-immutable for state-changing writes exactly as today.

**Scale/Scope**: Fleet shapes of ~500-task lanes with dozens of contained rows; the `containments` projection scales linearly per contained intent (spec edge case "Many contained intents"); ledger grows by fields/trail entries, not by new row kinds — retry cycles reuse 027's spawned-attempt row pattern.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

*Base note: evaluated against ratified constitution v1.1.0 (Principles I–VI + Additional Constraints). VII–IX rows mirror the 028 plan's forward-compatibility checks toward the 2.0 draft lineage; they are not new obligations on the 0.x lineage.*

| Principle | Gate assessment | Status |
|-----------|----------------|--------|
| I. Safety First | No new tracker mutation path: un-containment/release are out-of-tree durable-state writes (atomic, owner-only); dispatch re-entry rides the existing guarded-spawn path behind the same apply gates; `check`/CI surfacing is read-only; security screening unchanged for any retried content | PASS |
| II. Durable Identity | Un-containment preserves `taskUuid`/identity across the title fix (identity derives from positional seeds, not titles); retry adoption is identity-confirmed exactly as 027/028; release is keyed to the durable identity — no new identity source, 007 FR-004 untouched | PASS |
| III. Intelligent Defaults | New CI condition + remediation knobs ship as platform-generic overridable defaults (deep-merge precedence); zero organization-specific literals anywhere in defaults/docs/examples | PASS |
| IV. Determinism & Idempotency | Un-containment is a pure deterministic function of recorded evidence vs current plan titles (clarifications Q1/Q4 — no tracker probing, no similarity); release consumption is idempotency-keyed (no double-count/double-consume on replay); reports byte-reproducible; converged-run byte-identity preserved | PASS |
| V. One Engine, Additive Surfaces | All lifecycle logic lands in engine/apply behind the same gating; CLI `intent-release` and the programmatic API call the SAME engine writer; no surface reimplements un-containment; MCP/read-only surfaces gain report information only | PASS |
| VI. Test-First & Quality Gates | Every FR/SC maps to automated tests (quickstart.md red-first reproductions); contract tests pin additive-only report shape vs retained 0.12.0 fixtures; property tests cover trigger determinism; coverage gates unchanged | PASS |
| VII. PMS-Neutral Core (forward-compat) | No transport imports in new core logic; evidence evaluation and ledger writers are pure/adapter-free | PASS |
| VIII. Declared Attribute Ownership (forward-compat) | Tracker writes limited to the existing create/adoption path; escalation clauses are report entities, never tracker write-backs | PASS |
| IX. One Codebase, Per-PMS Packages (forward-compat) | No new dependency or adapter duplication; `Bundle_Audit` posture unchanged | PASS |
| Additional Constraints (Resilience) | "Issue creation MUST never be automatically retried" preserved: retries occur ONLY after a human-driven trigger and ride the absence-proof-guarded spawn; ambiguous outcomes are still never blindly replayed | PASS |
| Governance (constitution amendment hygiene) | The 028 clarification "frozen, never reopened" is amended ONLY for post-029 zero-carrier containments; amendment recorded in docs + `docs/contract-amendments.md` in the same change — no silent deviation | PASS (documented amendment) |

**Gate result: PASS — no violations; Complexity Tracking not used.**

Post-Phase-1 re-check (after research.md + data-model.md + contracts/): PASS unchanged — the design adds no new mutation channel to the tracker, no new exit code, no new finding `kind`, no core→transport coupling; the only durable-shape changes are additive-optional ledger fields and additive-optional report fields, recorded as contract amendments.

## Project Structure

### Documentation (this feature)

```text
specs/029-zero-carrier-remediation/
├── plan.md              # This file (/speckit.plan command output)
├── research.md          # Phase 0 output (/speckit.plan command)
├── data-model.md        # Phase 1 output (/speckit.plan command)
├── quickstart.md        # Phase 1 output (/speckit.plan command)
├── contracts/           # Phase 1 output (/speckit.plan command)
│   ├── containment-ledger.md
│   ├── uncontainment-triggers.md
│   └── run-report-containment-projection.md
└── tasks.md             # Phase 2 output (/speckit.tasks command - NOT created by /speckit.plan)
```

### Source Code (repository root)

```text
src/
├── domain/
│   └── run-records.ts              # CreateIntent additive-optional: `containment` evidence
│                                   #   block (era marker); trail entry kinds for
│                                   #   release/uncontainment; ContainmentClass vocabulary
├── state/
│   └── intent.ts                   # 029 writers: appendReleaseRecord (terminal-safe,
│                                   #   append-only), uncontainCreateIntent (the ONLY
│                                   #   state-changing path for a terminal zero-carrier row,
│                                   #   era-gated); legacy terminal guard otherwise UNTOUCHED
├── engine/
│   ├── reambiguity.ts              # Record structured containment evidence at the
│                                   #   zero-carrier terminal write; per-run one-channel
│                                   #   guard (ReAmbiguityRunState) so Q2 re-grant stays
│                                   #   ≤ 1 per row per run
│   ├── containment.ts (new)        # Pure trigger evaluation: evidence-change vs current
│                                   #   plan derived/normalized titles; pending-release
│                                   #   pairing (recorded/consumed idempotency keys)
│   ├── apply.ts                    # Un-containment check immediately BEFORE the
│                                   #   contained-reambiguated frozen short-circuit
│                                   #   (~line 1470); retry-cycle entry via the 027
│                                   #   guarded-spawn pattern tagged with the trigger;
│                                   #   collect contained intents for the projection
│   ├── report.ts                   # Additive `containments` projection (+ human clause
│                                   #   section); contained entries/counts; planned-total
│                                   #   decomposition (FR-008 arithmetic)
│   └── create.ts / build.ts        # Surface current-plan derived titles to the pure
│                                   #   trigger evaluator (plan already derives them)
├── cli/
│   ├── commands.ts                 # New mutating command `intent-release` (target:
│   │                               #   intentId or taskUuid; zero-carrier post-029 only)
│   └── commands/intent-release.ts  # Thin CLI adapter over the engine writer (Principle V)
├── ci/
│   ├── evaluate.ts                 # Additive ConditionId "contained-zero-carrier" (d)
│   │                               #   computed from the `containments` projection
│   └── settings.ts                 # failOnContained (+ threshold) via config deep-merge
└── docs updates (same change): run-report schema notes, intents-ledger lifecycle
    vocabulary (un-containment rules + what never lifts), CLI `intent-release` procedure,
    CI condition (d) note, exit-code table note (codes unchanged), changelog entry,
    docs/contract-amendments.md entry (028 freeze amendment, ledger + report contracts)

tests/
├── unit/
│   ├── containment-trigger.test.ts            # evidence-change truth table (self/sibling
│   │                                          #   rename, unrelated edits, still-collides)
│   ├── intent-uncontain-writer.test.ts        # era gating, one-cycle release consumption,
│   │                                          #   legacy rows stay immutable, trail append-only
│   ├── containment-projection.test.ts         # counts by class, decomposition arithmetic
│   └── ci-contained-condition.test.ts         # pure condition (d) evaluation
├── integration/
│   ├── zero-carrier-escalation.test.ts        # FR-015 deterministic repro: collision spec
│   │                                          #   → clause + accounting + exit 9 + zero
│   │                                          #   dispatches on unchanged re-runs
│   ├── zero-carrier-convergence.test.ts       # title fix / sibling rename / operator
│   │                                          #   release → lands, identity preserved,
│   │                                          #   clause gone, report reconciles
│   ├── zero-carrier-recollision.test.ts       # fix insufficient → re-contains, re-escalates,
│   │                                          #   channel ≤ 1 per row per run, zero loops
│   ├── legacy-contained-records.test.ts       # 027/028-era rows: escalation+accounting
│   │                                          #   only, never un-contained
│   └── degraded-run-reporting.test.ts (extend)# additive-shape byte-diff vs 0.12.0 fixtures
├── e2e/
│   └── cli-intent-release.test.ts             # command surface over the engine writer
└── property/
    └── uncontainment-determinism.test.ts      # same inputs/state ⇒ same decision + identical
                                               #   reports; no ordering/timing sensitivity
```

**Structure Decision**: All behavior lands inside the existing single package, engine-first (Principle V). The CLI `intent-release` command and the programmatic API are thin adapters over one engine/state writer; `check`/CI consume only report data (read-only). No new top-level directories, no new package, no new port member.

## Complexity Tracking

> No constitution violations — not used.
