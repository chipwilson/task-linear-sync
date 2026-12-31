# Quickstart: Fix Done-Status Derivation & Checkmark-Free Titles

Feature 034 validation guide · 2026-12-31. Normative rules live in
[`contracts/`](./contracts/) and [`data-model.md`](./data-model.md); this guide proves the fix
end-to-end with hermetic tests only (fake `Linear_Port`, zero real credentials — constitution VI).

## Prerequisites

- Node.js ≥ 22.0.0 (runtime floor, feature 033)
- `npm ci` from a locked manifest
- No Linear credentials, no network: every scenario below runs on the injected fake port

## Scenario fixtures

Author under `tests/fixtures/034-completion/` (git-tracked, deterministic):

1. **`spec-kit-legacy/tasks.md`** — spec-kit `specs/NNN-*/` layout (sibling `spec.md`), header-style
   tasks covering the four states of the completion matrix:
   - `### T001: Create project structure ✅` (marker-complete, no criteria)
   - `### T002: Wire the CLI` + `  - [x] …` / `  - [x] …` folded criteria (criteria-complete)
   - `### T003: Ship docs` + one unchecked criterion (incomplete)
   - `### T004: Refactor core` bare (incomplete)
   Plus decoys: a fenced code block containing `- [x]`, a mid-title `✅` title, a checklist task
   `- [x] T005 … ✅` (own-box wins, title keeps marker), and a `### T006: Done twice ✅` whose every
   criterion is ALSO checked (precedence → `marker`).
2. **`capped-depth/`** — the same file synced with `maxTaskIssueDepth: 2`: the criteria become
   surviving child issues; the parent completes only via its marker (contract C2.4 criteria rule).
3. **`status-lines/tasks.md`** (amendments 1–3) — completion-derivation.md C3 coverage with DEFAULT
   configuration: `- Status: ✅ Complete` under ALL-unchecked criteria (→ Done); `**Status**: Done`
   bold-label variant (→ Done); `- **Status:** 🔄 In Progress` (and `Blocked`, `WIP`) under a
   checklist task's CHECKED own box, and the same under a `### …✅` heading with all-checked criteria
   (→ **started, "In Progress"** — total override); `Status: In Review` / `Under Review` under the
   same contradicting signals (→ **review, "In Review"**); `- Status: To Do` (→ **"To Do"**);
   `- Status: Pending` / `Not Started` under a marker + fully checked criteria (→ **Backlog**);
   `- Status: Cancelled` under the same (→ **"Canceled"**); `Status: Deployed` unrecognized value
   (`status-line-unrecognized` label; the other mechanisms decide); two status lines in one body
   (first decides); a fenced `Status: ✅ Complete` decoy (ignored); a status line inside a child
   task's region (attributes to the child); a work-package document containing a status line
   (ignored — lane authority intact).
