# Phase 1 Data Model: Fix Apply-Path Defects (feature 025)

Additive corrections to three existing structures plus one new finding entity. No persisted-shape migrations; all unions extend with new values only. Field-level validation rules cite the FR they enforce.

## 1. CreateIntent (extends `src/domain/run-records.ts` §intent)

Durable per-task create anchor. Unchanged fields: `intentId` (sha256 of planId+taskUuid), `runId`, `taskUuid`, `targetTeamKey`, `targetProject`, `status`.

### Status FSM (amended)

```text
                    ┌──────────────────────────► confirmed-created   (carrier adopted)
                    │  (dispatch succeeded, or reconcile found 1 carrier)
 (pre-dispatch      │
  TrackerConfigError)│
 pending ───────────┼──────────────────────────► failed              [NEW] terminal, REPLAY ALLOWED
   │   (nothing dispatched — known outcome;      (no intent blocks future creates of the uuid)
   │    never reconciled, never indeterminate)
   │
   ├───────────────────────────────────────────► indeterminate       terminal, REPLAY PROHIBITED (unchanged —
   │                                               genuine post-dispatch ambiguity ONLY: reconcile found
   └───────────────────────────────────────────► reconciled          0/≥2 carriers, or prior-run pending
                                                    (outcome established by carrier lookup)  unresolvable)
```

| Transition | Permitted when | Rule |
|---|---|---|
| → `failed` | ONLY when the create call threw an error recognized by name as `TrackerConfigError` (pre-dispatch identity failure) | FR-003; MUST NOT run carrier reconcile; MUST NOT block replay (replay guard consults `pending`/`indeterminate` only); append-only — the row is never deleted |
| → `indeterminate` | ONLY post-dispatch ambiguity (crash window, ambiguous/empty response, unreconcilable prior `pending`) | FR-003/FR-009; existing FR-012 containment verbatim |
| replay guard | `indeterminate` present ⇒ skip forever; `pending` present ⇒ reconcile once; `failed` present ⇒ IGNORED (fresh attempt allowed) | FR-003 |

## 2. PlanTaskEntry — title-channel invariant (extends `src/engine/report.ts` entry shape; reasons + changedFields are existing channels)

New label vocabulary (entry `reasons`, machine-visible strings, sanitized):

| Label | Meaning |
|---|---|
| `title-deferred:frozen-unresolved-block` | title drift asserted but the cell is matrix-§4 frozen; title channel intentionally absent |
| `title-deferred:conflict-render-file` | conflict winner renders the file (overwrite-spec at plan time); issue untouched, title deferred |
| `title-deferred:conflict-skip` | conflict resolved to `skip`; issue untouched this run |

**Invariant I-T1 (FR-006)** — for every entry: `"title-changed" ∈ reasons` ⇒ `"title" ∈ changedFields` ∨ ∃ label starting `title-deferred:`. Enforced by assertion `title-channel-consistency` (`pass` with cause detail when deferred; `fail` on unlabeled disagreement — by-construction unreachable).

**Invariant I-T2 (FR-005)** — a description conflict NEVER removes the title channel from a mutable cell: `titleChanged ∧ cell-mutable ⇒ "title" ∈ changedFields`. Cell mutability set = decision ∈ {`update`, `no-change`→promoted} ∪ {`conflict` with issue-pushing action}; frozen sets = `skip-unresolved`, action `skip`, plan-time-known render-file.

## 3. DegradationFinding (new entity — carried in run report JSON + derived verdict)

| Field | Type | Notes |
|---|---|---|
| `taskUuid` | string | offending cell |
| `kind` | `"create-lost" \| "create-indeterminate" \| "channel-not-applied"` | `create-lost` = failed create (incl. pre-dispatch config failure); `create-indeterminate` = genuine containment; `channel-not-applied` = R7 |
| `field` | `"title" \| "description" \| "state" \| null` | set only for `channel-not-applied` (FR-008 per-field visibility) |
| `cause` | string | sanitized + screened; names the discriminator (e.g. `TrackerConfigError: unknown workflow state`, `prefer-newer resolved tracker-newer — conflict markers rendered`) |

**Rules**: every `OperationOutcome.status === "failed"` and every indeterminate-containment outcome yields exactly one finding; every planned channel (in `changedFields`) that neither wrote nor converged at apply time yields one `channel-not-applied` finding (already-live-equal counts as converged — no finding, no degradation). Findings are append-only per run, embedded in the run report JSON (`degradations`) and markdown ("Degradations" section).

## 4. Run verdict vocabulary (extends `ApplyResult.status`, report verdict line, CLI exit)

| Verdict | Condition | Markdown `Outcome:` | CLI exit |
|---|---|---|---|
| `refused` | gate failures (unchanged) | — (no run) | 4 / 6 (unchanged) |
| `aborted` | fail-action abort (unchanged) | `aborted` | 5 (unchanged) |
| `applied` | completed ∧ **zero** DegradationFindings ∧ no failed/indeterminate cells | `applied` | 0 |
| `degraded` [NEW] | completed ∧ ≥1 DegradationFinding | `degraded` + Degradations section | **9 `RUN_DEGRADED`** [additive table row] |

Security assertion `convergence-honesty`: `pass` ⇔ zero findings; `fail` detail = finding counts by kind (mirrors `run-abort`/`screening` assertion pattern). MCP apply tool + queue runner surface the status string unchanged (Principle V).

## 5. Create-state resolution identity precedence (tracker seam, extends `createIssueImpl`/`resolveStateIdentity`)

Input `stateType` (engine-side values today: resolved real state TYPE for lane/checked creates) resolves against the warmed discovery cache:

```text
1. exact platform state id      (unchanged, highest precedence)
2. live workflow state type      (unchanged — "completed", "started", …)
3. live workflow state NAME      [NEW fallback — configured names like "Done"]
4. none matched ⇒ TrackerConfigError (pre-dispatch; message posture unchanged)
```

Validation: pass 3 MUST NOT reorder or shadow passes 1–2 (bit-identical behavior for every pre-existing input). Engine-side (R1): checked creates never send anything but a snapshot-resolved real value; the name fallback is defense-in-depth so a config-valid completion name can never pre-dispatch-throw (FR-002).
