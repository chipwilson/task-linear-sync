# Phase 0 Research: Fix Done-Status Derivation & Checkmark-Free Titles

Feature 034 · 2026-12-31 · resolves every unknown from Technical Context; no NEEDS CLARIFICATION remains.

## R1 — Where completion recognition belongs: new additive `Task.contentComplete?`, not a reused `checked`

- **Decision**: Amending the frozen task model additively (amendment **A-034-0**, precedent
  A-022-0 `TaskKind "document"`, A-023-0 `promotedRanges`): `Task` gains
  `readonly contentComplete?: "marker" | "criteria"` — present iff `kind === "heading"` and the
  content-derived completion test passed. The engine reads completion through one shared helper
  `effectiveCompletion(task) = task.checked ?? task.contentComplete !== undefined`.
- **Rationale**: The frozen invariant “`checked` present iff `kind === "checklist"`” is asserted
  across the contract mirror, the renderer guard (checkbox state-byte rewrite is checklist-only), and
  many tests; silently setting `checked: true` on heading tasks would relax a frozen invariant and
  blur which writer owns the byte. An additive, self-describing field keeps the authority
  separation, records WHICH signal fired (needed for FR-013 report labels), and is trivially
  byte-compatible with persisted state (checkpoints store a plain boolean today).
- **Alternatives considered**:
  - Set `checked` on heading tasks at parse — rejected: relaxes a frozen invariant; loses signal
    identity; risks the renderer being handed `checked` for a non-checklist line.
  - Compute completion inside the engine from raw file bytes — rejected: duplicates body/fence/depth
    knowledge 004 already owns (parsing purity + one-engine), and 020 folding semantics live in
    parsing.
  - New boolean `derivedComplete` plus separate `completionSource` — rejected: two fields to keep
    consistent where one enum-valued presence flag says the same thing.
- **Amended 2026-12-31 by R10**: the field is renamed `completionSignal` and the enum gains
  `"status-complete" | "status-incomplete"` so a status line can express an explicit FALSE that
  outranks `checked`; the reasoning above is unchanged.

## R2 — Criteria signal input: folded checkbox lines attributed to the nearest surviving ancestor

- **Decision**: “All acceptance criteria checked” = among the checkbox lines inside the heading
  task’s extent **that were folded into it** (depth cap exceeded — `foldDraftsOverCap`, feature
  020 — or otherwise never became surviving drafts), at least one exists and every one is checked.
  Checkbox lines belonging to a surviving child task are attributed to that child (the nearest
  surviving ancestor), never to the parent.
- **Rationale**: With the shipped default `maxTaskIssueDepth: 1`, spec-kit header-style criteria
  (`- [ ]` lines under `### T001: …`, spec-kit is a non-structural adapter so the orphan rule nests
  them under the heading) fold verbatim into the heading’s mirrored body — exactly the checked
  criteria the user sees in the issue description. Attributing by nearest surviving ancestor
  matches the spec edge “child-task content is assessed per child, never against the parent”, and
  prevents surprising auto-completion of structural rollups (kiro/open-spec containers under a
  raised cap) whose children are real subtasks. Fenced checkbox lines never become checkbox
  drafts (content-model fences), so “outside fenced regions” holds for free.
- **Alternatives considered**:
  - Count every checkbox line in the mirrored slice — rejected: when `maxTaskIssueDepth ≥ 2` the
    parent slice includes surviving children’s lines, making a parent “complete” because its
    sub-issues were checked — the exact parent/child confusion the spec forbids.
  - Re-read raw body text with a fresh checkbox regex in the engine — rejected: duplicates the
    configured `flatChecklistMarkers` grammar and fence model (drift risk between parse and
    derive — the exact class of bug 004’s shared content model exists to prevent).
  - Require a literal “Acceptance Criteria” heading — rejected: the convention doesn’t mandate the
    label; the user’s own repos vary; grammar-based rules in this codebase stay label-free.

## R3 — Marker grammar: one trailing ` ✅`, whitespace-separated, on the parsed title span

