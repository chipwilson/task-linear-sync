# Quickstart results: 026 — Default-on `<Feature_Name>:` issue titles with configurable preset

**Date**: 2026-12-01 · **Run against**: branch `026-feature-prefixed-issue-titles` ·
**Platform**: Linux, Node v22.14.0

Every scenario from `quickstart.md` executed end-to-end against the wired engine on
the hermetic fake `Linear_Port` worlds (constitution VI); outcomes recorded as
observed.

## Full gate (T024)

```bash
npm run typecheck && npm run lint && npm test
```

- `tsc -p tsconfig.test.json --noEmit` — clean.
- `eslint .` — clean.
- `npm test` (all tiers) — **2079 tests / 2079 pass / 0 fail** (exit 0; 1 suite).

Frozen-surface drift stayed quiet (T023): the `Checkpoint` / `PlanTaskEntry` /
`ResolvedConfig` field additions changed no exported NAME set — the refusal class
`IssueTitlePresetConfigError` is deliberately kept OUT of the frozen config barrel
exports (mapped to exit 3 by stable error name), so `tests/contract/snapshots/` needed
no regeneration. Contract tier standalone: 355 tests / 355 pass / 0 fail.

## Scenario a) Default preset decorates creates and converges (US1, SC-001, SC-002)

Command: `node --test build/tests/integration/engine-feature-prefix-*.test.js
build/tests/integration/engine-apply-creates.test.js` —
**17 tests / 17 pass / 0 fail.**

Observed: creates route through the presented title (`auth: <own text>` under
`kiro-plan-basic`, `sync-demo: …` under `rollback-full`) exactly once; the previously
raw create-title pins in `engine-apply-creates` now assert the decorated form and the
SPEC task lines keep the undecorated base (byte-exact `renderTaskLines` re-render);
re-applies over unchanged inputs perform zero title updates after the first
(`feature-prefix-stable`, zero-title-op posture); the create-cell title is screened
BEHIND the prefix (`auth: Rotate [REDACTED] report` — FR-009, no secret bytes).

## Scenario b) Upgrade churn fires once, labeled, and is reported (US1 AC2, FR-014, SC-007)

Command: `node --test build/tests/unit/build-title-channel.test.js
build/tests/contract/engine-plan-report-schema.test.js
build/tests/integration/engine-feature-prefix-stable.test.js
build/tests/integration/engine-feature-prefix-upgrade.test.js` —
**17 tests / 17 pass / 0 fail.**

Observed: pre-026 seeds (undecorated `expected/checkpoint-seed.json` across the seven
US1 worlds) yield exactly one `update` per affected entry on run 1, carrying
`title-prefix-changed` + `title` channel only + `desiredTitle` equal to the decorated
write, then `no-change` on every later cycle; no entry ever carries both
`title-changed` and `title-prefix-changed` (the extended `title-channel-consistency`
guarantee accepts the new label exactly where it accepted the old, C3.1/C3.2);
`feature-prefix-stable` (decorated seeds) shows zero title operations throughout;
combined churn+description/state patches name the single primary field
(`title-updated`) while the other channels still land (C3.4).

## Scenario c) Plain preset reproduces the current release (US2, SC-004)

Command: `node --test build/tests/integration/engine-feature-prefix-plain.test.js
build/tests/unit/config-title-preset.test.js` — **9 tests / 9 pass / 0 fail.**

Observed: under `issueTitlePreset: "plain"` the plan/checkpoint expectations equal the
pre-feature pins byte-for-byte — zero title labels, zero title writes on the seeded
cells, the create title exactly the raw derived title, `desiredTitle` the undecorated
value; a `plain` write records no `featureName` (identity did not participate, C2.1);
flipping plain → prefixed → plain on one continuing world owes exactly ONE
`title-prefix-changed` per affected title-bearing cell per flip (the created issue
included), then a fixed point — both directions, never progressive (FR-007).

## Scenario d) Feature move refreshes without orphaning (Q1, FR-013)

Command: `node --test build/tests/integration/engine-feature-prefix-move.test.js` —
**3 tests / 3 pass / 0 fail.**

