# Implementation Plan: Fix Done-Status Derivation for Marked-Complete Tasks and Checkmark-Free Titles

**Branch**: `034-fix-done-status-derivation` | **Date**: 2026-12-31 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/034-fix-done-status-derivation/spec.md`

**Note**: This template is filled in by the `/speckit.plan` command; its definition describes the execution workflow.

## Summary

Header-style tasks (kind `heading`) carry no checkbox, so today the engine never derives completion
for them: their issues land in — and stay in — the configured Backlog state even when the author
marked them complete by the spec-kit-family convention (trailing `✅` on the title, and/or all
acceptance-criteria checkboxes checked inside the body, which the depth cap folds verbatim into the
mirrored description). It also copies the `✅` into the presented issue title. The 2026-12-31
amendments add a third, highest-precedence signal seen in the same repos: an explicit status line in
the task body (`- Status: ✅ Complete`), which overrides ALL other status-determination mechanisms —
including a task's own checkbox — when its value is recognized, deciding one of SIX status classes
(done / started / review / todo / backlog / canceled; requester's table: In Progress/WIP/Blocked →
started, In Review → review, To Do → todo, Pending/Not Started → backlog, Cancelled → canceled).
Amendment 3 makes the mapping **fully user-configurable per team** — the recognized-value vocabulary
and the class → workflow-state table are configuration with Linear-default values, so any supported
SDD framework's statuses can target any state set the user defines in Linear, with zero code change.
Unrecognized values never guess; they fall back with a visible report label.

The fix has three seams, all inside the existing engine:

1. **Parsing (004)** — a new pure completion derivation records, per task, additive facts
   (`Task.completionSignal?: "marker" | "criteria"`, `statusValue?`, `statusDefaultClass?`;
   amendment A-034-0): status line = the first `- Status:`-labeled body line, whose normalized value
   and built-in default class are RECORDED (heading + checklist kinds; parsing never reads mapping
   config; the recognizer runs in the framework-blind parse core over the final parsed spans of EVERY
    adapter's tasks (bmad, spec-kit, open-spec, kiro, spec-superpower, spec-kitty, generic) so no
    adapter recognizes status itself — FR-024/R13); marker = a single trailing ` ✅` on the parsed title span; criteria = the checkbox lines
   whose nearest surviving ancestor is this task (i.e. the folded criteria content of its own body),
   ≥1 present and all checked.
2. **Engine completion + status mapping (008)** — one shared `resolveCompletionTarget(task, team)`
   seam applies the NEW per-team configurable mapping (`statusMapping.words`: value → class or bare
   state name, shadowing defaults; `statusMapping.states`: class → state name, defaults aligned to
   the existing `workflowStates` identities plus "In Review"/"Canceled" — research R12) and replaces
   `task.checked ?? false` at every existing consumption seam (classify drift on the resolved target
   NAME vs the additive `Checkpoint.completionState`, plan completion mapping, create state
   resolution, skip re-check, checkpoint write, journal wording), so every placement rides the frozen
   configured-name → live snapshot → state id machinery unchanged: same validation, gates,
   labels/verdicts. Configuration changes converge like author edits (FR-017a). `frameworkId` is never an input to resolution — one path, all adapters
    consistent (FR-024).
3. **Presentation (005/008)** — a single shared derived-presentation-title helper strips the
   consumed marker from the tracker title (plan/apply byte-equality preserved); `rawBaseTitle` —
   the render span — keeps the marker, so repository bytes never move. Title drift on already-synced
   issues then renames checkmark titles for free through the existing title channel.

## Technical Context

**Language/Version**: TypeScript (strict, ESM) on Node.js ≥ 22.0.0 (constitution runtime floor, feature 033)

**Primary Dependencies**: none new — Node built-ins only (zero runtime deps retained; MCP SDK stays scoped to `<pkg>/mcp`)

**Storage**: files for task parsing/rendering; encrypted run state (checkpoints, plans, journals) outside the working tree — no schema migration beyond the additive `Task`/`Checkpoint` fields (A-034-0) and config-record semantics

**Testing**: `node:test` unit layer over the pure core (parsing, titles), integration layer over the injected fake `Linear_Port` (zero real API), thin e2e per surface; property-based + contract + security suites as cross-cutting types

**Target Platform**: standalone npm package (library + CLI), Linux/macOS/Windows CI runners

**Project Type**: library + CLI (one engine, additive surfaces — CLI/API/worker/history/MCP/CI action all route through it)

**Performance Goals**: unchanged — plan build remains a single linear pass over discovered files; completion derivation is O(body lines) per task

**Constraints**: parsing purity (no I/O/clock in derivation), rendering byte-fidelity (SC-002/SC-003 of 004), plan/apply SC-005 byte-equality of presented titles, determinism/idempotency (constitution IV)

**Scale/Scope**: defect-slice + configurable-mapping layer across `src/parsing`, `src/titles`, `src/engine`, `src/config` + contract/doc mirrors; ONE new config surface (`statusMapping`: class→state table + vocabulary, Amendment 3 — every entry defaulted), no new Linear_Port operations, no new history-event kinds, no new surfaces

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Gate assessment | Result |
|---|---|---|
| I. Safety First | No new mutation path: derived completion rides the existing gated apply (flag + confirmation key + plan-reference guards), the state-mapping switches, the screener, and the journaled/rollback machinery. Read-only surfaces gain only machine labels. | PASS |
| II. Durable Identity | `completionSignal` and the marker are mutable content — excluded from the `taskStableSeed` exactly like checkbox state and title text; already-paired issues are reached by durable identity across the rename, never orphaned. | PASS |
| III. Intelligent Defaults | No REQUIRED config: the six-class defaults (vocabulary + Linear-default state names) ship built-in; the new `statusMapping` surface exists because the requester requires full configurability (any framework/board), and every entry has a platform default deep-merged per the existing per-team chain. The existing `stateMappingEnabled`/per-team switches remain the master gate. No organization literals. | PASS |
| IV. Determinism & Idempotency | Derivation is pure over file bytes; marker grammar is a single deterministic trailing-token rule; render span unchanged ⇒ parse→derive→render round-trips byte-identically; checkpoint convergence makes re-runs no-ops. | PASS |
| V. One Engine, Additive Surfaces | Completion derivation lives in 004 parsing; `effectiveCompletion` and the presentation-title helper live in the engine and are the ONLY seams reading the new field — CLI/API/worker/history/MCP/CI inherit automatically, no divergent gating. | PASS |
| VI. Test-First (NON-NEGOTIABLE) | Every FR maps to unit (pure derivation/strip/mapping resolution), integration (fake-port create/update/reopen/rename, six-class moves, config convergence, seven-adapter consistency matrix), and property (round-trip byte-fidelity) tests; spec acceptance scenarios 1–12 of US1, 1–4 of US2, 1–4 of US3, 1–10 of US4 all have named tests (see quickstart.md). | PASS |

Additional constraints: `Linear_Port` untouched; no credential/retry/lock/manifest changes; technology stack unchanged (zero new dependencies). **Gate passes — no Complexity Tracking entries.**

**Post-Phase-1 re-check**: research R1–R13 and the Phase-1 contracts introduce ONE new config
surface — the per-team `statusMapping` (class→state table + vocabulary), mandated by Amendment 3 and
fully defaulted (Constitution III PASS above) — plus additive optional fields on `Task`/`Checkpoint`
(A-034-0 precedent: A-022-0, A-023-0). No new dependency, port operation, history-event kind, or
surface. **Gate still passes.**

## Project Structure

### Documentation (this feature)

```text
specs/034-fix-done-status-derivation/
├── plan.md              # This file (/speckit.plan command output)
├── research.md          # Phase 0 output (/speckit.plan command)
├── data-model.md        # Phase 1 output (/speckit.plan command)
├── quickstart.md        # Phase 1 output (/speckit.plan command)
├── contracts/           # Phase 1 output (/speckit.plan command)
│   ├── completion-derivation.md
│   ├── title-marker-presentation.md
│   └── derived-completion-state-ops.md
└── tasks.md             # Phase 2 output (/speckit.tasks command - NOT created by /speckit.plan)
```

### Source Code (repository root)

```text
src/
├── parsing/                 # 004 — owns the new completion derivation (amendment A-034-0)
│   ├── completion.ts        # NEW pure module: status-line grammar + normalization + DEFAULT six-class
│   │                        #   wordlist (records facts only — never reads statusMapping config)
│   ├── taskfile.ts          # wires derivation after depth folding; copies field onto Task records
│   └── index.ts             # export surface
├── titles/                  # 005 — marker-grammar inverse for presentation
│   └── decorate.ts          # NEW strip helper next to applyTitlePreset (byte-exact, single trailing token;
│                            #   grammar constant imported from parsing/completion.ts — one source, no drift)
├── config/
│   ├── schema.ts            # NEW per-team `statusMapping` (states: class→name; words: value→class|state) — strict validation
│   ├── defaults.ts          # platform defaults: class targets (existing identities + "In Review"/"Canceled") + wordlist constants
│   └── load.ts              # deep-merge through the existing per-team chain (partial config keeps defaults)
├── domain/
│   └── task.ts              # additive optional `completionSignal?: "marker" | "criteria"`, `statusValue?`, `statusDefaultClass?: StatusClass`
│   └── checkpoint.ts        # additive optional `completionState?: string` (resolved last-synced target NAME — R12)
├── engine/
│   ├── derived-title.ts     # single derived-presentation-title seam (adapter strip + marker strip)
│   ├── completion.ts        # NEW resolveCompletionTarget/effectiveCompletion — the ONLY config-reading resolution seam
│   ├── classify.ts          # completion drift = resolved target NAME vs Checkpoint.completionState (legacy read)
│   ├── build.ts             # plan completion mapping + `completion-derived:<signal>` / `status-class:<class>` / `status-line-unrecognized` labels
│   └── apply.ts             # direct-create in mapped state, skip re-check, checkpoint write, journal wording
├── ci/ | cli/ | mcp/ | queue/ | history-server/   # untouched — inherit through the engine
docs/
├── contract-amendments.md   # A-034-0 row (Task additive fields + Checkpoint.completionState)
├── parsing.md               # completion-signals section
├── configuration.md         # statusMapping section (Amendment 3)
└── routing-and-titles.md    # checkmark-free presentation section
tests/
├── unit/                    # parsing-completion (grammar/normalization/default-class), config statusMapping,
│                            # engine resolveCompletionTarget (vocab shadowing, class→state, legacy read), titles-marker-strip
├── integration/             # fake-port: six-class create/drift, custom-workflow + custom-vocabulary team (US4),
│                            # config-retarget convergence, recovery, rename-in-same-run, disabled-mapping, idempotency
└── property/                # render round-trip byte-fidelity with markers; derive-purity
```

**Structure Decision**: single package as shipped today; every change lands in existing modules
(parsing → config → engine → titles) plus three new files. No new projects, no new directories, no
surface replumbing — Principle V satisfied by construction because all seams (including the new
configurable mapping) are engine-internal and inherited by every surface.

## Complexity Tracking

> No constitution violations — this table stays empty.
