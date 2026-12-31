# Expected outcomes — world `receipt-write-failure`

state — intent status=indeterminate with NO ambiguityClass and NO resolution; audit
  trail entry names the receipt-write failure; NO receipts/ row exists.
report — cell outcome failed, detail contains the 'outcome indeterminate' discriminator
  (create-indeterminate degradation posture).
runs 2–4 — zero createIssue calls for the task (permanent containment).
