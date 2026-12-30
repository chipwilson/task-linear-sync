# Tasks: Node.js Runtime Support Floor Moves from 20 to 22

**Input**: Design documents from `specs/033-node-22-runtime-floor/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/runtime-support-policy.md, quickstart.md

**Tests**: INCLUDED — constitution Principle VI (NON-NEGOTIABLE) requires every acceptance criterion
enforced by at least one automated test. Contract tests are static file checks (deterministic,
hermetic). Write each story's tests BEFORE its implementation and watch them fail.

**Branch**: `033-node-22-runtime-floor` — all work commits here. RC-nnn references are
[contracts/runtime-support-policy.md](contracts/runtime-support-policy.md).

## Format: `[ID] [P?] [Story] Description`

- **[P]**: parallelizable (different files, no incomplete dependency)
- **[Story]**: US1–US4 map to spec.md user stories

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Baseline before any edit

- [X] T001 Confirm baseline is green before edits: on Node 22.x run `npm ci && npm run lint && npm run build && npm run typecheck && npm test` at repo root; record any pre-existing failure (must be none — main is broken only by the deprecated Node 20 runner leg in CI, not by local gates).

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: The floor declaration itself plus the self-check assertions that must change atomically
with it — until these land together the contract suite is red, blocking every story.

**⚠️ CRITICAL**: No user story work can begin until this phase is complete.

- [X] T002 [P] Set `"engines": { "node": ">=22.0.0" }` in package.json (replace `">=20.0.0"` at ~line 12; EXACT string — open floor, no ceiling, no union range `"^22 || ^24 || ^26"` per spec FR-001/research R2; data-model E3: field must be exactly `">=22.0.0"`)
- [X] T003 Regenerate lockfile agreement: run `npm install --package-lock-only` at repo root; verify `package-lock.json` root `packages[""].engines.node` now reads `">=22.0.0"` and no other entry drifted (RC-002, research R7; depends on T002)
- [X] T004 [P] Update packed-manifest self-checks to the new floor: `scripts/verify-package.mjs` line ~93 drift check `packed.engines?.node !== ">=20.0.0"` → `">=22.0.0"`; `tests/contract/archive-verification.test.ts` line ~159 `assert.equal(packed.engines.node, ">=20.0.0")` → `">=22.0.0"` and line ~220 synthetic `fake-pkg` manifest `engines: { node: ">=20.0.0" }` → `">=22.0.0"` (FR-010, research R8; these fixture strings are hand-authored and self-consistent — safe to bump)

**Checkpoint**: `npm test` contract tier green again with the new floor declared.

---

## Phase 3: User Story 1 - Consumers on supported runtimes keep working, now and on future lines (Priority: P1) 🎯 MVP

**Goal**: Declared floor `>=22.0.0` is an open bound admitting every current and future line
≥ 22; installs and all published surfaces work on 22.x / 24.x / 26.x (spec US1, FR-001/FR-003).

**Independent Test**: quickstart.md §1 (full gates on each of 22/24/26) and §5 (CLI, engine, CI-mode
smoke per line); plus the new contract tests below proving range form and agreement.

### Tests for User Story 1 ⚠️ (write first, ensure they FAIL)

- [X] T005 [US1] Create `tests/contract/runtime-support-policy.test.ts` (node:test, static checks; mirrors the file style of tests/contract/versioning-policy.test.ts) implementing RC-001 — `package.json` `engines.node` is exactly the string `">=22.0.0"`, is NOT a union/ceiling form (assert no `||`, no `<`), and satisfies floor semantics for the representative set {20.19.0 → reject, 21.7.3 → reject, 22.0.0 → accept, 23.0.0 → accept, 26.4.0 → accept, 28.0.0 → accept} using a dep-free range evaluation (inline semver-major comparison, no new dependencies) — RC-001, FR-001/FR-002, data-model I3

### Implementation for User Story 1

- [X] T006 [US1] Add RC-002 lockfile-agreement test to tests/contract/runtime-support-policy.test.ts: root `packages[""].engines.node` in package-lock.json equals package.json's value (verifies T003's regeneration stays consistent) — RC-002

**Checkpoint**: Declaration + its machine guards are complete; quickstart §1 passes on all three lines.

---

## Phase 4: User Story 2 - Consumers on unsupported runtimes get a clear, early refusal (Priority: P2)

**Goal**: Node < 22 install refuses with `EBADENGINE` naming `">=22.0.0"` (engine enforcement on)
or warns with the same details (off) before any tool code runs (spec US2, FR-002, RC-011, research R3).

**Independent Test**: quickstart.md §2 — `npm pack`, then on Node 20 `npm install --engine-strict <tarball>` (expect nonzero exit, EBADENGINE naming `>=22.0.0` + current version) and plain `npm install <tarball>` (expect EBADENGINE warning, install proceeds).

### Tests for User Story 2 ⚠️

- [X] T007 [US2] Append the refusal-contract test to tests/contract/runtime-support-policy.test.ts: assert the declaration is machine-readable by npm's engines machinery by evaluating `engines.node` against the running binary's own version (spawn `npm view . engines`-free approach: read package.json and confirm the floor rejects every semver major < 22 in the RC-001 table) — the Node-20 live refusal itself is RC-011 and is verified by T008 where an EOL runtime exists

### Implementation for User Story 2

- [X] T008 [US2] Execute and record quickstart.md §2 on an available Node 20 runtime (npm ≥ 7 `--engine-strict`): capture the EBADENGINE refusal text proving it names `>=22.0.0` and the running version; if no Node 20 is available locally, record the scenario as CI-deferred (the matrix legs prove the positive half on 22/24/26 via `npm ci` succeeding per leg) in specs/033-node-22-runtime-floor/quickstart.md under a `## Validation evidence` heading (SC-002) — DONE with a real Node 20.19.0 binary: refusal + warning halves both recorded

