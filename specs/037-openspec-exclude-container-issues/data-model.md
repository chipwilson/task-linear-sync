# Phase 1 Data Model: Exclude OpenSpec Container Tasks From The Tracker

Feature 037 adds NO new persisted entities, state files, or schema fields: every record
below is an existing 036/031 record re-instantiated for the `open-spec` adapter. The
model defines the normative shape vocabulary the contract matrix (`contracts/`) and the
test plan (research R10) share. Shape ids S1–S9 are defined once in research R2 and
referenced everywhere else.

## DM1. OpenSpec Layout Shape (derived, not persisted)

- **Definition**: the recognition class of one line-constellation in an OpenSpec
  task file (`openspec/…` / `open-spec/…`, adapter row `open-spec`).
- **Domain**: exactly the enumerated shapes S1–S9 (research R2); the classification is
  total and deterministic over OpenSpec-formatted files (FR-005).
- **Fields**: shape id; source `filePath`; source `lineNumber` (0 for the synthesized
  rollup — S2 — which has no line of its own and never renders back).
- **Validation rules**:
  - A shape hit requires the file to be discovered through the `open-spec` adapter row
    (path-contains or sibling-marker detection); files claimed by other adapters keep
    their own vocabularies (FR-010).
  - S1 requires the document-leading position (first non-blank, non-fenced line, ATX
    level 1); a level-1 heading elsewhere is classified S3/S4 by its id-lessness, never
    S1 (spec edge "mid-file Tasks heading").
  - Fenced pseudo-tasks and conflict interiors are classified none (S8).

## DM2. Container Entry (036 record, OpenSpec instantiation)

- **Definition**: a task-file entry that names or groups the change's task list rather
  than describing work — an ordinary `Task` record that additionally yields a
  `containerKind` under the disposition rule.
- **OpenSpec instantiation**:
  - S1 → `containerKind: "document-header"` (tag precedence; carries BOTH
    `documentHeader: true` and `structuralRole: "rollup"`),
  - S2 → `containerKind: "rollup"` (`structuralRole: "rollup"`, line 0, base title
    `"Tasks"`),
  - S3 → `containerKind: "group"` (`structuralRole: "group"`, no `Local_Task_ID`).
- **Fields (unchanged from 031/036)**: `stableUuid` (frozen seed layout — containers
  derive identity like any task), `filePath`, `lineNumber`, `frameworkId: "open-spec"`,
  `featureName` (the change id via 031 deepest-segment derivation), `title`,
  `structuralRole?`, `documentHeader?`, `taskBody` (extent — for S1 this is the
  metadata block of S6, which never propagates).
- **Validation rules**: container-ness depends only on structure + id vocabulary, never
  on title strings (R1: no "Tasks"-string heuristics) and never on children
  (R4: content-dependent class flips are excluded); one synthesized rollup per file at
  most; container seed ids stay distinct per file (031 C2.1).

## DM3. Tracked Task (non-container population)

- **Definition**: S4 (ID-bearing heading) and S5 (checkbox items) — entries that keep
  the ordinary decision lane: durable identity, exactly one tracker issue, title/drift/
  matching behavior byte-identical to pre-037 (FR-002, FR-010).
- **Validation rule**: every task whose `parentUuid` chain passes through a suppressed
  container still receives its own mutation path (S5; suppressed parents are never
  blockers).

## DM4. Suppressed Plan Cell + Ledger Row (the feature's observable record)

- **Definition**: the `PlanTaskEntry` re-marked `decision: "suppressed-container"` with
  `containerKind` (S1/S2/S3), mutation channels cleared, match provenance retained
  (036 `suppressed-cell-plan-report.md` C1/C4 unchanged); plus its projection row in the
  `suppressedContainers` report ledger.
- **Ledger row fields (existing schema)**: `filePath`, `taskUuid`, `containerKind`,
  `title` (the screened, 026-prefixed presented title — for the reporter's S2 case
  exactly `"add-tool-command-surface-capabilities: Tasks"`), `framework: "open-spec"`,
  `featureName`, routing pair, optional `issueId`, `cleanupCandidate` (bool).
- **Validation rules**:
  - S7 (title-heading-only file): the suppressed cell stands, the file contributes zero
    mutations, and the ledger gains exactly one row.
  - Ledger row exists for EVERY suppressed cell (SC-004 accounting completeness);
    rows never enter the duplicate-title census or dispatch grouping (already shipped).
  - The ledger key is derived solely from plan entries, so plan reports, apply run
    reports, and every surface render identical rows (FR-009).

## DM5. Cleanup Candidate (inherited posture, OpenSpec issues)

- **Definition**: DM4 row with `cleanupCandidate: true` + `issueId` — set iff the
  suppressed cell's match hit the durable identity anchor (R5); names a pre-existing
  "…: Tasks"-style issue the tool itself created.
- **Transitions (state-free posture)**:
  1. earlier sync (pre-suppression release) creates the container issue → anchor written;
  2. next plan: cell matches by anchor → row flagged candidate, `issueId` named;
  3. every subsequent run: zero automatic mutations (no update/close/delete/re-titled);
  4. operator closes/deletes → later runs create nothing new for the container and raise
     no missing-issue warning (spec US3.3).
- **Validation rule**: title-lane pairings NEVER set `cleanupCandidate` (036 C5); the
  row still lists the container for accounting.

## Relationships

- One OpenSpec task file → 0..1 DM2 container per shape S1/S2 (mutually exclusive: S1
  standing prevents synthesis) and 0..n S3 group containers.
- Each DM2 → exactly one DM4 cell → exactly one DM4 ledger row → 0..1 DM5 candidate.
- DM2 parents 0..n DM3 tasks; parenting never blocks DM3 mutation.

## Invariants (test-pinned)

1. No DM2 record ever produces a tracker mutation on any surface (FR-001/FR-009).
2. Flipping `containerIssuePolicy` to `"issues"` removes DM4 marks and restores the
   pre-036 OpenSpec decision set byte-for-byte (R8/FR-008).
3. Second consecutive apply over unchanged OpenSpec files: zero changes; repeated plans
   byte-identical (FR-005/SC-003).
4. Non-OpenSpec format outputs are untouched by this feature's merge (FR-010/SC-006).
