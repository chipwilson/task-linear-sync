# World `read-outage-readback`

Feature 032 (`specs/032-accepted-create-receipts`) scenario world: Two receipted creates; the test scripts a fake getIssue failure on one receipt's read-back and leaves the other a clean null ⇒ per-receipt resolution: one absent pairing (loss, count 1) + one unverified (read-failed, never a loss). Total-outage variant: count 0 with unverifiedCount > 0 only, condition (f) passes, no blame text (032 US3, quickstart Scenario 3). Fault injection lives in tests/integration/read-outage-readback.test.ts.

Faults are injected in the tests (harness seams), never scripted in `world.json`; this directory pins the repo
shape, teams, config, and clock the scenarios share. See `tests/helpers/engine-harness.ts`
for the world schema.
