# Phase 1 Data Model: Reconcile Indeterminate Creates (feature 027)

All entities extend artifacts that already exist; every new field is
**optional/additive** (research R2). Durable rows live outside the working
tree under the `StateStore` root; writes stay atomic + owner-only.

## 1. Create Intent (ledger record) — extended

Storage: `intents/<intentId>.json` (`src/state/intent.ts`, row type
`CreateIntent` in `src/domain/run-records.ts`). Append-only: rows are never
deleted; `transitions` entries are only ever appended within a row.

| Field | Type | Required? | Meaning |
|---|---|---|---|
| `intentId`, `runId`, `taskUuid`, `targetTeamKey`, `targetProject`, `status`, `createdAt`, `updatedAt` | existing | yes | Unchanged 0.9.0 row shape. |
| `ambiguityClass` | `"zero-carrier" \| "multi-carrier" \| "search-failure"` | optional | Record-time classification of an ambiguous create (FR-001). Set whenever `status` becomes `indeterminate` through the new path. **Absent ⇒ pre-feature legacy record** (permanently contained, never re-probed — FR-002). |
| `resolution` | `"re-resolvable" \| "permanently-contained" \| "reconciled-by-adoption" \| "guarded-re-dispatch-granted"` | optional | Lifecycle marker paired with `status` (research R3). Only meaningful alongside `indeterminate` / `reconciled`. |
| `ambiguityCause` | `string` | optional | Audit-quality sanitized cause at record time (error category / carrier count / search-failure category — never raw payloads or credentials; screener-passed). |
| `guard` | object | optional | Guarded-attempt data (section 3). Doubles as the born-of-guarded-attempt marker on spawned intents. |
| `spawnedFromIntentId` | `string` | optional | Parent intent for a guarded re-dispatch row (R4). |
| `transitions` | `Array<{ at, kind, cause }>` | optional | Audit trail of lifecycle transitions (FR-012), oldest-first. `kind` ∈ `classified`, `re-resolved`, `reconciled-by-adoption`, `guard-granted`, `contained`, `delegated-to-guarded-re-dispatch`, `known-failure-replay-allowed`. |

### Status × resolution state machine (per intent row)

```text
pending ──lands──► confirmed-created                     (unchanged 0.9.0)
pending ──definite nothing-dispatched──► failed          (unchanged 025 R4, replay-allowed)
pending ──ambiguous──► indeterminate
      ├─ class multi-carrier ─────────► resolution: permanently-contained   (US3, terminal)
      ├─ class zero-carrier ──────────► resolution: re-resolvable
      └─ class search-failure ────────► resolution: re-resolvable

indeterminate(re-resolvable) ──re-resolution finds 1 carrier──►
      status reconciled + resolution reconciled-by-adoption  (US1, terminal)
indeterminate(re-resolvable) ──re-resolution finds ≥2──►
      resolution permanently-contained (transition reclassifies the observation)  (terminal)
indeterminate(re-resolvable, zero-evidence) ──probe 0 + same-run re-check 0──►
      resolution guarded-re-dispatch-granted
      + guard{evidence, spawnedIntentId}                   (US2, terminal FOR THIS ROW)
indeterminate(permanently-contained) ──any later run──► unchanged  (skip, exit 9)
(legacy indeterminate, no ambiguityClass) ──any later run──► unchanged 0.9.0 skip text  (FR-002)

spawned intent (guard.bornOfGuardedAttempt, spawnedFromIntentId set):
  pending ──lands──► confirmed-created                   (US2 convergence)
  pending ──definite nothing-dispatched──► failed        (known-failure, replay-allowed — US2 AC4)
  pending/landed-attempt ──ambiguous or interrupted──► indeterminate
      + resolution permanently-contained                 (FR-007, terminal, second re-dispatch structurally impossible)
```

Validation rules:

- `resolution` is never rewritten once terminal (`permanently-contained`,
  `reconciled-by-adoption`, `guarded-re-dispatch-granted`); a transition
  attempt against a terminal row is a defect (tests assert).
- `ambiguityClass` never lifts containment: a row once
  `permanently-contained` stays so even if later observation shows one
  carrier (spec edge case "multi-carrier later reducing to one").
- Exactly one *live* (non-terminal) heal path per task chain: once an
  original grants `guarded-re-dispatch-granted`, only its spawned row can
  still transition (guard-race and interruption edges fall out of this).

## 2. Ambiguity Class

`zero-carrier` — carrier search completed, zero results (recoverable:
guarded re-dispatch eligible).
`search-failure` — carrier search itself failed (throttle/network/permission
/limit); **no observation** was made: never treated as zero (FR-001), never
consumes or grants re-dispatch eligibility on unobserved evidence (US4
AC3), re-classified on the first successful later observation (spec
Assumptions).
`multi-carrier` — search completed with ≥2 carriers (duplicate hazard:
permanent containment, unchanged 0.9.0 posture).

## 3. Absence Proof & guard record

`guard` object on the **granting** row (original intent):

| Field | Meaning |
|---|---|
| `observedAt` (run id + clock stamp of the re-resolution probe) | first fresh zero-carrier observation |
| `recheckAt` (run id + clock stamp of the pre-dispatch re-check) | second fresh zero-carrier observation, immediately preceding dispatch, same run |
| `spawnedIntentId` | the row the re-dispatch was recorded under |
| `bornOfGuardedAttempt` (on the **spawned** row) | marks the spawned intent: its ambiguous/interrupted outcome hardens to permanent containment (FR-007) |

Invariant (FR-008, SC-003): every `createIssue` request classified as a
re-dispatch corresponds 1:1 to a durable `guard` grant whose two evidence
stamps fall inside the same run and immediately precede the dispatch —
enforced by the ledger and asserted from the fake port's request log.

## 4. Reconciliation Event (report-only, derived)

Additive run-report projection (contracts/run-report-reconciliations.md);
not durable state — derived from the apply run's healing outcomes:

| Field | Meaning |
|---|---|
| `taskUuid` | healed task |
| `mode` | `carrier-adopted` \| `guarded-re-dispatch-landed` |
| `intentId` | the intent carrying the terminal heal transition (adopted original / spawned re-dispatch) |
| `issueId` | landed/adopted issue id |
| `spawnedFromIntentId?` | present for `guarded-re-dispatch-landed` |

Still-contained tasks appear only in the existing `degradations` projection
(kind `create-indeterminate`), never in `reconciliations`.

## 5. Degradation Finding — unchanged shape, class-honest cause

`DegradationFinding` (`src/ports/engine.ts`) keeps
`kind: "create-lost" | "create-indeterminate" | "channel-not-applied"`
(frozen enum). The `cause` sentence of newly-recorded indeterminates names
the observed class (FR-010) while preserving the
`"outcome indeterminate"` discriminator substring consumed by
`deriveDegradationFindings`. Legacy contained rows keep the 0.9.0 sentence
byte-identically (their rows carry no class).

## 6. Cross-run cost model (SC-005)

Per re-resolvable indeterminate intent per applying run: ≤ 1 re-resolution
probe + ≤ 1 guard re-check = **≤ 2 `findIssuesByAttachmentUrl` calls**,
each a single canonical-URL lookup; zero project-wide scans; memoized per
run so plan-time and apply-time passes cannot double-probe.
