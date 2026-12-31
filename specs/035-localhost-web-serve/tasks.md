---
description: "Task list for feature 035 — localhost web links and one-command local history server"
---

# Tasks: Localhost Web Links and One-Command Local History Server

**Input**: Design documents from `specs/035-localhost-web-serve/`

**Prerequisites**: plan.md, spec.md, research.md (R1–R9), data-model.md, contracts/default-link-base.md, contracts/serve-command.md, quickstart.md

**Tests**: INCLUDED — constitution Principle VI (NON-NEGOTIABLE test-first) requires every acceptance criterion enforced by an automated test; write each story's tests first and confirm they fail before implementation.

**Organization**: Tasks grouped by user story; US1 (default localhost links) and US2 (serve command) are both P1 and independently deliverable after the Foundational phase.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Parallel-safe (different files, no incomplete dependency)
- **[Story]**: US1 = default localhost links, US2 = one-command serve, US3 = overrides + upgrade guidance + docs
- Every task names its exact file path

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Confirm the baseline is green before touching frozen surfaces.

- [X] T001 Run `npm ci` then `npm test` (per the `package.json` scripts test matrix: unit/integration/e2e/contract/property tiers) and confirm the full suite is green on branch `035-localhost-web-serve` — record the baseline; any pre-existing failure must be triaged before feature work.

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: The shared port constant both stories consume (data-model §1, contract default-link-base.md §1).

**⚠️ CRITICAL**: US1's default string and US2's default bind port both read this constant — the match-by-construction guarantee.

- [X] T002 Add `export const DEFAULT_SERVE_PORT = 8790` to `src/config/defaults.ts` (next to `DEFAULT_TOOL_ID`), documented as "the single source shared by the default link base (feature 035) and the serve command's default bind port"; re-export from the `src/config/index.ts` barrel alongside `builtInDefaults`. Do NOT change `attachmentBaseHost` yet. Verify `npm run typecheck` and `npm test` still pass.

**Checkpoint**: Constant available; every existing test still byte-identical green.

---

## Phase 3: User Story 1 - Sync links resolve on the local machine out of the box (Priority: P1) 🎯 MVP

**Goal**: `builtInDefaults.attachmentBaseHost` becomes `http://localhost:8790` (research R1) so links written into tracker content resolve when the web server runs on the same machine (spec US1, FR-001/FR-002, SC-001).

**Independent Test**: With a fresh configuration (no `attachmentBaseHost` override), link rendering uses the localhost base end-to-end; historical goldens unchanged. Testable with zero serve code.

### Tests for User Story 1 ⚠️ (write FIRST, ensure they FAIL)

- [X] T003 [P] [US1] Unit test in `tests/unit/default-link-base.test.ts`: assert `builtInDefaults.attachmentBaseHost === "http://localhost:8790"` (verbatim, contract default-link-base.md §1), that the string embeds `DEFAULT_SERVE_PORT` (interpolation, contract §1 "the two MUST stay equal; a contract test fails if they diverge"), and that the value passes `scanText` from `scripts/lib/secret-scan.mjs` with zero findings (FR-009, contract §3).
- [X] T004 [P] [US1] Integration test in `tests/integration/default-link-base.test.ts`: resolve config via `loadConfig({ overrides: {…teams identity…} })` with NO `attachmentBaseHost` override; assert `canonicalAttachmentUrl`/`continuationAttachmentUrl` (from `src/urls/attachment-url.js`) produce `http://localhost:8790/task-linear-sync/<uuid>` and `…/<uuid>/<page>` (spec US1-AS1); then load with a config-file override and assert the override wins in the rendered URLs (US1-AS3, precedence unchanged).
- [X] T005 [P] [US1] Extend `tests/contract/defaults-scan.test.ts` with a case scanning the built-in defaults object including the new host value (benign-default posture stays locked after the flip).

### Implementation for User Story 1

