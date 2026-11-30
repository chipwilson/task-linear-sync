# Feature Specification: Fix Apply-Path Defects — Silent Create-Loss, Dropped Title Updates, and Run-Outcome Honesty

**Feature Branch**: `025-fix-apply-path-defects`

**Created**: 2026-11-30

**Status**: Draft

**Input**: User description: "Fix two systematic apply-path defects in task-linear-sync that an external integration-test fleet (the "TLSIT" fleet, which runs the library end-to-end against real Linear across 14 fixture repositories) has root-caused from retained run artifacts and journals. File them as one defect-remediation feature: silent create-loss on checked tasks (finding TLF-001, introduced in 0.8.0) and dropped title updates when a task's title and body change in the same apply (finding TLF-002, predates 0.8.0 — the same branch split exists in 0.7.0; signatures retained under 0.3.1/0.6.0 pins), plus the shared honesty gap both share: a run that lost creates or never applied a planned channel must not report plain `applied`/converged success. Full evidence chains are in the fleet's reports `specs/003-stabilize-fleet-flexible-repos/root-cause/create-loss.md` (TLF-001) and `description-swap.md` (TLF-002); file/line references below are as shipped in pinned 0.8.0. [full text retained verbatim in the triggering request; key file/line anchors: engine/apply.js runCreateFlow ~759 and bare catch ~763; tracker/operations/mutations.js createIssueImpl ~44; engine/build.js conflict branch ~307–332 vs exclusive title drift branch ~333–367; engine/apply.ts changedFields bound ~947]"

## Introduction

Two deterministic defects make the library silently lose data during apply, and a shared reporting gap lets both hide:

