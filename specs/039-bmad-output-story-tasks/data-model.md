# Phase 1 Data Model: BMAD Modern Output Layout, Story-File Task Docs, Declared Zero

Feature 039 adds NO persisted state files and NO config surface. It adds: one discovery-side
evidence record, one report-side projection record, two derived classification vocabularies
(story document, demoted story), and one guarded rule input (structural segments). Records
reuse existing lanes everywhere else (`DiscoveredFile`, `siblingDocuments`, `Task`, completion
facts). Shape ids B1–B7 and vocabulary are defined once in `../research.md`/this file and
referenced by the contract and test plan.

## DM1. BMAD Layout Shape (derived, not persisted)

- **Definition**: the recognition class of one file path under a recognized bmad surface
  (roots `bmad/`, `bmad-method/`, `docs/` with bmad detection, and `_bmad-output/`).
- **Domain**: exactly the enumerated shapes B1–B7 below; classification is total and
  deterministic over claimed candidates (Principle IV).
- **Shapes**:
  | id | path/class | outcome |
  |---|---|---|
  | B1 | `…/<feature-folder>/tasks.md` or `TASKS.md` (any recognized root) | task document (today's behavior; byte-identical) |
  | B2 | `…/stories/*.md` or `…/story-*.md` or `…/*-story*.md` under a recognized root, WITH checkbox grammar, folder has NO B1 | task document (new bind) |
  | B3 | same naming shapes but the folder ALSO yields B1 | DEMOTED story — sibling evidence, zero drafts (DM3) |
  | B4 | story-named file with NO checkbox grammar | not a task document; BMAD evidence (DM4) |
  | B5 | file under a BMAD template exclusion (DM5 path) | never claimed; BMAD evidence (DM4) |
  | B6 | story-named file whose only checkbox content is fenced-example or placeholder-token text | claimed, zero drafts (fence/placeholder posture, R5); BMAD evidence (DM4); contributes no feature |
  | B7 | story/tasks name under `docs/**` (or elsewhere) with NO bmad detection hit | unclaimed (`null`, A-018-1) — invisible exactly as today |
- **Validation rules**:
  - B2/B3 require selection to resolve to `bmad` (R1 detection: path marker or sibling
    `prd.md`/`architecture.md`), never by claim alone (FR-002 "within recognized bmad roots").
  - Shape classification reads path + claim + checkbox grammar only; never tracker state,
    never file mtime.

## DM2. Story Task Document (a `DiscoveredFile` with the existing shape)

- **Definition**: a B2 file bound as the feature's task document. Fields unchanged from the
  existing record: `filePath`, `adapterId: "bmad"`, `featureName` (DM6 derivation),
  `siblingDocuments` (existing sibling lane), plus its parsed task drafts.
- **Validation rules**:
  - Task count equals the file's checkbox-line count under the existing extraction grammar —
    same grammar as `tasks.md` (spec Assumption; no new syntax).
  - `Feature_Name` MUST NOT be a structural word (`stories`, `planning-artifacts`,
    `implementation-artifacts`) nor a base directory name (`_bmad-output`, `bmad`, …) —
    DM6 guard; audit-matrix FORBIDDEN probes pin it (SC-001).
  - Identity seeds use the existing stable seed (framework + feature + ordinal); the durable
    anchor posture is unchanged (Principle II).

## DM3. Demoted Story (precedence record; B3)

- **Definition**: a story file that lost the folder precedence to a `tasks.md`. It is NOT a
  task document; it is recorded in the feature's sibling-evidence lane
  (`DiscoveredFile.siblingDocuments`-shaped path entry) and yields zero task drafts.
- **Transitions**:
  1. story candidate selected → bmad, shape B3;
  2. folder (same derived `Feature_Name`, same base tree) yields a B1 document;
  3. story demoted: zero drafts, path recorded as sibling evidence;
  4. deleting `tasks.md` from the folder flips the story back to B2 on the next run
     (content-derived, no stored flag).
- **Validation rules**:
  - The folder's task identity set MUST equal the `tasks.md`-only identity set (SC-002:
    demotion never adds, removes, or re-keys a task).
  - Overlapping titles inside the surviving `tasks.md` are disambiguated by the existing
    026/031 same-title qualification — never by new machinery.
  - If `tasks.md` exists but yields ZERO checkbox drafts, precedence still stands (its file
    is the task document; the stories stay demoted) — matches spec edge "tasks.md present but
    empty of checkboxes": the folder's checkbox content comes from the story files ONLY when
    no B1 document exists; with a B1 document the folder yields zero tasks and the declared
    zero observation (DM4) names the evidence.

## DM4. BMAD Evidence Record + `bmadDiscovery` Report Projection

