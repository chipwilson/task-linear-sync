# Contract C14: Un-containment Triggers and the Operator Release Surface

**Owns**: the pure trigger evaluator (`src/engine/containment.ts`), its application inside the gated apply (`src/engine/apply.ts`), the retry-cycle entry, and the `intent-release` command + programmatic API (`src/cli`, published API index).
**Consumers**: `apply` engine lane, CLI users, programmatic API consumers, tests (unit/property/e2e).
**Base**: 027 re-resolution pipeline + 028 C11 alternate channel + C12 ledger writers. Amends none; adds the trigger layer only.

## C14.1 Trigger evaluation is pure and gated

- C14.1.1 `evaluateUncontainment(row, currentPlanDerivedTitles, runId)` is a pure function returning `UncontainmentDecision` (data-model §4 truth table). Inputs: the row's recorded collision evidence (newest snapshot) and the CURRENT plan's derived normalized titles (the exact derivation used by title matching — same normalization profile, no new comparison rule). No tracker access, no clock, no environment.
- C14.1.2 Evaluation happens ONLY inside a gated applying run, immediately before the frozen `contained-reambiguated` short-circuit. `plan`, `check`, `inventory`, MCP read tools, and the CI action never evaluate or act on triggers (FR-013).
- C14.1.3 Both triggers may hold; the decision prefers `operator-release` (the release is consumed either way — C12.3.2).
- C14.1.4 Determinism (FR-012, Q1): same row + same plan bytes ⇒ same decision; renaming ANY task in the collision set (contained task or sibling) such that the row's current derived title collides with nothing counts as evidence change; unrelated edits (description, content outside titles, other tasks' renames that leave a collision standing) do not. Property test asserts permutation- and clock-invariance.
- C14.1.5 Legacy rows (no `containment` block) always decide "remain contained" (Q3); multi-carrier rows are never evaluated (FR-010).

## C14.2 Retry cycle bounds (Q2)

- C14.2.1 One un-containment trigger authorizes exactly ONE retry cycle in that run: the ordinary 027 re-resolution path (probe → exactly-one adoption / multi-carrier containment / zero → ONE absence-proof-guarded re-dispatch spawned as a new attempt row tagged with the trigger).
- C14.2.2 No second dispatch, no second trigger per cycle, and no trigger persists into a later run: an evidence-change trigger re-evaluates fresh each run (if the collision stands again, nothing un-contains); an un-honored release (e.g. run aborted before dispatch) remains pending for the next gated apply (US4 AC2).
- C14.2.3 Alternate channel: re-granted per ambiguity-termination event, enforced ≤ 1 per intent per run via `ReAmbiguityRunState.channelSpent` (C12.4.3). Request-log assertion (integration test): channel attempts for an intent ≤ un-containment events for that intent, and ≤ 1 per run — always.
- C14.2.4 Engine-driven reopening is structurally impossible: absent a trigger the frozen short-circuit behaves exactly as 028 (zero tracker reads, clause persists in reports).

## C14.3 `intent-release` command (CLI)

- C14.3.1 Usage: `task-linear-sync intent-release <intentId|taskUuid> [--reason <text>] [--json]`. Resolves a single target row; taskUuid ambiguity (multiple rows) selects the newest by the existing `listIntentsByTask` order and prints the resolved `intentId`.
- C14.3.2 Preconditions (clean diagnostics, non-zero existing usage error code): row exists; post-029 era (`containment` present); `ambiguityClass === "zero-carrier"`; `resolution === "permanently-contained"`; no pending unconsumed release unless a NEW explicit invocation supplies a fresh idempotencyKey (each explicit call grants one cycle — C12.3.3).
- C14.3.3 Effects: ONE ledger append (C12.3) via the engine writer; ZERO tracker mutations; zero repository writes; run-state storage posture (atomic, owner-only, out of tree). Prints the durable `intentId` + release key and the statement that the next applying run will retry once.
- C14.3.4 Principle V: the CLI is a thin adapter over the same engine/ledger writer exposed programmatically (`releaseContainedIntent(deps, target, options)`); no divergent validation.

## C14.4 Honesty invariants

- C14.4.1 Every un-containment, retry outcome, release recording/consumption, and re-containment appears in run reporting (C13) and the trail (C12.4); nothing about the remediation path can silence an unresolved condition.
- C14.4.2 A retry that re-contains escalates again naming the CURRENT conflicting titles (C12.4.2/C13.2); fix-and-retry cycles cannot oscillate into unbounded dispatch (each cycle needs a fresh human action or fresh evidence change).
- C14.4.3 Exit-code table unchanged end to end: apply success 0 / degraded 9; `intent-release` uses existing CLI usage/operational codes; CI uses its existing failure posture with condition (d).
