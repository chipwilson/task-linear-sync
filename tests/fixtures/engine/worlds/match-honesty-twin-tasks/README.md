# match-honesty-twin-tasks

Feature 030 US1 (T006, quickstart Scenario 1, acceptance 1, SC-001): two plan tasks share
the base title `Tasks` — one under `specs/changes/`, one under `specs/initiatives/`
(default `feature-prefixed` preset). The tracker pre-seeds the initiatives task's
LEGITIMATE durable carrier (`ACME-2`, canonical attachment = the current `initiatives/1.1`
uuid, decorated title `initiatives: Tasks`) plus a rename-era ORPHAN look-alike (`ACME-1`,
same decorated title, NO attachment — its feature component exists only through the exact
decoration grammar, C15.1.1's fallback). Pre-030, `isContiguousSubsequence` containment
leaks `title-contained` across the feature boundary (39 + same-project 10 = 49 ≥ plausible
floor) and the assignment adopts the orphan for the `changes` task — a cross-feature
pairing that then rewrites `ACME-1`'s title to `changes: Tasks` with no honesty signal.
030 posture (C15.2.1/C15.2.5): the gate parses `initiatives` from the decoration,
`initiatives !== changes` skips the whole title-credit block, the residual (same-project
10) sits below the plausible floor, the look-alike is NOT adopted, and the `changes` task
creates its OWN carrier; the orphan surfaces only through the existing `unmapped`
projection with zero title writes on either side. The initiatives pairing converges with
zero title diffs. Placeholder identities only; fixed clock.
