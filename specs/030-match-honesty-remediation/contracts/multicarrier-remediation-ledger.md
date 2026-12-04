# Contract C17: Multi-Carrier Remediation — Evidence, Triggers, the Non-Creating Retry, and the Class Transition

**Owns**: multi-carrier `ContainmentEvidence` capture, the multi-carrier branch of the trigger evaluator, the resolution-only retry pipeline, the class-transition record, and the widened release preconditions (`src/domain/run-records.ts`, `src/state/intent.ts`, `src/engine/containment.ts`, `src/engine/apply.ts`, `src/engine/release.ts`, `src/cli/commands/intent-release.ts`).
**Consumers**: apply engine lane, `intent-release` CLI + `SyncEngine.releaseContainedIntent`, report (C18), tests.
**Base**: 029 contracts C12/C14 (zero-carrier machinery) — REUSED, with the documented amendments below; 0.12.0 FR-014 zero-request invariant; clarification Q1/Q2 (2026-12-04).

## C17.1 Structured competing-carrier evidence

- C17.1.1 The multi-carrier terminal write stores an additive `containment` block with `class: "multi-carrier"` and `carriers: [{ issueId?, issueKey, title }]` (non-empty, stable-sorted by `issueKey`) captured from the SAME observed candidate set that yields the classification — the containment moment is the only time the full set exists (research D5).
- C17.1.2 Re-containment appends FRESH snapshots as trail entries (029 discipline); the top-level block is never re-pointed; escalation and eligibility read the NEWEST snapshot.
- C17.1.3 Pre-030 multi-carrier rows (count-in-prose only) gain NOTHING retroactively; prose remains a non-machine surface (027/029 precedent).

## C17.2 C12 amendments (recorded in `docs/contract-amendments.md` the same change)

- C17.2.1 Eligibility: the 029 posture "multi-carrier stays permanently frozen" is AMENDED solely for rows whose newest snapshot carries `class: "multi-carrier"` AND non-empty `carriers[]`. Evidence-less rows (any class) keep the frozen, escalation/accounting-only posture verbatim (clarification Q1 option B; spec US3 AC7).
- C17.2.2 `uncontainCreateIntent` precondition generalizes to: newest snapshot present AND (for multi-carrier) `carriers[]` non-empty AND a valid same-run trigger proof; class checks evaluate the NEWEST snapshot (enables C17.4 transitions into zero-carrier). `TERMINAL_RESOLUTIONS` and the ordinary terminal guards stay UNTOUCHED — the sole-writer pattern is unchanged.
- C17.2.3 `releaseContainedIntent` / `intent-release` accept evidence-bearing multi-carrier rows with the same durability, identity-keying, one-cycle, non-self-renewing, idempotency-pairing semantics as zero-carrier rows (C12.3 reused verbatim). Precondition refusals keep the existing usage/abort exit posture.

## C17.3 Trigger evaluation (pure, gated)

- C17.3.1 evidence-change ⇔ the row's CURRENT derived presented title (exact normalized equality under the active preset — no similarity) matches NONE of the newest snapshot's `carriers[].title` values. A row-task rename lifts; a sibling-only rename that leaves the row title matching a recorded carrier does NOT lift (the carriers still compete for this row).
- C17.3.2 operator-release ⇔ pending `release-recorded` without matching `release-consumed` (C12.3.2). Both hold ⇒ release wins, consumed anyway.
- C17.3.3 Evaluation only inside a gated applying run, immediately before the frozen short-circuit; `plan`/`check`/CI/MCP never evaluate or act (FR-013 posture unchanged). No tracker access in the evaluator.

## C17.4 The non-creating retry cycle (resolution-only pipeline, D7/D8)

- C17.4.1 The multi-carrier retry re-runs carrier resolution on the existing bounded ladder (≤ 1 alternate-channel attempt per row per run via `ReAmbiguityRunState`) and owns NO dispatch call: it can issue ZERO `issueCreate` requests — structurally (working name `multiCarrierRetryPipeline`).
- C17.4.2 Outcomes are exhaustive: exactly one carrier → adopt and land (trail `retry-cycle-landed`); multiple → `retry-cycle-recontained` with fresh snapshot; all recorded carriers PROVEN absent (identity-ladder absence proofs) → trail `reclassified-zero-carrier` (C17.5). Never adoption "best of multiple"; never a create.
- C17.4.3 All tracker requests of the cycle occur inside the authorized cycle; unauthorized contained rows still show ZERO attributable requests (0.12.0 FR-014 preserved, request-log verifiable).
- C17.4.4 One trigger ⇒ one cycle; an unconsumed release stays pending for a later gated apply (029 semantics); cycles cannot self-renew or loop.

## C17.5 Class transition to zero-carrier (clarification Q2)

- C17.5.1 `reclassified-zero-carrier` is an append-only trail entry with a fresh zero-carrier evidence snapshot (§data-model 3), idempotency-keyed, produced only by C17.4.3 observation. The observing cycle creates nothing.
- C17.5.2 From then on the row participates in 029's escalation, accounting, and TWO exits with class read from the newest snapshot; a later create is possible ONLY under 029's absence-proof-guarded rules with a FRESH trigger — the multi-carrier lineage can never shortcut into a create (C16 gate still applies).
- C17.5.3 `ambiguityClass`/`resolution`/`terminal` on the row body are NOT rewritten; history stays append-only and fully replayable.

## C17.6 Honesty invariants

- C17.6.1 Determinism (FR-015): identical row + plan + releases ⇒ identical trigger, identical retry outcome, identical reports (property-tested; permutation/clock invariant).
- C17.6.2 No new exit code; no finding-kind value; report/CI changes are additive (C18). Exit 9 persists while any containment persists.
- C17.6.3 Legacy evidence-less multi-carrier rows: writer and release preconditions REFUSE them structurally; they never transition, never release, never un-contain (clarification Q1 preserved exactly).
