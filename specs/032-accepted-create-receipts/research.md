# Phase 0 Research: Accepted-Create Receipts with Absence Attribution

All NEEDS CLARIFICATION resolved — none remain. Decisions cite verified code facts
(file:line at planning-time) from `src/`.

## R1. Receipt storage: append-only ledger rows in the lane-state root

- **Decision**: one receipt row per create intent at `receipts/<intentId>.json` inside the
  existing `StateStore` root (a new `StateStorePaths.receipts` entry beside `intents`). The
  row is append-only: a fixed acceptance block + an `attestations[]` array that only grows
  (per-observation `seq`, injected-clock `at`, `<intentId>|<runId>` idempotency key —
  mirroring the intent ledger's C9.2/C12.5 trail discipline). Rows are never deleted.
- **Rationale**: the spec offers "attached to the create intent OR an append-only receipt
  file inside the same lane-state directory." Facts: the intent row shape is frozen and
  already carries 027/028/029/030 additive blocks — a fifth block would blur two distinct
  ledgers (dispatch bookkeeping vs. server-response evidence). There is **no append-only
  file primitive anywhere in state writers** (`appendFile` appears only in
  `src/ci/main.ts`/`src/queue/notify.ts`), but append-only arrays inside atomically
  rewritten rows are the established, proven pattern (`transitions`, `trail`); atomic
  replace via temp+rename (`atomicWriteJson`) gives per-row durability identical to
  `intents/`. Keying by `intentId` gives per-run attribution (`runId` field), one-row-per-
  dispatch-chain landing, and trivial lane-state inspection (FR-013).
- **Alternatives considered**: (a) new fields on `CreateIntent` — rejected, couples two
  lifecycles and grows a frozen record again; (b) one JSONL file per run — rejected, no
  primitive exists, replay/idempotency handling would be novel, and per-run files
  complicate the "re-read receipts previously marked absent" scan; (c) separate root dir —
  rejected, spec demands the lane-state directory the ledger already owns.

## R2. Receipt lifecycle = the intent ledger's actual lifecycle (retain-forever)

- **Decision**: receipts inherit the ledger's real rules: never pruned, never deleted,
  owner-only permissions, deterministic serialization; any prose (e.g. a read-failure
  detail) is sanitized + screened at write (`screenText` precedent, apply.ts:1205).
- **Rationale**: verified fact — `grep prune|retain|sweep` finds **zero** state-file
  deletion anywhere; `run-records.ts:344` "Rows are never deleted"; only audit manifests
  have expiry, and even that only gates rollback (`MANIFEST_EXPIRED`, never deletes). The
  spec's "follow the existing intent-ledger lifecycle (prune/retain rules)" therefore means
  exactly this posture: permanent, append-only audit retention.
- **Alternatives considered**: a bounded receipt window (e.g. manifest-style expiry) —
  rejected: it would silently erase the only evidence a loss attribution rests on, breaking
  "inspect the lane state after ANY run" (FR-013) and the honesty rules.

## R3. Receipt-before-claim commit ordering (the "no record, no claim" gate)

- **Decision**: in `dispatchCreateAttempt` (apply.ts:1432) bracket the single
  `port.createIssue` call with injected-clock reads (`requestedAt` before, `respondedAt`
  after — no clock bracketing exists today, verified) and, on success, persist the receipt
  BEFORE `updateCreateIntentStatus(..., "confirmed-created")` (:1495). If the receipt write
  throws: do NOT transition to `confirmed-created`; set `indeterminate` and record a
  permanent containment in the **unclassified** posture (R4); the cell becomes an honest
  failed outcome whose detail contains the `"outcome indeterminate"` discriminator, so
  today's `create-indeterminate` degradation + exit 9 posture applies unchanged.
- **Rationale**: `writeCreateIntentBeforeAttempt` (intent.ts:58–66, resolves only after the
  atomic rename) is the repo's established commit-before-effect durability pattern; the
  receipt becomes structurally inseparable from the claim it authorizes.
- **Alternatives considered**: best-effort receipt (log-and-continue) — rejected, violates
  FR-002; writing the receipt after `confirmed-created` — rejected, creates a crash window
  with a claim and no record.

## R4. Receipt-write-failure containment: the unclassified permanent posture

- **Decision**: a receipt-write failure records `status: "indeterminate"` with **no**
  `ambiguityClass`/`resolution` — i.e. the ledger's existing "unclassified ⇒ never
  re-probed, never re-dispatched, permanent containment" posture (run-records.ts:359,
  027 FR-002 legacy rule) — plus an audit transition entry naming the receipt-write failure
  ("accepted but not receiptable — no record, no claim (032 FR-002)"). No new class or
  resolution vocabulary values are added.
