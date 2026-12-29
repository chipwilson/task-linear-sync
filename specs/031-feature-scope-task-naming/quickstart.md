# Quickstart: Feature-Scoped Task-List Naming (feature 031)

**Feature**: `specs/031-feature-scope-task-naming/` | Validation guide — contracts and
data-model are normative; this file only says how to prove them.

## Prerequisites

- Node.js ≥ 20; `npm ci` from a locked manifest (hermetic — no network in tests).
- All scenarios run against the fake `Linear_Port` (integration/e2e tiers) or pure
  fixtures — zero real Linear calls, zero upstream clones. The acceptance-corpus
  revisions (OpenSpec `ea635dd2…`, cc-sdd `e2a0c671…`) are reproduced as hand-authored
  fixture shapes under `tests/fixtures/` (025 precedent); the live revisions are the
  release-acceptance corpus checked manually before tagging 0.14.0.
- Run tiers: `npm test` (full) or `node scripts/run-tests.mjs <tier>`.

## Scenario a — Derivation table (US1; contracts/feature-name-derivation C1/C2)

`node scripts/run-tests.mjs unit` — the derivation table asserts:

| Input path | Expected `featureName` |
|---|---|
| `openspec/changes/add-init-command/tasks.md` | `add-init-command` |
| `openspec/changes/archive/2026-11-30-rename-api/tasks.md` | `2026-11-30-rename-api` |
| `openspec/changes/archive/2026-01-01-flush/tasks.md` + `…/2026-02-02-flush/tasks.md` | two distinct features |
| `docs/changes/migrate/tasks.md` | `migrate` (deepest marker without `openspec/`) |
| `openspec/changes/add-init-command/sub/tasks.md` | `add-init-command` (folder-as-identity) |
| `openspec/changes/tasks.md` | `undefined` (no segment; never `changes`) |
| `.kiro/specs/auth/sub/tasks.md` (kiro row) | `auth` (segment-under-base) |
| `specs/021-demo/nested/tasks.md` (spec-kit row) | `021-demo` |
| any well-formed path, all built-ins | never `changes`/`openspec`/`specs`/`archive`/`templates` |

**Expected**: table green; audit-matrix contract pin green (FR-003).

## Scenario b — OpenSpec corpus world (US1, US3; SC-001)

`node scripts/run-tests.mjs integration` — world `openspec-corpus-shape`: 112 change
folders (live + dated archive), a `templates/tasks.md` under a schemas `templates/`
dir, one placeholder-only file.

1. **Plan** with zero consumer config: assert 112 distinct features, 0 tasks from
   `templates/`, 0 tasks from the placeholder file, and
   `plan.duplicateTitleCensus.totalGroups === 0`.
2. **Apply** (fake port): 0 multi-carrier containments; every created title begins
   `<change-id>: ` exactly once; exactly one rollup issue per change file
   (`add-init-command: Implementation Plan` style).
3. **Re-apply** unchanged: 0 creates, 0 updates, 0 containments (SC-003).

## Scenario c — cc-sdd world, both policies (US2; SC-002)

World `cc-sdd-shape` (`.kiro/specs/auth/tasks.md` with `# Implementation Plan`,
`## 1. Database changes`, nested and top-level checkboxes; `.kiro/settings/templates/`
populated):

1. Default (`container`): one rollup `auth: Implementation Plan`; group issue
   `auth: 1. Database changes` as leaf parent; checkbox leaves under it; depth-fold
   only for nested sub-checkboxes (020 chain rule).
2. `headingTaskPolicy: "structure"`: no group issues; leaves parent to the rollup and
   carry `groupHeading` in the plan tree; nothing group-shaped reaches the fake
   tracker.
3. Flip `container → structure → container` with applies between: each flip ≤1
   reconciling update per affected task, then zero changes (policy contract C3.3).
4. `.kiro/settings/templates/**` yields 0 tasks under any config; a consumer
   `skipDirectories: ["vendor"]` still skips `vendor` WHILE both built-ins stay in
   force (FR-008).

## Scenario d — Validation refusals & hygiene (FR-005, FR-009)

Unit/CLI tests: `headingTaskPolicy: "legacy"` (or `"off"`, `true`) →
`HeadingTaskPolicyConfigError`, exit 3, before any parse/mutation; placeholder-only
file (`<!-- Task Group Name -->`) and `## <!-- Task Group Name -->` heading →
exclusion `reason: "placeholder"`, 0 issues, under every adapter/policy.

## Scenario e — 026 composition + render-back (FR-006, FR-007)

Property tests on both corpora: ten parse → plan → render cycles leave files
byte-identical (prefix never lands in Markdown; container heading lines carry only
`[KEY-N]` refs); titles with an already-prefixed heading text never double-prefix;
multi-file feature (`tasks.md` + `follow-ups.md`, same heading) yields the
` (<basename>)` qualifier deterministically (structural-tree C3.2).

## Scenario f — Census projection (FR-010, FR-011; SC-004, SC-005)

Fixture `plan/duplicate-census-seeded`: two changes with identical checkbox text +
one genuine intra-feature repeat.

1. Plan JSON: `totalGroups === 1` — the cross-feature pair counts; the intra-feature
   repeat does NOT; entries list both `featureNames`.
2. Markdown section renders (≥1 group) with screened strings; on clean corpora
   JSON shows `0` and the section is absent (absence ≠ zero distinction).
3. Additivity suites pass after the one-time documented re-pin; MCP/CLI surfaces echo
   the same projection; CI wrapper output contains it unchanged.

## Scenario g — Re-key consequence is loud, never silent (R10; spec edge)

World `pre031-checkpoint-rekey`: checkpoints seeded under the old `changes` feature
name; run 0.14.0 against the same fake tracker. Expected: derivation-affected tasks
miss their durable anchor (re-bootstrap posture), prior rows surface as UNMAPPED
issues — never deleted, never archived, never re-titled by title-similarity pairing.

## Sign-off checklist (release acceptance)

- [ ] a–g green in CI (merge-blocking pipeline, constitution gates)
- [ ] live corpus check: fresh bootstrap on OpenSpec `ea635dd2…` → 112 features,
  0 duplicates, 0 multi-carrier refusals; cc-sdd `e2a0c671…` → same, one rollup per
  feature; both against a scratch project, credentials operator-side only
- [ ] docs trio merged in the same change: naming-convention table, configuration
  reference (`headingTaskPolicy`), release notes (breaking default + re-key
  consequence, no migration tooling), `docs/contract-amendments.md` A-031-1…A-031-5
