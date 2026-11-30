# Phase 0 Research: Default-On `<Feature_Name>:` Issue Title with Configurable Title Preset (feature 026)

**Feature**: `specs/026-feature-prefixed-issue-titles/spec.md` | **Date**: 2026-11-30

All spec clarifications (Session 2026-11-30, Q1–Q5) are binding inputs. No
[NEEDS CLARIFICATION] remains after this research.

## R1. Defect root cause and fix topology

- **Decision**: The engine separates the **comparison title** (undecorated
  `baseTitle`, unchanged semantics, feeding description-conflict machinery) from a
  new first-class **presentation title** — the preset-gated decorated form — which
  becomes the single value used for (a) the create `title` input, (b) the update
  `patch.title`, (c) the checkpoint title record, and (d) plan/report display. All
  five current `flow.baseTitle` consumption sites in `src/engine/apply.ts`
  (create ~951, update patch ~1300, checkpoint ~1962, history wording ~1677–1679,
  screener category scan ~849) move to the presentation title; `build.ts` derives
  and carries both.
- **Rationale**: The `build.ts` header note (lines 57–68) deferred decoration
  because comparing the decorated `finalTitle` against the fixture checkpoints would
  flip every cell from `no-change` to `update`. The spec (US1 AC2, SC-002, Q1/Q5
  clarifications) now *requires* exactly that one-time flip on upgrade — the note's
  obstacle becomes the feature's first acceptance scenario, and the fixture pins are
  re-pinned (FR-011). Keeping the comparison title undecorated preserves the
  description-conflict semantics and the `Meaningful_Diff` machinery untouched.
- **Alternatives considered**: (a) consume `deriveTitle().finalTitle` wholesale for
  comparison AND presentation — rejected: conflates text-change detection with
  format churn, making the FR-014 label taxonomy impossible to compute exactly;
  (b) decorate inside `apply.ts` call sites ad hoc — rejected: forks the discipline
  the 005 title module owns (constitution V, one place per guarantee); (c) leave the
  defect and ship only configuration — rejected: contradicts the spec's stated fix
  and FR-001.

## R2. Preset identity: key name, values, default, scope

- **Decision**: one workspace-wide configuration key `issueTitlePreset`, union type
  `"feature-prefixed" | "plain"`, built-in default `"feature-prefixed"`. Invalid
  values are refused before any parsing/mutation with a named diagnostic (020
  `maxTaskIssueDepth` precedent). Resolved into `ResolvedConfig`; a `preset` slice
  member joins `TitleConfigSlice` so the pure title layer reads exactly what it needs.
- **Rationale**: naming mirrors the spec's `Issue_Title_Preset` key entity;
  `"feature-prefixed"` states the behavior, `"plain"` names "the current title"
  without implying it is the default. Workspace-wide per clarification Q5 — matching
  `titleRules`/`titleStripPrefixes`, both already workspace-wide.
- **Alternatives considered**: `issueTitleFormat: "decorated" | "raw"` (rejected —
  "decorated" is internal vocabulary from `src/titles/`, not user-facing);
  boolean `featurePrefixInTitles: boolean` (rejected — a boolean cannot grow a third
  preset later without a breaking re-shape; spec Key Entities names a preset);
  per-team or per-path scoping (rejected by clarification Q5).

## R3. Where decoration gates on the preset

- **Decision**: `deriveTitle(task, config)` applies `decorateFeaturePrefix` on the
  rule output (or pass-through title) **only when** `config.issueTitlePreset ===
  "feature-prefixed"`; otherwise `finalTitle === baseTitle`. `TitleDerivation.decorated`
  reflects the preset-gated outcome. The engine builds the presentation title as
  `present(preset, adapterDerivedTitle(deriveTitle(task, config).baseTitle, …),
  featureName)` — adapter tag-stripping stays BEFORE decoration (existing 017 C3.5
  ordering; spec edge case "adapters that apply their own title transforms").
