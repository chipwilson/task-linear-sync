# Tasks: Match-Honesty and Remediation Coverage for the Remaining Containment Classes

**Input**: Design documents from `specs/030-match-honesty-remediation/`

**Prerequisites**: plan.md, spec.md, research.md (D1–D11), data-model.md (§1–§8), contracts/ (C15 pairing, C16 carrier gate, C17 multi-carrier remediation, C18 report/CI), quickstart.md

**Tests**: REQUIRED — FR-016 mandates deterministic hermetic reproductions and that "every acceptance criterion in this spec MUST be enforced by at least one automated test"; quickstart.md mandates red-first reproductions (Principle VI). Test tasks precede implementation within each story; assert on TRACKER STATE (`world.fake.world.issues` via `presentedTitle`) and the request log (`callsOf`, `mutationCalls`), not only reports.

**Organization**: Tasks are grouped by user story so each story can be implemented, tested, and delivered independently. US1 = match honesty (P1, Defect 1), US2 = carrier uniqueness (P2, Defect 2), US3 = multi-carrier remediation (P3, Defect 3).

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story the task belongs to (US1, US2, US3)
- All reproductions are hermetic against the injected fake `Linear_Port` (`src/tracker/testing/fake-port.ts`) — zero real tracker requests (Principle VI)
- Tests run against compiled `.js` via `node scripts/run-tests.mjs` (build first: `npm run build`)

## Path Conventions

Single package at repository root: `src/`, `tests/`, `docs/` — per plan.md "Project Structure". No new top-level directories, no new package, no new `Linear_Port` member. `normalizeTitle` (`src/matching/normalize.ts`), frozen scoring weights/bands, `TERMINAL_RESOLUTIONS`, `exitCodeForError`, and the finding-`kind` enum are byte-UNCHANGED throughout.

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Baseline verification on the 0.13.0 / feature-029 base (research D1) — zero new runtime dependencies, all test tiers already exist

- [X] T001 Baseline check: `npm ci && npm run build && node scripts/run-tests.mjs --all` — record the green baseline; confirm retained 0.13.0 contract fixtures live under `tests/fixtures/reports/` (the 029 additivity suites are the byte-diff reference for C18.4.1)

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: The additive durable-shape extensions (data-model §1–§3, C17.1) every story builds on: US2's in-lane containments and US3's evidence/transition machinery read/write these shapes; landing them first avoids cross-story edits of `src/domain/run-records.ts`

**⚠️ CRITICAL**: No user story work can begin until this phase is complete

- [X] T002 [P] Write the failing ledger-shape extension contract test in `tests/contract/intent-containment-ledger.test.ts`: assert `ContainmentEvidence.class` is now `class: "zero-carrier" | "multi-carrier"` with new optional `carriers?: [{ issueId?: string, issueKey: string, title: string }]` — verbatim V1: `carriers` present ⇔ `class === "multi-carrier"` on that snapshot (non-empty, stable-sorted by `issueKey`); zero-carrier rows never gain `carriers`; search-failure terminations never gain the block; assert the new append-only trail kind `reclassified-zero-carrier` with `idempotencyKey: ${intentId}|${runId}` and `evidence: { absentCarrierKeys: string[], collisionTitles: string[], currentTitle: string }` (data-model §3); assert V4: `reclassified-zero-carrier` is legal ONLY as a trail append — row `ambiguityClass`/`resolution`/`terminal` are NOT rewritten by it; assert every pre-030 fixture row (zero-carrier block AND count-in-prose multi-carrier) round-trips byte-identically (absent ⇒ byte-identical discipline, C17.1.3)
- [X] T003 Implement the additive types in `src/domain/run-records.ts`: widen `ContainmentEvidence.class` to the union and add the optional `carriers` member (data-model §2) to the interface at ~L181–197; add the `ReclassifiedZeroCarrierTrailEntry` type (§3) to the `trail[]` vocabulary with existing `seq`/`at` discipline; extend `isKindedTrailEntry` (~L276–283); serialization omits absent fields so every pre-030 row re-serializes byte-identically (C17.1.3); register the additive exports in `tests/contract/frozen-surface.test.ts`
- [X] T004 [P] Write the failing evidence-snapshot unit test in `tests/unit/containment-evidence-capture.test.ts` (extend): the NEWEST snapshot governs eligibility and escalation (V3: top-level `containment` stays first-containment history, never re-pointed); `newestSnapshot`/`newestCollisionSnapshot` (`src/engine/containment.ts` L54–62, L160–168) resolve `class` and `carriers` from the newest trail snapshot when present; zero-carrier snapshots never carry `carriers`

