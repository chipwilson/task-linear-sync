# World `delayed-visibility`

Feature 032 (`specs/032-accepted-create-receipts`) scenario world: Run 1: create accepted, the issue is hidden before the post-apply read-back (same injection as accepted-create-lost) ⇒ absent attestation + loss finding. The test re-adds the SAME issue id before run 2 ⇒ the pre-apply re-read pass CLOSES the receipt with a delayedVisibility attestation; run 2 reports no loss entry for it; run 3 issues no getIssue for the id and exactly one issue exists for the task across the whole history (032 US2, quickstart Scenario 2).

Faults are injected in the tests (harness seams), never scripted in `world.json`; this directory pins the repo
shape, teams, config, and clock the scenarios share. See `tests/helpers/engine-harness.ts`
for the world schema.
