# Phase 0 Research: Exclude OpenSpec Container Tasks From The Tracker

Feature 037. Technical Context in `plan.md` lists no NEEDS CLARIFICATION; each entry
below resolves a design unknown that plan work surfaced. Amendment ids (A-037-n) are the
rows this feature records in `docs/contract-amendments.md`.

## R1. Scope decision: verification-and-pinning with fix authority, not new machinery

- **Decision**: 037 does not add a new recognition rule, config key, or disposition. It
  (a) audits every OpenSpec layout shape against the shipped 036 lane, (b) pins the
  audit result as a normative contract matrix (C2 of
  `contracts/openspec-container-recognition.md`), (c) proves every matrix row with named
  test suites and reporter-reproducing fixtures, and (d) carries FIX AUTHORITY: a row
  disproved by its test is an in-scope defect fixed in this feature (expected touchpoints:
  `src/parsing/extract.ts` tagging or `src/engine/build.ts` disposition).
- **Rationale**: The code audit (R2) shows every OpenSpec container shape already routes
  to `decision: "suppressed-container"` on `main`: the adapter row declares
  `structuralHeadings: true` (`src/discovery/adapters/open-spec.ts:22`), and 036's
  vocabulary-based rule (`documentHeader === true` OR `structuralRole === "rollup"` OR
  id-less `group`) is format-agnostic (`src/engine/build.ts:605-613`). The observed leak
  is explained by release timing (R3). Re-implementing recognition would duplicate 036
  and threaten FR-010 (other-format byte-identity); doing nothing would leave the
  guarantee unproven — 036's suites pin spec-kit and kiro only
  (`tests/integration/engine-036-header.test.ts`, `engine-036-structural-containers.test.ts`
  contain zero open-spec cases), so a future parsing change could silently re-open the
  leak the reporter hit.
- **Alternatives considered**: (a) an OpenSpec-specific suppression rule keyed on
  titles like "Tasks" — rejected: title-string heuristics contradict 036's
  vocabulary-based posture and would suppress real tasks titled "Tasks"; (b) docs-only
  "already fixed by 036" — rejected: violates spec FR-009/FR-010 and SC-001..SC-006,
  which demand verified, regression-protected behavior, and Constitution VI (Test-First);
  (c) extending the container class to numbered section headings (R4) — rejected as
  scope creep; recorded as an explicit non-goal pin.

## R2. The audit matrix: every OpenSpec layout shape against the shipped lane

Traced through `src/parsing/extract.ts` (extraction tagging), `src/engine/build.ts`
(disposition), `src/engine/apply.ts` (no-write lane), `src/engine/report.ts` (ledger).
All rows assume defaults (`headingTaskPolicy: "container"`, `containerIssuePolicy:
"suppress"`) and the `open-spec` adapter (`structuralHeadings: true`).

| # | OpenSpec shape | Extraction result | Disposition | Anchor |
|---|---|---|---|---|
| S1 | File led by `# Tasks` (or any level-1 heading with no task id) | `detectDocumentTitleHeading` (extract.ts:98-110) hits: first non-blank line, ATX level 1, grammar-matching, no `Local_Task_ID` → single rollup draft tagged BOTH `structuralRole: "rollup"` and `documentHeader: true` (extract.ts:246-251) | `containerKind: "document-header"` (precedence, build.ts:606-607) → `suppressed-container` | 036 C2 first clause |
| S2 | File opens directly at numbered sections (`## 1. ...`), no title heading | `titleHeadingLine` undefined → synthesized rollup draft at line 0, `SYNTHESIZED_ROLLUP_TITLE = "Tasks"` (extract.ts:147, 384-402), adopts parentless drafts | `containerKind: "rollup"` (build.ts:608-609) → `suppressed-container`; rendered ledger title is the 026-prefixed `"add-tool-command-surface-capabilities: Tasks"` — the reporter's exact artifact, surfaced display-only | 036 C2 second clause |
| S3 | Id-less group heading (`## Tasks` mid-file, `## Pending follow-ups`) | group draft, `structuralRole: "group"`, no `Local_Task_ID` (extract.ts:266-282) | `containerKind: "group"` (build.ts:610-611) → `suppressed-container` | 036 C2 third clause |
| S4 | ID-bearing heading (`## 1. Add command surface types`, `## 2.1: Create schema`) | group draft WITH `Local_Task_ID` | NOT a container — ordinary lane, exactly one issue (spec FR-002 pin; see R4) | 036 C2 vocabulary rule |
| S5 | Checkbox work items (`- [ ] 1.1 Create the schema`, `- [ ] unnumbered`) | checklist drafts, never containers | ordinary lane; children of a suppressed cell still land (`apply.ts:989-994` — suppressed parent is never a blocker) | 036 C2 / spec FR-003 |
| S6 | Header metadata block beneath S1's heading | extent body of the suppressed cell | never propagates to any tracker field | 036 C2 |
| S7 | File containing ONLY a title heading (no tasks) | S1 rollup draft stands alone (the delete-if-alone guard at extract.ts:403 applies only to synthesized rollups) | suppressed cell → file contributes zero mutations, one ledger row (spec US1.4) | data-model DM4 |
| S8 | Fenced `#` lines / conflict interiors | never title candidates, never drafts | n/a | 021 C1 / 036 V2 |
| S9 | `…/templates/…` subtrees | `frameworkSpecificExclusions: ["templates"]` (open-spec.ts:29) — never discovered | n/a | 031 C3 (unchanged by 037) |

