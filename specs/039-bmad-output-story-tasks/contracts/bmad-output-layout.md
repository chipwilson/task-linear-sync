# Contract: BMAD Output Layout, Story Task Docs, and the Declared Zero (feature 039)

Recorded against feature 039 in `docs/contract-amendments.md` as **A-039-1** (bmad adapter row:
roots/detection/story patterns/exclusions), **A-039-2** (`parent-or-basename` structural-segment
guard + folder precedence), and **A-039-3** (additive `bmadDiscovery` report key). Shapes B1–B7
and records DM1–DM6 are defined in `../data-model.md`; decisions and anchors in `../research.md`.

## C1. Roots and detection

1. The `bmad` adapter row recognizes base directories `bmad/`, `bmad-method/`, `docs/`, and
   `_bmad-output/`; the recursive layout under `_bmad-output/` (including
   `planning-artifacts/` and `implementation-artifacts/` subfolders) is in scope with no
   separate entries (R1).
2. Unlike the hint-only `docs/` base, `_bmad-output/` is ALSO a `detection.pathContains`
   marker: a claimed candidate under it selects `bmad` by path. `docs/` keeps its hint-only
   posture — a `docs/**` candidate with no bmad detection hit stays unclaimed when its
   basename matches no enabled pattern (A-018-1; B7), preserving today's `generic`-vs-nothing
   behavior byte-identically (FR-009).
3. No other adapter row changes (spec out-of-scope; 037 C6 posture).
4. The story patterns declared on the row are static row data over the four built-in roots;
   a consumer overriding `baseDirectories` overrides the row (including its
   `taskPathPatterns`) through the existing deep-merge convention layer (Principle III).

## C2. Story task documents

1. Within bmad-detected surface, a file matching `**/stories/*.md`, `story-*.md`, or
   `*-story*.md` (A-022-1 path-pattern grammar, case-sensitive) with the existing task
   checkbox grammar is a task document (shape B2). No new checkbox syntax exists.
2. `Feature_Name` derives via the guarded `parent-or-basename` rule (C3); task identity uses
   the existing stable seed — a folder's tasks are the same records whether parsed from
   `tasks.md` or stories, and the 026 feature prefix / same-title qualification apply
   unchanged.
3. A story-named file with no checkbox grammar is not a task document (B4); it counts only
   as BMAD evidence for C5. Its h1 container may still appear as a suppressed container
   ledger row (036) — it binds no task cell.
4. Story status markers feed the shipped framework-blind completion path (034 six-class
   engine + 024 default mapping): unambiguous values map, unrecognized values are ignored
   (`status-line-unrecognized`), and NO new state value may appear in any output (FR-005).
5. BMAD heading grammar matches the H1 document title only: BMAD stories/plans nest their
   checkbox lists under h2+ sections ("`## Acceptance Criteria`"), and the default grammar
   would promote those section headings to tasks while the default `maxTaskIssueDepth: 1`
   folds the checkboxes away. With the h1-only grammar the h1 is the (suppressible)
   container and every checkbox line is a depth-1 task — a plan's tasks equal the file's
   checkbox lines (US1 AC1). Checklist grammar is framework-universal and unchanged.

## C3. Feature-name derivation for story trees (guard; mirrors 031 C1.2/C1.3)

1. `parent-or-basename` MAY declare `structuralSegments`; bmad declares
   `["output", "stories", "planning-artifacts", "implementation-artifacts", "_bmad-output", "bmad-method"]`
   (the base names themselves ride the guard: a nested same-named folder never becomes the
   Feature_Name — the path-level base check alone cannot see it).
2. Derivation walks up from the immediate parent, passing through structural segments, and
   returns the first non-structural directory; reaching a base directory or the repo root
   keeps the basename fallback (file-as-feature).
