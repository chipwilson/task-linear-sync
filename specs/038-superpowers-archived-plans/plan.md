# Implementation Plan: Superpowers Adapter — Archived Plan Support

**Branch**: `038-superpowers-archived-plans` | **Date**: 2026-12-31 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/038-superpowers-archived-plans/spec.md`

## Summary

Extend the `spec-superpower` adapter with a second plan root, `docs/archive/plans/`, so
completed (archived) Superpowers plans parse exactly like live ones; add a load-validated
`archivedPlansPolicy: "include" | "exclude"` option (default `"include"`); guarantee move
stability (same dated stem under either root ⇒ same `Stable_UUID`, so a live→archive move is
field updates on existing rows); and, under `"exclude"`, surface every archive-root claim as a
counted, declared `archivedPlanExclusions` projection on the plan/report — present iff
non-empty, absent otherwise. Identity needs no seed-layout change: the frozen
`identityFileScope` composition already builds seed inputs from the file **basename** and the
`date-stripped-basename` feature name, both directory-independent. The one genuinely new
identity mechanic is the simultaneous same-stem lane (a stem present in both roots at once):
the first file by ascending path order keeps the bare stem identity and every additional file
gets the 031-style same-title qualification plus a matching seed-input qualifier, so no two
tasks ever share a `Stable_UUID` and neither document is dropped.

## Technical Context

**Language/Version**: TypeScript (strict) shipped as ESM with generated declarations; Node.js engine ≥ 22.0.0 (constitution Technology-stack, feature 033)

**Primary Dependencies**: Node built-ins plus the single platform transport dependency — unchanged; this feature adds **zero** new runtime dependencies

**Storage**: N/A for new persistence — repositories are read from disk; run state/history keep their existing locations (constitution I)

**Testing**: `node --test` via `scripts/run-tests.mjs` (unit / contract / integration / e2e / property tiers) with the injected fake `Linear_Port`; fixture repos under `tests/fixtures/`

**Target Platform**: Standalone npm package — CLI + programmatic library (all surfaces route through the same engine, constitution V)

**Project Type**: cli + library

**Performance Goals**: Discovery stays a single linear traversal; the archive root adds O(archive-root files) claim/parse work, bounded by repo size — no new budgets

**Constraints**: Determinism and idempotency (Principle IV) across discovery ordering, qualification, and report projections; read-only surfaces stay read-only (Principle I); frozen exit-code table (config refusal = 3); live-only and planless repos plan byte-identically (spec FR-015 / SC-005)

**Scale/Scope**: Seven built-in adapter identities; this feature touches exactly one (`spec-superpower`) plus the config-load policy lane, discovery result surface, plan/report projection, and docs/changelog

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Gate | Verdict | Basis |
|---|---|---|
| I. Safety First | PASS | No new mutation lane. Exclusion decisions are made in read-only discovery before any parse; the new report projection carries repository-relative filenames through the existing `Security_Screener` report lane. Plan/check stay zero-write. |
| II. Durable Identity | PASS (with design attention) | The frozen `taskStableSeed` layout and every existing seed are byte-unchanged. Cross-root identity equality comes from the existing basename-scoped seed (`identityFileScope`, A-018-2), which is already directory-independent. The simultaneous same-stem lane adds a deterministic seed qualifier ONLY to additional files, preserving the constitution's no-two-tasks-one-UUID guarantee; documented in `contracts/superpowers-archive-root.md` C4. |
| III. Intelligent Defaults, Overridable Configuration | PASS | `archivedPlansPolicy` ships the built-in default `"include"`, resolves through the existing deep-merge precedence, and appears in effective-config output. Both roots are generic discovery directory names (explicitly allowed by the No-organization-specific-literals constraint); zero new organization literals. |
| IV. Determinism and Idempotency | PASS | Claims, exclusion observation, and same-stem qualification are all computed in ascending path order from the deterministic discovery result; repeated runs over unchanged inputs produce byte-identical plans and reports. The new report field is a pure function of run inputs. |
| V. One Engine, Additive Surfaces | PASS | All changes live in shared lanes (config load, discovery, engine build/report); CLI, programmatic API, worker, history server, MCP, and CI surfaces inherit without per-surface code. No gating/locking/screening divergence introduced. |
| VI. Test-First and Quality Gates | PASS | Every acceptance criterion maps to at least one named automated test (see `contracts/*` Verification hooks and quickstart §2–§5); the framework-support-consistency contract test and frozen-surface snapshots are updated in the same change. |

**Post-design re-check (after Phase 0/1)**: PASS — no gate moved; the only tension (identity
qualification while a same-stem duplicate persists) is a scoped, deterministic extension of
Principle II's own collision guarantee, not a relaxation. No Complexity Tracking entries.

## Project Structure

### Documentation (this feature)

```text
specs/038-superpowers-archived-plans/
├── plan.md              # This file
├── research.md          # Phase 0 output — decisions R1–R8
├── data-model.md        # Phase 1 output — policy, claims, identity inputs, observation shape
├── quickstart.md        # Phase 1 output — validation guide
├── checklists/
│   └── requirements.md  # spec-phase quality checklist (already complete)
└── contracts/
    ├── archived-plans-policy.md        # config key, validation, exit 3 (A-038-0)
    ├── superpowers-archive-root.md     # roots, detection, naming, identity, move stability, qualification (A-038-1)
    └── archive-exclusion-report.md     # plan/run-report projection, absence posture (A-038-2)
```

### Source Code (repository root)

```text
src/
├── config/
│   ├── archived-plans-policy.ts   # NEW — validateArchivedPlansPolicy + ArchivedPlansPolicyConfigError (heading-task-policy.ts shape)
│   ├── defaults.ts                # archivedPlansPolicy built-in default "include"
│   ├── schema.ts                  # ResolvedConfig member + doc comment
│   └── load.ts                    # load-time policy gate (load-time refusal, next to the 031/036 gates)
├── cli/
│   └── exit-codes.ts              # isErrorNamed("ArchivedPlansPolicyConfigError") → CONFIGURATION_ERROR (3)
├── discovery/
│   ├── adapters/spec-superpower.ts # baseDirectories + detection.pathPrefixes gain "docs/archive/plans/"
│   ├── discover.ts                 # archive-claim filter (policy) + same-stem qualification bucketing; emit observation
│   └── types.ts                    # DiscoveryResult.excludedArchivedPlans?: readonly string[]
├── parsing/
│   └── taskfile.ts                # composeSeedLocalTaskId gains the optional same-stem file qualifier (seed-input only; Task.localTaskId untouched)
└── engine/
    ├── build.ts                   # thread discovery observation into the plan object
    ├── report.ts                  # plan-JSON + run-report `archivedPlanExclusions` projection (absent ⇒ omitted)
    └── apply.ts                   # run-report carries the same projection (no new apply logic)

docs/
├── configuration-reference.md     # new key row
├── configuration.md               # policy section
├── discovery.md                   # archive root in the superpowers row
├── framework-adapters.md          # superpowers section: two roots, policy, move stability
├── framework-naming-conventions.md# spec-superpower row gains the archive-segment entry
└── contract-amendments.md         # A-038-0 / A-038-1 / A-038-2 entries

README.md                          # superpowers subsection + overview table updated (consistency-test pinned)
CHANGELOG.md                       # 0.15.0 entry with the compatibility note

specs/018-spec-superpower-adapter/contracts/spec-superpower-adapter.md  # amended in place (Rules 2/6/7) per documentation duty

tests/
├── fixtures/                      # archive-only, mixed-root, same-stem-duplicate, template-under-archive, empty-archive repo fixtures
├── unit/                          # policy validation; conventions row; seed-equivalence (live vs archive basename); qualification ordering
├── contract/                      # archived-plans-policy + superpowers-archive-root + archive-exclusion-report contract suites; framework-support-consistency.test.ts update
├── integration/                   # discovery fixtures; plan equivalence; live→archive update run on the fake Linear_Port; exclude-policy zero-features + observation
├── e2e/                           # CLI: exit 3 on invalid policy; report/plan JSON projection presence/absence
└── property/                      # determinism/idempotency of discovery + qualification under fixture permutation (ordering invariants)
```

**Structure Decision**: Single npm-package project (existing `src/` + `tests/` layout). Every
touch point is a shared engine lane — config load, discovery, parsing seed, engine
build/report — so all user-facing surfaces inherit behavior additively (constitution V); no
new directories beyond the one new `src/config/archived-plans-policy.ts` module, matching the
per-policy-module precedent (`heading-task-policy.ts`, `container-issue-policy.ts`).

## Complexity Tracking

> No constitution violations — nothing to justify.
