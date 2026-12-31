# Phase 0 Research: Exclude Container Issues From The Tracker

Feature 036. Technical Context in `plan.md` lists no NEEDS CLARIFICATION; each entry
below resolves a design unknown that plan work surfaced. Amendment ids (A-036-n) are the
rows this feature records in `docs/contract-amendments.md`.

## R1. Where suppression happens: build-time disposition, not extraction removal

- **Decision**: Containers stay in extraction output and in the plan cell set;
  `buildSyncPlan` re-marks their cells with the decision `"suppressed-container"`.
  Extraction only ADDS a policy-independent tag (R4).
- **Rationale**: FR-004 requires containers to keep shaping grouping, depth, and report
  accounting, and FR-006 requires the engine to locate pre-existing container issues —
  both need the container to remain a first-class `Task` with a derived `Stable_UUID`
  and a matching pass. Removing drafts at extraction would break extent binding,
  container-seed distinctness validation (031 C2.1), the tree view, and cleanup-candidate
  detection, and would make the `"issues"` escape hatch a second parse path instead of a
  one-line disposition branch. Precedent: `skip-unresolved` cells stay in the plan with
  zero actions (frozen `PlanDecision` vocabulary already models "cell present, no
  mutation").
- **Alternatives considered**: (a) drop container drafts at extraction under
  `"suppress"` — rejected: identity, matching, render-back, and reports lose the
  container, so cleanup candidates become impossible without a new enumeration design;
  (b) filter at the tracker-write boundary only — rejected: plan/report would still
  promise create/update actions for containers, violating FR-004's honest accounting and
  SC-004.

## R2. Config shape: `containerIssuePolicy: "suppress" | "issues"`, default `"suppress"`

- **Decision**: New workspace-wide config key shipped exactly as 031 shipped
  `headingTaskPolicy` (`specs/031-feature-scope-task-naming/contracts/heading-task-policy.md`):
  value set lives in code (`src/config/container-issue-policy.ts`), anything else —
  including booleans, `null`, `"legacy"` — refuses at `loadConfig` with the named
  `ContainerIssuePolicyConfigError` mapping to the configuration exit code; deep-merge
  precedence built-in → file → programmatic; resolved value appears in effective-config
  output. Recorded as A-036-1.
- **Rationale**: Constitution Principle III (default + overridable, no silent fallback)
  and the repo's established pair pattern (`title-preset.ts`, `heading-task-policy.ts`)
  make this the zero-surprise shape; two values suffice because the behavior is binary.
- **Alternatives considered**: (a) boolean `trackContainerIssues` — rejected: the repo's
  two prior behavior-preset features both use named-value unions with an explicit
  escape-hatch value, and enums refuse cleanly with a named diagnostic; (b) three values
  per container kind — rejected: no evidence any team wants per-kind mixes; YAGNI, and
  schema surface triples.

## R3. Orthogonality with `headingTaskPolicy` (031)

- **Decision**: `headingTaskPolicy` continues to govern EXTRACTION grouping for
  `structuralHeadings` adapters (rollup/group drafts vs `groupHeading` metadata) and is
  byte-unchanged. `containerIssuePolicy` governs TRACKER PROPAGATION of container cells
  for EVERY adapter (document-header drafts included, which 031 left as ordinary heading
  tasks for spec-kit-style adapters).
- **Rationale**: The reported defect is in spec-kit files, which 031 deliberately left
  out of policy scope (C2.2). Reusing `headingTaskPolicy` would either re-scope 031's
  frozen contract or silently change kiro/open-spec grouping semantics that reports and
  checkpoints depend on. Two orthogonal axes keep each contract stable:
  | headingTaskPolicy | containerIssuePolicy | tracker result |
  |---|---|---|
  | container | suppress (default) | leaves only; rollup/group cells suppressed |
  | structure | suppress | leaves only; synthesized rollup cell suppressed |
  | container | issues (escape) | 031 issue-tree behavior, pre-036 byte-for-byte |
  | structure | issues | pre-036: rollup only, groups as metadata |
- **Alternatives considered**: extending `headingTaskPolicy` with `"none"` — rejected:
  that key's contract C1.2 froze exactly two values with a recorded no-third-value
  ruling; a third value would reopen the 031 amendment for a capability belonging to a
  different layer.

## R4. Tagging the document header under non-structural adapters: `documentHeader`

- **Decision**: Extraction sets additive `documentHeader: true` on the heading draft whose
  line equals `detectDocumentTitleHeading`'s result (021 C1 detection: first
  non-blank/non-fenced line, ATX level exactly 1, grammar-matching, yields no
  `Local_Task_ID`) under every adapter; structural adapters keep BOTH tags on their
  rollup (`structuralRole: "rollup"` + `documentHeader: true`). The tag rides
  `TaskDraft → Task → PlanTaskEntry → report cell` verbatim (A-031-4 ride-along
  pattern), recorded as A-036-2.