**Checkpoint**: Ledger can record multi-carrier evidence and the reclassification entry without touching any pre-030 byte — user stories can now proceed (in parallel if staffed)

---

## Phase 3: User Story 1 - Two features with the same base task title never cross-match (Priority: P1) 🎯 MVP

**Goal**: The feature component of a decorated title is an IDENTITY PART of the pairing path — no cross-adoption/cross-update of another feature's carrier; durable-anchor disagreements are loud findings, never silent updates; unresolvable look-alikes create their own carrier and surface through existing unmapped/stale vocabulary; `plain` unchanged; default preset fails CLOSED (FR-001–FR-004; contract C15).

**Independent Test**: Fake-port twin-"Tasks" two-feature lane: each task gets its own carrier, zero cross-adoption, zero title diffs; near-pair `X`/`Xs`: both land, neither adopts the other (spec US1 Independent Test).

### Tests for User Story 1 (red-first) ⚠️

- [X] T005 [P] [US1] Write the failing gate-truth-table unit test in `tests/unit/matching-feature-identity-gate.test.ts` covering C15 verbatim: both FeatureIdentity values defined AND different ⇒ NO `title-exact`, NO `title-contained`, NO `title-fuzzy` awarded (the observed leak: task `changes: Tasks` vs candidate `initiatives: Tasks` currently earns `title-contained` via `isContiguousSubsequence`); either side undefined ⇒ channel behaves EXACTLY as pre-030; non-title signals (`durable-uuid`, `issue-ref-exact`, `local-task-id`, same-project, same-framework) UNTOUCHED on mismatch; candidate identity resolution order = `candidate.featureName` metadata first, exact decoration grammar `^([A-Za-z0-9_-]+): ` fallback for prefixed presets only, else undefined; `plain` preset ⇒ gate inert; `normalizeTitle` output byte-unchanged for all inputs; near-pairs (`X`/`Xs`, "Evidence Wave"/"Evidence Waves") are distinct identities — no similarity
- [X] T006 [P] [US1] Write the failing twin-title acceptance repro in `tests/integration/match-honesty-twin-tasks.test.ts` (quickstart Scenario 1, acceptance 1, SC-001): fixture repo with two features each containing a task with base title `Tasks` under the default `feature-prefixed` preset; run a full gated apply to convergence. Assert on TRACKER STATE: each plan task has exactly one own carrier (canonical titles via `presentedTitle`); zero cross-adoption/cross-update events; converged report shows zero title diffs; variant with the WRONG-feature carrier pre-seeded: it is NOT adopted, the task creates its own issue, and the look-alike appears via existing `unmapped`/stale projections with ZERO title writes on either side (C15.2.5)
- [X] T007 [P] [US1] Write the failing near-title repro in `tests/integration/match-honesty-near-title-pair.test.ts` (quickstart Scenario 2, acceptance 2, SC-002): same fixture family with an `X` / `Xs` pair across the two features — both tasks land within one apply sequence; neither adopts the other's issue; tracker state shows two distinct canonical titles with one carrier each
- [X] T008 [P] [US1] Write the failing anchor-disagreement repro in `tests/integration/durable-anchor-feature-mismatch.test.ts` (US1 AC4, C15.3, quickstart Scenario 5): established pair (durable `taskUuid` anchor matches) whose plan feature component later disagrees with the carrier-derived component — assert the PAIR is kept, NO title update is issued for the feature component (request log: zero `issueUpdate` touching the title), a LOUD finding appears every run as a degradation entry with additive attributes `featureIdentityMismatch: true`, `expectedFeature`, `actualFeature` (`kind` enum gains NO value), non-title fields keep syncing, `check`/CI render it read-only with zero transitions

### Implementation for User Story 1

