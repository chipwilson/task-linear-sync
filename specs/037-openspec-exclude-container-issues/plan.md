# Implementation Plan: Exclude OpenSpec Container Tasks From The Tracker

**Branch**: `037-openspec-exclude-container-issues` | **Date**: 2026-12-31 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/037-openspec-exclude-container-issues/spec.md`

## Summary

Make feature 036's container-suppression guarantee explicit, contract-pinned, and
regression-proven for OpenSpec-formatted task files (`openspec/changes/<change-id>/tasks.md`
and `open-spec/` layouts):

- **Recognition audit (the headline research finding)**: the engine-level suppression
  lane shipped by 036 (`containerIssuePolicy: "suppress"` default; `suppressed-container`
  plan disposition in `src/engine/build.ts`) already recognizes every OpenSpec container
  shape — the explicit `# Tasks` document-title heading (→ `document-header`/rollup), the
  synthesized list-title rollup titled "Tasks" for files with no title heading
  (→ `rollup`, `src/parsing/extract.ts` `SYNTHESIZED_ROLLUP_TITLE`), and id-less group
  headings (→ `group`). The reported `"add-tool-command-surface-capabilities: Tasks"`
  junk issue comes from released builds (≤ 0.14.1) that predate 036 — it is already
  suppressed on `main`. **What 036 never did is prove this for the `open-spec`
  adapter: its test suites pin spec-kit and kiro fixtures only**
  (`tests/integration/engine-036-*.test.ts` contain zero open-spec cases).
- **This feature therefore delivers**: (a) a normative contract enumerating the
  OpenSpec layout shapes and their container/work dispositions (research R2 matrix);
  (b) OpenSpec-native fixtures and regression suites across all test tiers proving
  plan/apply/report/ledger/escape-hatch behavior for every shape, on every surface;
  (c) fix authority — any matrix row a test disproves is an in-scope defect this feature
  fixes (research R1); (d) documentation close-out: the reported leak disappears for
  users once 036+037 ship, and docs/CHANGELOG say so explicitly for the OpenSpec
  layout.
- **Zero new vocabulary**: no new config keys, decisions, decisions-lanes, report
  fields, or entities — 037 rides 036's machinery unchanged (FR-008: existing escape
  hatch; FR-010: other formats pinned untouched).

## Technical Context

**Language/Version**: TypeScript ~5.7 (strict ESM), Node.js ≥ 22 (033 runtime floor)

**Primary Dependencies**: none at runtime (Node built-ins only, constitution
Technology-stack constraint); zero new dependencies in this feature

**Storage**: no new state files; plan/report JSON shapes unchanged (036's additive
optional fields already exist); checkpoints already record suppressed cells

**Testing**: `npm test` (build + `node scripts/run-tests.mjs`; tiers unit / contract /
integration / e2e / property) over the injected fake `Linear_Port`; hermetic, zero real
tracker calls; OpenSpec-layout fixture corpus reproducing the reported
`add-tool-command-surface-capabilities` change file (both layouts: `# Tasks`-headed and
heading-less) plus the 036 escape-hatch legacy posture

**Target Platform**: publishable npm library + CLI — same surfaces as 036 (CLI,
programmatic `buildSyncPlan`/`applySyncPlan`, worker, MCP, CI action wrapper,
history server)

**Performance Goals**: unchanged — recognition is engine-inherited; the feature adds
test/fixture weight only; syncs gain zero tracker calls

**Constraints**: zero behavior change for non-OpenSpec formats (FR-010 — 036's
spec-kit/kiro suites must stay green byte-for-byte); zero changes to 036's config,
plan, and report schemas; `headingTaskPolicy` semantics unchanged; escape-hatch
(`containerIssuePolicy: "issues"`) behavior for OpenSpec files reproduced exactly as the
pre-036 decision lane

**Scale/Scope**: tests + fixtures (unit extraction/disposition matrices, integration
plan→apply→report suites mirroring `engine-036-header.test.ts` /
`engine-036-structural-containers.test.ts`, property determinism/leaf-set invariance),
one contract document in this feature directory + amendment-log row, docs (README/docs
adapter+policy notes, CHANGELOG), and conditional code fixes ONLY where a matrix row
proves a leak (expected candidates: none known on `main` at plan time — research R2)