- **`bmadEvidence` (discovery-internal, not serialized in the plan JSON)**:
  - `markersSeen`: existing BMAD marker paths (`_bmad/`, `bmad/` config folder, `_bmad-output/`
    roots) observed during traversal — path existence only, contents never read here.
  - `artifactsSeen`: BMAD artifact paths under recognized roots — template-excluded
    subtree paths (B5) plus claimed bmad task-document paths (B1/B2/B4/B6) — sorted,
    deduplicated. Honest by construction: the projection fires only when ZERO bmad
    task documents bind, at which point every claimed path necessarily yielded zero
    task records (003 never parses; 004/004's zero-unit condition does the filtering).
- **`bmadDiscovery` (run report, additive optional top-level key; schema amendment A-039-3)**:
  - Fields: `count` (number of observations, ≥ 1 when present); `observations[]` each `{ kind,
    seenPaths[], reason }` with `kind ∈ {"markers-seen-no-artifacts",
    "artifacts-seen-none-bound"}`, `reason` a fixed enumerated string per kind, `seenPaths` in
    discovery order.
- **Projection rule**: present IFF (`bmad task documents bound == 0` AND
  `bmadEvidence` non-empty); ABSENT otherwise (never `{}`-shaped, never `count: 0`) — the
  `acceptedCreateLosses` (A-032-1) / `suppressedContainers` (`rows.length > 0 ? … : {}`)
  idiom. All surfaces render the same projection (single seam).
- **Validation rules**:
  - A run that binds ≥ 1 bmad task document MUST NOT carry the key (spec US3.4).
  - A repo with no BMAD evidence MUST NOT carry the key (spec US3.5).
  - `seenPaths` never includes file CONTENTS; text passes the `Security_Screener` like any
    report field.

## DM5. BMAD Template Exclusion (path vocabulary on the bmad row)

- **Definition**: `frameworkSpecificExclusions` entries added to the bmad row: `_bmad/**`,
  `bmad/**/templates/**`, `bmad-method/**/templates/**`, `_bmad-output/**/templates/**`
  (017 A-3 exclusion grammar; kiro path-shaped precedent).
- **Validation rules**:
  - Entries are BMAD-surface-anchored: no directory outside the bmad roots changes skip
    status (FR-009/037-C6 byte-identity for other adapters' scans).
  - Excluded subtrees yield no tasks, no containers, no features; they DO feed `artifactsSeen`
    when BMAD-named artifacts sit inside them (so a template-only repo can declare zero).

## DM6. Structural-Segment Guard (feature-name rule input)

- **Definition**: optional `structuralSegments` list on the `parent-or-basename` rule;
  bmad declares `["output", "stories", "planning-artifacts", "implementation-artifacts",
  "_bmad-output", "bmad-method"]`.
- **Derivation (mirrors 031 C1.2 never-`archive` posture)**: from the immediate parent walk
  up while the segment is structural; stop at the first non-structural segment and return it;
  reaching a base directory or repo root ⇒ existing basename fallback; a structural word is
  NEVER returned (C1.3 mirror). No structural segments declared ⇒ exact 0.13.x behavior.
- **Validation rules**:
  - `_bmad-output/implementation-artifacts/payments/stories/story-1-1.md` → `payments`.
  - `_bmad-output/planning-artifacts/payments/story-1-1.md` → `payments`.
  - `_bmad-output/stories/story-9-9.md` → reaches base ⇒ basename (`story-9-9`) — never
    `output`, never `stories`.
  - `bmad/specs/payment/tasks.md` → `payment`; `bmad/tasks.md` → `tasks` (031 probes frozen).

## Relationships

- One bmad-detected folder tree → 0..n features (one per feature folder per DM6).
- Each feature folder → 0..1 B1 document, 0..n B2 documents (only when no B1), 0..n B3
  demoted stories, 0..n B4/B5/B6 evidence paths.
- Each B1/B2 → its task drafts (existing `Task` records, unchanged lanes).
- Whole run → at most ONE `bmadDiscovery` key with `observations` ≤ 2 (one per `kind`).

## Invariants (test-pinned)

1. Non-bmad adapters' discovery output is untouched by every entry added here (bmad-anchored
   roots/patterns/exclusions only) — FR-009/SC-005.
2. A folder's task identity set is independent of whether demoted stories exist beside its
   `tasks.md` (SC-002); removing `tasks.md` deterministically re-binds the stories (DM3.4).
3. `bmadDiscovery` is absent whenever bmad task documents bind, or no BMAD evidence exists;
   it is never empty-valued (SC-004, absent-never-empty).
4. Repeated plans over unchanged bmad worlds are byte-identical; second consecutive apply is
   zero changes (Principle IV; property suite).
5. No template file under any DM5 exclusion or DM1 B5/B6 shape yields a task record, a
   feature, or a tracker mutation (SC-003).
