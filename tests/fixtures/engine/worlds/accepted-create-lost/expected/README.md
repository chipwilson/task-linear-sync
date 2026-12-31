# Expected outcomes — world `accepted-create-lost`

expected/report.json — `acceptedCreateLosses.count` = 1; the entry carries intentId, taskUuid,
  issueId/issueKey (from the accepted response), stepIndex, attempt 1, acceptedAt,
  attestedAbsentAt (1 stamp).
expected/state — `receipts/<intentId>.json` written BEFORE `intents/<intentId>.json`
  reaches confirmed-created; one attestation outcome=absent, notFound=true, idempotencyKey
  intentId|runId|same-run-readback.
expected/verdict — degraded (run exit 9 via the existing mapping); zero create/retry calls
  recorded after the create itself (read-back performs no mutations).
