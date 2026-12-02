# Contract C9: Create-Intent Ledger — Re-Ambiguity Extensions (additive)

**Owns**: durable ledger additions (`src/domain/run-records.ts`, `src/state/intent.ts`).
**Consumers**: engine apply lane, report assembly, the external test fleet's ledger reader.
**Base**: feature 027's ledger surface (classification + resolution posture fields). Nothing here renames, retypes, or removes any existing field; `CreateIntentStatus` values are unchanged. See [data-model.md §1–§3, §7](../data-model.md) for shapes.

## C9.1 New optional record fields

`CreateIntent` gains ONLY: `reAmbiguous?: true`, `reAmbiguityCount?: number`, `reAmbiguity?: ReAmbiguityRecord`, `trail?: ReAmbiguityTrailEntry[]`, `terminal?: "contained-reambiguated"`.

- C9.1.1 All five are ABSENT on: rows written before this feature; rows that never re-ambiguate; multi-carrier rows; pre-027 legacy rows. Absence ⇒ byte-identical pre-028 serialization.
- C9.1.2 `reAmbiguity.originalClass` is the row's record-time class at FIRST observation; it is never re-pointed.
- C9.1.3 `terminal` complements `status` — readers MUST keep using `status`/027 resolution for containment semantics; `terminal` adds reproducibility status only.

## C9.2 Trail append rules

- C9.2.1 Appending a `ReAmbiguityTrailEntry` and incrementing `reAmbiguityCount` happen in ONE atomic read-modify-atomic-write with the outcome record (research D7). A crash between them is structurally impossible.
- C9.2.2 Entries are `seq`-ordered, append-only, never rewritten or deleted; the row file remains the sole authority for the count.
- C9.2.3 The idempotency key `(intentId, runId, observationKind)` appears at most once — a resumed or replayed run observes, does not double-count.
- C9.2.4 `trigger: "alternate-channel-search"` entries record the attempt outcome but do NOT increment `reAmbiguityCount` (only identical OUTCOME re-observations count).

## C9.3 Terminal posture `contained-reambiguated`

- C9.3.1 Set only after a trail entry with `reAmbiguityCount ≥ 2` AND a recorded `AlternateChannelAttempt` outcome (including `"skipped"`).
- C9.3.2 Carries 027's containment posture unchanged (never replayed, subtree skipped, honest degradation each run) and adds FROZEN semantics: zero per-run tracker reads; no later observation (including an out-of-band human fix) reopens, re-probes, or adopts (spec clarification 2026-12-02).
- C9.3.3 Reaching the terminal NEVER alters the per-intent dispatch budget record; total create requests for the intent stay ≤ original + guarded (1 + 1, 027).

## C9.4 Compatibility

- C9.4.1 Pre-028 ledger readers (fleet pinned to 0.11.0) parse post-028 rows unchanged: unknown optional fields are ignorable; no existing key changes meaning.
- C9.4.2 `listIntentsByTask` ordering semantics (oldest first, intentId tie-break) unchanged.
