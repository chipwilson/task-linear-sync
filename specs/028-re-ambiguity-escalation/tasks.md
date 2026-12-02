# Tasks: Recognize and Escalate Deterministically Re-Ambiguating Creates

**Input**: Design documents from `/specs/028-re-ambiguity-escalation/`

**Prerequisites**: [plan.md](./plan.md), [spec.md](./spec.md), [research.md](./research.md), [data-model.md](./data-model.md), [contracts/](./contracts/), [quickstart.md](./quickstart.md)

**Tests**: INCLUDED — required. Spec FR-015 mandates hermetic fake-port reproduction tests (red before the change, green after) and constitution Principle VI (NON-NEGOTIABLE) requires tests written/updated alongside implementation. Every test task MUST be verified FAILING before its implementation task starts.

**Organization**: Phases 3–6 map to spec user stories US1 (P1) → US4 (P4). **Feature-027 landing is a hard prerequisite (research D1)** — Phase 1 gates it.

## Path Conventions

Single project: `src/`, `tests/`, `docs/` at repository root (per plan.md "Structure Decision").

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Base gate + shared test fixtures.

^- [X] T001 Confirm the base carries feature 027's implementation surface (research D1 — the branch is created from the `v0.11.0` tag, which contains PR #45): probe record-time ambiguity class on create intents + `re-resolvable` posture + ONE absence-proof-guarded re-dispatch in `src/engine/apply.ts`, the `reconciliations` projection in `src/engine/report.ts`, and the 027 healing tests; record the verified base SHA (`v0.11.0`) in the PR description.
^- [X] T002 [P] Provision retained 0.11.0 baseline run-report fixtures (clean run, first-time-ambiguity degraded run, reconciled-healing run) under `tests/fixtures/reports/028-reambiguity/` — these are the byte-diff baselines for contract C10.4.1 additivity tests.

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Additive ledger/report type surface + durable trail mechanics.

**⚠️ CRITICAL**: No user story work can begin until this phase is complete.

^- [X] T003 Add the additive ledger types in `src/domain/run-records.ts` per data-model §1–§3: optional `reAmbiguous?: true`, `reAmbiguityCount?: number`, `reAmbiguity?: { originalClass; firstObservedAt; lastObservedAt; alternateChannel? }`, `trail?: ReAmbiguityTrailEntry[]`, `terminal?: "contained-reambiguated"` on `CreateIntent`; declare `ReAmbiguityTrailEntry` (`seq: number`, `observedAt` ISO-8601 injected clock, `class: "zero-carrier" | "multi-carrier" | "search-failure"`, `trigger: "post-dispatch-carrier-search" | "guarded-redispatch-carrier-search" | "alternate-channel-search"`, `idempotencyKey: string` formatted `${intentId}|${runId}|${observationKind}`, optional `alternateChannel?: AlternateChannelAttempt`) and `AlternateChannelAttempt` (`channel: "capability-search" | "container-enumeration" | "skipped-no-capability"`, `candidates: number`, `identityConfirmed: number`, `outcome: "adopted" | "contained-multi-carrier" | "no-confirmation" | "search-failed" | "skipped"`). Constraints verbatim from data-model §3: "`identityConfirmed ≤ candidates`; adoption (`outcome: "adopted"`) requires `identityConfirmed === 1`". Do NOT touch `CreateIntentStatus` values; all new fields optional so pre-028 rows serialize byte-identically (contract C9.1.1).
^- [X] T004 Write RED trail tests in `tests/unit/intent-reambiguity-trail.test.ts` (after T003 compiles): atomic append + count increment in one commit; monotonic `seq`; the same `idempotencyKey` never appears twice — a replayed observation does not double-count (C9.2.3); `trigger: "alternate-channel-search"` entries do NOT increment `reAmbiguityCount` (C9.2.4); rows are never deleted/rewritten; a fresh `StateStore` read after "process restart" replays the trail (C9.2.2); rows without the new fields serialize byte-identically to pre-028 shape (C9.1.1).
^- [X] T005 Implement the trail append helper `appendReAmbiguityObservation(store, intentId, observation)` in `src/state/intent.ts`: single read-modify-atomic-write via `store.writeJson` (same pattern as `updateCreateIntentStatus`) that appends the trail entry AND increments `reAmbiguityCount` in one atomic commit (research D7: crash between the two is structurally impossible); skip the append when `idempotencyKey` already exists in the trail; use the injected `store.clock`.
^- [X] T006 [P] Add the additive report type fields in `src/engine/report.ts` per contract C10.1/C10.2: on `RunDegradations.entries[]` add ONLY optional `reAmbiguous?: true`, `reAmbiguityCount?: number`, `ambiguityClass?: "zero-carrier" | "multi-carrier" | "search-failure"`, `intentId?: string`, `attemptCount?: number`, `terminal?: "contained-reambiguated"`; on the 027 reconciliations entry type add optional `viaAlternateChannel?: true`. The `kind` enum gains NO value; `count`/`byKind` keep current meanings (C10.1.1); no new top-level report fields; no exit-code changes.

