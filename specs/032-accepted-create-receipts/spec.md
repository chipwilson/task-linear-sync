# Feature Specification: Accepted-Create Receipts with Absence Attribution

**Feature Branch**: `032-accepted-create-receipts`

**Created**: 2026-12-30

**Status**: Draft

**Input**: User description: "Accepted-create receipts with absence attribution. Make it provable — from the library's own durable records alone — whether a task that is absent from the tracker was (a) never dispatched by the sync, (b) dispatched, accepted by the server, and subsequently lost by the tracker, or (c) accepted with delayed visibility. Today only (a)-shaped evidence exists and (b) is indistinguishable from it after the fact. [full text retained verbatim in the triggering request: background on the intent ledger persisting no create receipt and `confirmed-created` being written from the create success response without recording what the server returned; real deployments hitting tracker-side loss under sustained write load where create mutations return success — sometimes with an id no later read ever finds — and the issue is then provably absent, leaving only a later presence mismatch that blames the sync as loudly as the tracker; the four-part mechanism (create receipt at dispatch commit as part of the commit path with 'no record, no claim' on receipt-write failure; targeted read-back of this run's receipts resolving each to PRESENT / AUTHORITATIVE ABSENCE / READ FAILED with the evidence-paired `create-accepted-then-absent` finding and `create-unverified`; later-visibility resolution on the next run appending `create-delayed-visibility` or repeating the finding with a fresh attestation; the additive `acceptedCreateLosses` report projection and CI condition (f) `accepted-create-loss`, no new exit code); the non-negotiable honesty rules (loss requires a durable receipt plus a successful read reporting absence; absence of evidence is `create-unverified`, never loss; receipts follow the intent-ledger lifecycle and reports for untouched scenarios stay byte-identical); and the five acceptance criteria. Amended [2026-12-30] with a fifth mechanism part: '5. Carrier attribution. Where the dispatch gate's carrier-uniqueness check observes multiple carriers for one identity, each stored carrier entry gains a derived field `receipted`: true when the carrier's issue id matches an accepted-create receipt of the CURRENT run (this run created it — duplicate-storm responsibility lies with the dispatch path), false when no current-run receipt exists (the row predates or bypasses this run — an external/leftover row, reported as such, with the carrier's identifier and observed title, never repaired and never touched). The count breakdown (receipted vs. not) rides the same acceptedCreateLosses projection and CI condition (f) consumes the receipted duplicates only; non-receipted carriers are an environment-condition signal, not a sync-behavior failure.']"

## Introduction

Today, when a task is absent from the tracker, the library's own durable records cannot distinguish three very different histories: (a) the sync never dispatched a create for that task, (b) the sync dispatched a create, the server accepted it and returned success, and the tracker subsequently lost the issue, or (c) the server accepted the create but the issue has delayed visibility and appears later. Only (a)-shaped evidence exists after the fact: the intent ledger records that an intent transitioned to `confirmed-created` but keeps nothing about what the server actually returned — no issue identifier, no server-side timestamp. So a tracker-side loss under sustained write load (a real, reproduced failure mode: create mutations return success, sometimes even with an id that no later read ever finds) looks exactly like a sync that never created the task, and the eventual presence mismatch blames the sync as loudly as it would blame the tracker. Neither side can be exonerated with evidence.

This feature restores proof. Every accepted create response is durably receipted at commit time; every receipt is read back at the end of the same run through the existing targeted-read channel; and absence, presence, and unreadability are each recorded honestly, with loss attribution permitted only when both evidence halves exist — the acceptance receipt and the successful absence-reading attestation. The feature adds no new way to write to the tracker, never re-creates or re-dispatches a lost issue (delayed visibility means a re-create could duplicate it), and is strictly additive: runs it does not touch produce byte-identical reports to the current release.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - A tracker-lost accepted create is provable server loss (Priority: P1)