**Structure Decision**: single shared codebase (Principle V) — no new projects or
packages; primary touchpoints are `tests/` (new open-spec suites/fixtures) and
`specs/037-openspec-exclude-container-issues/` artifacts, with conditional edits to
`src/parsing/extract.ts` / `src/engine/build.ts` only if a matrix row fails.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Assessment |
|---|---|
| I. Safety First | PASS — the feature strictly narrows nothing and adds no mutation path; existing container issues stay flag-only cleanup candidates; remediation posture inherited unchanged from 036. |
| II. Durable Identity | PASS — no identity-seed change; OpenSpec container cells keep 031/036 identity derivation, which is what turns pre-existing "…: Tasks" issues into cleanup candidates. |
| III. Intelligent Defaults | PASS — zero new configuration; suppression remains the built-in default, existing escape hatch verified for OpenSpec files. |
| IV. Determinism & Idempotency | PASS — the contract matrix is content-derived and total over the enumerated shapes; property tests pin determinism and second-apply zero-change convergence for OpenSpec layouts (FR-005/SC-003). |
| V. One Engine, Additive Surfaces | PASS — recognition and disposition stay engine-inherited; no surface-side logic is added anywhere (FR-009). |
| VI. Test-First & Quality Gates | PASS — the feature IS predominantly test-first proof: every FR maps to a named suite (research R10); fixtures reproduce the reported artifact (025 corpus-reproduction precedent). |
| VII. PMS-Neutral Core | PASS — no `Pms_Port` change; guarantee is tracker-agnostic (Linear named only as the reporter's observed tracker). |
| VIII. Declared Attribute Ownership | PASS — documentation-only consistency: existing 036 ownership note already covers container dispositions. |
| IX. One Codebase, Per-PMS Packages | PASS — no adapter-row layout or bundle change; `open-spec` adapter row unchanged unless a proven leak forces it. |

**Gate result (pre-research)**: PASS — no violations, Complexity Tracking unused.
**Gate re-check (post-Phase 1, after research.md / data-model.md / contracts/)**: PASS —
the design adds no dependencies, ports, exit codes, config keys, or state files; the
contract is a scope-extension of 036's `container-issue-policy.md` C2 vocabulary with an
amendment-log row (A-037-1), not a schema change.

## Project Structure

### Documentation (this feature)

```text
specs/037-openspec-exclude-container-issues/
├── plan.md              # This file (/speckit.plan command output)
├── research.md          # Phase 0 output (/speckit.plan command)
├── data-model.md        # Phase 1 output (/speckit.plan command)
├── quickstart.md        # Phase 1 output (/speckit.plan command)
├── contracts/           # Phase 1 output (/speckit.plan command)
│   └── openspec-container-recognition.md   # layout-shape → disposition matrix
└── tasks.md             # Phase 2 output (/speckit.tasks command - NOT created by /speckit.plan)
```

### Source Code (repository root)

```text
src/
├── parsing/extract.ts        # conditional fix ONLY if a matrix row proves a tagging leak
├── engine/build.ts           # conditional fix ONLY if a matrix row proves a disposition leak
└── ...                       # config/domain/apply/report/matching unchanged (036 lanes inherited)

tests/
├── unit/
│   ├── extract-openspec-containers.test.ts        # NEW — extraction tagging matrix (both layouts,
│   |                                              #   mid-file headings, heading-less files, fence guards)
│   └── (existing) engine-report-suppressed.test.ts # + open-spec ledger row assertions
├── integration/
│   ├── engine-037-openspec-header.test.ts          # NEW — reported scenario: change file led by
│   |                                              #   "# Tasks"; plan→apply zero container writes;
│   |                                              #   every checkbox task gets exactly one issue
│   ├── engine-037-openspec-synthesized.test.ts     # NEW — heading-less file (sections open the file):
│   |                                              #   synthesized "Tasks" rollup → zero tracker
│   |                                              #   artifacts; ledger row titled "<change-id>: Tasks"
│   ├── engine-037-openspec-groups.test.ts          # NEW — id-less grouping headings suppressed;
│   |                                              #   ID-bearing headings keep exactly one issue;
│   |                                              #   suppressed parents never block children
│   └── engine-037-openspec-escape-hatch.test.ts    # NEW — containerIssuePolicy: "issues" reproduces
│                                                    #   pre-036 OpenSpec behavior byte-for-byte (FR-008)
├── property/
│   └── openspec-suppression-determinism.test.ts    # NEW — repeated-plan byte-identity; second apply
│                                                    #   zero changes; leaf-set invariance vs. policy flip
├── contract/
│   └── (existing schema pins)                      # + open-spec rows asserted against the C2 matrix
└── fixtures/
    └── engine/worlds/                              # NEW world fixtures (engine-harness convention)
        ├── openspec-change-header/                  # reported "# Tasks"-headed change folder (S1; + header-only S7 folder)
        ├── openspec-heading-less/                   # change file opening at "## 1. ..." (S2 synthesized rollup)
        └── openspec-groups/                         # id-less grouping headings + id-bearing pins (S3/S4/S5)
```

**Structure Decision**: all proof work lands in the existing single-codebase test
layout with one new fixture corpus directory; `src/` is touched only by proven defect
fixes (research R1 fix authority), keeping FR-010's other-format byte-identity the
default outcome rather than a regression risk.

## Complexity Tracking

> No violations — unused.
