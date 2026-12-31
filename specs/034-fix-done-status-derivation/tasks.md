# Tasks: Fix Done-Status Derivation for Marked-Complete Tasks and Checkmark-Free Titles (incl. the 2026-12-31 status-line amendments 1–3)

**Input**: Design documents from `specs/034-fix-done-status-derivation/`

**Prerequisites**: [plan.md](./plan.md), [spec.md](./spec.md), [research.md](./research.md), [data-model.md](./data-model.md), [contracts/](./contracts/), [quickstart.md](./quickstart.md)

**Tests**: INCLUDED — required by Constitution VI (NON-NEGOTIABLE test-first): every acceptance scenario in spec.md (US1 1–12, US2 1–4, US3 1–4, US4 1–10) is pinned by at least one named automated test; write each story's tests first and confirm they fail before implementing. All tests hermetic over the injected fake `Linear_Port` (helpers: `tests/helpers/engine-harness.ts`, `tests/helpers/tracker-harness.ts`); zero real Linear calls.

**Organization**: US1 = P1 marked-complete + six-class status placement under DEFAULT configuration 🎯 MVP-half 1; US4 = P1 fully configurable status mapping (any framework vocabulary, any state set) 🎯 MVP-half 2 — together they close Amendment 3; US2 = P2 checkmark-free titles (new + renamed); US3 = P3 stability, honesty, gating. Contracts mapping: `completion-derivation.md` C1/C2/C3 → Foundational + US1; `derived-completion-state-ops.md` C1–C4 → US1 (default resolution) + US4 (configurable resolution) + US3 (labels/journal/gating); `title-marker-presentation.md` → US2. Amendment records: research.md R10 (override) / R11 (three-way, superseded) / **R12 (six classes + configurable mapping)**.

**File-conflict warning**: `src/engine/build.ts` is touched by T014 (US1), T026 (US2), T029 (US3); `src/engine/apply.ts` by T015/T016 (US1), T021 (US4), T026 (US2), T030 (US3); `src/engine/completion.ts` by T014 (US1) then T020 (US4) — tasks in these files are strictly sequential, NEVER `[P]` across stories.

## Phase 1: Setup

**Purpose**: Worktree + verified baseline

- [X] T001 Create and check out branch `034-fix-done-status-derivation` from `main` (repo root; skip if the worktree is already on it)
- [X] T002 Run `npm test` and confirm a fully green baseline; record the defect signatures as the starting pins: no `statusValue`-bearing task derives status (`src/engine/classify.ts:269` reads only `task.checked`), completion resolves only the two existing arms, and no `✅` or `Status:` grammar exists anywhere in `src/`

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Additive types + the new configuration SURFACE (schema/defaults/merge only — zero resolution behavior yet). **CRITICAL**: blocks all user stories (their tests reference these).

- [X] T003 Add the additive fields to the frozen shapes — `src/domain/task.ts`: per data-model.md §2 verbatim `completionSignal?: "marker" | "criteria"` (heading kind content signal), `statusValue?: string` ("the NORMALIZED value of the task's first recognized status line … A fact recorded by parsing, NOT a decision"), `statusDefaultClass?: "done" | "started" | "review" | "todo" | "backlog" | "canceled"`; `src/domain/checkpoint.ts`: per data-model.md §4 verbatim `completionState?: string` — "the last-synced resolved target **workflow-state NAME** — necessary because ANY of the six classes (and any configuration change to the mapping) must be drift-detectable (FR-017a)". Add the A-034-0 doc-comments; confirm `taskStableSeed` untouched; `npm run typecheck` clean
- [X] T004 Implement the `statusMapping` configuration surface — per data-model.md §1/§8 and completion-derivation.md C4.4: `src/config/schema.ts` per-team `statusMapping` (`states`: six-vocabulary class keys → non-empty state NAME; `words`: normalized value → class key OR bare state name; strict load-time validation naming every offending key), `src/config/defaults.ts` platform defaults (class targets: `done`/`started`/`todo`/`backlog` aligned to the existing `workflowStates` identity fields — "single source of truth — no duplicate identities" — plus `review` → "In Review" and `canceled` → "Canceled"; export the six-class default wordlist constants per completion-derivation.md C3.3), `src/config/load.ts` deep-merge through the existing per-team chain (FR-019 partial config keeps defaults). Write `tests/unit/config-status-mapping.test.ts` FIRST: strict validation rejections, partial deep-merge per class and per word entry, defaults resolve to the four existing identities for the aligned classes

