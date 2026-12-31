# Phase 1 Data Model: Fix Done-Status Derivation & Checkmark-Free Titles (incl. the 2026-12-31 status-line amendments 1–3)

Feature 034 · 2026-12-31. Extends (never redefines) `specs/002-core-domain-contracts/data-model.md` §1–2 and §6,
020's folding model, 023's lane authority, and 024's state-mapping resolution. Contracts:
[`contracts/completion-derivation.md`](./contracts/completion-derivation.md),
[`contracts/title-marker-presentation.md`](./contracts/title-marker-presentation.md), [`contracts/derived-completion-state-ops.md`](./contracts/derived-completion-state-ops.md).

## 1. Status Class, Vocabulary, and Resolved Target (the Amendment-3 model)

A recognized status line selects a **status class**; a per-team, fully **configurable mapping**
turns the class (or a directly-named word entry) into a **target workflow-state NAME**, resolved
against the live workflow like every other configured state name. Non-status tasks keep the
two-class model (`done`/`backlog`).

```text
StatusClass = "done" | "started" | "review" | "todo" | "backlog" | "canceled"
```

Default vocabulary (parsing data; overridable by config) and default class → state targets
(engine/config; overridable per team — Amendment 3's table):

| Class | Default recognized values (normalized) | Default target state | Target source |
|---|---|---|---|
| `done` | `✅` in value, complete, completed, done | **Done** | existing `workflowStates.done` identity |
| `started` | in progress, in-progress, wip, blocked | **In Progress** | existing `workflowStates.inProgress` identity |
| `review` | in review, review, under review | **In Review** | new class default (configurable) |
| `todo` | todo, to do | **To Do** | existing `workflowStates.todo` identity |
| `backlog` | pending, not started, backlog | **Backlog** | existing `workflowStates.backlog` identity |
| `canceled` | cancelled, canceled, failed | **Canceled** | new class default (configurable) |

**Configuration (per team — FR-019/FR-020, deep-merged over platform defaults):**

```yaml
teams:
  <teamKey>:
    statusMapping:
      states:                       # class → ANY workflow-state name the team defines
        started: Actives            # overrides the In Progress identity for this class
        canceled: Won't Do
      words:                        # vocabulary: value → class OR value → bare state name
        under review: review        # add a framework word to a class
        blocked: On Hold            # shadow the default class with the team's own state
        deployed: Released          # recognize a value the built-ins never classify
```

Resolution order (contracts/derived-completion-state-ops.md C1.1): config `words` entry (shadows
defaults) → default vocabulary class → **unrecognized** (fall through + visible
`status-line-unrecognized` label, FR-017). Class → `statusMapping.states[class]` → default
(single-source rule: `done`/`started`/`todo`/`backlog` default to the existing `workflowStates`
identities — no duplicate identities; `review`/`canceled` default to the literal platform names).
Every named state is validated against the live snapshot at plan time; unresolvable ⇒ conflict
posture, never a silent fallback (FR-022).

**Derived reading seam (engine-only):**

```text
resolveCompletionTarget(task, team) =
  { stateName, statusClass?, signal: "status" | "marker" | "criteria" | "checkbox" }
  status line recognized (config vocab → default vocab) ⇒ class/direct name ⇒ stateName
  else (no status line, or unrecognized):
       checked === true || marker || criteria ⇒ done-class state (signal names it)
       otherwise ⇒ backlog-class state
effectiveCompletion(task, team) = statusClass-or-signal resolves to the done class  # boolean
```

Parsing never reads this configuration (purity + framework neutrality — completion-derivation.md
C4.3); it records the normalized value and default class. One engine seam resolves; no surface reads
the fields directly (Principle V).

## 2. Task (amendment A-034-0 — additive optional fields)

```ts
// src/domain/task.ts — appended to the frozen Task shape
/**
 * 034 A-034-0: the content-derived completion signal (done-direction). Present iff a marker/criteria
 * signal of contracts/completion-derivation.md (C1/C2) fired; heading kind only. Excluded from the
 * Stable_UUID seed (mutable content). Document-kind tasks never carry these fields — the mission
 * lane-event log remains their SOLE status authority (023 C6).
 */
readonly completionSignal?: "marker" | "criteria";
/**
 * 034 A-034-0: the NORMALIZED value of the task's first recognized status line (C3.1/C3.2 grammar;
 * heading OR checklist kind). A fact recorded by parsing, NOT a decision — the engine resolves it
 * through the team's configurable vocabulary/mapping (state-ops C1). No field ⇒ no status line.
 */
readonly statusValue?: string;
/**
 * 034 A-034-0: the BUILT-IN default class of `statusValue` when the default wordlist matches
 * (C3.3). Absent with a present `statusValue` ⇒ no default match (config vocabulary may still
 * recognize it; a miss in both is final-unrecognized, engine-side).
 */
readonly statusDefaultClass?: "done" | "started" | "review" | "todo" | "backlog" | "canceled";
```

- Fields absent ⇒ pre-034 semantics byte-for-byte (legacy persisted records simply lack them; no
  migration). No `unrecognizedStatusLine` Task fact: recognition is final only after the team's
  config vocabulary is applied — it is an engine/plan-label decision (C4.4 of state-ops).
- `taskStableSeed` is untouched: all fields ride the "mutable content excluded" rule.
- Round-trip invariant: parsing a file and re-deriving over the rendered output reproduces the same
  fields (marker bytes and status lines live in the untouched body/title bytes).

## 3. Presented Title (presentation lane; no persisted shape)

| Name | Definition | Owner |
|---|---|---|
| `rawBaseTitle` | `deriveTitle(task, config).baseTitle` — repository render span; **keeps** the marker | 005 |
| `baseTitle` | `stripConsumedMarker(adapterDerivedTitle(raw, …), task)` — presentation base | 004 + 034 seam |
| `presentedTitle` | `applyTitlePreset(baseTitle [+ rollup qualifier], featureName, preset)` (+ qualifier appended after the strip) | 026 composition, unchanged |

- Strip predicate: `task.kind === "heading"` ∧ trailing marker grammar (`/\s✅$/` after right-trim) ⇒
  remove the exact token once — independent of any status class: a `started`/`review`/`canceled`
  heading task with a trailing marker still presents a marker-free title (spec edge "status line vs
  title marker disagreement"); the state comes from the status line, the clean title from the grammar.
- `criteria`/status-only tasks with no marker have nothing to strip; checklist and document tasks never strip.
- Classification inputs follow the composition: `titleChanged` compares `presentedTitle` vs
  `Checkpoint.title`; the prefix-vs-text taxonomy uses the marker-free `baseTitle` vs
  `Checkpoint.baseTitle ?? title`. One-time post-upgrade churn converges in the next run
  (026 A-026-2 pattern).
- Inverse stability: `derive(present) → present` is idempotent; `render` never consumes the strip
  (SC-005 byte-equality of plan vs apply titles by single shared seam — title-marker-presentation.md C1–C3).

## 4. Checkpoint (additive `completionState` — the resolved last-synced target)

| Field | Meaning |
|---|---|
| `checked?: boolean` (existing) | "last known done-ness": written as `effectiveCompletion` (= target class is `done`) iff the task carries any completion/status fact (`checked !== undefined` or `statusValue !== undefined` or `completionSignal !== undefined`); tasks with no fact continue writing **no** field (byte-stable stores). Kept for compatibility/consumers. |
| `completionState?: string` (**new, additive — A-034-0**) | the last-synced resolved target **workflow-state NAME** — necessary because ANY of the six classes (and any configuration change to the mapping) must be drift-detectable (FR-017a): a class enum would read "unchanged" after a retarget and strand issues on the old state (state-ops C3.1). Written whenever `checked` is written. |
| `title` / `baseTitle` | now the marker-free presented/undecorated forms (atomic advance per 026 A-026-2 C2.1) |

**Legacy read (no migration):** `completionState ?? (checked === true ? currentDoneName : currentBacklogName)`
(names resolved through CURRENT configuration). Drift rule (classify): desired resolved name ≠
legacy-read target ⇒ completion channel fires (`checkbox-changed` taxonomy retained; labels name
the class). Stable task + stable config ⇒ equal names ⇒ zero cells (SC-004).

## 5. Plan/report labels (additive machine vocabulary)

| Label | Emitted when |
|---|---|
| `completion-derived:status` \| `completion-derived:marker` \| `completion-derived:criteria` | a derived fact decided the cell (create carrier, update state move, or no-change confirmation) |
| `status-class:<class>` | the cell's placement was status-line-driven — names the deciding class |
| `status-vocabulary:config` | the value was recognized through the team's CONFIGURED vocabulary (distinguishes US4 behavior) |
| `completion:state-name:<name>` / `completion:state-id:<id>` (existing) | the resolved target state (existing labels; value now varies across all mapped states) |
| `status-line-unrecognized` | a status line was grammar-recognized but its value matched NEITHER vocabulary — no override applied; other mechanisms decided (FR-017) |
| `checkbox-changed` (existing) | desired target ≠ checkpoint target — unchanged taxonomy |
| `state-mapping-disabled` (existing) | a completion/status fact exists but mapping is off for the team — zero mutations (FR-023) |

Journal step wording: status-driven moves read `status moved to <state> (class <class>)`;
derived-completion moves read `completion changed to done (derived: marker|criteria)`; pure-checkbox
cells keep today's wording (report honesty, FR-013). History event kind stays `"checkbox-changed"` (R7).

## 6. State transitions (target → tracker state)

Unchanged machinery (`contracts/derived-completion-state-ops.md`); the completion INPUT became a
resolved state name, and the same name→snapshot→id resolution runs for every class and every custom
name (validation posture identical — FR-022).

| desired target | checkpoint target | Decision | Mutation |
|---|---|---|---|
| non-backlog name | create (no checkpoint) | `create` | created **directly** in that state (025 checked-create path; snapshot-resolved real state type) — any class (FR-005) |
| backlog name | create | `create` | tracker default / backlog posture as today |
| any | different | `update` | `changedFields: ["state"]` → the target's state id; validation failure ⇒ conflict posture, never a silent fallback |
| any | equal | `no-change` | zero writes (idempotency, SC-004; covers author-edit and config-change convergence) |

Title channel is orthogonal and simultaneous: marker-free `presentedTitle` ≠ `Checkpoint.title` ⇒
`changedFields` also carries `"title"` — the recovery run renames and moves in ONE cell (025 lesson;
US2 scenario 2). Marker removal alone (state already correct) is a title-only update.

## 7. Body-region attribution (020 interplay; status lines and criteria)

```text
### T001: Create project structure ✅      ← heading task (depth 1) → marker recorded (presentation strip; beaten by C3)
- **Status:** 🔄 In Progress                ← FIRST status line → value "in progress", default class `started` → team's started state (overrides marker/criteria/box)
- **Priority:** Must                        ← content line (no signal)
- **Acceptance Criteria:**
  - [ ] Create src/ directory               ← folded criterion, unchecked (overridden by the status line)
  - [x] Add __init__.py file                ← folded                                       → attributed to T001
```

- Attribution for BOTH status lines (C3 region `B`) and folded criteria (C2 set `S`): a body line
  belongs to the nearest surviving task that owns its region — folded drafts attribute upward
  through folded parents; lines inside a surviving child's region belong to that child.
- With `maxTaskIssueDepth ≥ 2` the criteria lines are SURVIVING child tasks (own issues); they
  attribute to themselves, and the parent sees `|S| = 0` ⇒ parent completes only via marker/status.
- Status-line scope: heading + checklist tasks; document-kind regions never yield status signals.
- Structural containers (kiro/open-spec rollup/group headings): children are surviving subtasks ⇒
  never criteria for the container (R2); an explicit status line on a container DOES decide (C3
  applies to every heading-kind task, containers included).

## 8. Configuration lifecycle (Amendment 3)

- Deep-merge through the existing per-team configuration chain; partial config keeps platform
  defaults per entry (FR-019, US4-5). Global `stateMappingEnabled` + per-team
  `workflowStates.mappingEnabled` remain the master gate (FR-023).
- Schema validation at config load: class keys within the six-vocabulary; names/values non-empty;
  word keys normalized (comparison is normalization-insensitive). Unknown keys ⇒ existing strict
  config posture.
- Live-workflow validation at plan time per target name (US4-6): failure ⇒ the existing sanitized
  conflict posture for that cell only.
- Configuration is part of what the plan hashes — a mapping change between runs is a visible plan
  delta, never a silent surprise (consistency with existing config-change behavior).

## 9. Adapter consistency (Amendment 4 — FR-024, research R13)

The seven supported framework adapters (bmad, spec-kit, open-spec, kiro, spec-superpower,
spec-kitty, generic — `Task.frameworkId`) consume the status mapping through ONE path, by
construction:

| Stage | Where it runs | Adapter involvement |
|---|---|---|
| Recognize (grammar + normalization + default class) | parse core, after extraction & folding, over final parsed spans | NONE — adapters supply extraction grammar only (framework-blind parser) |
| Resolve (config vocab → class → state → snapshot id) | `resolveCompletionTarget(task, team)` — engine | NONE — `frameworkId` is not an input |
| Boundaries | heading + checklist overridden; document keeps lane-event authority (023) | SAME for every adapter |

Guarantee is verified, not assumed: the per-adapter consistency matrix (completion-derivation.md
C3.6 + state-ops verification hooks; spec US4-10/SC-008) runs equivalent status-line fixtures
through all seven profiles under default AND custom configuration and asserts identical facts,
labels, and dispatched operations. Adding a future adapter inherits the behavior automatically —
and must pass the same matrix row.