- **Decision**: The completion marker is a single trailing U+2705 preceded by whitespace at the very
  end of the parsed title span (after local-task-ID and `[KEY-N]` issue-ref extraction, i.e. on
  `Task.title`, which `cleanTitle` has already right-trimmed): `/\s✅$/u`. The presentation strip
  removes exactly that token plus its separating whitespace. No folding, repetition folding, or
  case/variant folding: `✔`, `✔️`, `✓`, `☑`, and non-trailing `✅` are ordinary text.
- **Rationale**: Deterministic, byte-exact inverse pairs (derive ⇒ strip is stable under re-derivation,
  constitution IV); mirrors the reference convention (“title contains ✅”, observed as trailing);
  mid-title occurrences stay intact per the spec edge (no fuzzy match that could mangle a
  legitimate title). Marker consumed as the completion signal also authorizes the title strip —
  the same predicate, no second rule to keep in sync.
- **Alternatives considered**:
  - Strip every trailing run (`(\s*✅)+$`) — rejected: multi-marker titles are vanishingly rare and
    single-token symmetry keeps derive/strip exactly inverse.
  - Treat the marker as configurable (`completionMarkers: ["✅"]`) — rejected for now: Principle III
    covers “values that admit a reasonable generic default”; this is behavior grammar, and the
    escape hatch already exists upstream (state-mapping switches). Recorded as a possible follow-up
    if a team needs another glyph.

## R4 — Presentation-only strip; render span keeps the marker bytes

- **Decision**: The strip lives in the engine’s derived-presentation seam —
  `derivedPresentationTitle(rawBaseTitle, task, adapter, config)` in `src/engine/derived-title.ts`
  composing 017 `adapterDerivedTitle` then the marker strip — used by BOTH the plan lane
  (`build.ts`) and the apply lane (`apply.ts` Unit build, including the 031 rollup re-composition).
  `rawBaseTitle` (what `renderTaskLines` writes back, apply.ts ~2721) is never stripped, and
  `deriveTitle`’s output is untouched.
- **Rationale**: This is the established precedent for presentation-only transformations: the 026
  feature prefix is added only on the presentation side while repository lines keep raw bytes
  (017 C3.5 “capability tags are repository content”), and 004’s render keeps original line bytes
  before the title span. A single shared composition keeps plan/apply SC-005 byte-equality by
  construction. Rollup qualifiers append AFTER the strip, so `Title ✅` + ` (3 tasks)` renders as
  `Title (3 tasks)`.
- **Alternatives considered**:
  - Strip at parse (in `Task.title`) — rejected: write-back renders `rawBaseTitle`, so the first
    `[KEY-N]` attach would erase the author’s marker from the source file (FR-010 violation).
  - Strip inside `applyTitlePreset` — rejected: `applyTitlePreset` is a frozen 026 contract with no
    `Task` in scope; the marker decision needs `task.kind` + signal consumption.
  - Remove + re-append the marker in the renderer — rejected: two transformation points where one
    suffices; any renderer caller that forgets re-appending silently corrupts author content.

## R5 — Recovery of stranded issues falls out of classification; no back-fill pass

- **Decision**: No migration/back-fill. `classifyTask` compares
  `effectiveCompletion(task)` vs `checkpoint.checked ?? false`; existing Backlog-stranded issues
  (checkpoints written with `checked` absent ⇒ `false`) classify `checkedChanged` on the first
  post-fix run, and the existing completion channel moves them to the configured done state
  (name → live snapshot → id, plan-time validation posture unchanged). The same-run rename comes
  free from the title channel: the pre-fix checkpoint title carried the marker, the new presented
  title does not ⇒ `titleChanged` ⇒ update.
- **Rationale**: Zero-migration repair is the design language of this codebase (026 A-026-2
  legacy-checkpoint reads, “no migration pass, no back-fill without a write”). Both channels are
  already independent fields of one update cell — the 025 lesson (a planned channel must never be
  silently bound away) is asserted in the contract’s verification hooks.
