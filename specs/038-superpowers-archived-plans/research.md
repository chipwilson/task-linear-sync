# Research: Superpowers Adapter — Archived Plan Support (feature 038)

Date: 2026-12-31. Resolves every unknown in `plan.md` Technical Context and every design
question raised by `spec.md`. Code citations are against `main` at planning time (0.14.1).

## R1 — Where does `archivedPlansPolicy` live in configuration?

**Decision**: A workspace-wide `ResolvedConfig` key `archivedPlansPolicy: "include" | "exclude"`,
built-in default `"include"`, validated at config load by a dedicated module
(`src/config/archived-plans-policy.ts`) throwing the named `ArchivedPlansPolicyConfigError`;
mapped to `ExitCode.CONFIGURATION_ERROR` (3) in `src/cli/exit-codes.ts`. Its effect is scoped
to `spec-superpower` archive-root documents only.

**Rationale**: The spec names the option "the spec-superpower option … matching the
`headingTaskPolicy` precedent". In this codebase `overrides.adapters.<id>` is a
**programmatic-only lane with no config-file key** (`docs/configuration-reference.md`:
"`overrides.adapters.<id>` — programmatic lane, no config-file key"), so an adapter-lane key
could not satisfy "fails at config load with a typed error and the configuration exit code"
for file-based configuration. Both existing precedents — 031 `headingTaskPolicy` and 036
`containerIssuePolicy` — are top-level keys whose *effect* is scoped to flagged adapters,
validated at load with a typed error and exit 3 (`HeadingTaskPolicyConfigError`,
`ContainerIssuePolicyConfigError`). The feature spec's illustrative path
`adapters["spec-superpower"].archivedPlansPolicy` is therefore recorded as satisfied by the
precedent shape: workspace key, adapter-scoped effect. This is logged as amendment A-038-0.

**Alternatives considered**:
- Key under `DiscoveryOverrides.adapters["spec-superpower"]` — rejected: no config-file lane,
  load-time/exit-3 refusal impossible for file config; the overrides layer is for
  conventions (roots/grammars), not run-shaping policy.
- Programmatic-only option — rejected: fails US4 (operators configure files, not code).

## R2 — Is task identity actually root-independent today?

**Decision**: Yes — verified; move stability (FR-007/FR-008) comes for free from the existing
seed composition and needs no seed-layout change. Tests pin the equivalence.

**Rationale**: The frozen seed is `taskStableSeed = frameworkId ␀ featureName ␀ (localTaskId ??
"ordinal:filePath")` (`src/domain/task.ts`). For `spec-superpower`:
- `featureName` derives from `featureNameRule: "date-stripped-basename"` — a function of the
  filename only (`docs/superpowers/plans/2026-11-09-auth.md` → `auth`).
- `identityFileScope: true` composes the seed local-id as **basename** ␀ `Task N`
  (`composeSeedLocalTaskId` in `src/parsing/taskfile.ts` slices after the last `/`).
- The `ordinal:filePath` fallback never fires for this adapter (every task carries a
  grammar-matched `Task N` id), so no path-dependent input ever enters a superpowers seed.

Hence `docs/superpowers/plans/<stem>.md` and `docs/archive/plans/<stem>.md` produce
pairwise-identical `Stable_UUID`s for every task, exactly what US2 requires; a
durable-identity match "bypasses team/project/framework gating … so an issue moved … is never
orphaned" (constitution II). The dated **stem** remains the distinguishing identity (two dates
⇒ different basename ⇒ different UUIDs), mirroring the 0.14.0 open-spec dated-segment rule.

**Alternatives considered**:
- Compose a root tag (`live`/`archive`) into the seed — rejected: would re-key every existing
  live document and *break* move stability (the exact defect being fixed).
- Treat archive files as a distinct framework identity — rejected: splits configuration,
  governance, and identity for the same documents; violates DRY governance (FR-004).

## R3 — Simultaneous same-stem documents (both roots at once)

**Decision**: Bucket claimed `spec-superpower` files by basename across the two roots, in
ascending path order (byte-wise, the discovery iteration order). The FIRST file keeps the bare
stem identity and titles. Every ADDITIONAL file in the bucket gets (a) a derived-title
qualifier ` (<claiming base-directory>)` — e.g. ` (docs/superpowers/plans)` — and (b) the same
qualifier string composed into its seed-input local-id (seed-input only, A-018-2 posture;
`Task.localTaskId` stays the bare `Task N`). Computation happens in discovery (which sees the
whole claimed set) and is threaded into `parseTaskFile` per file; live files in a
single-occurrence set get no qualifier and stay byte-identical (SC-005).

