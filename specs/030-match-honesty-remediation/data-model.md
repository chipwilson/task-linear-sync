# Phase 1 Data Model: Match-Honesty and Remediation Coverage for the Remaining Containment Classes

**Feature**: `030-match-honesty-remediation` | **Date**: 2026-12-04
All durable-shape changes are **additive-optional** on the 0.13.0 forms (028/029 discipline: absent ⇒ byte-identical serialization). No field is renamed, retyped, or removed. The matching-pipeline changes (D2/D3) add NO stored state — they are pure decision changes.

## 1. Extended entity: `CreateIntent` row (`src/domain/run-records.ts`)

Existing fields (025/027/028/029) unchanged. 030 adds, all optional:

| Field | Type | Rules |
|-------|------|-------|
| `containment?` (extension) | `ContainmentEvidence` | The class union gains `"multi-carrier"`; the new `carriers` member is written ONLY by the multi-carrier terminal write and its re-containment snapshots. Zero-carrier rows never gain `carriers`. |
| `trail[]` entry kinds (new) | see §3 | `reclassified-zero-carrier` (append-only). All 029 kinds (`release-recorded`, `release-consumed`, `uncontained`, `retry-cycle-landed`, `retry-cycle-recontained`) are REUSED unchanged, now also for multi-carrier rows. |

Validation rules:
- **V1 (amended)**: `containment.class ∈ { "zero-carrier", "multi-carrier" }`. `carriers` present ⇔ `class === "multi-carrier"` on that snapshot (non-empty, stable-sorted by `issueKey`). Search-failure terminations never gain the block.
- **V2 (extended)**: a row whose NEWEST snapshot has `class: "multi-carrier"` with NO `carriers[]` (any pre-030 record) is state-immutable exactly as today — escalation + contained accounting only; the ONLY permitted writes remain append-only trail/audit entries.
- **V3**: `containment` stays first-containment history — never re-pointed; escalation and eligibility read the NEWEST snapshot (`newestSnapshot`), matching 029 FR-005 discipline.
- **V4**: `trail` arrays only grow; `reclassified-zero-carrier` is legal only as a trail append produced by an authorized retry cycle; row `ambiguityClass`/`resolution`/`terminal` are NOT rewritten by the transition (class of record lives in the newest snapshot).

## 2. Extended entity: `ContainmentEvidence` (`src/domain/run-records.ts` L181–197)

```text
ContainmentEvidence {
  class: "zero-carrier" | "multi-carrier"     // union widened (030)
  dispatchedTitle: string
  collisionTitles: string[]                   // zero-carrier collision set (029)
  carriers?: [{ issueId?: string,             // competing carrier set (030, multi-carrier only)
                issueKey: string,
                title: string }]              // stable-sorted by issueKey
  planRef: { taskUuid, file?, line? }
  containedAt: string
  containedRunId: string
}
```

- Written at the multi-carrier leg of `dispatchCreateAttempt` (`src/engine/apply.ts` L1252–1402) from the SAME observed candidate set that produced the count — the containment moment is the only time the full set exists (D5).
- The row's `taskUuid` equals `planRef.taskUuid` (positional identity, rename-stable — unchanged from 029).
- Pre-030 multi-carrier rows: block absent entirely (count lived in sanitized prose; prose stays non-machine, D5).

## 3. New trail entity: `ReclassifiedZeroCarrierTrailEntry`

```text
ReclassifiedZeroCarrier {                  // clarification Q2 (2026-12-04)
  kind: "reclassified-zero-carrier"
  seq, at, runId
  idempotencyKey: `${intentId}|${runId}`   // replay-safe
  evidence: {                              // fresh zero-carrier snapshot
    absentCarrierKeys: string[]            // the recorded carriers proven absent
    collisionTitles: string[]              // titles as they became un-carriered
    currentTitle: string
  }
}
```

- Produced ONLY by the D7 resolution-only pipeline when every recorded competing carrier is proven absent; the cycle that appends it performs ZERO create dispatches.
- From then on `newestSnapshot().class === "zero-carrier"` ⇒ feature 029's escalation, accounting, and two exits govern the row; the C12.2.2 writer precondition and the `intent-release` class check evaluate the NEWEST snapshot's class.

## 4. Derived (non-stored) entity: `UncontainmentDecision` — multi-carrier truth table (D6)

Recomputed per gated apply; zero tracker access; release wins when both hold (release consumed either way).