4. **`custom-mapping/`** (Amendment 3 / US4) — authored as the engine world
   `tests/fixtures/engine/worlds/034-custom-mapping/` (world.json + repo, per the harness
   schema authority): the same status-line shapes applied to a fake team
   whose snapshot workflow uses SIX CUSTOM state names (`Grooming`, `Actives`, `Waiting Room`,
   `Blocked`, `Released`, `Won't Do`) and whose config sets `statusMapping`: class→state overrides
   for every class, `words` entries adding a framework word (`under review` → review), shadowing a
   default (`blocked` → the team's own state), and mapping a never-built value directly to a state
   (`deployed` → `Released`); plus a partial-config variant proving unmentioned entries keep
   defaults, a second team with a different mapping (per-team isolation), and a config naming a
   state absent from the snapshot (validation-conflict posture).
5. **Adapter-consistency matrix** (Amendment 4) — the SAME status-line corpus authored into the
   pair of worlds `tests/fixtures/engine/worlds/034-matrix-{default,custom}/`, each carrying the
   identical content under all seven adapter layouts (bmad, spec-kit, open-spec, kiro,
   spec-superpower, spec-kitty, generic) under default AND custom configuration: asserts
   byte-identical derived facts, labels, and dispatched operations across profiles (structural
   containers included), and zero status-mapping consultation for document tasks of any adapter
   (spec US4-9/10, SC-008).
6. **Legacy checklist-style fixture** (any shipped 025-era fixture) as the SC-005 non-regression baseline.

## Run the validation tiers

```bash
npm test                              # full merge-blocking suite (build, typecheck, all tiers)

npm run test:unit    # completion grammar, criteria attribution, strip grammar, effectiveCompletion
npm run test:property# parse→render→parse byte-fidelity with markers and folded criteria
npm run test:integration              # fake-port engine flows below
npm run test:contract # fake-vs-real Linear_Port parity (asserts zero port-shape delta)
```

Expect the new suites to be named for their acceptance scenarios:

| Quickstart check | Scenario (spec) | Tier / expectation |
|---|---|---|
| Marker + criteria tasks create **directly in Done**; partial/bare create Backlog | US1-1/2/3 | integration — fake team snapshot `{Backlog, Todo, Done, …}`; assert per-issue resolved state type |
| Stranded Backlog issue (marker + all-checked description) recovers | US1-4 | integration — seed checkpoint `checked` absent, state `Backlog`; one apply ⇒ state `Done` |
| Re-open: marker removed + criteria unchecked | US1-5 | integration — state moves back to configured backlog |
| Own-checkbox task never re-derived (no status line) | US1-6 | unit + integration — bytes + state identical vs pre-fix baseline |
| Status `✅ Complete` over unchecked criteria → Done; `🔄 In Progress`/`Blocked`/`WIP` over checked box / marker / all-checked criteria → **started ("In Progress")**; `In Review` → **review ("In Review")**; `To Do` → **todo**; `Pending`/`Not Started` → Backlog; `Cancelled` → **canceled ("Canceled")** | US1-7/8/9/10 | integration (status-lines fixture) — total override across all six classes |
| Class flip between applies moves the issue, incl. direct Backlog → In Progress without completing | US1-12 | integration — all six-way pairs via `Checkpoint.completionState` (resolved-name drift) |
| Unrecognized status value (miss in BOTH vocabularies): no override, visible `status-line-unrecognized` | US1-11 / FR-017 | unit (grammar/normalization/default-class table) + integration (label on the plan row, even a no-change cell) |
| Status line on a checklist task beats its own box; document task ignores it | FR-015/016/016a/016b/018 | unit + integration |
| Six custom state names + custom vocabulary: every class lands in the CONFIGURED state; `Deployed` recognized via word entry, NO unrecognized label | US4-1/2/3 | integration (custom-mapping fixture) + unit (resolution seam) |
| Config word shadows default (`blocked` → team's own state); partial config keeps defaults; per-team isolation | US4-4/5/7 | unit (schema/deep-merge/resolution) + integration |
| Configured state missing from live workflow ⇒ conflict + FAIL assertion, other tasks unaffected | US4-6 / FR-022 | integration — `validation:completion-state` posture |
| Retarget a class between applies ⇒ placed tasks move, then converge | US4-8 / FR-017a | integration — checkpoint-name drift on config change |
| One mapping, seven adapters, identical outcomes: matrix across bmad/spec-kit/open-spec/kiro/spec-superpower/spec-kitty/generic (default + custom config; structural containers; documents exempt) | US4-9/10 / FR-024 / SC-008 | unit (recognizer framework-independence) + integration (matrix suite `tests/integration/status-mapping-adapter-matrix.test.ts`) |
| Titles carry no `✅`; mid-title preserved; create is marker-free from birth | US2-1/4 | unit (strip grammar) + integration (dispatched titles) |
| Rename + state move in ONE cell for stranded issues | US2-2 | integration — one update op with `title` AND `state` fields |
| Source files keep `✅` byte-for-byte after every apply | US2-3, FR-010 | property + integration — post-run file hash equality |
| Re-run converges to zero cells; report lists the earlier moves/renames | US3-1/2 | e2e (CLI plan/report) — second run zero mutations; `completion-derived:*` labels visible |
| State mapping off ⇒ zero state mutations (titles still sync) | US3-3 | integration — `stateMappingEnabled: false` and per-team switch |
| Completion flows one direction — no board edit rewrites the files | US3-4 | integration — live-state drift yields `state-type-drift` label only, no file write |
| Fleet non-regression | SC-005 | legacy checklist fixtures byte-identical plans/reports |

## Manual board-level dry run (optional, real Linear)

For a human-visible check against a throwaway Linear project:

```bash
node dist/cli/main.js discover-metadata --config 034.config.json   # confirm the team's Done state name resolves
node dist/cli/main.js plan  --config 034.config.json                # expect update cells: state→Done, title rename, completion-derived labels
node dist/cli/main.js apply --config 034.config.json --apply --confirm <confirmation-key-from-plan>
node dist/cli/main.js plan  --config 034.config.json                # second pass: zero change cells (SC-004)
git -C <fixture-repo> diff --stat                                   # empty: repository bytes never moved
```

## Done definition

All tiers green including the new suites, coverage at or above the configured threshold, and the
SC-005 baseline fixtures unchanged. Contract amendments recorded: **A-034-0** in
`docs/contract-amendments.md`, plus the `docs/parsing.md` / `docs/routing-and-titles.md` mirror
sections (documentation duty).