3. A structural word is NEVER returned as `Feature_Name` (mirror of "never the literal
   marker word"); the path-level base check keeps 0.13.x semantics for non-structural
   parents (a `docs/bmad/…` parent still names `bmad` — byte-identical, C3.4). The audit-matrix
   FORBIDDEN probes cover `output`,
   `planning-artifacts`, `implementation-artifacts`, `_bmad-output`, `stories` (SC-001).
4. Without `structuralSegments`, `parent-or-basename` behaves exactly as in 0.13.x — the 031
   bmad probes in `tests/unit/feature-name-031-matrix.test.ts` stay green unmodified.

## C4. Folder precedence and template exclusion

1. **Precedence (B1 over B2/B3)**: when one feature folder (same derived `Feature_Name`,
   same base tree) yields both a `tasks.md`/`TASKS.md` document and story documents, the
   `tasks.md` is the task document and the stories are demoted (DM3): zero drafts, recorded
   as sibling evidence. The folder's task identity set MUST equal the `tasks.md`-only set
   (SC-002); no deduplication at engine level and no title-based merging anywhere.
2. Deleting the `tasks.md` deterministically re-binds the stories as B2 (content-derived; no
   stored flag).
3. **Templates (paths)**: the bmad row's `frameworkSpecificExclusions` gains
   `["_bmad/**", "bmad/**/templates/**", "bmad-method/**/templates/**",
   "_bmad-output/**/templates/**"]` (traversal-time skips, 017 A-3 grammar). Entries are
   BMAD-surface-anchored: no directory outside the bmad roots changes skip status for any
   adapter (FR-009; other rows' exclusions untouched).
4. **Templates (content)**: a claimed file whose checkbox content sits only inside fenced
   example blocks or placeholder tokens yields zero drafts through the shipped fence-aware /
   placeholder-aware extractor — no new verdict channel. A claimed bmad file with zero
   drafts MUST yield no task records and no feature; a template-only repository therefore
   produces zero task records and zero features (SC-003). A failing row here is an in-scope
   defect fixed by this feature (fix authority, 037 R1 precedent), not a contract relaxation.
5. Precedence between rules: a file under a DM5 exclusion path is excluded even if it also
   matches C2 story patterns (spec edge "template path beats story recognition").

## C5. The declared zero (`bmadDiscovery`)

1. When a run binds ZERO bmad task documents AND discovery saw BMAD evidence (a `_bmad/` or
   `bmad` config-folder marker, a `_bmad-output/` root, or BMAD artifact paths under
   recognized roots — DM4), the run report MUST carry top-level `bmadDiscovery` with
   `count ≥ 1` and observations naming `seenPaths` and a fixed enumerated `reason` per kind
   (`"markers-seen-no-artifacts"`, `"artifacts-seen-none-bound"`).
2. ABSENT-NEVER-EMPTY: the key is absent when bmad task documents bind, and absent when no
   BMAD evidence exists — never `count: 0`, never `{}` (the `acceptedCreateLosses` A-032-1
   posture). Three maintainer states — synced / declared / genuinely-empty — are mutually
   exclusive per run (SC-004).
3. The key is additive-optional in `plan-report.schema.json` (A-039-3) and projected at the
   single `buildReportJson` seam: plan output, apply run reports, CLI, MCP, CI `check`
   rendering, and the history server MUST show identical content (Principle V). It gates
   NOTHING: no exit-code, decision, or remediation change (R6c).
4. `seenPaths` are paths only; rendered text passes the `Security_Screener` like every other
   report field (Principle I).

## C6. Proof obligations (regression pins)

1. FR-009 byte-identity: `tests/fixtures/engine/worlds/bmad-trio-docs/` (the
   `docs/bmad/{prd,architecture,tasks.md}` trio) MUST re-parse byte-identically to the
   baseline recorded BEFORE behavior changes land
   (`tests/contract/report-039-bmad-trio-additivity.test.ts`); the 031 bmad probes stay
   unmodified; all non-bmad fixtures stay green (SC-005).
2. Every C1–C5 row has a named suite per research R10; the `bmadDiscovery` present/absent
   rows are asserted at the contract tier against the amended schema.
3. `tests/contract/discovery-surface.test.ts` MUST stay green: feature-039 adds NO new
   exports to the `src/discovery` barrel surface.
4. Determinism: repeated plans over each bmad world byte-identical; second apply zero
   changes (`tests/property/bmad-output-determinism.test.ts`).

## C7. Out of scope (pins)

- Syncing BMAD planning artifacts (PRD/architecture/brief prose) as issues — task records
  only.
- Any change to another adapter's roots, patterns, or exclusions; any bare (non-BMAD-anchored)
  exclusion entry.
- Renaming/relocating files in user repositories; scaffold generation for the new layouts.
- A migration flag or compatibility mode (FR-010): previously invisible repos gaining content
  ship under the documented durable-anchor-miss posture (R9).
- Declared-zero observations for non-bmad frameworks.