**Checkpoint**: Types compile repo-wide; behavior unchanged (`npm test` still green — nothing reads the new fields/config yet).

---

## Phase 3: User Story 1 — Marked-complete tasks land in Done; status lines place all six classes under default configuration (Priority: P1) 🎯 MVP half 1

**Goal**: Header-style tasks completed by trailing `✅`, all-checked folded criteria, or a recognized complete status line create directly into the configured done state — a status line overriding EVERY other mechanism and placing all six classes through the DEFAULT vocabulary/mapping; every target pair drifts across runs; stranded Backlog issues recover on the next apply.

**Independent Test**: Spec-kit-legacy + status-lines fixtures on a clean fake-port team with NO statusMapping config: complete tasks (marker, criteria, done-class status line) land Done — including a done-class status line over ALL-unchecked criteria; started/review/todo/backlog/canceled status lines land their default Linear-name states even over checked boxes/markers/checked criteria; six-way flips (incl. direct Backlog → In Progress) move in one apply; checkbox-style fixtures without status lines byte-identical (spec US1 Independent Test + scenarios 1–12).

### Tests for User Story 1 ⚠️ (write FIRST, confirm RED)

- [ ] T005 [P] [US1] Author the primary fixture under `tests/fixtures/034-completion/spec-kit-legacy/` per quickstart.md "Scenario fixtures" 1: `specs/001-legacy/tasks.md` with sibling `spec.md` + `plan.md` (spec-kit adapter detection), heading tasks `T001` (trailing ` ✅`, no criteria), `T002` (two folded `- [x]` criteria, no marker), `T003` (one unchecked criterion), `T004` (bare), plus decoys: fenced code block containing `- [x]`, title with mid-string `✅`, checklist task `- [x] T005 … ✅` (own box wins, marker stays, no status line), and `### T006: Done twice ✅` whose every criterion is ALSO checked (precedence ⇒ marker)
- [ ] T006 [P] [US1] Author the attribution fixture under `tests/fixtures/034-completion/capped-depth/` per quickstart.md "Scenario fixtures" 2: the same heading/criteria layout used with `maxTaskIssueDepth: 2` (criteria survive as child tasks — parent completes only via its marker/status), including a folded depth-3 grandchild line under a surviving depth-2 child to pin nearest-surviving-ancestor attribution
- [ ] T007 [P] [US1] Author the amendment fixture `tests/fixtures/034-completion/status-lines/tasks.md` per quickstart.md "Scenario fixtures" 3 — every listed case present: `- Status: ✅ Complete` over all-unchecked criteria; `**Status**: Done` bold-label; `- **Status:** 🔄 In Progress` AND `Blocked` AND `WIP` over a checklist task's CHECKED own box and over a `### …✅` heading with all-checked criteria (all → started class); `Status: In Review` / `Under Review` over contradicting signals (→ review class); `- Status: To Do` (→ todo class); `- Status: Pending` and `Not Started` under marker + fully checked criteria (→ backlog class); `- Status: Cancelled` under the same (→ canceled class); `Status: Deployed` (no default class); two status lines in one body (first decides); fenced `Status: ✅ Complete` decoy; status line inside a child task's region; status line inside a work-package document (must stay content)
- [ ] T008 [P] [US1] Write marker-grammar unit tests in `tests/unit/parsing-completion-marker.test.ts` covering contracts/completion-derivation.md C1 — fires per C1.1: "`Task.title` matches `/[ \t]✅$/u` — a SINGLE trailing U+2705 preceded by whitespace"; every non-firing form verbatim from C1.2: "variant glyphs (`✔`, `✔️`, `✓`, `☑`), a mid-title or leading `✅`, a title of exactly `✅` (no separating whitespace), and a second trailing marker (`T001: a ✅ ✅` fires ONCE, consuming the last token; the first `✅` stays title text)"; C1.3 checklist/document inertness; C1.4 the marker is RECORDED even when a status line will outrank it
- [ ] T009 [P] [US1] Write criteria-conjunction unit tests in `tests/unit/parsing-completion-criteria.test.ts` covering contracts/completion-derivation.md C2 — verbatim rules: C2.1 "let `S` be the set of checkbox lines … whose owning draft was folded into `t` by the depth cap … `|S| ≥ 1` and every line in `S` is checked"; C2.2 one unchecked ⇒ silent (marker still applies); C2.3 "`|S| = 0` — Then NO signal: an absent/empty criteria list is 'no criteria', never vacuous 'all checked'"; C2.4 surviving children excluded (default cap 1 ⇒ criteria ARE in `S`; cap 2 ⇒ they are not) using the T006 fixture; C2.5 summary-section/rollup/placeholder exclusions and the heading's own line outside `S`; plus data-model §7 structural-container non-completion
- [ ] T010 [P] [US1] Write status-line unit tests in `tests/unit/parsing-completion-statusline.test.ts` covering contracts/completion-derivation.md C3 — C3.1 grammar table (bullet/bold-label/bold-colon variants, case-insensitive `Status:` at line start, "Some note about status: fine" rejected, fence interiors excluded, "Only the FIRST status line in `B` (file order) is considered", child-region lines excluded via innermost-owner attribution); C3.2 normalization table (emoji/emphasis-stripped, punctuation-trimmed, case-folded `statusValue`); C3.3 default-class table — every word of all six classes ("done — value contains U+2705, OR word ∈ {complete, completed, done}; started — {in progress, in-progress, wip, blocked}; review — {in review, review, under review}; todo — {todo, to do}; backlog — {pending, not started, backlog}; canceled — {cancelled, canceled, failed}"), emoji-only `✅`, `Done ✅`, `In Progress` with emoji, and a value with NO default class (`statusValue` present, `statusDefaultClass` absent); C3.5 document-kind inertness; C4.3 parsing independence — "Parsing NEVER reads status-mapping configuration"
- [ ] T011 [P] [US1] Write the engine state-operation integration suite `tests/integration/derived-completion-state.test.ts` (fake port, team WITHOUT `statusMapping` config) pinning contracts/derived-completion-state-ops.md + spec US1 scenarios 1–12 under DEFAULTS: creates land their class's default state directly (US1-1/2/3/7 — done; US1-8 started "In Progress"; US1-9 review "In Review"; US1-10 "To Do" / Backlog / "Canceled" — each over contradicting box/marker/criteria); stranded recovery in ONE apply (US1-4); re-open and ALL six-way target pairs between applies via resolved-name drift (US1-12); legacy checkpoint read (`completionState` absent ⇒ derived from `checked` through current config) converges; own-checkbox-no-status-line fixture state/bytes identical (US1-6); `Deployed` ⇒ other mechanisms decide + `status-line-unrecognized` on the plan row even in a no-change cell (US1-11); unresolvable configured state name ⇒ `validation:completion-state` + `decision:"conflict"` + FAIL assertion, "never a silent fallback" (C2.3); mapping-off parity deferred to T027