| Current derived title vs newest snapshot | Pending release | Decision |
|------------------------------------------|-----------------|----------|
| matches ≥1 recorded `carriers[].title` | no | remain contained (escalate; both carriers named) |
| matches ≥1 recorded carrier title | yes | un-contain via `operator-release` → D7 non-creating retry |
| matches NO recorded carrier title (row's task renamed) | no | un-contain via `evidence-change` → D7 non-creating retry |
| matches no recorded carrier title | yes | un-contain via `operator-release` (consumed anyway) |
| sibling-only rename (row title unchanged) | no | remain contained (carriers still compete for this row) |
| newest snapshot has no `carriers[]` (legacy) | any | remain contained — ALWAYS (V2, D10) |

Zero-carrier rows keep the 029 truth table verbatim.

## 5. State transitions (multi-carrier; remediation-eligible rows = newest snapshot stores `carriers[]`)

```text
permanently-contained (multi-carrier, terminal: contained-reambiguated, structured carriers)
   │  trigger: evidence-change OR operator-release     (writer: uncontainCreateIntent, C12-amended)
   ▼
re-resolvable (status: indeterminate, terminal cleared)   ← 027 posture reused; PIPELINE DIFFERS (D7)
   │  resolution-only retry: re-run carrier resolution, NEVER dispatch
   ├─► exactly one carrier  → adopt & land (carrier-adopted)              [trail: retry-cycle-landed]
   ├─► still multiple       → permanently-contained again, fresh snapshot [trail: retry-cycle-recontained]
   └─► all proven absent    → permanently-contained, class := zero-carrier [trail: reclassified-zero-carrier]
                                 │  029 machinery now governs (two exits, newest-snapshot class)
                                 └─► later un-containment → 029 pipeline (guarded create possible ONLY
                                     under 029's absence-proof rules with a FRESH trigger)
```

- Legacy multi-carrier rows (no `carriers[]`): NO outgoing transition — structural via V2 (mirrors 029's absent-block rule).
- Multi-carrier retry NEVER reaches any dispatch leg (D7 pipeline owns no create call); zero-carrier transition cycles create nothing either (D8).
- Zero-carrier transitions stay exactly as 029 §5; every arrow above appends `transitions[]` audit + trail entries atomically (FR-014).

## 6. Matching-side derived facts (pure, never stored) — Defect 1 (D2/D3)

```text
FeatureIdentity (derived per side at score time) {
  task:      task.featureName                                   // from the plan (026 preset source)
  candidate: candidate.featureName                              // durable metadata (projection.ts L47–86)
             ?? parseFeatureDecoration(candidate.title, preset) // exact decoration grammar, prefixed presets
             ?? undefined                                       // unknown (plain preset, undecorated title)
}
gate: both defined AND different  → suppress title-exact ⊕ title-contained ⊕ title-fuzzy (title channel only)
      either unknown              → title channel behaves as today (no invented identity, no heuristic)
anchor: durable-uuid match + feature disagreement → pair KEPT; title WRITE suppressed (classify.ts);
        loud degradation finding with additive attrs { featureIdentityMismatch, expected, actual }; kind enum unchanged
```

- `normalizeTitle` byte-unchanged; the gate composes before the title-credit block in `scorePair`.
- The `plain` preset yields `undefined` on both sides ⇒ gate inert — the escape hatch is structural.
- Unmatched look-alikes need no new vocabulary: they surface through the existing `unmapped`/stale projections (`src/domain/plan.ts` `unmappedIssues`, report `unmapped`).

## 7. Extended projection: `ContainmentsProjection` (`src/engine/report.ts`, additive-optional)

```text
ContainmentEntry (extended) {
  intentId, taskUuid, class,
  terminal?, planRef?, reAmbiguityCount?,       // 029 fields unchanged
  conflictingTitles?: string[]                   // zero-carrier (029)
  carriers?: [{ issueKey, title }]               // 030: multi-carrier competing set (newest snapshot)
  remediation: ("source-title-fix" | "intent-release")[]
                 // evidence-bearing multi-carrier rows: BOTH paths (were none pre-030)
  note?: "legacy-contained"                      // evidence-less rows (any class): frozen, no paths
}
```

- `byClass` already covers `multi-carrier` (029); entries now carry remediation detail. Present iff ≥1 contained row; ABSENT (not empty) otherwise — byte-identity for converged runs (FR-013/SC-006).
- Decomposition arithmetic (029 C13.3.1) unchanged; CI gains additive condition (e) `contained-multi-carrier` (d keeps its exact zero-carrier scope) — see contract C18.

## 8. Relationships

- `CreateIntent 1—0..1 ContainmentEvidence` (first containment; later cycles/reclassifications as trail snapshots, newest wins)
- `CreateIntent 1—0..n ReleaseRecord/ReleaseConsumed` (key-paired — 029 machinery REUSED for multi-carrier)
- `CreateIntent 1—0..1 UncontainmentDecision` per run (derived; stored only as trail audit)
- `Multi-carrier retry cycle = UncontainmentDecision → resolution-only pipeline` (NO spawn row: there is no dispatch; lineage via trail `runId` + `idempotencyKey`)
- `ContainmentsProjection.entries[i] → CreateIntent` (report joins by `intentId`; zero tracker reads)
- `FeatureIdentity(task/candidate)` — transient inputs to the scorePair title-channel gate; never persisted, never hashed into plan stability keys.
