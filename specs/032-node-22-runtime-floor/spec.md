# Feature Specification: Node.js Runtime Support Floor Moves from 20 to 22

**Feature Branch**: `032-node-22-runtime-floor`

**Created**: 2026-12-30

**Status**: Draft

**Input**: User description: "Supported Node.js versions 22 / 24 / 26. Move the runtime support floor from Node 20 to Node 22 and test on every currently supported LTS line. This is a feature, not a release: it lands in the CHANGELOG [Unreleased] section and triggers no version bump or release ceremony. Background: Node.js 20 'Iron' is End-of-Life (last release 2026-03-24 per the official Node.js release schedule). The repository still supports and tests on it — package.json declares engines.node '>=20.0.0', the README says 'Requires Node 20 or newer', docs/ci-enforcement.md's example workflow pins node-version: 20, and the CI workflow runs on Node 20, which now fails builds on main because the runner's runtime is deprecated. As of today the only non-EOL Node.js lines are the LTS lines 22 'Jod' (Maintenance LTS, EOL April 2027), 24 'Krypton' (Maintenance LTS, EOL April 2028), and 26 'Lithium' (Active LTS). Odd-numbered Current lines are supported six months and are never production targets; the project's own guidance is to support LTS only. [full text retained verbatim in the triggering request]"

## Introduction

Node.js 20 "Iron" reached End-of-Life (last release 2026-03-24 per the official Node.js release schedule), yet the project still declares, documents, and validates against it: the package's runtime declaration sets a floor of 20, the README prerequisite says "Requires Node 20 or newer", the CI-enforcement documentation's example workflow pins Node 20, and the CI pipeline itself runs part of its gates on Node 20 — which now fails builds on the main branch because that runner's runtime is deprecated. As of this feature's date, the only non-EOL Node.js lines are the LTS lines 22 "Jod" (Maintenance LTS, EOL April 2027), 24 "Krypton" (Maintenance LTS, EOL April 2028), and 26 "Lithium" (Active LTS). Odd-numbered Current lines receive only six months of support and are never production targets; the project's own guidance is to support LTS lines only.

This feature raises the runtime support floor to Node 22 and validates on exactly the currently supported LTS lines (22, 24, 26), across four coordinated surfaces: the package's declared runtime requirement, the CI validation matrix, all forward-looking documentation, and the CHANGELOG. It is a **support-policy change, not a release**: it lands under the CHANGELOG's `[Unreleased]` heading with no version bump and no release ceremony, and it adopts no new language or runtime features and triggers no dependency upgrades. Historical records — validation reports that say "validated on Node 20", frozen test-fixture content, and prior CHANGELOG entries — are appended to, never edited, and stay verbatim.

### User Story 1 - Consumers on supported runtimes keep working, now and on future lines (Priority: P1)

As a user who installs and runs the published tool (CLI, engine, CI-enforcement mode) on any currently supported Node.js runtime — today 22.x, 24.x, or 26.x — every published surface works exactly as before. The support declaration is a **floor, not a ceiling**: when a future Node.js line appears (28, 30, …), installs on it are not blocked, because the code runs fine on it and no per-line exception list would need updating.

**Why this priority**: This is the zero-regression guarantee. Nothing about the feature should break or exclude any user who is on a runtime that is still supported; if this fails, the change cannot ship at all.

**Independent Test**: Install the package from a clean checkout on each of Node 22.x, 24.x, and 26.x, run the full published surface set (CLI command, programmatic engine, CI-enforcement mode), and confirm success on each line; additionally confirm the declaration admits any hypothetical version ≥ 22 (no upper bound, no per-line enumeration).

**Acceptance Scenarios**:

1. **Given** a machine running Node 22.x, 24.x, or 26.x, **When** the user installs the package and exercises the CLI, engine, and CI-enforcement mode, **Then** installation succeeds and every surface behaves as documented.
2. **Given** the package's declared runtime requirement, **When** evaluated against any Node.js version ≥ 22 (including a future major line not yet released), **Then** the requirement is satisfied — the declaration names only a minimum, never a maximum or an enumerated set of allowed lines.
3. **Given** the CI pipeline on this change, **When** the validation gates complete, **Then** there is a green verdict for each of the three supported lines (22.x, 24.x, 26.x) and none of the jobs ran on an end-of-life runtime.

---

### User Story 2 - Consumers on unsupported runtimes get a clear, early refusal (Priority: P2)

As a user pinned to Node 20 or older, I want my package manager to refuse the install up front with an explicit engine error naming the ">=22" floor, rather than letting me install and then hit an obscure runtime failure on a runtime that no longer receives security patches.

