# Changelog

All notable changes to `task-linear-sync` are documented here. The format
follows keep-a-changelog conventions; versions are the published package
versions (semver), and the release policy — including what `stable` means for
this preview — lives in [docs/versioning.md](docs/versioning.md).

## [Unreleased]

## [0.15.0] - 2027-01-01

### Added

- **BMAD `_bmad-output/` root, story-file tasks, and declared-zero reports (feature 039).**
  Current BMAD-method tooling writes project output under `_bmad-output/` (with
  `planning-artifacts/` / `implementation-artifacts/` scaffold folders and per-feature
  story files) — such repos previously synced nothing. The `bmad` row now carries
  `_bmad-output/` as a base directory AND a detection marker (A-039-1); root-anchored
  `taskPathPatterns` claim the three story naming shapes (`stories/*.md`, `story-*.md`,
  `*-story*.md`); a guarded `parent-or-basename` rule (new optional `structuralSegments`
  — A-039-2) walks up scaffold segments so the BMAD feature folder names the feature and
  a structural word never names it; a folder's `tasks.md` supersedes its stories (the
  stories demote to sibling evidence — no duplicated identities); BMAD-anchored `**`
  exclusions (grammar extension: a `**` segment now spans zero or more path segments)
  skip the method's template trees without changing any other adapter's scan; and an
  h1-only heading grammar keeps checkbox lines under `## Acceptance Criteria` binding as
  depth-1 tasks (contract C2.5). Story status markers ride the shipped framework-blind
  034 lane — `done` maps, `ready-for-dev` is ignored, nothing is invented. When a run
  sights BMAD markers/artifacts but binds zero bmad task documents, reports carry the
  additive, counted `bmadDiscovery` observation (schema amendment A-039-3) — paths only,
  gating nothing, absent-never-empty. The classic `docs/bmad/{prd,architecture,tasks.md}`
  trio and every non-bmad layout re-parse byte-identically (the additivity fixtures
  record a baseline captured on pre-039 code —
  `tests/contract/report-039-bmad-trio-additivity.test.ts`). No new configuration and no
  new exit codes; suites and worlds across all tiers
  (`tests/fixtures/engine/worlds/bmad-*`, `tests/**/​*039*`).

- **OpenSpec container tasks excluded and contract-pinned (feature 037).** Feature
  036's suppression vocabulary is now asserted — and regression-proven — for OpenSpec
  layouts: the reported `"add-tool-command-surface-capabilities: Tasks"` junk issue
  (the `# Tasks` header or the synthesized list-title rollup files without a heading
  produce, under feature-prefixed titles) never creates or updates a tracker issue;
  id-less grouping sections suppress too, while ID-bearing headings, every checkbox task
  (even one literally titled "Tasks"), mid-file `# Tasks` handling, and the
  `templates` exclusion stay exactly as shipped. Identity-anchored legacy container
  issues from released builds ≤ 0.14.1 surface as flag-only **cleanup candidates** on
  the next plan; `containerIssuePolicy: "issues"` reproduces the pre-036 OpenSpec
  decision set byte-for-byte. No new configuration, decisions, fields, or exit codes —
  a scope amendment (A-037-1) plus fixtures and suites across all tiers
  (`tests/fixtures/engine/worlds/openspec-*`,
  `tests/integration/engine-037-openspec-*.test.ts`).

- **Six-class done-status derivation & checkmark-free tracker titles (feature 034).**
  Marked-complete spec-kit tasks no longer strand in **Backlog** and tracker titles no
  longer carry the authored `✅` (amendment A-034-0). Parsing records PURE completion
  facts — a trailing-`✅` heading marker or all-checked folded criteria
  (`completionSignal`), and a normalized `- Status:` line value (`statusValue`) — with
  zero config reads; one engine resolver maps facts through six classes (`started`,
  `review`, `todo`, `backlog`, `done`, `canceled`) to a real workflow-state NAME.
  `- Status: ✅ Complete` overrides every other mechanism, started-but-unfinished work
  lands in "In Progress", and each move rides exactly ONE plan cell beside its
  title/description channels. Per-team `statusMapping` is fully configurable: `states`
  maps any class to any state name (unmapped classes keep the existing
  `workflowStates` identities, plus platform defaults `In Review`/`Canceled`) and
  `words` maps a normalized status value to a class, a bare state name, or an explicit
  `null` unmapped-shadow — a user word SHADOWS the built-in wordlist, a value
  recognized by NEITHER vocabulary applies no override and marks the cell
  `status-line-unrecognized`, and a configured-but-unresolvable state takes a
  validation-conflict posture, never a silent fallback. All seven framework adapters
  derive identical facts, labels, and dispatches (`frameworkId` is never an input);
  document tasks stay exempt — the 023 mission lane-event log remains their sole
  status authority. Tracker titles present marker-free through one grammar shared with
  the completion recognizer while repository task-line `✅` bytes survive forever
  (round-trip property suite); pre-034 checkpoints migrate nothing (legacy read
  retained). With state mapping disabled (`stateMappingEnabled: false`, globally or
  per team) zero state mutations happen across every class and cells carry
  `state-mapping-disabled`; the sync journal names each move honestly —
  `status moved to <state> (class <class>)`, `completion changed to done (derived:
  marker|criteria)` — while pure-checkbox wording stays byte-identical.
- **Container issues excluded from the tracker (feature 036).** Header/container
  entries — the document-title heading draft (a spec-kit `# Tasks: …` file header with
  its Spec/Created/Total Tasks metadata block), structural rollups, and id-less group
  headings — never create or update tracker issues under the new default
  `containerIssuePolicy: "suppress"` (amendment A-036-1; plan cells carry
  `suppressed-container` with every mutation channel cleared — zero port calls, zero
  render-back, nothing journaled, no gate arming). Work items are untouched: every
  checkbox task and every ID-bearing work heading (`## 2.1: Create schema`) syncs as
  before, and children of a suppressed container still land (flat). Pre-existing
  container issues from before this release surface READ-ONLY as **cleanup candidates**
  in the new `suppressedContainers` report ledger (plan and run reports; amendment
  A-036-3) — the tool never closes, deletes, or re-titles them; cleanup is
  operator-driven only. `containerIssuePolicy: "issues"` is the escape hatch back to
  the pre-036 behavior; any other value refuses at config load (CLI exit 3). The
  `documentHeader` display tag rides extraction under every adapter (amendment
  A-036-2). No new exit codes; suppression alone flips nothing.
