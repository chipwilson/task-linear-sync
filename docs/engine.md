# Sync Engine (`task-linear-sync/engine`)

Feature 008 — the single gated sync core. The engine composes discovery (003), parsing
and rendering (004), routing and titles (005), matching (006), and the tracker port (007)
into the frozen `SyncEngine` contract of 002 (`specs/002-core-domain-contracts/contracts/
engine-gates.md`, mirrored in `src/ports/engine.ts`): `buildSyncPlan` → `applySyncPlan` →
`rollbackRun`. Behavior is normative in [`specs/008-sync-engine-apply-rollback/contracts/`](
../specs/008-sync-engine-apply-rollback/contracts/README.md) — this page is the usage tour,
not the authority. `applySyncPlan` is the **only** mutating entry point in the package
(constitution V), and the module adds **zero runtime dependencies** (research R1).

## Subpath usage

```ts
// The composition root — the one engine entry point.
import { createSyncEngine } from "task-linear-sync/engine";
import type { EngineOptions, KeyProvider } from "task-linear-sync/engine";

// The frozen contract the engine implements (002 — imported, never reshaped).
import type {
  SyncEngine,
  EngineDependencies,
  BuildPlanOptions,
  ApplyResult,
  RollbackResult,
} from "task-linear-sync/ports";
import type { GateRequest, GateFailure } from "task-linear-sync/gates";
```

The barrel also exports the engine's building blocks for the surfaces that legitimately
reuse a single stage — `classifyTask`, `resolveConflictAction`, the FR-004 default maps
(`bootstrapConflictDefaults` / `syncConflictDefaults`), `synthesizeConflictMarkerBlock`,
the normalization-profile registry, the default security screener, and the report helpers
(`persistPlan`, `writeRunReportWithMarker`, …). Reuse of a helper never creates a second
mutation path: only `createSyncEngine` composes the mutating pipelines.

## Construction

```ts
const engine: SyncEngine = createSyncEngine(
  { port, config, state, clock, screener }, // EngineDependencies — the frozen injectable five
  { keyProvider },                          // EngineOptions — all fields optional
);
// never throws at composition; resolution of options happens once here
```

`EngineDependencies` (`task-linear-sync/ports`) is the totality of the engine's reach:

| Field | Type | Notes |
| --- | --- | --- |
| `port` | `LinearPort` | 007 real port in production; the fake in tests — the engine never touches transport, credentials, or GraphQL |
| `config` | `ResolvedConfig` | 002 frozen config — routing tables, confirmation key, conflict maps, `toolId`, manifest settings |
| `state` | `StateStore` | owner-only state directory **outside** the repository working tree; placement violations abort |
| `clock` | `Clock` | injected time — every `at`/`generatedAt`/expiry stamp; deterministic in tests |
| `screener` | `SecurityScreener` | constitution II gate over every propagated string; overridable via `EngineOptions.screener` |

`EngineOptions` (implemented in `src/engine/options.ts`):

| Option | Default | Semantics |
| --- | --- | --- |
| `keyProvider` | `envVarKeyProvider(config)` | manifest/step-journal key source, keyed by `config.manifestKeyId`; the default reads the env var **named by** `config.manifestKeyEnvVarName` (derived from `toolId` — default `TASK_LINEAR_SYNC_MANIFEST_KEY`), accepting 64-char hex or 32-byte base64. Returning `null` ⇒ key unavailable ⇒ the run aborts before any manifest I/O — never an unsealed run |
| `normalizationProfiles` | none | registry extension for description-normalization profiles; the built-in `"default"` profile (config alias `"standard"`) is always present; unknown names fail loudly, never silently fall back |
| `journalingEnabled` | `true` | `false` (or `config.auditManifestEnabled: false`) ⇒ applies run unjournaled and `rollbackRun` refuses `MANIFEST_UNJOURNALED` |
| `screener` | `deps.screener` | ruleset/screening override (research R12) |

## Lifecycle: plan → apply → rollback

