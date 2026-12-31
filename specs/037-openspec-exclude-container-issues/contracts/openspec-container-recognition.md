# Contract: OpenSpec Container Recognition — layout shapes and dispositions (feature 037)

Recorded against feature 037 in `docs/contract-amendments.md` as **A-037-1**:
feature 036's `container-issue-policy.md` C2 suppression vocabulary is hereby asserted to
apply — and be regression-proven — over OpenSpec-formatted task files. This contract
adds NO new config keys, plan/report fields, decisions, or remediation channels; it
extends 036's scope assertion to the `open-spec` adapter row and makes the shape matrix
normative.

## C1. Scope

1. This contract governs task files discovered through the `open-spec` adapter row
   (base directories `openspec/`, `open-spec/`; disjunctive path/sibling detection),
   including every change-folder layout such as
   `openspec/changes/<change-id>/tasks.md`.
2. `Feature_Name` for these files is the change id per 031 C1 (deepest meaningful
   segment); presented titles carry the 026 feature prefix. The pair composes the
   reporter's artifact shape `"<change-id>: Tasks"`.
3. Files claimed by any other adapter are outside this contract; their dispositions are
   governed by 036 unchanged (C6).
4. `frameworkSpecificExclusions: ["templates"]` (031 C3) is unchanged: excluded
   subtrees yield no tasks and no containers.

## C2. Shape → disposition matrix (normative)

Under the built-in default `containerIssuePolicy: "suppress"`, with shapes S1–S9 as
defined in `../research.md` R2 and records as in `../data-model.md`:

1. **S1** (document-leading `# Tasks`-style level-1 heading, no task id) is a
   container of kind `"document-header"`; the summary metadata block beneath it (S6)
   MUST NOT reach any tracker field.
2. **S2** (file opens without any list-title heading; the list title the tool supplies
   for the file, base title `"Tasks"`, no line of its own) is a container of kind
   `"rollup"`; it MUST produce no tracker artifact of any kind, and its ledger row MUST
   carry the prefixed title (`"<change-id>: Tasks"`).
3. **S3** (id-less group heading, e.g. `## Tasks` mid-file or `## Pending follow-ups`)
   is a container of kind `"group"`.
4. **S4** (ID-bearing heading, e.g. `## 1. Add command surface types`,
   `## 2.1: Create schema`) is NOT a container: it keeps the ordinary lane and exactly
   one issue — the 036 quickstart-B pin, restated for OpenSpec files.
5. **S5** (checkbox items, numbered `- [ ] 1.1 …` or plain) is NOT a container; each
   MUST sync exactly once, and a suppressed container parent MUST never block its
   children's mutations.
6. **S7** (file containing only the S1 title heading): the file MUST contribute zero
   tracker mutations and exactly one suppressed ledger row.
7. **S8/S9**: fenced lines never classify; `templates` subtrees never yield entries.
8. Classification is structural and content-independent: titles matching container
   vocabulary (a checkbox literally titled "Tasks") do NOT change a record's class, and
   presence/absence of children or description text NEVER moves S4 into the container
   class (data-model invariants; R1/R4).
9. A mid-file level-1 `# Tasks` heading classifies by id-lessness (S3), never S1.

## C3. Proof obligations (regression pins)

1. Every C2 row has a named suite per research R10, and the matrix rows are asserted
   against the plan-decision schema at the contract tier.
2. World fixtures `tests/fixtures/engine/worlds/openspec-*` MUST include a change folder
   reproducing the reported artifact end-to-end: the composed presented title of the
   suppressed list-title cell equals
   `"add-tool-command-surface-capabilities: Tasks"` (R6).
3. 036's existing spec-kit and kiro suites MUST remain green and byte-identical with
   this feature merged (FR-010/SC-006); a failing C2 row is an in-scope defect fixed by
   this feature (R1 fix authority), not a contract relaxation.

## C4. Uniformity and escape-hatch parity

1. Dispositions come exclusively from the shared engine lanes (036); CLI,
   programmatic API, worker, MCP, CI action, and history server MUST render identical
   suppression decisions and ledger rows for OpenSpec files (FR-009; R9 pins at least
   the MCP plan output and the CI `check` path).
2. With `containerIssuePolicy: "issues"`, OpenSpec files MUST reproduce the pre-036
   (≤ 0.14.1) decision set byte-for-byte — including creating the `"<change-id>:
   Tasks"` issue — with the display tags as the only additive difference (R8).
3. No per-framework, per-team, or per-path scoping is introduced (036 C1.4 unchanged).

## C5. Cleanup candidates

1. A pre-existing tracker issue matching a suppressed OpenSpec container via the
   durable identity anchor MUST appear in the `suppressedContainers` ledger with
   `cleanupCandidate: true` and its `issueId`; title-lane pairings NEVER flag
   (036 C5 posture, restated).
2. The tool MUST make zero automatic mutations of cleanup candidates and MUST NOT
   recreate a container issue the operator closed or deleted (spec US3).

## C6. Out of scope (pins)

- Container classification for non-OpenSpec formats (036 governs).
- Suppression of S4 numbered section headings, and any children-based container rule
  (research R4 non-goal).
- New configuration vocabulary, report fields, exit codes, or remediation channels.
- Released-build backport (research R3: the guarantee ships with 036+037 forward).