- **Rationale**: The detection already exists and is deterministic; a distinct field
  avoids widening the frozen `structuralRole: "rollup" | "group"` union, whose other
  consumers (depth transparency, census, render-back, tree) have container-specific
  behavior that a document header under a non-structural adapter must not acquire
  (escape-hatch byte-identity). Mid-file level-1 headings are NOT tagged (spec edge
  case); placeholder-heading and fenced-line guards are inherited unchanged.
- **Alternatives considered**: (a) tag as `structuralRole: "rollup"` for all adapters —
  rejected: would make spec-kit title headings depth-transparent and census-exempt even
  under the escape hatch, changing pre-036 behavior; (b) re-detect the title heading in
  the engine — rejected: parsing owns layout knowledge (004 R1 boundary), the engine
  must not re-derive heading semantics.

## R5. Plan vocabulary: new `PlanDecision` value + suppression detail fields; gate lanes

- **Decision**: Add `"suppressed-container"` to `PlanDecision` and two additive optional
  fields on `PlanTaskEntry`: `containerKind?: "document-header" | "rollup" | "group"`
  (present iff suppressed) and `documentHeader?: true` (present iff tagged, both
  policies — display-only). Suppressed cells: `decision: "suppressed-container"`,
  `changedFields: []`, no `desiredTitle`, `lowConfidenceGateStatus: "passed"`, match
  fields populated when the durable anchor locates an existing issue. Excluded from:
  plan-level `lowConfidencePresent`, the duplicate-title census and dispatch-gate
  grouping, the conflict/conflict-marker lane, and rollback journaling. Recorded as
  A-036-3.