**Checkpoint**: Additive durable + report type surface and atomic trail mechanics ready.

---

## Phase 3: User Story 1 - A repeated identical ambiguity is recognized, escalated, and terminated honestly (Priority: P1) 🎯 MVP

**Goal**: Recognition of an identical-class re-observation (count ≥ 2, linked to the original classification), one recorded alternate-channel attempt (skip posture until US2 lands the channel), termination in frozen `contained-reambiguated`, actionable degradation + exit 9 on every later run, zero re-dispatch, no infinite loop.

**Independent Test**: quickstart.md Scenario 1 — fake-port deterministic reproduction: first-time row has no re-ambiguity fields; apply #2 recognizes (count = 2, trail, terminal, `AlternateChannelAttempt` `skipped-no-capability`); applies #3–#10 issue ZERO tracker requests for the row and keep exit 9 with the actionable entry; request log never shows a third create for the intent (SC-001).

### Tests for User Story 1 ⚠️ (write FIRST, verify RED)

^- [X] T007 [P] [US1] Unit reproduction in `tests/unit/engine-reambiguity-recognition.test.ts`: (a) first-time zero-carrier ambiguity records the 027 posture and NONE of the new fields (first-time discriminator, C10.1.2); (b) identical zero-carrier re-observation on the guarded re-dispatch appends a trail entry with `class` equal to the recorded class, sets `reAmbiguous: true`, `reAmbiguityCount: 2`, links `reAmbiguity.originalClass`, and terminates `contained-reambiguated` with a recorded `AlternateChannelAttempt` outcome `"skipped-no-capability"`; (c) D2 rule: a `search-failure` re-observation increments/annotates but NEVER terminates; (d) FR-012: a later observation of a DIFFERENT class (one carrier appears) heals via adoption and is never labeled re-ambiguous; (e) a row already `contained-reambiguated` is short-circuited before any port call.
^- [X] T008 [P] [US1] Integration lane test in `tests/integration/reambiguous-create-lane.test.ts`: 10 consecutive applies of the fleet lane-1 shape — assert apply #2 performs exactly ONE guarded re-dispatch immediately preceded by a fresh zero-carrier observation (027 guard intact), then terminates the row; applies #3–#10 produce zero create requests AND zero probe requests attributable to the row (frozen, FR-014); every run exits 9 with a Degradations section; the `create-indeterminate` entry carries `reAmbiguous`, `reAmbiguityCount ≥ 2`, `ambiguityClass`, `intentId`, `attemptCount ≤ 2` (SC-002); the ledger row persists across simulated separate runs (fresh store instance).

### Implementation for User Story 1