- [X] T006 [US1] BEFORE the flip: pin the legacy host in `tests/helpers/engine-harness.ts` — apply `attachmentBaseHost: "https://sync.example.invalid"` in the world-config override bag at the `loadConfig({ overrides: … })` call (~line 1043) so explicit world `config` overrides still win; update the harness docblock sentence that currently states defaults resolve to `https://sync.example.invalid/…` to name the harness pin (research R7). Run `npm run test:integration` — every golden world MUST stay byte-identical.
- [X] T007 [US1] Flip the default in `src/config/defaults.ts` line ~142: `attachmentBaseHost: \`http://localhost:${DEFAULT_SERVE_PORT}\`` and update the section comment ("benign placeholder host only" → "local-machine default; the `serve` command binds this port by default — feature 035"); update the stale field comment in `src/config/schema.ts` (~line 146, "Benign placeholder host — release-scan guarantee") to the local-serve default wording.
- [X] T008 [US1] Run all tiers from `package.json` (`test:unit`, `test:integration`, `test:e2e`, `test:contract`); fix any remaining shipped-default-dependent assertions across `tests/` (tests that import `builtInDefaults` dynamically, e.g. history-harness consumers, must pass unmodified — they read the value at runtime; only tests that hard-code the old literal as the *shipped default* get updated, never the harness pin from T006).

**Checkpoint**: US1 independently verifiable — fresh-config links carry `http://localhost:8790`, overrides win, goldens byte-stable, scan clean. MVP deliverable.

---

## Phase 4: User Story 2 - Start the local web server with one command (Priority: P1)

**Goal**: `task-linear-sync serve [repo] [--port <n>] [--host <iface>]` runs the frozen feature-011 history app at the default link address with announce/warn/fail/clean-stop behaviors (contracts/serve-command.md §1–§4, data-model §2–§5).

**Independent Test**: Over an injected `CliContext` (fake `Linear_Port`, scripted signals, ephemeral port): announce → fetch a served history page → interrupt exit 0; failure postures exit 2/3/5. No real tracker, no fixed ports.

### Tests for User Story 2 ⚠️ (write FIRST, ensure they FAIL)

- [X] T009 [P] [US2] Contract grammar test in `tests/contract/serve-grammar.test.ts` per serve-command.md §1: `serve` registered as the 14th `COMMAND_NAMES` entry (frozen twelve unchanged in name/order); `--port` accepts integer `0..65535` only (else usage error naming the token, exit 2); `--host` allowlist exactly `127.0.0.1` (default), `localhost`, `::1` (any other value = usage error LISTING the allowed values); apply-vocabulary flags rejected like `plan`/`check`; `--help` lists the command; frozen usage strings ("the twelve commands") unchanged.
- [X] T010 [P] [US2] Unit tests in `tests/unit/serve-settings.test.ts` for `resolveServeSettings` and `isAlignedLinkBase` (data-model §2/§3): port validation complete-listed; alignment ⇔ "bound port === port embedded in configured `attachmentBaseHost` AND both hosts in the loopback class `{localhost, 127.0.0.1, ::1}` (or base host equals bind host)"; `http://localhost:8790` base vs `127.0.0.1:8790` bind ⇒ aligned, NO warning; different port or non-loopback base ⇒ NOT aligned; `--port 0` ⇒ never aligned.
- [X] T011 [P] [US2] Integration tests in `tests/integration/history-serve-runner.test.ts` for the runner (fake app object + scripted signal source): success prints exactly `history: serving at http://localhost:<port>`; misaligned base adds the divergence warning naming both addresses; signal ⇒ `close()` awaited, `history: stopped` printed; bind rejection surfaces the wrapped abort. No process signals, no `process.env` reads (history-hygiene rule: `process.env` confined to `src/history-server/create.ts`).
- [X] T012 [P] [US2] e2e CLI tests in `tests/e2e/cli-serve.test.ts` over injected context (cli-harness pattern): happy path announces, a served history page fetches 200 through the fake port; missing web token ⇒ exit 3, message names the env-var NAME only, no value; `EADDRINUSE` ⇒ exit 5 with "port already in use; choose another with --port"; SIGINT ⇒ exit 0, `history: stopped`, listener released (post-exit connection refused).

### Implementation for User Story 2

