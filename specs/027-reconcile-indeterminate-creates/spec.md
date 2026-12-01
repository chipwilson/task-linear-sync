# Feature Specification: Reconcile Indeterminate Creates — Cross-Run Healing for Ambiguous Create Outcomes

**Feature Branch**: `027-reconcile-indeterminate-creates`

**Created**: 2026-12-01

**Status**: Draft

**Input**: User description: "Problem statement: On release 0.9.0 (feature 025, 'honest run outcomes'), an external consumer — a large multi-repository integration-test fleet that continuously bootstraps real tracker lanes and independently reads back every created issue — observes permanent, honest non-convergence from create-indeterminate degradations. The fleet has reproduced it deterministically on its largest fixture repository (~500 tasks, one apply losing 9 creates to this path) and every re-run re-reports the same identities: the run exits 9 (RUN_DEGRADED), the Degradations section lists entries of kind create-indeterminate with the cause 'create outcome indeterminate (no carrier reconciled) — subtree skipped, exactly-one-attempt honored, replay permanently prohibited (FR-012)', and independent verification of the same lane shows the exact same presence diffs forever. Before 0.9.0 the same failures were silent; 0.9.0 made them honest, but the underlying loss is still total: an ambiguous create can never converge, on any future run. [full text retained verbatim in the triggering request: root cause as three composing design choices — the single never-retried create path, the single immediately-following page-0 carrier probe whose zero result proves nothing, and the collapse of zero-carrier, multi-carrier, and failed-search outcomes into one permanent terminal that skips the whole task subtree; the required recovery — record-time ambiguity classification, cross-run re-resolution with exactly-one-carrier adoption, one evidence-guarded re-dispatch for the proven-absent case, permanent containment kept for multi-carrier, byte-identical honesty contract where it still applies, additive reconciliations surfacing, and the three named docs plus exit-table and schema notes updated in the same change]"

## Clarifications

### Session 2026-12-01

- Q: Should the healing in this feature also apply to create intents that are already recorded terminal `indeterminate` from runs before this feature ships, or only to indeterminates recorded after the feature lands? → A: No — healing applies only to indeterminates recorded after this feature ships; pre-existing terminal records stay contained forever.
- Q: When a heading task's indeterminate create heals during an applying run (carrier adopted or guarded re-dispatch landed), may its descendant tasks proceed to create in the same apply, or only from a later run? → A: Same run — once the heading task lands, its descendants are eligible to create in that same applying run, so the lane can converge to exit 0 in one run.
- Q: If the single guarded re-dispatch fails definitely (proving nothing was dispatched), should the intent follow the replay-allowed known-failure posture or harden into permanent containment? → A: Known-failure posture — a definite nothing-dispatched failure records the replay-allowed terminal (a later run re-attempts as a fresh create); only ambiguous re-dispatch outcomes harden to permanent containment.
- Q: For an unresolved indeterminate degradation, may the Degradations cause text name the observed ambiguity class, or must it remain byte-identical to 0.9.0? → A: Class-honest cause text — the cause names what was actually observed; report structure, the `kind` enum, section presence, and exit codes stay unchanged, and the docs amendment states the cause sentence is not a stable matching surface.

## Introduction

Feature 025 (0.9.0) made degraded runs honest: an ambiguous create now produces a durable `create-indeterminate` degradation and exit 9 instead of silent success. Honesty, however, is not recovery. Verified against the shipped code, three design choices compose into permanent non-convergence:

1. The create is the only never-retried operation; a post-dispatch ambiguity (timeout, transport failure after the request may have landed, throttling-induced ambiguous response) records the create intent terminal `indeterminate`, and terminal indeterminate is never replayed.
2. Carrier reconciliation is a single, immediately-following lookup of the task's durable identity. Trackers have visibility lag and throttling; a probe that returns zero carriers is evidence of absence of observation, not evidence that the create failed.
3. All ambiguous outcomes share one permanent terminal — and the probe-failure case is indistinguishable from zero carriers at record time (a failed lookup is recorded as "no carrier reconciled"). One ambiguous heading-task create silently deletes an entire branch of expected issues from every future plan, and "replay permanently prohibited" forbids re-dispatch even when later observation proves nothing was ever created.