**Checkpoint**: Supported users install clean; EOL users get an early, actionable refusal.

---

## Phase 5: User Story 3 - Maintainers see CI verdicts on exactly the runtimes users can be on (Priority: P2)

**Goal**: Full merge-blocking gate set on 22.x, 24.x, 26.x with `fail-fast: false`; every workflow
job on a supported line; no EOL/Current/Alpha runner anywhere; coverage gates enforced on every
leg (spec US3, FR-004/FR-005/FR-012, research R4/R5/R6).

**Independent Test**: quickstart.md §1 loop locally + inspect workflow diffs; contract tests RC-003/RC-004 pin the shapes.

### Tests for User Story 3 ⚠️

- [X] T009 [US3] Append RC-003/RC-004 tests to tests/contract/runtime-support-policy.test.ts: ci.yml `validate` job `strategy.matrix.node-version` set-equals `["22.x", "24.x", "26.x"]`, `fail-fast: false` present; every `node-version` pin in .github/workflows/ci.yml and .github/workflows/release.yml names an even-major line ≥ 22 (reject `18.x`/`20.x`, odd majors, `alpha`) — FR-004/FR-005, data-model E4
- [X] T010 [US3] Update existing workflow-shape assertion in tests/contract/release-pipeline.test.ts: line ~671 `assert.match(job, /node-version: "20\.x"/, "engines-floor leg")` → expect `"24.x"` with label "publisher-mirror leg"; line ~533 synthetic fault-world `engines: { node: ">=20.0.0" }` → `">=22.0.0"`; reword the ~690 comment (the floor is now 22; 24.x still mirrors the publisher runtime) — research R5/R8. Watch these fail before T011 lands

### Implementation for User Story 3

- [X] T011 [US3] Rewrite .github/workflows/ci.yml: matrix `node-version: ["22.x", "24.x", "26.x"]`; add `fail-fast: false` under `strategy`; update the support-range-guard comment (was "engines floor (20) and current LTS (24)") to describe the three supported lines; move the `release-dry-run` job pin `"20.x"` → `"24.x"` (mirrors release.yml publisher leg — do NOT edit release.yml, it is already 24.x and contract-enforced ≥ 22); update the run-tests comment block (no leg runs without coverage instrumentation anymore) — FR-004/FR-005
- [X] T012 [US3] Update scripts/run-tests.mjs wording only, no logic change: header comment ("empirically: the v20 runner knows no --test-coverage-*…") and the in-block comment ("CI matrix: 20.x + 24.x") → describe floor 22 with all legs enforcing thresholds; adjust the fallback console message so it no longer claims the gate lives only on a "modern-runner CI leg"; KEEP the capability probe verbatim (defensive, research R6) — FR-012
- [X] T013 [US3] Record the one-time maintainer step (outside repo): GitHub branch protection must mark `validate (22.x)`, `validate (24.x)`, `validate (26.x)` and `release-dry-run` as required status checks — append as a dated note under `## Validation evidence` in specs/033-node-22-runtime-floor/quickstart.md (SC-001, research R4)

