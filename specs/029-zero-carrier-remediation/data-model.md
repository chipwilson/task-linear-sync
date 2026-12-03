# Phase 1 Data Model: Remediation Path for Permanently-Contained Zero-Carrier Ambiguity

**Feature**: `029-zero-carrier-remediation` | **Date**: 2026-12-03
All changes are **additive-optional** on existing durable shapes (028 discipline: absent ⇒ byte-identical serialization). No field is renamed, retyped, or removed.

## 1. Extended entity: `CreateIntent` row (`src/domain/run-records.ts`)

Existing fields (025/027/028) are unchanged. 029 adds, all optional:

| Field | Type | Rules |
|-------|------|-------|
| `containment?` | `ContainmentEvidence` | Written ONLY at a zero-carrier terminal write (post-029). Presence ⇒ remediation-eligible era (research D8). Never rewritten once written. |
| `trail[]` entry kinds (new) | see §3 | Append-only entries: `release-recorded`, `release-consumed`, `uncontained`, `retry-cycle-landed`, `retry-cycle-recontained`. Existing `ReAmbiguityTrailEntry` shape unchanged. |

Validation rules:
- V1: `containment.class` is always `"zero-carrier"` (multi-carrier and search-failure terminations never gain the block — FR-010, D2).
- V2: a row with `resolution: "permanently-contained"` and NO `containment` block (any legacy era) is state-immutable exactly as today; the only permitted writes are append-only trail/audit entries (existing 028 posture).
- V3: `containment` evidence, escalation clause text, and the evidence-change decision are read-only inputs to reporting; nothing at report time re-derives or mutates them (FR-012).

## 2. New entity: `ContainmentEvidence` (the "Ambiguity Evidence" of the spec)

```text
ContainmentEvidence {
  class: "zero-carrier"
  dispatchedTitle: string          // screened title actually dispatched
  collisionTitles: string[]        // normalized title(s) observed in collision, stable-sorted
  planRef: {
    taskUuid: string               // durable task identity (never re-minted by a title edit)
    file?: string                  // source location when known at containment time
    line?: number
  }
  containedAt: string              // ISO-8601, injected clock
  containedRunId: string
}
```

- The row's existing `taskUuid` MUST equal `planRef.taskUuid` (identity is positional, unaffected by renames — spec Edge Case "Stable identity across the fix").
- `collisionTitles` is the recorded collision set used by the evidence-change comparison (§4); it is frozen history and never re-pointed.

## 3. New entities on the append-only trail

```text
ReleaseRecord {                      // operator release (spec: Operator Release)
  kind: "release-recorded"
  seq, at, idempotencyKey            // key: `${intentId}|${releasedRunTokenOrCommandId}`
  actor: string                      // sanitized operator identity (screened; never credentials)
  reason?: string                    // optional, screened, non-matching prose
}

ReleaseConsumed {                    // written by the apply that honors the release
  kind: "release-consumed"
  seq, at, idempotencyKey            // MUST pair 1:1 with a release-recorded key
  runId: string
}

UncontainmentRecord {                // the un-containment event itself
  kind: "uncontained"
  seq, at
  trigger: "evidence-change" | "operator-release"
  evidence: { currentTitle: string, collisionTitlesAtDecision: string[] }  // audit snapshot
  runId: string
}
```

- Pairing rule (FR-006 one-cycle, US4 AC3): a release is **pending** iff `release-recorded` exists with no `release-consumed` carrying the same `idempotencyKey`. One recorded release authorizes exactly one retry cycle; it never self-renews.
- Retry-cycle outcomes append `retry-cycle-landed` / `retry-cycle-recontained`; a re-containment writes a FRESH `ContainmentEvidence` snapshot as an additional trail entry (the top-level `containment` block keeps the FIRST containment; later cycles append evidence snapshots in trail entries so escalation always names the CURRENT conflicting titles — FR-005).

## 4. Derived (non-stored) entity: `UncontainmentDecision`

Pure output of `src/engine/containment.ts` (research D3), recomputed per gated apply:

```text
UncontainmentDecision {
  uncontain: boolean
  trigger?: "evidence-change" | "operator-release"   // release wins if both hold
  proof: { currentTitle, stillColliding: boolean, pendingReleaseKey? }
}
```

Truth table (property-testable, clarification Q1):

| Current plan titles | Pending release | Decision |
|---------------------|-----------------|----------|
| row title collides with ≥1 other planned task | no | remain contained (escalate) |
| row title collides with ≥1 other planned task | yes | un-contain via `operator-release` |
| row title collides with nothing (self or sibling renamed) | no | un-contain via `evidence-change` |
| row title collides with nothing | yes | un-contain via `operator-release` (release consumed anyway) |
| unrelated content edits only | no | remain contained |

Legacy rows (no `containment` block): decision is ALWAYS "remain contained" — triggers never apply (clarification Q3).

## 5. State transitions (zero-carrier, post-029 era only)

```text
permanently-contained (terminal: contained-reambiguated)
   │  trigger: evidence-change OR operator-release        (writer: uncontainCreateIntent, D4)
   ▼
re-resolvable (status: indeterminate, terminal cleared)   ← 027 posture reused
   │  ordinary 027 pipeline: probe → adopt / contain / zero→ONE guarded spawn
   ├─► landed  (reconciled-by-adoption | guarded-re-dispatch-landed)   [trail: retry-cycle-landed]
   └─► ambiguous zero-carrier again → alternate channel (≤1/row/run, Q2)
          └─► permanently-contained again with fresh evidence snapshot  [retry-cycle-recontained]
```

- Multi-carrier rows: NO outgoing transition exists (FR-010) — the D4 writer precondition makes this structural.
- Legacy-era rows: NO outgoing transition exists (Q3) — structural via absent `containment` block.
- Every arrow appends `transitions[]` audit + trail entries atomically (FR-014); rows are never deleted or rewritten beyond additive fields.

## 6. New entity: `ContainmentsProjection` (report, additive-optional)

```text
ContainmentsProjection {
  count: number
  byClass: Partial<Record<"zero-carrier" | "multi-carrier" | "search-failure", number>>
  entries: [{
    intentId, taskUuid, class,
    terminal?: "contained-reambiguated",
    conflictingTitles?: string[]      // absent for legacy rows without stored evidence
    planRef?: { file?, line? }        // join of row.planRef with the current plan when present
    remediation: ("source-title-fix" | "intent-release")[]   // legacy rows: [] + note
    reAmbiguityCount?: number
  }]
}
```

- Present iff ≥1 contained intent is observable this run (ABSENT, not empty, otherwise — 025/027 posture).
- `reconciliations.count + containments.count + landed + failed + excluded` decomposition = planned total (FR-008; contract C13.3 arithmetic).
- Existing `degradations`/`reconciliations` fields keep 025/027/028 meanings unchanged; contained rows keep their existing `create-indeterminate` degradation entries (no `kind` change) and gain additive attributes (`contained: true`, `containmentClass`).

## 7. Relationships

- `CreateIntent 1—0..1 ContainmentEvidence` (first containment; later cycles as trail snapshots)
- `CreateIntent 1—0..n ReleaseRecord/ReleaseConsumed` (key-paired)
- `CreateIntent 1—0..1 UncontainmentDecision` per run (derived, never stored except as trail audit)
- `Retry cycle = UncontainmentDecision → guarded spawn row` (`spawnedFromIntentId` lineage, 027 pattern, trigger-tagged)
- `ContainmentsProjection.entries[i] → CreateIntent` (report joins by `intentId`; zero tracker reads)
