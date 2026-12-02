# Implementation Plan: Recognize and Escalate Deterministically Re-Ambiguating Creates

**Branch**: `028-re-ambiguity-escalation` | **Date**: 2026-12-02 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/028-re-ambiguity-escalation/spec.md`

## Summary

Feature 027 made ambiguous creates healable under a transient-failure assumption. The fleet now observes DETERMINISTIC re-ambiguity: the same intent row re-observes the identical ambiguity class on the guarded re-dispatch, forever. This plan adds, strictly additively over feature 027's classification/lifecycle machinery:

1. **Re-ambiguity recognition** — when the post-dispatch carrier search or the absence-proof-guarded re-dispatch records an outcome identical to the row's recorded ambiguity class, append a `ReAmbiguityObservation` (linked to the original classification, monotonic count ≥ 2) to the intent row's durable transition trail.
2. **Bounded different action** — one capability-gated alternate-channel candidate search (identity-confirmed adoption only), then termination in the frozen terminal class `contained-reambiguated` (never re-probed, never reopened, zero further per-run tracker reads).
3. **Actionable reporting** — additive attributes on existing `create-indeterminate` degradation entries (`reAmbiguous`, `reAmbiguityCount`, `ambiguityClass`, `intentId`, `attemptCount`); additive `reconciliations` entries for alternate-channel adoption. No new finding `kind`, no new exit codes, exit 9 honesty intact.
4. **Long-title root cause** — deterministic-dispatch investigation for ~300-character titles with two sanctioned end states (fixed-landing — permitted form: deterministic shortening at an adapter-declared bound with full text in the description and a report normalization note — or reported-as-reproducible).

**Hard prerequisite (MET)**: feature 027's implementation surface (record-time ambiguity classification, `re-resolvable` resolution posture, absence-proof-guarded single re-dispatch, `reconciliations` projection) — landed and released in **v0.11.0** (PR #45); this feature branch is created from that tag. Feature 028 is defined ONLY against that surface — see research.md D1.

## Technical Context

**Language/Version**: TypeScript 5.7 (`strict`), ECMAScript-module output, Node.js engine ≥ 20.0.0

**Primary Dependencies**: Zero runtime dependencies beyond Node built-ins plus exactly one platform transport (Principle IX); no new dependencies may be introduced by this feature. Engine touches the tracker only through `Linear_Port` (`src/ports/linear-port.ts`).

**Storage**: File-based durable state via `StateStore` (`src/state/fs.ts`, atomic write-temp-rename, owner-only): create-intent ledger `intents/<intentId>.json` (`src/state/intent.ts`, append-only posture — rows are never deleted); this feature extends the `CreateIntent` record shape additively.

**Testing**: Custom runner `scripts/run-tests.mjs` with tiers (`unit`, `contract`, `integration`, `e2e`) over compiled `.js` output; integration tests drive the injected fake `Linear_Port` (`src/tracker/testing/fake-port.ts` with `scriptedFailures` and request-count assertions); hermetic, zero real tracker requests (Principle VI). Reproduction tests are written red-first against the fake port.

**Target Platform**: Node.js ≥ 20 on Linux CI (GitHub Actions merge-blocking pipeline) and consumer CI runners; the library also ships CLI, MCP, worker, and history-server surfaces through the same engine (Principle V).

**Project Type**: Library + CLI (single package today; monorepo per-package model is the 2.0 train target — engine changes are PMS-neutral, Principle VII)

**Performance Goals**: Healing cost is bounded per re-ambiguity candidate: ≤ the existing 027 re-resolution lookups + the alternate-channel bound + one identity confirmation; terminal rows cost ZERO tracker requests on every later run; a ~500-task lane with many re-ambiguating rows must not degrade into rate-limit pressure (SC-003/FR-014).

**Constraints**: Bounded dispatch only — the single absence-proof-guarded re-dispatch budget per intent is unchanged and recognition neither consumes nor re-grants it (FR-007). Report-schema and exit-code surfaces are additive-only (no new `kind`, no new exit code; exit 9 `RUN_DEGRADED` semantics unchanged). Read-only surfaces stay mutation-free (FR-013). Determinism: observations use the injected clock; shortening/re-rendering round-trips stay byte-stable (Principle IV, feature 026 exactly-once).

**Scale/Scope**: ~500-task lanes with dozens of simultaneously re-ambiguating rows (fleet lane 2 shape); intent ledger grows by fields, not by rows (the terminal is recorded on the existing row; the guarded re-dispatch keeps 027's own new-intent posture).

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

*Base note: the `v0.11.0` base carries constitution v1.1.0 (Principles I–VI + Additional Constraints); the v2.2.0 document evaluated below is the current draft lineage — every principle this feature relies on (I–VI, Resilience, frozen exit/report surfaces) is identical in both; VII–IX rows are forward-compatibility checks toward the 2.0 model, not new obligations on the 0.x lineage.*

| Principle | Gate assessment | Status |
|-----------|----------------|--------|
| I. Safety First | No new mutation path: alternate channel is read-only; dispatch budget untouched; ledger stays outside the working tree with atomic writes; confirmation gates unchanged | PASS |
| II. Durable Identity | Adoption is always identity-confirmed via attachment-metadata carriers; the alternate channel only finds CANDIDATES — 007 FR-004 (never derive identity from description/text search) is honored: title matching never adopts on its own | PASS |
| III. Intelligent Defaults | Title-char bound (D6) ships as an adapter-declared platform-generic default, overridable via config deep-merge; zero organization-specific literals | PASS |
| IV. Determinism & Idempotency | Observations append deterministically (injected clock, intentId tie-breaks); terminal + count persist; repeated applies over unchanged inputs stay byte-stable; shortening is deterministic and stable under re-derivation | PASS |
| V. One Engine, Additive Surfaces | All behavior lands in the engine/apply path behind `Linear_Port`; no surface bypasses gating; the alternate-channel read is a port member, not a side call | PASS |
| VI. Test-First & Quality Gates | Every FR maps to fake-port tests (red-first reproductions in quickstart.md); contract parity required for the new optional port member (fake vs. real); coverage gates unchanged | PASS |
| VII. PMS-Neutral Core | The alternate-channel search is declared through the port's `Capability_Profile`; core MUST NOT import transport types; adapters without the capability degrade to the stated skip posture (research D4) | PASS |
| VIII. Declared Attribute Ownership | Title/description remain repository-owned, owner → mirror only; the normalization note is a report entity, not a tracker write-back; no new attribute ownership | PASS |
| IX. One Codebase, Per-PMS Packages | No new transport dependency, no adapter duplication; `Bundle_Audit` posture unchanged | PASS |
| Additional Constraints (Resilience) | "Issue creation MUST never be automatically retried" preserved: re-ambiguity adds recognition + one read + a terminal — never a second dispatch; alternate-channel reads take the standard non-create retry posture | PASS |

**Gate result: PASS — no violations; Complexity Tracking not used.**

Post-Phase-1 re-check (after research.md + data-model.md + contracts/): PASS unchanged — the design introduced no new mutation, no new exit code, no new `kind`, no core→transport coupling; the only contract change is the additive optional port capability, recorded as a contract amendment per the 002-amendment rule.

## Project Structure

### Documentation (this feature)

```text
specs/028-re-ambiguity-escalation/
├── plan.md              # This file (/speckit.plan command output)
├── research.md          # Phase 0 output (/speckit.plan command)
├── data-model.md        # Phase 1 output (/speckit.plan command)
├── quickstart.md        # Phase 1 output (/speckit.plan command)
├── contracts/           # Phase 1 output (/speckit.plan command)
│   ├── reambiguity-ledger.md
│   ├── run-report-reambiguity-projection.md
│   └── alternate-channel-search.md
└── tasks.md             # Phase 2 output (/speckit.tasks command - NOT created by /speckit.plan)
```

### Source Code (repository root)

```text
src/
├── domain/
│   └── run-records.ts            # CreateIntent additive fields; ReAmbiguityObservation;
│                                 #   resolution-state vocabulary extension
├── state/
│   └── intent.ts                 # Append-only transition-trail update helper (atomic RMW)
├── engine/
│   ├── apply.ts                  # Re-ambiguity recognition at record time; bounded
│   │                             #   different action (alt-channel → terminal); frozen-row
│   │                             #   short-circuit (zero probes)
│   ├── create.ts                 # Dispatch posture for ambiguous creates (027 flow hook
│   │                             #   point where re-observation is compared)
│   ├── report.ts                 # Additive degradations entry attributes; additive
│   │                             #   reconciliations entries (alternate-channel adoption)
│   └── derived-title.ts / titles # Only if D6 fix lands: deterministic shortening at the
│                                 #   adapter-declared bound (post-derivation, post-decoration,
│                                 #   pre-screening; stable under re-derivation)
├── ports/
│   └── linear-port.ts            # Optional capability-declared member for candidate search
│                                 #   (contract amendment, additive)
├── tracker/
│   ├── graphql/ + internal/      # Linear implementation of the candidate search
│   ├── testing/fake-port.ts      # Fake parity: scripted candidate results, request counts
│   └── options.ts                # Optional titleCharLimit override (default = adapter bound)
└── docs updates (same change): docs/cli.md exit-note, docs run-report schema notes,
    intents-ledger lifecycle vocabulary, docs/contract-amendments.md entry

