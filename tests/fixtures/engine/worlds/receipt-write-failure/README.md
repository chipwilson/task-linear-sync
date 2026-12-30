# World `receipt-write-failure`

Feature 032 (`specs/032-accepted-create-receipts`) scenario world: Create accepted, but the receipts/ writer throws (test wraps the StateStore's writeJson for receipts/ keys). 'No record, no claim': the intent ends indeterminate UNCLASSIFIED (no ambiguityClass, no resolution), the cell reports failed with the 'outcome indeterminate' discriminator, nothing lands, and three further runs dispatch ZERO creates for the task (permanent containment, research R4) (032 US1 AC1, FR-002).

Faults are injected in the tests (harness seams), never scripted in `world.json`; this directory pins the repo
shape, teams, config, and clock the scenarios share. See `tests/helpers/engine-harness.ts`
for the world schema.