An applying run dispatches a create; the server accepts it and returns success with an issue id. The run durably records a create receipt containing exactly what the server returned plus the local request/response timestamps, plan-step/batch position, attempt number, and target team/project. After apply completes, the run reads back exactly the receipted ids; the read succeeds and reports no issue for the accepted id. The run records the evidence-paired finding `create-accepted-then-absent`, carrying BOTH halves — the acceptance receipt and the absence attestation — surfaces it in the report's `acceptedCreateLosses` projection, exits 9 (RUN_DEGRADED), fails the new CI condition (f), and creates nothing further.

**Why this priority**: This is the feature's raison d'être — turning an unprovable "sync apparently failed" into a provable, evidence-bearing statement that the server accepted the write and the tracker lost it. Without it, honest runs cannot exonerate themselves and environment-integrity loss masquerades as sync-behavior failure.

**Independent Test**: Using the fake tracker port: dispatch a create whose success response is receipted, then configure the targeted read-back to succeed and report no such issue → the run records `create-accepted-then-absent` with both evidence halves in the report, exits 9, the CI evaluator reports condition (f) failed, and no additional create requests for that task appear in the whole test history.

**Acceptance Scenarios**:

1. **Given** a create mutation that returns success, **When** the intent is to be marked `confirmed-created`, **Then** the receipt (returned issue id and human identifier, server-side creation time, local requested/responded times, plan step/batch position, attempt number, target team/project) is durable first — and if the receipt cannot be written, the intent does NOT reach `confirmed-created` and remains `indeterminate` ("no record, no claim").
2. **Given** a durable receipt whose read-back read succeeds and reports no such issue, **When** the run reports, **Then** `create-accepted-then-absent` appears with the acceptance half (id, identifier, timestamps, batch/attempt) AND the absence half (read timestamp, not-found outcome); the run exits 9; nothing is re-created or re-dispatched.
3. **Given** the same run's report.json, **When** inspected, **Then** the optional `acceptedCreateLosses` projection carries the count and per entry the intent id, task uuid, accepted issue id/identifier, batch/attempt, acceptance timestamp, and each absence-attestation timestamp.
4. **Given** the same run consumed by the CI enforcement action, **When** evaluation runs, **Then** condition (f) `accepted-create-loss` fails (default on, threshold 0), reported as an environment-integrity signal shaped like the existing contained-* conditions.
5. **Given** an adoption path that matched an existing issue (no create response exists), **When** the run completes, **Then** no receipt and no receipt-derived finding exist for it — the existing adoption posture is unchanged.
6. **Given** any run, **When** the lane state is inspected with no external tooling, **Then** per task the dispatch question is answered with evidence: receipt present/absent, accepted id, verification outcome.

---

### User Story 2 - Delayed visibility reclassifies on the next run; persistent absence stays loud (Priority: P2)

An issue accepted this run is absent at read-back time but appears later (eventual consistency). The next run, before doing any work, re-reads receipts previously marked absent: if the issue now exists, the history appends `create-delayed-visibility` (informational, eventual-consistency class) and the run continues normally; if it is still absent, the accepted-then-absent finding repeats with a fresh absence attestation for this run — persistent, loud, and evidence-bearing, like every other honest finding.

**Why this priority**: This completes the honesty arc — it prevents falsely blaming the tracker for ordinary replication lag, and it guarantees that genuine loss never fades quietly from the record.

**Independent Test**: Fake-port scenario one: read-back reports absence (finding recorded, exit 9), then the fake tracker makes the issue visible; a second run re-reads the receipt, finds the issue, appends `create-delayed-visibility`, and reports no accepted-then-absent finding for it. Scenario two: the issue stays absent across three runs → each run repeats the finding with a fresh attestation timestamp, and exactly one tracker-side create request ever exists.

**Acceptance Scenarios**:

1. **Given** receipts previously marked absent, **When** a new run re-reads them before doing any work and one now exists, **Then** `create-delayed-visibility` is appended for it (informational; no loss, no blame) and the run proceeds normally.
2. **Given** the same set, **When** a receipt is still absent, **Then** `create-accepted-then-absent` repeats with a fresh absence attestation (new read timestamp + not-found outcome) appended to the evidence trail.
3. **Given** a receipt that resolved PRESENT, **When** any later run executes, **Then** it is never re-read for this purpose and never re-appears in any finding.
4. **Given** repeated accepted-then-absent runs, **When** the tracker request log is inspected, **Then** zero create re-dispatches were issued for receipted creates across all runs.