tests/
├── unit/
│   ├── engine-reambiguity-recognition.test.ts     # US1 deterministic reproduction
│   ├── engine-reambiguity-alt-channel.test.ts     # US2 adopt/contain/none postures
│   ├── intent-reambiguity-trail.test.ts           # count durability/no-double-count
│   └── titles-long-title-shortening.test.ts       # US3 leg (if fix lands)
├── integration/
│   ├── reambiguous-create-lane.test.ts            # 8-consecutive-apply lane shape
│   ├── reambiguous-many-rows.test.ts              # lane-2 shape, bounded request counts
│   ├── long-title-determinism.test.ts             # US3 two-end-state reproduction
│   └── degraded-run-reporting.test.ts (extend)    # additive-shape assertions, byte-diff of
│                                                  #   existing fields vs 0.11.0 fixtures
└── contract/
    └── port-candidate-search.test.ts              # fake ↔ real candidate-search parity
```

**Structure Decision**: Single project (existing `src/` + `tests/` layout). All behavior lives in the engine behind `Linear_Port` (Principles V/VII); the ledger extension is additive on `src/domain/run-records.ts` + `src/state/intent.ts`; no new top-level directories.

## Complexity Tracking

> No constitution violations — this section is intentionally empty.

## Plan Risk Register (feeding /speckit.tasks)

1. ~~**027 dependency**~~ — **RESOLVED**: base verified. The branch `028-re-ambiguity-escalation` is created from the `v0.11.0` tag, which contains the 027 classification fields, guarded re-dispatch, and `reconciliations` projection (research D1).
2. **Frozen-contract discipline**: the degradation `cause` sentence is not a matching surface (027 clarification), but existing entry fields and the `kind` enum are frozen — contract tests must diff existing fields byte-for-byte against retained 0.11.0 report fixtures.
3. **Alternate-channel false-positive risk**: candidate adoption is identity-confirmed; title similarity alone never adopts (research D4).
4. **Long-title leg honesty**: if the investigation cannot confirm a root cause within the feature window, the spec's end state (b) ships — reported-as-reproducible — and the investigation record documents what was ruled out. No speculative "fix" is allowed.