- **Rationale**: 005 owns the decorate-exactly-once discipline (`decorate.ts` doc
  comment); gating there keeps one implementation, and the unit-level 005 suite keeps
  exercising the real decoration. Applying decoration after adapter transforms means
  the prefix never interferes with `titleTagPattern` stripping.
- **Alternatives considered**: gate in the engine and leave `deriveTitle` always
  decorating (rejected — the 005 contract's `decorated` flag would lie about what the
  tracker receives); gate inside `decorateFeaturePrefix` itself (rejected — that
  function is the primitive; policy belongs at its call site in `deriveTitle`).
- **Amendment**: the 005 contract/doc wording "built-in, **non-configurable** step"
  (docs/routing-and-titles.md § discipline; `specs/005-routing-title-derivation/contracts/title-derivation.md`)
  is amended to "built-in, **default-on, preset-overridable**" via
  `docs/contract-amendments.md` entry A-026-1, same change as the code (FR-012;
  constitution Governance — no silent deviation). The exact-once/idempotence clauses
  are retained verbatim.

## R4. Checkpoint record: presentation title + optional `baseTitle`/`featureName`

- **Decision**: `Checkpoint.title` continues to record **the exact string the tool
  wrote to the tracker** (its existing documented meaning, `apply.ts:1961` comment) —
  which from this feature on is the screened **presentation** title. Two optional
  fields are added to the frozen 002 `Checkpoint` shape: `baseTitle?: string` (the
  screened undecorated title the tool wrote) and `featureName?: string` (the feature
  identity used for the presentation title). Legacy records lacking the fields are
  read as-is and interpreted as pre-upgrade state; there is **no migration pass** and
  no mass rewrite.
- **Rationale**: storing what was written is the invariant that makes convergence
  testable (SC-002) without trusting the tracker side; `baseTitle` gives the exact
  prefix-vs-text classification of R5; `featureName` satisfies FR-010's literal
  requirement and makes FR-013 move-detection explicit even if a later rule change
  alters decoration semantics. Field addition = additive frozen-shape amendment (014
  precedent: interface field additions change no exported NAME set; the
  frozen-surface drift suite stays green) recorded as A-026-2.
- **Alternatives considered**: (a) keep `title` undecorated and add a separate
  `presentedTitle` — rejected: inverts the existing "what the tracker holds"
  semantics and every existing comparison/test already treats `title` as the written
  value; (b) recompute desired-vs-live tracker title at plan time instead of storing
  anything new — rejected: makes plan output depend on tracker drift the R7
  changedFields-bound design deliberately does not consult at classification time;
  (c) migration rewrite of all checkpoints — rejected: mutates historical local state
  with no need, and would erase the honest "one-time upgrade churn" the spec requires.

## R5. Title-change taxonomy and the `title-prefix-changed` label

- **Decision**: classification (per matched task with a checkpoint):
  - `titleChanged` := desired presentation title ≠ `Checkpoint.title`.
  - `effectiveBase` := `Checkpoint.baseTitle ?? Checkpoint.title` (legacy records:
    stored title IS the undecorated written title).
  - Prefix-driven ⇔ `titleChanged && derivedBase === effectiveBase` ⇒ reason label
    **`title-prefix-changed`** (covers upgrade churn, preset flip, and feature move —
    in the move case the text is identical and only the prefix differs).
  - Otherwise `titleChanged` ⇒ the ordinary `title-changed` label (text changed; the
    correct prefix rides the same write).
  Both cases bound the mutation with `changedFields: ["title"]` exactly as today; the
  025 `title-channel-consistency` plan guarantee (contracts/plan-entry-title-consistency.md
  C2) is extended so a `title-prefix-changed` assertion must likewise carry the
  `title` channel or a `title-deferred:*` label. Frozen/conflict-deferred cells defer
  the prefix churn identically to text churn.
- **Rationale**: single equality against stored state — deterministic, no fuzzy
  prefix parsing of the checkpoint title (Q1 answer: record enough state rather than
  infer it); SC-007 (0% mislabeling) falls out of the exact predicate. The legacy
  `?? title` fallback classifies exactly the upgrade case as prefix-driven, which is
  precisely the population SC-007 measures.