^- [X] T009 [US1] Implement record-time recognition in `src/engine/apply.ts` at the two 027 outcome-recording points (post-dispatch carrier search and guarded re-dispatch carrier search): when the observed ambiguity class EQUALS the class already recorded on the row (research D2 — compare classes only, never raw error text), call `appendReAmbiguityObservation` (T005), set `reAmbiguous`/`reAmbiguityCount`/`reAmbiguity` (original class link); search-failure re-observations annotate only (never terminate); recognition NEVER grants, consumes, or restores dispatch attempts (FR-007 — budget stays the documented single guarded attempt).
^- [X] T010 [US1] Implement termination + frozen short-circuit in `src/engine/apply.ts` (after T009, same file): on recognition, record the `AlternateChannelAttempt` with outcome `"skipped-no-capability"` (US1 placeholder channel posture, contract C11.5 — replaced in T020) and set `terminal: "contained-reambiguated"` (C9.3.1); on later runs, rows carrying `terminal` skip ALL per-row tracker reads (no re-resolution probe, no guard, no adoption check — zero requests) while keeping 027 containment semantics: subtree skipped, replay prohibited, degradation re-surfaced every run; out-of-band later carriers never reopen or adopt (clarification Q2 frozen rule).
^- [X] T011 [P] [US1] Populate actionable degradation attributes in `src/engine/report.ts` at projection assembly (depends on T006 types): set `reAmbiguous`/`reAmbiguityCount`/`ambiguityClass`/`intentId`/`attemptCount`/`terminal` from the ledger row on the existing `kind: "create-indeterminate"` entry ONLY; append the cause-sentence clause `"reproducible — observed N times"` (C10.1.4 — cause sentence is not a matching surface); first-time ambiguities carry none of the new fields.
^- [X] T012 [US1] Wire the honest verdict in the apply-lane degradation/exit mapping (`src/engine/apply.ts` / verdict assembly used by `src/cli/commands/apply.ts`): a re-ambiguity row counts as exactly ONE unresolved `create-indeterminate` finding in `count`/`byKind` (C10.1.1), the run exits `RUN_DEGRADED = 9` (no new exit code, C10.3.1), and a run with zero unresolved rows exits 0 with NO Degradations section (C10.3.2); fully converged output stays byte-identical to the previous release.

**Checkpoint (MVP)**: US1 independently functional — deterministic re-ambiguity is recognized, terminated, and honestly reported; no infinite loop reachable.

---

## Phase 4: User Story 2 - An alternate channel gets one bounded resolution try before terminal (Priority: P2)

**Goal**: Replace the recorded skip with a real bounded alternate-channel attempt: capability-gated candidate search (fallback: one run-shared bounded container enumeration), identity-confirmed adoption, unchanged multi-carrier containment, honest terminal otherwise.

**Independent Test**: quickstart.md Scenario 2 — identity search always zero while candidate search confirms one carrier → adoption (`viaAlternateChannel`), subtree resumes same run, run converges exit 0, ZERO create calls; two confirmed → multi-carrier containment; none/failed/undeclared → `contained-reambiguated`.

### Implementation for User Story 2 — types first (needed for test compilation)

^- [X] T013 [US2] Declare the optional port capability in `src/ports/linear-port.ts` (contract C11.1, amendment per C11 header): optional member `searchIssueCandidates?(q: { teamKey: string; project: string; title: string; limit: number }): Promise<IssueCandidate[]>` + capability key `"issueCandidateSearch"` in the adapter's declared capability set; `IssueCandidate` exposes issue identity fields ONLY — never descriptions (007 FR-004 boundary).

### Tests for User Story 2 ⚠️ (write FIRST after T013 compiles, verify RED)

