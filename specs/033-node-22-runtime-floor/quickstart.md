# Quickstart: Validating the Node 22 Runtime Support Floor

**Plan**: [plan.md](plan.md) | **Contract**: [contracts/runtime-support-policy.md](contracts/runtime-support-policy.md)

Runnable validation scenarios that exercise every success criterion (SC-001..SC-006). Rules RC-nnn
referenced below are defined in the contract document.

## Prerequisites

- Node.js 22.x, 24.x, and 26.x available locally (e.g. via `nvm install 22 24 26`); Node 20.x
  additionally for the refusal scenario (SC-002).
- npm as bundled with each runtime (npm ≥ 7 supports `--engine-strict`).
- One-time maintainer step (SC-001, outside the repo): in GitHub branch protection, mark the three
  `validate (22.x / 24.x / 26.x)` matrix checks + `release-dry-run` as required.

## 1. Full gate suite on each supported line (SC-001, SC-006 — RC-011)

```bash
for v in 22 24 26; do
  nvm use $v
  npm ci
  npm run lint && npm run build && npm run typecheck
  npm test          # coverage thresholds 80/70/80 enforce on EVERY leg now
done
```

**Expected**: install + gates green on all three lines; no "supports no coverage thresholds"
fallback message anywhere (every ≥22 runtime enforces the gate — FR-012).

## 2. Install-time refusal on the EOL runtime (SC-002 — RC-001, RC-011)

```bash
nvm use 20
npm pack                                    # produces task-linear-sync-0.13.1.tgz
cd "$(mktemp -d)" && npm init -y >/dev/null
npm install --engine-strict /path/to/task-linear-sync-0.13.1.tgz   # expected: FAIL
npm install /path/to/task-linear-sync-0.13.1.tgz                   # expected: WARN
```

