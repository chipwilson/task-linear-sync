# checked-create-bootstrap

Feature 025 (TLF-001) fleet signature: the reported `kiro/kiro-ec2autoshutdown`-shaped
task file (`tests/fixtures/parsing/kiro-plan/tasks.md` — thirteen `- [x]` checklist
tasks plus the open `# Implementation Plan` title-heading task) bootstrapped against a
team workflow whose completion state is `{ name: "Done", type: "completed" }`. One
gated apply must land all 14 issues with the checked thirteen carrying the resolved
`completed` state, zero `indeterminate` create intents, and no create payload ever
carrying the literal `stateType: "done"`.
