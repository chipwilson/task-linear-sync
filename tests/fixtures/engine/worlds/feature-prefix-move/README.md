# feature-prefix-move

Feature 026 FR-013 / clarification Q1 move world (T008). The task file lives under
`specs/billing/` while the seeded checkpoint still records the **pre-move** feature
identity: decorated presentation title `auth: Rotate the alpha report`, `baseTitle`
`"Rotate the alpha report"`, `featureName` `"auth"`. Durable identity survived the
move — the canonical attachment URL and the checkpoint key carry the CURRENT (billing)
task uuid, so the issue is matched by durable identity and never orphaned. Under the
default preset run 1 emits exactly ONE `title-prefix-changed` refresh to
`billing: Rotate the alpha report` on the SAME issue id; run 2 reports zero title
operations (data-model §5 row 3). Placeholder identities only; fixed clock.