- [X] T009 [US1] Implement `parseFeatureDecoration(title: string, preset: ResolvedTitlePreset): string | undefined` in `src/titles/decorate.ts` (export from `src/titles/index.ts`): EXACT inverse grammar of `decorateFeaturePrefix` (L17–23) — matches `^([A-Za-z0-9_-]+): ` and returns the captured token ONLY for `feature-prefixed` presets (including custom prefix templates resolving to a leading decoration); returns undefined for `plain` and undecorated titles; pure, deterministic, no case folding (C15.1.1); register the additive export in `tests/contract/frozen-surface.test.ts`
- [X] T010 [US1] Implement the feature-identity gate in `src/matching/scoring.ts` `scorePair` immediately BEFORE the title-credit block (~L165): resolve task FeatureIdentity = `task.featureName`; candidate FeatureIdentity = `candidate.featureName` (metadata already projected at `src/matching/projection.ts` L47–86 but never consumed — consume it here) `??` `parseFeatureDecoration(candidate.title, preset)`; both defined AND different ⇒ skip the ENTIRE title-credit block (`title-exact`/`title-contained`/`title-fuzzy` all suppressed); either undefined ⇒ fall through unchanged; gate awards NO score points of its own; `src/matching/normalize.ts` and all weights/bands byte-UNCHANGED (C15.2.1–C15.2.4)
- [X] T011 [US1] Implement the durable-anchor posture in `src/engine/classify.ts` (title decision at L224–249): when a durable-identity pair's plan feature component disagrees with the carrier-derived component, set a `featureIdentityMismatch` condition that converts the would-be `title-prefix-changed`/`title-changed` WRITE into a no-op (neither title rewritten, C15.3.2) and emits the loud degradation finding with additive attributes `{ featureIdentityMismatch: true, expectedFeature, actualFeature }` in the existing degradation vocabulary, persisting every run until resolved at the source (C15.3.3, FR-002/FR-003); the pair and all non-title field syncs continue (Constitution II)
- [X] T012 [US1] Verify + close the unmatched path in `src/engine/apply.ts`: a gate-blocked task proceeds through the ORDINARY unmatched path (create path subject to the C16 gate — before US2 lands, ordinary create is fine) and the rejected look-alike surfaces ONLY through the existing `unmapped`/stale projections (`src/domain/plan.ts` `unmappedIssues` → report `unmapped`); add the finding/clause to `check` output rendering if not automatic (read-only, zero transitions, no new codes)

**Checkpoint**: US1 fully functional — twin-feature collision lanes converge with own carriers, zero title diffs, and no cross-adoption; `plain` lanes unchanged

---

## Phase 4: User Story 2 - No apply path can ever land a second carrier for one canonical title (Priority: P2)

**Goal**: NO apply path creates an issue whose canonical title already has a carrier in the same project — enforced by ONE shared gate + per-run dispatch-claim registry across every dispatch leg; search failure/timeout never counts as absence; pre-existing dual carriers classify multi-carrier and contain (FR-005–FR-007; contract C16).

**Independent Test**: Deterministic-ambiguous create to exhaustion + adversarial variants; after EACH lane assert on tracker state ≤1 issue per canonical title and zero create/update dispatches for rows already carrying a carrier (spec US2 Independent Test).

### Tests for User Story 2 (red-first) ⚠️

- [ ] T013 [P] [US2] Write the failing exhaustion repro in `tests/integration/duplicate-carrier-invariant.test.ts` (quickstart Scenario 3, acceptance 3, SC-003): deterministic-ambiguous create driven through the identity-preserving guarded re-dispatch path to exhaustion; assert AFTER THE LANE on `world.fake.world.issues`: at most ONE issue per normalized canonical title per project
- [ ] T014 [P] [US2] Write the failing timeout-reversal repro in `tests/integration/carrier-search-timeout-with-existing.test.ts` (C16.1.2c): run 1 creates, carrier search TIMES OUT (`scriptFailure("searchIssueCandidates", ...)` / `scriptFailure` on the candidate op) while a carrier exists → row records search-failure posture; a LATER run re-observes and either adopts (exactly one carrier) or contains — assert ZERO `issueCreate` requests for that canonical title across all runs and one carrier at tracker level
- [ ] T015 [P] [US2] Write the failing spawn-over-row repro in `tests/integration/spawned-intent-over-live-row.test.ts` (C16.2.3): a spawned intent (027 lineage, `spawnedFromIntentId`) whose target canonical title still has the original ambiguous row present — creation is BLOCKED by the gate when a carrier exists; the row follows ordinary classification (request log: zero creates for the blocked title, C16.3.3)
- [ ] T016 [P] [US2] Write the failing seeded-dual-carrier repro in `tests/integration/seeded-multi-carrier-containment.test.ts` (US2 AC4, C16.3.2): project seeded outside the engine with two issues sharing one canonical title → gated apply classifies multi-carrier and CONTAINS: zero updates to either carrier, zero new creates for the title, no winner picked; escalate through the existing containment vocabulary
- [ ] T017 [P] [US2] Write the failing property sweep in `tests/property/title-uniqueness-sweep.test.ts` (C16.4.3): scripted interleavings (timeout-with-carrier, spawned-over-live-row, same-run double-claim on one title) over randomized plan shapes ⇒ the one-issue-per-canonical-title tracker invariant holds in 100% of lanes; gate decisions and reports deterministic across two identical runs

