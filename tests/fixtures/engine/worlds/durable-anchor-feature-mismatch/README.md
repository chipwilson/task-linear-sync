# durable-anchor-feature-mismatch

Feature 030 US1 (T008, C15.3, quickstart Scenario 5): an established pair whose durable
identity anchor MATCHES the current task (canonical attachment + checkpoint carry the
CURRENT task uuid `5a1335c2-…`) while the feature components disagree — the plan task lives
under `specs/changes/` (plan feature `changes`) and the carrier's durable metadata +
decorated title name the OTHER feature (`initiatives`). Pre-030, run 1 rewrites the
carrier's title to `changes: Sync the delta report` (the guess the defect report forbids).
030 posture: the pair is KEPT, the title WRITE is suppressed (neither title rewritten),
non-title fields keep syncing (the description push proves it), and every run carries the
loud degradation finding with additive attributes `{ featureIdentityMismatch: true,
expectedFeature, actualFeature }` in the EXISTING degradation vocabulary. Checkpoint
baseline mirrors the carrier (title `initiatives: Sync the delta report`, featureName
`initiatives`, description hash = the stale tracker text ⇒ clean baseline, safe local-wins
push). Placeholder identities only; fixed clock.