### `buildSyncPlan({ repositoryRoot })` — read-only (constitution I)

Seven stages (`contracts/engine-pipeline.md`): discover + parse (003/004) → route + derive
titles (005) → match over `port.listIssues` (006) → mode selection + three-way
classification against the checkpoint store → conflict-action resolution from the mode's
map → assemble the `Plan` (`derivePlanId`; structurally excludes raw bodies and
descriptions) → persist `plans/<planId>.json` + the plan report under
`reports/<runId>/`. Zero tracker mutations, zero repository writes.

Mode selection is presence-based (data-model §2): **no checkpoints ⇒ bootstrap** (the
built-in `bootstrapConflictMap` — every conflict type to `overwrite-linear`; a normalized
side-vs-side difference is `both-changed`; matched converged tasks seed checkpoints on the
first apply); checkpoints present ⇒ **sync** mode.

Classification is two predicates against the single stored baseline hash (R3):
`linear-changed` (tracker moved), `spec-changed` (spec moved), `both-changed` (both) —
formatting-only drift normalizes to identical text and is **never** a conflict (SC-002).

### `applySyncPlan(plan, gates)` — THE single mutating entry

The frozen enforcement order (all gate failures are reported together, before anything
else happens):

```
gates(applyFlag ∧ confirmationKey exact ∧ lowConfidence accepted ∧ planReference)
  ⇒ ApplyResult{ status: "refused", gateFailures }      [no lock, no mutation]
→ advisory lock                                          ⇒ LOCK_HELD refusal
→ plan-stability re-check (validatePlanReference + per-issue snapshot re-fetch)
  ⇒ drift aborts with zero mutations                     [PLAN_REFERENCE_* / integrity]
→ journal complete-before-first-mutation (sealed manifest + step journal)
→ mutations — parents before children, same-parent siblings in reversed working order
  screen → precondition re-check → mutate → journal step → history append
→ checkpoint store write (atomic, last) → run report + last-run marker → lock release
```

The frozen `GateRequest` and its refusal vocabulary (no engine-local codes exist —
`GateFailureCode` is closed; every failure carries a sanitized `detail`):

| `GateRequest` field | Failure code when unsatisfied |
| --- | --- |
| `applyFlag: true` | `APPLY_FLAG_MISSING` |
| `confirmationKey` — must match `config.confirmationKey` exactly | `CONFIRMATION_KEY_MISMATCH` |
| `acceptLowConfidence: true` when `plan.lowConfidencePresent` | `LOW_CONFIDENCE_NOT_ACCEPTED` |
| `planReference` — the `planId` of the persisted plan (`plans/<planId>.json`) | `PLAN_REFERENCE_UNKNOWN` (no stored plan) / `PLAN_REFERENCE_STALE` (guards broken: file-hash or HEAD drift) |
| — (apply/rollback environment) | `LOCK_HELD`, `MANIFEST_EXPIRED`, `MANIFEST_UNJOURNALED` |