### Implementation for User Story 2

- [ ] T018 [US2] Create the shared dispatch gate + per-run dispatch-claim registry in `src/engine/dispatch-gate.ts` (new, exported through `src/engine/index.ts`): `checkCarrierGate(runObservations, claims, { teamKey, project, normalizedPresentedTitle })` → allow/block; claim on allow so a canonical title already claimed by THIS run's own dispatched create blocks any second claimer this run (C16.2.1–C16.2.2); registry keyed `(targetTeamKey, targetProject, normalizedPresentedTitle)` (same `normalizeTitle` comparison form as the title channel), lives for the run, NEVER persisted (Principle IV); absence requires the existing POSITIVE same-run absence proof — search failure, timeout, or budget exhaustion NEVER counts as absence (C16.1.4); consumes only observations ALREADY made — zero added tracker requests
- [ ] T019 [US2] Wire the gate into EVERY dispatch leg in `src/engine/apply.ts`: (a) the first create of a flow in `dispatchCreateAttempt` (L1252–1402); (b) the 027 guarded re-dispatch — replace the ad-hoc carrier-existence re-check at ~L1788–1792 with a call to the SAME gate function; (c) any later-run re-attempt of an intent whose prior row is ambiguous of ANY class (`zero-carrier`, `multi-carrier`, `search-failure`); (d) spawned-intent landing (C16.1.2); on block, route to ORDINARY classification: exactly one carrier → adopt, multiple → multi-carrier containment (C17 posture — pre-030 evidence capture lands in US3; here the existing count-based terminal write stands), zero → the 029 zero-carrier path — never blind creation, never winner-picking (C16.1.3)
- [ ] T020 [US2] Surface blocked dispatches through EXISTING vocabularies only (audit pass in `src/engine/apply.ts` / `src/engine/report.ts`): blocked/re-routed rows appear via the classification outcomes (containment/landing entries, reconciliations modes) with NO new report field, NO new finding `kind`, NO new exit code (C16.4.2); request-log contract test note added to `tests/contract/carrier-uniqueness-gate` coverage assertions inside `tests/integration/duplicate-carrier-invariant.test.ts` (already written in T013)

**Checkpoint**: US1 + US2 functional — duplicate carriers are structurally impossible on every engine apply path; imported dual carriers are contained, never repaired

---

## Phase 5: User Story 3 - A contained multi-carrier row is loud, nameable, and has exactly two exits (Priority: P3)

**Goal**: Multi-carrier rows gain structured competing-carrier evidence, the 029 escalation with carrier identities + both exits in the projection/report, evidence-change un-containment, the ONE-cycle `intent-release` with a NON-CREATING resolution-only retry (`retry-cycle-recontained` / adopt / reclassify to zero-carrier on proven absence), additive CI condition (e); evidence-less (pre-030) rows stay frozen with escalation-only posture; exit 9, condition (d), converged-report bytes unchanged (FR-008–FR-014; contracts C17/C18; clarifications Q1/Q2).

**Independent Test**: Fake-port multi-carrier containment: report names both carriers + both exits; rename one side → lands or re-contains loudly; `intent-release` alone → zero creates, `retry-cycle-recontained`; delete-one → adoption; delete-both → `reclassified-zero-carrier`; legacy count-only row → frozen, release refused (spec US3 Independent Test).

### Tests for User Story 3 (red-first) ⚠️