### Implementation for User Story 1

- [ ] T012 [US1] Implement the pure derivation in `src/parsing/completion.ts`: export the single grammar constants used by BOTH the C1 signal and (via import) `src/titles/decorate.ts` — "one grammar, no drift seam" (title-marker-presentation.md C1.2) — the C1 marker test, the C2 folded-criteria conjunction with nearest-surviving-ancestor attribution, and the C3 status-line recognizer: body-region grammar, first-line-wins, value normalization, DEFAULT six-class wordlist import from `src/config/defaults.ts` constants (record `statusValue` + optional `statusDefaultClass` — "records FACTS only", zero config reads); pure: zero I/O/clock/tracker input
- [ ] T013 [US1] Wire the derivation in `src/parsing/taskfile.ts` AFTER 020 depth folding so it sees surviving drafts, the folded-exclusion set, and body regions, set the additive fields per the C5 authority matrix ("`checklist` | C3 status line → own checkbox"; "`heading` | C3 status line → C1 marker → C2 criteria → default class `backlog`"; "`document` | mission lane-event log … none"), and re-export needed symbols from `src/parsing/index.ts`; make T008/T009/T010 green
- [ ] T014 [US1] Implement `resolveCompletionTarget(task, team)` + `effectiveCompletion` in `src/engine/completion.ts` (state-ops C1.1/§C1 of data-model) for the DEFAULT path first: recognized status (`statusDefaultClass` hit) → class → `statusMapping.states` default (existing identities + In Review/Canceled); else `checked`/marker/criteria ⇒ done class; else backlog class; then the existing name→snapshot→id resolution — and switch the plan-side seam `src/engine/build.ts:455-478` to it, keeping labels, validation-conflict posture, and `state-mapping-disabled` branch byte-identical
- [ ] T015 [US1] Switch the remaining seams to resolved targets — exact anchors from research.md: `src/engine/classify.ts:269` — replace the boolean `checkedChanged` comparison with resolved-NAME drift `desiredName !== (checkpoint.completionState ?? (checkpoint.checked === true ? currentDoneName : currentBacklogName))` (legacy read per state-ops C3.2; reason label `checkbox-changed` retained; doc-comment updated), `src/engine/apply.ts:1862` (`resolveCreateStateType`: ANY non-backlog target creates directly in its snapshot-resolved REAL state type, "never a literal, never backlog-then-move" per state-ops C4.1), `src/engine/apply.ts:3027` and `:3490` (update/skip re-checks compare the resolved state)
- [ ] T016 [US1] Switch the checkpoint advance write at `src/engine/apply.ts:3542` per data-model.md §4: write `checked: effectiveCompletion(...)` AND `completionState: <resolved target NAME>` iff the task carries any completion/status fact (`checked !== undefined` or `statusValue !== undefined` or `completionSignal !== undefined`); tasks with no fact continue writing no fields (byte-stable stores) — this makes stable-status a no-op and every class pair drift-detectable (FR-017a); make T011 green

