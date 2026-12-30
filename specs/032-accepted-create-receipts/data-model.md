# Phase 1 Data Model: Accepted-Create Receipts with Absence Attribution

Storage: lane-state `StateStore` root (out-of-repo, owner-only 0o600 files, `canonicalJson`
sorted-key serialization, atomic temp+rename writes). Module: record shapes in
`src/domain/run-records.ts`; writers in `src/state/receipts.ts`.

## §1 CreateReceipt — one append-only row per create intent

File: `receipts/<intentId>.json` (new `StateStorePaths.receipts` entry). Written ONLY by
the create-success commit path (research R6): the `view !== null` branch of
`dispatchCreateAttempt`. One row per intent ever; a resumed/replayed run re-writes
identical acceptance content idempotently (keyed by `intentId`), never clobbers
`attestations`.

```ts
interface CreateReceipt {
  readonly schemaVersion: 1;              // receipt-row version (rows are new in 032)
  readonly intentId: string;              // row key; pairs 1:1 with the create intent
  readonly runId: string;                 // run that received the accepted response
  readonly taskUuid: string;              // durable task identity (inspection index)
  readonly planId: string;
  // --- server-returned acceptance evidence (what the create response carried) ---
  readonly issueId?: string;              // view.id; ABSENT only when the response lacked it (→ always unverified)
  readonly issueKey?: string;             // view.key — human identifier (e.g. "ABC-123")
  readonly serverObservedAt?: string;     // ISO-8601, view.updatedAt (port's only server timestamp; research R7)
  // --- local commit-path observations (injected clock) ---
  readonly requestedAt: string;           // immediately before port.createIssue
  readonly respondedAt: string;           // immediately after the success return
  // --- dispatch coordinates ---
  readonly stepIndex: number;             // position in the run's mutation emission order
  readonly attempt: number;               // intent-chain dispatch ordinal: 1 fresh, 2 guarded, retry-cycle n+1
  readonly targetTeamKey: string;
  readonly targetProject: string;
  // --- append-only verification history (arrays only grow; 028/029 seq discipline) ---
  readonly attestations: readonly ReceiptAttestation[];
  readonly createdAt: string;             // ISO-8601, injected clock (row written; scan sort key)
  readonly updatedAt: string;             // ISO-8601, injected clock (last attestation append)
}
```

## §2 ReceiptAttestation — one dated verification observation

```ts
interface ReceiptAttestation {
  readonly seq: number;                   // 1-based append order (nextTrailSeq precedent)
  readonly observedAt: string;            // ISO-8601, injected clock (read timestamp)
  readonly runId: string;                 // observing run (per-run attribution)
  readonly trigger: "same-run-readback" | "later-run-reread";
  readonly outcome: "present" | "absent" | "read-failed";
  /** Absence attestation: successful read, no issue for the accepted id. */
  readonly notFound?: true;               // present ⇔ outcome === "absent"
  /** READ FAILED only: sanitized + screened transport/query detail. */
  readonly failureDetail?: string;        // screened; never a credential; present ⇔ outcome === "read-failed"
  /** Informational reclassification marker (research R8): present ⇔ this observation
   *  turned a PREVIOUS latest-outcome "absent" into "present" (eventual-consistency class). */
  readonly delayedVisibility?: true;
  readonly idempotencyKey: string;        // `${intentId}|${runId}|${trigger}` — replay-stable, at most once per row
}
```

**Resolution of a receipt** = outcome of its LAST attestation (`latestOutcome`); a row with
zero attestations has outcome **`unobserved`** (accepted, receipted, never read back —
interrupted run). Receipts whose latest outcome ∈ {absent, read-failed, unobserved} are
**unresolved** and join every later run's pre-apply re-read set (research R8); `present`
receipts are closed forever (never re-read, never in findings).

## §3 Findings derived from receipts (run-scoped, never stored as new row kinds)

