# World `accepted-create-lost`

Feature 032 (`specs/032-accepted-create-receipts`) scenario world: Task 3.1 is zero-match ⇒ a fresh create dispatches and the fake ACCEPTS it. The test then removes the created issue from the fake world at the first targeted getIssue (the post-apply read-back) ⇒ authoritative absence: receipt row + absent attestation + acceptedCreateLosses count 1 + degraded verdict (032 US1, quickstart Scenario 1). Fault injection lives in tests/integration/accepted-create-loss.test.ts.

Faults are injected in the tests (harness seams), never scripted in `world.json`; this directory pins the repo
shape, teams, config, and clock the scenarios share. See `tests/helpers/engine-harness.ts`
for the world schema.