Screening is enforced at every outbound string (port writes, payload/history fields,
file writes, journal material): a `blocked` finding means the string is **never
transmitted** — the operation fails with the finding categories only, never the content.
Created issues carry `intent-before-attempt` (data-model §8): indeterminate creates are
recorded and **never blindly replayed**. Feature 030 made the pre-create re-check one
shared **carrier-uniqueness gate** (C16): every dispatch leg — first create, the 027
guarded re-dispatch, spawned-intent landing, later-run re-attempts after a search
failure — passes the SAME gate function, a pure function of THIS run's carrier
observations and its per-run claim registry (C16.2): a canonical title with an observed
(or self-claimed) carrier cannot be dispatched again, and the row follows ordinary
classification (exactly one carrier ⇒ adopt; ≥ 2 ⇒ multi-carrier containment, C17; zero ⇒
the 029 zero-carrier path) — never blind creation, never winner-picking. Absence still
requires the positive same-run proof: search failure, timeout or budget exhaustion never
counts as absence, so a run following a timed-out search re-observes instead of creating
a second carrier (the reversal 030 US2 exists for). The gate never REPAIRS an
out-of-band collision — imported or pre-engine duplicates classify multi-carrier and
contain with zero touches to either carrier — and it adds no exit code, finding kind or
report field (C16.4.2): blocked dispatches surface through the existing vocabularies.
Feature 027 added cross-run healing: an
indeterminate intent carries a record-time ambiguity class (`zero-carrier` /
`multi-carrier` / `search-failure`) and a resolution lifecycle (`re-resolvable` →
`reconciled-by-adoption`, `guarded-re-dispatch-granted`, or `permanently-contained`).
On a later gated apply a `re-resolvable` row gets ONE identity probe: exactly one
carrier ⇒ adopted (row goes terminal `reconciled`, subtree resumes, nothing is
recreated); two or more ⇒ permanently contained (never guessed, never re-probed);
zero with recorded zero-evidence ⇒ the ONE evidence-guarded re-dispatch — two fresh
same-run zero observations, the second immediately before a single dispatch that rides
a NEW spawned intent. An ambiguous outcome of that guarded attempt hardens:
a second re-dispatch is structurally impossible. Feature 028 gives that hardening a
diagnosis and a bound: when the guarded attempt re-observes the SAME ambiguity class the
chain already holds (the classic zero-carrier "identical loss every apply"), the run
records durable recognition (`reAmbiguous`, `reAmbiguityCount`, an append-only re-ambiguity
`trail` with the linked original row), makes ONE bounded read-only alternate-channel search
for a carrier that is observable but not identity-URL-referenced (candidate-search capability
where declared, else a run-shared bounded enumeration — contract C11), then freezes the row
terminal `contained-reambiguated`. An alternate-channel identity CONFIRMATION heals the lane
to the normal adoption posture (the report marks it `viaAlternateChannel`); a failed search
only annotates the trail and never terminates; multi-carrier confirmation keeps the 027
containment unchanged, never re-ambiguity-labelled. Frozen rows never re-probe, re-dispatch,
or reopen: every later run emits the identical honest `failed` cell with ZERO port calls for
the row, the cause reading "… reproducible — observed N times (028 re-ambiguity; never
transient)". Rows written
before feature 027 carry no class, are never re-classified or re-probed, and keep the
0.9.0 containment posture byte-identically. New-class contained rows surface an honest
`failed` cell (and a Degradations finding) every run they are walked — unresolved
indeterminates are degradations, not silences. Feature 029 gives a permanently-contained
**zero-carrier** row an honest exit without weakening the freeze: exactly two things
un-contain it, and only on a gated apply — an **evidence-change** (a source edit, renaming
the contained task OR a sibling, such that the plan's current derived title collides with
nothing and the containment actually RECORDED a sibling collision — the collision's
disappearance is the evidence, C14.1.4/Q1) or an **operator-release** (`intent-release`
appends one `release-recorded` trail entry; the next gated apply consumes it exactly once,
`release-consumed`, same idempotency key — a refused or aborted run leaves it pending, a
consumed release never self-renews). One trigger authorizes exactly ONE retry cycle in the
same apply via the 027 guarded-spawn pattern; the cycle outcome is appended append-only as
`retry-cycle-landed` or `retry-cycle-recontained` — the latter carries a FRESH collision
snapshot (escalation always names the newest, C12.4.2) while the first containment's
`containment` evidence block is never re-pointed. Feature 030 narrows the multi-carrier
freeze to the rows that actually hold duplicate risk: a multi-carrier row whose NEWEST
evidence snapshot stores structured `carriers` gains exactly the same two exits — an
**evidence-change** (a source edit renames the row's current derived title away from EVERY
recorded carrier title, so what collided is provably no longer what competes, C17.3.1) and
an **operator-release** (`intent-release` accepts evidence-bearing multi-carrier rows on
the same one-cycle semantics, C17.4). A retry cycle on a multi-carrier row that re-observes
≥2 carriers re-contains loudly with a fresh snapshot; exactly 1 carrier adopts through the
027 adoption path; zero carriers transitions the row `reclassified-zero-carrier` — it
becomes a zero-carrier row keeping ONLY the release exit (C17.5, no same-run re-dispatch).
What NEVER lifts: multi-carrier rows WITHOUT structured carrier evidence — legacy rows and
pre-030 era rows counted only in the prose cause (the freeze is total for them, FR-010,
C17.6.3) — pre-029 legacy containments (the absent
`containment` block IS the era marker — no un-containment, no release, forever, Q3), and
elapsed time, similarity scoring, or engine-driven probing are never triggers. A persisting
containment stays honestly degraded (exit 9) with the "Contained — Remediation Required"
clause naming the task, the plan location, the conflicting titles where stored, and the
remediation paths ACTUALLY available (both for evidence-bearing rows; none promised for
evidence-less ones, C18.1.2). Landed `overwrite-spec` markers are the
research-R4 git-style block embedding the LOCAL section body then the TRACKER
description — the tool-managed mirror region is the section body below the task line,
never the task line itself — and a section carrying unresolved markers is frozen:
`skip-unresolved`, bytes byte-stable across arbitrary intervening runs (SC-004).