^- [X] T014 [P] [US2] Contract parity test in `tests/contract/port-candidate-search.test.ts` per C11.4.1: fake ↔ real identical semantics for `searchIssueCandidates` — scope filtering (team ∧ project), exact-title predicate on the presentation title, `limit` enforcement, results carry identity fields ONLY (id, title, createdAt, url — never descriptions, C11.1.2), errors map to the same R12 error classes.
^- [X] T015 [P] [US2] Unit posture tests in `tests/unit/engine-reambiguity-alt-channel.test.ts`: (a) exactly-one identity-confirmed candidate → adopted per 027 reconciled posture (never a create; `AlternateChannelAttempt` outcome `adopted`; trail entry with `trigger: "alternate-channel-search"` does NOT increment the count per C9.2.4); (b) two confirmed → unchanged multi-carrier containment; (c) zero confirmed / scripted search failure → `no-confirmation` / `search-failed` then terminal; (d) capability undeclared → fallback `container-enumeration` shared ONCE per target container per run across multiple recognized rows (C11.2.2), page-capped; (e) neither available → `skipped-no-capability`; (f) C11.3.3: zero create/update/archive calls during recognition; (g) C11.3.1: a title-matching candidate WITHOUT the identity carrier is never adopted.

### Implementation for User Story 2 (continues)

^- [X] T016 [US2] Implement the real candidate search in `src/tracker/graphql/` + wiring in `src/tracker/internal/`: bounded single call behind the port (no pagination loop), scope filter + exact-title predicate, error classification through the existing `resilience.classifyFailure` posture (non-create → standard retry rules, C11.3.3).
^- [X] T017 [P] [US2] Implement fake-port parity in `src/tracker/testing/fake-port.ts`: scripted candidate results (reuse the `scriptedFailures`-style scripting), per-method request counters per C11.4.2 (≤ 1 candidate-search call per recognized row, or 1 shared enumeration per container/run in fallback; ZERO create calls asserted by tests).
^- [X] T018 [US2] Implement the resolution ladder in `src/engine/apply.ts` (replaces the T010 skip placeholder): ladder C11.2 — (1) declared capability → one `searchIssueCandidates` call; (2) fallback → ONE run-shared bounded `listIssues` enumeration of the row's target container (team ∧ project scope filter, page-count-capped, shared by all recognized rows that run, NOT per-row); (3) neither → recorded `skipped-no-capability`. Then CONFIRM every candidate via the durable identity carrier (`findIssuesByAttachmentUrl` / attachment scan): `identityConfirmed === 1` → adopt per 027 reconciled-adoption posture (task lands, descendants eligible in the SAME applying run, NEVER a create); `> 1` → unchanged multi-carrier permanent containment; `0`/failed → terminal per C9.3. Record the `AlternateChannelAttempt` outcome in the trail; at most ONE attempt per row for its lifetime (C11.3.3).
^- [X] T019 [P] [US2] Surface adoption provenance in `src/engine/report.ts`: set `viaAlternateChannel: true` on the reconciliations entry when adoption followed the alternate-channel attempt (C10.2); all other reconciliation semantics unchanged; adopted issues are treated as pre-existing for title decoration (feature 026 exactly-once, C11.3.4).

**Checkpoint**: US1 + US2 both work; re-ambiguity can now heal via a differently-observable carrier.

---

## Phase 5: User Story 3 - The long-title deterministic-dispatch hypothesis is resolved one way or the other (Priority: P3)

**Goal**: FR-010 two-end-state resolution of the ~300-character-title hypothesis, with the investigation record shipped. Fix tasks T021 and T024–T026 execute ONLY if the investigation confirms the root cause (clarification Q1 form); otherwise end state (b) ships and they are skipped with a note.

**Independent Test**: quickstart.md Scenario 4 — repeated applies of a ~300-char-title task end in EITHER deterministic landing (zero ambiguous outcomes, zero presence diffs, normalization note if shortened) OR `contained-reambiguated` reported-as-reproducible — never an unexplained first-time-style repeat.

### Tests for User Story 3 ⚠️ (write FIRST, verify RED)

