# Implementation Plan: Accepted-Create Receipts with Absence Attribution

**Branch**: `032-accepted-create-receipts` | **Date**: 2026-12-30 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/032-accepted-create-receipts/spec.md`

## Summary

Today a create accepted by the tracker leaves no durable proof: `dispatchCreateAttempt` writes `confirmed-created` (src/engine/apply.ts:1495) straight from the success response without persisting what the server returned, so tracker-side loss is after-the-fact indistinguishable from a create that was never dispatched. Feature 032 restores proof with zero new tracker write paths:

1. **Create receipt at dispatch commit.** Every create-success response is durably receipted (accepted id + key, server timestamp, local requestedAt/respondedAt, step position + attempt, target team/project, runId) BEFORE the intent may reach `confirmed-created`. A failed receipt write leaves the intent `indeterminate` in the permanent (unclassified) containment posture — "no record, no claim."
2. **Same-run targeted read-back.** After the mutation pass the run reads back exactly the receipted ids via `port.getIssue` — PRESENT / AUTHORITATIVE ABSENCE / READ FAILED from the null-vs-throw tri-state. Absence yields the evidence-paired finding `create-accepted-then-absent` (receipt half + absence attestation half); read failure yields `create-unverified` (zero blame, never loss). A loss never re-creates and never re-dispatches.
3. **Later-visibility resolution.** Before doing any work, later runs re-read receipts last seen absent, unread, or read-failed: presence appends the informational `create-delayed-visibility` and clears the case; continued absence repeats the finding with a fresh attestation.
4. **Additive surfaces.** The run report gains the optional `acceptedCreateLosses` projection (ABSENT-not-empty; schema amendment A-032-1); CI gains condition (f) `accepted-create-loss` (`fail-on-accepted-create-loss`, default true, threshold 0). No new exit code (degraded ⇒ 9), no `DegradationFinding.kind` additions, and byte-identical reports for every untouched scenario.

## Technical Context

**Language/Version**: TypeScript 5.x, ESM (`"type": "module"`), Node.js ≥ 20.0.0 (engines floor), built with `tsc`

**Primary Dependencies**: Zero runtime dependencies (Node built-ins only, per constitution); dev: TypeScript, ESLint

**Storage**: Filesystem lane state outside the repository working tree (`StateStore`, owner-only atomic writes, `canonicalJson` sorted keys); new append-only receipt rows `receipts/<intentId>.json` alongside the existing `intents/<intentId>.json` ledger — same directory root, same lifecycle posture (rows never deleted; attestations arrays only grow)

**Testing**: `npm test` (node:test runner via `scripts/run-tests.mjs`), tiers: unit / integration (injected fake `Linear_Port` via `src/tracker/testing/fake-port.ts`, zero real requests) / e2e / contract (schema conformance + additivity fixtures + frozen-surface snapshot) / security; coverage gate on the CI leg

**Target Platform**: Standalone npm package — CLI + programmatic API + worker + history server + MCP + CI action, all routing through the one engine

**Project Type**: library/cli (single published package, `src/` + `tests/`)

**Performance Goals**: Read-back ≤ 1 `getIssue` per receipt created this run; pre-apply re-read ≤ 1 `getIssue` per unresolved receipt from prior runs (bounded by surviving unresolved receipts, typically 0); CI condition (f) adds zero tracker calls (report-driven, like (d)/(e))

**Constraints**: No new exit codes; report schema additive-only (`additionalProperties: false` preserved); existing suites green **without modification**; every scenario this feature does not touch byte-identical (no `acceptedCreateLosses` key when nothing to project); creates stay never-auto-retried (constitution Resilience); `DegradationFinding.kind` enum frozen

**Scale/Scope**: `src/engine/apply.ts` (commit path + post-apply read-back + pre-apply re-read + verdict), `src/engine/report.ts` (projection + markdown), `src/domain/run-records.ts` + `src/state/receipts.ts` (new ledger), `src/state/paths.ts` (`receipts` path entry), `src/ci/*` (condition f), `specs/002-.../plan-report.schema.json`, `action.yml`, 5 docs + amendment ledger, new tests; **no `LinearPort` signature change, no new GraphQL operation** (the closed `GRAPHQL_OPERATION_NAMES` allowlist stays untouched — read-back reuses `getIssue`)

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Result | Evidence |
|---|---|---|
| I. Safety First | PASS | Read-back and pre-apply re-read use only `port.getIssue` (read-only); zero new mutation paths (FR-008/SC-007). Receipt rows land in the out-of-repo `StateStore` via the owner-only atomic primitive (`atomicWriteJson`, temp+rename, 0o600). Read-only surfaces (plan/check/inventory/MCP reads) gain zero logic and stay byte-identical. Any cause/detail text entering rows or reports passes `screenText`/the screener before propagation. |
| II. Durable Identity | PASS | Receipts key on the existing `intentId` and index by `taskUuid` — the same durable identities; the accepted issue id/key is recorded as server evidence, never minted locally. Adoption paths (gate-block :1368, reconcile :1551, pending-reconcile :1768) intentionally produce NO receipt: no create response existed, so no claim is made. |
| III. Intelligent Defaults | PASS | No new configuration, no defaults, zero organization literals. CI (f) ships default-on with threshold 0, mirroring `fail-on-contained-multi` exactly; consumers override via the existing flag/env pattern. |
| IV. Determinism & Idempotency | PASS | Receipt ids derive deterministically from `intentId` (one row per intent; a resumed run re-writes identical content idempotently). Attestations use the ledger's `seq`/`at` + `<intentId>|<runId>` idempotency discipline (C9.2/C12.5 precedent) so a replayed run observes without double-counting. Receipt rows are never deleted; arrays only grow. |
| V. One Engine, Additive Surfaces | PASS | Receipting, read-back, re-read, and verdict derivation live in the engine; CLI/API/queue/MCP pass the same `ApplyResult` through unchanged (degraded ⇒ 9 via the existing single mapping at src/cli/commands/apply.ts:87). The CI action keeps wrapping the published read-only CLI and only reads the report projection (like conditions d/e). No per-surface fork. |
| VI. Test-First (NON-NEGOTIABLE) | PASS with obligation | Reproduction-first tests against the fake port: loss → finding + exit 9 + condition (f) (red before, green after); delayed visibility across two runs; read outage → `create-unverified` + zero blame; receipt-write failure → indeterminate containment, no `confirmed-created`; interrupted-run recovery; additivity fixtures + schema conformance; frozen-surface snapshot regenerated for the new exported types. Mapped in quickstart.md. |
| Additional Constraints — Resilience | PASS | The constitution's "issue creation MUST never be automatically retried" is honored literally: 032 adds **no** retry, replay, or re-dispatch anywhere (FR-008). `getIssue` rides the existing non-create retry posture (resilience.ts, `retryClass: "non-create"`, `notFoundMeansNull: true`) — a null is evidence of absence, a throw is evidence of failed observation, never conflated (probeCarriers precedent). |
| Additional Constraints — frozen surfaces / schema | PASS (contract amendment) | `plan-report.schema.json` gains one additive optional top-level property (`acceptedCreateLosses`), same discipline as A-027/A-029-1/A-030-1; entry objects `additionalProperties: false`; dated entry in docs/contract-amendments.md; `tests/contract/snapshots/frozen-surface.json` regenerated only for new exported type names; exit-code table stays 0–9 (row 9 note extended in docs/cli.md). |
| Additional Constraints — technology stack | PASS | No new dependencies; ESM/exports/engines untouched. |

**Gate result: PASS — no violations, no Complexity Tracking entries.**

## Project Structure

### Documentation (this feature)

```text
specs/032-accepted-create-receipts/
├── plan.md              # This file (/speckit.plan command output)
├── research.md          # Phase 0 output (/speckit.plan command)
├── data-model.md        # Phase 1 output (/speckit.plan command)
├── quickstart.md        # Phase 1 output (/speckit.plan command)
├── contracts/           # Phase 1 output (/speckit.plan command)
│   ├── create-receipt-ledger.md
│   ├── receipt-readback-resolution.md
│   ├── run-report-accepted-create-losses.md
│   └── ci-condition-accepted-create-loss.md
└── tasks.md             # Phase 2 output (/speckit.tasks command - NOT created by /speckit.plan)
```

### Source Code (repository root)

```text
src/
├── domain/run-records.ts        # CreateReceipt + ReceiptAttestation record shapes (additive module growth; frozen names kept)
├── state/
│   ├── paths.ts                 # StateStorePaths gains `receipts` entry (receipts/) — additive
│   └── receipts.ts              # NEW ledger writer: writeCreateReceipt / appendAttestation / read / listUnresolved / latestOutcome
├── engine/
│   ├── apply.ts                 # commit path (receipt-before-confirmed-created + "no record, no claim"); post-apply read-back pass;
│   │                            # pre-apply unresolved-receipt re-read pass; deriveRunVerdict widens for loss entries
│   └── report.ts                # AcceptedCreateLosses projection type + assembly + `## Accepted-Create Losses` markdown section
├── ci/
│   ├── evaluate.ts              # ConditionId "f", count extraction, predicate
│   ├── settings.ts              # --fail-on-accepted-create-loss / --accepted-create-loss-threshold (+ TLS_CI_* env)
│   ├── main.ts                  # FLAG_NAMES additions
│   ├── report-input.ts          # optional acceptedCreateLosses.count read (absent ⇒ 0)
│   └── summary.ts               # COUNT_KEYS row (f)
├── ports/engine.ts              # ApplyResult/DegradationFinding UNCHANGED (verdict widening is internal)
├── tracker/                     # UNTOUCHED: no port/adapter/GraphQL changes (getIssue already notFoundMeansNull)
└── cli/exit-codes.ts            # UNTOUCHED: frozen 0–9 map

specs/002-core-domain-contracts/contracts/plan-report.schema.json   # additive `acceptedCreateLosses` (amendment A-032-1)
specs/002-core-domain-contracts/contracts/run-state.md              # receipts/ lifecycle section (amendment)
specs/013-ci-enforcement-layer/contracts/action.md                  # sixth condition + outputs posture
action.yml                                                          # inputs fail-on-accepted-create-loss / accepted-create-loss-threshold
tests/contract/snapshots/frozen-surface.json                        # regenerate for new exported types

docs/
├── cli.md                       # exit-9 row wording names accepted-then-absent; degraded-run prose
├── engine.md                    # receipts/ state-layout row + schema-amendment note (A-032-1 posture)
├── ci-enforcement.md            # condition (f) row + action-inputs rows
├── contract-amendments.md       # dated A-032-1 entry
└── agent-tools.md / history-server.md   # projection pass-through notes if surfaces echo report.json

tests/
├── unit/            # receipt ledger writers; verdict widening; ci (f) predicate/settings/summary; report projection assembly
├── integration/     # fake-port worlds: loss→finding(exit 9), delayed-visibility across runs, read outage→unverified,
│                    # receipt-write failure→indeterminate, interrupted-run recovery, multi-receipt partial batch
├── e2e/             # cli-apply-exit-codes matrix (loss lane ⇒ 9); ci-enforcement-action condition (f)
└── contract/        # report-schema conformance; tests/fixtures/reports/032-additivity/ byte-identical fixtures;
                     # ci-action-shape; frozen-surface drift
tests/fixtures/engine/worlds/    # new worlds: accepted-create-lost/, delayed-visibility/, read-outage-readback/, receipt-write-failure/
```

**Structure Decision**: Single published package, existing layout. All behavioral change concentrates in the engine create/verify flow and a new append-only receipt ledger that is a sibling of the intent ledger inside the same lane-state root. The tracker port, retry posture, exit-code map, and `DegradationFinding.kind` enum are deliberately untouched so the 025–030 honesty contract and never-retried-create invariants stay structurally intact.

## Complexity Tracking

> No violations — section unused.

## Amendment (2026-12-30) — Carrier attribution (specify block, mechanism part 5)

**Input**: the specify block was amended with a fifth mechanism part — carrier attribution:
where the dispatch gate's carrier-uniqueness check observes multiple carriers for one identity,
each stored carrier entry gains a derived `receipted` flag (matches a CURRENT-run accepted-create
receipt ⇒ this run created it, dispatch-path responsibility; no match ⇒ external/leftover row,
reported as such with identifier and observed title, never repaired, never touched). The
receipted-vs-not breakdown rides the same `acceptedCreateLosses` projection, and CI condition (f)
consumes the receipted duplicates only. This plan amendment is scoped to exactly that delta;
everything above stands unchanged except where re-amended.

**Design delta**: research R12–R14 · data-model §9 · contracts C3.7 + C4.5 · quickstart
Scenario 8 (incl. the widened exit/(f) map).

**What changes from the baseline plan**:

1. `ContainmentCarrier` gains `receipted?: boolean` — derived at observation time (carrier
   `issueId` joined against this run's receipt rows) and persisted in the multi-carrier
   containment snapshot written then; pre-amendment snapshots are the era marker (no key,
   byte-identical). Both carrier-observation points attribute: the pre-dispatch identity gate
   (`carriersFor`) and the post-dispatch carrier-search ladder (`recordMultiCarrierEvidence`).
2. `acceptedCreateLosses` gains the optional `duplicateCarriers` breakdown (counts + per-carrier
   entries with attribution); the projection's presence rule widens — a breakdown-only
   projection is legal (research R13).
3. CI condition (f) counts `acceptedCreateLosses.count + duplicateCarriers.receiptedCount`;
   unreceipted carriers are report-only environment signal (research R14).
4. Governance: schema A-032-1 surface re-amended additively at implementation; a follow-up
   `contract-amendments.md` ledger entry; retained contained-multi-carrier additivity fixtures
   regenerate as a deliberate amendment act (those runs are now touched — attribution is their
   point); every other scenario stays byte-identical.

**Constitution re-check**: all gates still pass — zero new tracker mutations (attribution is a
read-only join over durable rows; carriers are never written/repaired/touched, C3.2 frozen);
single-action, additive-surface discipline (V); hermetic fake-port validation (VI); honesty
discipline preserved (no proof ⇒ no attribution ⇒ no gating); no new exit code; the
`DegradationFinding.kind` enum stays frozen; the 030 containment vocabulary and intent-level
condition (e) are untouched.

**Complexity tracking**: still no violations — no new store, exit code, condition, or port
surface; attribution is derived data riding the existing ledger and the existing projection.

**Tasks**: the implementation-task delta is deferred to `/speckit.tasks` (T037+); `tasks.md`
remains the completed 36-task ledger for the base feature until then.