- [ ] T021 [P] [US3] Write the failing multi-carrier trigger-truth-table unit test in `tests/unit/containment-trigger-multicarrier.test.ts` covering data-model §4 verbatim: row title matches ≥1 recorded `carriers[].title` + no release ⇒ remain contained; matches + pending release ⇒ un-contain via `operator-release`; matches NO recorded carrier title (row-task renamed) + no release ⇒ un-contain via `evidence-change`; matches nothing + pending release ⇒ `operator-release` (consumed anyway); sibling-only rename leaving the row title matching a recorded carrier ⇒ remain contained; newest snapshot without `carriers[]` (legacy) ⇒ ALWAYS remain contained regardless of release; both triggers ⇒ release wins (C17.3)
- [ ] T022 [P] [US3] Write the failing widened-writer unit test in `tests/unit/intent-uncontain-multicarrier.test.ts`: `uncontainCreateIntent` preconditions generalize to the NEWEST snapshot — throws unless newest snapshot present AND (multi-carrier) `carriers` non-empty AND valid same-run trigger proof (C17.2.2); evidence-less rows structurally REFUSED (C17.6.3); zero-carrier 029 preconditions unchanged; `TERMINAL_RESOLUTIONS` and ordinary terminal guards UNTOUCHED — state-changing patches against terminal rows still throw
- [ ] T023 [P] [US3] Write the failing reclassification-writer unit test in `tests/unit/intent-reclassify-zero-carrier.test.ts`: `appendReclassificationRecord` writes ONE `reclassified-zero-carrier` trail entry, terminal-safe (never touches `status`/`resolution`/`terminal`), idempotency-keyed `${intentId}|${runId}` — replay appends nothing; V4 holds (row body fields not rewritten); after it, `newestSnapshot().class === "zero-carrier"` and the row is eligible for 029's TWO exits via newest-snapshot class checks
- [ ] T024 [P] [US3] Write the failing multi-carrier evidence-capture unit test extending `tests/unit/containment-evidence-capture.test.ts`: the multi-carrier terminal write in `dispatchCreateAttempt` stores the `containment` block with `class: "multi-carrier"` and `carriers` captured from the SAME observed candidate set — verbatim C17.1.1: `carriers: [{ issueId?, issueKey, title }]` non-empty, stable-sorted by `issueKey`; zero-carrier rows never gain `carriers` (V1); re-containment appends a FRESH snapshot as a trail entry — top-level block never re-pointed (C17.1.2); prose `ambiguityCause` unchanged in shape
- [ ] T025 [P] [US3] Write the failing escalation repro in `tests/integration/multi-carrier-escalation.test.ts` (quickstart Scenario 4, US3 AC1/AC6, SC-004): deterministic multi-carrier containment (two competing issues, one canonical title). Assert: `containments` entry carries `class: "multi-carrier"`, `carriers` (issue keys + titles, sorted), `remediation: ["source-title-fix", "intent-release"]`; human clause names BOTH carriers and both exits (rename guidance + `intent-release` one-cycle statement) — operator can choose the right rename from the report alone (C18.2.1); run exits 9 (unchanged table); `check` prints the same read-only; CI triggers condition (e) with `fail-on-contained-multi` default TRUE while condition (d) payload stays byte-stable; request log shows ZERO tracker requests attributable to the contained row on unchanged re-runs (C17.4.3, FR-014 invariant)
- [ ] T026 [P] [US3] Write the failing evidence-change repro in `tests/integration/multi-carrier-evidence-change.test.ts` (US3 AC2): rename one colliding side in the spec → next gated apply un-contains (trail `uncontained`, trigger `evidence-change`) and the resolution-only retry yields: exactly one carrier → adopt and land (trail `retry-cycle-landed`, row identity unchanged, clause gone) OR still two carriers → re-contain LOUDLY (trail `retry-cycle-recontained` with FRESH snapshot naming the current carriers); zero `issueCreate` dispatches in both variants; no engine title auto-fix anywhere (FR-011)
- [ ] T027 [P] [US3] Write the failing release-retry repro in `tests/integration/multi-carrier-release-no-create.test.ts` (US3 AC3/AC4, SC-005): `intent-release` with no spec edit → exactly ONE retry cycle, ZERO create dispatches for the row, carriers still compete ⇒ `retry-cycle-recontained`, projection still names both carriers, grant consumed and NEVER self-renews (second unchanged run: zero attributable requests); variant: delete ONE competing issue out-of-band → the authorized retry ADOPTS the single carrier — the only landing shape, never a create; un-honored release (aborted apply) stays pending for the next gated apply
- [ ] T028 [P] [US3] Write the failing class-transition repro in `tests/integration/multi-carrier-reclass-zero.test.ts` (US3 AC5, clarification Q2, C17.5): delete BOTH competing carriers out-of-band → authorized retry observes proven absence via the identity ladder, appends `reclassified-zero-carrier`, ZERO create dispatches in the observing cycle; the run report escalates the row under 029's zero-carrier clause/accounting; subsequent `intent-release` follows 029 rules — a create becomes possible ONLY under 029's absence-proof-guarded path with a FRESH trigger
- [ ] T029 [P] [US3] Write the failing legacy-frozen repro in `tests/integration/legacy-count-only-contained.test.ts` (US3 AC7, C17.6.3, D10): fixture ledger row in the pre-030 count-in-prose multi-carrier shape (no structured `carriers`) → projection entry with `note: "legacy-contained"`, `remediation: []`, carriers omitted; `intent-release` refused with a clean diagnostic (existing usage/abort exit posture); trigger always decides "remain contained"; row re-serializes byte-identically
- [ ] T030 [P] [US3] Write the failing condition-(e) unit test in `tests/unit/ci-contained-multi-condition.test.ts` (mirrors `tests/unit/ci-contained-condition.test.ts`): `contained-multi-carrier` triggers iff enabled AND `containments.byClass["multi-carrier"] > containedMultiThreshold` (default 0); `counts` always reports it; `triggered` gains (e) only when enabled; condition (d) decisions and payload BYTE-STABLE on existing lanes (C18.3.1/C18.3.3); settings parse `fail-on-contained-multi`/`TLS_CI_FAIL_ON_CONTAINED_MULTI` (default TRUE) + `contained-multi-threshold`/`TLS_CI_CONTAINED_MULTI_THRESHOLD` (default 0) via the standard deep-merge pattern
- [ ] T031 [P] [US3] Extend `tests/unit/containment-projection.test.ts`: multi-carrier entries render `carriers` (stable-sorted by `issueKey`, newest snapshot wins after re-containment), `remediation` posture (both paths for evidence-bearing rows, `[]` + `note` for evidence-less), zero-carrier entries unchanged; projection built with ZERO tracker reads (ledger-only posture of `build.ts` L872–878 / `apply.ts` L2830–2832 preserved, C18.1.1); decomposition arithmetic unchanged