^- [X] T020 [P] [US3] Integration two-end-state test in `tests/integration/long-title-determinism.test.ts`: ~300-character derived title applied repeatedly; assert exactly one sanctioned end state per run set (deterministic landing OR `contained-reambiguated` reporting); scripted wire-shape harness via fake `scriptedFailures` (research D6 leg 1): timeout-mid-create, definite oversized-payload rejection, dropped-response — assert each classifies through the client path as expected (ambiguous shapes drive re-ambiguity; definite nothing-dispatched keeps the 025/027 replay-allowed posture).
^- [X] T021 [P] [US3] (CONDITIONAL — fix path only) Unit tests in `tests/unit/titles-long-title-shortening.test.ts` and `tests/unit/config-title-limit.test.ts`: shortening determinism + fixed-point (re-derive/re-render reproduces stored title bytes byte-identically; no stacking; feature-026 decoration NEVER doubled), bound enforcement (`bound minus deterministic ellipsis`), full task text present in the description payload, screening still applied to the shortened title, and config validation — quote FR/data-model §8: "validated at config load (finite positive integer, else named exit-3 diagnostic)", deep-merge precedence, default = adapter-declared platform bound, zero organization-specific literals.

### Investigation & implementation for User Story 3

^- [X] T022 [US3] Client-path audit (research D6 leg 2): trace create-payload construction `src/engine/create.ts` → `src/tracker/graphql/mapping.ts` → `src/tracker/http.ts` (AbortSignal `timeoutMs`) → `src/tracker/resilience.ts` classification; document which length-dependent behavior (if any) produces the ambiguous-vs-definite split; record findings in `specs/028-re-ambiguity-escalation/investigation-long-title.md`.
^- [X] T023 [US3] Real-tracker probe (research D6 leg 3, MAINTAINER-EXECUTED, never automated in CI): single-create probe on the real lane with the ~300-char title; record outcome + ruled-out causes + evidence in `specs/028-re-ambiguity-escalation/investigation-long-title.md` and state the chosen end state (a) fixed or (b) reported-as-reproducible (FR-010: "still unexplained is not an allowed end state").
^- [X] T024 [US3] (CONDITIONAL — end state (a) only) Add the `titleCharLimit` workspace option in `src/config/` (defaults + validation + deep-merge precedence per constitution Principle III; default = adapter-declared platform title bound; make T021's config tests green; document in `docs/configuration-reference.md`).
^- [X] T025 [US3] (CONDITIONAL — end state (a) only) Implement deterministic title shortening in `src/engine/derived-title.ts` (and `src/titles/` helpers as needed): applied AFTER derivation and 026 decoration, BEFORE screening (research D6); cut at the bound minus a deterministic ellipsis marker; FULL task text preserved in the dispatched description payload; fixed-point stability under re-derivation (data-model §7.4/Principle IV); make T021's shortening tests green.
^- [X] T026 [US3] (CONDITIONAL — end state (a) only) Emit the per-cell title-normalization note in `src/engine/report.ts` — optional field `{ originalLength, bound }` present ONLY on cells dispatched shortened (C10.4.3; never replaces `desiredTitle`; absent elsewhere keeps bytes identical).

**Checkpoint**: US3 — hypothesis resolved and documented; either long titles land deterministically or are reported as reproducible re-ambiguity (never unexplained).

---

## Phase 6: User Story 4 - The consuming test fleet can read the new signal additively (Priority: P4)

**Goal**: Additive-only consumer contract proven: pre-028 fields byte-identical, ledger trail machine-readable across processes, no new kind / no new exit code.

**Independent Test**: quickstart.md Scenario 5 — pre-028-typed reader parses post-028 `report.json` with every pre-existing field byte-identical against the T002 fixtures; fresh-process ledger read replays the ordered trail.

### Tests for User Story 4 ⚠️ (write FIRST, verify RED)

^- [X] T027 [P] [US4] Contract additivity test in `tests/contract/report-028-additivity.test.ts` using `tests/fixtures/reports/028-reambiguity/` (T002): C10.4.1 byte-diff of every PRE-028 field for equivalent scenarios; C10.4.2 unknown-field tolerance — a reader typed to the pre-028 shape round-trips post-028 reports unchanged; assert `kind` enum values unchanged and exit codes within the published table; extend `tests/integration/degraded-run-reporting.test.ts` with re-ambiguity entry-shape assertions.
^- [X] T028 [P] [US4] Trail-replay test in `tests/integration/ledger-reambiguity-trail-replay.test.ts`: after a re-ambiguity run, a NEW process/store instance reads `intents/<intentId>.json` and replays the ordered machine-readable history (original classification → re-observation + `AlternateChannelAttempt` → `terminal`) per C9.4; `listIntentsByTask` ordering semantics unchanged (C9.4.2).

**Checkpoint**: US4 — external consumer signal proven additive and durable.

---

## Phase 7: Polish & Cross-Cutting Concerns

^- [X] T029 [P] Documentation batch (same-change duty, FR-016, research D8) in `docs/cli.md` (exit-table note: codes unchanged, re-ambiguity stays exit 9 with actionable entry) and the run-report schema notes (new optional C10.1/C10.2 fields; restate that the cause sentence is NOT a matching surface; title-normalization note if T026 shipped).
^- [X] T030 [P] Append `docs/contract-amendments.md` entries per C11 header and D8: the optional `issueCandidateSearch` port capability (C11) and — if the fix shipped — the `titleCharLimit` option.
^- [X] T031 [P] Append the `CHANGELOG.md` entry: positioned as a bug-fix escalation over 0.11.0's healing that changes no honesty semantics; name the re-ambiguity signal and (if shipped) the long-title root cause.
^- [X] T032 Run the non-regression sweep per quickstart.md: feature-025 suites (completion-state resolution, replay-eligible refused creates), feature-026 suite (title decoration exactly-once), and the feature-027 healing suite pass UNMODIFIED (`git diff` clean for those test files); zero duplicate issues across all reproduction histories.
^- [X] T033 Run the full merge-blocking gate locally: `npm run lint && npm run typecheck && npm test` (unit + contract + integration + e2e tiers, coverage ≥ minimum, no newly skipped required tests).
^- [X] T034 Execute `quickstart.md` end-to-end as written (Scenarios 1–5 + sweep) and confirm every "Expected" line holds against the current build.

---

## Dependencies & Execution Order

### Phase Dependencies

- **Phase 1 (Setup)**: T001 first (base confirmation — satisfied by the `v0.11.0` branch base); T002 independent.
- **Phase 2 (Foundational)**: T003 → T004 → T005 (test-before-impl); T006 parallel with T004/T005. BLOCKS all user stories.
- **Phase 3 (US1)**: T007/T008 (red) → T009 → T010 → T012; T011 parallel with T009/T010 (different file). MVP.
- **Phase 4 (US2)**: T013 (types) → T014/T015 (red) → T016 ∥ T017 → T018 → T019. Integrates with US1's recognition point (T018 replaces the T010 skip placeholder).
- **Phase 5 (US3)**: T020 red first (plus T021 conditional red); T022 → T023 (investigation, sequential — same record file); T024 → T025 → T026 (conditional fix chain; T025 needs T024 for the bound). US3 is independent of US2's internals but its end-state (b) relies on US1 being landed.
- **Phase 6 (US4)**: Needs T002 fixtures + US1 (and ideally US2) landed to produce affected reports.
- **Phase 7 (Polish)**: After all delivered stories.

### Within Each User Story

- Tests written and verified RED before their implementation task.
- Types/contracts before implementations; report projection population after ledger mechanics.
- Same-file tasks (apply.ts chain) run sequentially — never mark [P] against each other.

### Parallel Opportunities

- T002 ∥ T003; T006 ∥ T004/T005; T007 ∥ T008; T011 ∥ T009/T010; T014 ∥ T015; T016 ∥ T017; T019 ∥ T018; T020 ∥ T021 (conditional) ∥ T022; T027 ∥ T028; T029 ∥ T030 ∥ T031.
- After Phase 2: US1 and US3-investigation can run in parallel (disjoint files); US4 tests can be authored in parallel once US1 lands.

---

## Parallel Example: User Story 1

```bash
# Tests for US1 together (both RED):
Task: "Unit reproduction in tests/unit/engine-reambiguity-recognition.test.ts"
Task: "Integration lane test in tests/integration/reambiguous-create-lane.test.ts"

# Projection population while the apply.ts chain runs:
Task: "Populate actionable degradation attributes in src/engine/report.ts (T011)"
```

---

## Implementation Strategy

### MVP First (User Story 1 only)

1. Phase 1 (T001 gate passes) + Phase 2.
2. Phase 3 (US1) → **STOP and VALIDATE** via quickstart Scenario 1 + T032 sweep.
3. Ship candidate: the fleet's "unexplained identical loss every apply" is structurally eliminated (recognized, bounded, actionable) even before the alternate channel exists.

### Incremental Delivery

1. US1 (recognition + frozen terminal + actionable report) → validate → ship value.
2. US2 (alternate channel) → validate Scenario 2 → possible lane convergence to exit 0.
3. US3 (long-title resolution) → validate Scenario 4 → root cause documented or fixed.
4. US4 (consumer additivity proofs) + Polish → pin-ready for the fleet.

---

## Notes

- T001 is a confirmation probe, satisfied by construction: the branch is created from the `v0.11.0` tag, which contains the 027 surface (research D1).
- US3 fix tasks (T021, T024–T026) are CONDITIONAL on the investigation end-state; never ship a speculative fix (plan Risk Register #4).
- Commit after each task or logical group; trail/report additivity is re-asserted by T027 in every run.
- Task totals: 34 tasks — Setup 2, Foundational 4, US1 6, US2 7, US3 7 (4 conditional: T021 + T024–T026), US4 2, Polish 6.

---

## Completion Notes (implementation date 2026-12-02)

- **T007 (b) outcome wording:** the (b) fixture runs on the fake port, which DECLARES
  `issueCandidateSearch`, so the zero-confirmation attempt records outcome
  `no-confirmation` (the world scan finds nothing), not `skipped-no-capability` —
  the `skipped-no-capability` posture is exercised where the capability is genuinely
  undeclared (alt-channel test (d), `container-enumeration` channel). The terminal,
  count, linkage, and trail assertions match the task text as written.
- **T016 resolved as a documented non-implementation:** the shipping adapter does NOT
  add a candidate-search GraphQL document — the frozen R12 allow-list (structural
  invariant 3, 007 FR-004) forbids it and C11.1.1 makes declaration a MAY. Real
  trackers are served by the engine's ladder leg 2 (run-shared bounded `listIssues`
  enumeration, C11.2.2), pinned by `tests/contract/port-candidate-search.test.ts`
  (real binding asserts capability ABSENCE) and alt-channel tests (d)/(d2). The
  fake port declares the member for contract-posture coverage (T017 as written).
- **T021, T024, T025, T026 SKIPPED per their own condition:** the US3 investigation
  (`investigation-long-title.md`) found NO client-side title truncation to bound —
  end state (b) ships (with (a)'s replay-allowed posture preserved and test-pinned),
  so the `titleCharLimit` chain never activates. No speculative fix shipped
  (Risk Register #4 honored).
- **T023 executed to its maintainer-gate boundary:** the client-path audit and
  end-state statement are complete in `investigation-long-title.md`; the live
  single-row probe requires maintainer credentials/approval and is documented as
  such (never automated, per the task text).
