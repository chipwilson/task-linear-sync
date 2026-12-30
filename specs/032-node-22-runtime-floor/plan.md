# Implementation Plan: Node.js Runtime Support Floor Moves from 20 to 22

**Branch**: `032-node-22-runtime-floor` | **Date**: 2026-12-30 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/032-node-22-runtime-floor/spec.md`

## Summary

Raise the runtime support floor from Node 20 (EOL 2026-03-24) to Node 22 and validate on exactly
the three non-EOL LTS lines — 22 "Jod", 24 "Krypton", 26 "Lithium". Four coordinated surfaces plus
their automated guards:

1. **Declaration** — `package.json` `engines.node` → `">=22.0.0"` (open floor, NOT a union range);
   `package-lock.json` refreshes mechanically via `npm install --package-lock-only`.
2. **CI** — `.github/workflows/ci.yml`: validate matrix `["20.x","24.x"]` → `["22.x","24.x","26.x"]`
   with `fail-fast: false` (every leg reports its verdict); the `release-dry-run` job moves off the
   EOL `20.x` pin onto `24.x`, mirroring the release workflow's publisher runtime. `release.yml`
   already runs 24.x and its contract test already enforces a ≥22 pin — untouched.
3. **Documentation** — README prerequisite → "Requires Node 22 or newer" (the repo README *is* the
   tarball README via the `files` list — one source of truth); `docs/ci-enforcement.md` example
   workflow gains the 22/24/26 matrix; `docs/versioning.md` gains a `## Runtime support policy`
   section (support = all non-EOL LTS lines; drop at EOL via a regular feature change; raising the
   floor is not breaking for consumers on supported runtimes).
4. **Record** — CHANGELOG `[Unreleased]` support-policy entry; no version bump, no release.
   Historical records (`docs/validation-002.md`, frozen `tests/fixtures/**` worlds, prior CHANGELOG
   entries) stay verbatim.

**Self-check layer** (Principle VI / FR-010/FR-011): update the assertions that pin the old floor
(`scripts/verify-package.mjs`, `tests/contract/archive-verification.test.ts`,
`tests/contract/release-pipeline.test.ts` incl. its `release-dry-run` shape assertion and stale
comments, two hand-written synthetic `">=20.0.0"` fixture strings) and add a new contract suite
`tests/contract/runtime-support-policy.test.ts` machine-checking
[contracts/runtime-support-policy.md](contracts/runtime-support-policy.md), including the
SC-003 stale-floor grep guard over the active-declaration file set.

**Governance** (FR-013): amend `.specify/memory/constitution.md` "Technology stack"
("engine constraint ≥ 20.0.0" → "≥ 22.0.0") via the constitution's amendment procedure (Sync
Impact Report, PATCH 1.1.0 → 1.1.1, maintainer review).

## Technical Context

**Language/Version**: TypeScript (strict, ESM `"type": "module"`), Node.js runtime floor ≥ 22.0.0;
validation targets 22.x / 24.x / 26.x

**Primary Dependencies**: zero runtime deps by policy (sole allowance: MCP SDK on `./mcp`); dev:
TypeScript compiler, Node built-in test runner — no dependency changes in this feature

**Storage**: N/A (run-state files unaffected)

**Testing**: `node --test` via `scripts/run-tests.mjs` (tiers unit/contract/integration/e2e/property);
coverage thresholds 80/70/80 with per-runtime capability probe — probe logic unchanged, its
v20-era comments updated

**Target Platform**: npm consumers on Linux/macOS/Windows Node runtimes; GitHub Actions
`ubuntu-latest` runners

**Project Type**: library + CLI + composite GitHub Action (single publishable npm package)

