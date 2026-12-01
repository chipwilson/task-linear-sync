# Phase 0 Research: Reconcile Indeterminate Creates (feature 027)

All findings verified against the shipped 0.9.0 code on this branch.
No NEEDS CLARIFICATION markers remain; every unknown the Technical Context
raised is resolved below.

## R1 — Carrier probe must return evidence, not a collapsed array

**Decision**: Replace the engine-side swallow (`carriersFor`'s bare
`catch { return [] }`, `src/engine/apply.ts`) with a discriminated result —
`{ carriers: IssueView[] } | { searchFailure: string }` (sanitized category +
bounded detail) — used by the post-create reconcile and the crashed-pending
reconcile sites, plus the new cross-run re-resolution and guard re-check
sites. The 0.9.0 create-dispatch semantics are untouched: `createIssue`
remains `retryClass: "never"` in `src/tracker/resilience.ts`, and
`IndeterminateCreateError` is unchanged.

**Rationale**: FR-001's premise (spec §Introduction, choice 3) is that a
failed lookup is recorded as "no carrier reconciled" today — the collapse is
one `catch` block wide. Returning evidence instead of `[]` is the minimal
correction; the classification then happens at record time, not at the port.

**Alternatives considered**: classifying inside `Linear_Port` (rejected —
the port's contract is to return all carriers or fail; swallowing is an
engine-side loss of information, Principle V keeps port posture frozen);
retrying the carrier search inline (rejected — retries are already the
port's job for non-create requests; by the time the engine sees the failure
retries were spent, and a bounded-cost single probe is FR-003's bound).
The 024 pre-minting guard call site (apply.ts ~L968) keeps treating failure
as "no carrier" unchanged: it guards a fresh create that has not been
dispatched, is outside this feature's ambiguity scope, and changing it would
widen the diff without any spec requirement.

## R2 — Ledger extension is additive; legacy rows are self-identifying

**Decision**: Add optional fields to `CreateIntent`
(`src/domain/run-records.ts`): `ambiguityClass?`, `resolution?`, `guard?`,
`spawnedFromIntentId?`, and a `transitions?` audit trail (`{ at, kind, cause }`
entries, appended via the existing read-modify-atomic-write in
`src/state/intent.ts`). No `schemaVersion` is introduced for intent rows.
A terminal `indeterminate` row **without** `ambiguityClass` is, by
construction, a pre-feature record: it is never re-classified, never
re-probed, and keeps the 0.9.0 skip text byte-identical (FR-002, clarified
2026-12-01). Every `indeterminate` written by new code carries a class.

**Rationale**: intent rows have no migration hook and none is needed —
old readers ignore unknown fields and the new reader distinguishes eras by
field presence, which is exact (pre-027 writers never set `ambiguityClass`).
Adding a `schemaVersion` + migration pass would touch every state artifact
for no behavioral gain and would risk the append-only audit posture.

**Alternatives considered**: a `schemaVersion` field with a one-shot
migration (rejected: migrations mutate rows, blurring "legacy records are
never re-classified"; presence-based detection is immutable); a sidecar
healing-state file (rejected: two sources of truth for one lifecycle, and
FR-012 requires the class and transitions *in* the create-intent ledger).

## R3 — Lifecycle representation: statuses stay, `resolution` carries the new machine

**Decision**: Keep `CreateIntentStatus` unchanged
(`pending | confirmed-created | indeterminate | reconciled | failed`).
Transitions of ambiguous creates are expressed by `(status, ambiguityClass,
resolution, guard)`:

| situation | status | ambiguityClass | resolution |
|---|---|---|---|
| recorded ambiguous, recoverable | `indeterminate` | `zero-carrier` \| `search-failure` | `re-resolvable` |
| recorded ambiguous, duplicate hazard | `indeterminate` | `multi-carrier` | `permanently-contained` |
| ambiguous outcome of a guarded re-dispatch | `indeterminate` | observed class | `permanently-contained` (born-of-guarded-attempt) |
| healed by cross-run adoption | `reconciled` | recorded class kept | `reconciled-by-adoption` |
| original intent after its guarded attempt was dispatched | `indeterminate` | recorded class kept | `guarded-re-dispatch-granted` (terminal trail; guard evidence + `spawnedIntentId`) |
| guarded re-dispatch failed definitely (nothing dispatched) | `failed` (spawned intent) | — | known-failure replay-allowed (existing 025 R4 posture; original stays `guarded-re-dispatch-granted` with the attempt spent) |

Cross-run adoption writes the already-declared-but-unused `reconciled`
status; the in-run 0.9.0 reconcile-adoption sites keep writing
`confirmed-created` unchanged so the feature-025 suite stays green without
modification (FR-015).

**Rationale**: `CreateIntentStatus` is an exported name on a frozen-surface
module and the 025 replay-prohibition tests byte-pin the ledger state of
contained runs. Adding new status *values* would force edits into frozen
contract vocabulary and existing suites for zero semantic gain — the replay
guard consults `pending`/`indeterminate` only, so the new lifecycle needs
fields, not statuses. Reusing `reconciled` finally gives the declared value
its documented meaning, distinguished from in-run reconcile by the
`reconciled-by-adoption` resolution marker.

**Alternatives considered**: new statuses `contained` / `adopted` (rejected:
frozen-vocabulary churn + the replay guard and every 025 ledger pin would
need edits); a separate healing-ledger keyed by task UUID (rejected: splits
one lifecycle across two durable artifacts).

## R4 — The guarded re-dispatch runs under its own new intent

**Decision**: A guarded re-dispatch is a **new** `CreateIntent` written via
the standard intent-before-attempt path with a deterministic derived id —
`sha256(parentIntentId + ":guarded-redispatch")` — carrying
`spawnedFromIntentId` and a born-of-guarded-attempt flag inside `guard`.
Immediately before that intent is written and dispatched, the original
intent is updated to `resolution: guarded-re-dispatch-granted` with the
guard evidence (run id, both zero observations, timestamps) and
`spawnedIntentId`. The dispatch itself reuses the entire existing create
flow (state resolution → intent → single `createIssue` → landing →
reconcile), so journaling, rollback (archive, never delete), and the
landing posture carry over unchanged (spec Assumptions, edge case
"Rollback").

**Rationale**: FR-012 + the "Same-task re-planning" edge case require the
re-dispatch under its own row with the original keeping a terminal trail,
and rows are never deleted — re-dispatching under the original id would
overwrite a durable terminal via `writeCreateIntentBeforeAttempt`'s
deterministic-id path. Deriving the spawned id from the parent keeps the
crash window recoverable: an interrupted guarded attempt leaves a `pending`
spawned row that the *existing* crashed-pending reconcile path resolves on
a later run (1 carrier → adopt; ≠1 → terminal indeterminate — which, being
born-of-guarded-attempt, hardens to permanent containment: the one attempt
is spent either way, matching the "Interruption during a guarded
re-dispatch" edge case).

**Alternatives considered**: flipping the original row back to `pending`
(rejected: mutates a durable terminal, breaks FR-012's trail and the
append-only posture); recording the re-dispatch only in the journal
(rejected: FR-012 demands the guard evidence + grant in the *intent
ledger*, and the replay guard reads the ledger, not the journal).

## R5 — Replay guard becomes a bounded re-resolution; cost stays ≤ 2 lookups

**Decision**: The early-return replay guard in `runCreateFlow`
("prior create outcome indeterminate — replay permanently prohibited")
becomes a chain walk over `listIntentsByTask` results, ordered deterministically:

1. A `pending` spawned intent → existing crashed-pending reconcile, then containment per R3 (zero lookup beyond the reconcile's own probe).
2. A terminal `indeterminate` **without** `ambiguityClass` (legacy) → skip, 0.9.0 text byte-identical, zero lookups (FR-002).
3. A `guarded-re-dispatch-granted` original → skip permanently (its spawned row owns any further observation), zero lookups.
4. A `permanently-contained` indeterminate → skip; cause sentence names the class (new records) or keeps 0.9.0 text (multi-carrier keeps its existing "N carriers share the canonical identity" observation), zero lookups (US3).
5. A `re-resolvable` indeterminate → **one** identity lookup (re-resolution probe):
   - exactly 1 carrier → adoption: land via the existing adoption posture, intent → `reconciled` / `reconciled-by-adoption`, outcome `applied` ⇒ the parent-gate lets descendants proceed the same run (clarification 2026-12-01); reconciliation recorded for the report projection;
   - ≥ 2 carriers → intent re-observed `multi-carrier` / `permanently-contained` (transition appended), skip (search-failure US4 scenario 2, guard race, "multi-carrier later reducing to one" asymmetry — containment never lifts);
   - 0 carriers → if the recorded class is `zero-carrier`, or `search-failure` with this probe's zero observation (spec Assumptions), perform the **guard re-check** (2nd lookup, immediately before dispatch). Re-check ≥ 1 → adopt/contain per count; re-check = 0 → guarded re-dispatch per R4. A search-failure whose probe also *fails* stays `re-resolvable`, honestly degraded, and consumes nothing (US4 scenario 3 — "never consumes guarded-re-dispatch eligibility on unobserved evidence").

Per-run memoization makes each intent's re-resolution fire at most once per
run (FR-003); bounded cost is ≤ 2 lookups per re-resolvable intent per run
(SC-005), never a project-wide scan (the search is one
`findIssuesByAttachmentUrl` by canonical URL).

**Re-report posture on later runs (premise correction, verified against
shipped 0.9.0)**: on a contained lane, 0.9.0's later applies record the
heading task as `skipped` and the run exits 0 — the non-convergence is
reported only by independent verification, not by the run itself (the spec's
fleet narrative overstates this as "exit 9 on every re-run"). The normative
acceptance text is precise, though: US2-AC3/US3-AC1/US4-3 require every run
that finds an unresolved indeterminate to report it honestly (failed cell,
finding, exit 9), while FR-002/clarification-1 freeze the LEGACY posture.
Resolution: `permanently-contained` / `guarded-re-dispatch-granted` rows
written by this feature's classification path surface a `failed` cell
(cause keeps the `"outcome indeterminate"` discriminator) on every apply
that walks the chain, so the run is honestly degraded each time; LEGACY
rows (no `ambiguityClass`) keep the 0.9.0 `skipped` skip text byte-
identically. A fully converged run stays byte-identical to 0.9.0 (SC-004).

**Rationale**: all healing belongs in the guard's exact location because
that is where 0.9.0 stops the lane; every recovery branch lands through the
existing `landIssue`/`skipOutcome` posture, so subtree skipping (the
outcomes-map parent gate) resumes children automatically — planning side
needs no change at all (verified: `build` re-plans skipped children as
creates every run; only apply skips).

**Alternatives considered**: healing during plan build (rejected: FR-013 —
plan/check/inventory are read-only, adoption is a durable state transition
and re-dispatch is a mutation); a background reconciler job (rejected:
violates one-engine gating and adds a new mutating surface); re-probing on
every read surface so plans stop listing the subtree (rejected: changes
plan output for contained lanes — byte-identity risk with no requirement).

## R6 — Run report gains one additive `reconciliations` projection

**Decision**: `ApplyResult` gains an additive optional
`reconciliations?: ReconciliationEntry[]` (entry: `taskUuid`,
`mode: "carrier-adopted" | "guarded-re-dispatch-landed"`, `intentId`, and
the landed `issueId` / spawned `intentId`), assembled in the engine and
projected into the run report JSON as one new optional top-level field
`reconciliations: { count, entries: [...] }` — absent (not empty) when no
healing occurred. The Markdown run report gains a `## Reconciliations`
section under the same absence rule. The frozen
`plan-report.schema.json` is amended additively in the same change
(governance: contract-amendments three-artifact rule + dated log entry);
`degradations`, its `kind` enum, section presence, and exit codes are
untouched. New cause sentences for indeterminate outcomes keep containing
the exact substring `"outcome indeterminate"` — the existing discriminator
in `deriveDegradationFindings` — so `kind` derivation is unchanged, while
naming the observed class (FR-010: cause sentence is not a stable matching
surface; consumers match `kind` + the additive projection).

**Rationale**: SC-006 demands the heal-mode be visible from the report
alone. Absent-when-empty keeps converged-run output byte-identical
(SC-004/FR-010: only healing runs differ, by design additive data). Keeping
the discriminator substring is what lets class-honest text coexist with the
frozen `kind` enum.

**Alternatives considered**: new finding kinds (`create-reconciled`, …)
(rejected: the `kind` enum is frozen and a resolved task must NOT appear in
Degradations — US1 acceptance 1); encoding heal-mode in the cause string of
a degradation entry (rejected: healed tasks have no finding; and cause text
is explicitly not a matching surface); surfacing via durable-state reads
(rejected by SC-006 "without reading durable ledger files").

## R7 — Non-regression mechanics and where the 025 locks live

**Decision**: Enforcement is test-first against the fake `Linear_Port`
harness (`tests/helpers/engine-harness.ts`, worlds under
`tests/fixtures/engine/worlds/`), reusing the 025 fleet-signature fixtures:
ambiguity via `createFailures`/`scriptedFailures` (a retryable-shaped create
failure already throws `IndeterminateCreateError` with `attempts: 1`),
carrier seeding via world `attachments`, probe failure via a scripted
failure on `findIssuesByAttachmentUrl`.

The non-regression scope is resolved as follows (verified against the
actual 025 suites on this branch):

- **Unchanged and green unmodified**: `degraded-run-reporting.test.ts`
  (single-run degraded verdicts, `byKind` counts, `convergence-honesty`
  FAIL, clean control), `engine-apply-creates` cells 1/3/4 (healthy landing,
  one-match in-run adoption, **two-carrier containment** — the multi-carrier
  class this feature freezes), `create-predirective-failure.test.ts`, the
  verdict/exit unit locks, the e2e exit matrix, the schema-contract suites,
  and every cause-string pin that stays in scope (the zero/multi-carrier
  branches of `indeterminateDetail` keep their 0.9.0 sentences verbatim;
  only the new search-failure branch introduces new text, and the
  `"outcome indeterminate"` kind-discriminator substring is preserved in
  all branches).
- **Superseded pins (documented re-pin, minimal diff)**:
  `engine-apply-creates.test.ts` **cell 2** "zero match + resume ⇒ ZERO
  replay createIssue calls" and "no second intent file" are exactly the
  zero-carrier-resume posture US2/FR-005 deliberately replaces — a lane
  whose every observation returns zero now gets exactly one guarded
  re-dispatch under a spawned intent. There is no self-consistent reading
  in which both behaviors hold for the same ledger row (the row written in
  that cell is written by this feature's own classification path). These
  two assertions are re-pinned to the US2 posture — "exactly one
  re-dispatch, immediately preceded in the same run by two fresh zero
  observations, then convergence or containment" — as an explicit,
  commented re-pin in the style of feature 026's "pre-026 expectation
  re-pin (T009)" precedent on this repository. Every other assertion in
  that cell (exactly-one-attempt run 1, child skipped in run 1, healthy
  task lands, terminal state survives) stays untouched and green.
  FR-015's "replay-prohibition for genuinely ambiguous post-dispatch
  states" is read, per US3 and FR-006/FR-007, as scoped to the classes
  that keep permanent containment (multi-carrier, ambiguous
  guarded-attempt); FR-010's own qualifier "where it still applies"
  supplies the same scoping principle for the whole suite.

**Rationale**: pinning the superseded posture would make FR-005
unimplementable; silently editing 025 pins would violate the governance
rule against silent deviation. A minimal, commented re-pin records the
spec-mandated behavior change at its exact location — precedent: T009 on
branch 026.

**Alternatives considered**: feature-flagging the healing behind config
(rejected: adds configuration with no spec basis and a divergent posture
across surfaces, Principle III/V); leaving cell 2 red (fails FR-015's
spirit and the CI gate); marking the row "legacy" inside the test setup
(rejected: the test would then not cover the code path real 0.9.0 users
upgrade into — the heal on the first post-upgrade run IS the fleet's
scenario).

## Consolidated technology check

- TypeScript ESM, zero runtime deps — unchanged; all changes are in-repo.
- `node:test` tiers + fake port hermeticity — sufficient for every FR; no
  live-tracker tier needed (spec Assumptions).
- Frozen artifacts touched additively only: `plan-report.schema.json`,
  `CreateIntent`/`DegradationFinding` shapes (names pinned, not fields),
  possible `frozen-surface.json` regeneration if `ReconciliationEntry`
  lands in a frozen module's exported names (deliberate amendment + log).
- No new exit codes, no new config keys, no port signature changes.