- **One-command local history server (feature 035).** `task-linear-sync serve`
  runs the read-only `Sync_History_Server` (feature 011) on the local machine with
  zero required flags: it binds `127.0.0.1:8790` by default, prints
  `history: serving at http://localhost:8790`, and stops cleanly on
  <kbd>Ctrl</kbd>+<kbd>C</kbd> (`history: stopped`, exit 0). Read-only lane — zero
  tracker mutations, zero repository writes; private-by-default web token retained
  (missing token ⇒ exit 3 naming the env-var NAME only). `--port` takes an integer
  `0..65535` (`0` ⇒ ephemeral); `--host` accepts loopback interfaces only
  (`127.0.0.1` default, `localhost`, `::1`) — anything else is a usage error naming
  the allowed set (exit 2); a bind failure (e.g. port in use) exits 5 with the
  corrective `--port` hint. When the configured link base does not resolve to the
  bound instance, startup adds a `history: warning —` line naming both addresses.
  The additive 14th command follows the 029 registration precedent — the frozen
  command names, order, and usage strings are unchanged, and **no new exit code**
  was introduced.

- **Archived superpowers plans sync as plans (feature 038).** The
  `spec-superpower` adapter now recognizes a second plan root — the
  `docs/archive/plans/` directory where the superpowers workflow MOVES completed
  plans (filename stem unchanged, `docs/archive/<other>/` siblings stay
  unclaimed) — with the identical dated-filename convention, task grammar,
  template/placeholder hygiene, and filename-derived identity as the live
  `docs/superpowers/plans/` root. Identity is deliberately root-independent:
  a plan file moving live → archive re-derives the same `Stable_UUID`s, so the
  next run is an update run on the existing tracker rows — zero creates, zero
  archives, no duplicate issues for finished work. `archivedPlansPolicy:
  "exclude"` (new key, amendment A-038-0) opts out: archive-root claims are then
  removed before any file read and declared as the counted
  `archivedPlanExclusions` report projection ("N archived plans excluded by
  archivedPlansPolicy", filenames listed; amendment A-038-2) — never a silent
  zero, and absent (not empty) when nothing was excluded. Any value other than
  `"include"` (the default) or `"exclude"` refuses at config load with
  `ArchivedPlansPolicyConfigError` (CLI exit 3). The live root and every other
  adapter are unaffected. Compatibility (amendment A-038-1): the only state that
  changes identity inputs is the transient where ONE dated filename is claimed
  under BOTH roots at once (a copy, not yet a move) — both documents still plan
  (neither is dropped), the first path (ascending) keeps the bare stem identity
  while the others qualify with ` (<claiming root>)` titles and distinct seed
  inputs, so a duplicate transient can never cross-match; resolving the
  duplicate restores the survivor to the bare identity. Operators who archive
  by COPY and delete the live original later should expect one
  durable-anchor-miss window on the copy lane during that transient.

### Changed

- **Default web links now point at localhost (feature 035, amendment A-035-0).**
  The built-in `attachmentBaseHost` default moved from the placeholder
  `https://sync.example.invalid` to `http://localhost:8790` — the exact address
  `task-linear-sync serve` binds by default — so the links written into issues
  resolve for anyone running the history server locally, with zero configuration.
  The release-scan invariant stands (the default carries zero organization
  identifiers) and the value remains fully overridable for shared hosts. Upgrade
  behavior (see `docs/configuration-reference.md`): re-running `plan`/`sync` after
  the upgrade creates **no duplicate issues and orphans no task** — pairing
  continues through the non-durable signals; the page-0 history chain restarts at
  the new canonical URL, and installs that want chain continuity until cutover can
  temporarily pin the legacy host.

## [0.14.1] - 2026-12-31

### Added

- **Accepted-create receipts with absence attribution (feature 032).** A create the
  tracker ACCEPTS is now receipted durably **before** the run may claim
  `confirmed-created` ("no record, no claim"), and the run reads the accepted id back
  immediately (≤ 1 targeted read per receipt; a later run's pre-apply pass re-reads
  only unresolved receipts). Three honest outcomes: `present` (closed — an
  absent ⇒ present turn records the informational `create-delayed-visibility`
  marker), `absent` (the server accepted the write and the tracker lost it — a
  LOSS, reported once per run with the full growing attestation trail), and
  `read-failed` (unknown — `create-unverified`: never counted as loss, never
  blamed, never degrades). New run-report projection `acceptedCreateLosses`
  (amendment A-032-1; ABSENT, never empty, on untouched runs) pairs BOTH evidence
  halves; CI gains condition (f) `accepted-create-loss` counting the loss entries plus
  receipted duplicate carriers (default on, threshold 0; see the carrier-attribution
  amendment below). A run that cannot write its receipt leaves the
  intent `indeterminate` UNCLASSIFIED — permanent containment; a receipted accepted
  create is NEVER re-created or re-dispatched, even when the tracker lost the
  issue. Losses degrade through the existing exit 9 — **no new exit code**. The
  durable ledger lives at `receipts/<intentId>.json` and its rows are never
  deleted. Details: [docs/engine.md](docs/engine.md),
  [docs/ci-enforcement.md](docs/ci-enforcement.md), and
  [docs/contract-amendments.md](docs/contract-amendments.md) (A-032-1).

- **Carrier attribution (feature 032 amendment, A-032-2).** When the dispatch gate
  observes a canonical title carried by ≥2 issues, EVERY carrier the containment
  snapshot persists is now attributed: `receipted: true` ⇔ the carrier's durable
  `issueId` matches an accepted-create receipt of the CURRENT run — this run created
  it, so duplicate-storm responsibility lies with the dispatch path — and `false`
  ⇒ the carrier is external or predates this run: reported with its identifier and
  observed title, **never repaired and never touched**. Attribution is derived at
  observation time and frozen into the snapshot; pre-amendment snapshots stay
  byte-identical. Such runs gain the optional `duplicateCarriers` breakdown on
  `acceptedCreateLosses`; CI condition (f) consumes its `receiptedCount` additively
  (unreceipted duplicates are an environment-condition signal, never a gating
  input), and the run verdict is untouched. Details:
  [docs/contract-amendments.md](docs/contract-amendments.md) (A-032-2).

### Support policy

- **Runtime floor: Node.js 20 → 22 (feature 033).** `engines.node` is now
  `">=22.0.0"` — an open floor, not a ceiling: installs on 22.x ("Jod"), 24.x
  ("Krypton"), 26.x ("Lithium"), and every future line ≥ 22 keep working; Node
  < 22 is refused at install time with `EBADENGINE` naming `">=22.0.0"` (Node
  20 "Iron" reached end of life on 2026-03-24). CI validates on exactly the
  three non-EOL LTS lines (22.x / 24.x / 26.x), all merge-blocking; the
  release rehearsal mirrors the publisher runtime. Per
  [docs/versioning.md](docs/versioning.md#runtime-support-policy), raising the
  floor is not a breaking change for consumers on supported runtimes. This is
  a support-policy change riding a patch release: it carries no feature or fix
  of its own.

## [0.14.0] - 2026-12-29

Feature 031 — **feature-scoped task-list naming** (minor). Task-file identity now
binds the framework's *feature folder*, and generic-heading frameworks stop producing
colliding issue titles. This changes default behavior **with no automatic migration and no
compatibility mode provided** (explicit direction, specs/031 Clarifications 2026-12-29).

- **Feature-folder derivation corrected.** `open-spec` derives from the DEEPEST marker
  occurrence (a repo root named `changes` can no longer outrank `openspec/changes/<id>/`),
  archived changes name their DATED segment (`archive` is never a feature name), and a
  candidate that is itself a marker word is refused. `kiro` and `spec-kit` re-home from
  parent-dir to `segment-under-base` (`.kiro/specs/auth/sub/tasks.md` → `auth`). `bmad`,
  `generic`, `spec-kitty`, and `spec-superpower` are exempt with rationale; the full
  per-framework table lives in [docs/framework-naming-conventions.md](docs/framework-naming-conventions.md).
- **Structural heading containers (new default behavior).** kiro and open-spec task files
  now yield a `rollup` issue per file plus `group` issues per section heading
  (`headingTaskPolicy: "container"`, the default). `"structure"` keeps only the rollup and
  records section headings as report-side `groupHeading` metadata. Other adapters are
  untouched. Any value other than the two (including `"legacy"`/`true`/`null`) fails at
  config load (`HeadingTaskPolicyConfigError`, exit 3).
- **Consequence for previously synced trackers:** corrected derivation and container
  headings **re-key the stable UUIDs** of affected tasks. Those rows land under the
  existing durable-anchor-miss posture — checkpoint miss → re-bootstrap, orphaned tracker
  rows surface in the report's unmapped-issues section. No bridge, no migration flag, no
  compatibility mode.
- **Same-title qualification + census.** Multiple task files in one feature that would
  collide on a rollup title qualify all but the first (ascending path order) with
  ` (<basename>)` — e.g. `Tasks (follow-ups)` — stable across runs and never
  double-prefixed. Reports gain a duplicate-title census (per project, normalized presented
  titles) so collisions are visible before they hit the tracker.
- **Template and placeholder hygiene out of the box.** `open-spec` excludes any
  `…/templates/…` subtree and kiro excludes `.kiro/settings/templates/` even with zero
  consumer configuration (consumer `skipDirectories` keeps working alongside). A heading
  title span or checkbox title empty after HTML-comment removal is excluded
  (`reason: "placeholder"`) and never becomes a task under any adapter or policy.

## [0.13.1] - 2026-12-05

Feature 030 — **match honesty: identity-gated pairing and honest multi-carrier
exits**. Positioned as a remediation follow-up to 0.13.0: title look-alikes can no
longer carry a pairing, no run creates a second carrier under an already-occupied
identity, and permanently-contained multi-carrier rows gain honest, non-creating ways
out — without changing any honesty semantics: no exit code, finding kind, or pre-030
report byte changes.

- **Titles carry identity (matching gate).** When the task's and the candidate's
  FeatureIdentities are both known and differ, the ENTIRE title-credit block is skipped
  (`title-exact`/`title-contained`/`title-fuzzy` suppressed; the gate awards nothing) —
  a cross-feature look-alike can no longer pull the wrong issue into a pairing. Non-title
  signals are untouched (durable-anchor move/rename survival), `normalizeTitle` and all
  frozen weights/bands are byte-unchanged, and `plain`-preset repositories are entirely
  unaffected (the documented escape hatch). Where a durable anchor itself disagrees — the
  pair matched on identity but its feature components differ — the pair is KEPT, the
  title write is SUPPRESSED (neither title rewritten), and every run says so loudly:
  additive `featureIdentityMismatch`/`expectedFeature`/`actualFeature` attributes on the
  existing `channel-not-applied` degradation entry plus a machine-readable plan reason
  label, until resolved at the source.
- **One carrier per identity (dispatch gate).** Every create leg — first create, the 027
  guarded re-dispatch, spawned-intent landing, later-run re-attempts — now passes one
  shared carrier-uniqueness gate reading only this run's carrier observations and its
  per-run claim registry: an observed (or self-claimed) carrier blocks the dispatch and
  the row follows ordinary classification (one carrier ⇒ adopt, ≥ 2 ⇒ contain, zero ⇒ the
  029 path); search failure or timeout NEVER counts as absence, so a later run following
  a timed-out search re-observes instead of creating a second copy. Out-of-band
  duplicates are never repaired — they classify multi-carrier and contain, zero touches
  to either carrier.
- **Multi-carrier gets a way out — with evidence.** Containment now STORES the competing
  carriers (`{ issueKey, title }`, stable-sorted) at the containment moment; pre-030
  count-in-prose rows keep the frozen posture verbatim and are promised nothing.
  Evidence-bearing rows: a source edit renaming the task away from EVERY recorded carrier
  title un-contains on the next gated apply (`evidence-change`); `intent-release` accepts
  them with 029's one-cycle semantics (ledger-only, never creates); the authorized retry
  cycle — structurally incapable of a create — adopts a lone survivor, re-contains loudly
  with a fresh snapshot when carriers still compete, or transitions the row
  `reclassified-zero-carrier` when every recorded carrier is proven absent (release-only
  exit from then on). The report's remediation clause names the carriers and promises
  only paths that exist; CI gains condition (e) `contained-multi-carrier`
  (`fail-on-contained-multi`, default true; `contained-multi-threshold`, default 0) —
  conditions (a)–(d) and every existing predicate are unchanged.
- **Honesty posture unchanged.** A persisting containment stays exit 9; the `kind` enum,
  the exit-code table and CI (a)–(d) are unchanged; the new report/ledger/CI surfaces are
  additive-optional and schema-registered (A-030-1), and scenarios 030 does not touch
  produce byte-identical reports to 0.13.0 (SC-006).

## [0.13.0] - 2026-12-03

Feature 029 — **remediation path for permanently-contained zero-carrier
ambiguity**. Positioned as a remediation follow-up to 0.12.0: it gives the
frozen `contained-reambiguated` lane an honest exit without changing any
honesty semantics — nothing converges silently, nothing is guessed, no exit
code, finding kind, or pre-029 report byte changes.

- **Loud, actionable containment.** `report.json` gains the additive optional
  `containments` projection (count, per-class breakdown, conflicting titles,
  plan location, both remediation paths) and the human report renders a
  "Contained — Remediation Required" clause naming the task, its source
  location, the conflicting titles where stored, and how to fix it. Contained
  rows keep appearing in the existing `degradations` vocabulary with only
  additive `contained`/`containmentClass` attributes. A persisting containment
  stays exit 9 — no new code. CI gains condition (d)
  `contained-zero-carrier` (`fail-on-contained`, default true;
  `contained-threshold`, default 0).
- **Two ways out — and only two.** An edit to the spec (renaming the contained
  task OR a sibling) such that the recorded collision disappears un-contains
  the row on the next gated apply (`evidence-change`); `intent-release
  <intentId|taskUuid>` grants exactly ONE retry cycle consumed by the next
  gated apply (`operator-release`, ledger-only, zero tracker calls, pending
  across aborted runs, never self-renewing). Each trigger authorizes one cycle
  through the existing guarded-dispatch machinery; outcomes append to the
  append-only trail (`retry-cycle-landed`/`retry-cycle-recontained` with fresh
  evidence snapshots). Elapsed time, similarity, and engine probing remain
  non-triggers; multi-carrier and pre-029 legacy containments stay permanently
  frozen. Fully converged reports stay byte-identical to 0.12.0 (SC-005).

## [0.12.0] - 2026-12-02

Bug-fix escalation — **deterministically re-ambiguating creates are recognized
and contained** (feature 028). 0.11.0 taught indeterminate lanes to *heal*;
this release handles the lane that never can: a create whose every attempt
ends in the identical ambiguous outcome (the fleet's "one row, six weeks,
twenty-eight identical applies"). No honesty semantics change — nothing
converges silently, nothing is blindly replayed, unresolved lanes still exit 9
— and no exit code, finding kind, or projection shape is added.

- **Re-ambiguity is recognized, durably.** When a guarded re-dispatch
  re-observes the *same* ambiguity class the chain already holds, the run
  records it: `reAmbiguous`, `reAmbiguityCount`, an append-only observation
  `trail` linking the original classification — one atomic ledger act,
  crash-safe, readable across processes (contract C9). A first-time ambiguity
  carries none of these fields (C10.1.2): the machine distinction is
  presence, not prose.
- **One bounded alternate-channel search, then the frozen terminal.** Before
  containing, the engine makes ONE read-only search for a carrier that exists
  but is not identity-URL-referenced: a candidate-search capability where a
  port declares it (C11.1), else a run-shared bounded enumeration (C11.2.2 —
  the shipping adapter declares nothing, staying inside the frozen R12
  document allow-list). An identity CONFIRMATION heals the lane to the normal
  adoption posture (report-marked `viaAlternateChannel`); a failed search only
  annotates the trail; multi-carrier confirmation keeps 0.11.0's containment
  unchanged. Otherwise the row freezes terminal `contained-reambiguated` —
  never re-probed, re-dispatched, or reopened, with ZERO tracker requests
  attributable to the row on every later run (FR-014).
- **The report tells operators what to do.** Degradation findings for
  re-ambiguous rows gain additive attributes (`ambiguityClass`, `intentId`,
  `attemptCount ≤ 2`, `terminal`) and the cause appends
  "reproducible — observed N times (028 re-ambiguity; never transient)";
  exit stays 9 and the finding `kind` enum is unchanged (C10).
- **Long-title determinism has exactly two sanctioned end states.** The
  ~300-character-title investigation (FR-010) audited the client paths and
  found no client-side truncation — so no `titleCharLimit` option shipped.
  Instead the contract is behavioral and test-pinned: definite
  nothing-dispatched failures keep the replay-allowed posture and land
  deterministically; ambiguous wire shapes end reported-as-reproducible with
  the frozen terminal. An unexplained first-time-style repeat forever is
  structurally unreachable.

## [0.11.0] - 2026-12-01

Bug fix — **indeterminate creates can now heal** (feature 027). 0.9.0 made
ambiguous create outcomes *honest*; they were still *terminal forever*: a lane
whose create response was lost stayed contained on every later run even after
the issue demonstrably existed in the tracker. This release reconciles those
lanes on subsequent runs — without changing any honesty semantics: nothing
converges silently, nothing is ever blindly replayed, and unresolved lanes
still exit 9.

- **Ambiguity classes at record time.** A failed create is reconciled by
  canonical identity and CLASSIFIED: `zero-carrier`, `multi-carrier`, or
  `search-failure` — a failed carrier search is never again recorded as a zero
  result (the 0.9.0 `catch ⇒ zero` collapse was the root defect). The class,
  a sanitized cause, and an append-only transition trail land on the intent
  ledger row (additive fields; rows written before this release are untouched
  and keep the 0.9.0 posture byte-identically).
- **Cross-run adoption.** When a later gated run finds exactly one carrier
  carrying the task's canonical identity, it is adopted: the intent goes
  terminal `reconciled`, the task's subtree resumes that run, and the existing
  issue is NEVER recreated.
- **One evidence-guarded re-dispatch.** A recorded zero-carrier row whose
  identity is *still* absent may re-dispatch exactly once, gated on two fresh
  same-run zero observations (the second immediately before the dispatch)
  recorded on the ledger. The attempt rides a new spawned intent; an ambiguous
  or interrupted outcome hardens to permanent containment — a second
  re-dispatch is structurally impossible. A definite before-dispatch refusal
  stays replay-eligible for a later run.
- **Multi-carrier lanes are never guessed.** Two or more carriers sharing one
  identity permanently contain the lane; containment reports itself honestly
  (Degradations finding, exit 9) every run instead of silently skipping.
- **Run report:** applying runs that heal a lane carry the additive,
  absent-when-empty `reconciliations` projection (`carrier-adopted` /
  `guarded-re-dispatch-landed`) plus a `## Reconciliations` markdown section;
  the `plan-report` schema and the frozen state surface were amended
  additively (see `docs/contract-amendments.md`).
## [0.10.0] - 2026-12-01

Feature — **`<Feature_Name>: ` issue titles, on by default** (feature 026). Tracker
titles now present the feature identity: by default every created or updated issue
title is the derived title behind `<Feature_Name>: `, applied **exactly once** on every
derivation path (rule output → decoration → screening), never doubled, and stripped
first on render-back — the SPEC task line keeps the undecorated base.

- New workspace-wide key `issueTitlePreset` (default `"feature-prefixed"`; `"plain"` is
  the escape hatch that reproduces the 0.9.0 title bytes exactly). An invalid value
  refuses the whole run at config load with a named diagnostic (exit 3) — before any
  file read, parse, or tracker call; no silent fallback.
- Upgrade posture: existing checkpoints converge with ONE bounded, title-only update per
  task on first run (labeled `title-prefix-changed`, never a description or state
  change); flipping the preset is convergence-safe in both directions (one move per
  affected task, then zero). Checkpoints record `baseTitle`/`featureName` alongside the
  written title (amendments A-026-1/2/3 in docs/contract-amendments.md).
- Plan artifacts announce the exact write via the new optional per-entry
  `desiredTitle` (plan-report schema amendment; SC-005: the tracker title equals the
  planned one byte-for-byte).

## [0.9.0] - 2026-11-30

Feature — **apply-path defect repair + honest run outcomes** (feature 025;
fleet findings TLF-001 / TLF-002). Two silent-failure classes fixed at the
root, and any residual non-convergence now reports itself instead of
masquerading as success.

- **TLF-001 — checked creates land the resolved completion state.** The
  checked-create path passed the hard-coded literal `"done"` as the issue
  state type — rejected outright by the Linear API (TLF-001), which lost the
  created issue into the tracker default and, on ambiguous identities, into
  indeterminate containment. The engine now resolves the configured per-team
  completion state through the live workflow snapshot before recording the
  intent (new `resolveCompletionState`, same {id, name, type} contract as the
  lane path) and dispatches the REAL state type; the update and create seams
  in the tracker adapter gained the missing name-resolution pass (id → type →
  name), so a config-valid state name can never pre-dispatch-throw.
- A create refused BEFORE dispatch by a named `TrackerConfigError` (unknown
  workflow state) is now recorded terminal `failed` — never `indeterminate`,
  zero carrier reconciles (nothing was dispatched), and the intent stays
  replay-eligible: the next run re-attempts and lands. Genuine post-dispatch
  ambiguity keeps its indeterminate containment posture byte-identical
  (replay stays permanently prohibited, FR-012).
- **TLF-002 — plan entries are title-channel honest.** When a task re-key
  (adjacent block reorder) or retitle left the description in conflict, the
  plan dropped the title channel and the issue never caught up — 473-row
  classes of permanent non-convergence. `buildEntry` now evaluates the title
  channel AFTER branch selection: mutable cells (drift and conflict pushes)
  carry `title` alongside `description` in ONE `updateIssue` patch, and frozen
  cells (skip actions, marker renders, unresolved blocks) carry an explicit
  `title-deferred:*` label — never silent. A plan-level
  `title-channel-consistency` security assertion guards the invariant
  (re-keyed pairs converge in ≤ 2 rounds).
- **Honest runs:** a completed apply with ≥1 degradation — a lost create, an
  indeterminate containment, or a planned channel the apply pass could not
  write (e.g. a teammate advancing the issue mid-run) — now reports
  `status: "degraded"`, prints a `Degradations` section in the run report
  (JSON `degradations` projection included, per-field), fails the
  `convergence-honesty` assertion, and exits **9** (`RUN_DEGRADED`) after the
  unchanged counters and report paths. Fully converged runs are byte-identical
  to 0.8.0 (plain `applied`, exit 0, no section) — no false alarms.
- Docs: the published exit tables (`docs/cli.md`, command-surface contract)
  carry the new row 9; the run-report schema takes the additive
  `degradations` field (run reports only).

## [0.8.0] - 2026-11-26

Feature — **default-on task state mapping to Linear default issue states**
(feature 024). Spec Kitty lane moves now work with zero configuration: the
per-team `workflowStates.lanes` map gains a built-in default table resolved
at config load — `planned`/`claimed` → `Todo`, `in_progress`/`for_review`/
`in_review`/`approved` → `In Progress`, `done` → `Done`, and `Backlog` for
creates — so a zero-config team's mission lifecycle drives real Linear states
instead of reporting `lane-state-unmapped` for every lane. Configured
entries keep winning lane by lane; `blocked` stays unmapped until configured
(it has no Linear counterpart), and `canceled` requires a `canceled`-type
state (natively `Canceled`; `Done` serves when there is none).

- **BREAKING** — bootstrap runs now validate every configured lane target
  and workflow-state identity against the live team workflow BEFORE any
  write: a missing name or missing `completed`/`canceled` type category
  refuses the run with exit 3 (`StateMappingBootstrapError`), listing every
  gap with the team's available states and correction steps (sync mode keeps
  the 023 plan-time conflict finding). Teams whose configured states live in
  renamed columns must add the matching `workflowStates` entries or disable
  the mapping.
- The config-shape floor "every team declares ≥ 1 workflow-state identity"
  no longer rejects identity-light configs under default-on mapping — the
  materialized defaults satisfy it at load. It returns verbatim under an
  explicit mapping disable.
- Escape hatches restoring the exact 0.7 posture: `stateMappingEnabled:
  false` (root) or `teams[<key>].workflowStates.mappingEnabled: false`
  (per team) disable the defaults and the validation together;
  `lanes: null` requests no lane moves at all (`{}` is not the null).
- A bootstrap-created task whose lane later names a hidden (`ignoredTypes`)
  state resumes against its own issue after a state round-trip instead of
  creating a duplicate — the durable create-intent anchor records the issue
  before the state patch is issued, and a create resumed from an applied
  intent carries no state at all.

## [0.7.0] - 2026-11-24

Feature — **spec-kitty sub-task depth + event-log status authority**
(feature 023). Spec Kitty missions carry two more conventions the 0.6 adapter
ignored: `### Subtask Tnnn – Title` sections inside work-package documents
(with `subtasks:` rosters in front matter), and an append-only
`status.events.jsonl` lane-event log per mission. 0.7.0 honors both without
touching the flat default: at `maxTaskIssueDepth: 1` (the shipped default) a
work-package document still mirrors byte-identically to v0.6.0, with every
sub-task folded verbatim into its body.

- **Sub-task depth** (`src/parsing/depth.ts`, `src/engine/build.ts`) — at
  `maxTaskIssueDepth: 2` each `### Subtask Tnnn – Title` anchor becomes a
  child issue of its work-package issue (identity: mission + work-package id
  + bare `T` token; durable-only pairing, like the documents), the promoted
  span is holed out of the parent's mirrored body, and Activity-Log
  restatements never double-promote. Roster ids without a body anchor are
  reported as `subtask-no-anchor` exclusions at every depth — never issues,
  never silent drops. Toggling the cap is convergent: folding back to 1
  surfaces the former children as unmapped leftovers with zero
  archive/delete, and toggling back re-matches the SAME issues with zero
  re-creation (SC-005 posture, like 0.4's fold).
- **Event-log status authority** (`src/parsing/status.ts`,
  `src/engine/status-load.ts`, `src/engine/completion.ts`, apply lane) — the
  mission's `status.events.jsonl` is the SOLE status authority: the last
  qualifying line per `wp_id` (string `wp_id` AND string `to_lane` at top
  level; envelope/annotation/blank lines skip without poisoning order)
  decides an optional state move through the NEW per-team
  `workflowStates.lanes` map (nine lane names → workflow-state names, no
  built-in default, `LaneMapError` on a malformed map). A mapped lane patches
  the issue state (idempotent when the live state already matches) or rides
  the create; an unmapped lane leaves state untouched and reports
  `lane-state-unmapped`; a mapped name the team cannot resolve is a plan-time
  conflict finding, never a mutation-time surprise. `status.json` and
  front-matter `lane:` are never read; malformed log lines are counted into
  one report finding and their content never propagates; unknown `wp_id`s are
  named and ignored. Status text never enters mirrored content, and status
  files are never written back (plan-build read-only, Principle I). Lane
  state changes append the additive history kind `lane-changed` (A-023-3;
  frozen kinds unchanged, `checkbox-changed` never reused for lanes).
- **Artifact-folder hygiene** (`src/discovery/adapters/spec-kitty.ts`) — the
  collection gate narrows to direct children of `kitty-specs/<mission>/tasks/`
  (plus the nine legacy lane folder spellings) while the broad claim stays:
  per-WP artifact sub-folders and `tasks/README.md` remain spec-kitty-claimed
  documentation and yield zero tasks at every depth; a duplicated
  `work_package_id` inside a review artifact can no longer collide with the
  canonical document's identity (C2.4 refusals disappear with it).
- **Upgrade note** — no task identity changes at the flat default: existing
  0.6.0 deployments see zero description churn and zero new issues on the
  first 0.7.0 run; only repositories with artifact sub-folders change
  behavior, and only by STOPPING syncing artifact files that should never
  have been issues (their stale issues surface as unmapped leftovers for
  operator cleanup — nothing auto-deletes, same posture as 0.6.0's roll-up
  note). Opt-in depth 2 and lane mapping are per-configuration; both default
  off.
- **Documentation** — README adapter row + Spec Kitty subsection,
  [docs/framework-adapters.md](docs/framework-adapters.md) (claim vs. collect
  split, sub-task promotion/folding, `statusEventFileName`),
  [docs/configuration-reference.md](docs/configuration-reference.md)
  (`maxTaskIssueDepth` document interplay, `workflowStates.lanes` with no
  default, absent-by-default posture); governance records and the amendment
  ledger (A-023-0…A-023-3 + supersessions) in
  [docs/contract-amendments.md](docs/contract-amendments.md).

## [0.6.0] - 2026-11-21

Defect correction — **spec-kitty work-package documents are the task source**
(feature 022). The 0.5.x spec-kitty adapter synced the checkbox lines of the
roll-up `kitty-specs/<mission>/tasks.md` and excluded the per-work-package
`tasks/` folder — inverting Spec Kitty's actual convention. A roll-up line is
an index fragment, not a task: syncing them produced issue swarms of
context-free fragments while the fully detailed work-package prompts were
never synced.

- **Work-package document task source** (`src/discovery/adapters/spec-kitty.ts`,
  `src/parsing/document.ts`) — each `kitty-specs/<mission>/tasks/**/*.md`
  document is ONE task: identity is the mission plus the work-package id
  (front-matter `work_package_id`, else the leading `WP<digits>` file-name
  token), the title cascades front-matter `title:` → first body heading →
  readable file slug, and the mirrored issue content is the document verbatim
  minus its leading front matter. The roll-up stays claimed — as documentation
  yielding zero tasks. Documents are never written back: no confirmation
  prefix, no landed line.
- **Durable-only pairing** (`src/matching/`) — document-kind tasks match a
  tracker issue only through the durable sync-state anchor; title/local-id/
  container heuristics never pair them, at any confidence configuration.
- **Upgrade identity note (users of the roll-up-era syncs)** — every task
  identity changes on the first sync after the upgrade: the previously synced
  roll-up-line issues no longer match anything and are surfaced as
  stale/unmapped for operator cleanup; nothing deletes them automatically.
  The work-package documents create fresh issues with the corrected identities
  and subsequent runs are idempotent. Two missions' `WP01` documents stay two
  distinct tasks.
- **Documentation** — README adapter row and Spec Kitty section,
  [docs/framework-adapters.md](docs/framework-adapters.md) spec-kitty
  narrative, and Requirement 7 in [specs/requirements.md](specs/requirements.md)
  describe the corrected model (022 contracts C0–C8; amendments A-022-0…A-022-4).

## [0.5.0] - 2026-11-21

Feature release — **per-task splitting of Kiro implementation-plan files**
(feature 021) is the headline and carries the release's only behavior
change: a recognized task file whose only heading is a leading title
(`# Implementation Plan`) no longer collapses into one giant issue. Each
top-level checkbox task becomes its own task with its own description
region, and the title heading itself becomes one task titled after the
heading.

- **Document-title heading rule** (`src/parsing/extract.ts`) — a single
  leading title-only heading is no longer a hierarchy anchor: checkbox
  tasks beneath it stay at the default task-depth allowance, the heading
  becomes the plan's title task, and orphan adoption never attaches tasks
  to it. Heading-driven and heading-less files are unchanged (contract
  C1–C3; pinned corpora byte-unchanged).
- **Heading-id grammar amendment** (`src/config/defaults.ts`,
  `src/parsing/content.ts`) — a word-form heading identifier must contain
  at least one digit, so prose titles like `# Implementation Plan` no
  longer read as `Task` ids; dotted-numeric ids (`4.1`) are now captured
  with whitespace-only separators, restoring real local ids for
  sub-numbered plan steps.
- **Identity note (users of the broken shape)** — tasks previously hidden
  inside the giant issue get corrected id seeds on the first sync after
  the upgrade, so they create fresh issues; the old giant issue is no
  longer matched and should be deleted manually or via the stale-issue
  report. Subsequent runs are idempotent.
- **Documentation** — README adapter row,
  [docs/framework-adapters.md](docs/framework-adapters.md) kiro section,
  and [docs/configuration-reference.md](docs/configuration-reference.md)
  (`headingIdGrammar`, id-span capture) describe the amended behavior.

## [0.4.0] - 2026-11-19

Feature release — **task-depth folding** (feature 020) is the headline and
carries the release's only behavior change: `maxTaskIssueDepth` ships with
the built-in default `1` (flat board), so consumers who want sub-issues at
every depth must now set `64` explicitly (details below). Also lands the
exhaustive configuration reference and a README token-default correction
(documentation only).

- **Configuration reference** (`docs/configuration-reference.md`) — a new
  exhaustive catalogue of every configuration parameter (the complete
  `ResolvedConfig`, the additive `queue` group, and the `mcp` launch keys)
  with its intelligent default, validation bounds, and notes; linked from
  the README's Documentation list. Documentation only — no behavior change.
- **README token-default correction** — the history-page and MCP HTTP bearer
  defaults are the tool-id-derived names `TASK_LINEAR_SYNC_WEB_TOKEN` /
  `TASK_LINEAR_SYNC_MCP_TOKEN` (`src/config/defaults.ts`), not the shorthand
  previously printed.
- **Task-depth folding** (`src/parsing/depth.ts`) — the new optional config key
  `maxTaskIssueDepth` (integer, 1–64) caps how deep in the task tree tasks
  become their own Linear issues. The built-in default is `1` — a flat board:
  only depth-1 tasks become issues and deeper nested checklist lines fold
  verbatim into the nearest surviving ancestor issue's mirrored description,
  recorded under the new `depth-folded` parsing exclusion reason; an invalid
  value is refused at the parsing entry with a named diagnostic (CLI exit 3).
  Behavior change for existing consumers: pre-feature behavior — sub-issues
  at every depth — is restored by explicitly setting
  `maxTaskIssueDepth: 64` (effectively unlimited).

## [0.3.1] - 2026-11-13

Release-pipeline only — the publish stage now classifies registry refusals
deterministically, a taxonomy earned during the v0.3.0 first-publish
sequence. No CLI or library behavior changes.

- **Publish-failure taxonomy** — credential refusals (E401/E403 →
  `PUBLISH_FORBIDDEN`) and interactive-OTP interceptions (EOTP →
  `PUBLISH_2FA_REQUIRED`) are now reported as pre-write refusals: nothing
  reached the registry, so fixing the token then retrying is safe. Only
  genuine transport interruption keeps `PUBLISH_AMBIGUOUS` with its
  reconcile-before-retry guidance; existing-version collisions remain
  `PUBLISH_REJECTED`.
- **First-release token guidance** (`docs/release-process.md`) — npm removed
  classic automation tokens in December 2025; the one-time setup now
  specifies the exact Granular Access Token shape (Read And publish, All
  packages, Bypass 2FA, no IP allowlist), each requirement tied to the real
  refusal it prevents, and every publish verdict code routes to its repair.

## [0.3.0] - 2026-11-11

Two more built-in framework identities ship in this release — `spec-kitty`
and `spec-superpower` — alongside the docs consolidation (016) and the
documentation-truthfulness audit and guard suite (019) that made the README,
`specs/requirements.md`, and the adapter registry state only what the code
actually ships.

- Feature 018 — `spec-superpower` ships as the sixth built-in, default-enabled
  framework identity: dated plan files beneath the plans root
  (`docs/superpowers/plans/`) are discovered and claimed, one task per
  `Task N:` heading, every `- [ ] **Step N: …**` checkbox mirrored verbatim
  into the task's issue description and never parsed as a task, and
  date-stripped plan filenames derived as feature names — with file-scoped
  identity seeds so same-name plans on different dates can never cross-match
  (no agent-hook scaffold; installation refuses this identity). Three contract
  amendments land in lockstep (docs/contract-amendments.md): **A-018-0**
  widens the frozen `FrameworkId` union and its mirrored enums/enumerations;
  **A-018-1** narrows discovery's zero-match fallback — an unclaimed file is
  omitted instead of silently absorbed by `generic`; **A-018-2** adds the
  whitelisted `identityFileScope` parse-adapter member without touching the
  frozen seed layout. README, `specs/requirements.md` (Requirement 7 and the
  framework glossary), `docs/framework-adapters.md`, and
  `docs/configuration.md` document the new identity in the same change
  (FR-013); the framework-consistency suite pins README ⇄ requirements ⇄
  registry agreement throughout.
- Feature 017: `spec-kitty` is a real built-in adapter and the seventh syncable
  framework identity, alongside `kiro`, `spec-kit`, `open-spec`, `bmad`,
  `spec-superpower`, and `generic`. Spec Kitty missions are discovered with zero configuration: a task
  file beneath `kitty-specs/` is `spec-kitty` with no sibling-document
  requirement, the mission directory is the feature name, the id printed at the
  start of a checklist line (`- [ ] T001 Create the scaffold`) is the local task
  id, `## Work Package WPnn: …` headings group subtasks into phases without
  becoming tasks themselves, the template/prose sections carry no tasks, and
  `[P]` / `[Pn]` / `[USn]` capability tags stay verbatim in the task file and
  mirrored issue bodies while disappearing from derived titles and issue titles.
  The generated `kitty-specs/<mission>/tasks/` agent-prompt directory is excluded
  from discovery for every adapter, and `install-agent-hook --framework
  spec-kitty` refuses with zero writes like any identity without a template.
  Two optional adapter grammar members (`checklistIdPattern`, `titleTagPattern`)
  and a whole-segment `*` in exclusion entries come with it; every pre-existing
  identity is unchanged byte-for-byte. This supersedes the docs-only removal
  note below — `spec-kitty` now exists in code, so the consistency suite's
  fabricated-name pin moved to a name no feature ships (`spec-fluffy`).
- Docs: framework support consolidated on the code's actual built-in set
  (`kiro`, `spec-kit`, `open-spec`, `bmad`, `generic`). The README previously
  advertised adapters for `spec-kitty` and `spec-superpower`, which never
  existed in the code; it now documents per-framework discovery behavior for
  every built-in adapter, the real selection precedence, the custom-adapter
  lane (discovery-only — the sync surface admits only the built-in
  identities), and truthful config keys (`taskFilePatterns` /
  `specsBaseDirectories` replace the invented `tasks.filename_patterns`).
  `specs/requirements.md` Purpose and the `Supported_Framework` glossary
  align with the same boundary; a new contract suite pins README ⇄
  requirements ⇄ adapter-registry agreement so the three cannot drift.
- Docs: documentation-truthfulness audit of every framework-behavior claim
  across README.md, the framework docs, and requirements.md — 99
  evidence-backed entries in `specs/019-speckit-doc-truthfulness/audit.md`.
  The README Spec Kit section no longer promises issue tags, dependency
  edges, per-folder milestones, or sync on every commit (the managed hooks
  are `pre-push` + `post-merge` by default); mapping durability is now told
  as the visible `[KEY-N]` reference token plus the issue's sync-attachment
  anchor — no in-file marker line. The delivery-state enumeration reads as
  your team's Linear state, the "every convention is a configuration key"
  overclaim is narrowed to `taskFilePatterns` / `specsBaseDirectories`, and
  the heading-grammar examples match the shipped single-token capture (a
  plain `- [ ] T001 …` checkbox line syncs with the ordinal identity
  fallback — routed as follow-up FU-001). The sweep was then extended over
  the merged 017/018 frameworks: the shipped-adapter count and the
  `spec-kitty` feature-name derivation now match the seven-adapter registry,
  the `checklistIdPattern` / `titleTagPattern` overclaim is narrowed to the
  programmatic `overrides.adapters` lane (neither has a config-file key),
  and a stale "other five rows" count is corrected. A new `doc-truthfulness`
  guard suite (29 checks) pins the corrected wording, preserves
  unimplemented requirement mandates until FU-002/FU-003 land, and
  self-checks the audit record itself.

## [0.2.0] - 2026-11-06

As-built preview baseline. The 014 hardening program promotes the
sync-history web page and the MCP agent-tool surface to `stable`; the package
publish tooling ships its first release from this entry.

- Core engine: discovery → parse → route → match → sync with journaled apply
  and rollback (`task-linear-sync`, `task-linear-sync/engine`).
- Operator CLI: twelve commands under `task-linear-sync` (plan/check read-only,
  bootstrap/sync gate-guarded; `--version` reports the package version).
- Background queue and git hooks (post-commit / post-merge / post-rewrite);
  the `worker` command drives deferred sync passes.
- Read-only sync-history web page and its `./history-server` component
  (`task-linear-sync/history-server`) — status `stable` (014).
- MCP agent tools over stdio and HTTP bearer mode (`task-linear-sync/mcp`) —
  status `stable` (014).
- CI enforcement: the composite action `./.github/workflows/ci-drift-action`
  with fail-closed defaults scanning and the drift-check lane.
