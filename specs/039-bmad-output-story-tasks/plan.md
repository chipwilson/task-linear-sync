# Implementation Plan: BMAD Modern Output Layout, Story-File Task Docs, Declared Zero

**Branch**: `039-bmad-output-story-tasks` | **Date**: 2026-12-31 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/039-bmad-output-story-tasks/spec.md`

## Summary

Make the `bmad` adapter see current BMAD-method output and make a zero parse speak:

- **Roots**: add `_bmad-output/` to `bmadConventions.baseDirectories` AND `detection.pathContains`
  (`src/discovery/adapters/bmad.ts:11-27`) — unlike the hint-only `docs/`, the output root is
  BMAD-method's own marker, so path claims select `bmad` (research R1). The
  `planning-artifacts/`/`implementation-artifacts/` subfolders need no separate entries: base
  matching is recursive.
- **Story task docs**: extend the bmad row with A-022-1 `taskPathPatterns` enumerating the story
  naming shapes (`stories/*.md`, `story-*.md`, `*-story*.md`) under the four built-in bmad roots.
  Claims are path-scoped; selection still decides, so a marker-less `docs/**/story-*.md` stays
  unclaimed (selection fallback to `generic` requires a generic-basename match — registry rule,
  `src/discovery/adapter.ts:184-191`) and existing byte-identity holds structurally (research R2).
- **Feature naming**: guard `parent-or-basename` with a structural-segment pass-through list
  (`output`, `stories`, `planning-artifacts`, `implementation-artifacts`), mirroring 031 C1.2's
  never-`archive` rule — walk up from the immediate parent past structural segments to the
  feature folder; reaching a base directory keeps today's basename fallback (research R3).
- **Precedence**: a new discovery-side, bmad-scoped folder rule: when a feature folder yields BOTH
  a `tasks.md`/`TASKS.md` document and story documents, `tasks.md` is the task document and the
  story files are demoted to sibling evidence — emitted among the feature's `siblingDocuments`
  records, producing zero task drafts of their own (research R4).
- **Templates**: extend `frameworkSpecificExclusions` with bmad-surface-only path shapes
  (`_bmad/**` plus `templates` subtrees under the bmad roots) — traversal-time skips with
  BMAD-scoped anchors so no other adapter's scan changes; the content-shaped half (checkboxes only
  inside fences / placeholder tokens) needs NO new machinery: the extractor is already fence-aware
  and placeholder-aware, so such files yield zero drafts; the feature pins "zero-draft claimed
  file ⇒ no feature" (research R5).
- **Declared zero**: an additive, absent-never-empty run-report key `bmadDiscovery` (counted
  observations naming BMAD evidence seen but not bound), projected from a discovery-side evidence
  record through `buildSyncPlan` into `buildReportJson` via the shipped conditional-spread pattern
  (`src/engine/report.ts:567` idiom), pinned in `plan-report.schema.json` as an additive amendment
  (research R6).
- **Status markers**: zero new code expected — `deriveCompletionFacts` is framework-blind and
  already maps `Status:` lines through the 034 default mapping while ignoring unrecognized values
  (`status-line-unrecognized`, never invented). The feature PINS this for story files (research R7).
- **Compatibility**: fixture-first — a NEW pinned `docs/bmad/{prd,architecture,tasks.md}` trio
  world plus additivity suites, plus the 031 `parent-or-basename` probes staying green
  byte-identically; story-doc recognition is the documented minor-version default-outcome change
  with the durable-anchor-miss posture and no migration flag (research R8/R9).

## Technical Context

**Language/Version**: TypeScript ~5.7 (strict ESM), Node.js ≥ 22 (033 runtime floor)

**Primary Dependencies**: none at runtime (Node built-ins only, constitution Technology-stack
constraint); zero new dependencies in this feature

**Storage**: no new state files; the run-report gains one additive optional key
(`bmadDiscovery`) riding `specs/002-core-domain-contracts/contracts/plan-report.schema.json`
(032/036 precedent); no config keys, no new config surface

**Testing**: `npm test` (build + `node scripts/run-tests.mjs`; tiers unit / contract /
integration / e2e / property) over the injected fake `Linear_Port`; hermetic, zero real tracker
calls; engine world fixtures under `tests/fixtures/engine/worlds/` for the four bmad layouts plus
the trio baseline

**Target Platform**: publishable npm library + CLI — all surfaces read the same report key
(Principle V); discovery is shared engine-stage-1 machinery (`src/engine/build.ts` stage 1)

**Performance Goals**: unchanged — one extra candidate-pattern set over the same traversal plus a
constant-time marker probe; no added file reads beyond files already claimed (bytes read exactly
once posture preserved)

**Constraints**: byte-identity for every non-bmad adapter scan and for bmad `tasks.md`-only
folders (FR-009/US4) — exclusions and patterns are bmad-root-anchored; `tests/contract/
discovery-surface.test.ts` forbids new `src/discovery` barrel exports; report additions pass the
`tests/contract/engine-plan-report-schema.test.ts` gate; frozen layers (`src/domain`, `src/config`,
`src/state`) untouched

**Scale/Scope**: one adapter row + one guarded rule kind + one discovery precedence pass + one
evidence record + one report projection; docs rows (framework-adapters.md,
framework-naming-conventions.md), adapter-contract amendments A-039-1/2/3, CHANGELOG under
`[Unreleased]`; ~6 new test suites + 4 world fixtures + 1 baseline pin

**Structure Decision**: single shared codebase (Principle V) — no new projects or packages.
Touchpoints: `src/discovery/` (adapter row, conventions rule, discover/traverse, patterns),
`src/engine/` (build projection, report key), `specs/002-core-domain-contracts/contracts/`
(schema amendment), `tests/` (suites + worlds), `docs/` (naming table, adapter docs, amendment
log), `CHANGELOG.md`.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Assessment |
|---|---|
| I. Safety First | PASS — discovery and reporting stay read-only surfaces; the marker probe reads a directory listing; zero mutation paths added; report text still passes the `Security_Screener` via the existing projection. |
| II. Durable Identity | PASS — no seed-layout change: story tasks derive identity from the same stable seed (framework + feature name + ordinal); previously invisible repos have no prior anchors to lose; feature-prefixed titles and same-title qualification disambiguate overlaps (spec FR-004). |
| III. Intelligent Defaults | PASS — new root/patterns/exclusions are built-in defaults overridable through the existing deep-merge convention layer (`layerAdapterConventions`); zero new workspace-tied values; zero organization literals. |
| IV. Determinism & Idempotency | PASS — precedence, feature-name pass-through, exclusion, and observation projection are pure content/path-derived; the observation's file lists keep the fixed-order discovery sequence; repeated plans byte-identical (property suite). |
| V. One Engine, Additive Surfaces | PASS — recognition lives in discovery (engine stage 1); the report key is projected once in `buildReportJson`, so CLI, API, worker, MCP, CI action, and history server render identically. No surface-side logic. |
| VI. Test-First & Quality Gates | PASS — every FR maps to a named suite (research R10); the trio fixture is the FR-009 pin; the schema gate and discovery-surface snapshot are pre-existing merge-blocking tests this feature must keep green. |

**Gate result (pre-research)**: PASS — no violations, Complexity Tracking unused.
**Gate re-check (post-Phase 1, after research.md / data-model.md / contracts/)**: PASS — the
design adds no dependencies, ports, exit codes, or config keys; the one report field is an
additive schema amendment (A-039-3) in the 032/036 pattern; discovery behavior changes are
recorded as adapter-contract amendments A-039-1/A-039-2, not silent edits.

## Project Structure

### Documentation (this feature)

```text
specs/039-bmad-output-story-tasks/
├── plan.md              # This file (/speckit.plan command output)
├── research.md          # Phase 0 output (/speckit.plan command)
├── data-model.md        # Phase 1 output (/speckit.plan command)
├── quickstart.md        # Phase 1 output (/speckit.plan command)
├── contracts/           # Phase 1 output (/speckit.plan command)
│   └── bmad-output-layout.md   # roots / story docs / precedence / templates / declared zero
└── tasks.md             # Phase 2 output (/speckit.tasks command - NOT created by /speckit.plan)
```

### Source Code (repository root)

```text
src/
├── discovery/
│   ├── adapters/bmad.ts     # row: `_bmad-output/` root+marker, taskPathPatterns,
│   │                        #   guarded featureNameRule, bmad-scoped exclusions
│   ├── conventions.ts       # parent-or-basename structural-segment pass-through guard
│   ├── discover.ts          # story-over-tasks precedence pass + BMAD evidence capture
│   └── traverse.ts          # (conditional) evidence recording for excluded/zero-draft BMAD paths
├── engine/
│   ├── build.ts             # stage-1 evidence → bmadDiscovery projection into report options
│   └── report.ts            # additive absent-never-empty `bmadDiscovery` key (report.ts:567 idiom)
└── ...                      # src/domain, src/config, src/state, matching, titles UNTOUCHED

specs/002-core-domain-contracts/contracts/
└── plan-report.schema.json  # additive `bmadDiscovery` object (optional; 032/036 pattern)

tests/
├── unit/
│   ├── discovery-bmad-039.test.ts               # NEW — root/marker claims, selection, story
│   │                                            #   pattern matching, precedence demotion, exclusions
│   ├── discovery-feature-name-derivation.test.ts # + structural-segment pass-through probes
│   ├── feature-name-031-matrix.test.ts           # UNCHANGED probes stay green (byte-identity)
│   └── engine-completion.test.ts                 # + "Status:" markers on story files (034 posture pin)
├── contract/
│   ├── engine-plan-report-schema.test.ts         # + bmadDiscovery schema rows (present/absent)
│   └── discovery-surface.test.ts                 # snapshot gate — zero new barrel exports
├── integration/
│   ├── engine-039-bmad-output-stories.test.ts    # NEW — _bmad-output world: plan→apply, one
│   │                                             #   feature per folder, tasks == checkbox lines
│   ├── engine-039-bmad-mixed-folder.test.ts      # NEW — tasks.md + stories: no duplicated identities
│   ├── engine-039-bmad-templates.test.ts         # NEW — method-distribution world: zero records,
│   │                                             #   zero features, declared-zero observation
│   └── engine-039-bmad-trio-additivity.test.ts   # NEW — docs/bmad trio byte-identical to baseline
├── property/
│   └── bmad-output-determinism.test.ts           # NEW — repeated-plan byte identity; second apply
│                                                 #   zero changes over story worlds
└── fixtures/
    └── engine/worlds/
        ├── bmad-trio-docs/            # NEW baseline pin: docs/bmad/{prd,architecture,tasks.md}
        ├── bmad-output-stories/       # NEW _bmad-output/{planning,implementation}-artifacts/<f>/stories/
        ├── bmad-mixed-folder/         # NEW tasks.md + stories with overlapping titles + Status:
        └── bmad-method-templates/     # NEW _bmad/ + workflow templates only (fenced examples)
```

**Structure Decision**: all recognition behavior stays in the shared discovery layer consumed by
engine stage 1 (Principle V); the report rides the frozen schema as an amendment; every spec
acceptance line maps to a named world fixture (037 corpus-reproduction precedent).

## Complexity Tracking

> No violations — unused.
