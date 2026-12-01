# feature-prefix-plain-preset

Feature 026 US2 escape-hatch world (T015). Same task/issue material as
`feature-prefix-upgrade` (legacy undecorated seeds + raw tracker titles) with
`issueTitlePreset: "plain"` configured. Under `plain` the plan must be byte-identical
to the pre-feature pins: zero title operations on the seeded cells, the create title
for task 1.3 exactly the raw derived title, and `desiredTitle` on every title-bearing
cell equal to the pre-feature (undecorated) value — byte-for-byte the current release
(SC-004, FR-005). Preset flips (plain → prefixed → plain) are driven test-side via
`buildWorld` config overrides: exactly one `title-prefix-changed` per affected task per
flip, then convergence (FR-007; data-model §5 row 2). Placeholder identities; fixed
clock.
