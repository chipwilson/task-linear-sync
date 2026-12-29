# cc-sdd-structural / cc-sdd-structure-metadata (031 T019)

Hand-authored cc-sdd shape (rev `e2a0c671aef37a482404905b409ab5c27092b25b` shape only —
025 precedent, zero clones): `.kiro/specs/auth/tasks.md` with a `# Implementation Plan`
list-title heading, one numbered group (`## 1. Database changes`), one unnumbered group
(`## Rollout`), a nested sub-checkbox (folds under the default depth cap), and
`.kiro/settings/templates/tasks.md` (built-in exclusion, US3).

- `cc-sdd-structural` — default `headingTaskPolicy: "container"` (quickstart c.1).
- `cc-sdd-structure-metadata` — `headingTaskPolicy: "structure"` (quickstart c.2).

Driven by `tests/integration/engine-cc-sdd-structural.test.ts` and
`tests/integration/engine-heading-policy-flip.test.ts`.