Observed: moving the task file from `specs/auth/` to `specs/billing/` yields exactly
one update to `billing: <title>` carrying `title-prefix-changed` on the SAME issue id
(matching resolves via the canonical attachment identity, not the title); the next run
is quiescent; zero archives or re-creates (no orphaning).

## Scenario e) Preset contract and diagnostics (FR-002, contract issue-title-preset.md)

Command: `node --test build/tests/unit/titles-preset.test.js
build/tests/integration/config.test.js build/tests/unit/config-title-preset.test.js
build/tests/integration/engine-title-rules-preset.test.js` — **38 + 3 = 41 tests, all
pass.**

Observed: the derivation table covers both presets × all rule paths (matched,
unmatched, pass-through, identity-embedding template) with the already-prefixed input
never doubled, the empty/whitespace-title guard, and no-`Feature_Name` never prefixed;
`"Feature-Prefixed"`, `""`, `"decorated"`, `true`, `null`, `{}` are refused AT
`loadConfig` with the named diagnostic identifying key and offending value — before any
task-file read or port call — exit code 3, message path-free (Principle II); no partial
application; precedence default → file → programmatic resolves and the resolved key is
on the canonical configuration document. Rule × preset matrix: `{title}` × default ⇒
`auth: <rule output>` once; `{featureName}: {title}` ⇒ exactly once on EITHER preset
(US3 AC2); all four combinations announce `desiredTitle` equal to the derivation
(FR-005).

## Scenario f) Render-back and round trip (FR-006, SC-003)

Command: `node --test build/tests/integration/titles-roundtrip.test.js` —
**9 tests / 9 pass / 0 fail.**

Observed: the 10-cycle derive → mirror → strip → re-parse property holds under the
DEFAULT preset (decoration active) across 96 PRNG-generated tasks and all rule presets,
final titles byte-identical from cycle 1 and the identity never compounding; the strip
order is pinned concretely — the automatic leading `<Feature_Name>: ` prefix comes off
FIRST, configured `titleStripPrefixes` apply after it (R6.12 unchanged, US3 AC3), and
`plain` is strip-transparent; decorated checkpoint records compare equal across cycles
(engine-level convergence in `feature-prefix-stable`).

## Documentation duty check (FR-012)

Same change set (`9de11ce`) carried: `docs/configuration-reference.md`
`issueTitlePreset` row (line 204, Sync semantics); `docs/routing-and-titles.md`
discipline reworded to "built-in, **default-on, preset-overridable via
`issueTitlePreset`**" with the exactly-once and strip-on-render clauses retained
verbatim (contract §7); the 005 title-derivation contract carries the A-026-1 marker
inline; `docs/contract-amendments.md` entries A-026-1/2/3; `CHANGELOG.md` Unreleased
(minor). Spot-check `grep -n "issueTitlePreset" docs/*.md` hits the reference row,
the discipline section, and the amendments ledger.

## Traceability confirmation

| Spec signal | Scenario | Evidence |
|---|---|---|
| US1 AC1–AC5 | a, b, f | 17/17 + 17/17 + 9/9 above |
| US2 AC1–AC3 | c, e | 9/9 + 41/41 above |
| US3 AC1–AC3 | e, f | `engine-title-rules-preset` 3/3 + roundtrip 9/9 |
| FR-001/003/004/005 | a, e | decorated-exactly-once + derivation table |
| FR-002/007 | c, e | refusal matrix + flip convergence both directions |
| FR-006 | f | strip order pinned (R6.12) |
| FR-008 | e | rule × preset matrix (orthogonality, contract §6) |
| FR-009 | a | screened decorated create input |
| FR-010/013 | d | move refresh on same issue, no orphan |
| FR-011 | a–f | every suite authored red before implementing (commits `0ea4b1c`, `9229f91`, `c437a8c`) |
| FR-012 | docs duty | `9de11ce` |
| FR-014, SC-007 | b | label exclusivity + report `desiredTitle` |
| SC-001…SC-006 | a–f | all green; full suite 2079/2079 |
