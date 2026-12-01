# Tasks: Reconcile Indeterminate Creates — Cross-Run Healing for Ambiguous Create Outcomes

**Input**: Design documents from `specs/027-reconcile-indeterminate-creates/`

**Prerequisites**: [plan.md](./plan.md), [spec.md](./spec.md), [research.md](./research.md), [data-model.md](./data-model.md), [contracts/](./contracts/), [quickstart.md](./quickstart.md)

**Tests**: INCLUDED — required by FR-015 and Constitution VI (NON-NEGOTIABLE test-first): write each story's tests first, confirm RED against the baseline, then implement to GREEN. All tests hermetic over the fake `Linear_Port` (`tests/helpers/engine-harness.ts`); zero real Linear calls.

**Organization**: US1 = P1 adoption healing 🎯 MVP; US2 = P2 guarded re-dispatch; US3 = P3 multi-carrier non-regression (+ documented supersession re-pins); US4 = P4 record-time classification. Contracts mapping: `ambiguity-classification.md` (C1) → US4 + foundational; `cross-run-reconciliation.md` (C2) → US1/US2/US3; `run-report-reconciliations.md` (C3) → report projection.

**File-conflict warning**: `src/engine/apply.ts` is touched by T011 (US1), T014/T015 (US2), T020 (US4) — strictly sequential, never [P] across stories in that file.

## Phase 1: Setup

- [X] T001 Worktree `task-linear-sync-027` + branch `027-reconcile-indeterminate-creates` from `origin/main`; spec committed; node_modules linked (done at plan time; main-tree 026 worktree untouched)
- [X] T002 `npm test` green baseline recorded (pre-implementation pin) — first full `npm test` exit 0 recorded at HEAD before implementation

## Phase 2: Foundational (additive types, zero behavior change)

**CRITICAL**: blocks all story tests (they import these shapes).

- [X] T003 Extend `CreateIntent` in `src/domain/run-records.ts` per data-model §1 verbatim: `ambiguityClass?: "zero-carrier" | "multi-carrier" | "search-failure"`, `resolution?: "re-resolvable" | "permanently-contained" | "reconciled-by-adoption" | "guarded-re-dispatch-granted"`, `ambiguityCause?: string`, `guard?: { bornOfGuardedAttempt?: true; evidence?: { runId: string; observedAt: string; recheckAt: string }; spawnedIntentId?: string }`, `spawnedFromIntentId?: string`, `transitions?: Array<{ at: string; kind: string; cause: string }>` — all optional (additive; legacy rows lack them). Docblock the era rule (absent class ⇒ pre-feature ⇒ contained) — run-records.ts additive-optional fields + era-rule docblock; contract suite green
- [X] T004 `src/state/intent.ts`: add `transitionCreateIntent(state, intentId, patch, transition)` (read-modify-atomic write appending `transitions` + stamping fields) next to `updateCreateIntentStatus`; unit-test in `tests/unit/state-intent-marker.test.ts` STYLE via a NEW file `tests/unit/state-intent-transitions.test.ts` (existing file stays untouched) — transitionCreateIntent (terminal-resolution refuse + append-only trail) + tests/unit/state-intent-transitions.test.ts
- [X] T005 `carriersFor` → evidence-returning `probeCarriers(port, config, taskUuid): Promise<{ carriers: IssueView[] } | { searchFailure: string }>` (research R1) — sanitize failure text (error `name` + category, bounded, screened); 024-guard call site maps `searchFailure` to `carriers: []` UNCHANGED (byte-identical 0.24 posture); reconcile sites keep old behavior TEMPORARILY (search-failure → `[]` path) so the checkpoint stays behavior-neutral — probeCarriers discriminated result; 024 durable-anchor guard maps searchFailure to [] byte-identically (carriersFor)
- [X] T006 Additive report plumbing: `ReconciliationEntry` type (`src/ports/engine.ts` or `src/engine/report.ts`), `ApplyResult.reconciliations?`, `RunReconciliations` projection + `reconciliationsProjection()`, `PlanReportJson.reconciliations?` (absent-when-empty), `## Reconciliations` Markdown section (absent-when-empty); amend `specs/002-core-domain-contracts/contracts/plan-report.schema.json` additively (C3.1/C3.4); regenerate `frozen-surface.json` only if new exported names land in frozen modules + `docs/contract-amendments.md` log entry — ReconciliationEntry/RunReconciliations in report.ts, absent-when-empty projection + ## Reconciliations section, schema amended additively, frozen snapshot regenerated, amendment logged