- [X] T013 [US2] Create `src/history-server/serve-runner.ts`: injectable `onSignal(handlers): () => void` seam (worker.ts `src/queue/worker.ts` pattern — handlers installed on start, released on close); pure `isAlignedLinkBase(configuredBase, boundHost, boundPort)`; announce + conditional warning per data-model §3; composes `app.listen(port, host)`; on signal awaits `close()`; wraps listener bind rejections (e.g. `EADDRINUSE`) in a `RunAbortedError`-named abort with the serve-command.md §4 message. ZERO `process` references (hygiene contract); do NOT touch the `src/history-server/index.ts` barrel (frozen surface — the runner is imported by the CLI by module path).
- [X] T014 [US2] Create `src/cli/commands/serve.ts`: pure `resolveServeSettings(invocation, defaults)` (data-model §2 — port default `DEFAULT_SERVE_PORT`, host default `127.0.0.1`, validations with complete problem listing) and the `CommandHandler` constructing `createSyncHistoryServer({ port: run.port, config: run.config, env: context.env })`, calling the runner, printing announcements through screened `run.out`. Handler never touches `process` (context seam).
- [X] T015 [US2] Register the command in `src/cli/commands.ts`: add `"serve"` to `COMMAND_NAMES` (after `intent-release` — additive, frozen twelve untouched) and `COMMAND_REGISTRY` with summary "serve the read-only sync-history web page locally (read-only)", `REPO_POSITIONAL`, flags `port`/`host` (kind `value`) + globals; `rejectsApplyFlags: true`. Help surface (`helpLines`) picks it up from the registry — verify, don't duplicate text.
- [X] T016 [US2] Wire the handler in `src/cli/index.ts`: `HANDLERS.serve = serveHandler` and `READ_ONLY_LANES.serve = []` (zero state writes; guarded read-only `Linear_Port`) — spec FR-003/FR-008, plan project-structure section.
- [X] T017 [US2] Add the injectable signals seam to `src/cli/context.ts`: `CliContext.interruptSignals` (install/ release SIGINT+SIGTERM handlers; production default here — the sanctioned `process` seam, research R5) with test override support in `createProductionContext(overrides)`.
- [X] T018 [US2] Extend `src/cli/exit-codes.ts` `exitCodeForError` name-recognition with `HistoryServerConfigError` → `CONFIGURATION_ERROR` (exit 3) following the `TrackerConfigError`/`LaneMapError` pattern (research R6) — NO new `ExitCode` values; run the T009–T012 tests to green.

**Checkpoint**: US1 AND US2 both work independently: one command, clickable links; contract/e2e suites green.

---

## Phase 5: User Story 3 - Shared/production hosting and upgrades stay first-class (Priority: P2)

**Goal**: Override-first stays locked (FR-002/US3-AS1), upgrade creates no duplicates (SC-005), and documentation + amendment ledger land in the same change (FR-010, documentation duty, research R8/R9).

**Independent Test**: Custom base wins end-to-end; an upgraded world with legacy-host attachment links plans zero creates; docs/contract text matches shipped behavior.

### Tests for User Story 3 ⚠️ (write FIRST, ensure they FAIL)

- [X] T019 [P] [US3] Integration test in `tests/integration/link-base-override.test.ts`: a config file setting a custom history host (placeholder `https://history.example.invalid`) drives plan/report link rendering AND `parseHistoryRoute` conformance — the localhost default never appears (spec US3-AS1).
- [X] T020 [P] [US3] Upgrade test in `tests/integration/upgrade-no-duplicates.test.ts` (engine harness, new world under `tests/fixtures/engine/worlds/upgrade-link-base/`): issues seeded with page-0 attachments whose URLs use the legacy host while the run resolves the NEW localhost default; plan MUST match all issues via the durable anchor read from each issue's own attachment list and produce zero `create` actions (research R8, spec US3-AS2, SC-005).

### Implementation for User Story 3 (documentation duty — same change as behavior)

- [X] T021 [P] [US3] Update `docs/configuration-reference.md`: `attachmentBaseHost` row (~line 186) — new default `http://localhost:8790`, pairing note (serve command binds this port by default), and the migration guidance block (data-model §6: matching is host-independent ⇒ no duplicates; history chains restart at the new canonical URL; optional chain continuity = temporarily pin the legacy host; stale placeholder-domain attachments are operator-deletable in Linear).
- [X] T022 [P] [US3] Update `docs/configuration.md`: any text stating the placeholder default moves to the localhost default; KEEP the example config's custom host as the override illustration (research R9).
- [X] T023 [P] [US3] Update `docs/history-server.md`: add a "Run it locally" section making `task-linear-sync serve` the documented fast path (with the token env-var prerequisite); retain the embedding/`listen()` guidance for custom hosts; update the `https://history.example.invalid/…` routing example to the localhost default.
- [X] T024 [P] [US3] Update `docs/cli.md` (new `### serve` section mirroring contracts/serve-command.md — grammar, defaults, announcement/warning, exit codes 0/2/3/5; leave the frozen "twelve commands" count phrasing untouched per the 029 precedent) and `README.md` history-server section (~lines 161–169: mention `task-linear-sync serve` as the local fast path).
- [X] T025 [US3] Record the default-value change in `docs/contract-amendments.md` following the existing amendment-entry style (key, old → new value, affected surfaces: CLI link rendering + history routing + docs, migration: none beyond the R8 note) — the ledger convention the 014/018 entries follow.