**Checkpoint**: US1 fully functional under default configuration — all six classes create and drift correctly, marker/criteria complete Done, stranded issues recover, re-open works, checkbox-style repos without status lines unchanged. `npm test` green.

---

## Phase 4: User Story 4 — Fully configurable status mapping for any framework and any board (Priority: P1) 🎯 MVP half 2

**Goal**: The `statusMapping.words` vocabulary (shadowing defaults, adding framework words, mapping bare values directly to states) and `statusMapping.states` class retargets (any state name the team defines) drive resolution through the SAME seam; custom workflows, per-team isolation, validation posture, and configuration-change convergence all hold. Together with US1 this closes Amendment 3.

**Independent Test**: Per spec US4: fake team whose snapshot workflow uses six CUSTOM state names + full `statusMapping` config; apply and assert every class lands in the configured state, `Deployed` resolves via word entry with NO unrecognized label, `blocked` shadowing decides, partial config keeps defaults, a missing state name conflicts loudly, two teams stay isolated, a between-applies retarget moves then converges, and the seven-adapter consistency matrix is identical under default AND custom configuration (US4 scenarios 1–10).

### Tests for User Story 4 ⚠️ (write FIRST, confirm RED)

- [ ] T017 [P] [US4] Author the amendment-3 fixture set under `tests/fixtures/034-completion/custom-mapping/` per quickstart.md "Scenario fixtures" 4: the six status-line shapes plus the fake-team configurations — full class→custom-state mapping (`Grooming`/`Actives`/`Waiting Room`/`Blocked`/`Released`/`Won't Do`), word entries (`under review`→review, `blocked`→team bare state, `deployed`→`Released`), the partial-config variant, the second-team variant with a DIFFERENT mapping, and the invalid variant naming a state absent from the snapshot
- [ ] T018 [P] [US4] Write resolution unit tests in `tests/unit/engine-resolve-status-target.test.ts` covering state-ops C1.1/C1.2 and data-model §1 verbatim: config `words` shadowing the default wordlist ("a user entry SHADOWS the default wordlist for the same normalized value"), word→class routing through `states[class]`, word→bare state name (no class), "miss in both ⇒ final-unrecognized" fall-through with the mark, partial-config default completion (deep-merged values from T004), per-team isolation (same task, two configs ⇒ two targets)
- [ ] T019 [P] [US4] Write the configurable-mapping integration suites pinning spec US4 1–10: `tests/integration/status-mapping-configurable.test.ts` (fake port) — all six classes created directly in the team's CUSTOM states (US4-1); framework word recognized via config (US4-2); `Deployed` placed in `Released` with NO `status-line-unrecognized` label and `status-vocabulary:config` visible (US4-3); shadowing decides over the default class (US4-4); partial config keeps platform defaults (US4-5); missing configured state ⇒ conflict + FAIL assertion, other tasks' cells unaffected (US4-6); two teams resolve only through their own config (US4-7); retarget a class between applies ⇒ previously placed issues move once, then zero cells (US4-8, checkpoint-NAME drift); status lines under BOTH heading and checklist task styles resolve identically (US4-9 framework neutrality) — AND `tests/integration/status-mapping-adapter-matrix.test.ts` (Amendment 4, FR-024/SC-008, research R13): the same status-lines fixture detected under ALL SEVEN `FrameworkId` profiles (`bmad | spec-kit | open-spec | kiro | spec-superpower | spec-kitty | generic`, `src/domain/task.ts:8`) under DEFAULT *and* CUSTOM configuration ⇒ byte-identical derived facts, labels, and dispatched operations for equivalent tasks (structural-container adapters included); no adapter's document tasks consult `statusMapping` (US4-10)