- **Rationale**: the server ACCEPTED the create; the duplicate risk on any later
  re-dispatch is real. The three existing classes describe carrier-observation outcomes
  (zero/multi/search-failure) — none is honest here, and the spec freezes the containment/
  release/retry vocabularies. The unclassified posture is the one existing terminal with
  exactly the needed properties: never re-probed, never guarded-re-dispatched, loud every
  run. Chosen class alternatives would be actively unsafe: `re-resolvable` rows run the
  027 probe→guard protocol, and a receipt-less accepted create carries no attachment yet →
  a zero-carrier probe could authorize a duplicate-producing guarded re-dispatch.
- **Alternatives considered**: `search-failure` class (re-resolvable) — rejected as above;
  `multi-carrier` + `permanently-contained` — rejected, labels an observation that never
  happened; new terminal class — rejected, spec freezes the vocabulary. (Report labeling of
  unclassified containments as legacy-shaped is conservative — escalation-only, never
  un-contained — and is stated in the ledger contract.)

## R5. Read-back mechanism: sequential `getIssue`, honest tri-state

- **Decision**: a post-mutation, pre-report phase inside `runUnderLock` (after the mutation
  loop + checkpoint advance, before `writeRunReport`, apply.ts:498–502) reads back exactly
  the ids receipted THIS run via `port.getIssue(id)`, sequentially: a returned view ⇒
  PRESENT; a `null` ⇒ AUTHORITATIVE ABSENCE; a thrown error ⇒ READ FAILED. Bound: ≤ 1 call
  per receipt. Results append attestations to receipt rows and seed the run's findings.
- **Rationale**: `getIssueImpl` (mutations.ts:59–64) already declares
  `retryClass: "non-create"` + `notFoundMeansNull: true` — the null-vs-throw tri-state IS
  the spec's ABSENCE-vs-READ-FAILED split, and the port's resilience layer
  (resilience.ts: 429/Retry-After, jitter, max-retries) is exactly the "rate-limit aware"
  posture the spec requires; `trackerDrift` (apply.ts:565–578) is the existing sequential
  per-id `getIssue` precedent; `probeCarriers` (:1704–1710) is the existing
  never-report-failure-as-absence discipline. No batched by-id port op exists and none is
  added (a batch would need a new GraphQL operation → closed `GRAPHQL_OPERATION_NAMES`
  allowlist).
- **Alternatives considered**: attachment-URL carrier probe — rejected, identity probes
  answer "did the task land somewhere," not "does the ACCEPTED id exist"; new batched
  GraphQL query — rejected, touches the frozen tracker surface for no honesty gain;
  reusing the verification/plan pass — rejected, presence verification runs at plan time
  and cannot see this run's fresh issues.

## R6. Receipted scope vs. adoption scope

- **Decision**: receipts are written ONLY on the create-success return path of
  `dispatchCreateAttempt` (the `view !== null` branch, apply.ts:1494). The three adoption
  `confirmed-created` sites — gate-block single-carrier adopt (:1368), unknown-outcome
  reconcile adopt (:1551), pending-reconcile adopt (:1768) — produce NO receipt.
  `requestedAt`/`respondedAt` exist only on the create-success path.
- **Rationale**: spec: "Adoption paths keep their existing posture — no create response
  exists for them, so no receipt exists." Adoptions observe a pre-existing issue via reads;
  receipting an observation as an "acceptance" would overstate the evidence.
- **Alternatives considered**: receipting adopted ids too — rejected per the above; it
  would also make CI (f) fire on lanes that never dispatched a create.
- **Note (projectCreate)**: the `Linear_Port` exposes no project-mutation (facts:
  `createIssue` is the only create; projects are read via `discoverMetadata`). The
  commit-path rule is written as binding on every successful create mutation the port
  can perform — today exactly `createIssue` — so the mechanism covers a future
  project-create without redesign.

## R7. Accepted-response fields: record what the server actually returns