| Finding | Requires | Blames | Degrades verdict? | In `acceptedCreateLosses`? |
|---|---|---|---|---|
| `create-accepted-then-absent` | durable receipt + attestation `absent` (successful read + `notFound`) — BOTH halves | the tracker (loss) — the ONLY surface allowed | yes (⇒ exit 9) | yes — loss entry, one per run that observes absence (fresh attestation each run) |
| `create-unverified` | receipt + attestation `read-failed`, OR receipt with no usable id (no read attempted), OR unresolved at run end | nobody (unknown) | never | `unverifiedCount` only, never in `count` |
| `create-delayed-visibility` | attestation `present` with `delayedVisibility: true` (previously-absent turned present) | nobody (eventual consistency) | never | no — informational, lives in the receipt row (contract C2.4) |

Transitions (latest outcome): `unobserved → present | absent | read-failed`;
`read-failed → present | absent | read-failed`; `absent → present (delayed-visibility,
CLOSED) | absent (repeat finding) | read-failed`; `present → ∅` (terminal, closed). A
`read-failed → absent` transition produces the FIRST authoritative loss finding (both
halves now exist — FR-016 satisfied); `read-failed/unobserved → present` records
verification with no finding and NO `delayedVisibility` marker (nothing was ever claimed
absent).

## §4 Intent-ledger interactions (no vocabulary change)

| Create outcome | Intent status | Receipt? | Posture |
|---|---|---|---|
| create success, receipt durable | `confirmed-created` | YES (written FIRST) | unchanged landing (landIssue, history event, …) |
| create success, receipt write fails | `indeterminate`, UNCLASSIFIED (no `ambiguityClass`/`resolution`), audit transition names the receipt-write failure | NO | permanent containment (research R4): never re-probed, never re-dispatched; `create-indeterminate` degradation + exit 9 as today |
| create ambiguous/failed (crash window, TrackerConfigError) | existing `indeterminate`/`failed` classification paths | NO (no success response) | 025–030 posture byte-identical |
| adoption / reconcile-adopt (`confirmed-created` at apply.ts:1368/:1551/:1768) | `confirmed-created` | NO | adoption posture unchanged (spec: no create response, no receipt) |

Invariant: `status === "confirmed-created"` reached through the create-success path
IMPLIES a durable receipt row exists for the same `intentId` (the commit gate is the
ordering itself, research R3). Adoption-path `confirmed-created` rows exist without
receipts by design.

## §5 Run-report projection (`acceptedCreateLosses`)

Optional top-level property of the run report JSON (apply runs only); ABSENT-not-empty;
entry objects `additionalProperties: false`:

```jsonc
"acceptedCreateLosses": {
  "count": 1,                    // loss entries — CI condition (f) counts EXACTLY this
  "unverifiedCount": 1,          // receipts unresolved-as-unknown this run (never loss)
  "entries": [                   // losses, ordered by (createdAt, intentId); one per receipt observed absent this run
    {
      "intentId": "…", "taskUuid": "…",
      "issueId": "…", "issueKey": "ABC-123",     // honest-optional (absent only if the response lacked it)
      "stepIndex": 7, "attempt": 1,
      "acceptedAt": "…",                          // receipt respondedAt (acceptance timestamp)
      "attestedAbsentAt": ["…", "…"]              // every absence-attestation observedAt, oldest first
    }
  ]
}
```

- `count === entries.length ≥ 1` whenever the projection is present; `unverifiedCount ≥ 0`;
  a projection with `count: 0` and `unverifiedCount: n > 0` is legal (read-outage run —
  zero blame, condition (f) passes).
- Markdown: `## Accepted-Create Losses` renders iff the projection exists: one bullet per
  loss entry (task uuid, accepted id/key, acceptance stamp, each attestation stamp) plus an
  unverified-count line when `unverifiedCount > 0`.
- The run's `degraded` verdict ⇔ existing findings ≥ 1 OR `count ≥ 1` (research R9).

## §6 CI condition (f) inputs/counts

| Element | Name | Default |
|---|---|---|
| toggle | `--fail-on-accepted-create-loss` / `TLS_CI_FAIL_ON_ACCEPTED_CREATE_LOSS` / action input `fail-on-accepted-create-loss` | `true` |
| threshold | `--accepted-create-loss-threshold` / `TLS_CI_ACCEPTED_CREATE_LOSS_THRESHOLD` / action input `accepted-create-loss-threshold` | `0` |
| count | `ConditionCounts.acceptedCreateLoss` ← `acceptedCreateLosses.count ?? 0` | always computed |
| predicate | `fail && count > threshold` (condition-(e) `?? true / ?? 0` shape) | — |