`ApplyResult.status` is `"applied"`, `"degraded"` (feature 025: the run COMPLETED but
≥1 cell did not converge — a failed/indeterminate create or a planned, not-applied
channel; the run report's `Degradations` section names every one, and the CLI exits 9),
`"aborted"` (a `fail`-mapped cell stops the run
before the next mutation — applied steps stay rollback-able; no automatic rollback), or
`"refused"` (gates). Either way `reportPaths` names the run's report pair and
`last-run.json` carries the outcome marker.

Feature 032 widens `degraded` exactly once: a run that receipts an accepted create the
tracker later proves ABSENT reports `acceptedCreateLosses` (schema amendment A-032-1,
`specs/032-accepted-create-receipts/contracts/run-report-accepted-create-losses.md`) and
exits 9 through the SAME mapping — there is no new exit code. The commit path never
claims what it cannot record ("no record, no claim"): an accepted create response is
written to `receipts/<intentId>.json` BEFORE the intent may reach `confirmed-created`,
and a receipt the run cannot write leaves the intent `indeterminate` UNCLASSIFIED
(permanent containment, never re-dispatched). After the mutation pass the run reads
back its receipts (≤ 1 `getIssue` each; view ⇒ `present`, null ⇒ authoritative
`absent`, throw ⇒ `read-failed` — never absence); a later run's PRE-APPLY pass re-reads
unresolved receipts only (≤ 1 each), closing them with the informational
`create-delayed-visibility` marker on an absent ⇒ present turn. A loss entry REQUIRES
both halves (durable receipt + successful absence read); unknowns (`create-unverified`)
blame nobody and never degrade. The projection is ABSENT — never empty — on runs with
zero loss and zero unknowns, so untouched reports stay byte-identical (FR-015).

The 032 amendment (A-032-2, same contracts C3.7/C4.5) attributes multi-carrier
observations: every carrier entry a containment snapshot persists gains the derived
`receipted` boolean — `true` ⇔ the carrier's durable `issueId` matches an accepted-create
receipt of the CURRENT run (this run created it: duplicate-storm responsibility with the
dispatch path), `false` ⇒ external or predates this run (reported with its identifier and
observed title, never repaired, never touched). Attribution is derived at observation
time and frozen into the snapshot; later runs never re-derive, and pre-amendment snapshots
stay byte-identical. Such a run's `acceptedCreateLosses` projection gains the optional
`duplicateCarriers` breakdown (`{count, receiptedCount, entries[]}`, present iff this
run's dispatch gate observed ≥1 multi-carrier identity — a breakdown-only projection is
legal). CI condition (f) counts `count + duplicateCarriers.receiptedCount`; unreceipted
duplicates are an environment-condition signal, never a gating input. The breakdown never
degrades the verdict — the existing containment already does that honestly.

### Conflict resolution matrix (defaults, FR-004)

| Conflict type | bootstrap mode | sync mode | Effect of the sync-mode action |
| --- | --- | --- | --- |
| `linear-changed` | `overwrite-linear` | `overwrite-spec` | marker block into the section (render-file); issue untouched |
| `spec-changed` | `overwrite-linear` | `overwrite-linear` | screened rendered region pushed (update-issue); spec file untouched |
| `both-changed` | `overwrite-linear` | `report-only` | nothing on either side; one `conflict-detected` history event |

Every entry is independently overridable through the frozen config merge
(`bootstrapConflictMap` / `syncConflictMap`). `prefer-newer` resolves recency and
degrades to report-only when recency is indeterminable (US1 AC6); `skip` records only;
`fail` aborts. Checkbox movement maps through the completion table **independently of the
conflict machinery** (`checkbox-changed` + `update-issue(stateTypeId)`). The normative
table is [`contracts/conflict-resolution-matrix.md`](../specs/008-sync-engine-apply-rollback/contracts/conflict-resolution-matrix.md).

### `rollbackRun(runId)` — resumable, guarded, total restoration

Reverse-order walk of the journaled run (`contracts/journal-rollback.md` §2–§4), refusing
before any mutation when the run cannot be trusted:

| Condition | Refusal (`RollbackResult.refusal.code`) |
| --- | --- |
| journaling off / no journal artifacts | `MANIFEST_UNJOURNALED` |
| clock past `config.manifestExpiryDays` (strict `>`) | `MANIFEST_EXPIRED` |
| envelope tamper (tag check fails) | refuses with **no plaintext** exposure |

Per-step guards halt the walk with `status: "partial"` and a `conflict-halted` step state
when live state matches neither the before- nor after-snapshot; a completed walk ends
with every step `rolled-back` and `status: "rolled-back"`. Restoration is total —
repository files byte-equal to their journaled backups, issue fields reverted, checkpoint
entries restored (or removed when the run created them), created issues **archived, never
deleted** — while history is **never rewound**: pages are retained, prior events are
never altered, and exactly one `rollback` event per affected task references the reversed
opIds (FR-016, SC-003). Interruption at any step is safe: rerunning `rollbackRun(runId)`
resumes and never repeats a completed step (FR-014). The rollback is itself a run: it
writes its own report and `last-run.json` marker under its own deterministic run id.

## Container suppression (`containerIssuePolicy`, 036)

CONTAINER entries — the document-title heading draft (a spec-kit file's `# Tasks: …`
header plus its metadata block, tagged `documentHeader` under EVERY adapter), structural
rollups, and id-LESS group headings — never become tracker content under the shipped
default (`containerIssuePolicy: "suppress"`). Recognition happens at cell assembly, AFTER
matching and title derivation and BEFORE action assignment and gate arming; the cell stays
in the plan for honest accounting with `decision: "suppressed-container"` and a
`containerKind` (`document-header` precedence over `rollup`/`group`), while every mutation
channel is cleared: `changedFields: []`, no expected markdown, no title-drift labels, no
`unresolvedConflict`, `lowConfidenceGateStatus: "passed"`. At apply, a suppressed cell
performs ZERO port calls and ZERO repository writes (including `[KEY-N]` line-ref
render-back) and is never journaled — so the rollback ledger stays an accurate undo log.
Children of a suppressed parent are NOT pruned: they sync (flat) because the container
intentionally lands no issue.

The four-cell matrix (036 research R3): `headingTaskPolicy` (grouping/structure at
PARSE time) × `containerIssuePolicy` (tracker disposition) are orthogonal — grouping
stays `headingTaskPolicy`'s alone. ID-bearing work headings (`## 2.1: Create schema`)
name actual work in the task-id vocabulary and stay in the ordinary decision lane under
BOTH policies (FR-003).

Pre-existing container issues (teams that synced before 036) keep matching through the
durable identity anchor and surface READ-ONLY as **cleanup candidates** in the report's
`suppressedContainers` ledger (`cleanupCandidate: true` + `issueId`/team/project, plan AND
run reports alike). The ledger is informational: it never changes `check`/CI exit
semantics, arms no gate, joins no duplicate-title census, and transmits nothing — "The
tool MUST NOT close, delete, archive, or otherwise destructively mutate a cleanup
candidate; cleanup is operator-driven only" (036 FR-007). A title-lane pairing without a
durable carrier is never flagged as a candidate.

`containerIssuePolicy: "issues"` is the escape hatch: the pre-036 ordinary decision lane,
byte-for-byte (the 031 structural suites pin it), apart from the display-only
`documentHeader` tag that rides plan entries under BOTH policies.

## State-directory artifacts

Everything the engine writes lands in the `StateStore` (never the repo tree except
planned `render-file` operations):

| Artifact | Path | Posture |
| --- | --- | --- |
| checkpoint store | `sync-state.json` | plain JSON; one checkpoint per task with a completed sync |
| stored plan | `plans/<planId>.json` | the `StoredPlan` the `planReference` gate reads back |
| run/plan reports | `reports/<runId>/report.json` + `report.md` | JSON conforms field-for-field to the frozen [`plan-report.schema.json`](../specs/002-core-domain-contracts/contracts/plan-report.schema.json); markdown is screener-passed (no raw bodies/descriptions). Feature-028 additive optional fields are schema-declared (A-028-2): `degradations.entries[].reAmbiguous`/`reAmbiguityCount`/`ambiguityClass`/`intentId`/`attemptCount`/`terminal` and `reconciliations.entries[].viaAlternateChannel` — the `kind` enum, section presence rules, and exit map are unchanged, and the cause SENTENCE remains NOT a matching surface. Feature-029 additive surfaces are schema-declared (A-029-1): the top-level `containments` section (`count`, `byClass`, `entries[]` with `class`, `terminal?`, `conflictingTitles?`, `planRef?`, `remediation`, `note?`, `reAmbiguityCount?` — PRESENT iff ≥1 contained intent is observable, ABSENT-not-empty otherwise) and the contained attributes `contained`/`containmentClass` on existing `create-indeterminate` entries; the `kind` enum and exit map stay unchanged, and a fully converged run's report is byte-identical to pre-029 (FR-011). Feature-030 additive surfaces are schema-declared (A-030-1): `containments.entries[].carriers?` (`{ issueKey, title }[]`, newest evidence snapshot stable-sorted by issueKey, emitted ONLY for multi-carrier rows whose newest snapshot stores them — never fabricated, zero tracker reads), and the `remediation` vocabulary now reflects reality per row (both paths for evidence-bearing multi-carrier and reclassified rows, `[]` for evidence-less and legacy rows, C18.1.2); the `kind` enum, exit map and every pre-030 field stay byte-identical, and an untouched scenario's report is byte-identical to pre-030 (C18.4.1) |
| audit manifest | `manifests/<runId>.json` | frozen 002 shape, AES-256-GCM sealed envelope, expiry per `config.manifestExpiryDays` |
| step journal | `runs/<runId>/journal.json` | 008-local sealed envelope carrying the per-step before/after snapshots the frozen manifest shape cannot (research R9 — documented amendment candidate) |
| create intents | `intents/<intentId>.json` | intent-before-attempt; terminal `indeterminate` never blindly replayed; feature-027 rows carry `ambiguityClass`/`resolution`/`guard` + an append-only `transitions` trail (absent ⇒ pre-027 legacy posture); feature-028 rows carry `reAmbiguous`/`reAmbiguityCount`/`reAmbiguity` (link to the original) + an append-only re-ambiguity `trail` of `AlternateChannelAttempt`-annotated observations, with terminal `contained-reambiguated` never re-probed or reopened (absent ⇒ pre-028 posture); feature-029 first-containments carry the additive `containment` evidence block — its PRESENCE is the post-029 era marker (no timestamp or version field is consulted) — plus an append-only `trail` vocabulary of `release-recorded`/`release-consumed`/`uncontained`/`retry-cycle-landed`/`retry-cycle-recontained`/`reclassified-zero-carrier` entries (release pairing is durable: pending ⇔ a recorded key with no consumed pair); feature-030 adds structured `carriers` (`{ issueKey, title }[]`) to multi-carrier containment evidence and to `retry-cycle-recontained` snapshots — the newest snapshot governs reporting and the un-containment decision, and legacy count-in-prose rows are never retro-filled (absence is era + evidence honesty, C17.1.3); un-containment moves post-029 zero-carrier rows and, since 030, evidence-bearing multi-carrier rows and rows reclassified to zero-carrier (release-only), always via a same-run trigger proof (029 C12, 030 C17) |
| create receipts | `receipts/<intentId>.json` | feature 032 — the accepted-create ledger: one row per ACCEPTED create response (accepted id/identifier, server timestamp, local dispatch bracket, batch/attempt, target), written durably BEFORE the intent may claim `confirmed-created`; attestations append-only with replay-stable `idempotencyKey` (`intentId|runId|trigger`, at most once per row) and 1-based `seq`; latest outcome ∈ `present`/`absent`/`read-failed`/`unobserved` drives the pre-apply re-read set; rows are NEVER deleted (permanent retention, research R2) |
| outcome marker | `last-run.json` | `runId` + `outcome` (`completed`/`failed`/`aborted`) + report paths |

## Who consumes the engine (009 / 010 / 012)

All consumers compose the same frozen surface and never import engine internals as a
mutation path:

- **009 (operator CLI)** — `buildSyncPlan` prints the plan/report paths; `apply` maps
  operator intent onto the `GateRequest` (explicit apply flag, typed confirmation key,
  low-confidence acceptance, the plan id as `planReference`) and renders
  `gateFailures` per code; `rollbackRun(runId)` consumes the run id from the last-run
  marker or report.
- **010 (background queue & sync hooks)** — a single long-lived engine instance drives
  queued applies; it leans on the contract's own protection: `LOCK_HELD` resolves
  concurrent runs, plan-stability re-check refuses stale queued plans, and unjournaled or
  expired runs refuse rollback rather than proceeding blind.
- **012 (AI agent tool interface)** — tool calls map one-to-one onto the three methods;
  refusals surface as structured errors carrying the frozen `GateFailureCode`; low
  confidence and conflict markers are by design **human** decisions the tool may report
  but never accept on the operator's behalf.

## Hermetic testing posture (constitution VI)

Engine tests drive `createSyncEngine` against the 007 fake — zero network, zero
credentials, zero wall-clock:

```ts
import { createFakeLinearPort } from "task-linear-sync/tracker/testing";

const engine = createSyncEngine(
  {
    port: createFakeLinearPort(world),       // seeded teams/issues/attachments, scripted failures
    config,                                  // built-in defaults + placeholder overrides (TEAM-A, ACME-*)
    state,                                   // temp directory OUTSIDE the repo (StateStore placement rule)
    clock,                                   // fixed injected clock
    screener,                                // deterministic ruleset
  },
  { keyProvider },                           // deterministic test key (a placeholder value, never a credential)
);
```

The shared harness (`tests/helpers/engine-harness.ts`) materializes fixture worlds from
`tests/fixtures/engine/worlds/<world>/`, wraps the port in a call-recording decorator
(`world.calls` is the authoritative "what did the engine attempt" log), and injects
create-failure and rollback-interruption mechanics. Fixture identities are placeholders
and synthetic UUIDs only (Principle III) — the hygiene contract test fails the release on
any real organization identifier. Run the tiers per
[`specs/008-sync-engine-apply-rollback/quickstart.md`](../specs/008-sync-engine-apply-rollback/quickstart.md);
the composed journey is pinned end-to-end by `tests/e2e/engine-user-stories.test.ts`.

## Further reading

| Document | Pins |
| --- | --- |
| [`contracts/engine-pipeline.md`](../specs/008-sync-engine-apply-rollback/contracts/engine-pipeline.md) | wiring surface, stage order, screening enforcement points, stability re-check |
| [`contracts/conflict-resolution-matrix.md`](../specs/008-sync-engine-apply-rollback/contracts/conflict-resolution-matrix.md) | 6 actions × 3 types × 2 modes, defaults, recency, freeze rule |
| [`contracts/history-log.md`](../specs/008-sync-engine-apply-rollback/contracts/history-log.md) | page-0 rewrite, exactly-one append, rollover, preservation |
| [`contracts/journal-rollback.md`](../specs/008-sync-engine-apply-rollback/contracts/journal-rollback.md) | journal artifacts, step-state machine, rollback guards |
| `specs/002-core-domain-contracts/contracts/engine-gates.md` | the frozen `SyncEngine` / `GateRequest` contract |
| `specs/002-core-domain-contracts/contracts/plan-report.schema.json` | the report JSON schema every `report.json` validates against |

## Completion resolution seam and convergence (034)

One recognizer, one resolver, zero framework knowledge (FR-024 / SC-008):

- **Recognizer** — `src/parsing/completion.ts` records the three PURE facts
  (`completionSignal`, `statusValue`, `statusDefaultClass`; grammar and authority matrix
  in `docs/parsing.md`). It reads no configuration and no tracker; `frameworkId` is not
  an input.
- **Resolver** — `resolveCompletionTarget(config, teamKey, task)`
  (`src/engine/completion.ts`) is the engine's ONLY path from facts to a target state
  NAME: config `words` (shadow rules, class routing, bare names) → recorded default
  class → content mechanisms (status > marker/criteria > checkbox) → class → NAME via
  `statusClassStateName` (config `states` → aligned `workflowStates` identity →
  platform defaults). `effectiveCompletion` is the shorthand "target class is `done`".
  A NAME the live snapshot cannot resolve throws the sanitized `EngineError` — the cell
  takes the `validation:completion-state` conflict posture with a FAIL security
  assertion, create included (no intent, no port call, degraded operation; never a
  silent fallback).
- **Convergence** — `Checkpoint.completionState` stores the resolved NAME (legacy read
  `completionState ?? (checked === true ? doneName : backlogName)` through CURRENT
  config); `classify` drift-compares resolved names, so stable task + stable config
  means ZERO cells, a class flip or a mid-flight retarget moves the issue EXACTLY ONCE,
  and the next run is zero cells again. Status-line/criteria edits are BODY edits — the
  move RIDES the `spec-changed`/`overwrite-linear` conflict cell's patch (the plan
  decision stays `conflict`; apply lands title, description, and state in one update)
  and never rides frozen, skipped, report-only, or `overwrite-spec` cells.
- **Labels & journal** (data-model §5): cells carry `completion-derived:status|marker|criteria`,
  `status-class:<class>`, `status-vocabulary:config`, `status-line-unrecognized` (plus the
  existing `completion:state-name:*` / `completion:state-id:*`); the journal wording is
  `status moved to <state> (class <class>)` / `completion changed to done (derived:
  marker|criteria)` while the history kind stays `checkbox-changed`, and pure-checkbox
  cells keep the pre-034 wording verbatim.
- **Seven-adapter consistency** — because recognition lives only in parsing and
  resolution reads only (facts, team config), all seven `FrameworkId` profiles derive
  identical facts, labels, and dispatches for equivalent corpora under BOTH default and
  custom mapping (`tests/integration/status-mapping-adapter-matrix.test.ts`, default +
  custom worlds). Document tasks (spec-kitty work packages included) are EXEMPT: the
  023 lane-event log is their sole status authority and the mapping never touches them.
  The whole channel is gated by `stateMappingEnabled` / per-team `mappingEnabled`
  (`docs/configuration.md`).