**Performance Goals**: unchanged (no runtime-behavior change); validate job grows 2 → 3 matrix legs
(≈1.5× that job's wall clock); `release-dry-run` keeps its ≤12-min budget on one leg

**Constraints**: hermetic pipelines (no credentials/org identifiers); no new language/runtime
features; no dependency upgrades; append-only history (frozen fixtures verbatim)

**Scale/Scope**: 1 package; ~10 edited files, 1 new test file, 1 constitution amendment

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Gate | Verdict | Basis |
|------|---------|-------|
| I. Safety First | PASS | No mutation surface touched; CI gates remain read-only validation |
| II. Durable Identity | PASS | No matching/identity logic touched |
| III. Intelligent Defaults | PASS | Doc examples keep benign placeholders; zero org literals |
| IV. Determinism & Idempotency | PASS | Matrix legs deterministic; CHANGELOG append-only respected |
| V. One Engine, Additive Surfaces | PASS | Action still wraps the published CLI; dry-run rehearses the same orchestrator |
| VI. Test-First (NON-NEGOTIABLE) | PASS | Every acceptance criterion mapped to automated checks (new contract suite + updated existing assertions) — see contracts |
| Additional constraint: Technology stack | **CONFLICT → AMENDMENT** | Text pins "Node.js engine constraint ≥ 20.0.0"; FR-013 resolves it by the constitution's own amendment procedure inside this change (Complexity Tracking row below) |
| Merge-blocking validation | PASS | Same gate set (install/lint/build/typecheck/test) runs merge-blocking on all three supported legs |
| Hermetic pipelines | PASS | No secrets introduced; matrix legs run credential-free |
| Documentation duty | PASS | All doc surfaces updated in the same change |

**Gate decision**: the sole conflict is resolved through the constitution's sanctioned amendment
path (not silent deviation), so the plan proceeds; the amendment is a required deliverable.
Post-Phase-1 re-check: PASS — design artifacts add enforcement (contracts + test suite) and
introduce no further violations.

## Project Structure

### Documentation (this feature)

```text
specs/032-node-22-runtime-floor/
├── plan.md                          # This file
├── research.md                      # Phase 0 output
├── data-model.md                    # Phase 1 output
├── quickstart.md                    # Phase 1 output
├── contracts/
│   └── runtime-support-policy.md    # Phase 1 output (machine-checked rules RC-001..RC-011)
└── tasks.md                         # Phase 2 output (/speckit.tasks — NOT created here)
```

### Source Code (repository root)

```text
package.json                         # engines.node ">=22.0.0"
package-lock.json                    # mechanical refresh (--package-lock-only)
.github/workflows/ci.yml             # matrix 22.x/24.x/26.x + fail-fast:false + dry-run pin 24.x + comments
.github/workflows/release.yml        # UNCHANGED (already 24.x; ≥22 pin already contract-enforced)
action.yml                           # UNCHANGED (no Node pin; node20-absence test stays)
README.md                            # "Requires Node 22 or newer" (also the tarball README)
CHANGELOG.md                         # [Unreleased] support-policy entry
docs/ci-enforcement.md               # example workflow → matrix
docs/versioning.md                   # new "## Runtime support policy" section
docs/validation-002.md               # UNCHANGED (historical record)
scripts/verify-package.mjs           # drift check expects ">=22.0.0"
scripts/run-tests.mjs                # comments only (probe logic unchanged)
tests/contract/runtime-support-policy.test.ts  # NEW — enforces RC-001..RC-010
tests/contract/archive-verification.test.ts    # packed-engines assertion + synthetic fixture → 22
tests/contract/release-pipeline.test.ts        # dry-run shape assertion, fixtures, comments → 22
tests/fixtures/**                    # UNCHANGED (frozen synthetic worlds)
.specify/memory/constitution.md      # amendment: Technology stack floor → ≥ 22.0.0
```

**Structure Decision**: single-project layout (existing `src/`, `tests/`, `scripts/`, `docs/`,
`.github/workflows/`); no new directories, no new dependencies — this feature edits declarations,
docs, workflows, and self-checks only.

## Complexity Tracking

| Violation | Why Needed | Simpler Alternative Rejected Because |
|-----------|------------|-------------------------------------|
| Constitution "Technology stack" states "engine constraint ≥ 20.0.0" while the shipped floor becomes ≥ 22.0.0 | Node 20 is EOL (unpatched); keeping the text pins the package to an end-of-life runtime and contradicts the shipped policy | Leaving the text unchanged = silent deviation, explicitly forbidden by Governance; the amendment procedure exists precisely for this and costs one version line + SIR |
