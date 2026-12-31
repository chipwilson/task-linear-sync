# Contract: Derived-Completion State Operations (feature 034, incl. the 2026-12-31 status-line amendments 1–3)

Covers FR-004–FR-007, FR-012, FR-013, FR-015–FR-023 (spec §Requirements). Owner: 008 engine
(`src/engine/completion.ts` helper + the existing consumption seams in `classify.ts`, `build.ts`,
`apply.ts`). Amends NO machinery: the completion→workflow-state resolution (008 §6/R7), the 024
name→live-snapshot→id path, the 025 checked-create resolution, the 023 lane path, the gate chain,
journaling, and rollback all stay byte-identical. What widens: the completion INPUT becomes a
**resolved target STATE NAME** chosen through the per-team, fully configurable six-class status
mapping (Amendment 3, data-model.md §1/§4), resolved through the SAME configured-name →
live-snapshot → state-id path as today.

## C1 — Single reading seam (configurable resolution)

1. `resolveCompletionTarget(task, team)` — exported from `src/engine/completion.ts`, the ONLY place
   the additive Task fields (completion-derivation.md C4.1) are read outside parsing. It returns
   `{ stateName: string; statusClass?: StatusClass; signal: "status" | "marker" | "criteria" | "checkbox" }`:
   - **status line** (`task.statusValue` present): consult the team's `statusMapping.words`
     (normalized-value key; user entries SHADOW defaults, FR-020) → class or bare state name; else
     `statusDefaultClass`; else UNRECOGNIZED — fall through to the content mechanisms below AND mark
     the cell `status-line-unrecognized` (C4.4; FR-017). A recognized entry yields the state name
     from `statusMapping.states[class]` (or the bare name).
   - **no status line / unrecognized**: own checkbox (`checked === true` ⇒ done class) or heading
     content signals (marker/criteria ⇒ done class); target = the done-class state, else the
     backlog-class state (the two-class model, unchanged for these tasks).
   - Boolean shorthand `effectiveCompletion(task, team) = statusClass === "done"` kept for the
     checkpoint `checked` write and journal wording.
   **Adapter independence (FR-024):** `Task.frameworkId` is NOT an input — resolution is a function
   of (recorded facts, team configuration) only, so every supported adapter resolves identically
   (research R13).
2. Class → configured name (`statusMapping.states`, FR-019): defaults align `done`/`todo`/`backlog`/
   `started` to the existing `teams[<key>].workflowStates` identity fields (single source of truth —
   no duplicate identities) and add platform defaults `review` → "In Review", `canceled` →
   "Canceled" (research R12). Overrides name any workflow state; every name resolves against the
   live snapshot exactly like the checkbox path.
3. Every existing `task.checked`-reading seam switches to `resolveCompletionTarget`, each keeping its
   own error posture: `classifyTask` drift (`classify.ts:269`), plan completion mapping
   (`build.ts:455-478`), create-state resolution (`apply.ts:1862` `resolveCreateStateType`),
   skip/live re-checks (`apply.ts:3027`, `:3490`), checkpoint advance write (`apply.ts:3542`),
   journal wording (`apply.ts:3248`). No new seam, no bypass.
4. Checklist tasks WITHOUT a status line and all document tasks resolve exactly as today (two-class,
   no config lookups beyond the done/backlog identities); a checklist task WITH a recognized status
   line is the one deliberate behavior change on the checklist kind (FR-015–FR-016b) — fleet
   baselines byte-stable (SC-005).

## C2 — Update side: drift, recovery, six-way moves, config convergence

1. **Given** a matched cell whose resolved `stateName` ≠ the checkpoint's last-synced target state
   (C3 checkpoint read below), no description conflict, and active state mapping — **When** the plan
   builds — **Then** `decision: "update"`, `changedFields` includes `"state"`, the state NAME
   resolves through the live snapshot exactly as the checkbox path (labels
   `completion:state-name:*` / `completion:state-id:*`), and the cell carries
   `completion-derived:status|marker|criteria` (FR-013) plus `status-class:<class>` when status-driven
   (data-model.md §5).
2. **Every pair of the six mapped states is a legal move in both directions** (FR-017a): author
   class changes (`To Do → In Progress` without completing; `✅ Complete → 🔄 In Progress`;
   `In Progress → Cancelled`) AND configuration changes (a class retargeted between applies,
   US4-8/FR-017a) both surface as desired-name ≠ checkpoint-name and move on the next apply. Equal
   names ⇒ `no-change` (SC-004; stable status under stable config ⇒ zero cells, no flip-flop).
3. Validation failures keep the existing posture for EVERY class and every bare-name word entry:
   unknown team / blank-null configured name / name-missing-from-snapshot ⇒
   `validation:completion-state` + sanitized `reason:` + `decision: "conflict"` + FAIL security
   assertion — never a silent fallback to another state (FR-004/FR-022); other tasks' cells are
   unaffected (US4-6).
4. Title drift is orthogonal and simultaneous: when a state move fires together with a marker-free
   title change, ONE cell carries `["title", "state"]` — the 025 channel-bound lesson (US2-2).
