## Phase 3: Accepted-create receipt drill

- [ ] 3.1: Receipt the accepted-create probe
  Receipt body — exists only in the spec. The first receipted create's read-back is
  scripted to FAIL (transport outage) while the second resolves clean ⇒ per-receipt
  resolution (feature 032 US3).

- [ ] 3.2: Receipt the accepted-create control
  Control body — the second zero-match create; its read-back resolves clean (present
  or authoritative absence depending on the scenario's injection).