**Rationale**: R2's root-independence means two same-basename documents yield **identical**
`Stable_UUID`s — constitution II declares duplicate UUIDs a hard integrity failure, and the
engine's repository-side scan already refuses document-kind collisions
(`DocumentIdentityCollisionError`, `src/engine/build.ts`). Dropping either document is
forbidden (FR-009), so identity must distinguish them while the duplicate persists — and only
the claiming root can distinguish same-basename files. Qualifying "all but the first,
ascending path order" is exactly the 031 same-title qualification posture
(`rollupTitleQualifiers`), adapted with a **root qualifier** because the 031 fallback
` (<basename>)` is degenerate when the basenames are identical. Determinism holds: the winner
is a pure function of the claimed set; while a duplicate exists the archive path
(`docs/archive/plans/…`) sorts before the live path (`docs/superpowers/plans/…`) and holds the
bare identity; resolving the duplicate in EITHER direction restores the survivor to the bare
stem identity (spec US2 scenario 4) — which is the identity the tracker already holds for a
completed-then-reunarchived document. Transient churn is inherent (one stem cannot carry two
root-independent identities twice at once) and is made visible through the duplicate-title
census, which now sees both roots (FR-013).

**Alternatives considered**:
- Hard-abort the run on same-basename claims (`DocumentIdentityCollisionError` extended to
  heading tasks) — rejected: violates FR-009 ("without dropping either" — an abort drops both
  and blocks the honest in-flight state where someone copies before deleting).
- Qualify both documents symmetrically — rejected: would re-key the existing tracker row for
  the document that did not move; the first-in-path-order exemption keeps at least one
  document on the bare identity in every transient state.
- Include the full relative path in all seeds — rejected: destroys move stability (R2).

## R4 — Where is the policy enforced, and what counts toward the observation?

**Decision**: In `src/discovery/discover.ts`, after claim and **before any file read**: claimed
files whose adapter is `spec-superpower` and whose path is beneath the archive root are
removed from the result when the resolved policy is `"exclude"`, and collected (ascending,
repository-relative POSIX paths) into a new optional `DiscoveryResult.excludedArchivedPlans`.
Under `"include"` (default) the field is not produced. Nothing else counts toward it:
directory-skip exclusions (templates, `skipDirectories`) prune the traversal before claims
exist, and placeholder exclusions are per-task parse exclusions inside claimed (synced) files.

**Rationale**: Discovery is the single lane every surface consumes (plan, apply, inventory,
MCP, CI) — one filter keeps all surfaces honest (constitution V). Skipping before read also
means "excluded" never touches file contents, preserving the read posture and determinism.
Template/placeholder posture (FR-012): traversal already skips pooled
`frameworkSpecificExclusions` of enabled adapters at ANY depth — the built-in `templates`
bare entry (open-spec, 0.14.0) and the kiro settings prefix already cover
`…/docs/archive/plans/templates/…` today, so the exclusion "rides along unchanged" with zero
new code; and those never-claimed files are absent from the observation, matching the spec
edge case ("never an archived plan"). A placeholder-content plan (empty titles after
HTML-comment removal) is a claimed, parsed document — it syncs (or is excluded) exactly like
any archive document and its tasks carry the existing `reason: "placeholder"` exclusions.

**Alternatives considered**:
- Filter in the engine's build stage — rejected: other discovery consumers (inventory/MCP)
  would silently keep seeing excluded files, re-creating a "silent zero" on other surfaces.
- Count traversal-skipped files toward the observation — rejected: conflates policy exclusion
  with built-in hygiene and would inflate the count with documents that were never plans.

## R5 — How does the observation reach the reports?

**Decision**: One absent-means-absent projection `archivedPlanExclusions?: { count: number;
files: readonly string[] }` on the plan JSON and on the run report (markdown section `##
Archived Plan Exclusions`), copied verbatim from `DiscoveryResult` during plan build; present
iff `count ≥ 1` (mirroring `acceptedCreateLosses`: absent projection or zero ⇒ the field is
omitted, never an empty object). Filenames are repository-relative paths screened with the
report through the existing `Security_Screener` lane. Plan-JSON schema amendment logged as
A-038-2.

