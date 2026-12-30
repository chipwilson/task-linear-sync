# Phase 0 Research: Node.js Runtime Support Floor 20 → 22

**Date**: 2026-12-30 | **Plan**: [plan.md](plan.md)

No NEEDS CLARIFICATION items remained in Technical Context; each entry below resolves a design
decision or dependency question the implementation faces. Repository evidence cited was gathered
directly from this checkout.

## R1. Supported runtime set

- **Decision**: Support exactly Node.js LTS lines 22 "Jod" (Maintenance LTS, EOL 2027-04),
  24 "Krypton" (Maintenance LTS, EOL 2028-04), and 26 "Lithium" (Active LTS). Node 20 "Iron"
  (EOL, last release 2026-03-24) is dropped.
- **Rationale**: The official Node.js release schedule (as stated in the feature brief) makes
  22/24/26 the complete set of non-EOL LTS lines as of 2026-12-30; the project's guidance is
  LTS-only because Current lines get six months of support and are never production targets.
- **Alternatives considered**: (a) Keep 20 in the matrix as a "best-effort" leg — rejected: its
  runner is deprecated and fails builds on main, and supporting an unpatched runtime contradicts
  the policy. (b) Add a Current/Alpha leg — explicitly prohibited by the brief (spec FR-004).

## R2. Engines range form

- **Decision**: `engines.node = ">=22.0.0"` — a single open lower bound.
- **Rationale**: The floor semantics match the policy (everything ≥ 22, including future lines,
  must keep working). A union like `"^22 || ^24 || ^26"` would refuse users on Node 28+ whom the
  code supports fine, and would need editing at every future LTS — the brief prohibits it.
- **Alternatives considered**: `">=22 <27"` (ceiling — wrongly blocks future lines);
  `">=22.0.0-0"` prerelease suffix (no prerelease consumers to serve; adds noise).

## R3. npm EBADENGINE behavior and how to verify the refusal

- **Decision**: Ship the declaration; verify refusal with `npm install <tarball> --engine-strict`
  on a Node 20 runtime (expected: nonzero exit, `EBADENGINE` naming `>=22.0.0` and the current
  version). Document that npm's default posture *warns* with the same EBADENGINE details and
  *refuses* when engine enforcement is enabled (`--engine-strict` / `engine-strict=true`).
- **Rationale**: npm 10 (bundled with Node 20) evaluates `engines` at install time; enforcement
  posture is the consumer's configuration — the package's contract is that the constraint exists,
  is machine-readable, and carries the floor in its message. Adding `engine-strict=true` to a
  repo `.npmrc` would only bind this repository's own installs, not consumers', so it adds no
  user-facing guarantee (the repo has no `.npmrc`/`.nvmrc` today; adding one is out of scope).
- **Alternatives considered**: shipping a `bin`/`preinstall` script that hard-refuses old Node —
  rejected: runs arbitrary code on install, breaks `--ignore-scripts` consumers, and duplicates
  what `engines` already does declaratively.

## R4. CI matrix design

- **Decision**: `strategy.matrix.node-version: ["22.x", "24.x", "26.x"]` with
  `fail-fast: false`; keep the existing single `validate` job (lint → build → typecheck → test)
  per leg.
