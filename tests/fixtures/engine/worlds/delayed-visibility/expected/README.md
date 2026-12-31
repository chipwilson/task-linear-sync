# Expected outcomes — world `delayed-visibility`

run 1 — absent attestation + loss entry (same as accepted-create-lost).
run 2 (issue re-added) — pre-apply pass appends outcome=present with
  delayedVisibility=true; report has NO acceptedCreateLosses entry for the receipt.
run 3 — the receipt's attestation trail never grows again (the ledger observes nothing;
  plan-time stability reads are the pre-existing per-run subsystem, not the ledger);
  zero creates; exactly ONE issue exists for the task across the whole history.
