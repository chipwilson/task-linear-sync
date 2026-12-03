# Contract C12: Containment Ledger — Zero-Carrier Evidence, Release, and the Un-containment Writer

**Owns**: additive `CreateIntent` extensions and the ledger writers (`src/domain/run-records.ts`, `src/state/intent.ts`).
**Consumers**: `src/engine/apply.ts`, `src/engine/reambiguity.ts`, `src/engine/containment.ts`, `src/engine/report.ts`, the `intent-release` command (C14), external fleet ledger readers (pinned consumers).
**Base**: 027 FR-012 terminal guard + 028 contract C9 trail discipline. Amends neither; this contract adds the ONLY new state-changing path and records the documented freeze amendment.

## C12.1 Additive row fields (absent ⇒ byte-identical)

- C12.1.1 `containment?: ContainmentEvidence` (data-model §2) is written ONLY by the zero-carrier terminal write, exactly once (first containment), and never re-pointed. Later retry cycles append evidence SNAPSHOTS as trail entries; the top-level block stays the original record.
- C12.1.2 `containment.class === "zero-carrier"` always (V1). No multi-carrier or search-failure row ever gains the block.
- C12.1.3 Presence of `containment` is the post-029 era marker (research D8). No timestamp or feature-version field is consulted anywhere.

## C12.2 The terminal guard stays; one named exception

- C12.2.1 `transitionCreateIntent` and `recordReAmbiguityObservation` keep the 027/028 terminal guard EXACTLY: any state-changing patch against a terminal row throws. Unchanged code paths, unchanged errors.
- C12.2.2 `uncontainCreateIntent(store, intentId, triggerProof)` is the only writer allowed to move a terminal zero-carrier row. It throws unless: `resolution === "permanently-contained"` ∧ `ambiguityClass === "zero-carrier"` ∧ `containment` present ∧ a valid `UncontainmentDecision` (C14.1) was produced by the SAME run. It applies `{ resolution: "re-resolvable", status: "indeterminate" }`, clears `terminal`, and appends `uncontained` trail + `transitions` audit in ONE atomic write.
- C12.2.3 Legacy rows (`containment` absent) and multi-carrier rows can NEVER satisfy the precondition — the immutability they enjoy today is unchanged (FR-010, clarification Q3).
- C12.2.4 Amendment record: the 028 clarification "terminal rows never reopened" is narrowed for post-029 zero-carrier containments by this contract alone, mirrored in `docs/contract-amendments.md` in the same change (Governance: no silent deviation).

## C12.3 Operator release entries

- C12.3.1 `release-recorded` / `release-consumed` are append-only trail entries (data-model §3) written by ledger writers that NEVER change `status`/`resolution`/`terminal` (terminal-safe append, mirroring C9.2.4 evidence-only posture).
- C12.3.2 Pairing: pending ⇔ a `release-recorded` idempotencyKey with no matching `release-consumed`. One recorded release authorizes at most ONE un-containment (consumed by the first gated apply that honors it, in stable `seq` order); releases survive aborts and processes (durable); a consumed release is never re-honored.
- C12.3.3 Replays are safe: repeated `intent-release` with the same idempotencyKey appends nothing (C9.2.3 discipline); distinct explicit invocations create distinct keys (each grants one cycle).
- C12.3.4 `actor`/`reason` pass the `Security_Screener`; credentials never appear (Principle I / credential constraint).

## C12.4 Retry-cycle and re-containment records

- C12.4.1 An un-containment tag is recorded on the guarded spawn row's lineage (`spawnedFromIntentId` + trigger in trail) so lifetime dispatches per intent are auditable 1:1 against un-containment triggers (mirrors 027 SC-003 guard correspondence).
- C12.4.2 Re-containment after a failed retry writes a trail evidence snapshot with the CURRENT `collisionTitles`; escalation (C13) names the newest snapshot's titles (FR-005).
- C12.4.3 Alternate-channel attempts on a retry cycle reuse C11 shapes unchanged; `ReAmbiguityRunState` enforces ≤ 1 channel attempt per intent per run (clarification Q2). The channel ladder, caps (`SEARCH_LIMIT`, `CANDIDATE_CAP`, `CONFIRM_PAGE_CAP`, enumeration cap), and identity-confirmation rule (candidates only propose; carrier confirms) are untouched.

## C12.5 Durability invariants

- C12.5.1 All writes are read-modify-atomic-write via `StateStore` (owner-only, outside the working tree); no partial release/un-containment state is observable after a crash.
- C12.5.2 Rows are never deleted; trail/`transitions` arrays only grow; monotonic `seq`; injected clock only.
- C12.5.3 Contract test: a pre-029 fixture row round-trips through 029 readers and re-serializes byte-identically (absent-fields discipline).
