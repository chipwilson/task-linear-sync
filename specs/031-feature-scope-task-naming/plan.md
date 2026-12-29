# Implementation Plan: Feature-Scoped Task-List Naming

**Branch**: `031-feature-scope-task-naming` | **Date**: 2026-12-29 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/031-feature-scope-task-naming/spec.md`

## Summary

Make feature-folder identity authoritative for the generic-heading frameworks and
remove the duplicate-title pollution at its source:

- **Derivation fix (US1)**: `applyFeatureNameRule`'s `segment-after` case
  (`src/discovery/conventions.ts:166-174`) switches from first-marker/shallowest-match
  to **deepest-marker-wins** with an `archive` pass-through segment (OpenSpec
  `changes/archive/<dated-id>/` derives the dated id) and a never-a-marker-word guard.
  The adapter audit (FR-003) re-homes kiro and spec-kit from `parent-dir` to the
  existing `segment-under-base` kind (022 A-022-1 R3 semantics — identical for the
  canonical layout, feature-scoped for nested files) and exempts bmad / spec-kitty /
  spec-superpower / generic with recorded rationale (research R2).
- **Heading policy (US2)**: new workspace-wide config `headingTaskPolicy:
  "container" | "structure"` (built-in default `container`; **no `legacy` value** —
  removed scope per the 2026-12-29 clarification). For adapters declaring a new
  `structuralHeadings` convention flag (kiro, open-spec), extraction
  (`src/parsing/extract.ts`) re-aims heading treatment: the document-title heading
  (021 C1 detection) becomes the file's single **rollup** draft (synthesized with a
  generic label when the file has no title heading), numbered/plain group headings
  become role-tagged **group** containers (or, under `structure`, leaf metadata rather
  than drafts), and only checkbox items are leaf tasks. Container levels ride the
  existing heading-task machinery (extents, body mirror, `[KEY-N]` line refs, durable
  identity) and are exempt from — and do not consume — the 020 depth budget. The
  engine, matching, and 026 decoration consume containers as ordinary `Task`s:
  **zero engine topology change**.
- **Hygiene (US3)**: built-in `frameworkSpecificExclusions` rows — bare `templates`
  (segment name at any depth) for open-spec, `.kiro/settings/templates/`
  (root-relative prefix) for kiro — join the existing enabled-adapter exclusion union
  at discovery (`src/discovery/discover.ts:58-66`), preserving consumer
  `skipDirectories` semantics; plus an extraction **placeholder guard**: a heading
  title span or checkbox text that is empty after HTML-comment removal yields an
  exclusion (`reason: "placeholder"`), never a task.
- **Census (FR-010)**: additive plan-JSON projection `duplicateTitleCensus` (+ a
  markdown section rendered iff ≥1 group, the 029 containments precedent) using the
  dispatch gate's own `normalizeTitle` so a 0-census plan provably starves the gate.

Scope removed by the 2026-12-29 direction: no migration tooling, no `legacy` policy, no
byte-for-byte 0.13.x pins. The resulting re-keying of stable UUIDs on previously synced
trackers is an accepted consequence handled by the existing durable-anchor-miss posture
(research R10).

## Technical Context

**Language/Version**: TypeScript ~5.x (strict ESM), Node.js ≥ 20 (dev env v22)

**Primary Dependencies**: none at runtime (Node built-ins only, constitution
Technology-stack constraint); zero new dependencies in this feature

**Storage**: existing local checkpoint store — no new state files; plan-JSON report
gains one additive projection; checkpoints record container tasks exactly as today's
heading tasks

**Testing**: `npm test` (build + `node scripts/run-tests.mjs`, tiers: unit / contract /
integration / e2e) over the injected fake `Linear_Port`; hermetic, zero real Linear
calls, hand-authored corpus-reproduction fixtures (no upstream clones — 025 precedent);
report additivity baselines re-pinned as a documented amendment act

**Target Platform**: publishable npm library + CLI — same surfaces as 026 (CLI,
programmatic `buildSyncPlan`/`applySyncPlan`, worker, MCP, CI action wrapper)

**Performance Goals**: unchanged order of magnitude — deepest-marker scan is
O(segments × markers) per discovered file; census is O(n log n) per project; container
drafts add ~2 tasks per task file

**Constraints**: checkbox grammar byte-unchanged (FR-006); frozen 002 `Stable_UUID`
seed string layout unchanged — container identities live INSIDE the frozen layout via
reserved-namespace stable-identity strings (research R5); 026 decoration semantics
untouched and composing (FR-007); no new exit codes, port methods, or state files;
census normalization equals the dispatch gate's `normalizeTitle`

**Scale/Scope**: discovery (`conventions.ts`, 3 adapter rows), parsing (`extract.ts`,
`taskfile.ts`, `depth.ts`, `content.ts`), domain (`task.ts`), config (`schema.ts`,
`defaults.ts`, validation), report (`engine/report.ts`), docs (naming-convention table,
configuration reference, release notes, contract-amendments ledger), fixtures/tests;
release as **minor** (0.14.0) with a declared breaking default change in release notes

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Result | Evidence |
|---|---|---|
| I. Safety First | PASS | No new mutation surface: containers are ordinary Tasks riding existing create/update calls; the census is a report-only projection; read-only surfaces gain derivation + census display and still mutate nothing. Rollup/group titles are consumer file content and pass the `Security_Screener` like every propagated string (data-model §5). |
| II. Durable Identity | PASS (consequence documented) | The frozen seed layout (`frameworkId \0 featureName \0 stableIdentity`) is unchanged; container identities are synthesized inside it (R5). The corrected derivation re-keys `Stable_UUID`s of derivation-affected tasks — the accepted, out-of-scope-for-migration consequence per the 2026-12-29 clarification (R10); no silent deviation: release notes declare it (FR-012). Duplicate-uuid integrity posture unaffected (each draft gets one distinct seed). |
| III. Intelligent Defaults, Overridable Configuration | PASS | `headingTaskPolicy` ships built-in default `container`, is deep-merge overridable, carries zero organization literals (workspace-wide, mirroring 026's preset shape); template exclusions are generic framework directory names explicitly permitted as discovery defaults by the "No organization-specific literals" constraint; consumer `skipDirectories` precedence unchanged (adapter-exclusion union mechanism reused, no merge-semantics change). |
| IV. Determinism & Idempotency | PASS | Derivation is pure per path; container seeds deterministic (reserved `:`-prefixed identities, R5); rollup collision-qualification is path-order deterministic (R9); policy flips converge with ≤1 reconciling update then no-change (SC-003); render-back keeps heading lines ref-stripped-stable so the ten-cycle round-trip property holds (contract structural-issue-tree C4). |
| V. One Engine, Additive Surfaces | PASS | Policy applies at the parsing/discovery layer; every surface (CLI, API, worker, MCP, CI wrapper, report) consumes the one task tree and one census projection from the engine — no per-surface fork. |
| VI. Test-First (NON-NEGOTIABLE) | PASS with obligation | FR-013: derivation unit tables, audit-matrix pin, corpus-reproduction worlds (112-change + cc-sdd shapes), policy-convergence and render-cycle tests, template/placeholder discovery tests, census additivity re-pin, `legacy`-value refusal diagnostic test. Quickstart maps every acceptance scenario. |
| Additional Constraints — Port & adapter architecture | PASS | Zero Linear access changes; discovery stays declarative-convention driven (new convention member + rule semantics, no adapter-interval leakage). |
| Frozen contracts (002 seed / `ResolvedConfig`, 004 parse surface, report shape) | PASS (contract amendments) | Additive union members (`ExclusionRecord.reason += "placeholder"`; `Task`/`TaskDraft` optional `structuralRole`/`groupHeading`; plan-JSON `duplicateTitleCensus` projection; config key `headingTaskPolicy`; conventions member `structuralHeadings`) and one semantic change (`segment-after` deepest-match; kiro/spec-kit rule re-home) — each lands as a `docs/contract-amendments.md` entry (A-031-*) in the same change as the code; exported NAME sets unchanged (014 frozen-surface drift suite stays green). |

**Gate result: PASS — no violations, no Complexity Tracking entries.**

Re-checked after Phase 1 design (research R1–R10, data-model §1–§7, contracts/): no
gate change — all additions stayed additive-inside-frozen-shapes; the only semantic
behavior changes are the documented derivation correction, the new default heading
policy, and the two built-in exclusions, all declared in release notes (FR-012).

## Project Structure

### Documentation (this feature)

```text
specs/031-feature-scope-task-naming/
├── plan.md              # This file (/speckit.plan command output)
├── research.md          # Phase 0 output (decisions R1–R10)
├── data-model.md        # Phase 1 output (policy, draft/Task deltas, identities, census)
├── quickstart.md        # Phase 1 output (validation scenarios a–g)
├── contracts/           # Phase 1 output
│   ├── feature-name-derivation.md   # deepest-marker rule, archive pass-through, audit matrix, exclusions
│   ├── heading-task-policy.md       # config key, values, default, validation, adapter scope, grammar freeze
│   ├── structural-issue-tree.md     # rollup/group/leaf tree, synthetic identities, titles + 026, render-back
│   └── duplicate-title-census.md    # census projection schema, counting rule, gate-parity normalization
└── tasks.md             # Phase 2 output (/speckit.tasks command - NOT created by /speckit.plan)
```

### Source Code (repository root)

```text
src/
├── discovery/
│   ├── conventions.ts        # segment-after → deepest-marker + archive pass-through + never-marker guard
│   ├── adapter.ts            # FeatureNameRule doc + conventions slice: new structuralHeadings member
│   └── adapters/
│       ├── open-spec.ts      # deepest-marker row; frameworkSpecificExclusions += "templates"
│       ├── kiro.ts           # parent-dir → segment-under-base; exclusions += ".kiro/settings/templates/"
│       └── spec-kit.ts       # parent-dir → segment-under-base (R2 audit)
├── config/                   # schema.ts + defaults.ts + validation: headingTaskPolicy ("container"|"structure")
├── domain/task.ts            # Task += structuralRole?: "rollup" | "group"; groupHeading?: string
├── parsing/
│   ├── adapter.ts            # TaskFileAdapter += structuralHeadings, headingPolicy slice
│   ├── extract.ts            # rollup synthesis, group role-tagging / structure metadata, placeholder guard
│   ├── taskfile.ts           # container identity composition (R5), groupHeading propagation
│   ├── depth.ts              # container exemption from the 020 fold budget (R6)
│   └── content.ts            # HTML-comment-strip helper for the placeholder guard
├── engine/report.ts          # duplicateTitleCensus projection (JSON + markdown section, ≥1-group rendering)
└── (engine/build.ts, apply.ts, matching/, titles/)   # UNCHANGED — containers are ordinary Tasks (R4)

docs/                         # per-framework naming-convention table, configuration-reference entry,
                              # release notes (breaking default + re-key consequence), contract-amendments A-031-*

tests/
├── unit/                     # derivation table (markers × archive × nested × edge), policy validation, placeholder guard
├── integration/              # engine worlds: openspec-corpus-shape (112 changes), cc-sdd-shape, policy flip,
│                             # template/placeholder discovery, render-back cycles
└── contract/                 # audit-matrix pin, census additivity re-pin, frozen-surface drift (additive fields)
```

**Structure Decision**: single-package layout unchanged. The feature is a discovery +
parsing slice with one additive report projection; the engine, matching, titles, and
tracker layers are deliberately untouched (containers are Tasks; 026 composes unchanged).
Blast radius mirrors 026's (config + one layer + report + docs) shifted from the title
layer to the discovery/parsing layers.

## Complexity Tracking

> No constitution violations — table intentionally empty.