**Why this priority**: This is the change's user-facing purpose — converting a silent, late, hard-to-diagnose failure into an immediate, actionable message. It matters most to the affected (EOL-runtime) population, but it is downstream of the floor declaration validated in US1.

**Independent Test**: Attempt an install of the package on Node 20 with engine enforcement active and observe a refusal error (EBADENGINE) whose text names ">=22"; repeat on Node 22/24/26 and observe success.

**Acceptance Scenarios**:

1. **Given** a machine running Node 20 (or older), **When** the user installs the package with the package manager's engine enforcement active, **Then** the install is refused with an EBADENGINE-style error whose message names the ">=22" requirement, before any code executes.
2. **Given** a package manager configured not to enforce engines, **When** a Node 20 user installs, **Then** the declared requirement still surfaces as an engine warning naming the floor (the declaration is the contract; enforcement posture is the consumer's choice).
3. **Given** an install refused on Node 20, **When** the user reads the error, **Then** it states both the required range and the version actually in use, so the remedy ("upgrade to Node 22 or newer") is obvious.

---

### User Story 3 - Maintainers see CI verdicts on exactly the runtimes users can be on (Priority: P2)

As a maintainer, I want CI to validate the full merge-blocking gate set on each supported LTS line — 22.x, 24.x, and 26.x — and on nothing else, so that every red build is actionable and no job ever burns time (or fails spuriously, as the deprecated Node 20 runner now does on main) on a runtime nobody can legally still be running.

**Why this priority**: This restores a trustworthy, green main branch (the deprecated-runner failure is the motivating defect) and keeps the validation signal honest. It co-drives P1's guarantee — the three green lines are the evidence that supported users are covered.

**Independent Test**: On a change containing only this feature's CI edits, observe exactly three validation runs (22.x, 24.x, 26.x), all executing the full gates (locked-manifest install, lint, type-check, build, test suite with quality gates) and all required before merge; grep the workflow definitions for any end-of-life or non-LTS runtime pin and find none.

**Acceptance Scenarios**:

1. **Given** a pull request, **When** CI runs, **Then** the full validation gate set runs once per supported line (22.x, 24.x, 26.x) and all three verdicts are merge-blocking (any single red blocks merge).
2. **Given** every workflow job in the repository (validation, release rehearsal, and any other job), **When** the workflow definitions are inspected, **Then** each job runs on a supported runtime line and no job pins an EOL runtime, a Current/odd-numbered line, or an Alpha build.
3. **Given** the current deprecated-runner failure on main caused by the Node 20 job, **When** this change lands, **Then** main builds green and that failure mode can no longer recur.
4. **Given** a quality gate such as coverage-threshold enforcement, **When** CI runs on a supported line whose runtime can enforce it, **Then** the gate is enforced there (no supported leg silently drops the gate as the old oldest-runtime leg did).

---

### User Story 4 - Every forward-looking document and record states one identical support policy (Priority: P3)

As a reader of the project's materials — README, the README shipped inside the published package tarball, the CI-enforcement guide's example workflow, the versioning policy, or the CHANGELOG — I find the same policy everywhere: support covers all non-EOL Node.js LTS lines, the floor is 22, the floor rises as lines reach EOL, and raising the floor is not treated as a breaking change for consumers on supported runtimes. Nothing forward-looking still claims Node 20 is supported; every historical record still says what it said at the time.

**Why this priority**: Documentation truthfulness sustains the policy after the mechanical change lands and prevents the next drift; it is important but follow-on relative to the functional guarantees.

**Independent Test**: Grep the repository for the retired declarations ("Node 20", ">=20", "node-version: 20") and confirm the only remaining hits are historical records (validation reports, frozen fixture content) and prior CHANGELOG entries; diff the shipped README wording against the repository README; read the versioning doc's runtime-support paragraph and the CHANGELOG `[Unreleased]` entry and confirm they describe one and the same policy.

**Acceptance Scenarios**:

1. **Given** the repository README and the package README shipped in the tarball, **When** their prerequisite statements are compared, **Then** both read "Requires Node 22 or newer" with identical wording.
2. **Given** the CI-enforcement guide's example workflow, **When** a reader copies it, **Then** it exercises the supported matrix (Node 22.x, 24.x, 26.x), not a single retired version.
3. **Given** the versioning documentation, **When** a contributor asks "when do you drop a Node line?", **Then** a runtime-support policy paragraph answers: support equals all non-EOL Node.js LTS lines; a line is dropped in a regular feature change once it reaches end of life; raising the floor is not a breaking change for consumers on supported runtimes.
4. **Given** the CHANGELOG, **When** this change is recorded, **Then** the entry sits under `[Unreleased]` as a support-policy change (engines floor 22) and no new version heading, version bump, or release is produced by this feature.
5. **Given** a repository-wide search for "Node 20", ">=20", and "node-version: 20", **When** results are reviewed, **Then** every hit is a historical validation record, frozen synthetic fixture content, or a prior CHANGELOG entry — no active support declaration, workflow, or self-check still asserts the retired floor.

---

### Edge Cases

- **Future Node.js lines**: a consumer on a not-yet-released line (e.g., Node 28) must not be blocked; a union of per-line ranges (such as "^22 || ^24 || ^26") would wrongly exclude them and is explicitly prohibited by this feature.
- **Package managers that only warn**: when engine enforcement is off, the consumer sees a warning naming the floor rather than a hard refusal; the feature's guarantee is that the declared constraint is present and machine-readable, and refusal behavior follows the consumer's enforcement posture.
- **Non-validation workflow jobs**: the release-rehearsal job currently pinned to Node 20 is in scope — leaving it would keep an EOL runtime in CI and contradict the stated policy.
- **Coverage-quality-gate fallback**: the test harness today disables coverage instrumentation on the oldest CI leg because that legacy runtime cannot enforce thresholds. After this change every CI leg runs a runtime that can enforce gates; the gate must not be silently weakened on any supported leg.
- **Historical and frozen content**: validation reports that recorded "validated on Node 20", synthetic test-fixture documents containing "Node 20" text (frozen inputs whose content is load-bearing for parsing/discovery tests), and prior CHANGELOG entries stay verbatim — history is appended to, never edited.
- **Governance conflict**: the constitution's technology-stack constraint currently states a "Node.js engine constraint ≥ 20.0.0". Under the project's governance, an artifact that conflicts with the constitution must be corrected or met with a documented amendment — so the constitution is amended in the same change rather than silently contradicted.
- **Mechanical lockfile drift**: the lockfile's copy of the runtime declaration updates as a mechanical consequence of the package declaration change; this is bookkeeping, not an independent decision.
- **Node 22's own EOL (April 2027)**: the policy paragraph must make it obvious that 22 itself will be dropped by a future regular feature change, without this feature pre-authoring that removal.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The package's declared runtime requirement MUST state a minimum of Node 22 (">=22.0.0") — an open-ended floor admitting every current and future line at or above 22 — and MUST NOT be an enumerated union of the supported lines.
- **FR-002**: Consumers on Node 20 or older MUST receive an up-front install-time signal from their package manager: a refusal error (EBADENGINE) naming the ">=22" requirement and the consumer's current version when engines are enforced, and at minimum an equivalent engine warning naming the floor when they are not; consumers on Node ≥ 22 MUST install without friction.
- **FR-003**: Every published surface (CLI, programmatic engine, CI-enforcement mode) MUST run correctly on each currently supported LTS line (22.x, 24.x, 26.x).
- **FR-004**: The CI pipeline MUST run the full merge-blocking validation gate set (locked-manifest install, lint, type-check, build, full test suite with quality gates) on each of Node 22.x, 24.x, and 26.x, with all three verdicts required to merge; it MUST NOT run any job on an end-of-life runtime, and MUST NOT add Current/odd-numbered or Alpha runtime jobs.
- **FR-005**: Every job in every repository workflow — including the release-rehearsal job — MUST run on a supported runtime line.
- **FR-006**: The README prerequisite MUST read "Requires Node 22 or newer", and the README shipped inside the published package tarball MUST carry identical wording.
- **FR-007**: The CI-enforcement guide's example workflow MUST demonstrate the supported matrix (Node 22.x, 24.x, 26.x).
- **FR-008**: The versioning documentation MUST state the runtime support policy in one paragraph: support equals all non-EOL Node.js LTS lines; a line is dropped in a regular feature change once it reaches end of life; raising the floor is not treated as a breaking change for consumers on supported runtimes.
- **FR-009**: The CHANGELOG MUST record this under `[Unreleased]` as a support-policy change (engines floor 22); the feature MUST NOT create a new version heading, bump any version, or trigger release activity.
- **FR-010**: Every automated self-check that asserts the declared runtime floor, the shipped package contents, or the workflow shape MUST assert the new policy, so the repository cannot silently drift back to the retired floor.
- **FR-011**: Historical validation records, frozen synthetic test-fixture content, and prior CHANGELOG entries that mention Node 20 MUST remain unedited and verbatim.
- **FR-012**: Coverage and other quality gates MUST remain merge-blocking on every supported CI leg whose runtime is capable of enforcing them; no supported leg may silently run without a gate that the runtime could enforce.
- **FR-013**: The constitution's technology-stack constraint (currently "Node.js engine constraint ≥ 20.0.0") MUST be brought into alignment with the new floor via the constitution's documented amendment procedure within this change; no active governance text may contradict the shipped policy.

### Key Entities

- **Runtime Support Policy**: The project-level rule binding support to Node.js LTS lifecycle status — the set of supported lines is exactly the non-EOL LTS lines; each line is dropped by a regular feature change at its EOL; the floor is the minimum of the supported set (22 as of this feature). Recorded in the versioning documentation.
- **Supported Runtime Line**: A Node.js major line with LTS status and a non-EOL state (attributes: line number, LTS status, EOL date, in-support yes/no). As of 2026-12-30: 22 "Jod" (Maintenance LTS, EOL 2027-04), 24 "Krypton" (Maintenance LTS, EOL 2028-04), 26 "Lithium" (Active LTS); 20 "Iron" is EOL (last release 2026-03-24).
- **Declared Runtime Floor**: The single machine-readable minimum version published with the package (">=22.0.0"), consumed by package managers for install-time compatibility signals and asserted by the repository's self-checks (FR-010).
- **Validation Matrix**: The set of runtime lines CI exercises the full gate set on — equal by definition to the Supported Runtime Line set, so a CI red is always a runtime a consumer could legally be on.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: CI on this change reports a green full-gate verdict on each of the three supported runtime lines (22.x, 24.x, 26.x) and runs on zero end-of-life runtimes; the deprecated-runner failure on the main branch is gone and cannot recur.
- **SC-002**: 100% of clean installs attempted on the three supported lines succeed and every published surface runs on each; an install attempt on Node 20 with engine enforcement produces a refusal message that names the ">=22" floor and the consumer's current version, before any tool code executes.
- **SC-003**: A repository-wide search for the retired declarations ("Node 20", ">=20", "node-version: 20") returns zero hits in active support declarations, workflows, or self-checks — remaining hits are exclusively historical validation records, frozen fixture content, and prior CHANGELOG entries.
- **SC-004**: The four forward-looking documentation surfaces (repository README, shipped package README, CI-enforcement guide, versioning policy) all state one identical policy — all non-EOL LTS lines, floor 22 — with the two READMEs word-for-word identical.
- **SC-005**: The change is recorded under the CHANGELOG's `[Unreleased]` section and the project's published version is unchanged by this feature (no new release, no version bump).
- **SC-006**: Every quality gate previously enforced remains merge-blocking on at least the same CI legs as before, and the merge-blocking set covers all three supported runtime lines (up from the previous partial coverage).

## Assumptions

- The supported set as of the feature date (2026-12-30) is Node.js 22.x, 24.x, and 26.x, per the official Node.js release schedule cited in the feature description; no odd-numbered Current line is ever a support or testing target.
- Engine-enforcement posture belongs to the consumer's package manager: npm refuses installs (EBADENGINE) when engine enforcement is enabled and otherwise warns; this feature guarantees the declaration is correct and machine-readable so both behaviors carry the ">=22" floor — matching the acceptance wording "npm install on Node 20 refuses with EBADENGINE naming '>=22'".
- The repository README is the README shipped in the package tarball (the package manifest already includes it), so "identical wording" is achieved by keeping one source of truth; FR-006/SC-004 still verify the shipped artifact.
- Synthetic test-fixture worlds that mention "Node 20" are frozen consumer-repo inputs whose exact content is load-bearing for parsing/discovery tests; they are treated like historical validation records — verbatim, and the SC-003 search exemption covers them as frozen content, not active support declarations.
- The lockfile's embedded copy of the runtime declaration refreshes mechanically with the package declaration and needs no separate decision.
- The constitution conflict (technology-stack constraint naming "≥ 20.0.0") is resolved by a documented amendment per the constitution's own governance, keeping Principle VI (acceptance criteria enforced by automated tests) and the merge-blocking pipeline requirement intact — the matrix simply runs the same gates on three lines instead of two.
- The test harness's existing capability probe for old runtimes (which skips coverage instrumentation where unsupported) stays as defensive capability detection, but after this change no CI leg depends on it, so no supported leg loses gate enforcement (FR-012).
- Out of scope, per the feature description: adopting newer language/runtime features, dependency upgrades driven by this change, and editing historical validation records.

## Constitution Compliance Review

Per the constitution's compliance-review governance, this specification was checked against all six principles and the additional constraints. No principle is in tension except one **documented conflict**: the "Technology stack" additional constraint pins "Node.js engine constraint ≥ 20.0.0", which this feature supersedes; FR-013 resolves it via the constitution's amendment procedure (Sync Impact Report + maintainer review) rather than silent deviation. Principle VI (test-first) and the merge-blocking-pipeline requirement are preserved and strengthened: the same merge-blocking gate set runs on three supported lines, and FR-010 extends the automated self-checks to the new policy.
