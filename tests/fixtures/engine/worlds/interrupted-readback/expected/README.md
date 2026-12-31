# Expected outcomes — world `interrupted-readback`

run 1 — receipt row exists with attestations=[] (unobserved); the aborted run writes no
  report claims about it.
run 2 — pre-apply pass resolves by the re-added/kept world state: present ⇒ closed, no
  marker; absent ⇒ first create-accepted-then-absent finding; read-failed ⇒ unverified.
