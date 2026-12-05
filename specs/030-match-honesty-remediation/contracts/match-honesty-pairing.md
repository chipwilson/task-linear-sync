# Contract C15: Match Honesty — Feature Identity as an Identity Part of the Title Channel

**Owns**: the feature-identity gate in the title channel (`src/matching/scoring.ts`), the decoration-grammar parser (`src/titles/`, `parseFeatureDecoration`), and the durable-anchor disagreement posture (`src/engine/classify.ts` title-write decision).
**Consumers**: `src/matching/` orchestrator + assignment, the apply pairing/update lanes, tests (unit/integration).
**Base**: 006 scoring signals (frozen weights/normalization), 026 C3 title-prefix posture, 027 "cause prose is not a matching surface", Constitution II anchor precedence. Amends signal BEHAVIOR of the title channel only via the gate below — recorded in `docs/contract-amendments.md` in the same change.

## C15.1 FeatureIdentity derivation (pure, deterministic)

- C15.1.1 Task side: `task.featureName` (present exactly when the active preset decorates with it). Candidate side: `candidate.featureName` from durable sync-attachment metadata (`src/matching/projection.ts`), else — for `feature-prefixed` presets only — the EXACT decoration grammar `^([A-Za-z0-9_-]+): ` parsed from the candidate title (the deterministic inverse of `decorateFeaturePrefix`, `src/titles/decorate.ts` L17–23). Else `undefined` (unknown).
- C15.1.2 No similarity, proximity, case-folding beyond the existing normalization, or fuzzy matching participates in feature derivation. `plain` presets yield `undefined` on both sides.

## C15.2 The title-channel gate

- C15.2.1 In `scorePair`, when BOTH FeatureIdentity values are defined and DIFFER, NO title-channel signal is awarded: `title-exact`, `title-contained`, AND `title-fuzzy` are all suppressed for that pair. Consequently the pair can never adopt/update via the title channel.
- C15.2.2 When either side is `undefined`, the title channel behaves EXACTLY as pre-030 (unknown ≠ mismatch; no invented identities).
- C15.2.3 Non-title identity signals (`durable-uuid`, `issue-ref-exact`, `local-task-id`, and the alignment signals) are UNTOUCHED — they remain legitimate cross-feature identity channels (Constitution II move/rename survival).
- C15.2.4 `normalizeTitle` (`src/matching/normalize.ts`) and all frozen weights/bands are byte-unchanged; the gate composes strictly before the title-credit block. Gate state contributes no score points of its own.
- C15.2.5 A gate-blocked task follows the ORDINARY unmatched path (create path subject to C16); the rejected look-alike surfaces only through existing `unmapped`/stale projections — zero title writes on either side, ever (FR-002).

## C15.3 Durable-anchor disagreement posture

- C15.3.1 A durable-identity match (`task.stableUuid === candidate.durableTaskUuid`) with a feature-component disagreement: the PAIR is kept (Constitution II); every non-title field sync continues.
- C15.3.2 The title WRITE is suppressed: the `titleChanged` decision (`src/engine/classify.ts` L224–249) treats a feature-component mismatch as non-writable — neither title is rewritten on a guess (spec US1 AC4, FR-002/FR-003).
- C15.3.3 The run reports a LOUD finding: an existing-vocabulary degradation entry carrying additive attributes `featureIdentityMismatch: true`, `expectedFeature`, `actualFeature`. The degradation `kind` enum gains NO value (FR-013). The finding persists every run until the disagreement is resolved at the source.
- C15.3.4 Read-only surfaces (`plan`, `check`, CI input) render the finding with zero state transitions and zero tracker mutations.

## C15.4 Honesty invariants

- C15.4.1 The default (`feature-prefixed`) preset fails CLOSED: no run may cross-adopt or cross-update on a feature-component disagreement (property test over scripted feature pairs).
- C15.4.2 The `plain` preset keeps the documented escape hatch: the gate is inert and intentionally-repeated base titles behave exactly as 026 defined.
- C15.4.3 Determinism: the gate is a pure function of (task metadata, candidate metadata/title, preset) — same inputs ⇒ same score contributions, on every surface (Principle IV/V).
