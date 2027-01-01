# bmad-trio-docs (feature 039, T002)

The classic BMAD trio layout — `docs/bmad/prd.md`, `docs/bmad/architecture.md`,
`docs/bmad/tasks.md` — pinned as the FR-009/SC-005 byte-identity baseline. Feature 039's
`_bmad-output/` root, story-doc recognition, precedence pass, and exclusions MUST leave this
world's discovery, plan, and run-report bytes unchanged
(`tests/contract/report-039-bmad-trio-additivity.test.ts`, regenerate deliberately with
`UPDATE_039_FIXTURES=1`).

The `tasks.md` file carries 12 checkbox lines with unique titles (a clean `applied` run —
no same-title lane needed here; that lane is exercised by `bmad-mixed-folder`). The
`prd.md`/`architecture.md` siblings exercise the disjunctive bmad detection and the
sibling-evidence lane. Placeholders only (Principle III).
