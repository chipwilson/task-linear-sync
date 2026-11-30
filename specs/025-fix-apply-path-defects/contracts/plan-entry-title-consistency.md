# Contract: Plan-Entry Title-Channel Consistency (feature 025)

Covers FR-005/FR-006 (TLF-002 plan side). Amends `buildEntry` behavior (`src/engine/build.ts`): the title channel is evaluated after branch selection, next to the existing lane-state block, and every entry satisfies invariant I-T1/I-T2 (data-model §2). Entry shape is unchanged — `reasons` and `changedFields` are existing channels; new `title-deferred:*` labels and the `title-channel-consistency` assertion ride them.

## C1 — Title channel evaluation rule (post-branch pass)

**Given** a matched entry where `classifyTask` reported `titleChanged === true` (reasons contain `title-changed`):

| Branch outcome (post-branch decision) | `changedFields` gains | Notes |
|---|---|---|
| drift path, `update` or `no-change` | `"title"` (promote `no-change → update` when mutating) | unchanged from today's drift-branch push; the post-branch pass subsumes and dedups it |
| conflict path, action pushes to the issue (winner spec-side, `resolved.effect !== "render-file"`, action ≠ `skip`) | `"title"` **alongside `"description"`** | THE FIX — a conflict freezes description semantics only; both channels ride one `updateIssue` patch |
| conflict path, action `skip` | label `title-deferred:conflict-skip` | issue untouched this run — deferred, never silent |
| conflict path, plan-time render-file action (`overwrite-spec`) | label `title-deferred:conflict-render-file` | marker block rendered; title deferred to the post-resolution plan |
| `skip-unresolved` (matrix §4 frozen block) | label `title-deferred:frozen-unresolved-block` | freeze semantics preserved verbatim (FR-009) |

- Creates (`decision: "create"`) are outside the rule — a created issue carries the derived title directly; `title-changed` cannot co-occur with `create`.
- Unmatched/frozen cells gain no `title` entry — the R7 apply-side bound (`changedFields.includes("title")`, `apply.ts` ~1200) keeps enforcing mutability; this contract only makes the assertion honest at plan time.

## C2 — Self-consistency assertion (FR-006)

Every plan run evaluates, per entry: `"title-changed" ∈ reasons ⇒ "title" ∈ changedFields ∨ ∃ label "title-deferred:*"`.

- Satisfied via changedFields ⇒ no entry-level artifact required.
- Satisfied via deferral label ⇒ security-assertion entry `{ guarantee: "title-channel-consistency", status: "pass", detail: "title drift deferred for N cell(s): <causes>" }` (aggregate, once per plan, only when N ≥ 1).
- Violated (unlabeled disagreement — the fleet's 473-row class) ⇒ `{ status: "fail", detail: "N cell(s) assert title drift without a title channel or deferral label" }` — by construction unreachable; guards future branch edits. Mirrors the `completion-state-validation` / `lane-state-validation` assertion pattern.

## C3 — Apply-side consumption (unchanged bound, new honesty)

- `runUpdateFlow` continues to build patches strictly from `changedFields` (R7 bound — untouched).
- A conflict-push cell with `title` planned now writes the title in the same patch (no extra op; journal before/after snapshots already cover `title` per-field).
- When an apply-time winner resolution (prefer-newer ⇒ tracker-newer, `apply.ts` ~1181–1188) early-returns to render-file while `"title"` was planned, the plan could not have known ⇒ this is NOT a plan-consistency violation but IS a `channel-not-applied:title` degradation finding (contracts/run-verdict-and-exit.md C2) — "planned, not applied" visible, next plan carries the title normally (deferral is one round).

## Verification hooks

- Unit title-channel matrix over {drift, conflict-push, conflict-skip, conflict-render-file, skip-unresolved} × {titleChanged, not}: asserts changedFields membership / deferral labels / assertion statuses; pins the 473-row class to zero unlabeled disagreements.
- Integration (fake port): re-keyed adjacent-pair reorder (fleet signature `efcfcc6a+d5c1bcd0`-shaped): round 1 plan carries title+description on the conflict-push cells; report shows a title mutation; ≤ 2 rounds to zero-diff (acceptance b).
- Unit: prefer-newer tracker-newer cell ⇒ `channel-not-applied:title` finding + degraded verdict (not a plan-consistency fail).
