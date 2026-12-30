# Contract C1: The Create-Receipt Ledger

**Scope**: lane-state receipt storage + the commit-path gate. Normative for FR-001,
FR-002, FR-003, FR-014, FR-016, SC-005; amendment discipline per
`docs/contract-amendments.md`. Row/attestation shapes: `data-model.md` §1–§2.

## C1.1 Storage + lifecycle

1. Receipt rows live at `receipts/<intentId>.json` inside the SAME `StateStore` root the
   intent ledger owns (`StateStorePaths` gains the `receipts` entry — additive).
2. Writes go through the existing owner-only atomic primitive (`atomicWriteJson`:
   sorted-key `canonicalJson`, sibling temp, 0o600, rename, post-rename re-chmod); reads
   through the object-root-rejecting codec. Rows are NEVER deleted — the ledger's real
   lifecycle is permanent audit retention (research R2); there is no prune mechanism to
   inherit and none is added.
3. Append-only discipline (mirrors the intent ledger's trail rules): the acceptance block
   is written once and never re-pointed; `attestations[]` only grows; `seq` is 1-based
   append order; timestamps come from the injected clock; attestation
   `idempotencyKey = intentId|runId|trigger` appears at most once per row — a resumed or
   replayed run observes without double-counting.
4. Any prose entering a row (e.g. `failureDetail`) is sanitized + screened at write
   (same posture as `ambiguityCause`/`sanitizeProbeFailure`). Credentials never enter
   receipt content (ids, keys, timestamps, coordinates only).

## C1.2 The commit-path gate ("no record, no claim")

1. The create-success path MUST persist the receipt row BEFORE the intent transitions to
   `confirmed-created` (apply.ts `dispatchCreateAttempt` success branch). The ordering IS
   the gate: `confirmed-created` via create-success with no durable receipt row is
   structurally impossible (data-model §8.2).
2. `requestedAt`/`respondedAt` bracket the single `createIssue` dispatch with injected-clock
   reads (research R7); `serverObservedAt` = the response's server timestamp
   (`view.updatedAt`) — never a fabricated `createdAt`.
3. If the receipt cannot be written: the intent takes `indeterminate` in the UNCLASSIFIED
   permanent-containment posture (no `ambiguityClass`, no `resolution`; audit transition
   names the receipt-write failure — research R4) and the cell reports honestly through the
   existing `create-indeterminate` degradation + exit 9 posture. No re-probe and no
   re-dispatch is ever attempted for such a row; the containment/release/retry vocabularies
   keep their exact definitions.

## C1.3 Scope: creates receipted, adoptions never

1. Receipts exist ONLY for successful create-mutation responses routed through the port
   (today exactly `createIssue`; the rule binds any future port create mutation —
   research R6 note). Adoption-path `confirmed-created` writes (gate-block adopt,
   unknown-outcome reconcile adopt, pending-reconcile adopt, match adoption) produce NO
   receipt and NO receipt-derived finding.
2. A response lacking a usable issue id/key still gets a receipt (the acceptance
   happened); the receipt is never read back (nothing to target) and resolves
   `create-unverified` — never loss (data-model §3).

## C1.4 Inspection surface (FR-013)

Enumerating `receipts/` answers, per task and without external tooling: receipt
present/absent (dispatched-and-accepted?), `issueId`/`issueKey` (the accepted id),
`latestOutcome` (verification outcome) and the full attestation trail. Receipt-absent +
intent-absent ⇒ never dispatched for that task; unclassified indeterminate intent +
receipt-absent ⇒ accepted-but-unreceiptable.

## C1.5 Enforcement

Unit: writer idempotency (replay appends nothing), append-only growth (arrays never
shrink), screening of `failureDetail`, `confirmed-created` unreachable without a row
(injected write failure ⇒ indeterminate unclassified + failed cell + never re-dispatched
across three further runs). Integration: `state-fs`-style permission/atomicity posture;
ledger never deletes rows across runs.
