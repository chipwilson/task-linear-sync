# Implementation Plan: Reconcile Indeterminate Creates — Cross-Run Healing for Ambiguous Create Outcomes

**Branch**: `027-reconcile-indeterminate-creates` | **Date**: 2026-12-01 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/027-reconcile-indeterminate-creates/spec.md`

## Summary

Feature 025 (0.9.0) made ambiguous creates honest but permanently contained:
one never-retried dispatch, one immediately-following carrier probe whose
zero and failed results are indistinguishable, and a single terminal
`indeterminate` that skips the task's subtree forever. Feature 027 keeps the
safety posture and adds healing: **record-time ambiguity classification**
(zero-carrier / multi-carrier / search-failure) in the durable create-intent
ledger; **cross-run re-resolution** of re-resolvable indeterminates inside
gated applying runs (exactly-one-carrier adoption; descendants resume the
same run); **exactly one evidence-guarded re-dispatch** for the proven-absent
case (fresh same-run absence re-check immediately before dispatch, durable
guard evidence, spawned under its own new intent); and **permanent
containment** preserved for multi-carrier observations and ambiguous
guarded-attempt outcomes. The 0.9.0 honesty contract (Degradations section,
JSON `degradations` field, `kind` enum, exit 0/9) stays byte-identical where
it still applies; the run report gains one additive `reconciliations`
projection. Pre-feature terminal records stay contained forever.

## Technical Context

**Language/Version**: TypeScript 5.x, ESM (`"type": "module"`), Node.js ≥ 20.0.0 (engines floor), built with `tsc`

**Primary Dependencies**: Zero runtime dependencies (Node built-ins only, per constitution); dev: TypeScript, ESLint

**Storage**: Filesystem run-state outside the repository working tree (`StateStore`, owner-only atomic writes); create-intent ledger rows `intents/<intentId>.json` — additive JSON fields, no schemaVersion on intent rows today (additive-by-construction read-compatibility; see research R2)

**Testing**: `npm test` (node:test runner via `scripts/run-tests.mjs`), tiers: unit / integration (injected fake `Linear_Port`, zero real requests) / e2e / contract (frozen schema + frozen surface snapshot) / security; coverage gate on the modern-runner CI leg

**Target Platform**: Standalone npm package — CLI + programmatic API + worker + history server + MCP + CI action, all routing through the one engine

**Project Type**: library/cli (single published package, `src/` + `tests/`)

**Performance Goals**: Re-resolution bounded at ≤ 2 identity lookups per indeterminate intent per applying run (SC-005); ~500-task lane healing 9 intents adds ≤ 18 tracker requests, no project-wide scans

**Constraints**: No new exit codes; report schema changes additive-only; existing feature-025 suite and full unit suite green **without modification** (FR-015/SC-004); converged-run output byte-identical to 0.9.0

**Scale/Scope**: Touches `src/engine/apply.ts` (create flow), `src/state/intent.ts`, `src/domain/run-records.ts`, `src/engine/report.ts`, `src/ports/engine.ts` (types), the frozen run-report schema, 3 published docs, docs/contract-amendments.md log, and new tests; no port/adapter signature changes

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Result | Evidence |
|---|---|---|
| I. Safety First | PASS | Healing occurs only inside gated applying runs (FR-013); read-only surfaces gain zero mutation and zero reconciliation logic. Cause strings entering ledger rows and reports pass the same sanitized-propagation posture as existing findings. Run state stays outside the working tree. |
| II. Durable Identity | PASS | Re-resolution uses the canonical page-0 attachment URL identity (the same search as 0.9.0 reconcile). Exactly-one-carrier adoption lands the existing issue; more-than-one stays a hard containment — the duplicate-hazard posture is strengthened, never relaxed. |
| III. Intelligent Defaults | PASS | No new configuration, no new defaults, zero organization literals. The healing lifecycle is bounded by design (spec Assumptions), not consumer-tunable. |
| IV. Determinism & Idempotency | PASS | Spawned re-dispatch intent ids are deterministic derivations of the parent intent id; ≤ 1 re-resolution probe + 1 guard re-check per intent per run; monotonic subtree resumption enforced by property-style consecutive-run tests. Ledger rows are never deleted — transitions are appended to the row's audit trail. |
| V. One Engine, Additive Surfaces | PASS | All healing lives in the engine's create flow; CLI/API/queue/MCP consume the same `ApplyResult` unchanged (a healed run simply reports `applied`). The `reconciliations` projection is derived in the engine and flows through the existing report pipeline — no per-surface fork. |
| VI. Test-First (NON-NEGOTIABLE) | PASS with obligation | FR-015: reproduction tests written first against the fake `Linear_Port` (red on 0.9.0, green after): US1 adoption, US2 guarded re-dispatch (landed / ambiguous / definite-failure), US3 multi-carrier non-regression, US4 search-failure classification, guard-race and interruption edge cases, plus a contract test pinning the additive `reconciliations` schema. Mapped in quickstart.md. |
| Additional Constraints — Resilience | PASS (documented reading) | "Issue creation MUST never be automatically retried; a failed create is recorded as indeterminate and reconciled, not replayed" forbids **blind** replay. The guarded re-dispatch is a **new, distinct, durably-recorded attempt** — structurally impossible without a same-run, immediately-preceding, fresh absence proof (FR-008), which the ledger records as guard evidence. This is the reading the spec's Assumptions adopt and the same post-dispatch/known-outcome reading 025 documented for this clause. Exactly-one-attempt **per attempt** is preserved; no code path re-dispatches a previously-dispatched create on stale or absent evidence. No constitution amendment required; if review reads this differently, an amendment per the governance procedure precedes implementation (spec Assumptions). |
| Additional Constraints — Technology stack / frozen surfaces | PASS (contract amendment) | Run-report schema gains one additive optional field (`reconciliations`); `plan-report.schema.json`, the contract doc, the frozen-surface snapshot (if a new exported type name appears in a frozen module), and docs are amended in the same change per docs/contract-amendments.md. No exported name removed or renamed. |
| Additional Constraints — exit-code table | PASS | Frozen: 0–8 byte-identical, 9 unchanged; no new codes (convergence is 0, unresolved remains 9 — spec Assumptions). |

**Gate result: PASS — no violations, no Complexity Tracking entries.**

## Project Structure

### Documentation (this feature)

```text
specs/027-reconcile-indeterminate-creates/
├── plan.md              # This file (/speckit.plan command output)
├── research.md          # Phase 0 output (/speckit.plan command)
├── data-model.md        # Phase 1 output (/speckit.plan command)
├── quickstart.md        # Phase 1 output (/speckit.plan command)
├── contracts/           # Phase 1 output (/speckit.plan command)
│   ├── ambiguity-classification.md
│   ├── cross-run-reconciliation.md
│   └── run-report-reconciliations.md
└── tasks.md             # Phase 2 output (/speckit.tasks command - NOT created by /speckit.plan)
```

### Source Code (repository root)

```text
src/
├── domain/run-records.ts        # CreateIntent: additive ambiguity/lifecycle/guard fields (frozen module — names only)
├── state/intent.ts              # ledger writes: typed helpers for classification + transition appends
├── engine/
│   ├── apply.ts                 # runCreateFlow: classification, replay-guard re-resolution, guarded re-dispatch, reconciliation outcomes
│   ├── report.ts                # additive `reconciliations` projection type + assembly
│   └── ops.ts / journal.ts      # untouched (re-dispatch lands through existing landIssue/journal path)
├── ports/engine.ts              # ApplyResult unchanged; DegradationFinding shape unchanged (cause sentence only)
├── tracker/                     # untouched: createIssue stays retryClass "never"; IndeterminateCreateError unchanged
└── cli/exit-codes.ts            # untouched: frozen 0–9 map

