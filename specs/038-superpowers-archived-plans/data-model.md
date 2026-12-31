# Data Model: Superpowers Adapter — Archived Plan Support (feature 038)

Normative field values for the contracts in `contracts/`. Mirrors research R1–R7; existing
entities (`Task`, `Stable_UUID`, `TaskFile`, `DiscoveryResult`, plan/run-report schemas) are
extended, never redefined — amendments A-038-0/1/2 in `docs/contract-amendments.md`.

## §1 `archivedPlansPolicy` (config value — A-038-0)

| Aspect | Value |
|---|---|
| Key | `archivedPlansPolicy` (workspace-wide `ResolvedConfig` member) |
| Values | `"exclude" \| "include"` |
| Built-in default | `"include"` |
| Effect scope | `spec-superpower` archive-root claims only; every other adapter and the live root are unaffected by the value |
| Refusal | Any other value (including `"legacy"`, `true`, `null`, `""`) → `ArchivedPlansPolicyConfigError` at config load, before any parse or mutation; CLI exit 3; no silent fallback, no migration flag |
| Precedence | built-in default → config file → programmatic overrides (existing deep-merge); resolved value appears in effective-configuration output |

Validation rule (§1): the check is strict string equality against the two literals — any
non-string, including the two values as non-strings, refuses. Module shape follows
`src/config/heading-task-policy.ts` verbatim (validate-at-load, named error,
`not-a-policy-string` diagnostic detail).

## §2 Archive-root claim and exclusion record

| Aspect | Value |
|---|---|
| Adapter row | `specSuperpowerConventions.baseDirectories = ["docs/superpowers/plans/", "docs/archive/plans/"]`; `detection.pathPrefixes =` the same two entries |
| Claim predicate (unchanged shape) | basename matches `[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]-*.md` AND path is beneath one of the two roots (beneath-any-depth, existing `isBeneathDirectory`) |
| Feature name (unchanged rule) | `date-stripped-basename` of the claimed file — directory-independent; `plans`/`archive` cannot be produced |
| Policy filter point | after claim, before any file read; removes `spec-superpower` claims beneath the ARCHIVE root only when §1 resolves to `"exclude"` |
| `DiscoveryResult.excludedArchivedPlans` | `readonly string[]` — repository-relative POSIX paths of the removed claims, ascending byte order; ABSENT under `"include"` and whenever nothing was removed |

Validation rules: (§2.1) the observation array is never empty when present; (§2.2) it never
contains a path outside the archive root; (§2.3) it never contains a file that traversal
skipping (skipDirectories / pooled `frameworkSpecificExclusions`, e.g. `…/templates/…` at any
depth) would have pruned — skipped directories produce no claims and no observations.

## §3 Stable-identity inputs (move-stability table — A-038-1)

Frozen seed: `Stable_UUID = sha256(namespacePrefix(toolId) ␀ taskStableSeed)`,
`taskStableSeed = frameworkId ␀ featureName ␀ stableIdentity`, inputs per
`identityFileScope` composition (`basename ␀ "Task N"`).

| Input | `docs/superpowers/plans/<stem>.md` | `docs/archive/plans/<stem>.md` | Equal? |
|---|---|---|---|
| `frameworkId` | `spec-superpower` | `spec-superpower` | yes |
| `featureName` | `<stem with date prefix stripped>` | `<stem with date prefix stripped>` | yes |
| seed local-id (single occurrence) | `<basename> ␀ Task N` | `<basename> ␀ Task N` | yes |
| seed local-id (qualified file, §4) | `<basename> ␀ <qualifier> ␀ Task N` when qualified | likewise when qualified | root-independent for equal (root, rank) states |
| ordinal/filePath fallback | never fires (every task carries `Task N`) | never fires | n/a |

Consequences (§3.1–§3.3): (§3.1) same stem, one root, either root ⇒ pairwise-identical
`Stable_UUID` set ⇒ a live→archive move is field updates on existing rows (zero creates/deletes
attributed to the move). (§3.2) two different stems ⇒ disjoint UUID sets (existing A-018-2
guarantee, now spanning both roots). (§3.3) no superpowers seed contains a directory segment
except through the §4 qualification, which is absent for non-duplicate stems.

## §4 Same-stem qualification (simultaneous duplicate — A-038-1)

- Bucket = all claimed `spec-superpower` files sharing one basename across both roots.
- Order = ascending byte-wise repository path (archive sorts before live).
- Rank 0: unqualified — bare §3 identity and unmodified derived titles.
- Rank ≥ 1: qualified — derived base title gains ` (<claiming base-directory>)` (e.g.
  ` (docs/superpowers/plans)`), and the same qualifier string is composed into the seed local-id
  between basename and `Task N`.
- Recomputed every run from the claimed set (031 posture): derived-title only (never a
  repository line); when the bucket shrinks back to one file the survivor reverts to the bare
  stem identity.
- No-two-tasks-one-UUID holds absolutely: qualifiers are injected exactly when the bucket size
  requires them.

Validation rules: (§4.1) within a run, every qualified file's pair (title, UUID) is distinct
from every other file's; (§4.2) rank assignment is a pure function of the claimed set —
repeated runs, identical assignment; (§4.3) live-only and single-occurrence archives carry
zero qualification bytes anywhere (SC-005).

## §5 `archivedPlanExclusions` report projection (A-038-2)

| Aspect | Value |
|---|---|
| Shape | `{ count: number; files: readonly string[] }` |
| Location | plan JSON + run report (markdown section `## Archived Plan Exclusions`); read-only surfaces included |
| Presence | present iff `count ≥ 1` — ABSENT (field omitted, no empty object) under `"include"` or when nothing was excluded (acceptedCreateLosses absence posture) |
| Values | `count === files.length`; `files` copied verbatim from `DiscoveryResult.excludedArchivedPlans` (§2) |
| Screening | repository-relative paths travel through the existing report `Security_Screener` lane |

## §6 Document lifecycle states (per plan document)

| State | Claimed? | Syncs? | Observation |
|---|---|---|---|
| live root | yes | yes | none |
| archive root, policy `include` | yes | yes | none |
| archive root, policy `exclude` | claimed, then removed pre-read | no | counted in §5 |
| any root, duplicate stem (both roots), rank 0 | yes (bare identity) | yes | census-visible titles |
| any root, duplicate stem (both roots), rank ≥ 1 | yes (qualified identity/title) | yes | census-visible titles |
| any root, skipped subtree (templates etc.) | never | no | NOT counted (§2.3) |
| archive→live or live→archive move (one copy) | yes | yes | none; existing rows update (§3.1) |

State transitions: `live → archive` (plan completed) preserves bare identity when no duplicate
exists; `live ⇄ archive` duplicate transient qualifies the rank-≥1 file and converges back to
bare identity when the duplicate resolves in either direction.
