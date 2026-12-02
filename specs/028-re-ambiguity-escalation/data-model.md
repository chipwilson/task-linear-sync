# Phase 1 Data Model: Re-Ambiguity Recognition and Escalation

All changes are **additive** to feature 027's ledger/report surface. Fields owned by 027 are referenced with their authoritative names fixed at 027's landing; 028 never redefines them. Types are shown in the project's declaration style (`readonly`).

## 1. Entity: `CreateIntent` (ledger row, `intents/<intentId>.json`) — additive extension

Existing (frozen): `intentId`, `runId`, `taskUuid`, `targetTeamKey`, `targetProject`, `status`, `createdAt`, `updatedAt`.

027-owned (referenced, not redefined): ambiguity class at record time (`zero-carrier | multi-carrier | search-failure`), resolution posture (`re-resolvable | reconciled | contained | ...`), guard evidence, audit-quality causes.

028 additions (all optional — absent on every pre-028 row and on rows that never re-ambiguate):

| Field | Type | Rule |
|-------|------|------|
| `reAmbiguous?` | `true` | Present only after the first re-ambiguity observation; its ABSENCE is the first-time/repeat discriminator for consumers |
| `reAmbiguityCount?` | `number` | ≥ 2 whenever `reAmbiguous` is present; monotonic; incremented only by D7's atomic append |
| `reAmbiguity?` | `{ originalClass; firstObservedAt; lastObservedAt; alternateChannel? }` | Links to the ORIGINAL classification record (class + when recorded); timestamps from the injected clock |
| `trail?` | `ReAmbiguityTrailEntry[]` | Append-only; ordered by `seq`; committed atomically with the outcome they describe |
| `terminal?` | `"contained-reambiguated"` | Additive terminal resolution marker; complements (never replaces) `status` and 027's resolution vocabulary |

## 2. Entity: `ReAmbiguityTrailEntry`

```ts
interface ReAmbiguityTrailEntry {
  readonly seq: number;                      // 1-based append order
  readonly observedAt: string;               // ISO-8601, injected clock
  readonly class: "zero-carrier" | "multi-carrier" | "search-failure";
  readonly trigger:                          // what observed the identical outcome
    | "post-dispatch-carrier-search"
    | "guarded-redispatch-carrier-search"
    | "alternate-channel-search";            // outcome of the alt attempt, recorded not counted
  readonly idempotencyKey: string;           // `${intentId}|${runId}|${observationKind}` (D7)
  readonly alternateChannel?: AlternateChannelAttempt;  // only on the recognition entry
}
```

## 3. Entity: `AlternateChannelAttempt` (embedded, at most one per row)

```ts
interface AlternateChannelAttempt {
  readonly attemptedAt: string;
  readonly channel:
    | "capability-search"        // adapter-declared issue-candidate search (research D4a)
    | "container-enumeration"    // one run-shared bounded listIssues pass (D4b)
    | "skipped-no-capability";   // neither available → recorded skip (D4c)
  readonly candidates: number;              // candidate matches by the non-failed criterion
  readonly identityConfirmed: number;       // candidates confirmed via attachment-metadata carrier
  readonly outcome: "adopted" | "contained-multi-carrier" | "no-confirmation" | "search-failed" | "skipped";
}
```

Validation rules: `identityConfirmed ≤ candidates`; adoption (`outcome: "adopted"`) requires `identityConfirmed === 1`; title/text matching NEVER adopts (007 FR-004 — identity confirms, candidates only propose); at most one attempt object per row (a second recognition on the same row is impossible because recognition terminates it).

## 4. State machine (resolution lifecycle, additive)

