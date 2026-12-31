# Contract: `spec-superpower` archive root — roots, naming, identity, move stability (feature 038)

Noted in `docs/contract-amendments.md` as **A-038-1**, amending
`specs/018-spec-superpower-adapter/contracts/spec-superpower-adapter.md` Rules 2 (detection),
6 (stable identity), and 7 (configuration) in place. Mirrors research R2/R3/R6 and
data-model §2–§4, §6.

## C1. Roots and eligibility (amends 018 Rule 2)

1. The identity binds TWO plan roots: live `docs/superpowers/plans/` and archive
   `docs/archive/plans/`, each beneath-any-depth. `baseDirectories` and
   `detection.pathPrefixes` enumerate both; detection stays path-only (no siblings, no
   markers).
2. A repo containing only the archive root is an eligible, parseable `spec-superpower` repo;
   a repo containing neither root is unclaimed by this identity (generic-fallback posture for
   date-named Markdown elsewhere is unchanged — 018 Rule 2 consequences preserved).
3. The claim predicate is unchanged in shape: basename matches the dated glob
   `[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]-*.md` AND the path is beneath one of the two
   roots. Non-plan siblings under `docs/archive/` (e.g. `docs/archive/specs/`) are claimed by
   nothing.

## C2. Feature naming (extends 018 Rule 3/014 open-spec principle)

1. `featureName` remains `date-stripped-basename` — a function of the filename ONLY, applied
   identically under both roots. The words `plans` and `archive` NEVER become feature names;
   `docs/archive/plans/2026-11-09-auth.md` → `auth`.
2. The dated stem remains the distinguishing identity: same name on two dates ⇒ two distinct
   features (existing A-018-2 consequence, now spanning both roots).

## C3. Identity and move stability (amends 018 Rule 6; stable-UUID inputs)

1. Seed inputs for a task in a claimed document (single-occurrence stem):
   `spec-superpower ␀ <date-stripped stem> ␀ ("<task-file basename> ␀ Task N")` — BYTE-IDENTICAL
   whether the file lives under the live root or the archive root (no directory segment enters
   the seed; the `ordinal:filePath` fallback never fires for this identity).
2. Consequence (move stability): moving a synced plan document between the two roots with its
   filename stem unchanged MUST re-derive identical `Stable_UUID`s, so the next apply run
   performs field updates on the existing carriers — zero feature creates and zero deletes
   attributed to the move; the durable-identity match posture (constitution II) forbids
   orphaning.
3. `taskStableSeed` and its frozen layout are UNCHANGED; the only seed-input change in this
   feature is the C4 qualifier, present exactly while a same-stem duplicate exists.

## C4. Simultaneous same-stem duplicates (new; extends the 031 C3.2 qualification posture)

1. All claimed files sharing one basename across the two roots form one bucket, ordered
   ascending by repository-relative path. The FIRST file keeps the bare C3 identity and
   unmodified titles.
2. Every additional file gets a file-scoped qualifier ` (<claiming base-directory>)`
   (e.g. ` (docs/superpowers/plans)`) appended to its derived base titles (never a repository
   line — 031 posture) AND composed into its seed local-id between basename and `Task N`
   (seed-input only; `Task.localTaskId` stays the bare `Task N`).
3. No document is dropped; no two tasks share a `Stable_UUID` in any run. When the bucket
   shrinks back to one file, the survivor reverts to the bare stem identity (rank-0 rule).
4. Assignment is recomputed per run and is a pure function of the claimed set (determinism);
   the duplicate-title census sees the qualified titles across both roots (FR-013).
5. This is the feature's ONLY identity-input-changing case; the CHANGELOG states the
   durable-anchor-miss posture for it (research R7).

## C5. Governance rides along (extends 018 Rules 4/5/7)

1. Task grammar, step containment, preamble exclusion, checkbox mirroring, and rendering
   round-trips are UNCHANGED and apply to archive-root documents verbatim (FR-004).
2. Traversal-level exclusions (consumer `skipDirectories`, pooled built-in
   `frameworkSpecificExclusions` such as the `…/templates/…` subtree) apply at any depth,
   therefore under the archive root exactly as under the live root (FR-012); task-level
   placeholder exclusions are claim-independent.
3. 018 Rule 7 is amended: the new workspace key `archivedPlansPolicy`
   (`contracts/archived-plans-policy.md`) is the feature's only new `ResolvedConfig` member.
4. No agent-hook posture change (018 Rule 8 intact); install-lane refusal unchanged.

## Verification hooks

- `tests/unit/discovery-conventions-spec-superpower.test.ts` — C1: two roots on the row;
  beneath-any-depth claims; archive-only eligibility; non-claimed siblings.
- `tests/unit/parsing-spec-superpower-identity.test.ts` (extended) — C3.1/C3.2: identical UUID
  set for the same stem served from either root; different stems disjoint.
- `tests/integration/sync-spec-superpower-archive-move.test.ts` — C3.2 end-to-end on the fake
  `Linear_Port`: synced live plan moved to archive ⇒ update run, 0 creates / 0 deletes on that
  identity, field updates only.
- `tests/unit/parsing-superpower-stem-qualification.test.ts` +
  `tests/property/discovery-superpower-qualification.test.ts` — C4: rank ordering, distinct
  UUIDs/titles, reversion on duplicate resolution, permutation determinism.
- `tests/integration/discovery-superpower-archived.test.ts` — C5: template subtree and
  placeholder posture equal under both roots; census covers both roots.
- `tests/contract/framework-support-consistency.test.ts` (updated) — docs pins (README row +
  subsection, naming-conventions archive-segment entry) and the frozen-surface snapshot.
