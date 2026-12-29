# openspec-corpus-shape (031 T009)

Hand-authored reproduction of the OpenSpec acceptance-corpus shape (OpenSpec rev
`ea635dd255f8686dcf48626bbcbe0e3fd59b6067`, 112 changes) — the 025 precedent: the
corpus revision is reproduced as FIXTURE SHAPE, never cloned. Zero network, zero
upstream bytes.

- 100 live change folders `openspec/changes/change-NNN/tasks.md` + 12 dated archive
  folders under `openspec/changes/archive/` — including the two same-name,
  different-date archives `2026-01-01-flush` / `2026-02-02-flush` (US1 AC3).
  Every file carries the SAME checkbox texts — the 026 per-feature prefix is what
  keeps the presented titles (and the dispatch gate) collision-free (SC-001).
- `openspec/schemas/templates/tasks.md` — the built-in `templates` bare exclusion
  (contract feature-name-derivation C3) must yield ZERO tasks with zero consumer config.
- `openspec/changes/_scratch/tasks.md` — placeholder-only content (HTML comment
  heading + checkbox): the 031 placeholder guard yields ZERO tasks / ZERO issues
  (FR-009, US3 AC4).

Driven by `tests/integration/engine-openspec-corpus.test.ts`.