`unverifiedCount`, `create-delayed-visibility`, and receipt rows never enter the count.

## §7 Lane-state inspection answers (FR-013)

After any run, for any task: enumerate `receipts/` rows by `taskUuid` →
receipt present? (dispatched + accepted, with `issueId`/`issueKey` = accepted id) →
`latestOutcome` = verification outcome (present / absent / read-failed / unobserved) →
full attestation trail (who observed what, when). Receipt ABSENT + no unclassified
indeterminate intent ⇒ never dispatched/no accepted response; unclassified indeterminate
intent + no receipt ⇒ accepted-but-unreceiptable ("no record, no claim", R4). No external
tooling: the same `StateStore` root the intent ledger already owns.

## §8 Invariants (enforced by writers, verified by tests)

1. A receipt row's acceptance block is written once and never re-pointed; `attestations`
   only grows (seq monotonic; `idempotencyKey` unique per row — replayed runs append
   nothing).
2. `confirmed-created` (create-success path) is unreachable without a durable receipt.
3. No code path in 032 issues a tracker mutation (receipts, read-back, re-read are
   read-only) — zero create/retry/replay requests in all acceptance scenarios.
4. Loss attribution requires `attestations` to contain a successful `absent` observation for
   that same receipt; nothing else ever produces `create-accepted-then-absent`.
5. Receipt rows are never deleted; reports of untouched scenarios contain no
   `acceptedCreateLosses` key (byte-identical).

## §9 Amendment (2026-12-30) — Carrier attribution (specify block, mechanism part 5)

Derived field on stored carrier entries, plus the report breakdown:

```jsonc
// ContainmentCarrier (030 §2 shape; additive `receipted` on NEW snapshots only)
{ "issueId": "…", "issueKey": "ABC-9", "title": "…", "receipted": true }

// acceptedCreateLosses gains an optional key (research R13)
"duplicateCarriers": {
  "count": 3,           // carrier rows observed this run across its multi-carrier identities
  "receiptedCount": 1,  // rows whose issueId matches a CURRENT-run receipt (research R12)
  "entries": [
    { "taskUuid": "…", "carriers": [
        { "issueId": "…", "issueKey": "ABC-9",  "title": "…", "receipted": true  },
        { "issueId": "…", "issueKey": "ABC-12", "title": "…", "receipted": false }
    ] }
  ]
}
```

Rules:

- `receipted` is derived at OBSERVATION time (carrier `issueId` joined against this run's
  receipts, R12) and PERSISTED in the containment snapshot written at that moment. Pre-
  amendment snapshots have no key — the era marker; they are never retro-filled and re-
  serialize byte-identically.
- Carriers without an `issueId` can never match ⇒ `receipted: false` (honest default: no
  durable id, no proof this run created the row).
- Non-receipted carriers are REPORTED, never repaired: identifier + observed title ride the
  attribution ("external or predates this run"), and the engine's no-touch posture on carrier
  rows is unchanged (zero carrier writes anywhere — C3.2 stays frozen).
- `duplicateCarriers` present ⇔ this run's dispatch-gate carrier-uniqueness check observed
  ≥ 1 multi-carrier identity; absent otherwise. Projection presence widens per R13: a
  breakdown-only projection (`count: 0`, `unverifiedCount: 0`) is legal and is the only new
  reason the projection appears.
- CI condition (f) count = `acceptedCreateLosses.count + duplicateCarriers.receiptedCount`
  (R14); unreceipted duplicates never enter (f) and never degrade a run.
- Invariants (writer-enforced, test-verified): `receiptedCount ≤ count`; `entries` non-empty
  when the key is present; `entries[].carriers` non-empty, stable-sorted by `issueKey`; the
  breakdown mirrors snapshot-attributed observations — no additional tracker reads.