- **Rationale**: "22.x" style ranges let setup-node resolve each leg's newest patch. `fail-fast:
  false` guarantees a maintainer sees all three verdicts even when one leg is red — the spec's
  "a red is actionable" scenario; merge still requires all three checks green.
- **Alternatives considered**: three separate jobs (duplicates the step block three times);
  leaving `fail-fast` default true (a red leg cancels siblings, hiding whether the other lines
  are also broken); pinning exact patch versions (defeats security patches automatically).
- **Note**: making the three matrix legs *required status checks* is a GitHub branch-protection
  setting outside the repository — recorded in quickstart.md as a one-time maintainer step.

## R5. `release-dry-run` job pin

- **Decision**: move `.github/workflows/ci.yml` `release-dry-run` from `node-version: "20.x"` to
  `"24.x"` (the same line `release.yml` publishes on), and update
  `tests/contract/release-pipeline.test.ts:671` (`assert.match(job, /node-version: "20\.x"/,
  "engines-floor leg")`) to expect `"24.x"` with the label "publisher-mirror leg".
- **Rationale**: The dry-run rehearses the real publisher environment (spec FR-005: every job on
  a supported line). `release.yml` already runs 24.x and its own contract test already requires a
  ≥22 pin (`release-pipeline.test.ts:690`), so mirroring 24.x keeps rehearsal ≡ production.
  Choosing 26.x would force an out-of-scope `release.yml` edit.
- **Alternatives considered**: 22.x (mirrors nothing; npm ≥ 11.5.1 for Trusted Publishing ships
  with Node 22.14+ — 24.x sidesteps that subtlety); 26.x (cascades into release.yml changes).

## R6. Coverage-gate probe in `scripts/run-tests.mjs`

- **Decision**: keep the capability-probe logic verbatim (it stays correct for any future
  runtime); update only the comments that describe the old world ("the v20 runner knows no
  --test-coverage-* ...", "CI matrix: 20.x + 24.x") to describe floor 22, and adjust the
  fallback console message so it no longer asserts the gate lives only on a "modern-runner leg"
  (on 22/24/26 every leg enforces).
- **Rationale**: FR-012 — no supported leg may silently drop the coverage gate. All three target
  runtimes accept `--test-coverage-*`, so all three enforce thresholds; the probe is defensive,
  not load-bearing. Minimal diff (comments/wording) avoids behavior risk.
- **Alternatives considered**: deleting the probe (removes protection against a hypothetical
  runtime without the flags, and enlarges the diff for zero benefit).

## R7. Lockfile refresh

- **Decision**: run `npm install --package-lock-only` after editing `package.json`; verify
  `package-lock.json` root `packages[""].engines.node` reads `">=22.0.0"` and no other lockfile
  entry drifts.
- **Rationale**: the lockfile embeds the root package's engines (line 21 today); regeneration is
  the mechanical, npm-blessed way to keep it consistent with the manifest (spec assumption).
- **Alternatives considered**: hand-editing one line (equivalent, but regeneration also proves the
  manifest parses cleanly under the repo's own npm).

## R8. Self-check and fixture-string updates

- **Decision**: update every live assertion of the old floor: `scripts/verify-package.mjs:93`
  (packed-manifest drift check), `tests/contract/archive-verification.test.ts:159` (packed
  engines equality) and `:220` (hand-written synthetic `fake-pkg` manifest),
  `tests/contract/release-pipeline.test.ts:533` (synthetic `fake-pkg` fault-world manifest) and
  the stale comment at `:690` ("the release leg cannot ride the 20.x engines floor" → floor is
  now 22). The synthetic `fake-pkg` fixtures are *hand-authored, self-consistent* test inputs —
  bumping their engines string keeps the repository grep guard (RC-010) clean without changing
  any behavior.
- **Rationale**: FR-010 (self-checks assert the new policy) + SC-003 (no active file asserts the
  retired floor). By contrast, `tests/fixtures/**` frozen worlds (e.g. the
  spec-superpower plan docs containing "TypeScript, Node 20, …") are *discovered/parsed content*
  whose bytes may be content-hashed by discovery tests — they remain verbatim like validation
  records (FR-011).
- **Alternatives considered**: exempting the hand-written fixture strings from the grep guard —
  rejected: two string edits cost nothing and keep the guard definition simple.
  `tests/contract/ci-action-shape.test.ts:218` (`actionText` contains no `node20`) is unaffected —
  `action.yml` has no Node pin — and stays.

## R9. Documentation surfaces and the policy paragraph

- **Decision**: README line 48 → "Requires Node 22 or newer wherever the tool runs; nothing else
  to install." (identical wording ships in the tarball because `files` includes `README.md` —
  single source of truth, FR-006). `docs/ci-enforcement.md` example gains
  `strategy: matrix: node-version: ["22.x", "24.x", "26.x"]` + `node-version: ${{
  matrix.node-version }}` (FR-007). `docs/versioning.md` gains `## Runtime support policy`:
  support equals all non-EOL Node.js LTS lines; a line is dropped in a regular feature change at
  its EOL; raising the floor is not a breaking change for consumers on supported runtimes
  (FR-008).
- **Rationale**: `tests/contract/versioning-policy.test.ts` extracts sections by heading name —
  adding a new `## ` section is safe (verified: no exhaustive-heading assertion). The versioning
  doc is the established home for package-level policy (semver posture, 1.0.0 condition).
- **Alternatives considered**: putting the policy only in README (not the policy-of-record;
  FR-008 names versioning.md); a separate docs/runtime-support.md (extra surface for one
  paragraph; the four named surfaces stay the contract set).

## R10. CHANGELOG entry placement

- **Decision**: add under the existing empty `## [Unreleased]` heading a short **Support policy**
  section: engines floor 20 → 22 (EBADENGINE refusal below 22), CI validated on 22.x/24.x/26.x,
  docs aligned. No version heading, no version bump (package stays 0.13.1).
- **Rationale**: FR-009; keep-a-changelog convention already documented at the CHANGELOG top.
- **Alternatives considered**: cutting a 0.13.2/0.14.0 immediately — the brief forbids release
  ceremony; the entry rides the next scheduled release.

## R11. Constitution amendment classification

- **Decision**: PATCH amendment (1.1.0 → 1.1.1): "Technology stack" constraint text "Node.js
  engine constraint ≥ 20.0.0" → "≥ 22.0.0". Sync Impact Report header per the amendment
  procedure (removed before commit, per the procedure's own note), `Last Amended` updated,
  maintainer review on the PR.
- **Rationale**: no principle added/removed/redefined and no non-negotiable gate narrowed (not
  MAJOR); not new guidance (not MINOR) — the constraint itself is unchanged in kind, its floor
  value tracks the shipped policy (Governance: "clarifications, wording" = PATCH).
- **Alternatives considered**: MINOR (overstates: nothing was materially expanded); editing the
  number without the amendment procedure (forbidden silent deviation).

## R12. Enforcement-suite placement (SC-003 grep guard)

- **Decision**: new `tests/contract/runtime-support-policy.test.ts` implementing RC-001..RC-010
  of [contracts/runtime-support-policy.md](contracts/runtime-support-policy.md). The grep guard
  uses a positive allowlist of *active declaration files* (package.json, package-lock.json,
  README.md, CHANGELOG `[Unreleased]` region excluded as append-only history is checked
  separately, .github/workflows/*.yml, action.yml, docs/ci-enforcement.md,
  scripts/verify-package.mjs) scanned for `Node 20` / `>=20` / `node-version: 20`
  (case-insensitive), rather than a whole-repo negative grep.
- **Rationale**: a repo-wide ban would fight frozen fixtures, historical specs, and prior
  CHANGELOG entries forever; a scoped allowlist is stable, honest about its scope, and directly
  encodes the acceptance criterion "hits only in historical records".
- **Alternatives considered**: whole-repo grep with an exemption list (exemption list rots as new
  spec dirs accumulate); docs-only manual review (not automated → violates Principle VI).