```text
[027 non-terminal states unchanged]
re-resolvable(ambiguity A)
   ├─ carrier found (exactly 1, any channel) ────────────► reconciled   (027 adoption; never recreated)
   ├─ carriers found (>1) ───────────────────────────────► contained     (027 multi-carrier, permanent)
   ├─ absence proven twice (same run) ──► ONE guarded re-dispatch (027 guard, budget = 1)
   │       ├─ lands ─────────────────────────────────────► confirmed-created / adopted posture
   │       ├─ definite nothing-dispatched failure ───────► replay-allowed known-failure (027/025)
   │       └─ ambiguous, class == A  ──► RE-AMBIGUITY OBSERVATION (count ≥ 2, trail append)
   │               └─ alternate channel (one attempt):
   │                     ├─ identity-confirmed 1 ────────► reconciled (viaAlternateChannel)
   │                     ├─ identity-confirmed >1 ───────► contained  (027 multi-carrier posture)
   │                     └─ none / failed / skipped ─────► contained-reambiguated  ◄── NEW terminal
   └─ different class observed ──────────────────────────► 027 re-classification rules (never blocked)

contained-reambiguated (FROZEN — clarified Q2):
   • never re-probed, never reopened, never adopted from later observations
   • zero tracker requests on every later run
   • dispatch permanently prohibited (027 containment posture carried: subtree skipped,
     replay prohibited, honest degradation + exit 9 on every later run)
   • search-failure-class re-observations annotate (trail + count) but NEVER terminate (D2)
```

Pre-feature-027 legacy rows and pre-028 rows: no new fields, posture unchanged; multi-carrier rows never enter this path (they are already terminal pre-recognition).

## 5. Projection additions (run report — additive, contract in contracts/)

**`RunDegradations.entries[i]` (existing `kind: "create-indeterminate"`) gains optional:**
`reAmbiguous?: true`, `reAmbiguityCount?: number`, `ambiguityClass?: "zero-carrier" | "multi-carrier" | "search-failure"`, `intentId?: string`, `attemptCount?: number`, `terminal?: "contained-reambiguated"`.
Aggregates (`count`, `byKind`) keep current meanings. First-time ambiguities carry none of the new fields.

**`reconciliations` projection entries (027-owned) gain optional:** `viaAlternateChannel?: true`.

**Human Degradations section:** one additional cause-sentence clause `"reproducible — observed N times"` (cause sentence is explicitly NOT a matching surface).

**Report cell note (only if the D6 fix ships):** title-normalization note on cells whose dispatched title was shortened at the `titleCharLimit` bound — `{ originalLength, bound }`; never emitted on unshortened cells.

Exit codes: unchanged (`RUN_DEGRADED = 9` for any unresolved ambiguity incl. re-ambiguity; 0 only on full convergence).

## 6. Entity: `ReAmbiguityDegradation` (report-time view)

Projection-only entity derived from the ledger row at report assembly: intent identity (`taskUuid` + `intentId`), attempt count, classification, count ≥ 2, terminal class. It has no independent storage — the ledger is the single source of truth (D7).

## 7. Cross-cutting invariants (testable)

1. `reAmbiguous === true` ⇔ `reAmbiguityCount ≥ 2` ⇔ trail contains ≥ 1 `guarded-redispatch-carrier-search` or `post-dispatch-carrier-search` entry whose `class` equals the row's recorded class.
2. Per intent row: create dispatches in the tracker request log ≤ original 1 + guarded 1 (027 bound); recognition neither consumes nor grants an attempt (SC-001).
3. Rows with `terminal: "contained-reambiguated"` produce ZERO tracker requests attributable to them on any later run (FR-014).
4. `trail` is append-only, `seq`-ordered, clock-durable across runs/machines; the same `idempotencyKey` never appears twice (no double count).
5. Adoption (any channel) requires exactly one identity-confirmed carrier and NEVER issues a create; adopted issues are never re-decorated (feature 026 exactly-once).
6. Every report field pre-dating 028 is byte-identical in shape/meaning (additive-only, SC-005; enforced by fixture diff).
7. A ~300-char-title create ends in exactly one of: deterministic landing (incl. documented shortening form) or `contained-reambiguated` reporting (FR-010/SC-004).

## 8. Config additions (only if the D6 fix ships)

`titleCharLimit?: number` — workspace option; default = adapter-declared platform title bound; overridable via config file / programmatic overrides with the standard deep-merge precedence (Principle III); validated at config load (finite positive integer, else named exit-3 diagnostic); zero organization-specific literals in the default.