### Implementation for User Story 3

- [ ] T032 [US3] Capture multi-carrier structured evidence at the multi-carrier terminal leg in `src/engine/apply.ts` (`dispatchCreateAttempt` L1252–1402) reusing the evidence-assembly helpers in `src/engine/reambiguity.ts` (~L370–392 pattern): write the additive `containment` block (`class: "multi-carrier"`, `carriers` from the same observed candidate set, stable-sorted by `issueKey`, `planRef`/`containedAt`/`containedRunId` as 029 does); re-containment appends FRESH trail snapshots via the existing snapshot discipline (C17.1); zero-carrier writes untouched
- [ ] T033 [US3] Add the multi-carrier branch to `evaluateUncontainment` in `src/engine/containment.ts`: evidence-change ⇔ the row's CURRENT derived presented title (EXACT normalized equality under the active preset — no similarity) matches NONE of the newest snapshot's `carriers[].title` values (C17.3.1); pending-release pairing reused verbatim; release wins when both hold (C17.3.2); newest-snapshot class accessors exported for eligibility checks; evaluator stays PURE — no tracker access, no clock, gated-apply-only (C17.3.3)
- [ ] T034 [US3] Widen the ledger writers in `src/state/intent.ts`: generalize `uncontainCreateIntent` (~L375–394) preconditions to the newest snapshot (present; multi-carrier ⇒ `carriers` non-empty; valid same-run trigger proof) — legacy evidence-less rows can NEVER satisfy them (C17.2.2, C17.6.3); add `appendReclassificationRecord(store, intentId, evidence, runId)` — terminal-safe, idempotency-keyed `${intentId}|${runId}`, ONE atomic read-modify-write (C17.5.1); `appendReleaseRecord`/`appendRetryCycleOutcome`/`release-consumed` pairing REUSED unchanged for multi-carrier rows; `TERMINAL_RESOLUTIONS` and existing guards byte-UNCHANGED
- [ ] T035 [US3] Implement `multiCarrierRetryPipeline` in `src/engine/apply.ts` (sibling of `reResolvableCreatePipeline`; working name per research D7): re-runs carrier resolution on the existing bounded ladder (≤1 alternate-channel attempt per row per run via `ReAmbiguityRunState.channelSpent`) and owns NO dispatch call — it can issue zero `issueCreate` requests structurally (C17.4.1); exhaustive outcomes: exactly one carrier → adopt & land (`carrier-adopted` reconciliation mode, trail `retry-cycle-landed`); multiple → trail `retry-cycle-recontained` with fresh snapshot; all recorded carriers PROVEN absent (identity-ladder absence proofs) → `appendReclassificationRecord` (C17.4.2/C17.5); wire the trigger check immediately BEFORE the frozen short-circuit for multi-carrier rows — absent a trigger, the row behaves exactly as 0.13.0 (zero tracker reads, clause persists); one trigger ⇒ one cycle, never self-renewing (C17.4.4)
- [ ] T036 [US3] Widen the operator surface: in `src/engine/release.ts` accept evidence-bearing multi-carrier rows (class check via newest snapshot) with the SAME durability/identity-keying/one-cycle semantics (C17.2.3); in `src/cli/commands/intent-release.ts` extend precondition diagnostics (evidence-less rows and legacy classes refused with clean existing-code errors, resolved `intentId` + release key printed); programmatic `SyncEngine.releaseContainedIntent` signature unchanged; NO MCP mutating tool added (Principle V posture)
- [ ] T037 [US3] Extend the report in `src/engine/report.ts` (`ContainmentEntry` L318–332, human section): additive-optional `carriers: [{ issueKey, title }]` emitted from the newest snapshot (zero tracker reads); `remediation: ["source-title-fix", "intent-release"]` for evidence-bearing multi-carrier rows, `[]` + `note: "legacy-contained"` otherwise (C18.1); the "Contained — remediation required" clause for multi-carrier entries names BOTH+ carriers (key + title) and both exits with the rename guidance (C18.2.1); re-contained rows name the CURRENT carriers; `byClass`/`count`/decomposition semantics unchanged (C18.1.3); converged runs byte-identical (absent-when-empty)
- [ ] T038 [US3] Add CI condition (e) `"contained-multi-carrier"` in `src/ci/evaluate.ts` (joins the stable order after (d); evaluated PURELY from `containments.byClass["multi-carrier"]` vs threshold) + settings in `src/ci/settings.ts` (`fail-on-contained-multi` default TRUE, `contained-multi-threshold` default 0, flags/env per the T030 names, deep-merge precedence, zero organization literals) + flag registration in `src/ci/main.ts` + additive `action.yml` inputs (029 precedent form); condition (d) code path and payload semantics byte-stable (C18.3)