- **Alternatives considered**:
  - One-time state-store back-fill — rejected: mutates durable state outside the gated apply,
    violating Principle I; classification convergence needs it for no cell.
  - Compare live `issue.stateType` directly (“looks Backlog ⇒ move it”) — rejected: `stateTypeDrift`
    exists for observability only; spec→tracker authority is spec-side completion (data-model §6),
    and direct live-compare would fight manual board edits forever.

## R6 — Checkpoint semantics: `Checkpoint.checked` becomes “last known effective completion”

- **Decision**: `advanceCheckpoint` writes `checked: effectiveCompletion(task)` whenever the task
  carries any completion fact (`checked !== undefined || completionSignal !== undefined` — per the
  §4 semantics in data-model.md, amended by R10), keeping
  the field optional so pure-heading tasks with no derived completion keep writing no record byte
  (today’s shape). Documentation mirrors the semantics rename: “last known” → “last known
  effective completion (checkbox or derived)”. No checkpoint schema change.
- **Rationale**: The field is already consumed only through the classify comparison and reporting;
  storing the derived fact keeps convergence (second run: derived true == checkpoint true ⇒ no-op,
  SC-004). Keeping absence for no-fact tasks preserves byte-equality of checkpoint stores over
  repositories this feature never fires on (SC-005 regression guard).
- **Alternatives considered**: always persist a boolean — rejected: churns every checkpoint record
  in every repository (diff noise against 0.14.x baselines) for no behavioral gain.

## R7 — History events and reasons: reuse `checkbox-changed`, add machine labels for honesty

- **Decision**: Derived-completion state ops keep the frozen `SyncHistoryEventKind`
  `"checkbox-changed"` (its documented meaning broadens to “completion transition” in docs). The
  plan/report side gains additive machine labels: `completion-derived:marker` /
  `completion-derived:criteria` alongside the existing `completion:state-name:*` /
  `completion:state-id:*` labels, and journal step wording differentiates
  (`completion changed to done (derived: marker|criteria)` vs the checkbox wording).
- **Rationale**: Principle V + append-only event taxonomy: a new event kind would ripple into the
  history server and every consumer for zero new information; plan labels + report entries are the
  codebase’s honesty surface (025’s run-verdict precedent, FR-013).
- **Alternatives considered**: new `"completion-derived"` event kind — rejected (surface ripple for
  display-only value); silent reuse with no label — rejected (violates FR-013’s visible-in-report
  requirement).

## R8 — Scope: heading-kind tasks only; document-kind and checklist-kind untouched

- **Decision**: Content-derived completion applies iff `kind === "heading"`. Checklist-kind keeps
  checkbox-only authority (FR-003 non-regression); document-kind keeps the mission lane-event log as
  sole state authority (023 C6) — a trailing `✅` on a work-package document heading is mirrored
  content, and its presented title is unchanged.
- **Rationale**: Two authorities over one issue’s state (lane events + content markers) would
  create order-dependent flips, violating determinism; the reported defect lives entirely in
  heading-style files. Keeping checklist tasks out also protects the 025 checked-create fleet
  baselines byte-for-byte (SC-005).
- **Alternatives considered**: marker-signal for any kind (title strip for all) — rejected:
  contradicts the spec edge for own-checkbox tasks and would rename existing checklist-issue titles
  fleet-wide (needless churn + fleet baseline diffs); marker signals on document tasks — rejected
  (lane authority).

## R9 — Matching risk: durable identity carries the rename; title normalization stays marker-naive

- **Decision**: No change to 006 matching or title normalization. Already-synced issues are reached
  by the durable identity anchor (constitution II — bypasses title/margin gating), so the
  presented-title change cannot orphan them; the rename flows through the normal update channel.
  Risk recorded: a pre-fix tracker issue WITHOUT the tool’s attachment (created by other tooling)
  that previously matched on a normalized title containing `✅` now matches against the marker-free
  derived title — normalization (`matching/normalize.ts`) collapses whitespace and strips visible
  issue prefixes only, so the mismatch is scored as a title difference; a match may drop a band.
  Mitigation within existing rules: durable identity is preferred wherever the tool created the
  issue; foreign issues were only ever title-heuristics candidates anyway, and an unmatched
  complete task now simply creates its own (correctly Done) issue, surfacing the stale duplicate in
  the report rather than mutating a foreign issue.