- **Alternatives considered**: `title-decorated-changed` naming (rejected — spec
  vocabulary is "prefix"); computing prefix-driven by stripping the checkpoint title
  (rejected — ambiguous under a rule-produced title that legitimately starts with the
  same prefix); two separate changedFields values (rejected — the channel IS the
  title; only the *reason* differs).

## R6. Empty-title guard, screening order, and length posture

- **Decision**: (1) If the derived base title is empty or whitespace-only, the
  presentation title equals the base title — the prefix is never written alone
  (spec edge case); the title channel then behaves as today for empty titles.
  (2) Decoration runs BEFORE screening; `screenText(screener, presentationTitle)`
  remains the last step before transmission, so the feature name derived from a
  directory name is screened with the title it decorates (FR-009; 005 doc already
  assigns screening of the decorated title to 008/009). (3) No local title-length
  limit is introduced (clarification Q4); tracker-side rejections flow through the
  existing per-task write-failure reporting.
- **Rationale**: preserves the constitution I screening posture verbatim; the
  empty-prefix title is the only degenerate composition worth pinning.
- **Alternatives considered**: screen base and prefix separately (rejected — a
  directory name can be secret-shaped only as a whole, and partial screening could
  produce a mangled prefix that breaks detect-then-prepend byte-stability); local
  250-char cap (rejected per Q4: invents a limit that may drift from the tracker's).

## R7. Plan/report surface changes (FR-005, SC-005)

- **Decision**: `PlanTaskEntry` gains optional `desiredTitle?: string` (screened
  presentation title) on every entry whose cell can carry a title (create cells and
  matched non-frozen cells; frozen cells record it too, marked by their existing
  deferral labels). The plan JSON, the markdown report table, the read-only MCP tool
  outputs, and therefore the `CI_Enforcement_Action` wrapper all surface the same
  string the apply lane will write — one derivation, no re-derivation downstream.
  The unmapped-issues section is unchanged. Amendment entry A-026-3 (002 plan shape).
- **Rationale**: SC-005 demands planned-title == written-title byte-for-byte; storing
  the value in the frozen plan (which the apply lane already trusts under the R7
  changedFields-bound + stability-guard design) is how every other desired value
  (description hash, lane labels) already rides the plan.
- **Alternatives considered**: report-only re-derivation at display time (rejected:
  two derivations can drift, and report.ts would need task objects it does not carry);
  surfacing titles only in markdown, not JSON (rejected: MCP/CI consumers read JSON).

## R8. Fixture world re-pin and new worlds

- **Decision**: the seven US1 fixture worlds keep their **undecorated**
  `expected/checkpoint-seed.json` (they now legitimately represent pre-upgrade local
  state) and their `expected/plan.json` entries gain `title-prefix-changed` +
  `title` channel + `desiredTitle` — i.e. the honest one-time upgrade churn, asserted
  once, with convergence proven by the seeded follow-up applies already in those
  worlds (after the churn lands, later cycles show `no-change`). New worlds:
  `feature-prefix-stable` (decorated seeds ⇒ zero title ops),
  `feature-prefix-plain-preset` (preset `plain` over undecorated seeds ⇒ byte-identical
  to today's expectations), `feature-prefix-move` (decorated seed, task file present in
  a new feature dir ⇒ exactly one `title-prefix-changed` refresh, same issue id —
  durable identity). `tests/integration/engine-apply-creates.test.ts` create-title
  assertions move to decorated titles; `tests/integration/titles-roundtrip.test.ts`
  gains the decorated-default ten-cycle property.
- **Rationale**: minimal honest re-pin — the existing worlds' seeds become real-world
  upgrade fixtures rather than being silently rewritten to decorated values (which
  would erase the SC-007 churn evidence); new behaviors get their own focused worlds.
- **Alternatives considered**: re-pin all seeds to decorated values (rejected — loses
  the upgrade regression class and contradicts Q4-adjacent honesty of keeping legacy
  records readable); fleet-wide fixture regeneration (rejected — unnecessary blast
  radius; only title-bearing expectations move).
