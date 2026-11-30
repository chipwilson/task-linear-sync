# Implementation Plan: Fix Apply-Path Defects — Silent Create-Loss, Dropped Title Updates, and Run-Outcome Honesty

**Branch**: `025-fix-apply-path-defects` | **Date**: 2026-11-30 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/025-fix-apply-path-defects/spec.md`

## Summary

Remediate two deterministic apply-path defects root-caused by the TLSIT fleet, plus the shared run-outcome honesty gap:

- **TLF-001**: checked-task creates ride a hard-coded `stateType: "done"` (`src/engine/apply.ts` runCreateFlow ~983) that `createIssueImpl` (`src/tracker/operations/mutations.ts` ~60) cannot resolve by raw type/id → pre-dispatch `TrackerConfigError` → swallowed by the bare catch (~986) → terminal `indeterminate` intent → create silently lost every run. Fix: resolve the completion state through the same live-snapshot, **name-based** path the update flow uses (mirroring the lane-create pattern at ~946–963), add name-fallback resolution tracker-side, classify pre-dispatch failures as known-failures (new terminal intent status `failed`, replay allowed — never `indeterminate`), and make such runs report degraded/non-zero.
- **TLF-002**: `buildEntry` pushes `"title"` into `changedFields` only on the exclusive drift branch (`src/engine/build.ts` ~421–423); the conflict branch (~393–417) records only `"description"`, and the update flow treats `changedFields` as a hard bound (`src/engine/apply.ts` ~1192–1204) → title never written once a description conflict exists. Fix: evaluate the title channel after branch selection (next to the lane-state block at ~456–498) for every cell left mutable by either branch; label frozen cells explicitly; add a `title-channel-consistency` plan assertion.
- **Honesty**: the run verdict is currently `context.aborted ? "aborted" : "applied"` (report markdown ~1952) and the CLI apply handler returns `ExitCode.SUCCESS` regardless of failed operations (`src/cli/commands/apply.ts` ~84). Fix: derive a `degraded` verdict whenever a create is lost/indeterminate or a planned channel was not applied; surface per-field "planned, not applied" findings in the report; exit non-zero (`RUN_DEGRADED = 9`, additive to the frozen exit table).

Both fixes land inside the existing durable-create-intent and R7 changedFields-bound architecture. No behavior change for unchecked creates, lane-labeled creates, description-conflict semantics, or genuine post-dispatch indeterminate containment.

## Technical Context

**Language/Version**: TypeScript ~5.x (strict ESM), Node.js ≥ 20 (dev env v22)

**Primary Dependencies**: none at runtime (Node built-ins only; per constitution Technology-stack constraint); zero new dependencies in this feature

**Storage**: existing append-only run-state store (`src/state/`) — create-intent records, checkpoint store, encrypted audit journal; no schema migration (additive status-union value only)

**Testing**: `npm test` (build + `node scripts/run-tests.mjs`, tiers: unit / contract / integration / e2e) over an injected fake `Linear_Port`; hermetic, zero real Linear calls (Constitution VI)

**Target Platform**: publishable npm library + CLI (library/CLI project type); external validation by the TLSIT fleet against real Linear after re-pinning

**Performance Goals**: unchanged — resolution adds at most one in-memory snapshot lookup per checked create (snapshot already fetched pre-mutation)

**Constraints**: exactly-one-create-attempt preserved (never auto-retried); `indeterminate` reserved for genuine post-dispatch ambiguity; R7 `changedFields` bound not relaxed; plan/apply stability guards untouched; exit-code change is additive to the documented table

**Scale/Scope**: remediation only — 6 source files touched (`engine/apply.ts`, `engine/build.ts`, `engine/completion.ts`, `tracker/operations/mutations.ts`, `state/intent.ts` + `domain/run-records.ts` union, `cli/commands/apply.ts` + `cli/exit-codes.ts`), plus docs (`docs/cli.md`) and tests; release as **minor**

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Result | Evidence |
|---|---|---|
| I. Safety First | PASS | No new mutation surface; create remains exactly-one-attempt; degraded runs still journal normally and honor gates; honesty changes are reporting-only. |
| II. Durable Identity | PASS | Canonical-attachment reconcile unchanged for genuine crash windows; pre-dispatch failures write a non-replay-blocking `failed` intent (nothing dispatched ⇒ nothing durable to protect); no attachment/identity changes. |
| III. Intelligent Defaults | PASS | Completion state continues to come from per-team configured names (feature-024 platform-default exception, A-024-0) validated against the live team workflow; no new defaults, zero organization literals. |
| IV. Determinism & Idempotency | PASS | Fixes are deterministic branch corrections; re-run after a `failed` pre-dispatch intent re-attempts cleanly and converges (idempotent replay of a known-non-dispatched create is safe: nothing exists to duplicate). |
| V. One Engine, Additive Surfaces | PASS | The degraded verdict is derived inside the engine (`ApplyResult.status`) and consumed unchanged by CLI, programmatic API, queue runner (`src/queue/apply-runner.ts`), and MCP (`src/mcp/handlers.ts`) — no per-surface gating fork. |
| VI. Test-First (NON-NEGOTIABLE) | PASS with obligation | FR-012: fleet-signature regression tests written alongside (checked-create resolution table incl. `completed` vs name `done`; pre-dispatch TrackerConfigError never yields indeterminate; conflict-cell `title-changed` ⇒ title present; degraded verdict + exit 9). Every acceptance criterion mapped in quickstart.md. |
| Additional Constraints — Resilience | PASS (documented reading) | "a failed create is recorded as indeterminate and reconciled, not replayed" is read together with the discovery contract "so it is not indeterminate": indeterminate applies to outcomes unknown **after dispatch**. A nothing-dispatched failure is a known outcome. Never-auto-retry-create is untouched. No amendment required (spec Assumptions records this). |
| Additional Constraints — exit-code table | PASS (contract amendment) | `ExitCode` frozen vocabulary 0–8 gains one additive value `RUN_DEGRADED = 9` + docs/cli.md table row + contract update (Documentation duty honored in the same change). Governance: contracts are artifacts, not constitution clauses — corrected, not deviated from silently. |

**Gate result: PASS — no violations, no Complexity Tracking entries.**

## Project Structure

### Documentation (this feature)

```text
specs/025-fix-apply-path-defects/
├── plan.md              # This file (/speckit.plan command output)
├── research.md          # Phase 0 output (decisions R1–R7)
├── data-model.md        # Phase 1 output (intent status FSM, verdict vocabulary, findings)
├── quickstart.md        # Phase 1 output (validation scenarios a–d)
├── contracts/           # Phase 1 output
│   ├── create-state-resolution.md    # engine→port create-state contract + failure taxonomy
│   ├── plan-entry-title-consistency.md # reasons/changedFields invariant + label vocabulary
│   └── run-verdict-and-exit.md       # degraded verdict derivation + exit-code table amendment
└── tasks.md             # Phase 2 output (/speckit.tasks command - NOT created by /speckit.plan)
```

### Source Code (repository root)

```text
src/
├── engine/
│   ├── completion.ts        # R1: add resolveCompletionState (name→{stateId,name,type})
│   ├── build.ts             # R6: post-branch title-channel block + consistency assertion
│   ├── apply.ts             # R1/R3/R7: checked-create resolution, catch classification,
│   │                        #   channel-outcome tracking, degraded verdict derivation
│   └── report.ts            # report-JSON projection of degradation findings (if JSON shape
│                            #   needs the summary section; markdown render lives in apply.ts)
├── tracker/operations/
│   └── mutations.ts         # R2: name-fallback in createIssueImpl + resolveStateIdentity
├── domain/
│   └── run-records.ts       # R4: CreateIntentStatus += "failed"
├── state/
│   └── intent.ts            # R4: status union flows through (no logic change expected)
└── cli/
    ├── exit-codes.ts        # R5: ExitCode.RUN_DEGRADED = 9 (additive)
    └── commands/apply.ts    # R5: failed/degraded operations ⇒ exit 9 (report still printed)

docs/cli.md                  # exit-table row 9 (Documentation duty)

tests/
├── unit/                    # completion-state resolution table incl. type=completed/name=done;
│                            # build entry title-channel matrix; verdict derivation (pure)
├── integration/             # fake-port runs: checked bootstrap (13+1), conflict title cell,
│                            # pre-dispatch TrackerConfigError posture, reorder-convergence ≤2 rounds
└── contract/                # fake-vs-real create-state resolution parity; exit-code total map
```

**Structure Decision**: no new directories — remediation edits the existing module layout; all touched paths above. Contracts/ docs live under the feature dir only.

## Complexity Tracking

> No constitution violations — this section is intentionally empty.

| Violation | Why Needed | Simpler Alternative Rejected Because |
|-----------|------------|-------------------------------------|
| (none)    | —          | —                                   |

## Post-Design Re-check (after Phase 1)

research.md R1–R7 and the Phase-1 data-model/contracts introduce **no new violation**: the intent FSM extension is additive (Principle II untouched), the `title-deferred` label + assertion keep plan self-consistency visible without weakening the R7 bound (Principle IV), and the single engine-derived `degraded` verdict is consumed unchanged by every surface (Principle V). Gate remains **PASS**.
