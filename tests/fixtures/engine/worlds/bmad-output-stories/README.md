# bmad-output-stories (feature 039, T006)

Current BMAD-method output layout: `_bmad-output/` roots with `planning-artifacts/` and
`implementation-artifacts/` artifact subfolders and per-feature story files. Proves
US1/SC-001: one plan feature per feature folder (`payments`, `search`), tasks equal to the
folder's checkbox lines, no structural word as a feature name, and a prose-only story
(`empty-feature`, shape B4) that never binds. Covered by
`tests/integration/engine-039-bmad-output-stories.test.ts` and
`tests/unit/discovery-bmad-039.test.ts`.