**Expected**: with `--engine-strict`, nonzero exit and an `EBADENGINE` error naming
`">=22.0.0"` and the running v20 version, before any tool code runs; without it, the same
EBADENGINE details surface as a warning and the install completes (enforcement posture is the
consumer's choice — research R3).

## 3. Stale-floor grep guard (SC-003 — RC-005)

```bash
grep -rniE "node ?20|>=20|node-version: ?20" \
  package.json package-lock.json README.md action.yml \
  .github/workflows/*.yml docs/ci-enforcement.md scripts/verify-package.mjs
# must print nothing; then show the exempt historical trail is untouched:
git diff --name-only HEAD -- docs/validation-002.md tests/fixtures | grep . && echo "VIOLATION" || echo "history untouched"
```

**Expected**: zero matches in active-declaration files; remaining repo-wide mentions live only in
historical validation records, prior CHANGELOG entries, frozen fixtures, and archived specs.

## 4. Contract suite (SC-004, SC-005 — RC-001..RC-010)

```bash
nvm use 22
node scripts/run-tests.mjs --tier contract
```

**Expected**: green, including the new `runtime-support-policy.test.ts` (policy agreement across
manifest / lockfile / workflows / README / packed README / ci-enforcement example / versioning
section / CHANGELOG `[Unreleased]` entry / self-check floor assertions) and the updated
`archive-verification` and `release-pipeline` assertions (dry-run leg pinned `"24.x"`).

## 5. Published surfaces smoke on each line (SC-001 — RC-011)

```bash
for v in 22 24 26; do
  nvm use $v
  node dist/cli/main.js --version                                        # CLI surface: exits 0, prints version
  node -e "import('./dist/index.js').then(m=>{if(!Object.keys(m).length)process.exit(1)})"  # engine boots, exports present
  node dist/ci/main.js; echo "ci-mode exit: $?"                          # CI wrapper boots in a config-less dir and
done                                                                    # exits with the documented configuration-problem diagnostic
```

**Expected**: identical behavior on all three lines. Note: neither the CLI's subcommands nor the
CI-mode entry accept `--help` (strict argument validation — an unknown flag is a configuration
problem, per the published exit-code maps); the smoke proves startup + gating, not help text.
The CI matrix already runs the full suite per leg; this is the quick human smoke of every
published entry point.

## 6. Release-free record (SC-005 — RC-009)

```bash
node -p "require('./package.json').version"   # expect the current released version (0.14.0 at feature time) — unchanged by this feature
sed -n '/## \[Unreleased\]/,/## \[0\.14\.0\]/p' CHANGELOG.md | grep -i "floor 22"
```

**Expected**: version equals the latest released CHANGELOG heading (this feature bumped
nothing); the support-policy entry sits under `[Unreleased]` only — no new version heading, no
tag, no publish (the release rehearsal job still publishes nothing, now on the 24.x
publisher-mirror leg).

## 7. Governance alignment (FR-013)

Confirm `.specify/memory/constitution.md` "Technology stack" reads "Node.js engine constraint
≥ 22.0.0", its version line shows the PATCH amendment, and the PR body carries the Sync Impact
Report (per the amendment procedure the SIR is scratch and does not remain in the committed file).

## Validation evidence

- **T001 (2026-12-30, Node v22.14.0 / npm 10.9.2)**: baseline before any edit — lint, build,
  typecheck green; `npm test` **2286/2286 pass**, coverage 81.31/82.69/81.90 (thresholds enforced).
- **T013 (maintainer step, outside the repo)**: on merge of PR → main, branch protection for
  `main` must require status checks `validate (22.x)`, `validate (24.x)`, `validate (26.x)` and
  `release-dry-run` (the validate job was previously a 2-leg matrix, so the old required checks —
  if pinned per-leg — go stale when the matrix changes; verify the list after the first PR run).
- **T008 / §2 (2026-12-30, real Node v20.19.0 / npm 10.8.2 binary from nodejs.org)**:
  `npm pack` → `task-linear-sync-0.13.1.tgz`;
  - `npm install --engine-strict <tgz>` → **exit 1** with
    `npm error code EBADENGINE … Required: {"node":">=22.0.0"} … Actual: {"npm":"10.8.2","node":"v20.19.0"}`
    — refusal names the floor and the running version before any tool code runs. ✅ SC-002
  - plain `npm install <tgz>` → exit 0 with `npm warn EBADENGINE … required: { node: '>=22.0.0' },
    current: { node: 'v20.19.0' }` — warning carries the same details (enforcement posture is the
    consumer's choice, research R3). ✅ US2 scenario 2
- **Matrix-leg acceptance (positive half)**: automated by CI — `npm ci` + full gates on each of
  22.x/24.x/26.x (§1); local leg 22.x additionally proven by T001/T022 runs.
- **T020 (2026-12-30)**: `git diff --name-only main -- docs/validation-002.md tests/fixtures
  action.yml .github/workflows/release.yml` → **empty**; historical records, frozen fixtures,
  `action.yml`, and `release.yml` are byte-identical to `main` (FR-011). ✅
- **Merged-red reproduction (2026-12-30)**: `main` run 52642035620 — job `Lint, typecheck, build,
  test (20.x)` **failure** with annotation *"Node.js 20 is deprecated … forced to run on Node.js
  24"* (Actions runner deprecation), and `fail-fast` cancelled the healthy `24.x` leg. Confirms
  SC-001's "deprecated-runner failure gone": this PR drops the EOL leg and sets `fail-fast: false`.
- **Branch rebase (2026-12-30)**: `origin/main` advanced to 0.14.0 (PR #53) mid-feature; the
  branch merged it. `package.json` auto-merged (version 0.14.0 + floor 22.0.0); CHANGELOG kept the
  `[Unreleased]` entry with the new `[0.14.0]` release section below it; README kept main's 0.14.0
  wording + this feature's "Node 22 or newer" line. `package-lock.json` refreshed to the 0.14.0
  version (was stale at 0.6.0) while keeping engines `">=22.0.0"`.
- **Renumber 032 → 033 (2026-12-30)**: number 032 is claimed by the in-flight
  `032-accepted-create-receipts` (worktree `eager-panda`); branch, spec dir, and all live
  references renumbered; PR #54 closed in favor of PR #55.
- **CI on PR #55 (head `b8c6eec`, run 52818116661, 2026-12-30)**: ALL FOUR CHECKS PASS —
  `Lint, typecheck, build, test (22.x)` 7m25s · `(24.x)` 7m1s · `(26.x)` 7m42s ·
  `Release gate rehearsal (publishes nothing)` 7m48s. SC-001 on the PR: three supported lines
  green, zero EOL runners, no deprecated-runner warning. ✅
- **T022 / §1+§5 local three-line run (2026-12-30, merged+renumbered tree)**: `npm test` on
  **v22.14.0, v24.24.0, v26.15.1** — all exit 0 with coverage thresholds enforced; identical
  suite shape (2308 top-level / 2355 incl. nested subtests, **0 fail** each; Node ≥ 24 reports in
  the spec reporter, Node 22 in TAP — format difference only); coverage-fallback message count 0
  on every runtime (gate enforced everywhere, FR-012). Surface smoke on all three: CLI
  `--version` → `task-linear-sync 0.14.0` exit 0; engine import → 69 exports; CI-mode entry boots
  and emits the documented configuration-problem diagnostic without a config file. ✅ SC-001/SC-006