This feature makes indeterminate containment **reconcilable across runs** while preserving its core safety promise: a create that might have produced an issue is never blindly re-dispatched. It distinguishes the three ambiguity classes, re-resolves identity on later runs at bounded cost, adopts a single carrier when one appears, permits exactly one absence-guarded re-dispatch when absence is proven twice in the same run, and keeps permanent containment where the duplicate risk is real. The honesty contract of 0.9.0 stays byte-identical everywhere it still applies.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - A landed-but-unobservable create heals on the next run (Priority: P1)

An apply dispatches a create that the tracker actually creates, but the response becomes ambiguous (timeout / dropped connection) and the immediate carrier lookup returns zero results because the tracker has visibility lag. Today the intent hardens terminal `indeterminate`, the task's subtree is skipped forever, and every future run re-reports the same degradation with exit 9. Under this feature, a later apply re-attempts the identity lookup, finds the single issue carrying the task's durable identity, adopts it, and the lane converges with no re-dispatch and no duplicate.

**Why this priority**: This is the fleet's dominant reproduction — issues exist but the engine permanently refuses to acknowledge them. Pure reconciliation (adoption of an observed carrier) carries zero duplicate risk and recovers the largest share of degraded lanes without touching dispatch semantics at all.

**Independent Test**: Using the fake tracker port: run an apply whose create dispatch becomes ambiguous after the tracker records the issue, with the immediate carrier lookup returning zero (visibility lag) → intent recorded indeterminate (this is the red baseline: it stays degraded/exit 9 forever today). Then make the same lookup return the single carrier and run a second apply → the intent reconciles to a terminal adopted state, the previously-skipped subtree participates in plan/verify again, verification shows no presence diffs, and the run exits 0 with no Degradations section; exactly one issue for the task exists in the whole test history.

**Acceptance Scenarios**:

1. **Given** an indeterminate create intent recorded after a zero-result carrier probe, **When** a later gated apply re-resolves the identity and finds exactly one carrier, **Then** the intent transitions to a terminal reconciled/adopted state, the task lands on that issue, its subtree resumes participating in plan/verify, no create is re-dispatched, and the run exits 0 with no Degradations section if nothing else is unresolved.
2. **Given** a lane with several indeterminate creates (the fleet's fixture loses 9 in one apply), **When** the next apply runs, **Then** each intent whose single carrier has become observable is adopted in that same run and the lane converges.
3. **Given** the reconciled lane, **When** independent verification reads back the tracker, **Then** there are zero presence diffs and exactly one issue per task — no duplicate issue ever existed.
4. **Given** a lane with no indeterminate intents, **When** any run executes, **Then** its output is byte-identical to 0.9.0.

---

### User Story 2 - A proven-absent create gets exactly one evidence-guarded re-dispatch (Priority: P2)

An apply's create dispatch ends ambiguous and the issue genuinely never landed: every later observation of the durable identity returns zero carriers. Today that lane is degraded forever. Under this feature, once a later run's re-resolution probe again returns zero, the engine may re-dispatch that create exactly once — guarded by an immediate, fresh absence re-check performed in the same run right before the re-dispatch. If the re-dispatch lands, the lane converges; if the re-dispatch also ends ambiguous, the outcome hardens to permanent containment and no second re-dispatch is ever possible.

**Why this priority**: This recovers the remaining zero-carrier lanes that adoption alone cannot heal (the issue truly never existed). It is strictly harder than US1 because it touches dispatch, so it lands behind reconciliation; it is the only relaxation of the never-retried posture and it is bounded to one guarded attempt per create.

**Independent Test**: Using the fake tracker port: ambiguous dispatch, every probe (including the immediate pre-dispatch re-check) returns zero → the second apply performs exactly one absence-guarded re-dispatch which lands, and the lane converges with exit 0. Synthetic variant: make the guarded re-dispatch itself end ambiguous with zero carriers on all later probes → the lane never re-dispatches again (a third apply produces zero create requests for that intent) and stays honestly degraded with exit 9.

**Acceptance Scenarios**:

1. **Given** a zero-carrier-class indeterminate intent, **When** a later apply's re-resolution probe returns zero again and the immediate pre-dispatch absence re-check also returns zero, **Then** exactly one guarded re-dispatch is issued; the durable ledger records the guard evidence and the re-dispatch, and — when it lands — the lane converges and exits 0.
2. **Given** the same intent, **When** re-resolution returns zero but the immediate pre-dispatch re-check finds a carrier, **Then** no re-dispatch happens: one carrier is adopted, more than one keeps permanent containment.
3. **Given** a guarded re-dispatch that itself ends ambiguous, **When** later runs re-resolve, **Then** the intent is terminal: no further re-dispatch is ever attempted, and the run reports honestly (Degradations entry, exit 9).
4. **Given** a guarded re-dispatch that fails definitely with proof nothing was dispatched, **When** a later run executes, **Then** the create re-attempts as a normal fresh attempt (known-failure, replay-allowed posture) and permanent containment applies only to ambiguous outcomes.
5. **Given** any number of re-runs, **When** inspecting the tracker-side request log, **Then** at most one re-dispatch per indeterminate intent appears, and each is immediately preceded in the same run by a fresh zero-carrier observation.

---

### User Story 3 - True ambiguity stays permanently contained (Priority: P3)

When the identity lookup returns more than one carrier, the duplicate risk is real. That posture must not regress: the intent stays permanently contained, the subtree stays skipped, the degradation stays reported honestly (Degradations section, JSON degradations field, exit 9), and the create is never replayed or re-dispatched on any future run. Feature 0.9.0's honesty contract remains byte-identical where it still applies.

**Why this priority**: This is the non-regression guarantee. The healing in US1/US2 must be surgically scoped so the one class that genuinely indicates a duplicate hazard keeps today's exact containment and reporting behavior.

**Independent Test**: Using the fake tracker port: ambiguous dispatch where the carrier lookup returns two or more carriers, both at record time and on every later run → terminal containment every run, Degradations entry and exit 9 preserved on every re-run, zero create re-dispatch requests across all runs; the existing feature-025 regression suite (degraded reporting, exit 9, honest counters, replay-prohibition for genuinely ambiguous post-dispatch states) stays green.

**Acceptance Scenarios**:

1. **Given** a multi-carrier indeterminate create, **When** any number of later applies run, **Then** the containment is permanent — no adoption, no re-dispatch — and each run reports the degradation with exit 9.
2. **Given** an unresolved indeterminate of any class, **When** the run completes, **Then** the Degradations section, the JSON degradations field, and exit 9 are produced with the same structure as in 0.9.0 (the cause sentence names the observed class and is not a stable matching surface).

---

### User Story 4 - Ambiguity is classified at record time, including failed searches (Priority: P4)

The three ambiguity outcomes have different recoveries and must never again share one indistinguishable terminal. At record time the engine classifies the ambiguity as: (a) the carrier search returned zero results, (b) the search returned multiple carriers, or (c) the search itself failed (throttling, network, permission). The class is recorded durably in the create-intent ledger with an audit-quality cause. A failed search must not harden into the same permanent terminal as a real multi-carrier observation, and it must not consume recovery chances on evidence the engine never actually saw.

**Why this priority**: Classification is what makes US1/US2 recoveries safely distinguishable and auditable; today a failed search is recorded identically to a genuine zero result (verified: the probe's failure is swallowed and reported as "no carrier reconciled"). It is P4 because its value is fully realized through US1–US3, but it is independently testable by inspecting the durable ledger.

**Independent Test**: Using the fake tracker port: make the carrier probe itself fail (e.g. throttled) at record time → the ledger records a search-failure class distinct from zero-carrier and multi-carrier, with an audit-quality cause. Then let a later run's probe succeed: one carrier → adopted; zero carriers → eligible for the US2 guarded re-dispatch; multiple carriers → permanent containment.

**Acceptance Scenarios**:

1. **Given** a probe that fails (throttled/network/permission) at record time, **When** the intent is recorded, **Then** the ledger distinguishes the search-failure class from the zero-carrier and multi-carrier classes, and the intent remains re-resolvable.
2. **Given** a search-failure intent, **When** a later run's probe succeeds, **Then** it is re-classified by the observed result (one → adopt; zero → guarded-re-dispatch eligible; multiple → permanent containment).
3. **Given** a search-failure intent whose probe keeps failing, **When** later runs execute, **Then** it stays honestly degraded (exit 9), never consumes guarded-re-dispatch eligibility on unobserved evidence, and never hardens into the multi-carrier terminal.

### Edge Cases

- **Interruption during a guarded re-dispatch**: the re-dispatch is issued but the run is interrupted before the outcome is recorded. A later run's re-resolution must observe the carrier situation freshly: a single carrier is adopted; zero keeps the intent terminal (the one guarded attempt is spent either way — never a second re-dispatch).
- **Guard race**: re-resolution returns zero but the immediate pre-dispatch re-check returns one or more carriers (visibility lag resolved between the two reads). No re-dispatch occurs; one carrier is adopted, multiple are permanently contained.
- **Mixed healing**: a run reconciles some indeterminate intents while others stay unresolved or another degradation exists. The run still exits 9 and the Degradations section names only what remains unresolved; previously-healed tasks no longer appear.
- **Subtree resumption**: a heading task healed by adoption or a landed guarded re-dispatch makes its descendants eligible in that same applying run, and participation resumes monotonically with no oscillation between skipped and planned across consecutive runs over unchanged inputs.
- **Scale/cost**: on a ~500-task lane, re-resolution costs a bounded number of identity lookups per indeterminate intent per run (at most the re-resolution probe plus the guard re-check) — never a project-wide or repository-wide scan — so a fleet re-run does not degrade into rate-limit pressure.
- **Read-only surfaces**: `plan`, `check`, `inventory`, and the read-only tool surfaces never reconcile, adopt, or re-dispatch; reconciliation and guarded re-dispatch occur only inside gated applying runs.
- **Rollback**: a run that adopts a carrier or lands a guarded re-dispatch journals its create step like any other create, so existing rollback guarantees (archive, never delete) apply unchanged.
- **Legacy pre-feature terminal records**: an `indeterminate` intent recorded before this feature ships is never re-classified, re-resolved, or re-dispatched — every later run keeps the 0.9.0 permanent-containment and honest-reporting posture unchanged (clarified 2026-12-01: healing applies only to indeterminates recorded by this feature's classification path).
- **Multi-carrier later reducing to one carrier** (e.g. a duplicate is deleted by a human): containment remains permanent — the multi-carrier class is terminal by design.
- **Same-task re-planning**: the guarded re-dispatch is recorded under its own new intent while the original intent retains a durable terminal transition trail; the ledger never deletes rows.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: At record time the engine MUST classify an indeterminate create ambiguity into exactly one of three distinct classes — (a) carrier search returned zero results, (b) search returned multiple carriers, (c) the search itself failed (throttling, network, permission, limit) — and MUST record the class durably in the create-intent ledger with an audit-quality, sanitized cause string. A failed search MUST NOT be recorded as a zero result.
- **FR-002**: The durable ledger MUST keep the multi-carrier class permanently contained (never replayed, never re-dispatched) and MUST keep the zero-carrier and search-failure classes re-resolvable on later applying runs. Only indeterminates recorded through this feature's classification path enter re-resolvable classes: terminal `indeterminate` records written by pre-feature versions are not re-classified, not re-probed, and stay permanently contained with their 0.9.0 containment and reporting posture unchanged.
- **FR-003**: A gated applying run MUST re-attempt identity-carrier resolution for each indeterminate intent in a re-resolvable class, at most once per intent per run and with bounded cost (single identity lookup per intent; no project-wide scan).
- **FR-004**: When re-resolution finds exactly one carrier, the engine MUST adopt it: the intent transitions to a terminal reconciled/adopted state, the task lands on the found issue, its descendants become eligible to participate in the remainder of the same applying run, and no create is re-dispatched. Exactly one issue for the task MUST exist afterwards.
- **FR-005**: When re-resolution of a zero-evidence intent (zero-carrier class, or a search-failure class whose current probe returns zero) again returns zero, the engine MUST permit exactly one evidence-guarded re-dispatch per indeterminate intent, preceded immediately before dispatch by a fresh absence re-check in the same run that still shows zero carriers. When such a re-dispatch lands, the task's descendants likewise become eligible to participate in the remainder of that same applying run.
- **FR-006**: No re-dispatch MAY occur when the immediate pre-dispatch re-check returns any carrier: exactly one carrier MUST be adopted; more than one MUST keep permanent containment.
- **FR-007**: If a guarded re-dispatch itself ends ambiguous, the outcome MUST become permanent terminal containment; a second re-dispatch for that intent MUST be structurally impossible on every future run. If instead the re-dispatch fails definitely — the failure proves nothing was dispatched — the outcome MUST take the existing known-failure, replay-allowed terminal posture (a later run re-attempts the create as a normal fresh attempt under a new intent), with the original intent's guarded attempt marked spent; permanent containment applies ONLY to ambiguous re-dispatch outcomes.
- **FR-008**: Blind replay MUST remain structurally impossible: no code path may re-dispatch a previously-dispatched create without a same-run, immediately-preceding, fresh absence proof. Every re-dispatch MUST leave a durable audit record of its guard evidence.
- **FR-009**: A lane whose indeterminate intents all resolve (by adoption or successful guarded re-dispatch), with no other outstanding degradation, MUST exit 0 with no Degradations section, honest counters, and zero presence diffs under independent verification.
- **FR-010**: The 0.9.0 honesty contract MUST remain byte-identical where it still applies: unresolved degradations (any class) still print the Degradations section, still project the run-report JSON degradations field, and still exit 9; a fully converged run's output stays byte-identical to 0.9.0. "Byte-identical where it still applies" scopes to report structure, the finding `kind` enum, section presence, the JSON degradations field, and exit codes — the cause *sentence* of newly-recorded findings is NOT frozen and names the observed ambiguity class (a failed search is never described as a zero-carrier observation). Run-report schema changes are additive only (new optional data); no existing field changes meaning or shape.
- **FR-011**: The run report MUST additionally surface, in an additive projection, what healing occurred — a carrier adopted or a guarded re-dispatch landed per task — so external consumers can distinguish "reconciled by adoption" from "healed by guarded re-dispatch" from "still contained" without reading durable ledger files.
- **FR-012**: The create-intent ledger MUST distinguish, with audit-quality causes and append-only audit posture (rows are never deleted), the ambiguity class and every lifecycle transition: re-resolvable, reconciled-by-adoption, guarded-re-dispatch granted (with guard evidence), terminal-after-ambiguous-guarded-attempt, and definite-failure-known-failure-replay-allowed.
- **FR-013**: Reconciliation adoption and guarded re-dispatch MUST occur only inside gated applying runs; read-only surfaces (plan, check, inventory, read-only tool surfaces) remain free of tracker mutations and of healing-related state transitions.
- **FR-014**: The published documentation MUST be amended in the same change, written in the same contract-amendment style feature 025 used: the exit-code table note stating that indeterminates keep their containment, the intents-ledger table row stating terminal indeterminate is never replayed, the tracker-integration description of the create as "the only never-retried path", the run-report schema notes for the additive healing projection, and a statement that the Degradations cause sentence is not a stable matching surface (consumers match the `kind` enum and the additive projection instead). The changelog MUST carry a short note positioned as a bug fix over 0.9.0's honest-run outcome that changes no honesty semantics and adds healing.
- **FR-015**: The existing feature-025 regression suite (degraded reporting, exit 9, honest counters, replay-prohibition for genuinely ambiguous post-dispatch states) and the full existing unit suite MUST remain green; the reproduction scenarios in this spec MUST be enforced by tests written against the fake tracker port (red before the fix, green after).

### Key Entities

- **Create Intent (ledger record)**: the durable intent-before-attempt row for one task create; extended with the ambiguity class, the resolution-lifecycle state (re-resolvable / reconciled-by-adoption / guarded-re-dispatch-spent-into-permanent-containment / definite-failure-known-failure-replay-allowed), guard evidence references, and audit-quality causes. Append-only; rows are never deleted.
- **Ambiguity Class**: the record-time classification — zero-carrier, multi-carrier, or search-failure — each with a distinct recovery path.
- **Absence Proof**: a fresh zero-carrier observation of the task's durable identity taken immediately before a guarded re-dispatch, within the same run; the mandatory precondition that distinguishes an evidence-guarded re-dispatch from a blind replay.
- **Reconciliation Event**: the surfacing (run report, additive projection) that a task's indeterminate create healed — carrier adopted, or guarded re-dispatch landed — visible to consumers alongside the existing degradation findings.
- **Degradation Finding**: the existing honest-reporting entity (kind `create-indeterminate`); its cause string gains class distinctions while the existing kinds, section, JSON field, and exit 9 stay intact.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 100% of the reproduction suite's landed-but-unobservable degradations converge on the very next applying run by adoption alone — exit 0, no Degradations section, zero re-dispatched create requests, and exactly one issue per task in the entire test history.
- **SC-002**: A proven-absent lane converges within at most two applying runs after the first re-resolution (adoption, or one absence-guarded re-dispatch), and no intent ever sees more than one re-dispatch attempt.
- **SC-003**: Zero duplicate issues across the reproduction suite, and every re-dispatch request in the tracker request log is immediately preceded (same run) by a fresh zero-carrier observation recorded in the ledger — an auditable 1:1 guard-to-re-dispatch correspondence.
- **SC-004**: Non-regression is total and observable: multi-carrier containment is unchanged, the existing feature-025 suite and the full unit suite pass without modification, and a fully converged run's report output is byte-identical to 0.9.0.
- **SC-005**: Re-resolution cost is bounded: at most two identity lookups per indeterminate intent per applying run and zero project-wide scans; on the fleet's ~500-task fixture, healing nine intents adds no more than a small fixed number of tracker requests to the run.
- **SC-006**: An external consumer can tell from the run report alone — without opening durable state — whether each formerly-indeterminate task was reconciled by adoption, healed by a guarded re-dispatch, or remains contained.

## Assumptions

- "A later run's carrier probe returns zero results again (still zero)" is read as the next gated applying run that encounters the intent: the re-resolution probe plus the immediate pre-dispatch re-check together constitute the bounded evidence window for one guarded re-dispatch. No configurable multi-run waiting period ships with this feature; the lifecycle is bounded by design (reconcile → one guarded re-dispatch → terminal).
- Constitution compliance reading (consistent with feature 025's documented reading of the same Resilience clause): "a failed create is recorded as indeterminate and reconciled, not replayed" forbids *blind* replay; one evidence-guarded re-dispatch preceded by a fresh same-run absence proof is a new, distinct, durably-recorded attempt — guarded by evidence, not a replay of the ambiguous dispatch. If the compliance review during planning reads this differently, a constitution amendment per the governance procedure precedes implementation.
- A search-failure-class intent whose probe later succeeds is re-classified by the observation; when that observation is zero carriers it becomes eligible for the guarded re-dispatch under the same rules as the zero-carrier class (an unobserved probe never grants or consumes dispatch evidence).
- Adoption of a re-resolved carrier follows the existing reconciled-adoption landing posture (journal step, identity-carrier material on the existing issue), so rollback and history guarantees carry over unchanged.
- The exit-code table stays frozen: no new exit codes — convergence is 0, unresolved degradation remains 9.
- Scope excludes: changes to multi-carrier containment semantics, conflict-resolution semantics, the not-applied-channel bound, non-create retry posture, real-tracker live-test tooling, fleet-side consumer code (the fleet consumes published reports), and healing of pre-existing terminal `indeterminate` ledger records written before this feature ships — those stay permanently contained (clarified 2026-12-01).
- Reproduction tests run at the unit/integration tier against the injected fake tracker port (hermetic, zero real tracker requests), mirroring the feature-025 fleet-signature test pattern.