**Rationale**: The report is a frozen 002 schema; the accepted-change path is a logged
amendment. The `{count, files}` shape matches both the census entries and the
acceptedCreateLosses precedent and answers the honesty requirement literally: "N archived
plans excluded by archivedPlansPolicy, with the filenames listed". Read-only surfaces
(plan/check) display it too — discovery produced it, no mutation involved.

**Alternatives considered**:
- A free-text "adapter note" string — rejected: not machine-readable for CI enforcement or
  the history web page, and unparseable honesty.
- Reuse `duplicateTitleCensus`/diagnostics fields — rejected: wrong semantics (census counts
  planned entries; diagnostics are path-condition findings, not policy statements).

## R6 — Detection and eligibility

**Decision**: `specSuperpowerConventions.baseDirectories` and `detection.pathPrefixes` each
gain `docs/archive/plans/` (both lists are already arrays; `isBeneathDirectory` matches
beneath-any-depth exactly like the live root). No new marker files; detection stays
path-only. An empty or absent archive root adds nothing observable; a repo with neither root
stays unclaimed by the identity, with the generic-fallback posture unchanged (the date glob
lives in this adapter's patterns only, 018 Rule 2).

**Rationale**: The conventions layer already resolves any number of roots; the change is a
row edit, and detection defaults to the base-directory list when omitted
(`src/discovery/conventions.ts`), so the two lists stay coherent by construction. Under
`"exclude"`, archive-only repos remain *eligible* (the root exists and is claimed, then the
claims are policy-excluded) — this is what makes the observation reportable at all, and is the
whole point of the honesty requirement.

**Alternatives considered**: A separate `archiveDirectories` conventions member — rejected:
every consumer of `baseDirectories` (claiming, feature-name rule scope, qualification,
reporting) would need a second code path for no behavioral gain; multi-root is already an
array-shaped concept.

## R7 — Compatibility posture and release mechanics

**Decision**: Ship in **0.15.0** (minor) with the default `"include"` shipped per the 0.14.0
precedent. CHANGELOG states: (a) repos with archived plans gain features/tasks on the next
sync — purely ADDITIVE rows (existing live identities' seed inputs are unchanged, so
no re-keying of existing rows occurs from this feature alone); (b) the documented
durable-anchor-miss posture applies in the one identity-changing case — a simultaneous
same-stem duplicate, where the non-first document is qualified while the duplicate persists
and un-qualified once it resolves; (c) no migration flag and no compatibility mode.

**Rationale**: Mirrors the accepted 031 posture ("behavior-shaping default shipped in a minor
with documented re-key/anchor-miss posture") that the spec cites. Truthfulness matters more
than brevity here: live-plan identities do NOT re-key (verified R2), and saying otherwise
would mislead maintainers; only the duplicate-transient state changes identities, and it
converges when the repo settles into one-copy-per-stem.

**Alternatives considered**:
- Default `"exclude"` (opt-in archives) — rejected: the spec mandates `"include"`, and it is
  the honest default for a tool whose job is to see the user's task records.
- A migration/pre-seed tool — explicitly out of scope per spec.

## R8 — Documentation and consistency pins that must move together

**Decision**: The same change updates — and the contract tests re-pin —
`tests/contract/framework-support-consistency.test.ts` expectations, the README
`### Spec Superpowers` subsection and overview-table row (the archive root and policy stated
plainly), `docs/framework-adapters.md`, `docs/discovery.md`, `docs/configuration.md`,
`docs/configuration-reference.md` (new key row), `docs/framework-naming-conventions.md`
(spec-superpower row gains the archive-segment entry: `docs/archive/plans/2026-11-09-auth.md`
→ `auth`; `plans`/`archive` never name a feature), the amended 018 contract
(`specs/018-spec-superpower-adapter/contracts/spec-superpower-adapter.md`, Rules 2/6/7), the
frozen-surface snapshot (new config key + new plan/report field), and
`docs/contract-amendments.md` (A-038-0/1/2).

**Rationale**: 018 Rule 9 established the doc-pinning invariant; the 031/036 policy precedents
each added a configuration-reference row in the same change. The frozen-surface snapshot is
the machine check that the new config key and report field are declared, not drifted.

**Alternatives considered**: Docs in a follow-up commit — rejected by the documentation-duty
gate (constitution: docs update lands with the public-surface change).
