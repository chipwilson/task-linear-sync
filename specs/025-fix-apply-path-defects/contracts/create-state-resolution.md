# Contract: Create-State Resolution & Create-Failure Taxonomy (feature 025)

Covers FR-001/FR-002/FR-003 (TLF-001). Amends behavior of two existing seams without shape changes: the engine→`Linear_Port.createIssue` call site in `runCreateFlow` (`src/engine/apply.ts`) and `createIssueImpl`/`resolveStateIdentity` (`src/tracker/operations/mutations.ts`). Intent status extension: data-model.md §1.

## C1 — Engine-side checked-create resolution

**Given** a create cell for `task.checked === true`:

1. **When** `stateMappingActive(config, teamKey)` — **Then** the engine resolves the completion state via the configured NAME (`teams[<key>].workflowStates.done`, default-table-filled per A-024-0) against the live workflow snapshot re-fetched before mutation, yielding `{ stateId, stateName, stateType }` (composition of `desiredCompletionStateName` + snapshot record lookup, same shape as `resolveLaneState`), and passes `stateType: <resolved real type>`.
2. **When** mapping is inactive — **Then** the create omits `stateType` (tracker default; a checkbox derives no state when mapping is off — C3.2 parity with the update side).
3. **When** the configured name does not resolve against the snapshot (unknown team, missing state) — **Then** the cell outcome is `failed` with a sanitized `completion mapping:` detail, **no create intent is written**, **zero port calls for this cell**, and the subtree-skip posture applies (parent did not land).
4. **Then** the literal `"done"` is NEVER passed as `stateType` by any engine code path (regression-asserted); lane-labeled creates keep passing `resolveLaneState(...).stateType` unchanged (FR-009).

## C2 — Tracker-side resolution fallback (`createIssueImpl`, `resolveStateIdentity`)

**Given** a non-empty `stateType` / `stateTypeId` input — **Then** resolution order is id → type → **name** (data-model §5), scoped to warmed discovery records; **when** all three pass miss — **Then** `TrackerConfigError` (name `TrackerConfigError`, thrown BEFORE dispatch, message names the input and team only — sanitized posture).

- For every input that resolved under pre-025 rules (id or type hit), the resolved state id and dispatched payload are **bit-identical** (name pass runs only after misses).
- A configured completion-state NAME that exists in the team's live workflow MUST resolve (never a pre-dispatch throw) — FR-002.

## C3 — Create-failure taxonomy in `runCreateFlow` (catch classification)

| Thrown value | Classification | Intent terminal status | Reconcile? | Cell outcome | Replay later? |
|---|---|---|---|---|---|
| error with `name === "TrackerConfigError"` (identity pre-dispatch failure: unknown team/project/state) | **known nothing-dispatched failure** | `failed` [new] | **NO** | `failed`, detail names the config failure | **YES** (guard ignores `failed`) |
| network/5xx/429 during `issueCreate`; response with neither issue nor userError | genuine crash window | `indeterminate` if reconcile ≠ 1 carrier | YES (once, canonical URL) | adopt → `applied`, else `failed` + indeterminate containment | NO (indeterminate) |
| `graphql` userError (dispatched, deterministically rejected) | dispatched rejection | unchanged posture (reconcile path as today) | YES | as today | as today (out of scope) |

- Matching is by stable error **name** (cross-module-graph convention; engine does not import tracker classes).
- Exactly-one-attempt holds for every class (FR-012; `retryClass: "never"` unchanged).
- The pre-dispatch class MUST NOT produce a `pending` leftover: intent transitions `pending → failed` synchronously in the catch, so a future run never reconciles it into `indeterminate`.
- Any run containing ≥1 create cell of status `failed` or indeterminate containment is `degraded` (contracts/run-verdict-and-exit.md).

## Verification hooks

- Unit: resolution-order table (id/type/name/miss × create/update seam), incl. the fleet signature `{type: "completed", name: "Done"}` and a state literally named `"backlog"` (precedence non-regression).
- Integration (fake port): checked bootstrap 13+1 lands 14 with zero indeterminate (acceptance a); TrackerConfigError catch ⇒ intent `failed`, zero reconcile queries, next run re-attempts and lands; genuine crash window keeps indeterminate posture byte-identical.
- Contract: fake-vs-real parity of C2 resolution order.