5. Mapping inactive (`stateMappingEnabled: false` or per-team) ⇒ `state-mapping-disabled` label,
   zero state semantics for ALL classes and custom mappings (FR-023), cell otherwise byte-identical
   to the checkbox-disabled posture (024 contract C3.2). History-event kind stays
   `"checkbox-changed"` (research R7); journal wording names the state/class and derivation
   (data-model §5).

## C3 — Checkpoint target (truth of the last-synced placement)

1. Additive `Checkpoint.completionState?: <resolved workflow-state NAME>` (A-034-0): written
   alongside `checked` (boolean = done class) whenever the task carries any completion/status fact.
   **Why the NAME, not a class enum:** configuration changes (a class retargeted to a different
   state) must also converge (FR-017a) — a stored class would read "unchanged" after retargeting and
   strand issues on the old state; a stored resolved name makes both author edits and operator
   reconfiguration drift-detectable. It also survives tracker-side state renames via the same
   snapshot resolution as config.
2. **Legacy read (no migration):** `Checkpoint.completionState ?? (Checkpoint.checked === true ?
   currentDoneName : currentBacklogName)` (names resolved through CURRENT configuration — a team
   that only reconfigures still converges old records).
3. Drift rule (classify): desired resolved name ≠ legacy-read target ⇒ completion channel fires
   (taxonomy `checkbox-changed` retained).

## C4 — Create side, gates, determinism, and honesty

1. **Given** a create cell whose resolved target name differs from the routed team's backlog-class
   name (mapping active, no lane label — 023 precedence preserved) — **When**
   `runCreateFlow`/guarded re-dispatch resolves state through `resolveCreateStateType` — **Then**
   the target resolves via `resolveCompletionState(...).stateType` — the snapshot-resolved REAL state
   type (025/027 path), never a literal, never backlog-then-move (FR-005; every class, every custom
   state name).
2. Target equals the backlog-class name ⇒ unchanged create posture; mapping inactive ⇒ omit
   `stateType` with the `state-mapping-disabled` label — checkbox-parity.
3. Resolution failure keeps the 025 taxonomy verbatim for any target: sanitized failure detail,
   **no intent written**, zero port calls for the cell, subtree-skip, `degraded` verdict (no silent
   loss).
4. Report/plan labels: derived cells carry `completion-derived:*` (FR-013, never silent);
   status-driven cells add `status-class:<class>`; a status line unrecognized in BOTH vocabularies
   rides its task's plan row with `status-line-unrecognized` (FR-017) even when the cell is
   otherwise a no-change — observability without any status decision of its own; a value recognized
   through CONFIG carries no unrecognized label (US4-3).
5. Every C2/C4 mutation passes the unchanged gate chain (apply flag + confirmation key,
   low-confidence acceptance, fresh plan reference with content/HEAD guards, advisory lock,
   screener on all propagated text, journaled apply with rollback). Read-only surfaces mutate zero
   issues and gain only labels. Plan stability guards are unaffected (targets derive from
   already-hashed file bytes + hashed configuration).

## Verification hooks

- Unit: `resolveCompletionTarget` matrix — checkbox true/false/undefined × heading marker/criteria/
  none × every default class value × config word shadowing (`Blocked` → team "On Hold") × config
  word → class × config word → bare state name (`Deployed` → "Released") × miss-in-both ⇒ fall
  through + unrecognized mark; class→state defaults incl. per-team overrides and partial config;
  legacy checkpoint read (`completionState` absent ⇒ `checked`-derived through current config);
  disabled-mapping label parity.
- Integration (fake port, zero real calls): bootstrap marker fixture ⇒ created issues already Done
  (US1-1/2, C4.1); a done-class status line with unchecked criteria creates Done (US1-7); a
  started-class line with a CHECKED own box creates in the started state; review/todo/backlog/
  canceled-class lines each create in their mapped state over contradicting signals (US1-8/9/10); stranded
  Backlog + checkpoint-false fixture ⇒ state move in one apply (US1-4); re-open and ALL six-way
  target pairs between applies via checkpoint-name drift (US1-12); own-checkbox fixture without
  status line byte-identical pre/post (US1-6, SC-005); **custom-workflow team with six renamed
  states + custom vocabulary ⇒ every task lands in the configured state, `Deployed` recognized with
  no unrecognized label (US4-1/2/3); missing configured state ⇒ conflict + FAIL assertion, other
  tasks unaffected (US4-6/C2.3); per-team isolation (US4-7); retarget a class between applies ⇒
  previously placed tasks move, then converge (US4-8)**; **adapter-consistency matrix (FR-024/
  SC-008): the same status-lines fixture detected under all seven `FrameworkId` profiles produces
  identical derived facts, labels, and dispatched operations under BOTH default and custom
  configuration — structural-container adapters included — and no adapter's document tasks consult
  the status mapping (US4-9/10)**; mapping-off ⇒ zero state mutations
  (US3-3/FR-023).
- Integration: state move + rename in one cell — assert both dispatched (C2.4).
- Contract: fake-vs-real `Linear_Port` parity unchanged (no port shape change — assert no delta).