**Checkpoint**: All three stories functional — multi-carrier rows are loud, nameable, and closable by rename or release; nothing ever guesses; legacy rows stay honest-but-frozen

---

## Phase 6: Polish & Cross-Cutting Concerns

**Purpose**: Additive-only enforcement, determinism properties, documentation duty, and the full quickstart validation

- [ ] T039 [P] Write the failing additivity contract test in `tests/contract/report-030-additivity.test.ts` (C18.4.1, quickstart Scenario 5, SC-006): every pre-030 field of `report.json` byte-identical vs retained 0.13.0 fixtures for equivalent scenarios; fully converged runs byte-identical; unknown-field tolerance (pre-030 consumer round-trips post-030 reports); fixture governance via an `UPDATE_030_FIXTURES` env flag mirroring `UPDATE_029_FIXTURES`
- [ ] T040 [P] Extend `tests/property/uncontainment-determinism.test.ts` with the multi-carrier branch: same row + plan bytes ⇒ same decision (permutation-invariant `carriers` ordering, clock-invariant, C17.6.1); identical inputs/durable state ⇒ byte-identical reports including carrier order and clause text (C18.4.2)
- [ ] T041 [P] Documentation updates in `docs/` (FR-017, documentation duty — same change): run-report schema notes (`carriers`, remediation posture, condition (e)); intents-ledger lifecycle vocabulary (what un-contains a multi-carrier row, the `reclassified-zero-carrier` transition, what NEVER lifts an evidence-less row); `intent-release` operator procedure widened (what a multi-carrier release can and cannot do — never creates); title-matching identity-part rule + `plain` escape hatch; CI condition (e) note; exit-code table note (codes UNCHANGED)
- [ ] T042 [P] Record the governance trail: `docs/contract-amendments.md` dated 2026-12-04 entries — (1) C12 narrowing: "multi-carrier stays permanently frozen" amended solely for rows whose newest snapshot stores non-empty `carriers[]` (writer/release preconditions evaluate newest-snapshot class); (2) 006/026 title-channel amended by the C15 feature-identity gate (signals unchanged, gate composes before them, `normalizeTitle` byte-unchanged); (3) additive report/CI/CLI/trail-surface registrations incl. frozen-surface snapshot update via `UPDATE_FROZEN_SNAPSHOT=1 npm run test:contract`; plus a `CHANGELOG.md` entry positioned as a remediation follow-up to 0.13.0 that changes no honesty semantics
- [ ] T043 Run the full quickstart.md validation: all tiers green (`unit`/`contract`/`integration`/`e2e`/`property`), the five scenarios' expected assertions hold, zero real tracker requests, no new exit code anywhere (exit 9 while any containment persists), `kind` enum unchanged, CI (a)–(d) decisions unchanged on existing lanes, feature-025-through-029 suites remain green (FR-018)

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: No dependencies — start immediately
- **Foundational (Phase 2)**: Depends on Setup — BLOCKS all user stories (shared `run-records.ts` shapes; T004 test depends on T003 types)
- **User Stories (Phases 3–5)**: All depend on Foundational completion
- **Polish (Phase 6)**: Depends on all delivered stories (T039 needs all report shapes final; T042 records every amendment landed)

