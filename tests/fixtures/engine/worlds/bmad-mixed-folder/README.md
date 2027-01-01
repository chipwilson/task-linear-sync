# bmad-mixed-folder (feature 039, T011)

One BMAD feature folder (`billing`) containing BOTH `tasks.md` (6 checkbox lines, one
title repeated) and `stories/*.md` (story 4.1 repeats the tasks.md title "Implement the
refund reversal flow", carries `Status: done`; story 4.2 carries the unrecognized
`Status: ready-for-dev`). Proves US2/SC-002: `tasks.md` is the task document, the stories
are demoted sibling evidence, and no identity is duplicated (contract C4.1). `nolister/`
proves stories bind when no `tasks.md` exists (C4.2). Covered by
`tests/integration/engine-039-bmad-mixed-folder.test.ts`.