Every row lands in an already-suppressed or already-correct lane on `main`; no row
requires a recognition change at plan time. The C2 contract makes the table normative;
the R10 test plan makes it enforced.

## R3. Release timeline explains the report; 037 ships on top of 036

- **Decision**: Treat the reported leak as real for released builds and closed on
  `main`: the published package is `0.14.1` (`package.json`), and feature 036's
  container-suppression lane sits under `## [Unreleased]` in `CHANGELOG.md` — no
  released build contains ANY container suppression. 037's CHANGELOG entry rides in the
  same or the next release and states explicitly that the OpenSpec layout is covered and
  proven. No cherry-pick or backport work is in scope.
- **Rationale**: The reporter's example title is exactly what 0.14.1 produces for an
  OpenSpec change folder (026 feature-prefix titles + list-title entry), and their note
  "similar changes were recently made to speckit adapter" matches 036 being merged but
  unreleased. Documenting the version floor is part of the user fix (docs, quickstart).
- **Alternatives considered**: shipping a 037-specific suppression for pre-036 users —
  rejected: two suppression generations would violate Principle V (one engine) and
  Principle III (one default).

## R4. Numbered section headings (`## 1. ...`) stay tasks — explicit non-goal pin

- **Decision**: OpenSpec section headings that carry a grammar id (`## 1. Add tool
  command surface types`) keep exactly one issue. The container class for OpenSpec is
  the 036 vocabulary (S1/S2/S3), NOT "headings whose children are checkboxes".
- **Rationale**: Spec FR-002 pins work-bearing headings, and the 036 quickstart-B pin
  (`## 2.1: Create schema` stays a task) is vocabulary-based; the reporter's complaint
  targets the content-free `"…: Tasks"` header artifact, not section issues. A
  children-based rule would be content-dependent (a section heading with a description
  but no boxes would flip class), unstable across edits, and would silently orphan
  teams whose sections ARE their task granularity. Teams wanting section-level issues
  gone today keep the escape hatch or drop heading ids.
- **Alternatives considered**: (a) suppress integer-id headings that have checkbox
  children — rejected: content-dependent class flips break FR-005 determinism
  expectations from the user's side (rename/add-a-checkbox changes issue population) and
  contradict the spec's FR-002; (b) new per-framework container vocabulary for
  open-spec — rejected: no evidence of demand beyond the reported artifact.

## R5. Cleanup candidates: inherit 036's identity-anchor posture verbatim

- **Decision**: Pre-existing OpenSpec container issues (e.g. the reporter's "…: Tasks"
  issue) surface through the existing `suppressedContainers` report ledger with
  `cleanupCandidate: true` ONLY when the suppressed cell's match hit the durable
  identity anchor (`report.ts:585-591`); title-lane pairings stay non-candidates. No
  new remediation channel, no auto-mutation (spec FR-006/FR-007).
- **Rationale**: 036 C5 deliberately made identity the candidate key (durable-identity
  posture: an identity-anchor hit names an issue the tool itself made); relaxing it to
  title matches would flag third-party issues. The reporter's tool-created issues carry
  the anchor, so the next plan flags them. Container cells keep match provenance under
  suppression (`build.ts` re-mark preserves `match`), so no engine change is needed.
- **Alternatives considered**: title-based candidate flagging for legacy issues lacking
  anchors — rejected in 036 and unchanged here; the ledger row still LISTS the
  suppressed container (accounting complete, SC-004) even when it is not a candidate.

## R6. Fixture corpus: reproduce the reporter's change folder verbatim

- **Decision**: Engine-harness world fixtures under `tests/fixtures/engine/worlds/`
  (the repo's `buildWorld()` convention): `openspec-change-header/` holds a change
  folder `openspec/changes/add-tool-command-surface-capabilities/` with a `tasks.md`
  byte-shaped like OpenSpec's real change-file convention (`# Tasks` heading per layout,
  `- [ ] 1.1 …` items) plus the S7 header-only folder; `openspec-heading-less/` and
  `openspec-groups/` cover the other layouts. Detection is exercised through the real
  `open-spec` adapter row (path-contains `openspec/` + `proposal.md` sibling) — fixtures
  include a minimal `proposal.md` so discovery matches the production path, and the
  feature name derives as the change id (031 C1 deepest-segment rule).
