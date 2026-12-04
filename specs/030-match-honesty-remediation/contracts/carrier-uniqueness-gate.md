# Contract C16: Carrier Uniqueness — the Shared Pre-Create Dispatch Gate

**Owns**: the single pre-create carrier gate and the per-run dispatch-claim registry (`src/engine/apply.ts` / small `dispatch-gate` module) and their application on every dispatch leg.
**Consumers**: first-create leg, 027 guarded re-dispatch, spawned-intent landing, search-failure re-attempt lanes, tests (integration/e2e/property).
**Base**: 027 absence-proof guard (`reResolvableCreatePipeline` L1757–1804, `guardedReDispatch` L1856–1914), 028 bounded alternate channel (C11), 0.12.0 FR-014 zero-request invariant. Amends none; generalizes the existing per-leg re-check (apply.ts L1788–1792) into one shared gate.

## C16.1 The gate (structural, every leg)

- C16.1.1 NO apply path may issue an `issueCreate` whose canonical (normalized presented) title already has an OBSERVED carrier in the same project, per this run's carrier observations (candidate searches + identity confirmations already performed) or this run's own claim registry (§C16.2).
- C16.1.2 Every dispatch leg passes through the SAME gate function: (a) the first create of a flow; (b) the 027 guarded re-dispatch; (c) any re-attempt in a later run of an intent whose prior row is ambiguous of ANY class (`zero-carrier`, `multi-carrier`, `search-failure`) — the 0.11.0 "failed search never records zero-carrier" rule's REVERSE: a search that timed out while a carrier existed must never lead a later run to create a second one; the later run re-observes and lets ORDINARY classification decide.
- C16.1.3 On block, the row follows ordinary classification (exactly one carrier → adopt; multiple → multi-carrier containment per C17; zero → the 029 zero-carrier path) — never blind creation, never winner-picking.
- C16.1.4 Absence requires the existing POSITIVE same-run absence proof. Search failure, timeout, or budget exhaustion NEVER counts as absence (unchanged 027/028 posture, restated as a gate precondition).

## C16.2 Dispatch-claim registry (per run)

- C16.2.1 Key: `(targetTeamKey, targetProject, normalizedPresentedTitle)`. Value: the dispatching intent. Lives for the run; never persisted; zero cross-run coupling (determinism, Principle IV).
- C16.2.2 A canonical title already claimed by this run's own dispatched create cannot be created again by any other intent THIS run (kills same-run double-dispatch); the second claimer routes to classification (which observes the just-created carrier).
- C16.2.3 A spawned intent (C12.4.1 lineage) landing while the original ambiguous row still exists passes the gate exactly like every other leg: creation is blocked if a carrier exists; the row follows classification.

## C16.3 Tracker-state guarantee (the spec's acceptance-3 posture)

- C16.3.1 For every hermetic repro lane in this feature, the fake world ends with **at most one issue per normalized canonical title per project**; tests assert on `fake.world.issues` (canonical titles via `presentedTitle`), not only on reports.
- C16.3.2 Where two or more carriers exist for reasons OUTSIDE the engine (imported collision, pre-engine creation, human action), the lane classifies multi-carrier and CONTAINS: zero updates to either carrier, zero new creates for the title, no winner (spec US2 AC4) — the gate never repairs; it only refuses to add to the mess.
- C16.3.3 Zero create/update dispatches attributable to a row already carrying a carrier, verifiably from the request log (`callsOf(world, "createIssue", mark)` = ∅ for the blocked title).

## C16.4 Honesty invariants

- C16.4.1 The gate is a pure function of this run's observations + claims + the prior-row class; identical scripted inputs ⇒ identical outcomes and reports (Principle IV).
- C16.4.2 The gate introduces NO new exit code, finding kind, or report field; blocked dispatches surface through existing classification vocabularies (containment/landing entries, C13/C17/C18).
- C16.4.3 A property test sweeps scripted interleavings (timeout-with-carrier, spawned-over-live-row, double-claim) asserting the one-carrier-per-title tracker invariant holds in 100% of lanes (FR-016(3), SC-003).