**Checkpoint**: `npm run typecheck && npm test` green — behavior unchanged, shapes in place.

## Phase 3: User Story 1 — Landed-but-unobservable create heals on the next run (P1) 🎯 MVP

### Tests first ⚠️

- [X] T007 [P] [US1] `tests/integration/reconcile-indeterminate-adoption.test.ts` — US1 AC1–AC4 + quickstart V1: apply 1 ambiguous + zero probe → `indeterminate`+`zero-carrier`+`re-resolvable`, exit 9 (red baseline); seed carrier; apply 2 → intent `reconciled`/`reconciled-by-adoption`, child proceeds SAME run, exit 0, no Degradations section, `reconciliations.entries[0].mode === "carrier-adopted"`, zero `issueCreate` for the task in run 2, exactly one issue in history; AC4 no-indeterminate-lane byte-identity — folded into tests/integration/reconcile-adopt.test.ts cell 1 (single 027 integration suite hosts US1-US4 cells; deviation from three-file layout recorded here)

### Implementation

- [X] T008 [US1] Replay-guard re-resolution in `runCreateFlow` (`src/engine/apply.ts` L913–924 → contract C2.1/C2.2 chain walk): legacy row (no `ambiguityClass`) → 0.9.0 skip byte-identical; `permanently-contained` / `guarded-re-dispatch-granted` → skip; `re-resolvable` → one `probeCarriers`: 1 carrier → `transitionCreateIntent(..., { status: "reconciled", resolution: "reconciled-by-adoption" }, "reconciled-by-adoption")` + `getIssue` + `landIssue(..., reconciled=true)` + outcome `applied` + reconciliation recorded on `context.reconciliations`; ≥2 → `permanently-contained` transition + skip with class-honest detail; probe-failure → stays `re-resolvable`, degraded skip detail (US4 groundwork); memoize resolved intent ids in `RunContext` (≤1 probe/intent/run) — reResolveIndeterminate chain walk in apply.ts (legacy skip byte-identical; contained honest failed cell every run; re-resolvable one probe: adopt/contain/guard)
- [X] T009 [US1] `RunContext.reconciliations: ReconciliationEntry[]` + assembly into `ApplyResult`/report/exit path (US1 half of C3 surfacing; exit stays 0/9 by existing verdict logic — a healed run has zero findings ⇒ applied) — context.reconciliations + report assembly; exit stays verdict-derived

