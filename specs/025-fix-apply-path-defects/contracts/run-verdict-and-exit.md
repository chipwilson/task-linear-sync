# Contract: Run Verdict & Exit-Code Honesty (feature 025)

Covers FR-004/FR-007/FR-008 (shared honesty gap). Amends `ApplyResult.status` (`src/ports/engine.ts`), the run report (`apply.ts` render + `buildPlanReportJson` projection), `ExitCode` (`src/cli/exit-codes.ts`), the CLI apply handler (`src/cli/commands/apply.ts`), and the published exit table (`docs/cli.md`, contracts/command-surface.md §3 row). Additive only: no existing status, exit code, or report line changes meaning.

## C1 — Degraded verdict derivation (engine-owned; single source of truth)

**Given** a run that completed (not `refused`, not `aborted`):

```text
status = findings.isEmpty ? "applied" : "degraded"
```

`findings` = DegradationFinding list (data-model §3):
- every cell outcome `status: "failed"` ⇒ one `create-lost` / generic failed-create finding;
- every indeterminate containment outcome ⇒ one `create-indeterminate` finding;
- every entry channel present in `changedFields` that neither wrote nor converged during the mutation pass ⇒ one `channel-not-applied:<field>` finding (live-already-equal = converged ⇒ no finding).

**Then**:
1. `ApplyResult.status` ∈ `"applied" | "degraded" | "aborted" | "refused"` (`degraded` NEW; programmatic API, MCP apply tool, queue runner pass it through with zero surface-specific logic — Principle V).
2. Run report markdown verdict line: `Outcome: **degraded**`, plus a `## Degradations` section — one bullet per finding (`kind`, taskUuid, field if any, sanitized cause). Absent (with `Outcome: applied`) when clean.
3. Run report JSON gains `degradations: { count, byKind, entries: [{taskUuid, kind, field?, cause}] }` for machine consumers; the plan-report projection (`buildPlanReportJson`) is unchanged for plans (apply-only field).
4. Security assertion `convergence-honesty`: `pass` when zero findings; else `fail` with per-kind counts (pattern parity with `run-abort` / `screening`).

## C2 — Apply-time contradiction reporting (FR-007/FR-008)

- The R7 bound is enforced verbatim; this contract adds ONLY surfacing: a plan-asserted, mutable-by-plan channel that the apply pass bounded out, early-returned around (prefer-newer ⇒ render-file), or otherwise did not write and did not converge ⇒ `channel-not-applied` finding with a cause naming the discriminator.
- Frozen-at-plan-time channels (deferral labels, contracts/plan-entry-title-consistency.md) are NOT findings at apply time — the plan said so honestly.
- No finding may be dropped: `convergence-honesty` MUST be `fail` whenever findings exist (self-checking the surfacing itself).

## C3 — CLI exit-code table amendment (additive row)

| Code | Name | Meaning (docs/cli.md row) |
|---|---|---|
| 0 | SUCCESS | run applied with zero degradations (unchanged) |
| 5 | RUN_ABORTED | aborted for a fail action; reversals where possible (unchanged) |
| 8 | CHECK_FINDINGS | read-only `check` findings (unchanged, read-only lanes only) |
| **9** | **RUN_DEGRADED** [NEW] | applying run COMPLETED but ≥1 degradation: failed/indeterminate creates or a planned, not-applied channel |

- `apply` handler: prints the existing counters + report paths, then returns `ExitCode.RUN_DEGRADED` when `result.status === "degraded"` (report artifacts still written; stdout posture otherwise unchanged).
- `exitCodeForError` stays total and unchanged — degraded is a *status*, never a thrown error.
- Read-only surfaces (`plan`, `check`, `inventory`) never produce 9; mutating surfaces (`apply`, queue-driven apply result reporting) may.
- Fleet/integrator contract: `9` ⇒ "journal is complete and consistent, but this run did NOT converge — inspect Degradations"; safe to re-run (pre-dispatch `failed` intents replay; genuine indeterminates keep their containment).

## C4 — Non-regression guarantees (FR-009)

- Fully converged runs: byte-identical report (no Degradations section, `Outcome: applied`, exit 0) — SC-005 "no false alarms".
- `aborted` runs keep exit 5 and their report shape; `refused` keeps exit 4/6.
- Unaffected task classes (unchecked creates, lane creates, non-title conflict cells, genuine post-dispatch indeterminate) produce identical outcomes, intents, and journal ops as pinned 0.8.0.

## Verification hooks

- Unit (pure): verdict derivation over outcome/finding fixture sets incl. mixed converged+degraded (worst-cell wins); exit-code total map covers 9.
- Integration (fake port): injected pre-dispatch config failure ⇒ degraded + exit 9 + Degradations lists create-lost; injected prefer-newer tracker-newer title cell ⇒ degraded + channel-not-applied:title; clean run ⇒ applied + exit 0 + no section (acceptance d).
- e2e (CLI): `apply` exit-code matrix 0/4/5/9 through the real command surface over the fake port.
- Doc gate: `docs/cli.md` table row 9 present (Documentation duty — same change as the code).
