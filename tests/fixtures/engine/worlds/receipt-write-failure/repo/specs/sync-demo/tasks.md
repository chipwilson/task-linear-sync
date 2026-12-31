## Phase 3: Accepted-create receipt drill

- [ ] 3.1: Receipt the accepted-create probe
  Receipt body — exists only in the spec. The fake world ACCEPTS the create and
  then loses the issue before the post-apply read-back, so the run must produce a
  durable receipt plus an authoritative-absence attestation (feature 032).
