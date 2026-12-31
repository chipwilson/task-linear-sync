# Specification Quality Checklist: Fix Done-Status Derivation for Marked-Complete Tasks and Checkmark-Free Titles

**Purpose**: Validate specification completeness and quality before proceeding to planning
**Created**: 2026-12-31
**Feature**: [spec.md](../spec.md)

## Content Quality

- [x] No implementation details (languages, frameworks, APIs)
- [x] Focused on user value and business needs
- [x] Written for non-technical stakeholders
- [x] All mandatory sections completed

## Requirement Completeness

- [x] No [NEEDS CLARIFICATION] markers remain
- [x] Requirements are testable and unambiguous
- [x] Success criteria are measurable
- [x] Success criteria are technology-agnostic (no implementation details)
- [x] All acceptance scenarios are defined
- [x] Edge cases are identified
- [x] Scope is clearly bounded
- [x] Dependencies and assumptions identified

## Feature Readiness

- [x] All functional requirements have clear acceptance criteria
- [x] User scenarios cover primary flows
- [x] Feature meets measurable outcomes defined in Success Criteria
- [x] No implementation details leak into specification

## Notes

- Items marked incomplete require spec updates before `/speckit.clarify` or `/speckit.plan`
- Validation ran 2026-12-31 with one correction iteration: two contradictory edge-case bullets
  (marker handling on own-checkbox task titles; what counts as a criterion) were rewritten to be
  unambiguous, and one Independent Test step that implied an unintended un-marking scenario was
  reworded. All items pass on re-review.
- **Amendment re-validated 2026-12-31 (status-line override)**: FR-014–FR-018, US1 scenarios 7–10,
  the status-line edge cases (forms, multiple lines, wordlists, unrecognized values, document-style
  exclusion, status-vs-marker disagreement), FR-003's carve-out, SC-006, and the amendment
  assumptions were checked for testability and ambiguity; all items pass. No clarifications block:
  the override semantics were stated explicitly by the requester ("overriding all other mechanisms
  if it is present"), and the never-guess fallback for unrecognized values follows the product's
  established posture.
- **Amendment 2 re-validated 2026-12-31 (started → In Progress)**: the binary unfinished→Backlog
  mapping was corrected to a three-way mapping — complete → completion state, started-but-unfinished
  (In Progress/Blocked/In Review) → the team's started ("In Progress") state, not-started/abandoned
  (Pending/To Do/Not Started/Cancelled/Failed) → backlog. Spec updates: FR-004 three arms, FR-016 /
  FR-016a split, FR-017 three-way fallback, new FR-017a (cross-run three-way target tracking so
  Backlog → In Progress without completing is detected), US1 scenarios 8–11, the three-way
  "Recognized values" edge, the configurable-started-identity edge, SC-006, and the classification
  assumptions. All checklist items pass on re-review; no [NEEDS CLARIFICATION] markers.
- **Amendment 3 re-validated 2026-12-31 (six classes + fully configurable mapping)**: the mapping was
  corrected to the requester's six-class table (started→In Progress, review→In Review, To Do→To Do,
  Pending/Not Started→Backlog, Cancelled→Canceled) and made fully user-configurable (US4 added, P1):
  per-team `statusMapping` class→state table + vocabulary with shadowing, bare-state word entries,
  per-team isolation, snapshot validation, and configuration-change convergence. Spec updates:
  FR-004/005/006/007 reworked to resolved-target language, FR-015–FR-016b six-class override rules,
  FR-017 both-vocabulary fallback, FR-017a target-name tracking, new FR-019–FR-023 (configurability,
  framework neutrality, validation, gating), US1 scenarios 8–12 rewritten + new US4 (9 scenarios),
  new Status Mapping entity, SC-006 reworked + SC-007 added, and updated edge cases/assumptions.
  Judgment calls made (not clarifications): `Failed` defaults to the canceled class, `under review`
  and bare `review` join the review defaults, `backlog` is a recognized backlog value — all reversible
  via the now-configurable vocabulary, and documented in Assumptions. All checklist items pass on
  re-review; no [NEEDS CLARIFICATION] markers.
- **Amendment 4 re-validated 2026-12-31 (adapter consistency)**: added FR-024 (all seven supported
  framework adapters — bmad, spec-kit, open-spec, kiro, spec-superpower, spec-kitty, generic — must
  use the status mapping consistently: one recognizer after adapter extraction, one config resolver,
  same scope boundaries, no adapter-local status logic), rewrote US4 scenario 9 to enumerate the
  adapters and added scenario 10 (identical-outcome matrix incl. structural containers and the
  document-task exemption), added the adapter-consistency edge case, SC-008, and the consistency
  assumption. Testability: the matrix is automated (unit + integration); ambiguity none — the
  framework set is code-defined (`FrameworkId`), not open-ended. All checklist items pass on
  re-review; no [NEEDS CLARIFICATION] markers.
- Judgment calls recorded as Assumptions: recognition wordlists (Complete/Completed/Done vs the
  listed unfinished words), first-status-line-wins, cancelled/failed → backlog (not a tracker
  canceled state), work-package documents keep their dedicated mission-event status authority,
  descriptions stay faithful source mirrors.