- **Rationale**: Changing normalization to ignore emoji is a fleet-wide matching behavior change —
  far riskier than the defect slice, and unjustified for issues the tool doesn’t own.
- **Alternatives considered**: emoji-insensitive `normalizeTitle` — rejected (affects every framework
  and every title rule; confidence bands would shift across the fleet); pre-seeding checkpoints —
  rejected (R5).

## R10 — Status-line override: explicit author intent outranks every inferred signal (amendment 2026-12-31)

> **Amended by R11 (Amendment 2, 2026-12-31)**: the binary "unfinished ⇒ FALSE/backlog" design below
> is superseded — started-but-unfinished statuses now decide a THIRD target arm (the team's started
> "In Progress" state), unstarted/abandoned keep the backlog arm, and the signals enum is
> `"status-complete" | "status-started" | "status-unstarted" | "marker" | "criteria"`. The
> total-override rule, grammar, never-guess fallback, and document-kind exclusion below stand.

- **Decision**: Add a third signal with TOTAL precedence: a `- Status: …`-style line in a heading or
  checklist task's own body region (first occurrence, label at line start, optional bullet/emphasis,
  case-insensitive). Recognized complete value (`✅` present or word ∈ Complete/Completed/Done) ⇒
  `"status-complete"` ⇒ effective TRUE overriding own checkbox, marker, and criteria; recognized
  unfinished value (In Progress/Blocked/Pending/To Do/Not Started/In Review/Cancelled/Canceled/
  Failed) ⇒ `"status-incomplete"` ⇒ effective FALSE with the same override force. An unrecognized
  value ⇒ NO signal, other mechanisms decide, and the plan/report carries `status-line-unrecognized`.
  Field renamed `Task.completionSignal?: "status-complete" | "status-incomplete" | "marker" |
  "criteria"` (supersedes R1's `contentComplete` name — the feature is unimplemented, so this is an
  in-place design amendment, no migration). Document-kind tasks never receive status signals: the
  023 lane-event log stays their SOLE status authority. `effectiveCompletion` (C4.3) checks the
  status values FIRST, so the override is a pure change of INPUT only — every state op, gate,
  checkpoint write, and report channel is the machinery 034 already specifies.
- **Rationale**: The requester's instruction is categorical ("overriding all other mechanisms if it
  is present"), and an explicit prose statement of intent is strictly higher-signal than inferred
  grammar (a trailing emoji or checkbox arithmetic an author may not even control). Expressing the
  FALSE case as a first-class value is necessary for the same rule in reverse (a complete box under
  `- Status: 🔄 In Progress` must not sit in Done — R11 places it in the started arm). The never-guess fallback for unknown values matches
  the codebase posture (e.g. `lane-state-unmapped`, "never a silent guess"); mapping them to either
  state would invent semantics the convention does not define. Excluding document-kind preserves a
  frozen cross-feature contract (023 C6) — two authorities over one work-package's state would make
  sync order decide, violating constitution IV.
- **Alternatives considered**:
  - Status line overrides only the content signals, never `checked` — rejected: contradicts the
    stated requirement ("all other mechanisms"); a checked box is exactly the kind of stale signal
    a status line updates in these repo families.
  - Unrecognized value ⇒ treated as unfinished — rejected: silent guess; e.g. `Status: Deployed`
    would re-open finished work.
  - Full status vocabulary (Blocked ⇒ a tracker Blocked state, Cancelled ⇒ Canceled state) —
    rejected as scope creep: this feature maps completion to the configured done/backlog pair only
    (024 machinery); richer state routing is a separate feature decision.
  - Configurable label/wordlists — deferred: same posture as R3 (grammar ships built-in; the
    state-mapping switches remain the escape hatch).
- **Amended 2026-12-31 by R11**: the binary unfinished arm was wrong — Amendment 2 splits the
  unfinished class so started-but-unfinished statuses drive a THIRD arm (the team's started
  "In Progress" state); the never-guess posture, override semantics, and document-kind exclusion
  above are unchanged.