- **Decision**: receipt acceptance block = `issueId` (`view.id`), `issueKey` (`view.key`,
  the human identifier, e.g. `ABC-123`), `serverObservedAt` (`view.updatedAt` — the port's
  only server-provided timestamp), `requestedAt`/`respondedAt` (injected clock),
  `stepIndex` (position in the run's mutation emission order), `attempt` (dispatch ordinal
  of the intent chain: 1 fresh / 2 guarded / retry-cycle n+1, derivable from
  `bornOfGuardedAttempt` + `retryCycleIndex`), `targetTeamKey`, `targetProject`, `runId`,
  `intentId`, `taskUuid`.
- **Rationale**: `IssueView` has NO `createdAt` field (verified, linear-port.ts:47–58);
  naming the recorded server timestamp `serverObservedAt` = `updatedAt` is honest (at
  creation the server's updatedAt is the creation-time observation). Inventing a
  `createdAt` claim or widening the frozen `IssueView` for one field is rejected.
- **Alternatives considered**: additive optional `createdAt` on `IssueView` + fake +
  contract — rejected as a frozen-port amendment disproportionate to the need; recording
  local `respondedAt` alone — rejected, conflates local and server evidence.
- **No-usable-id rule**: if a success response ever lacks a usable id/key, the receipt is
  still written (the acceptance happened), but no read-back is attempted and the receipt
  resolves `create-unverified` — absence of evidence is never loss (spec edge case).

## R8. Unresolved-receipt re-read: the pre-apply pass and its re-read set

- **Decision**: a run-level pass in `applySyncPlan` after gates + lock + plan-stability
  re-check and BEFORE `deriveFlows`/mutations re-reads via `getIssue` every receipt whose
  latest recorded outcome is **absent**, **read-failed**, or **none** (interrupted before
  read-back). Outcomes: present ⇒ append presence + (only for previously-absent receipts)
  the informational `create-delayed-visibility` record and clear the case (never re-read
  again); absent ⇒ repeat `create-accepted-then-absent` with a fresh attestation;
  read-failed ⇒ `create-unverified` this run; a previously-read-failed/never-observed
  receipt now reading absent ⇒ FIRST authoritative-absence finding (both halves now exist —
  permitted by FR-016); now reading present ⇒ verification recorded, no finding (no prior
  absence claim to reverse). Aborted runs surface no findings (existing aborted posture)
  but their attestations stay durable — observations, not claims.
- **Rationale**: no run-level pre-work durable-read phase exists today (027/028 re-reads
  happen per create-cell inside `runCreateFlow`), so the pass is placed where the spec
  demands ("before doing any work") yet after the refusal gates, so a
  `PLAN_REFERENCE_STALE` refusal cannot leave a half-run that blamed anyone. Extending the
  re-read set beyond the spec's minimum ("previously marked absent") to never-observed and
  read-failed receipts is the honest completion: it answers FR-013 for interrupted runs
  (spec edge case 3) and lets evidence arrive late without ever manufacturing blame.
- **Alternatives considered**: per-flow re-read inside `runCreateFlow` — rejected, findings
  would be silent for tasks the next plan no longer routes (a lost issue still shapes
  plans, but a receipt must resolve even outside the routed set); re-reading only
  previously-absent receipts — rejected, leaves interrupted/unverified receipts forever
  unresolved; re-read at the very top before gates — rejected, a refused run would write
  attestations with no report to contextualize them.

## R9. Verdict, exit posture, and CI counting

- **Decision**: `deriveRunVerdict` (apply.ts:3660) widens: `degraded` when ≥1
  `DegradationFinding` OR ≥1 loss entry in the projection. `create-unverified` and
  `create-delayed-visibility` NEVER degrade. CLI mapping (commands/apply.ts:87) and exit
  table (exit-codes.ts) untouched ⇒ accepted-then-absent runs exit 9 via the existing
  single degraded→9 route; queue/MCP pass through unchanged. CI condition (f) counts ONLY
  `acceptedCreateLosses.count` (loss entries; absent projection ⇒ 0), never the unverified
  count.
- **Rationale**: exactly one honest degraded route already feeds every surface (one-engine
  rule); `create-unverified` blaming nobody means it must not flip verdicts or CI.
- **Alternatives considered**: a new exit code — forbidden by spec; degrading on
  unverified — forbidden by honesty rules; counting unverified in (f) — forbidden.

## R10. Report projection, markdown, and schema governance

- **Decision**: additive optional top-level `acceptedCreateLosses` on the run report
  (`PlanReportJson`), populated ONLY on applying runs with loss and/or unverified content —
  ABSENT (not empty) otherwise, via the existing `...(x !== undefined ? {x} : {})`
  assembly (report.ts:414–420) ⇒ byte-identical untouched reports. Entries ordered
  deterministically (receipt row order: `createdAt`, then `intentId` — `listAllIntents`
  precedent). Markdown `## Accepted-Create Losses` renders iff the projection exists,
  between Degradations and Reconciliations-adjacent sections per C3.3 precedent.
  `DegradationFinding.kind` enum stays frozen (the 028→030 additive-attribute precedent is
  the house pattern; 032 rides its own projection rather than adding attributes to
  unrelated entries). Schema: amendment **A-032-1** on
  `specs/002-core-domain-contracts/contracts/plan-report.schema.json` + dated entry in
  `docs/contract-amendments.md` + `docs/engine.md` schema-note row;
  `tests/contract/snapshots/frozen-surface.json` regenerated for new exported type names.
- **Rationale**: every prior feature (025→030) proves this exact amendment path keeps
  consumers' byte-identity contracts intact.
- **Alternatives considered**: new `kind` values in `degradations` — rejected, breaks the
  frozen enum and byte-identity of existing entries; reusing `degradations` with additive
  attributes — rejected, losses are not cell-failure findings (the create succeeded).

## R11. CI condition (f) wiring (exact existing shape, one more condition)

- **Decision**: condition (f) `accepted-create-loss` follows condition (e) verbatim in
  shape: `ConditionId` "f" appended to `CONDITION_IDS`; flag `--fail-on-accepted-create-loss`
  (env `TLS_CI_FAIL_ON_ACCEPTED_CREATE_LOSS`, default true, `parseBool`) and
  `--accepted-create-loss-threshold` (env `TLS_CI_ACCEPTED_CREATE_LOSS_THRESHOLD`, default
  0); `FLAG_NAMES` additions; `loadReportArtifact` reads optional
  `acceptedCreateLosses.count` (absent ⇒ 0, `containedZeroCarrier` precedent); predicate
  `(failOnAcceptedCreateLoss ?? true) && acceptedCreateLoss > (acceptedCreateLossThreshold ?? 0)`;
  `COUNT_KEYS` summary row; action.yml inputs + env passthrough (appended only when
  non-default, mirroring the contained-multi pattern); outputs posture unchanged (`status`,
  counts ride `summary` like d/e).
- **Rationale**: "same shape as the contained-* conditions" is a literal instruction and
  condition (e)'s `?? true / ?? 0` defaulting is the newest, exact template.
- **Alternatives considered**: reusing condition (d) with a new reason class — rejected,
  conflates environment-integrity loss with containment accounting; separate action —
  rejected, one action, additive condition (constitution V).

## R12 (amendment 2026-12-30) — Carrier attribution: the `receipted` join and its timing

**Amended specify block (mechanism part 5)**: where the dispatch gate's carrier-uniqueness
check observes multiple carriers for one identity, each stored carrier entry gains a derived
field `receipted` — true when the carrier's issue id matches an accepted-create receipt of the
CURRENT run, false otherwise; non-receipted rows are reported as external/leftover (identifier +
observed title), never repaired and never touched.

- **Decision**: `receipted` is derived AT OBSERVATION TIME from the run's own durable ledger: a
  carrier entry gains `receipted: true` ⇔ it carries an `issueId` and a receipt row exists with
  `runId === this run` and `issueId === carrier.issueId`. The derived value is persisted into
  the multi-carrier containment snapshot written at that moment (`ContainmentCarrier` gains
  `receipted?: boolean`); pre-amendment snapshots lack the key (era marker, byte-identical).
  Both dispatch-path carrier observations are attribution sites — the pre-dispatch
  identity-uniqueness gate (`carriersFor`) and the post-dispatch carrier-search ladder
  (`recordMultiCarrierEvidence`) — since both are "the carrier-uniqueness check."
- **Rationale**: "CURRENT run" scopes the join by `runId`, which receipt rows already carry
  (R1). "The carrier's issue id" makes the durable `issueId` the join key; a carrier without an
  `issueId` (honest-optional, 030 C17.1.1) cannot prove this run created it and falls to the
  non-receipted side — the honest default. Persisting at observation time freezes attribution
  while the run's receipt set is exactly this run's; re-deriving on later runs would flip
  `true ⇒ false` (later runs carry different receipts) and rewrite frozen history (C12.1.1).
- **Alternatives considered**: join by `issueKey` — rejected (the amendment names the issue id,
  and a human identifier is not a durable identity); join against ALL runs' receipts — rejected
  (the amendment says CURRENT; older-run receipts would misattribute this run's storm to a
  predecessor, or vice versa); report-time-only derivation — rejected (later runs' reports would
  silently re-attribute responsibility; snapshot persistence matches 030's newest-snapshot
  governance).

## R13 (amendment 2026-12-30) — The `duplicateCarriers` breakdown rides `acceptedCreateLosses`

- **Decision**: the projection gains the optional key `duplicateCarriers` —
  `{ count, receiptedCount, entries[] }`; each entry mirrors one identity observed multi-carrier
  THIS run at the dispatch gate: `{ taskUuid, carriers: [{ issueId?, issueKey, title,
  receipted }] }` (stable-sorted by `issueKey`). `receiptedCount ≤ count`; the unreceipted count
  is derived (`count − receiptedCount`), never stored. Projection presence widens: present ⇔
  ≥ 1 loss entry OR ≥ 1 unverified OR `duplicateCarriers` present; `duplicateCarriers` present ⇔
  this run observed ≥ 1 multi-carrier identity. The `## Accepted-Create Losses` markdown section
  renders the breakdown, naming every carrier's identifier, observed title, and attribution.
- **Rationale**: the amendment puts the breakdown "on the same acceptedCreateLosses projection";
  an optional key on the closed objects keeps the schema additive (A-032-1 re-amended in the
  same governance steps). Scoping presence to THIS-run observations keeps every run that
  observes no multi-carrier identity byte-identical (FR-015 intact); contained multi-carrier
  runs are the scenarios the amendment deliberately touches — their reports gain the breakdown
  (a `count: 0` + `unverifiedCount: 0` + breakdown-only projection is legal and is the ONLY new
  presence reason).
- **Alternatives considered**: a new top-level projection — rejected (the amendment says the
  same projection; a second key grows the surface for nothing); the breakdown inside the 030
  `containments` projection — rejected (intent-scoped and byte-frozen display surface, C18.1.1;
  carrier-level attribution there breaks retained additivity for the wrong reason); storing the
  breakdown durably — rejected (the snapshot IS the durable evidence; the breakdown is derived).

## R14 (amendment 2026-12-30) — Condition (f) consumes losses + receipted duplicates

- **Decision**: the (f) count becomes `acceptedCreateLosses.count +
  (acceptedCreateLosses.duplicateCarriers?.receiptedCount ?? 0)`; toggle, threshold,
  strict-exceed, and summary-line postures unchanged. Unreceipted duplicates NEVER enter (f) —
  environment-condition signal carried by the breakdown for report visibility, not a gating
  input. Condition (e) is unchanged: it counts contained multi-carrier INTENTS — orthogonal
  units (carrier-level vs intent-level). Verdict/exit unchanged: the breakdown is not a
  degradation source; a multi-carrier containment is already honestly degraded (030).
- **Rationale**: "(f) consumes the receipted duplicates only" reads additively against the base
  contract — losses remain consumed (SC-001/US1 unchanged); "only" scopes the DUPLICATE
  contribution to the receipted side. Receipted duplicates are this run's duplicate-storm
  responsibility (dispatch path) — a provable write-path harm belonging on the gating surface —
  while external rows are environment noise the run must not be punished for. The honesty rule
  carries: no proof, no consumption (no receipt ⇒ no breakdown ⇒ unchanged (f) input).
- **Alternatives considered**: REPLACE the loss count with receipted duplicates — rejected
  (contradicts FR-011/SC-006: a tracker dropping accepted writes MUST fail (f)); gate on ALL
  duplicates — rejected (the amendment makes unreceipted carriers explicitly non-gating); a new
  condition (g) — rejected (the amendment names (f); condition multiplication widens the action
  surface with no semantic gain).