**Checkpoint**: CI red means something a real user can hit; the deprecated-runner failure mode is
structurally impossible.

---

## Phase 6: User Story 4 - Every forward-looking document and record states one identical support policy (Priority: P3)

**Goal**: README (== tarball README), docs/ci-enforcement.md, docs/versioning.md, and the
CHANGELOG `[Unreleased]` entry all state: all non-EOL LTS lines, floor 22; history untouched;
constitution amended (spec US4, FR-006..FR-009/FR-011/FR-013).

**Independent Test**: quickstart.md §3 (scoped grep guard), §6 (release-free record), §7
(governance alignment); RC-005..RC-009 contract tests.

### Tests for User Story 4 ⚠️

- [X] T014 [US4] Append RC-005..RC-009 tests to tests/contract/runtime-support-policy.test.ts: RC-005 scoped grep guard — active-declaration file set (package.json, package-lock.json, README.md, action.yml, .github/workflows/*.yml, docs/ci-enforcement.md, scripts/verify-package.mjs) contains no case-insensitive `Node 20` / `>=20` / `node-version: 20`; RC-006 README contains exact line "Requires Node 22 or newer" (packed tarball README reuse may piggyback the archive-verification pack pattern); RC-007 docs/ci-enforcement.md example contains `["22.x", "24.x", "26.x"]` and no `node-version: 20`; RC-008 docs/versioning.md has `## Runtime support policy` naming floor 22 plus the three clauses (non-EOL LTS rule / drop-at-EOL via regular feature change / floor raise not breaking); RC-009 CHANGELOG `[Unreleased]` names engines floor 22 and package.json.version still `0.13.1` — FR-006..FR-009, SC-003..SC-005, research R12

### Implementation for User Story 4

- [X] T015 [P] [US4] README.md line ~48: "- **Requires** Node 20 or newer wherever the tool runs; nothing else to install." → "- **Requires** Node 22 or newer wherever the tool runs; nothing else to install." (this file IS the tarball README via package.json `files` — one source of truth, FR-006)
- [X] T016 [P] [US4] docs/ci-enforcement.md example workflow (~line 110–118): replace `with: { node-version: 20 }` with a matrix demo — add `strategy: matrix: node-version: ["22.x", "24.x", "26.x"]` to the example job and `with: { node-version: ${{ matrix.node-version }} }` (keep placeholders benign, zero org literals, FR-007/Principle III)
- [X] T017 [P] [US4] docs/versioning.md: add `## Runtime support policy` section (one paragraph, per FR-008 verbatim scope): support equals all non-EOL Node.js LTS lines; a line is dropped in a regular feature change once it reaches end of life; raising the floor is not treated as a breaking change for consumers on supported runtimes; current floor 22 (lines 22 "Jod", 24 "Krypton", 26 "Lithium"). New `## ` sections are safe: tests/contract/versioning-policy.test.ts extracts sections by heading name (research R9)
- [X] T018 [P] [US4] CHANGELOG.md: add a **Support policy** section under the existing `## [Unreleased]` heading (currently empty, ~line 8): engines floor 20 → 22 (Node < 22 refused at install with EBADENGINE naming ">=22"), CI validated on 22.x/24.x/26.x, docs aligned to one policy; NO version heading, NO version bump (package stays 0.13.1; FR-009/SC-005; historical entries below stay byte-identical)
- [X] T019 [US4] Amend .specify/memory/constitution.md via its amendment procedure: "Technology stack" bullet "Node.js engine constraint ≥ 20.0.0" → "≥ 22.0.0"; version line 1.1.0 → 1.1.1 (PATCH per research R11), Last Amended → 2026-12-30; prepend the Sync Impact Report comment block per the procedure (removed before commit; carry it in the PR body); depends on T015–T018 so the amended text matches shipped reality — FR-013
- [X] T020 [US4] History-fidelity check: `git diff --name-only main -- docs/validation-002.md tests/fixtures action.yml .github/workflows/release.yml` must be EMPTY (frozen fixtures + historical record + untouched release.yml stay verbatim, FR-011); append the result to `## Validation evidence` in specs/033-node-22-runtime-floor/quickstart.md

**Checkpoint**: Four doc surfaces + CHANGELOG + constitution state one policy; history provably untouched.

---

## Phase 7: Polish & Cross-Cutting Concerns

- [ ] T021 Run the full quickstart.md validation (§1 gates on 22/24/26, §2 refusal if Node 20 available, §3 grep guard, §4 `node scripts/run-tests.mjs --tier contract`, §5 surface smoke, §6 release-free record, §7 governance) and record outcomes under `## Validation evidence` in specs/033-node-22-runtime-floor/quickstart.md
- [ ] T022 [P] Full suite three times: `npm test` on Node 22.x, 24.x, 26.x at repo root — all green, coverage thresholds enforced on EVERY leg (no fallback message; FR-012/SC-006)
- [ ] T023 [P] Whole-repo acceptance grep audit: `grep -rniE "node ?20|>=20|node-version: ?20" --exclude-dir=node_modules --exclude-dir=.git .` — classify EVERY hit as historical record / frozen fixture / prior CHANGELOG entry; list any active-declaration hit as a defect to fix (SC-003)
- [ ] T024 Commit hygiene: logical commits on `033-node-22-runtime-floor` per the repo convention (no Co-Authored-By / self-attribution trailers per AGENTS.md); PR body carries the constitution Sync Impact Report (T019) and the quickstart validation evidence

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: start immediately
- **Foundational (Phase 2)**: T002 → T003; T004 parallel with T002/T003 but MUST land in the same commit group before the suite is expected green — BLOCKS all stories
- **User Stories (Phases 3–6)**: all depend on Foundational. T005 (creates the contract test file) precedes T006, T007, T009, T014 — they APPEND to the same file (never [P] with each other)
- **Polish (Phase 7)**: after the desired stories complete

### User Story Dependencies

- **US1 (Phase 3)**: after Foundational; independent
- **US2 (Phase 4)**: after Foundational; declaration-only story, independently testable via quickstart §2
- **US3 (Phase 5)**: after Foundational; T009 tests before T011/T012 implementation; T010 must flip red at the same time as T011 changes the workflow (same green moment)
- **US4 (Phase 6)**: after Foundational; T019 (constitution) last within the story — it codifies the shipped wording; T015–T018 mutually parallel (four different files)

### Within Each User Story

Tests (write first, watch fail) → declaration/doc edit → self-check flip green → checkpoint.

---

## Parallel Example: User Story 4

```bash
# Four documentation files, four independent tasks:
Task: "T015 [P] [US4] README.md prerequisite line"
Task: "T016 [P] [US4] docs/ci-enforcement.md example matrix"
Task: "T017 [P] [US4] docs/versioning.md runtime support policy section"
Task: "T018 [P] [US4] CHANGELOG.md [Unreleased] support-policy entry"
```

Also parallel across stories once Foundational is green: US3's workflow work (T011/T012) touches
disjoint files from US4's docs work.

---

## Implementation Strategy

### MVP First

1. Phase 1 (baseline) → Phase 2 (declaration atomically with self-checks) → Phase 3 (US1 guards).
2. **STOP and VALIDATE**: quickstart §1/§5 + contract tier.
3. Practical minimum for main: also Phase 5 (US3) — without it CI keeps running the deprecated
   Node 20 runner and main stays red (the motivating defect). Foundational + US1 + US3 = green CI.

### Incremental Delivery

1. Foundational + US1 → floor declared and guarded (MVP).
2. + US2 → EOL consumers get EBADENGINE named refusal.
3. + US3 → three merge-blocking green lines; deprecated-runner failure impossible.
4. + US4 → one policy across every document + governance amendment + CHANGELOG record.
5. Each increment keeps `npm test` green; no release ceremony at any point (0.13.1 unchanged).

---

## Notes

- File-conflict discipline: tests/contract/runtime-support-policy.test.ts is appended by
  T005→T006→T007→T009→T014 sequentially (no [P] among them).
- `tests/fixtures/**`, `docs/validation-002.md`, CHANGELOG history, `action.yml`,
  `release.yml`, `ci-action-shape.test.ts` are MUST-NOT-TOUCH (research R8, FR-011).
- Commit after each task or logical group; branch: `033-node-22-runtime-floor`.
