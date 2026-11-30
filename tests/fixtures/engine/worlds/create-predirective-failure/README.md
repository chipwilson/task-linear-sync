# create-predirective-failure

Feature 025 (R3/R4) pre-dispatch failure posture: a checked parent task whose
`createIssue` attempt is failed by an injected error named `TrackerConfigError`
(matched by NAME — the engine never imports tracker classes). The intent must go
terminal `failed` (NEVER `indeterminate`), the carrier reconcile must run ZERO
times (nothing dispatched), the child subtree is skipped, and a later run re-attempts
under a fresh intent and lands — the replay guard ignores `failed` rows, which are
never deleted.