**Checkpoint**: Overrides first-class, upgrade verified duplicate-free, docs/ledger truthful.

---

## Phase 6: Polish & Cross-Cutting Concerns

- [X] T026 [P] Add an `## [Unreleased]` entry in `CHANGELOG.md` describing both changes (default link base; `serve` command) in the grammar `tests/contract/changelog.test.ts` enforces.
- [X] T027 [P] Run `npm test` (full merge gate incl. `tests/contract/defaults-scan.test.ts`, `tests/contract/frozen-surface.test.ts`, hygiene suites) and confirm: zero new `ExitCode` values, `src/history-server/index.ts` exports unchanged, `process.env` still confined to `create.ts`, frozen-surface snapshot untouched.
- [X] T028 Walk `specs/035-localhost-web-serve/quickstart.md` §2–§4 with the hermetic harness equivalents (injected context, fake port, ephemeral ports) and confirm every expected output line (announce, divergence warning, token-missing exit 3, port-in-use exit 5, clean-stop exit 0) matches the contracts verbatim.

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (T001)**: none.
- **Foundational (T002)**: after T001 — BLOCKS US1 (default string interpolates the constant) and US2 (default bind port).
- **US1 (T003–T008)**: after T002. Internal order: tests T003–T005 → harness pin T006 → flip T007 → fallout T008 (T006 strictly before T007).
- **US2 (T009–T018)**: after T002. Tests T009–T012 → runner T013 → handler T014 → registry T015 → wiring T016 → signals seam T017 → exit mapping T018 (T013 before T014/T018; T015 before T016; T012 green only after T014–T018).
- **US3 (T019–T025)**: after T002; behaviorally independent of US2 except docs that reference `serve` (T023/T024 read best after T018 lands). Tests T019/T020 need only the US1 flip.
- **Polish (T026–T028)**: after all delivered stories.

### User Story Dependencies

- **US1**: independent after Foundational — no serve code needed for its tests.
- **US2**: independent after Foundational (works even if the default flip is pinned by config).
- **US3**: independent after Foundational; its two tests depend on US1's flip being present.

### Within Each User Story

- Tests written first and observed failing; implementation to green; story checkpoint before next phase.

### Parallel Opportunities

- T002 is a single task (constant). Within US1: T003/T004/T005 parallel (three different test files). Within US2: T009/T010/T011/T012 parallel. Within US3: T019–T024 parallel (disjoint files). After Foundational, US1 and US2 can proceed in parallel by different developers (disjoint: `src/config/defaults.ts` comment vs `src/cli/*` + `serve-runner.ts`; the only shared file is `src/config/defaults.ts` touched solely by US1).

---

## Parallel Example: User Story 2

```bash
# Tests together (all RED first):
Task: "Contract grammar test in tests/contract/serve-grammar.test.ts"
Task: "Settings/alignment unit tests in tests/unit/serve-settings.test.ts"
Task: "Runner integration tests in tests/integration/history-serve-runner.test.ts"
Task: "CLI e2e tests in tests/e2e/cli-serve.test.ts"
```

---

## Implementation Strategy

### MVP First (User Story 1 only)

1. T001 baseline → 2. T002 constant → 3. T003–T008 (US1). **STOP and VALIDATE**: fresh-config links render `http://localhost:8790`, goldens byte-identical, scan clean. Ship-able alone (links + docs-ready default).

### Incremental Delivery

1. MVP (US1) → links resolve against any locally embedded server.
2. Add US2 → one-command serve completes the click-through loop (the feature's full user ask).
3. Add US3 → override-first proof, upgrade test, docs + amendment ledger (documentation duty satisfied; feature merge-ready).
4. Polish → changelog + full gate + quickstart walkthrough.

---

## Notes

- Frozen surfaces this feature MUST NOT edit: `ExitCode` values, `src/history-server/index.ts` exports, the frozen-twelve command names/order and their usage strings, golden fixture bytes (harness pin instead), `src/urls` builders.
- `[Story]` labels map to spec.md US1/US2/US3; T006's harness pin is the single highest-risk task — do it before the flip and verify goldens.
- Commit after each checkpoint.
