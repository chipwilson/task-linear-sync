# World `interrupted-readback`

Feature 032 (`specs/032-accepted-create-receipts`) scenario world: Create accepted and receipted, then the run aborts (harness armInterrupt on a post-receipt port call) BEFORE the read-back: the receipt exists with zero attestations (unobserved) and no report claims anything. A later gated run's pre-apply pass resolves it (present ⇒ closed, no marker; absent ⇒ first finding; failed ⇒ unverified) (032 Edge Case 3, quickstart Scenario 5).

Faults are injected in the tests (harness seams), never scripted in `world.json`; this directory pins the repo
shape, teams, config, and clock the scenarios share. See `tests/helpers/engine-harness.ts`
for the world schema.
