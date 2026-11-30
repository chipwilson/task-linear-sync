# Quickstart & Validation: Default-On `<Feature_Name>:` Issue Title with Configurable Title Preset (feature 026)

**Spec**: [spec.md](./spec.md) | **Contracts**: [issue-title-preset.md](./contracts/issue-title-preset.md), [tracker-title-presentation.md](./contracts/tracker-title-presentation.md) | **Data model**: [data-model.md](./data-model.md)

## Prerequisites

- Node.js ≥ 20 (dev env v22); `npm ci` from a locked manifest.
- Hermetic: everything below runs against the injected fake `Linear_Port` — zero
  real Linear credentials or calls (constitution VI).
- Build first: `npm run build` (tests run from `build/`).

## Full gate

```bash
npm run typecheck && npm run lint && npm test
```

All tiers green and the frozen-surface drift suite quiet (the `Checkpoint` /
`PlanTaskEntry` / `ResolvedConfig` field additions change no exported NAME set —
014 precedent).

## Validation scenarios

### a) Default preset decorates creates and converges (US1, SC-001, SC-002)

Run: `node --test build/tests/integration/engine-feature-prefix-*.test.js` (worlds
per research R8) and `node --test build/tests/integration/engine-apply-creates.test.js`.

Expect: with no title configuration, creates under `.kiro/specs/auth/` carry
`auth: <task title>` exactly once; the previously-pinned raw create titles in
`engine-apply-creates` now assert the decorated form; two consecutive applies over
unchanged inputs perform zero title updates after the first.

### b) Upgrade churn fires once, labeled, and is reported (US1 AC2, FR-014, SC-007)

World: the seven existing US1 fixture worlds keep undecorated
`expected/checkpoint-seed.json` and now expect exactly one
`title-prefix-changed` + `title` channel + `desiredTitle` per affected entry, then
`no-change` on subsequent cycles; the new `feature-prefix-stable` world (decorated
seeds) expects zero title operations throughout.

Expect: no entry ever carries both `title-changed` and `title-prefix-changed`
(contract C3.1 — asserted by the extended `title-channel-consistency` guarantee);
the plan report shows the desired decorated title.

### c) Plain preset reproduces the current release (US2, SC-004)

World: `feature-prefix-plain-preset` — expectations byte-identical to the current
release's undecorated plan/checkpoint fixtures with `issueTitlePreset: "plain"`.

Expect: byte-for-byte equivalence with today's behavior; flipping plain → prefixed →
plain yields exactly one `title-prefix-changed` per affected task per flip, then
convergence (FR-007).

### d) Feature move refreshes without orphaning (Q1, FR-013)

World: `feature-prefix-move` — decorated checkpoint under `specs/auth/`, task file
present under `specs/billing/`.

Expect: exactly one update to `billing: <title>` carrying `title-prefix-changed` on
the SAME issue id (durable identity); zero title ops on the following run; matching
still resolves via the canonical attachment, not the title.

### e) Preset contract and diagnostics (FR-002, contract issue-title-preset.md)

Run: `node --test build/tests/unit/titles-preset.test.js build/tests/integration/config.test.js`.

Expect: `TitleDerivation` table across both presets × rule paths (matched/unmatched/
pass-through) incl. already-prefixed input (never doubled), empty-title guard, and
no-`Feature_Name` (never prefixed); invalid `issueTitlePreset` values refused with a
named diagnostic before any file read or port call; precedence (default → file →
programmatic) resolves.

### f) Render-back and round trip (FR-006, SC-003)

Run: `node --test build/tests/integration/titles-roundtrip.test.js`.

Expect: ten-cycle parse → derive → render → re-parse property under the DEFAULT
preset leaves repository Markdown byte-identical (no automatic prefix in files;
strip order intact); decorated checkpoint records compare equal across cycles.

## Documentation duty check (FR-012)

Same change set must contain: `docs/configuration-reference.md` new key row;
`docs/routing-and-titles.md` discipline section reworded to default-on,
preset-overridable; `docs/contract-amendments.md` entries A-026-1/2/3; `CHANGELOG.md`
Unreleased entry. Spot-check: `grep -n "issueTitlePreset" docs/*.md` hits the
reference row and the discipline section.

## Traceability

| Spec signal | Scenario |
|---|---|
| US1 AC1–AC5 | a, b, f |
| US2 AC1–AC3 | c, e |
| US3 AC1–AC3 | e, f |
| FR-001/003/004/005 | a, e |
| FR-002/007 | c, e |
| FR-006 | f |
| FR-008 | e (rule × preset matrix) |
| FR-009 | a (screened-title assertion in create inputs) |
| FR-010/013 | d |
| FR-011 | all scenarios (test-first obligation) |
| FR-012 | documentation duty check |
| FR-014, SC-007 | b |
| SC-001…SC-006 | a–f mapped above |