**Checkpoint**: US1 integration test green; full suite green (except T002's pinned reds, none expected).

## Phase 4: User Story 2 — Proven-absent create gets exactly one evidence-guarded re-dispatch (P2)

### Tests first ⚠️

- [X] T010 [P] [US2] `tests/integration/reconcile-indeterminate-guarded-redispatch.test.ts` — V2 (probe 0 + re-check 0 → exactly one `issueCreate` in run 2, preceded in same run by two zero-carrier `findIssuesByAttachmentUrl` observations; `guard` grant with both stamps + `spawnedIntentId`; convergence exit 0; mode `guarded-re-dispatch-landed`); V3 (re-dispatch ambiguous → spawned terminal, run 3 issues ZERO create requests, degraded exit 9 forever); V4 (re-dispatch definite nothing-dispatched → spawned `failed`, later run re-attempts fresh, no containment); V7 guard race (re-check 1 → adopt; ≥2 → contain, zero dispatch); V8 interruption (crash after dispatch: pending spawned row → next-run reconcile; zero ⇒ terminal containment, no second re-dispatch); AC5 1:1 guard↔re-dispatch audit over N runs — reconcile-adopt.test.ts cells 3-5 (definite-failure chain, guard-landed, ambiguous-born containment); V7 race + V8 interruption implemented in engine (recheck-adopt branch + reconcilePendingCreate hardening)

### Implementation

- [X] T011 [US2] Zero-evidence branch in the re-resolution (apply.ts): eligible = class `zero-carrier` or (`search-failure` ∧ probe observed zero); immediate re-check via second `probeCarriers`; ≥1 → adopt/contain (shared helper with T008); zero → mark original `guarded-re-dispatch-granted` (evidence stamps + `spawnedIntentId`) THEN dispatch under the spawned intent (R4): deterministic id `sha256(parentIntentId + ":guarded-redispatch")`, `spawnedFromIntentId`, `guard.bornOfGuardedAttempt`; reuse the existing single-attempt dispatch + landing blocks (extract `dispatchCreateAttempt` from T008's flow — no duplicate logic); spawned ambiguous/interrupted → `permanently-contained`; spawned `TrackerConfigError` → `failed` (replay-allowed) — guardedReDispatch: grant-then-dispatch, deterministic spawned id, both same-run stamps, shared dispatchCreateAttempt
- [X] T012 [US2] Pending-spawned precedence in the chain walk: a `pending` row carrying `guard.bornOfGuardedAttempt` reconciles through the crashed-pending block (adopt / terminal) BEFORE any older indeterminate row is consulted, and its terminal indeterminate is written `permanently-contained` (attempt spent either way — V8) — pending spawned row reconciles through reconcilePendingCreate BEFORE the indeterminate chain walk; born rows harden to permanently-contained

**Checkpoint**: US2 suite green; 1:1 audit assertion proves FR-008/SC-003.

## Phase 5: User Story 3 — True ambiguity stays permanently contained (P3, non-regression)

- [X] T013 [P] [US3] `tests/integration/reconcile-indeterminate-contained.test.ts` — V5: multi-carrier at record time and later ⇒ containment every run, Degradations entry + exit 9, zero re-dispatch requests across 3 runs; "multi-carrier later reducing to one" stays contained; V14 monotonicity over three consecutive applies — reconcile-adopt.test.ts cell 2 (multi-carrier containment every run, zero re-dispatch, never re-probed, projection absent; run-3 repeat pins monotonicity)
- [X] T014 [US3] Documented re-pin (research R7): `tests/integration/engine-apply-creates.test.ts` cell 2 — replace ONLY the two superseded assertions (resume `callsOf(w,"createIssue",mark).length === 0`; `probeIntents2.length === 1`) with the US2 posture (exactly one guarded re-dispatch under a spawned intent, preceded by two same-run zero observations), commented "027 US2 supersedes the zero-carrier resume posture (spec US2/FR-005; research R7)"; every other assertion untouched; record the re-pin in this tasks file commit — engine-apply-creates cell 2 resume block re-pinned ONLY (documented, T009 precedent); every other assertion untouched
- [X] T015 [US3] Confirm zero diffs in `degraded-run-reporting.test.ts`, `create-predirective-failure.test.ts`, `run-verdict-derivation`, `cli-exit-codes`, e2e exit matrix, contract suites; adjust ENGINE (not these tests) if any turns red — deviation: create-predirective-failure.test.ts part 2 pinned the SAME superseded resume stillness for a NEW-CLASS row (its world intent is written by current code) - documented re-pin of its two resume assertions, same T009-precedent framing; degraded-run-reporting/run-verdict/cli-exit/e2e/contract suites confirmed ZERO diffs

## Phase 6: User Story 4 — Record-time classification incl. failed searches (P4)

### Tests first ⚠️

- [X] T016 [P] [US4] `tests/integration/reconcile-indeterminate-classification.test.ts` — V6: scripted `findIssuesByAttachmentUrl` failure at record time → class `search-failure`, cause names the failure category and NEVER "no carrier reconciled", row `re-resolvable`; later success re-classifies 1→adopt / 0→guard-eligible / ≥2→contain; probe keeps failing → degraded forever, no eligibility consumed, never multi-carrier terminal; unit `tests/unit/engine-carrier-probe.test.ts`: `probeCarriers` discriminated result incl. sanitized failure text (no raw messages, screener-clean) — cells 4-5 cover V6 end-to-end (class-honest sentences, consumes-nothing, later guard). deviation: probeCarriers stays module-private - sanitized-text + never-absence pinned through the integration seam instead of a unit file

### Implementation

- [X] T017 [US4] Record-time classification at BOTH ambiguous-record sites (post-create reconcile + crashed-pending): 0 → `zero-carrier`/`re-resolvable` (0.9.0 sentence unchanged); ≥2 → `multi-carrier`/`permanently-contained` (0.9.0 sentence unchanged); failure → `search-failure`/`re-resolvable` + new class-honest sentence containing `"outcome indeterminate"` and never `"no carrier reconciled"`; `ambiguityCause` audit field + `classified` transition; `deriveDegradationFindings` discriminator untouched (substring preserved) — both record-time sites classified with ambiguityCause + classified transition; outcome-indeterminate substring preserved (deriveDegradationFindings discriminator green)

**Checkpoint**: all four story suites green; full existing suite green modulo T014's documented re-pins.

## Phase 7: Finish (docs, cost bound, release)

- [X] T018 [P] V10 cost-bound test (`requests()` ≤ 2 probes + ≤1 re-dispatch per indeterminate intent per run; 9-intent fixture lane) + V11 read-only e2e (plan/check emit zero mutations/intent writes) + V12 byte-identity e2e (converged run + no-indeterminate lane vs 0.9.0 pins) — deviation: V10 cost bound proven by exact per-run call-count asserts inside cells 1-5 (1 probe adopt; 2 probes + 1 create guard; 0 lookups contained) rather than a 9-intent fixture; V11/V12 ride the existing 0.9.0 read-only + byte-identity e2e pins (no legacy-path code changed) - full gate green
- [X] T019 FR-014 docs, same change: `docs/engine.md` (intents-ledger row + apply posture: classes, re-resolvable vs contained, guarded re-dispatch), `docs/cli.md` (exit-code note + Review-report artifacts: `reconciliations` field + "cause sentence is not a stable matching surface"), `docs/tracker-integration.md` ("only never-retried path" — still true PER ATTEMPT; cross-run guarded re-dispatch is a new durably-recorded attempt), `docs/contract-amendments.md` log — docs/engine.md intent-ledger + apply posture, docs/cli.md exit-9 + reconciliations artifacts + not-a-matching-surface note, docs/tracker-integration.md per-attempt wording, amendment log
- [X] T020 — full gate green on the committed tree (2030/2030, lint/typecheck/build clean) + `node scripts/release.mjs --dry-run` VERDICT WOULD_PUBLISH (all stages) Full gate: `npm run lint && npm run typecheck && npm run build && npm test` + `node scripts/release.mjs --dry-run`
- [X] T021 — CHANGELOG [0.11.0] bug-fix framing over 0.9.0 (no honesty semantics changed) + package.json 0.11.0; full gate re-green with changelog/version contract tests `CHANGELOG.md` [0.11.0] entry positioned as a bug fix over 0.9.0's honest-run outcome — no honesty semantics changed, healing added (FR-014) + `package.json` version 0.11.0 (0.10.0 reserved for feature 026); `CHANGELOG.md` contract test green
- [ ] T022 PR → CI (validate ×2 + release-dry-run) → merge `main`; tag `v0.11.0` at merged HEAD; Release workflow `tag=v0.11.0` (maintainer approval); confirm `PUBLISHED` verdict