### Implementation for User Story 4

- [ ] T020 [US4] Extend `resolveCompletionTarget` in `src/engine/completion.ts` (after T014, same file — sequential) with the CONFIG path per state-ops C1.1: consult `statusMapping.words` (normalized key; class key → that class, bare name → direct target; shadows defaults), then default class, then miss-in-both fall-through; class → `statusMapping.states[class]` else the C1.2 default; emit `status-class:<class>` and `status-vocabulary:config` labels (data-model §5); make T018 green
- [ ] T021 [US4] Validate + resolve EVERY configured name (class overrides and bare word targets) through the live-snapshot path with the unchanged sanitized posture (state-ops C2.3 — `validation:completion-state`, conflict, per-cell isolation; FR-022/US4-6), and confirm the create path (T015's `resolveCreateStateType`) places ANY target directly (C4.1); additionally enforce the Amendment-4 single-path rule — status recognition lives ONLY in `src/parsing/completion.ts` and resolution ONLY in `src/engine/completion.ts` (no adapter-local status grammar anywhere in `src/parsing/adapters*`/adapter code paths — assert by the matrix suite plus a source-level check); make T019 green

**Checkpoint**: US1 + US4 both functional — Amendment 3's full promise holds: any framework vocabulary → any team state set, purely through configuration; unconfigured teams keep the Linear-default behavior. `npm test` green.

---

## Phase 5: User Story 2 — Checkmark-free titles, on new and existing issues (Priority: P2)

**Goal**: Tracker titles never carry the consumed `✅`; already-synced checkmark titles are renamed (in the same cell as the state move); repository bytes keep the marker byte-for-byte.

**Independent Test**: On the US1 fixtures assert zero dispatched titles contain `✅`, titles are byte-identical to source minus the marker and separating whitespace, a stranded marker-title + Backlog issue renames AND moves in one update cell, and post-run fixture files are unchanged on disk (spec US2 scenarios 1–4).

### Tests for User Story 2 ⚠️ (write FIRST, confirm RED)

- [ ] T022 [P] [US2] Write strip-grammar unit tests in `tests/unit/titles-marker-strip.test.ts` covering contracts/title-marker-presentation.md C1 — C1.1 removal is "exactly the marker plus its single separating whitespace, applied ONCE"; C1.3 "criteria-complete tasks with no trailing marker, all checklist tasks, and all document tasks pass through byte-identically"; C1.5 mid-title preservation verbatim: "`T009: ✅ is not a valid prefix here` is returned unchanged"; C1.6 idempotence `strip(strip(x)) === strip(x)`; PLUS the data-model §3 amendment rule: even a `started`/`review`/`canceled` status-class heading task presents a marker-free title ("the state comes from the status line, the clean title from the grammar")
- [ ] T023 [P] [US2] Write `tests/integration/derived-title-rename.test.ts` (fake port) pinning US2 scenarios 1–4 + C2: bootstrap creates dispatch a marker-free title AND their class's mapped state from birth (no follow-up rename cell); a pre-fix-shaped checkpoint (title with `✅`, Backlog) yields exactly ONE update cell with `changedFields` containing BOTH `"title"` and `"state"` (C2.4 "a state move never drops the title channel"); a second apply is zero cells; matching non-regression per C4: the rename flows through the SAME durable-identity pair — no duplicate issue created

### Implementation for User Story 2

- [ ] T024 [US2] Implement `stripConsumedMarker(title, task)` in `src/titles/decorate.ts` (byte-exact sibling of `applyTitlePreset`/`parseFeatureDecoration`), importing the marker grammar constant from `src/parsing/completion.ts` (single source); predicate per C1.1: fires iff `task.kind === "heading"` and the title ends with the trailing-marker token — independent of any status class (data-model §3); make T022 green
- [ ] T025 [US2] Introduce the single derived-presentation seam `derivedPresentationTitle(rawBaseTitle, task, adapter, config)` in `src/engine/derived-title.ts` composing, in order per title-marker-presentation.md C1: `adapterDerivedTitle` THEN `stripConsumedMarker`; keep `rawBaseTitle` (the render span) untouched
- [ ] T026 [US2] Rewire BOTH lanes to the new seam (SC-005 byte-equality): `src/engine/build.ts` presentation composition and `src/engine/apply.ts` Unit build (~lines 720-736) INCLUDING the 031 rollup re-composition block — per C1.4 the rollup qualifier appends AFTER the strip (`## Tasks ✅` + qualifier presents `Tasks (N tasks)`); verify C3: `landAssignedTaskLine` still renders `rawBaseTitle`; make T023 green

**Checkpoint**: US1 + US4 + US2 all functional; marked-complete issues show clean titles, sources keep markers, one-cell rename+move verified.

---

## Phase 6: User Story 3 — Stable, honest, gated convergence (Priority: P3)

**Goal**: Re-runs converge to zero cells, reports/plan rows show the derived moves and renames with signal/class labels (incl. `status-line-unrecognized`), state-mapping switches fully gate the new mutations across all classes and custom mappings, and completion stays strictly spec→tracker.

**Independent Test**: Apply the fixtures to convergence then plan/apply twice more: zero state/title operations, byte-identical task files; report lists prior moves/renames with `completion-derived:*` and `status-class:*`; mapping-off run mutates zero states while titles still sync (spec US3 scenarios 1–4).

### Tests for User Story 3 ⚠️ (write FIRST, confirm RED)

- [ ] T027 [P] [US3] Write `tests/integration/derived-completion-reporting.test.ts` (fake port) pinning spec US3 1–4 + state-ops C2.5/C4: unchanged re-run ⇒ zero state/title cells (C4) including status-driven cells (stable task + stable config ⇒ equal resolved names); mapping off globally (`stateMappingEnabled: false`) AND per-team (`workflowStates.mappingEnabled: false`) ⇒ `state-mapping-disabled` label, "zero state mutations" across ALL classes and custom mappings (FR-023) with title/description channels unchanged; live board edit ⇒ `state-type-drift` observability only, "no state is ever written back into the task file" (file bytes asserted identical); a class flip between runs moves the issue and the NEXT run converges (US1-12 stability)
- [ ] T028 [P] [US3] Write `tests/e2e/cli-derived-completion.test.ts` (CLI surface over the fake port): plan/report JSON rows carry `completion-derived:status|marker|criteria`, `status-class:<class>`, `status-vocabulary:config`, and `status-line-unrecognized` where applicable, and the run verdict/report lists state moves (naming the target state) and renames — "visible in plan rows and post-apply reporting, never silent" (FR-013)

### Implementation for User Story 3

- [ ] T029 [US3] Emit the additive machine labels in `src/engine/build.ts` per data-model.md §5: `completion-derived:status|marker|criteria` naming the deciding signal on every cell where a completion/status fact participates (create carrier, update state move, and the idempotent no-change confirmation), alongside the existing `completion:state-name:*`/`completion:state-id:*` labels (whose values now vary across all mapped states), PLUS `status-class:<class>` on status-driven cells and `status-line-unrecognized` on any cell whose status line missed BOTH vocabularies — "even when the cell is otherwise a no-change — observability without any status decision of its own" (state-ops C4.4); taxonomy entries `checkbox-changed` and `state-mapping-disabled` unchanged; make T027 green
- [ ] T030 [US3] Journal/report wording at `src/engine/apply.ts:3248`: status-driven cells read `status moved to <state> (class <class>)`, derived-completion cells `completion changed to done (derived: marker|criteria)`, pure-checkbox cells keep today's wording (data-model §5); history event kind stays `"checkbox-changed"` (research R7 — no new `SyncHistoryEventKind`); make T028 green

**Checkpoint**: All four stories independently verified; SC-004 (three consecutive no-op runs) demonstrated; SC-006/SC-007 status-mapping criteria demonstrated.

---

## Phase 7: Polish & Cross-Cutting Concerns

- [ ] T031 [P] Record amendment **A-034-0** in `docs/contract-amendments.md` (dated row: `domain · Task.completionSignal? + Task.statusValue? + Task.statusDefaultClass? + Checkpoint.completionState? · A-034-0`) and mirror the additive fields in `specs/002-core-domain-contracts/contracts/task-model.md` and the checkpoint-shape mirror as inline amendment comments (follow the existing A-023-0 comment style)
- [ ] T032 [P] Documentation duty: `docs/parsing.md` completion-signals section (status-line grammar + normalization + default six-class wordlist, marker grammar, criteria conjunction, authority matrix); `docs/configuration.md` **statusMapping section** (class→state table, vocabulary entries, shadowing rule, defaults table, per-team scoping, gating — the Amendment-3 surface); `docs/routing-and-titles.md` checkmark-free-presentation section (raw-vs-presented, repository bytes immutable); `docs/engine.md` resolution-seam + convergence description and the adapter-consistency contract (FR-024: one recognizer, one resolver, `frameworkId` never an input, the seven-profile matrix, document-task lane-authority exemption)
- [ ] T033 [P] Property test `tests/property/marker-round-trip.test.ts`: for every fixture containing markers/folded criteria/status lines, `parse → render(parse) → parse` reproduces identical file bytes, `Task.title`, and ALL additive fields (title-marker-presentation.md C3.3 "the only bytes that ever change on the task line remain the `[KEY-N]` span and (for checklist kinds) the checkbox state byte"; completion-derivation.md C4.2 round-trip; parsing config-independence)
- [ ] T034 SC-005 regression audit over `tests/unit/`, `tests/integration/`, `tests/e2e/`, `tests/contract/` and `tests/property/`: run `npm test` (all tiers, coverage threshold) confirming every pre-034 checklist-style fixture WITHOUT a status line's plan/report bytes and dispatch payloads are unchanged, and `npm run lint` + `npm run typecheck` clean
- [ ] T035 Execute `specs/034-fix-done-status-derivation/quickstart.md` end-to-end (incl. the six-class and custom-mapping rows) and tick its Done-definition checklist

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: none — start immediately
- **Foundational (Phase 2)**: T003 → T004; BLOCKS all user stories (their tests import the new fields/config)
- **US1 (Phase 3)**: tests T005–T011 first (RED), then T012 → T013 → T014 → T015 → T016 (T015/T016 touch `src/engine/apply.ts`, T014 touches `build.ts` — sequential)
- **US4 (Phase 4)**: depends on US1's seam (T014) and Foundational's config (T004); tests T017–T019 first (RED), then T020 (`completion.ts` after T014) → T021 (`apply.ts` after T015/T016)
- **US2 (Phase 5)**: T024 depends on T012 (grammar constant); T026 depends on US1's T014 (same-file `build.ts`) — otherwise independent; tests T022/T023 first
- **US3 (Phase 6)**: depends on US1 + US4 (all cell kinds exist) and US2 (rename exists); tests T027/T028 first; T029 touches `build.ts` after T026, T030 touches `apply.ts` after T021/T026
- **Polish (Phase 7)**: after all delivered stories; T031–T033 parallel

### User Story Dependencies

- **US1 (P1)**: after Foundational — delivers correct six-class placement under DEFAULTS (MVP half 1); unconfigured teams are fully fixed by US1 alone
- **US4 (P1)**: after US1's seam exists — delivers the configurable layer (MVP half 2); Amendment 3 is not closed until both land
- **US2 (P2)**: needs only T012's grammar for the strip; its one-cell rename assertion gains full force once US1's state moves exist
- **US3 (P3)**: label/journal/gating assertions layered on US1+US2+US4 behavior

### Within Each User Story

- Tests written and RED before implementation (Constitution VI)
- Parsing (facts) → config surface → engine resolution → integration GREEN
- Same-file engine tasks strictly sequential (see file-conflict warning)

### Parallel Opportunities

- T001/T002 sequential; within Phase 2, T004 follows T003
- Tests for US1: T005–T011 are seven different files — all `[P]`
- US4 tests T017/T018/T019 `[P]`; US2 tests T022/T023 `[P]`; US3 tests T027/T028 `[P]`; Polish T031/T032/T033 `[P]`
- With multiple developers after US1: one takes US4 (config path, `completion.ts`/`apply.ts` tail) while another takes US2's pure pieces (T022–T024, different files)

---

## Parallel Example: User Story 1

```bash
# Tests for US1 together (all seven files, RED):
Task: "Author spec-kit-legacy fixture in tests/fixtures/034-completion/spec-kit-legacy/"
Task: "Author capped-depth fixture in tests/fixtures/034-completion/capped-depth/"
Task: "Author six-class status-lines fixture in tests/fixtures/034-completion/status-lines/tasks.md"
Task: "Marker-grammar unit tests in tests/unit/parsing-completion-marker.test.ts"
Task: "Criteria-conjunction unit tests in tests/unit/parsing-completion-criteria.test.ts"
Task: "Status-line grammar/normalization/default-class unit tests in tests/unit/parsing-completion-statusline.test.ts"
Task: "Default-resolution state-operation integration suite in tests/integration/derived-completion-state.test.ts"

# Then sequential implementation: T012 → T013 → T014 → T015 → T016
```

---

## Implementation Strategy

### MVP First (US1 + US4 — Amendment 3's full promise)

1. Complete Phase 1: Setup
2. Complete Phase 2: Foundational (T003 → T004)
3. Complete Phase 3: US1 (tests RED → parsing facts → default resolution → seams → GREEN)
4. Complete Phase 4: US4 (custom-mapping tests RED → config resolution + validation → GREEN)
5. **STOP and VALIDATE**: spec US1 scenarios 1–12 + US4 scenarios 1–10 green; all reported defects fixed (Backlog-stranded marked-complete issues, ignored status lines, started/review/todo/canceled work sitting in Backlog) AND the mapping proven configurable end-to-end on a custom board
6. Ship — statuses fully correct; only the cosmetic title remains

### Incremental Delivery

1. Setup + Foundational → shared fields + config surface in place, zero behavior change
2. US1 → six-class statuses correct under defaults incl. total override, recovery, six-way drift (MVP half 1 — the defect fix for unconfigured teams)
3. US4 → configurable vocabulary + class→state mapping, custom boards, convergence on reconfiguration (MVP half 2 — Amendment 3 closed)
4. US2 → checkmark-free titles + same-run renames, sources byte-untouched
5. US3 → labels/journal honesty incl. `status-class:*`/`status-line-unrecognized`, gating assertions, three-run idempotency
6. Polish → amendment record, docs mirrors (incl. `docs/configuration.md`), property round-trip, SC-005 fleet audit, quickstart

### Parallel Team Strategy

1. Pair completes Setup + Foundational
2. Then: Developer A — US1 parsing+engine (T012–T016); Developer B — fixtures/tests authoring (T005–T011, T017–T019, T023, T027–T028); after US1: Developer A → US4 (T020–T021), Developer B/C → US2 (T022–T026)
3. `build.ts`/`apply.ts`/`completion.ts` tasks serialize by owner order: US1 → US4 → US2 → US3

---

## Notes

- [P] tasks = different files, no dependencies; the three hot files (`build.ts`, `apply.ts`, `engine/completion.ts`) never run in parallel
- Every task cites its contract rule (C-numbers) so implementation needs no extra context beyond `specs/034-fix-done-status-derivation/`
- Config: exactly ONE new surface (`statusMapping`, fully defaulted — research R12); the four aligned classes default to the EXISTING `workflowStates` identities — do not create duplicate identity keys. No port changes, no history-event kinds, no migrations (research R5/R6/R7/R9/R10/R11/R12): resist scope creep — `Failed` defaults to canceled, richer tracker state-type routing stays out
- Parsing must NOT read `statusMapping` (purity + config-independence — completion-derivation.md C4.3); only `resolveCompletionTarget` reads config
- Commit after each task or logical group; stop at any checkpoint to validate the story independently
- Coverage threshold, lint, and typecheck are merge-blocking (constitution: Development Workflow) — T034 gates the branch