specs/002-core-domain-contracts/contracts/plan-report.schema.json  # additive `reconciliations` property
tests/contract/snapshots/frozen-surface.json                        # deliberate amendment if new exported names land in frozen modules
docs/
├── cli.md                       # exit-code note + review-report artifacts (reconciliations) — FR-014
├── engine.md                    # intents-ledger row + apply posture prose — FR-014
├── tracker-integration.md       # "only never-retried path" clarified — FR-014
├── contract-amendments.md       # dated log entry
└── (docs/routing-and-titles.md NOT touched here — owned by concurrent feature 026)

tests/
├── unit/          # classification, intent-ledger transitions, cost bound
├── integration/   # fake-port reproductions US1–US4 + edge cases (mirrors tests/fixtures/engine/worlds/indeterminate-create)
├── e2e/           # exit matrix: healed lane exits 0; contained lane still exits 9
└── contract/      # schema conformance incl. reconciliations; frozen-surface drift check
```

**Structure Decision**: Single published package, existing layout. All behavioral
change concentrates in the engine create flow and the intent ledger; the tracker
port, retry posture, and exit-code map are deliberately untouched so the
0.9.0 honesty and exactly-one-attempt-per-attempt invariants stay structurally
intact.

**Isolation note (concurrent feature 026)**: this branch is cut from `main` and
must not touch files feature 026 owns (`docs/routing-and-titles.md`,
`docs/configuration-reference.md`, `specs/005-*` contracts). Feature 027's
doc edits are confined to `docs/cli.md`, `docs/engine.md`,
`docs/tracker-integration.md`, `docs/contract-amendments.md`,
`CHANGELOG.md`, and `package.json` (version bump only).

## Complexity Tracking

> No violations — section unused.