## R11 — Three-way status mapping via the existing started-state identity (Amendment 2, 2026-12-31)

- **Decision**: The status-line classifier becomes three-way — complete → `done` arm, started
  (In Progress/In Progress variants/WIP/Blocked/In Review) → **`started` arm**, unstarted/abandoned
  (Pending/To Do/Not Started/Cancelled/Canceled/Failed/Deferred/N-A) → `backlog` arm. The started
  arm reuses the EXISTING per-team identity `teams[<key>].workflowStates.inProgress` (platform
  default "In Progress", already in `DEFAULT_WORKFLOW_STATE_NAMES` and already bootstrap-validated
  by `IDENTITY_KEYS` in `src/engine/state-validation.ts`) — no new config keys, no new default
  table. `effectiveCompletionTarget(task): "done" | "started" | "backlog"` (boolean
  `effectiveCompletion` kept as `target === "done"`) and `desiredCompletionStateName` widened to the
  arm selector; checkpoint gains additive `completionTarget?: "done" | "started" | "backlog"` with
  legacy read `completionTarget ?? (checked ? "done" : "backlog")`; classify drifts on ARM
  inequality, not boolean inequality. Signals enum: `"status-complete" | "status-started" |
  "status-unstarted" | "marker" | "criteria"`.
- **Rationale**: The requester corrected the mapping — started-but-unfinished work is neither
  done nor backlogged; Linear's own workflow has a Started/In Progress state for exactly this. The
  arm must be TRACKED (not just resolved) because `started` and `backlog` both read as boolean
  `false`: without a stored target, a `To Do → In Progress` edit (never touching Done) would be
  invisible to the boolean drift rule, violating the amendment's own override promise (FR-017a).
  Reusing the validated `inProgress` identity is the zero-new-surface answer mandated by
  Principle III/III-except-024: the identity already ships as Linear's own default name, is
  overridable through the existing deep-merge chain, and is validated against the live workflow
  before any mutation — identical posture to done/backlog, so no new error paths.
- **Alternatives considered**:
  - Keep boolean completion + compare live `issue.stateType` to detect backlog→started — rejected:
    `stateTypeDrift` is observability-only (R5); live-compare fights manual board edits and breaks
    spec→tracker authority.
  - New config key `workflowStates.started` — rejected: duplicates the existing `inProgress`
    identity (two names for one team state invites divergence).
  - Map `started` to the `todo` arm — rejected: "Todo" is the not-started column in Linear's
    default workflow; the requester named "In Progress".
  - Store the arm only, deprecating checkpoint `checked` — rejected: ripples through legacy readers
    and report expectations for zero benefit; writing both keeps byte-compatible records.
- **Superseded in part 2026-12-31 by R12**: the three-arm model and the "no new config" posture were
  overridden by Amendment 3 (six classes, fully user-configurable mapping). The total-override rule
  and the never-guess fallback remain; `Checkpoint.completionTarget` (arm enum) is replaced by
  `Checkpoint.completionState` (resolved state NAME) per R12.

## R12 — Fully configurable six-class status mapping (Amendment 3, 2026-12-31)

- **Decision**: The status line decides one of **six status classes** — `done / started / review /
  todo / backlog / canceled` — matching the requester's table (In Progress/WIP/Blocked → started,
  In Review → review, To Do → todo, Pending/Not Started → backlog, Cancelled → canceled, ✅/Complete
  → done). Two tables make it configurable per team: `statusMapping.words` (recognized value → class
  or a bare workflow-state NAME; user entries shadow the built-in wordlist for the same normalized
  value) and `statusMapping.states` (class → workflow-state name; `done`/`started`/`todo`/`backlog`
  DEFAULT to the existing `workflowStates` identity fields — single source of truth — while `review`
  ("In Review") and `canceled` ("Canceled") are new class defaults; every name validates against the
  live snapshot with the existing conflict posture). Parsing records FACTS only (`statusValue`
  normalized + `statusDefaultClass`); the engine's single `resolveCompletionTarget(task, team)`
  seam applies the configuration (purity: parsing never reads mapping config; framework neutrality:
  one grammar for every adapter — FR-021). The checkpoint tracks the **resolved state NAME**
  (`completionState?`), not a class enum: configuration changes must converge like author edits
  (FR-017a/US4-8), and only the stored name makes a retarget drift-detectable. Recognition requires
  a hit in EITHER vocabulary; a miss in both is final-unrecognized (`status-line-unrecognized`,
  no override — unchanged never-guess posture). `Failed` defaults to the `canceled` class
  (abandoned-work grouping; reversible via config — spec Assumption).
