# Expected outcomes — world `read-outage-readback`

partial outage — count 1 (the clean absent pairing) + unverifiedCount 1 (the scripted
  read failure); verdict degraded by the loss, never by the unknown.
total outage — count 0, unverifiedCount n; no loss-attribution text anywhere; CI
  condition (f) passes.