---

### User Story 3 - An unreadable read-back is honest unknown, never loss (Priority: P2)

During the read-back pass, the query for a receipted id fails (query error, timeout, degraded channel). The run records `create-unverified` for that receipt: an unknown outcome that blames nobody, is never counted as loss, and never attributes anything to the tracker. The projection carries `create-unverified` counts so consumers can see exactly how much is unknown.

**Why this priority**: The honesty rule "absence of evidence is never loss" is the feature's core safety property — without it the mechanism would trade one false blame (the sync's) for another (the tracker's).

**Independent Test**: Fake-port scenario: one receipt whose read-back fails with a transport error while another read-back succeeds with not-found → the failing receipt yields `create-unverified` (zero blame, excluded from the loss count and from CI condition (f)), the succeeding one yields `create-accepted-then-absent`, and the report distinguishes the two.

**Acceptance Scenarios**:

1. **Given** a receipt whose read-back fails (error, timeout, or degraded channel), **When** the run reports, **Then** `create-unverified` is recorded, the receipt is NOT counted as lost, and the CI condition (f) does not count it.
2. **Given** a run whose entire read-back pass is a read outage, **When** the report is produced, **Then** every receipt resolves to `create-unverified` and zero loss attribution appears anywhere.
3. **Given** partial batch failure in the read-back pass, **When** receipts resolve, **Then** each receipt resolves to exactly one outcome (PRESENT / AUTHORITATIVE ABSENCE / READ FAILED) from its own read evidence — never inherited from sibling receipts.

---

### User Story 4 - Strictly additive: untouched runs are byte-identical, touched lanes are self-explanatory (Priority: P3)

Operators and CI consumers of lanes this feature never touches (no creates this run, or all receipted creates verified PRESENT) see byte-for-byte identical reports to the current release — the `acceptedCreateLosses` projection is simply absent when there is nothing to project. Receipts live in the lane-state area the intent ledger already owns and follow its existing lifecycle: per-run attribution, prune/retain rules, and redaction on write. A run that ends before read-back (crash, interruption) leaves its receipts durable so the next run can still answer the dispatch question.

**Why this priority**: The non-regression guarantee is what lets this land in a library whose byte-identical honesty contract consumers already depend on; the forensic lane-state property is what makes the proof usable day-to-day.

**Independent Test**: Replay the existing byte-identical regression suite → every report is unchanged. Then inspect lane state after any run with receipts → receipts, verification outcomes, and attestations are readable there with the ledger's existing tooling, and redaction has been applied on write.

**Acceptance Scenarios**:

1. **Given** every scenario this feature does not touch, **When** reports are produced, **Then** they are byte-identical to the current release (no new keys, including no empty `acceptedCreateLosses` projection).
2. **Given** receipts and findings, **When** the lane-state retention/prune rules run, **Then** receipts follow the same per-run attribution and prune/retain lifecycle as intent-ledger records, and sensitive content is redacted at write time.
3. **Given** a run interrupted after receipting but before read-back, **When** a later run executes, **Then** the durable receipts are still readable and the later run can answer presence for them; no receipt-derived finding claims absence without a successful read.
4. **Given** lane state after any run, **When** an operator inspects it, **Then** per task they can determine: was a create dispatched and accepted (receipt present/absent), what id was accepted, and what the verification outcome was — without external tooling.

---

### Edge Cases

- **Success response carries no usable issue id**: a receipt is written with the id recorded as absent; because targeted read-back is impossible, the receipt resolves to `create-unverified` — never loss (see Assumptions).
- **Receipt write fails after the server accepted the create**: the intent must NOT reach `confirmed-created`; it stays `indeterminate` and follows today's indeterminate posture (containment/reconciliation vocabularies unchanged).
- **`projectCreate` acceptance**: project-create receipts follow the same commit-path rule as issue creates; they carry the project target instead of an issue identifier where the response provides one.
- **Duplicate accepted ids across attempts** (e.g., two attempts both returned success): each receipt resolves independently from its own read-back evidence.
- **A receipted issue is later deleted by a human before the next run's re-read**: the re-read reports absence, so the finding repeats honestly — the library claims no knowledge of why the id is gone beyond "accepted, then absent."
- **Read-back returns ambiguous/degraded partial results for a batch**: each receipt in the batch resolves to READ FAILED unless its own targeted read succeeded cleanly.
- **Receipts predating this feature**: none exist; nothing retroactive is inferred for intents recorded before the feature ships (their posture is untouched).
- **Run with zero creates**: no receipts, no read-back pass work, projection absent, byte-identical output.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: When an issue-create or project-create mutation returns success, the run MUST durably record a create receipt before the corresponding intent MAY transition to `confirmed-created`. The receipt MUST capture what the server returned (issue id where provided, human identifier, server-side creation time) together with the local requested-at and responded-at times, the plan step/batch position, the attempt number, and the target team/project.
- **FR-002**: If the receipt cannot be made durable, the intent MUST NOT transition to `confirmed-created`; it MUST remain `indeterminate` and follow the existing indeterminate posture. ("No record, no claim.")
- **FR-003**: Adoption paths (a task matched to an already-existing issue) MUST NOT produce receipts or receipt-derived findings; their existing posture is unchanged.
- **FR-004**: After apply completes, the run MUST read back exactly the ids recorded in this run's receipts, using the existing targeted-get read channel with the same batching and rate-limit awareness as other read passes. The read-back MUST NOT perform any tracker mutation.
- **FR-005**: Each receipt MUST resolve to exactly one outcome from its own read evidence: PRESENT (verified; run proceeds unchanged), AUTHORITATIVE ABSENCE (the read succeeded and reports no such issue for the accepted id), or READ FAILED (query error, timeout, or degraded channel).
- **FR-006**: AUTHORITATIVE ABSENCE MUST record the finding `create-accepted-then-absent` carrying BOTH evidence halves: the acceptance receipt (accepted id, identifier, timestamps, batch/attempt) and the absence attestation (read timestamp, not-found outcome). This finding is the ONLY surface permitted to attribute loss to the server, and only with the receipt pairing.
- **FR-007**: READ FAILED MUST record `create-unverified` — an unknown outcome that blames nobody, is never counted as loss, and never contributes to CI condition (f).
- **FR-008**: A loss determination MUST NEVER re-create the row, auto-retry the mutation, or otherwise write to the tracker; all existing containment, release, and retry vocabularies keep their exact current definitions.
- **FR-009**: Before doing any work, a run MUST re-read receipts previously marked absent: a receipt whose issue now EXISTS appends the informational `create-delayed-visibility` record (eventual-consistency class) and the run continues normally; a receipt still absent repeats `create-accepted-then-absent` with a fresh absence attestation appended.
- **FR-010**: report.json MUST gain the optional `acceptedCreateLosses` projection — count plus, per entry, the intent id, task uuid, accepted issue id/identifier, batch/attempt, acceptance timestamp, and each absence-attestation timestamp — registered in the report schema. `create-unverified` counts ride the same projection without being counted as loss.
- **FR-011**: The CI enforcement layer MUST gain condition (f) `accepted-create-loss` (toggle `fail-on-accepted-create-loss`, default true; threshold 0), shaped like the existing contained-* conditions, counting ONLY `create-accepted-then-absent` findings as an environment-integrity signal.
- **FR-012**: No new exit code: a run carrying accepted-then-absent findings exits RUN_DEGRADED (9), the established posture for degraded applies.
- **FR-013**: After any run, inspecting the lane state alone (no external tooling) MUST answer, per task, the dispatch question with evidence: receipt present/absent, accepted id, and verification outcome.
- **FR-014**: Receipts MUST live in the lane-state area the intent ledger already owns and follow its existing lifecycle: per-run attribution, prune/retain rules, and redaction on write.
- **FR-015**: For every scenario this feature does not touch, reports MUST remain byte-identical to the current release; the `acceptedCreateLosses` projection is absent (not empty) when there is nothing to project.
- **FR-016**: `create-accepted-then-absent` MUST require BOTH a durable receipt AND a successful read reporting absence; any other combination MUST NOT produce a loss attribution (it is `create-unverified` or nothing).

### Key Entities

- **Create Receipt**: the durable acceptance evidence for one accepted create — intent id, task uuid, accepted issue id and human identifier (where provided), server-side creation time, local requested/responded times, plan step/batch position, attempt number, target team/project, originating run. Attached to the intent ledger's lane-state storage.
- **Absence Attestation**: one dated observation that a successful targeted read found no issue for a receipted id — read timestamp, not-found outcome, observing run. A finding accumulates one attestation per run that re-observes absence.
- **Accepted-Create-Loss Finding** (`create-accepted-then-absent`): the evidence-paired attribution that the server accepted a write and the tracker lost it; exists only as receipt + attestation pairing, repeats (with fresh attestation) until resolution.
- **Delayed-Visibility Record** (`create-delayed-visibility`): the informational reclassification, made on a later run, that a previously-absent receipted issue has become visible; no loss, no blame.
- **Create-Unverified Record** (`create-unverified`): the honest unknown for a receipt whose read-back could not complete; zero blame, never counted as loss.
- **Accepted-Create-Losses Report Projection**: the additive `acceptedCreateLosses` view in report.json carrying the loss entries and the unverified counts.
- **CI Condition (f)**: `accepted-create-loss` — fail-on-accepted-create-loss, default true, threshold 0; environment-integrity signal alongside existing conditions (a)–(e).

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 100% of creates whose accepted write is later proven absent by a successful read surface as `create-accepted-then-absent` with both evidence halves present in the run report, and the run exits 9.
- **SC-002**: 0 loss attributions are ever produced without a durable receipt paired with a successful absence read — every read-outage or evidence-poor case reports as `create-unverified` with zero blame.
- **SC-003**: A create accepted during one run that becomes visible later is reclassified `create-delayed-visibility` on the next run, and that run carries no accepted-then-absent finding for it — verified across repeated runs with zero duplicate issues in the tracker-side request history.
- **SC-004**: Every existing byte-identical regression scenario produces byte-for-byte identical reports after this feature ships; the new projection appears only on runs with receipt-derived content.
- **SC-005**: After any run, the dispatch question (never dispatched / accepted-then-lost / accepted-with-delayed-visibility) can be answered per task from the lane state alone, in one inspection, without external tooling.
- **SC-006**: In CI, a tracker that drops accepted writes fails the pipeline via condition (f) — not as a sync-behavior condition — while lanes with no losses pass condition (f) at threshold 0.
- **SC-007**: Across all acceptance scenarios, the read-back and later-re-read passes issue zero tracker mutations: no receipt-derived logic ever creates, retries, or replays a write.

## Assumptions

- Receipt storage takes the description's offered alternative of an append-only receipt record inside the lane-state directory the intent ledger already owns (rather than widening intent records), since the ledger's lifecycle, per-run attribution, and redaction already cover it; either choice satisfies the requirements and the plan phase may finalize placement.
- When a success response carries no usable issue identifier, targeted read-back is impossible by definition, so the receipt resolves to `create-unverified`; this preserves "absence of evidence is never loss" rather than inventing an alternative lookup that could misattribute.
- The new findings surface through the additive `acceptedCreateLosses` projection and do not add values to the existing Degradations `kind` vocabulary or change any existing section's shape — consistent with the established additive-projection pattern (features 028–030) — so untouched scenarios stay byte-identical.
- "Targeted-get read channel" refers to the library's existing by-id issue lookup used by other read passes; this feature adds another consumer of it, not a new read capability.
- Retention: receipts persist under the same prune/retain rules as intent-ledger records; no separate retention window is introduced.
- Receipts for runs recorded before this feature ships are not backfilled; the feature starts receipting from its first run.
- CI condition (f) counts only `create-accepted-then-absent` findings; `create-unverified` and `create-delayed-visibility` never affect it.
- This feature changes no behavior of plan/check/inventory or other read-only surfaces beyond producing their existing outputs; receipts and findings arise only from applying runs.