### User Story Dependencies

- **US1 (P1, MVP)**: After Foundational. No dependency on US2/US3 — the gate + anchor posture ship alone (T012 routes blocked tasks through the ORDINARY create path; US2 later tightens that path)
- **US2 (P2)**: After Foundational. Independent of US1 (gate lives in the dispatch lane, not scoring); its multi-carrier containment re-routing uses the existing count-based terminal write until US3 lands structured evidence (T019 note)
- **US3 (P3)**: After Foundational. Independent of US1/US2 for its own tests (multi-carrier rows seeded via existing durable writers / seeded tracker issues); US1+US2 simply produce FEWER new multi-carrier rows once shipped — never required for US3 correctness

### Within Each User Story

- Tests MUST be written and FAIL (red) before their implementation
- Types/writers before pipelines; evaluator before wiring; engine before CLI/report/CI
- Story complete + green before moving to the next priority (or hand off per parallel strategy)

### Parallel Opportunities

- T002/T004 [P] parallel within Foundational (T003 types land between them; T004 runs after T003)
- All story test tasks marked [P] are parallel (distinct files)
- After Foundational, US1/US2/US3 touch disjoint files (scoring/classify vs dispatch gate vs containment/release/report-CI) — three-way parallel possible; the only shared files are `src/engine/apply.ts` (US2 T019 vs US3 T032/T035) and `src/engine/report.ts` (US1 T011-adjacent attrs vs US3 T037) — sequence those pairs within the file when staffing a single thread

---

## Parallel Example: User Story 3

```bash
# Launch all US3 red-first tests together (distinct files):
Task: "containment-trigger-multicarrier.test.ts (T021)"
Task: "intent-uncontain-multicarrier.test.ts (T022)"
Task: "intent-reclassify-zero-carrier.test.ts (T023)"
Task: "containment-evidence-capture.test.ts extension (T024)"
Task: "multi-carrier-escalation.test.ts (T025)"
Task: "multi-carrier-evidence-change.test.ts (T026)"
Task: "multi-carrier-release-no-create.test.ts (T027)"
Task: "multi-carrier-reclass-zero.test.ts (T028)"
Task: "legacy-count-only-contained.test.ts (T029)"
Task: "ci-contained-multi-condition.test.ts (T030)"
Task: "containment-projection.test.ts extension (T031)"

# Then implementation order: T032 (evidence capture) → T033 (evaluator) → T034 (writers)
#   → T035 (retry pipeline) → { T036 (release surface) ∥ T037 (report) ∥ T038 (CI) }
```

---

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Complete Phase 1: Setup (baseline green)
2. Complete Phase 2: Foundational (ledger shapes)
3. Complete Phase 3: US1 (gate + anchor posture + twin/near-pair lanes green)
4. **STOP and VALIDATE**: quickstart Scenarios 1–2 pass; fleet collision lanes stop cross-matching; report shows zero title diffs
5. Ship — Defect 1 stops corrupting pairings immediately

### Incremental Delivery

1. Setup + Foundational → shared shapes land additively (zero behavior change)
2. US1 → match honesty (MVP!) — fewer wrong pairs, fewer NEW duplicates
3. US2 → carrier-uniqueness gate — duplicates structurally impossible on engine paths
4. US3 → multi-carrier exits — the frozen-lane death spiral ends (rename, release, reclassify)
5. Polish → byte-identity proof, docs, amendment trail, changelog

### Parallel Team Strategy

With multiple developers: Phases 1–2 together; then Developer A: US1 (matching/classify), Developer B: US2 (dispatch gate/apply legs), Developer C: US3 (containment/state/report/CI) — sequence `apply.ts` (T019 before T032/T035) and `report.ts` (T037 last) when file conflicts are a concern.

---

## Notes

- [P] tasks = different files, no dependencies
- Red-first is mandatory (Principle VI): every T-task named "failing" must be observed failing on the baseline before its implementation task lands
- Verbatim constraints pinned in task text: `carriers` non-empty ⇔ `class === "multi-carrier"` (V1); stable-sort by `issueKey`; `reclassified-zero-carrier` is append-only, row body never rewritten (V4); top-level `containment` never re-pointed (V3); `normalizeTitle`, weights/bands, `TERMINAL_RESOLUTIONS`, `exitCodeForError`, `kind` enum byte-UNCHANGED; condition (d) byte-stable
- Commit after each task or logical group; stop at any checkpoint to validate a story independently
