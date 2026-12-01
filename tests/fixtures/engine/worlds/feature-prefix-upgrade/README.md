# feature-prefix-upgrade

Feature 026 US1 upgrade world (T007). Seeded from `expected/checkpoint-seed.json`:
genuine **pre-026 state** — undecorated checkpoint titles, no `baseTitle`/`featureName`
fields, and tracker issues holding the raw titles the pre-feature release wrote. The
default `issueTitlePreset` (`feature-prefixed`) therefore fires exactly the one-time
upgrade churn the spec demands (US1 AC2, SC-007): run 1 emits one `title-prefix-changed`
per affected entry (title channel + `desiredTitle` equal to the decorated write), run 2
over unchanged inputs performs zero title operations (SC-002). Task 1.3 has no
checkpoint — its `create` input carries the decorated, SCREENED title
(`auth: Rotate [REDACTED] report` under the test screener, FR-009). All identities are
placeholders; the clock is fixed at `2026-01-01T00:00:00.000Z`.