- **Rationale**: The requester called configurability the most important part: correctness must
  extend to any supported SDD framework's vocabulary and any state set the user defines, with no
  code change. The word/class and class/state split keeps defaults intelligent (Constitution III —
  unconfigured teams get the documented Linear-default behavior) while every entry is overridable;
  shadowing gives a deterministic single rule for disagreements. Resolving config engine-side (not
  in parsing) preserves 004's purity, keeps parse results config-independent for plan caching and
  round-trip properties, and lets two teams share one repo's parse with different boards (US4-7).
  Storing the resolved NAME rather than a class or a boolean is the minimum fact that makes BOTH
  author-edit and operator-reconfiguration convergence possible without live-board compare.
- **Alternatives considered**:
  - R11's fixed three arms + built-in wordlists only — rejected by Amendment 3: cannot express a
    review state, a todo state, a canceled state, or non-default vocabularies.
  - Per-framework built-in vocabularies shipped in code — rejected: re-creates per-team hard-coding,
    lags every framework rename, and cannot cover custom states; configuration is the requirement.
  - One flat word→state-name table (no classes) — rejected: loses the ability to retarget a whole
    class at once and makes intelligent defaults impossible (every word would need an entry); the
    two-layer split is also the shape the existing lane-map precedent (023/024) already uses.
  - Store class in the checkpoint and re-resolve for comparison — rejected: after retargeting class
    and stored class match while the live state is stale — the exact stranding this feature fixes.
  - `statusMapping` overrides of the four existing `workflowStates` identities — rejected as
    dual-source-of-truth: the four classes DEFAULT to those identities (deep-merged), so a team
    always has exactly one configured name per existing identity, plus the two new class targets.
  - Per-vocabulary live reverse-map from tracker state types (e.g. `stateType == "canceled"` ⇒
    canceled class) — rejected: forbidden tracker→spec reverse mapping (FR-004), and manual board
    edits must not redefine the spec-side status.

## R13 — Adapter-consistent use of the status mapping (Amendment 4, 2026-12-31)

- **Decision**: Consistency is delivered STRUCTURALLY, then PROVEN by a matrix. (a) One recognizer:
  the C3 status-line grammar + normalization + default wordlist lives in the framework-blind parse
  core (`src/parsing/completion.ts`, wired by `taskfile.ts` AFTER adapter extraction and 020 depth
  folding) and runs over every task's final parsed spans regardless of `Task.frameworkId` — no
  adapter may implement, extend, or bypass status recognition. (b) One resolver: the team's
  `statusMapping` is read ONLY by `resolveCompletionTarget` (state-ops C1) — adapters never see
  config, class, or state; their `frameworkId` is not an input to resolution. (c) Same boundaries
  everywhere: the override applies to `heading` + `checklist` tasks of ANY adapter; `document`
  tasks of ANY adapter keep the 023 lane-event log as SOLE status authority (`src/parsing/status.ts`
  untouched — statusMapping never consults nor feeds the lane map). (d) Structural-container tasks
  (kiro/open-spec `structuralHeadings`) are ordinary heading tasks for status purposes (a status
  line decides; children stay children — R2/data-model §7). (e) Verification: a per-adapter
  consistency matrix — the same status-lines fixture content detected under all seven framework
  profiles (`bmad | spec-kit | open-spec | kiro | spec-superpower | spec-kitty | generic`,
  `src/domain/task.ts:8`, default-enabled at `src/config/defaults.ts:81`) under default AND custom
  configuration — asserts identical derived facts (recognized value, class, target state, labels)
  for equivalent tasks and zero status-mapping consultation for document tasks (SC-008).