- **TLF-001 — deterministic create-loss of checked tasks.** Every checked task (`- [x]`) rides its create with a hard-coded done-state *label* that is not a valid workflow-state identity on a live team (the real completion state's type is `completed`; "done" exists only as a state *name*). Resolution rejects before anything is dispatched, yet the failure is swallowed as an "outcome unknown", the intent is recorded terminal `indeterminate` (replay permanently prohibited), and the run still reports `Outcome: applied` / exit 0. Fleet evidence: 13/9/32 losses on three repositories with 1:1 identifier matches to indeterminate intents; a depth-3 lane lost exactly its 147 checked tasks while 159 unchecked tasks created cleanly in the same lane; zero losses among unchecked tasks anywhere.
- **TLF-002 — title updates unreachable once a description conflict exists.** When a task's title and body change in the same apply (e.g. reordering adjacent task blocks re-keys position-seeded identity), the plan's conflict branch records only the description as changed; the title is recorded only on the exclusive no-conflict branch, and apply treats the changed-field list as a hard bound — so the title is never written. Fleet evidence: identical two-description-diff signature across 9 unrelated repositories on 24 retained runs; 473 retained plan rows assert title drift while omitting title from the applyable field set.
- **Shared honesty gap.** A run that lost creates, or planned a field-level change and then never applied it, currently reports plain converged/applied success — integrators cannot distinguish a containment run from a converged sync.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Checked tasks create reliably (Priority: P1) — TLF-001

A maintainer bootstraps or syncs a repository whose task files contain checked (`- [x]`) tasks. Every task — checked or unchecked — is created in Linear; checked tasks land in the team's configured completion state. No create is silently lost, no task ends in a permanently unrecoverable "indeterminate" state due to a configuration value the library itself supplied, and a fresh bootstrap converges in one apply.

**Why this priority**: This is deterministic, silent data loss on the library's most basic promise (every task lands). Every checked task fails on every run since 0.8.0; the fleet cannot green any checked-task lane until fixed.

**Independent Test**: Bootstrap a clean Linear test team/project from a fixture with 13 checked + 1 open task (kiro/kiro-ec2autoshutdown); apply once; assert all 14 issues exist, the 13 checked ones carry the configured completion state, and zero create intents are indeterminate. Deliverable value is fully demonstrated by this alone.

**Acceptance Scenarios**:

1. **Given** a fresh project and a task file with 13 checked + 1 open task, **When** one apply runs, **Then** 14 issues exist, checked issues carry the configured completion state, and zero indeterminate intents are recorded.
2. **Given** a file mixing checked and unchecked tasks, **When** one apply runs, **Then** every task — checked and unchecked — is created exactly once.
3. **Given** a depth-3 lane with 383 tasks of which 147 are checked, **When** the lane syncs, **Then** all 383 tasks land and verification shows zero diff against the approved baseline.
4. **Given** a configured completion state whose *name* is valid on the live team, **When** a checked task creates, **Then** the create dispatches with the resolved state's real identity (resolved by name from the live workflow snapshot — the same path the update flow uses), never a hard-coded literal, and never rejects before dispatch.
5. **Given** a create that fails before anything is dispatched (nothing could possibly have reached the tracker), **When** the apply records the outcome, **Then** the cell fails loudly with a diagnostic, **no** terminal indeterminate intent is written, and the task remains eligible for a future apply.

---

### User Story 2 - Title and body changes converge together (Priority: P1) — TLF-002

A maintainer reorders two adjacent task blocks (or otherwise changes a task's title and body in the same apply). The matching issues converge to the new title **and** new body within at most two apply rounds, and the library's own report shows a title mutation was applied for the re-keyed cells. A description conflict never freezes the title channel.

**Why this priority**: Equally critical: it corrupts the visible state of existing issues on a routine human edit (reordering), across 9 unrelated repositories, and makes correct bodies look wrong to title-based verifiers ("description-pair swaps").

**Independent Test**: On a synced fixture, swap the first adjacent task pair (e.g. cc-sdd photo-albums-en efcfcc6a+d5c1bcd0); run applies until convergence; assert ≤ 2 rounds, both issues carry the NEW title and NEW body, and the report lists a title mutation for the re-keyed cells.

**Acceptance Scenarios**:

1. **Given** two synced adjacent tasks, **When** their blocks are swapped and apply runs, **Then** within ≤ 2 rounds both matched issues carry the new title and the new body.
2. **Given** a task whose title and body both changed and whose body also triggers a description conflict, **When** the plan is built, **Then** the entry's applyable field set includes the title channel alongside the conflict handling (a conflict freezes description semantics only, never the title).
3. **Given** a plan entry whose reasons assert title drift, **When** the plan is emitted, **Then** the entry either includes title in its applyable fields or carries an explicit, machine-visible label/assertion explaining why not — silent disagreement between the two is prohibited.
4. **Given** a planned title channel that the apply-time field bound excludes, **When** the plan had asserted that drift, **Then** the contradiction appears in the run report instead of being dropped (the bound itself remains in force).
5. **Given** the five description-swap fleet repositories, **When** they sync on the fixed release, **Then** they verify zero-diff against approved baselines.

---

### User Story 3 - Runs report what actually happened (Priority: P2) — shared honesty gap

An integrator (human or CI) relies on the run report and exit code to decide whether the sync converged. A run that lost a create, hit an indeterminate intent, or planned a field-level change it never applied must say so — in the summary and in the exit code — and must never masquerade as plain `applied`/converged success.

**Why this priority**: This is what let both defects survive undetected in green pipelines. It turns both defects from silent into loud for any residual or future regression, and is required by acceptance item (d). Slightly lower priority only because P1 stories shrink the population of such runs to near zero.

**Independent Test**: With an injected pre-dispatch create failure and with an injected bounded-out title channel, run apply and assert the report summary names the failed creates / unapplied channels per field and the process exits non-zero while still journalling normally.

**Acceptance Scenarios**:

1. **Given** a run in which one or more creates fail or end indeterminate, **When** the run finishes, **Then** the report summary lists the failed/indeterminate creates and the exit code is non-zero — never a bare `Outcome: applied` / exit 0.
2. **Given** a run whose entries still assert drift after the mutation pass (title stale, conflict re-armed), **When** the report renders, **Then** the unapplied channel is visible per field ("planned, not applied") and the run is not reported as plain converged success.
3. **Given** a fully converged run with no lost creates and no bounded-out channels, **When** the report renders, **Then** it reports plain applied/converged success and a zero exit code exactly as today (no false alarms).

---

### Edge Cases

- Checked task on a team whose configured completion-state name exists but whose state *type* differs from any built-in expectation — resolution must follow the live snapshot by name, not a hard-coded literal.
- Checked task whose completion state cannot be resolved at all — this must fail as a loud, pre-emptive configuration diagnostic before any dispatch (never a post-hoc "outcome unknown", never an indeterminate intent).
- Create dispatch is sent but the response is lost/ambiguous (genuine crash window) — the existing crash-window reconcile remains: exactly one attempt, reconcile for carriers, terminal `indeterminate` only when the outcome truly cannot be established; never auto-replayed.
- Lane-labeled creates (lanes with their own state label) already resolve via the live snapshot — their behavior must not change.
- Task whose title changed but body did not (no conflict) — unchanged behavior: title updates as before.
- Description conflict without title change — unchanged behavior: conflict semantics (freeze description) unaffected.
- Bounded-out channel (R7 field bound) where the plan asserted drift — bound still enforced, but the contradiction is reported rather than silently dropped.
- Parent/child trees where a parent's create fails pre-dispatch — the subtree-skip posture must still hold (children not created under a parent that didn't land), now without poisoning the parent intent as permanently unreplayable.
- Mixed runs: some cells converge, one create is lost — the overall run outcome reflects the worst cell (degraded), not the majority.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001** (TLF-001): A create for a checked task MUST resolve the completion state through the same live-workflow-snapshot, name-based resolution the update flow already uses (yielding the resolved state's real identity), or omit the create-time state and ride the existing post-create state patch — the create flow MUST NOT pass a hard-coded state label literal. *(engine/apply.js runCreateFlow ~759, pinned 0.8.0)*
- **FR-002** (TLF-001): Create dispatch MUST accept a configured completion-state NAME and resolve it by name as a fallback before rejecting, so a config-valid completion state can never pre-dispatch-throw on a create. *(tracker/operations/mutations.js createIssueImpl ~44)*
- **FR-003** (TLF-001): A create failure in which nothing was dispatched MUST fail the cell loudly with a diagnostic and MUST NOT write a terminal indeterminate intent — the task stays eligible for future applies. Only genuine post-dispatch ambiguity (crash window) may enter the reconcile-then-indeterminate path, preserving the library's discovery contract ("…so it is not indeterminate") and the never-auto-retry-create rule. *(engine/apply.js bare catch ~763)*
- **FR-004** (honesty, TLF-001): A run with failed or indeterminate creates MUST NOT report bare `applied`/success. Failed/indeterminate creates MUST appear in the report summary and MUST be reflected in a non-zero exit code.
- **FR-005** (TLF-002): The title channel MUST NOT be gated on "no description conflict". When title drift is detected, the entry's applyable field set MUST include the title on both the conflict branch and the drift branch (mirroring how the lane-state evaluation adds the state channel to cells left mutable by either branch). *(engine/build.js ~307–367)*
- **FR-006** (TLF-002, self-consistency): A plan entry whose reasons include title-changed MUST carry the title in its applyable fields, or MUST carry an explicit assertion/label stating why it does not (mirroring the completion-state-validation assertion pattern). Silent disagreement is prohibited.
- **FR-007** (TLF-002, contradiction surfacing): If any planned channel is bounded out (R7) while the plan asserted the corresponding drift, the run report MUST surface the contradiction. The R7 bound itself remains in force and is not relaxed.
- **FR-008** (honesty, TLF-002, convergence): A run whose entries still report drift after the mutation pass (title stale, conflict re-armed) MUST NOT report plain converged success; "planned, not applied" MUST be visible per field.
- **FR-009** (scope guard): The fixes MUST NOT change behavior for tasks whose state is unaffected, for unchecked-task creates, for lane-labeled creates, for conflict handling of descriptions, or for genuine post-dispatch indeterminate containment; no new failure modes are introduced.
- **FR-010** (architecture guard): Both fixes MUST land within the existing durable-create-intent architecture and the existing changed-field-bound (R7) model — corrections of resolution, branch inclusion, and outcome reporting only.
- **FR-011** (release): The remediation MUST be publishable as a patch/minor release so the pinned external fleet can retarget and its lanes turn green with no test-expectation changes (the fleet never weakens a test to accommodate a library bug).
- **FR-012** (test duty, per Constitution VI): Each acceptance scenario below MUST be covered by automated hermetic tests (fake tracker port, zero real Linear calls), including regression tests reproducing the fleet signatures: checked-task create loss (1:1 indeterminate uuids) and title-drift-without-applyable-title (the 473-row disagreement class).

### Key Entities

- **Create Intent**: the durable, per-task create anchor (intent identifier, status lifecycle: open → landed | indeterminate). This feature narrows *entry* into `indeterminate` to genuine post-dispatch ambiguity only; pre-dispatch failures never create one.
- **Plan Entry (cell)**: per-task planned outcome carrying reasons (e.g. title-changed, description-conflict) and the applyable field set (changed fields) that apply treats as a hard bound. FR-005/FR-006 make the reasons and the field set self-consistent for the title channel.
- **Completion-State Resolution**: name-based resolution of the configured completion state against the live workflow snapshot, shared by the create and update flows; yields the resolved state's real identity.
- **Run Report / Run Outcome**: summary + exit code presented to integrators; gains degraded states for lost creates and for planned-but-unapplied channels, with per-field visibility.
- **Contradiction Finding**: a reported record that the plan asserted drift for a channel that was bounded out or not applied.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A fresh bootstrap of the checked-task repository (kiro/kiro-ec2autoshutdown: 13 `- [x]` + 1 open) lands all 14 issues with **zero** indeterminate intents in a single apply; mixed checked/unchecked files land **100%** of tasks (currently: 100% of checked tasks lost).
- **SC-002**: The three create-loss fleet repositories (13/9/32 retained losses) and the depth-3 lane (383 tasks, 147 checked) verify **zero-diff** against approved baselines on the fixed release.
- **SC-003**: A swap of the first adjacent task pair (cc-sdd photo-albums-en efcfcc6a+d5c1bcd0) converges in **≤ 2 apply rounds** with both issues carrying the NEW title and NEW body, and the library's own report shows a title mutation for the re-keyed cells.
- **SC-004**: The five description-swap fleet repositories verify **zero-diff** against approved baselines on the fixed release; the count of plan rows asserting title drift while omitting title from applyable fields (473 retained rows today) drops to **zero** without unlabeled exceptions.
- **SC-005**: **100%** of runs that lose a create, hit an indeterminate intent, or bound out a planned channel report a degraded outcome in the summary **and** exit non-zero; **100%** of fully converged runs continue to report plain applied/converged success with exit 0 (no false alarms introduced).
- **SC-006**: The TLSIT fleet re-pins to the fixed release and all 14 fixture repositories' lanes turn green **without any change to fleet test expectations**.

## Assumptions

- The fleet's root-cause reports (create-loss.md, description-swap.md) accurately describe the pinned 0.8.0 defects; the current main branch is verified to still carry both signatures (hard-coded create-time done-state literal in the apply create flow; title pushed only on the exclusive drift branch in plan build).
- "Completion state" is the per-team configured workflow-state name (per feature 024's platform-default exception); it is validated against the live team workflow before mutation, so a config-valid name always resolves at apply time.
- Exit-code honesty: any degraded run exits non-zero; integrators today already treat non-zero as failure (the documented convention for mutating commands). A degraded-but-contained run and a hard-abort run MAY share the same non-zero exit code as long as the report distinguishes them.
- Release classification: default to **minor** (outcome/exit-code semantics change for integrators); a patch label is acceptable if the maintainers judge the reporting change non-breaking. Fleet acceptance is agnostic to which label, so long as the version is retargetable.
- The R7 changed-field bound and the durable-create-intent replay-prohibition for *genuine* indeterminate outcomes are sound and retained; this feature only stops *manufactured* indeterminates (pre-dispatch failures) and silent channel drops.
- Constitution tension note (Compliance review): the Additional-Constraints "Resilience" clause ("a failed create is recorded as indeterminate and reconciled") is read, together with the discovery contract ("so it is not indeterminate"), as applying to outcomes that are genuinely unknown after dispatch. FR-003 codifies that reading — a nothing-dispatched failure is a known outcome (nothing happened) and is not indeterminate. No constitution amendment is required; the never-auto-retry-create rule is untouched.
- Fleet fixture identities (kiro/kiro-ec2autoshutdown, cc-sdd photo-albums-en, the 3+5+1 repository lists) are verification data for acceptance, not library configuration; they introduce no organization-specific literals into the shipped library (Constitution Principle III).
- Test-first duty (Constitution Principle VI) is honored via FR-012: every acceptance scenario gets at least one automated hermetic regression test reproducing the fleet signature.

## Out of Scope

- Changing description-conflict semantics (freeze/conflict-marker behavior) beyond unsticking the title channel.
- Relaxing or reworking the R7 field bound itself.
- Changing indeterminate containment/replay-prohibition semantics for genuine post-dispatch ambiguity.
- Fleet-side tooling, baseline regeneration, or any change to fleet test expectations.
- Rollback/history-page/MCP surface changes except where the degraded run outcome must flow through them unchanged.
