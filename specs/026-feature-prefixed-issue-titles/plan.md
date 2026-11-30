# Implementation Plan: Default-On `<Feature_Name>:` Issue Title with Configurable Title Preset

**Branch**: `026-feature-prefixed-issue-titles` | **Date**: 2026-11-30 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/026-feature-prefixed-issue-titles/spec.md`

## Summary

Fix the title-decoration defect and ship the configurable preset:

- **Defect**: `deriveTitle` (`src/titles/derive.ts`) correctly produces the decorated `finalTitle`, but the engine consumes only `.baseTitle` — `src/engine/build.ts:622` (comparison) and `src/engine/apply.ts:550/951/1300/1962` (create title, update patch, checkpoint) — so the `<Feature_Name>: ` decoration never reaches the tracker. `decorateFeaturePrefix` is dead on every engine path; the deferral is documented in the `build.ts` header note (lines 57–68), which chose the undecorated comparison title to keep the seven US1 fixture worlds' checkpoint seeds stable.
- **Fix topology**: keep the **comparison title** (undecorated `baseTitle`) for description/conflict machinery unchanged, and separate the **presentation title** (`Issue_Title_Preset`-governed decorated form) as the value the engine writes and records. `Checkpoint` continues to store *what the tool wrote to the tracker* — which, from this feature on, is the decorated presentation title — and gains two optional fields (`baseTitle`, `featureName`) that make the title-change classification exact and enable the distinct prefix reason label.
- **Configuration**: new workspace-wide key `issueTitlePreset: "feature-prefixed" | "plain"` with built-in default `"feature-prefixed"` (constitution III: default-on, overridable, zero org literals). The 005 decoration step becomes preset-gated (contract amendment — the 005 "non-configurable" wording is corrected via `docs/contract-amendments.md`, same change).

Behavioral consequences pinned by the spec: one-time prefix-driven title update on upgrade (distinct machine label `title-prefix-changed`, SC-007), convergence on the next run (SC-002), feature-move refresh (FR-013), byte-identical legacy-preset behavior (SC-004), prefix-free render-back (FR-006).

## Technical Context

**Language/Version**: TypeScript ~5.x (strict ESM), Node.js ≥ 20 (dev env v22)

**Primary Dependencies**: none at runtime (Node built-ins only, constitution Technology-stack constraint); zero new dependencies in this feature

**Storage**: existing local checkpoint store (`sync-state.json` inside the `State_Directory`) — additive optional fields only, no migration pass (legacy records read as pre-upgrade state)

**Testing**: `npm test` (build + `node scripts/run-tests.mjs`, tiers: unit / contract / integration / e2e) over the injected fake `Linear_Port`; hermetic, zero real Linear calls (constitution VI)

**Target Platform**: publishable npm library + CLI (library/CLI project type) — single package, same surfaces as 025 (CLI, programmatic `buildSyncPlan`/`applySyncPlan`, worker, MCP, CI action wrapper)

**Performance Goals**: unchanged — decoration is one string prepend + one `startsWith` check per task per run

**Constraints**: presentation title is computed once per task per surface and is the single title vocabulary for tracker writes, plan display, checkpoint records, and reports (FR-005); decoration never compounds (exact-front detect-then-prepend retained from `src/titles/decorate.ts`); render-back strip discipline unchanged (`src/titles/strip.ts` already removes the leading `<Feature_Name>: `); no new length limit (spec edge case, Q4); screening applies to the decorated form before transmission

**Scale/Scope**: title layer (`src/titles/`), engine (`build.ts`, `apply.ts`, `classify.ts`), config (`schema.ts`, `defaults.ts`), domain shapes (`checkpoint.ts`, `plan.ts`), plan report rendering, docs trio (`docs/configuration-reference.md`, `docs/routing-and-titles.md`, `docs/contract-amendments.md`), fixture worlds re-pin, tests; release as **minor**

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Result | Evidence |
|---|---|---|
| I. Safety First | PASS | No new mutation surface — the title patch/create fields already exist; only the value written changes. Read-only surfaces still mutate nothing; plan gains a display field (`desiredTitle`), zero writes. Screening of the decorated title happens before transmission (FR-009). |
| II. Durable Identity | PASS | `Stable_UUID`, attachment identity anchor, and matching untouched (FR-010). The move-refresh case (FR-013) rides the durable-identity match — the issue is adopted, never orphaned or duplicated. |
| III. Intelligent Defaults, Overridable Configuration | PASS | New `issueTitlePreset` ships a built-in default (`feature-prefixed`), is overridable through the existing deep-merge precedence, and carries zero organization-specific literals (the prefix content is the consumer's own directory name, screened before propagation). Not a workspace-tied identity value — no consumer-required default exemption needed. |
| IV. Determinism & Idempotency | PASS | Exact-front detect-then-prepend unchanged ⇒ byte-stable repeated derivations; checkpoint stores the exact written presentation title ⇒ prefix churn fires exactly once and converges (SC-002); round-trip property re-pinned under the default preset (FR-006, ten-cycle). |
| V. One Engine, Additive Surfaces | PASS | Presentation title is derived in the engine pipeline and consumed unchanged by CLI, report, MCP tools, queue runner, and the `CI_Enforcement_Action` wrapper — no per-surface title fork (FR-005). |
| VI. Test-First (NON-NEGOTIABLE) | PASS with obligation | FR-011/SC-006: decorated-title assertions replace the current undecorated pins (`tests/integration/engine-apply-creates.test.ts` and the seven US1 worlds' `expected/plan.json`), plus new worlds for upgrade-churn, stable, legacy preset, and feature move; preset unit table; contract amendment tests. Quickstart maps every acceptance scenario. |
| Additional Constraints — Port & adapter architecture | PASS | Title change rides existing `createIssue`/`updateIssue` port calls; no new Linear access path. |
| Frozen contracts (002 `Checkpoint`, 002 `Plan` entry, 005 title contract) | PASS (contract amendments) | `Checkpoint` gains optional `baseTitle`/`featureName`; `PlanTaskEntry` gains optional `desiredTitle`; 005 decoration becomes preset-gated. Field additions change no exported NAME set (014 precedent — frozen-surface drift suite stays green); every element lands as a `docs/contract-amendments.md` entry noted against feature 026 in the same change as the code (documentation duty; no silent deviation). |

**Gate result: PASS — no violations, no Complexity Tracking entries.**

## Project Structure

### Documentation (this feature)

```text
specs/026-feature-prefixed-issue-titles/
├── plan.md              # This file (/speckit.plan command output)
├── research.md          # Phase 0 output (decisions R1–R8)
├── data-model.md        # Phase 1 output (preset, checkpoint record, plan entry, label vocabulary)
├── quickstart.md        # Phase 1 output (validation scenarios a–f)
├── contracts/           # Phase 1 output
│   ├── issue-title-preset.md          # config key, presets, default, precedence, validation
│   └── tracker-title-presentation.md  # engine write path, checkpoint record, reason labels, plan field
└── tasks.md             # Phase 2 output (/speckit.tasks command - NOT created by /speckit.plan)
```

### Source Code (repository root)

```text
src/
├── titles/            # 005-owned: decorate.ts (preset-gated via derive), derive.ts (preset-aware), types.ts (TitleConfigSlice + preset)
├── config/            # schema.ts + defaults.ts: `issueTitlePreset` key, default, named-diagnostic validation
├── domain/            # checkpoint.ts (+baseTitle?, +featureName?); plan.ts (PlanTaskEntry +desiredTitle?)
├── engine/
│   ├── build.ts       # carry the presentation title alongside the comparison title; prefix-label classification; plan assertion extension
│   ├── classify.ts    # titleChanged vs presentation title; prefix-driven vs text-changed taxonomy
│   └── apply.ts       # create/update/checkpoint write the screened presentation title (5 call sites listed in Summary)
└── report/ (via engine/report.ts)  # report.md/json surface desiredTitle + the new label
tests/
├── unit/              # titles-preset table; decorate-gating; config validation diagnostics
├── integration/       # engine worlds: upgrade-churn, stable, plain preset, feature move; apply-creates re-pin
└── contract/          # frozen-surface drift (field additions); amendment doc entries
```

**Structure Decision**: single-package layout unchanged; the feature is a title-layer + engine slice exactly mirroring 025's blast radius (engine + titles + config + domain shapes + report + docs). No new modules; `src/titles/decorate.ts` graduates from dead-on-the-engine-path to the single decoration implementation reused unchanged.

## Complexity Tracking

> No constitution violations — table intentionally empty.