- **Rationale**: The parse core is already declarative and framework-blind (`src/parsing/adapter.ts`
  header: adapters supply extraction regexes/flags, "the parser stays framework-blind"), so a
  post-extraction recognizer inherits consistency for free — the ONLY design that cannot drift per
  adapter because there is exactly one code path. The matrix converts "by construction" into a
  checked guarantee (Amendment 4 asks for assurance across "all of the supported SDD framework
  adapters", and future adapter additions must fail loudly, not silently diverge). Keeping config
  out of adapters also preserves the two-axis model: frameworks vary the INPUT grammar, teams vary
  the OUTPUT mapping, and neither sees the other.
- **Alternatives considered**:
  - Per-adapter status-vocabulary hooks (each adapter declares its words) — rejected: reintroduces
    per-framework hard-coding Amendment 3 forbade; seven places to change; framework config would
    fight team config over precedence.
  - Adapter opt-in flags for the status line — rejected: silent capability divergence across
    frameworks is exactly the inconsistency Amendment 4 prohibits; the framework-neutral switches
    (`frameworkAdapters`, state-mapping gates) already govern scope.
  - Testing only the spec-kit + generic pair — rejected: kiro/open-spec structural containers and
    bmad/spec-superpower/openspec shapes are where extraction differences could plausibly perturb
    spans; the full seven-profile matrix is the cheap, definitive check.
  - Running the recognizer per-adapter inside extraction — rejected: duplicates fence/depth
    knowledge and violates the single-recorder pattern 020/034 already fixed (facts recorded once,
    post-folding).

## Verified code anchors (as shipped 0.14.1)

| Seam | File/line | Fact |
|---|---|---|
| `checked` present iff checklist | `src/domain/task.ts` (~76) | frozen invariant, amendment rule at file head |
| Orphan rule nests criteria under headings | `src/parsing/extract.ts` (indent-stack branch) | spec-kit is non-structural (`structuralHeadings` only kiro/open-spec) |
| Default depth cap 1 folds criteria into body | `src/config/defaults.ts:104`, `src/parsing/depth.ts` | folded drafts keep tree parents; “folded” exclusion reason |
| Checkbox grammar + fence model | `src/parsing/content.ts` (`flatChecklistMarkers`, inFence) | fenced `- [x]` never matches |
| Completion classification | `src/engine/classify.ts:268-269` | `(task.checked ?? false) !== (checkpoint.checked ?? false)` |
| Plan completion mapping + disabled posture | `src/engine/build.ts:455-478` | name → snapshot → id; `state-mapping-disabled` |
| Checked-create state | `src/engine/apply.ts:1862` (`resolveCreateStateType`) | `flow.task.checked === true` gate |
| Skip re-check / checkpoint write / journal wording | `src/engine/apply.ts:3027`, `:3490`, `:3542`, `:3248` | all read `task.checked` |
| Presentation composition (plan) | `src/engine/build.ts` header note + `adapterDerivedTitle` | `presented = applyTitlePreset(adapterDerivedTitle(...), …)` |
| Render keeps raw title span | `src/engine/apply.ts:2721` | `desiredTitle: rawBaseTitle` |
| Lane authority for document tasks | `src/engine/build.ts` (023 C6.3 block) | lane labels beside the completion path |
| Frozen history taxonomy | `src/domain/state-payload.ts` (`"checkbox-changed"`) | kind list |
| Seven framework ids (adapter set) | `src/domain/task.ts:8` (`FrameworkId` union) | bmad, spec-kit, open-spec, kiro, spec-superpower, spec-kitty, generic |
| Adapters enabled by default | `src/config/defaults.ts:81` (`frameworkAdapters`) | all seven default-on |
| Parser is framework-blind (declarative adapters) | `src/parsing/adapter.ts` (file header) | adapters supply extraction regex/flags only |
| Lane-event log = SOLE document status authority | `src/parsing/status.ts` (023 C6.1) | statusMapping must never consult/feeds this |
