# Contract C2: Receipt Read-Back and Cross-Run Resolution

**Scope**: the same-run read-back pass, the pre-apply re-read pass, and the tri-state
resolution rules. Normative for FR-004…FR-009, FR-012, FR-016, SC-001, SC-002, SC-003,
SC-007; read-only posture per constitution I.

## C2.1 Same-run read-back pass

1. Placement: inside the apply run AFTER the mutation pass and checkpoint advance, BEFORE
   the run report is written. Reads ONLY `port.getIssue`; ZERO tracker mutations anywhere in
   the pass (SC-007). Scope: exactly the ids receipted this run; ≤ 1 read per receipt;
   sequential per-id reads following the `trackerDrift` precedent — rate-limit/retry
   posture comes from the port layer (`retryClass: "non-create"`, Retry-After honored),
   and `notFoundMeansNull: true` provides the null-vs-throw split.
2. Each receipt resolves to EXACTLY ONE outcome from its own read evidence (never inherited
   from a sibling in a partial batch):
   - `present` — a view returned; receipt CLOSED (never re-read, never in findings);
   - `absent` — the read SUCCEEDED and returned null (authoritative absence; attestation
     carries `notFound: true` + read timestamp);
   - `read-failed` — the read threw after the port's retries (error/timeout/degraded
     channel; attestation carries screened `failureDetail`); never reported as absence
     (`probeCarriers` discipline).
3. A failed read-back NEVER re-creates the row, NEVER auto-retries the mutation, and NEVER
   influences any containment/release/retry vocabulary (FR-008).

## C2.2 Findings (evidence-pairing rule)

1. `create-accepted-then-absent` requires BOTH halves: the durable receipt AND an `absent`
   attestation on that same receipt. It is the ONLY surface permitted to attribute loss to
   the server. Each run observing absence carries one fresh attestation (persistent, loud,
   evidence-bearing).
2. `create-unverified` covers: `read-failed` attestations, receipts without a usable id,
   and receipts unresolved at run end. It blames nobody, is excluded from
   `acceptedCreateLosses.count` and from CI condition (f), and NEVER degrades the verdict.
3. `create-delayed-visibility` is appended (attestation `present` + `delayedVisibility:
   true`) when and only when a receipt whose latest outcome was `absent` reads present;
   informational only, never a finding, never degrades. A receipt whose latest outcome was
   `read-failed`/`unobserved` reading present records plain verification — no marker (no
   absence was ever claimed), no finding.
4. Absence of evidence is never loss: with no successful `absent` observation there is no
   loss entry, no projection `count` increment, and no CI (f) contribution — ever.

## C2.3 Pre-apply re-read pass (later-visibility resolution)

1. Placement: after gates, lock acquisition, and the plan-stability re-check; BEFORE
   `deriveFlows` and any mutation work ("before doing any work"). Scope: every receipt
   whose latest outcome ∈ {`absent`, `read-failed`, `unobserved`} (interrupted or unread
   receipts resolve too — research R8). Bound: ≤ 1 `getIssue` per unresolved receipt.
2. Outcomes per receipt: present ⇒ close + (only from `absent`) the delayed-visibility
   record, run continues normally; absent ⇒ the accepted-then-absent finding REPEATS this
   run with a fresh attestation; read-failed ⇒ `create-unverified` this run; from
   `read-failed`/`unobserved` to absent ⇒ the FIRST accepted-then-absent finding (both
   halves exist — FR-016).
3. If the run later aborts, no findings surface (existing aborted posture) — durable
   attestations are observations, not claims.

## C2.4 Where findings live

- Durable history: the receipt row's `attestations[]` (single source of truth;
  delayed-visibility included — informational records do not enter the report projection).
- Run surface: the `acceptedCreateLosses` projection (C3) + degraded verdict contribution
  (C3.4). No `DegradationFinding.kind` value is added; `## Degradations` shape is frozen.

## C2.5 Enforcement

Integration (fake port, `scriptFailure`/world-map deletion): loss → finding with both
halves + exit 9 + zero further create requests across all runs; delayed visibility across
two runs → informational record, no finding on run 2; read outage → `create-unverified`,
loss count 0, condition (f) passes; partial batch → per-receipt resolution; pre-apply
re-read → repeat finding with two attestations, then late visibility → closed with the
marker; interrupted run → receipt `unobserved`, next run resolves it. Property-style:
across every scenario, the request log shows ZERO create/retry/replay calls from 032 code.
