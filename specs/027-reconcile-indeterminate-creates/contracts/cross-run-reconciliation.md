# Contract C2: Cross-Run Reconciliation & the Guarded Re-Dispatch

**Scope**: behavior of GATED APPLYING runs only (FR-013). Normative for
FR-003…FR-009, FR-013, US1/US2/US3 edge cases. Read-only surfaces
(`plan`, `check`, `inventory`, read-only tools, CI action) perform none of
this.

## C2.1 Where it runs

Inside the apply create flow, at the point 0.9.0's replay-guard returns.
Ordering per task chain (research R5): pending-spawned reconcile → legacy
containment → terminal containment → re-resolution. Planning output is
unchanged (children of contained tasks keep planning as creates and keep
skipping in apply until a heal lands).

## C2.2 Re-resolution (once per intent per run, ≤ 2 lookups)

For each `re-resolvable` indeterminate intent encountered by a gated
applying run, the engine performs exactly one identity lookup (canonical
page-0 attachment URL, `findIssuesByAttachmentUrl`) unless the chain
short-circuits:

| Observation | Transition | Outcome cell | Subtree this run |
|---|---|---|---|
| exactly 1 carrier | `status: reconciled`, `resolution: reconciled-by-adoption`, transition appended | `applied` (existing adoption landing: `getIssue` + `landIssue` reconciled posture — journal step, page-0 attachment, `issue-created` history event) | children proceed (parent gate sees `applied`) |
| ≥ 2 carriers | `resolution: permanently-contained` (transition reclassifies the observation) | `failed` with class-honest indeterminate cause | children skip |
| 0 carriers | see C2.3 for the eligibility branch | `failed` (contained) or heal proceeds | children skip until a heal lands |
| search fails again | stays `re-resolvable`; transition appended; NOTHING consumed | `failed`, honestly degraded | children skip |

Adoption never re-dispatches a create and MUST leave exactly one issue for
the task in the entire tracker history (US1 AC3).

## C2.3 The evidence-guarded re-dispatch (exactly one per intent, forever)

Eligibility: the intent's evidence is `zero-carrier` class, or
`search-failure` whose current probe observation returned zero. Not
eligible: any row whose `guard.bornOfGuardedAttempt` context makes it a
spawned row, any `permanently-contained` row, any legacy row.

Protocol, strictly ordered within the SAME run:

1. re-resolution probe → zero (evidence stamp 1);
2. immediately before dispatch: fresh absence re-check → MUST be zero
   (evidence stamp 2). Re-check ≥ 1 → NO dispatch: 1 carrier adopted,
   ≥ 2 permanently contained (guard race, FR-006);
3. original intent transitions to terminal `guarded-re-dispatch-granted`
   with both stamps + `spawnedIntentId` (guard evidence, FR-012);
4. a NEW intent row is written — deterministic id
   `sha256(parentIntentId + ":guarded-redispatch")`,
   `spawnedFromIntentId`, `guard.bornOfGuardedAttempt` — BEFORE the attempt;
5. exactly ONE `createIssue` through the normal single-attempt path
   (state resolution, journal op, landing, in-run reconcile — unchanged
   0.9.0 mechanics);
6. outcome:
   - lands → task applied, children proceed this same run (clarification
     2026-12-01), reconciliation surfaced (C3);
   - ambiguous (incl. interrupted before record) → spawned row terminal
     `indeterminate` + `permanently-contained`; a second re-dispatch is
     structurally impossible — no run path reaches dispatch again for that
     chain (FR-007);
   - definite nothing-dispatched failure (`TrackerConfigError` posture) →
     spawned row `failed` (known-failure replay-allowed, US2 AC4); the
     ORIGINAL stays `guarded-re-dispatch-granted` — its one attempt is
     spent either way.

## C2.4 Structural prohibitions (FR-008)

- No code path re-dispatches a previously-dispatched create without C2.3's
  same-run, immediately-preceding, fresh absence proof.
- Every re-dispatch corresponds 1:1 with a durable `guard` grant
  (SC-003 audit), verifiable from the tracker request log.
- `createIssue` keeps `retryClass: "never"`: the guard is a NEW attempt
  under a NEW intent, never a retry inside one attempt.
- Read-only surfaces: zero mutations, zero transitions, zero healing
  output; their reports stay byte-identical to 0.9.0.

## C2.5 Rollback & determinism

A landed adoption or guarded re-dispatch journals its create step like any
create; rollback archives, never deletes, and writes zero intent rows
(unchanged). Consecutive runs over unchanged inputs are monotone: no
task oscillates between skipped and planned once its chain is terminal
(property-style test over three consecutive applies, US "Subtree
resumption" edge case).

## C2.6 Enforcement

Integration suites per user story against the fake port, incl.: guard
grant→dispatch→converge; guard race (probe 0 → re-check 1); ambiguous
re-dispatch → permanent containment on every later run; interruption
(pending spawned row) → one spent attempt; 9-intent fixture lane converges
in one run; re-resolution cost pinned via `requests()` count ≤ 2 per intent.
