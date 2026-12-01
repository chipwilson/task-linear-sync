# Quickstart: Validating Feature 027 — Reconcile Indeterminate Creates

Validation guide only; field/state detail lives in
[data-model.md](./data-model.md) and the [contracts/](./contracts/) set.

## Prerequisites

- Node.js ≥ 20 (CI rehearses 20.x and 24.x legs).
- `npm ci` at the repo root. All scenarios below are hermetic: they drive
  the injected fake `Linear_Port` via the engine test harness
  (`tests/helpers/engine-harness.ts`) — zero real tracker requests, zero
  credentials.
- Fixture base: `tests/fixtures/engine/worlds/indeterminate-create/`
  (probe task + child + healthy task; scripted post-dispatch create
  failure; carriers seeded via world `attachments`; probe failures via a
  scripted failure on `findIssuesByAttachmentUrl`).

## Full gate

```bash
npm run lint && npm run typecheck && npm run build && npm test
```

Merge-blocking: any failure or coverage below threshold fails the run.

## Validation scenarios

| # | Scenario (spec ref) | Run | Expected |
|---|---|---|---|
| V1 | **US1 adoption** — apply 1: create ambiguous + probe 0 → intent `indeterminate`/`zero-carrier`/`re-resolvable`, exit 9, Degradations entry. Seed one carrier at the canonical URL. Apply 2 | `npm test` (integration suite `reconcile-indeterminate-*.test.ts`) | Apply 2: intent `reconciled`/`reconciled-by-adoption`; child proceeds **same run**; exit **0**; NO Degradations section; report has `reconciliations.entries[0].mode === "carrier-adopted"`; request log: zero `issueCreate` for the probe in run 2; exactly one issue for the task in the WHOLE history (SC-001) |
| V2 | **US2 guarded re-dispatch lands** — every probe zero | idem | Apply 2: ledger shows `guarded-re-dispatch-granted` (both zero stamps) + spawned intent + ONE `issueCreate` request, immediately preceded (same run) by two zero-carrier observations; lane converges, exit 0; `mode === "guarded-re-dispatch-landed"` |
| V3 | **US2 ambiguous re-dispatch** — re-dispatch also ends ambiguous | idem | Spawned row terminal `indeterminate`/`permanently-contained`; apply 3 issues ZERO create requests for the chain; Degradations entry + exit 9 every later run (FR-007) |
| V4 | **US2 definite failure** — re-dispatch throws a `TrackerConfigError`-shaped nothing-dispatched error | idem | Spawned row `failed`; a later run re-attempts as a fresh create (known-failure posture); no permanent containment on the spawned row (US2 AC4) |
| V5 | **US3 multi-carrier containment (non-regression)** — probe ≥2 at record time and later | idem + untouched 025 suites | Terminal containment every run; two zero-carrier… never; re-dispatch requests: zero; the feature-025 two-carrier cell stays green unmodified |
| V6 | **US4 search-failure classification** — probe FAILS at record time | idem | Ledger class `search-failure` + class-honest cause (never "no carrier reconciled"); later success re-classifies: 1→adopt, 0→V2 path, ≥2→contain; probe keeps failing → degraded forever, eligibility never consumed, never hardens to multi-carrier terminal |
| V7 | **Guard race** — re-resolution 0, re-check 1 | idem | No dispatch; carrier adopted (and ≥2 variant: contained) |
| V8 | **Interruption during guarded re-dispatch** — crash after dispatch, before record | idem | Spawned row `pending`; next run's crashed-pending reconcile: carrier → adopt; zero → terminal containment (attempt spent; never a second re-dispatch) |
| V9 | **Legacy rows** — hand-write a 0.9.0-shaped `indeterminate` row (no class) | idem | Every later run: 0.9.0 skip posture byte-identical — `skipped` cell, zero probes for the row, run outcome and exit code unchanged from 0.9.0 (research R5 premise correction; FR-002) |
| V10 | **Cost bound** — 9-indeterminate fixture lane | idem | `requests()` per intent ≤ 2 `findIssuesByAttachmentUrl` + ≤ 1 re-dispatch; no scan-style calls (SC-005) |
| V11 | **Read-only posture** — run `plan`/`check` against a lane with re-resolvable indeterminates | `node dist/cli/main.js plan …` / `check …` in e2e | Zero mutations, zero intent writes, no `reconciliations` field; outputs byte-identical to 0.9.0 |
| V12 | **Byte-identity** — converged steady state & no-indeterminate lanes | e2e snapshot | Report bytes + exit codes identical to 0.9.0; `reconciliations` ABSENT (not empty) |
| V13 | **Schema contract** — healed run report | `npm run test:contract` | validates against the amended `plan-report.schema.json`; frozen-surface drift green (or deliberately amended + logged) |
| V14 | **Subtree monotonicity** — three consecutive applies over unchanged input | property test | After the healing run: no task oscillates skipped↔planned; exits stable (0 when healed, 9 while contained) |

## Non-regression focus (FR-015 / SC-004)

The feature-025 fleet-signature suites must pass **unmodified**, except the
two documented re-pins in `tests/integration/engine-apply-creates.test.ts`
cell 2 (resume replay-prohibition → US2 posture; see research R7 — the
exact assertions feature 027 intentionally supersedes, re-pinned in the
T009 precedent style). Everything else — degraded reporting, exit 9,
honest counters, two-carrier containment, pre-dispatch classification,
exit-code table, frozen schema conformance — stays green as-is. The
red-first obligation: V1–V6 must be shown RED against the pre-change tree
(commit-tagged baseline before the implementation commit) and GREEN after.

## Release validation (v0.11.0)

```bash
node scripts/release.mjs --dry-run      # full gate rehearsal, credential-free
```

CI runs this on the PR (`release-dry-run` job). The release itself: tag
`v0.11.0` at the merged main HEAD (`package.json.version === 0.11.0`), then
the Release workflow with `tag=v0.11.0` (see docs/release-process.md).