- **Rationale**: A distinct decision value keeps apply/report lanes honest (consumers
  can't mistake a suppression for a pending `no-change` with drift) and mirrors the
  frozen vocabulary's existing "cell present, no action" member; keeping the cell in
  plan JSON preserves planId/guard stability and deterministic ordering. Census
  exclusion matters because generic rollup titles ("Tasks") could otherwise arm the
  031 duplicate-title dispatch gate for a team with several feature files.
- **Alternatives considered**: reusing `skip-unresolved` with a reason string —
  rejected: overloads an existing outcome vocabulary (2.X cleanliness favors an honest
  value); (b) dropping suppressed cells from plan JSON and adding a separate list —
  rejected: loses match/confidence provenance needed for cleanup candidates and breaks
  "cells mirror tasks" invariants checkpoint tests assert.

## R6. Cleanup-candidate detection: reuse durable-identity matching, no new enumeration

- **Decision**: A suppressed cell becomes a cleanup candidate iff matching located its
  existing issue through the durable identity anchor (attachment-metadata UUID, Principle
  II) during the run's existing per-team enumeration. No new query, no new scan.
- **Rationale**: Suppressed cells remain in the matching pool (R1), and container issues
  were created carrying exactly that carrier, so a container issue on any configured
  team/project is found by the same identity path that already runs for every cell.
  Deterministic, hermetic, and adds zero tracker calls. If a container issue's carrier
  was stripped by hand, it degrades to the pre-existing unmapped-issue posture — the
  same honest outcome any hand-cleaned issue produces (030 match-honesty posture).
- **Alternatives considered**: (a) title-pattern scanning of tracker issues for
  "Tasks:"-style titles — rejected: similarity guesswork, forbidden by 028/030 posture;
  (b) persisting created container UUIDs in a local ledger — rejected: new state file
  (031 avoided new state) and diverges once a tracker is cleaned.

## R7. Apply and journal posture

- **Decision**: `applySyncPlan` treats `"suppressed-container"` like other no-action
  decisions: zero `Pms_Port` calls (create, update, metadata), zero repository-lane
  render-back (no `[KEY-N]` line refs are written to container/header lines because no
  issue is ever assigned to them), nothing journaled, so rollback never sees these
  cells. The plan stability guards and Confirmation_Key gates apply unchanged.
- **Rationale**: Safety First — suppression must be structurally mutation-free, not
  conditionally mutation-free; skipping journaling keeps the audit manifest an accurate
  undo log.
- **Alternatives considered**: journaling a no-op entry per suppressed cell — rejected:
  noise in the encrypted manifest and a rollback-surface change with no benefit.

## R8. Report/`check` posture: `suppressedContainers` projection

- **Decision**: Additive, schema-optional report projection `suppressedContainers` —
  deterministically ordered by (`filePath`, `lineNumber`): `{ filePath, lineNumber?,
  containerKind, title (screened), frameworkId, featureName?, issueId?, trackerRef?,
  cleanupCandidate }`. Markdown renders iff non-empty (029 containments precedent).
  Suppressed cells never contribute drift, conflict actions, or `check` failures —
  check exit semantics are unchanged by suppression alone; cleanup candidates are
  informational.
- **Rationale**: FR-004's reconciliation story needs the suppression ledger visible
  beside the counts; "iff non-empty" keeps every unaffected consumer's output byte-stable
  (the 029/031 additive-projection posture); failing `check` on informational rows would
  turn every legacy board into a CI failure.
- **Alternatives considered**: reusing `unmappedIssues` — rejected: a matched container
  issue is not unmapped; conflating them would make manual cleanup look like drift.

## R9. Policy-flip convergence

- **Decision**: Flipping `containerIssuePolicy` reconciles like the 026 preset flip:
  cells that regain tracker eligibility pair through their container identity (same
  UUIDs) for at most one reconciling update, then zero changes; cells becoming suppressed
  flip to `"suppressed-container"` with zero mutations and gain cleanup-candidate rows.
- **Rationale**: Determinism (Principle IV) and the established SC-003 fixpoint
  precedent; identity-based pairing means no orphan/duplicate issue is ever created by
  the flip itself.
- **Alternatives considered**: forced one-time reconciliation tooling — rejected: the
  existing plan/apply loop already converges.

## R10. Test plan mapping (FR/SC → tiers)

- **Decision**: FR-001/003/009 → unit (tagging matrix per adapter × policy; disposition
  pass) + integration (fake `Linear_Port`: reported-header fixture, kiro/open-spec
  container fixture; create/update call census); FR-002 → integration assertion that no
  issue description in the fake port contains header metadata lines; FR-004/005 →
  property (projection completeness, determinism, repeated-apply zero-change);
  FR-006/007 → integration (pre-seeded carrier issue → cleanup candidate, zero
  mutations; hand-closed issue → no recreate, no warning); FR-008 → contract pin that
  `"issues"` reproduces the pre-036 plan fixture byte-for-byte + validator unit tests
  (refusal, default, precedence); config errors reuse the existing configuration exit
  code test lane. All acceptance scenarios in spec.md map to at least one automated test
  (Principle VI).
- **Rationale**: every acceptance scenario already states an observable outcome, so the
  tiers above close the spec without inventing new harness capability.
- **Alternatives considered**: e2e-only coverage through the CLI — rejected as primary
  (slow, and the disposition is pure engine logic); CLI e2e is kept as a thin top-layer
  slice for the report section.
