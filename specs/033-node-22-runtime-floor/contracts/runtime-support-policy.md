# Contract: Runtime Support Policy (machine-checked)

**Feature**: 033 | **Enforced by**: `tests/contract/runtime-support-policy.test.ts` | **Data model**: [../data-model.md](../data-model.md)

The package's install-time compatibility contract and the repository's self-consistency
contract for its runtime support floor. Violating any rule fails `npm test` (contract tier),
which is merge-blocking. Terms: *active-declaration file set* = `package.json`,
`package-lock.json`, `README.md`, `action.yml`, `.github/workflows/ci.yml`,
`.github/workflows/release.yml`, `docs/ci-enforcement.md`, `scripts/verify-package.mjs`;
*retired-floor tokens* = `Node 20`, `>=20`, `node-version: 20` (case-insensitive).

## Rules

| ID | Rule | Source |
|----|------|--------|
| RC-001 | `package.json.engines.node` is exactly `">=22.0.0"` — an open floor: no ceiling, no union of line ranges. | FR-001, FR-002 |
| RC-002 | The root `packages[""].engines.node` entry in `package-lock.json` equals the manifest value (no lock/manifest drift). | R7 |
| RC-003 | `ci.yml` `validate` job: `strategy.matrix.node-version` is exactly `["22.x", "24.x", "26.x"]` (set-equal to the non-EOL LTS lines) and `fail-fast: false` is present. | FR-004, US3 |
| RC-004 | Every `node-version` pin in every `.github/workflows/*.yml` job names an even-major line ≥ 22 (pattern `(2[2-9]\|[3-9][0-9])\.x\|even ≥ 22`); no odd-major, no `alpha`, no line < 22. | FR-004, FR-005 |
| RC-005 | No active-declaration file contains any retired-floor token. Historical files (`docs/validation-*.md`, `CHANGELOG.md` prior entries, `tests/fixtures/**`, archived `specs/**`) are outside scope by construction and MUST NOT be edited to satisfy this rule. | SC-003, FR-011 |
| RC-006 | `README.md` contains the exact prerequisite statement "Requires Node 22 or newer" and no "Node 20" support claim; the packed tarball's `package/README.md` (via `npm pack`) contains the same statement. | FR-006, SC-004 |
| RC-007 | The `docs/ci-enforcement.md` example workflow demonstrates `node-version: ["22.x", "24.x", "26.x"]` (matrix) and contains no `node-version: 20` pin. | FR-007 |
| RC-008 | `docs/versioning.md` contains a `## Runtime support policy` section stating all three clauses: (a) support equals all non-EOL Node.js LTS lines, (b) a line is dropped in a regular feature change once it reaches end of life, (c) raising the floor is not treated as a breaking change for consumers on supported runtimes; the section names floor 22. | FR-008 |
| RC-009 | The CHANGELOG records the support-policy entry naming the engines floor 22 — under `## [Unreleased]` while the change is unridden, then under the released heading that ships it (amended 2026-12-31: release 0.14.1 rode the change; feature 033 itself cut no release, proven by the feature's PR diff). `package.json.version` is a version with its own released CHANGELOG heading. | FR-009, SC-005 |
| RC-010 | The self-check layer asserts the new floor: `scripts/verify-package.mjs` expects `">=22.0.0"`; `archive-verification.test.ts` asserts packed `engines.node === ">=22.0.0"`; `release-pipeline.test.ts` asserts the `release-dry-run` leg is pinned to the publisher runtime (`"24.x"`), mirroring `release.yml`. | FR-010 |
| RC-011 | Install-compatibility behavior (not repo-checkable on a single runtime; verified per quickstart): `npm install` succeeds on 22.x/24.x/26.x; on Node 20 with engine enforcement it refuses with `EBADENGINE` naming `>=22.0.0`, and without enforcement it surfaces the same EBADENGINE warning. Every published surface (CLI, engine, CI mode) runs on each supported leg — implicitly proven by the full merge-blocking suite executing per leg. | FR-002, FR-003, SC-002 |

## Enforcement notes

- RC-001..RC-005/RC-007..RC-010 are pure static checks over checked-in files — deterministic,
  hermetic, no network, matching the constitution's test-posture requirements.
- RC-006's packed-README check reuses the existing `npm pack` → tarball-read pattern from
  `archive-verification.test.ts`.
- RC-011's per-leg runs are the CI matrix itself; the Node-20 refusal is a scripted quickstart
  scenario (runnable wherever an EOL runtime is available).
- The contract test file name and this document are the amendment anchor: a future drop-at-EOL
  feature updates the line sets here and in the same regular feature change (RC-003/RC-008
  flip to the new set together).