- **Rationale**: 025's corpus-reproduction precedent: a fixture that cannot reproduce
  the reported artifact title proves nothing about the report. The 026 prefix + 031
  feature-name derivation must run for the ledger-title assertion (S2) to be honest.
- **Alternatives considered**: synthetic in-memory task files only — rejected: would
  bypass detection/feature-name derivation, the exact lane where the "…: Tasks" title
  is composed.

## R7. Contract delta: one new scope-extension contract + one amendment row

- **Decision**: One contract document,
  `contracts/openspec-container-recognition.md`, recording the C2 disposition matrix,
  pins (S4/S9), escape-hatch parity, and uniformity clauses; `docs/contract-amendments.md`
  gains A-037-1 pointing 036's `container-issue-policy.md` C2 at the OpenSpec scope
  matrix. 036's contract files are not rewritten (036 itself used the
  amend-and-reference convention).
- **Rationale**: The behavior change is a scope assertion over an existing contract's
  vocabulary; the repo's precedent (A-036-1 amending `heading-task-policy.md` posture)
  keeps the new normative text in the new feature's directory.
- **Alternatives considered**: editing 036's C2 in place — rejected: rewrites a shipped
  contract's body outside its feature window and blurs amendment provenance.

## R8. Escape-hatch parity for OpenSpec files

- **Decision**: With `containerIssuePolicy: "issues"`, OpenSpec files reproduce the
  pre-036 (0.14.1) decision set byte-for-byte: S1/S2/S3 cells re-enter the ordinary
  lane (creates/updates, titles including the "…: Tasks" artifact), and the
  `documentHeader`/`structuralRole` display tags remain the only additive difference.
  Proven by `engine-037-openspec-escape-hatch.test.ts` against a captured legacy-plan
  fixture.
- **Rationale**: FR-008 demands the existing hatch, not a new one; 036 C3 already defines
  the byte-for-byte posture — 037 pins that its OpenSpec instantiation holds (the
  synthesized rollup included, which pre-036 users saw as the "…: Tasks" issue).
- **Alternatives considered**: suppressing under both policies for OpenSpec — rejected:
  violates Principle III and 036 C1.4 (no per-framework scoping).

## R9. Uniformity proof strategy (FR-009)

- **Decision**: One integration suite per behavior (plan/apply/report/ledger), plus a
  single cross-surface pin: the MCP/agent path and the CI-enforcement path already
  consume `buildSyncPlan` output, so a shared test asserts a container produces zero
  mutations and zero gate armings on those surfaces too (low-confidence lane is already
  forced `passed` at build.ts:620; census exclusion already at report.ts:623). No
  surface-specific tests beyond the existing engine-inheritance pins.
- **Rationale**: Principle V — surfaces inherit; testing every wrapper would duplicate
  the same assertion N times. Two inherited-surface pins (MCP plan output, CI check
  exit) are enough to catch a surface that re-derives dispositions on its own.
- **Alternatives considered**: full per-surface suites — rejected as redundant
  maintenance weight against the shared-engine architecture.

## R10. Test plan → FR/SC mapping

| Artifact | Tier | Proves |
|---|---|---|
| `tests/unit/extract-openspec-containers.test.ts` | unit | S1/S2/S3/S8 tagging matrix; `documentHeader`+`rollup` precedence; fence/conflict guards (FR-001) |
| `engine-037-openspec-header.test.ts` | integration | SC-001 (reported artifact → zero container writes; every checkbox exactly one issue); US1 |
| `engine-037-openspec-synthesized.test.ts` | integration | S2: zero tracker artifacts for the synthesized rollup; ledger title `"add-tool-command-surface-capabilities: Tasks"`; US1.2/US1.3 |
| `engine-037-openspec-groups.test.ts` | integration | S3 suppression, S4 pin, S5 children-never-blocked; US2 |
| `engine-037-openspec-escape-hatch.test.ts` | integration | R8 byte-for-byte legacy reproduction; FR-008 |
| ledger assertions (extend `engine-report-suppressed.test.ts`) | unit | SC-004 accounting, SC-005/US3 candidate flagging on open-spec rows; FR-006/FR-007 |
| `tests/property/openspec-suppression-determinism.test.ts` | property | FR-005/SC-003: repeated-plan byte identity, second-apply zero changes, leaf-set invariance across policy flip |
| contract pins | contract | C2 matrix ↔ plan-decision schema; SC-004 |
| existing 036 suites + all-format corpora | full `npm test` | FR-010/SC-006: spec-kit/kiro/others byte-identical |

**Output**: research.md complete — no NEEDS CLARIFICATION remains; every R2 row is
either pinned by 036 shipped behavior or covered by a named 037 suite.
