# Implementation Plan: Exclude Container Issues From The Tracker

**Branch**: `036-exclude-container-issues` | **Date**: 2026-12-31 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/036-exclude-container-issues/spec.md`

## Summary

Stop workless container entries — document-header blocks, rollups, and group containers —
from ever reaching a tracker, while keeping them as internal structure:

- **Config (new key)**: `containerIssuePolicy: "suppress" | "issues"` with built-in
  default `"suppress"`, shipped exactly like 031's `headingTaskPolicy`
  (`src/config/container-issue-policy.ts` mirrors `heading-task-policy.ts`: code-shipped
  value set, load-time refusal with the named `ContainerIssuePolicyConfigError` →
  configuration exit code, deep-merge precedence, effective-config surfacing). The
  `"issues"` value is the escape hatch reproducing today's behavior byte-for-byte
  (026 `"plain"` preset precedent, FR-008).
- **Extraction tagging (policy-independent)**: `src/parsing/extract.ts` tags the
  document-title heading draft with a new optional `documentHeader: true` field under
  EVERY adapter (the line already computed as `titleHeadingLine`; structural adapters
  additionally keep their 031 `structuralRole: "rollup"` tag). The tag rides
  draft → `Task` → plan-entry verbatim (A-031-4 precedent: additive, optional,
  schema-optional). Parse output is IDENTICAL under both policy values — the checkbox
  grammar, extents, identity seeds, and depth accounting are byte-unchanged.
- **Build-time disposition (policy-dependent)**: in `buildSyncPlan` (`src/engine/build.ts`,
  at the entry-assembly point where `structuralRole` already rides the cell), when the
  resolved policy is `"suppress"` and the task is a container
  (`documentHeader === true` OR `structuralRole ∈ {"rollup","group"}`), the entry's
  decision becomes a new additive `PlanDecision` value `"suppressed-container"` carrying
  an additive `containerKind: "document-header" | "rollup" | "group"` field. Matching
  still runs on the cell (durable identity locates an existing container issue); the
  mutation lanes do not: no create/update action, empty `changedFields`,
  `lowConfidenceGateStatus: "passed"` without triggering the accept-low-confidence gate,
  no conflict/conflict-marker lane, and exclusion from the duplicate-title census and
  dispatch-gate grouping so suppressed titles can never arm a gate.
- **Apply lane**: `src/engine/apply.ts` performs zero tracker mutations and zero
  repository line-ref render-backs for `suppressed-container` cells (same no-write lane
  posture as `skip-unresolved`); nothing is journaled because nothing mutates, so
  rollback is unaffected.
- **Cleanup candidates (US3)**: when a suppressed cell matches an existing issue by the
  durable identity anchor, the additive report projection `suppressedContainers` marks it
  `cleanupCandidate: true` with the issue reference; the tool never closes, deletes, or
  updates such issues (flag-only remediation, spec FR-006/FR-007). The projection renders
  a markdown section iff non-empty (029 containments precedent) and NEVER fails `check`.
- **Uniformity**: the disposition lives in the shared engine, so CLI, programmatic API,
  worker, MCP tools, `Sync_History_Server`, and the CI action wrapper inherit it with
  zero surface-side logic (Principle V; FR-009).

## Technical Context

**Language/Version**: TypeScript ~5.7 (strict ESM), Node.js ≥ 22 (033 runtime floor)

**Primary Dependencies**: none at runtime (Node built-ins only, constitution
Technology-stack constraint); zero new dependencies in this feature

**Storage**: no new state files; plan/report JSON gain additive optional fields;
checkpoints record suppressed cells as ordinary cells carrying the additive tags

**Testing**: `npm test` (build + `node scripts/run-tests.mjs`; tiers unit / contract /
integration / e2e / property) over the injected fake `Linear_Port`; hermetic, zero real
tracker calls; corpus-reproduction fixtures (025 precedent) including the reported
"001-tasks-to-issues" header file; escape-hatch legacy-pin fixture

**Target Platform**: publishable npm library + CLI — same surfaces as 031 (CLI,
programmatic `buildSyncPlan`/`applySyncPlan`, worker, MCP, CI action wrapper,
history server)

**Performance Goals**: unchanged order of magnitude — tagging is O(1) per heading draft,
disposition is O(1) per plan cell, the report projection is O(containers); a repository
sync gains zero tracker calls (strictly fewer, containers never create/update)

**Constraints**: parse output identical across policies; checkbox grammar and frozen
`Stable_UUID` seed layout byte-unchanged (containers keep deriving identity exactly as
031 R5); no new exit codes, port methods, or state files; `"issues"` escape hatch
reproduces the pre-036 decision set byte-for-byte; `headingTaskPolicy` semantics
unchanged (orthogonal: extraction grouping vs tracker disposition)

**Scale/Scope**: config (`container-issue-policy.ts` NEW, `schema.ts`, `defaults.ts`,
`load.ts`), parsing (`extract.ts`, `taskfile.ts` tag ride-along), domain (`task.ts`,
`plan.ts` decision value + optional fields), engine (`build.ts` disposition, `apply.ts`
no-write lane, `report.ts` projection), matching (`gating.ts`/census exclusion in
`report.ts`), docs (README config table, docs/ policy page, contract amendments log),
tests across all tiers

**Structure Decision**: single shared codebase (Principle IX monorepo) — no new
projects or packages; every touched path is existing engine/parsing/config surface.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Assessment |
|---|---|
| I. Safety First | PASS — strictly reduces mutations (containers never mutate; cleanup candidates never auto-touched); read-only surfaces stay read-only; Security_Screener lane unchanged; suppression removes content from propagation rather than adding any. |
| II. Durable Identity | PASS — container UUIDs keep deriving from the frozen seed layout; identity remains the lookup key that turns a pre-existing container issue into a cleanup candidate; no identity layout change. |
| III. Intelligent Defaults | PASS — new default `"suppress"` ships as code, overridable via the existing deep-merge precedence, refused by name at load; values are generic words (zero organization literals). |
| IV. Determinism & Idempotency | PASS — disposition is content-derived and deterministic; suppressed cells are permanently no-action so repeated applies stay at zero changes; policy flip converges ≤1 reconciling update then fixpoint (026/031 precedent, research R9). |
| V. One Engine, Additive Surfaces | PASS — disposition computed once in `buildSyncPlan`/`applySyncPlan`; every surface inherits; CI action unchanged (wraps CLI). |
| VI. Test-First & Quality Gates | PASS — every FR maps to unit/integration/property tests (see research R10 test plan); fake-port contract posture unchanged. |
| VII. PMS-Neutral Core | PASS — pure engine change; no `Pms_Port` method, no adapter code; suppression applies to every connected tracker identically. |
| VIII. Declared Attribute Ownership | PASS with doc note — task text stays repository-owned; suppression stops owner→mirror flow for container entries (a disposition, not an ownership flip); tracker-side cleanup stays human/PMS-owned. `Attribute_Ownership_Matrix` doc gains the note in the same change. |
| IX. One Codebase, Per-PMS Packages | PASS — no adapter or bundle-layout change; `Bundle_Audit` unaffected. |

**Gate result (pre-research)**: PASS — no violations, Complexity Tracking unused.
**Gate re-check (post-Phase 1, after research.md / data-model.md / contracts/)**: PASS —
design artifacts introduce no new dependencies, ports, exit codes, or state files; all
schema growth is additive-optional per A-026-3/A-031-4 precedent (recorded as contract
amendments in `docs/contract-amendments.md`).

## Project Structure

### Documentation (this feature)

```text
specs/036-exclude-container-issues/
├── plan.md              # This file (/speckit.plan command output)
├── research.md          # Phase 0 output (/speckit.plan command)
├── data-model.md        # Phase 1 output (/speckit.plan command)
├── quickstart.md        # Phase 1 output (/speckit.plan command)
├── contracts/           # Phase 1 output (/speckit.plan command)
│   ├── container-issue-policy.md        # config key + scope + disposition table
│   └── suppressed-cell-plan-report.md   # additive plan/report amendment
└── tasks.md             # Phase 2 output (/speckit.tasks command - NOT created by /speckit.plan)
```

### Source Code (repository root)

```text
src/
├── config/
│   ├── container-issue-policy.ts   # NEW — resolve/validate + named error (031 mirror)
│   ├── defaults.ts                 # + containerIssuePolicy: "suppress"
│   ├── load.ts                     # + load-time validation call
│   └── schema.ts                   # + ResolvedConfig field (typed union, no schema.json enum)
├── parsing/
│   ├── extract.ts                  # + documentHeader tag on the title-heading draft (all adapters)
│   └── taskfile.ts                 # tag rides draft → Task verbatim
├── domain/
│   ├── task.ts                     # + documentHeader?: true on Task
│   └── plan.ts                     # + "suppressed-container" PlanDecision + containerKind?/documentHeader?
├── engine/
│   ├── build.ts                    # + disposition pass at entry assembly (~structuralRole ride-along)
│   ├── apply.ts                    # + no-write lane for suppressed-container cells (tracker + repo)
│   └── report.ts                   # + suppressedContainers projection, markdown-iff-nonempty; census exclusion
├── matching/
│   └── gating.ts                   # suppressed cells excluded from low-confidence arming
└── ...                             # mcp/cli/history surfaces unchanged (engine-inherited)

tests/
├── unit/                           # config validator; extraction tagging matrix; disposition pass
├── integration/                    # fake-port plan→apply scenarios per spec US1–US3; idempotence; escape hatch
├── property/                       # determinism; policy-flip convergence; leaf-set invariance
├── contract/                       # plan/report schema amendment pins
└── fixtures/                       # reported-header corpus file; legacy-pin plan
```

**Structure Decision**: all changes land in the existing single-codebase layout above;
no new directories beyond the two new files (`container-issue-policy.ts`, its tests) and
the feature's `specs/` artifacts.

## Complexity Tracking

> No violations — unused.
