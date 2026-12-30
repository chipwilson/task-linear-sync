# Quickstart results: 031 — Feature-scoped task-list naming

**Date**: 2026-12-29 · **Run against**: branch `031-feature-scope-task-naming` ·
**Platform**: Linux, Node v22.14.0

Every scenario from `quickstart.md` executed against the wired engine on hermetic fake
`Linear_Port` worlds and pure fixtures (constitution VI — zero real Linear calls, zero
upstream clones; the OpenSpec/cc-sdd corpus revisions are hand-authored fixture shapes per
the 025 precedent); outcomes recorded as observed.

## Full gate (T036)

```bash
npm run typecheck && npm run lint && npm test
```

- `tsc -p tsconfig.test.json --noEmit` — clean.
- `eslint src tests` — clean.
- `npm test` (all tiers) — **2344 tests / 2344 pass / 0 fail** (exit 0).

Surface discipline (T035): contract tier standalone **388 / 388 / 0**. The frozen-surface
snapshots stayed quiet (additive `Task`/`PlanTaskEntry`/`ReportTaskEntry` fields add no
exported NAME); the ONE deliberate amendment act was the parsing public-surface snapshot
re-pin (`+rollupTitleQualifiers`, `+SYNTHESIZED_ROLLUP_TITLE`, `+isPlaceholderSpan` via
`UPDATE_PARSING_SNAPSHOT=1`, mirrored in the barrel's documented consumer list) — noted in
A-031-4. Report additivity: `plan-report.schema.json` gains only OPTIONAL keys
(`structuralRole`, `groupHeading`, top-level `duplicateTitleCensus`);
`engine-plan-report-schema` + `report-schema` + MCP/CLI schema suites green.

## Scenario a — Derivation table (US1; feature-name-derivation C1/C2)

`node --test build/tests/unit/discovery-feature-name-derivation.test.js
build/tests/unit/feature-name-031-matrix.test.js
build/tests/contract/feature-name-audit-matrix.test.js` — **14 / 14 / 0**.

Observed: every quickstart table row holds — `openspec/changes/add-init-command/tasks.md`
→ `add-init-command`; archive dated ids pass through (`2026-11-30-rename-api`); two dated
`…-flush` archives derive two distinct features; `docs/changes/migrate/…` → `migrate`
(deepest marker without `openspec/`); `sub/` never outranks the change folder;
`openspec/changes/tasks.md` → `undefined`; kiro `.kiro/specs/auth/sub` → `auth`; spec-kit
`specs/021-demo/nested` → `021-demo`; no well-formed path under any built-in yields
`changes`/`openspec`/`specs`/`archive`/`templates` (audit matrix pins R2 verdicts:
corrections for kiro/open-spec/spec-kit, documented exemptions for bmad/generic/
spec-kitty/spec-superpower).

## Scenario b — OpenSpec corpus world (US1, US3; SC-001)

`node --test build/tests/integration/engine-openspec-corpus.test.js` — **2 / 2 / 0**.

Observed on world `openspec-corpus-shape` (112 change folders incl. dated archives, a
schemas `templates/tasks.md`, one `_scratch` placeholder-only file, zero consumer config):
plan derives 112 distinct features; 0 tasks from `templates/`; 0 tasks from the
placeholder file; `duplicateTitleCensus.totalGroups === 0`. Apply on the fake port: 0
multi-carrier containments; every created title begins `<change-id>: ` exactly once;
exactly one rollup issue per change file. Re-apply unchanged: 0 creates / 0 updates /
0 containments (SC-003 fixpoint).

## Scenario c — cc-sdd world, both policies (US2; SC-002)

`node --test build/tests/integration/engine-cc-sdd-structural.test.js
build/tests/integration/engine-heading-policy-flip.test.js
build/tests/unit/discovery-template-exclusions.test.js` — **8 / 8 / 0**.

Observed: (c.1, `container`) one rollup `auth: Implementation Plan` with reserved
identity `uuidFor(":rollup:…")`, group issue `auth: 1. Database changes` as the leaf
parent, checkbox leaves beneath, nested sub-checkboxes fold at default depth (020 chain
rule unchanged); (c.2, `structure`) same rollup identity, no group issues at all — leaves
parent to the rollup and carry `groupHeading` in the plan tree, nothing group-shaped
reaches the fake tracker; (c.3) `container → structure → container` flips with applies
between: each flip ≤1 reconciling update per affected task then zero changes, six-cycle
alternation stays byte-stable, no deletions, no re-key (headings pair through container/
`:line:` identities, never title similarity); (c.4) `.kiro/settings/templates/**` and any
`…/templates/…` subtree yield zero discovery entries with zero consumer config, and a
consumer `skipDirectories: ["vendor"]` still skips `vendor` WHILE both built-ins stay in
force (FR-008); disabling the owning adapter drops its entry (C3.1).

## Scenario d — Validation refusals & hygiene (FR-005, FR-009)

`node --test build/tests/unit/config-heading-task-policy.test.js
build/tests/unit/parsing-placeholder-guard.test.js
build/tests/unit/parsing-heading-policy.test.js` — **22 / 22 / 0**.

Observed: `headingTaskPolicy: "legacy"` / `"off"` / `true` / `null` → named
`HeadingTaskPolicyConfigError`, CLI exit 3 mapping, refused at config load before any
parse/mutation; placeholder checkbox (`- [ ] <!-- Task Group Name -->`) and placeholder
heading (`## <!-- Task Group Name -->`) → exclusions `reason: "placeholder"`, zero drafts
under every adapter and both policies (FR-009 "ever"); the strip runs AFTER issue-ref
cleaning (bare ref + comment is a placeholder); titles with comments AND text keep their
bytes (recognition never rewrites); a placeholder-only title heading still lets the rollup
synthesize at line 0.

## Scenario e — 026 composition + render-back (FR-006, FR-007)

`node --test build/tests/integration/parsing-roundtrip.test.js` — **7 / 7 / 0**.

Observed: ten parse → plan → render cycles over the multi-file fixture
(`plan/multi-file-feature`: `tasks.md` + `follow-ups.md`, same heading text) leave files
byte-identical under BOTH policy values (including the synthesized-rollup pair,
`a-primary.md` + `follow-ups.md`); the second file qualifies deterministically —
`Tasks (follow-ups)` — stable across all ten cycles and census-clean; already-qualified
heading text (`# Plan (tasks)` twins) earns no second qualifier (FR-007 never-double);
heading lines carry only `[KEY-N]` refs, heading TEXT never rewritten; the
`<Feature_Name>: ` prefix never lands in Markdown (render lane keeps raw base titles).

## Scenario f — Census projection (FR-010, FR-011; SC-004, SC-005)

`node --test build/tests/unit/duplicate-census.test.js
build/tests/integration/report-duplicate-census.test.js
build/tests/contract/engine-plan-report-schema.test.js` — **13 / 13 / 0**.

Observed on fixture `plan/duplicate-census-seeded` (two changes with identical checkbox
text + one genuine intra-feature repeat): `totalGroups === 1` — the cross-feature pair
counts, the intra-feature repeat does not, entries list both `featureNames`; featureless
repeats count via the `(no feature)` sentinel; zero-placeholder rows (no empty groups
persist); markdown `## Duplicate Title Census` renders only when ≥1 group (absence ≠ zero);
build/apply lanes present titles identically (SC-005 parity); MCP/CLI surfaces echo the
same projection; schema validation green with the additive keys.

## Scenario g — Re-key consequence is loud, never silent (R10)

`node --test build/tests/integration/engine-pre031-rekey.test.js` — **2 / 2 / 0**.

Observed on world `pre031-checkpoint-rekey` (checkpoints seeded under the 0.13.x `changes`
mis-derivation): 0.14.0 tasks bind feature `add-user-profile` with new
`:rollup:`/`:line:`-seeded uuids; every durable anchor misses (re-bootstrap posture); the
identity-gated matcher refuses cross-feature title pairing; the three prior `changes: …`
issues surface UNMAPPED — never deleted, never archived, never re-titled by title-
similarity guesswork.

## Sign-off checklist (release acceptance)

- [x] a–g green locally and in CI (merge-blocking pipeline, constitution gates)
- [ ] live corpus check (operator-side, before tagging): fresh bootstrap on OpenSpec
  `ea635dd255f8686dcf48626bbcbe0e3fd59b6067` ⇒ 112 features / 0 duplicates / 0
  multi-carrier refusals; cc-sdd `e2a0c671aef37a482404905b409ab5c27092b25b` ⇒ same plus
  one rollup per feature — against a scratch project, credentials operator-side only
- [x] docs trio merged in the same change set:
  `docs/framework-naming-conventions.md` (per-framework table + R2 audit outcomes),
  `docs/configuration-reference.md` (`headingTaskPolicy` row), `CHANGELOG.md` Unreleased
  0.14.0 (breaking default + UUID re-key consequence, no migration tooling),
  `docs/contract-amendments.md` A-031-1…A-031-5
