# Contract C10: Run Report — Additive Re-Ambiguity Projection

**Owns**: `report.json` degradations/reconciliations additions (`src/engine/report.ts`) and the human Degradations section.
**Consumers**: external integration-test fleet (pinned consumers), operators, `check`/CLI output.
**Base**: 025's degradations projection + 027's reconciliations projection. Amends neither.

## C10.1 Degradations entry attributes

On existing `kind: "create-indeterminate"` entries, ONLY these optional fields are added:
`reAmbiguous?: true` · `reAmbiguityCount?: number` · `ambiguityClass?: "zero-carrier" | "multi-carrier" | "search-failure"` · `intentId?: string` · `attemptCount?: number` · `terminal?: "contained-reambiguated"`.

- C10.1.1 The `kind` enum gains NO value; `count` and `byKind` keep their meanings (a re-ambiguous row is one `create-indeterminate` entry).
- C10.1.2 A first-time ambiguity entry carries NONE of the new fields; presence of `reAmbiguous === true` is the machine-distinguishability rule (spec clarification 2026-12-02).
- C10.1.3 `attemptCount` counts create dispatches for the intent (original + guarded attempt), each dispatch absence-proof-guarded per 027; ≤ 2 always.
- C10.1.4 The cause sentence may append `"reproducible — observed N times"`; the sentence remains explicitly NOT a matching surface (027 clarification restated) — consumers match `kind` + C10.1 fields.

## C10.2 Reconciliations projection attribute

027's reconciliation entries gain `viaAlternateChannel?: true` when adoption followed the alternate-channel attempt. All other reconciliation semantics and shapes are 027's unchanged (adoption still counts as `reconciled`, never recreated).

## C10.3 Verdict and exit invariants

- C10.3.1 Unresolved re-ambiguity ⇒ Degradations section present + `degradations` JSON field + exit 9 (`RUN_DEGRADED`). No new exit code exists; `exitCodeForError` is untouched.
- C10.3.2 A run where every formerly-ambiguous row healed (adoption, alternate-channel adoption, or deterministic landing) exits 0 with NO Degradations section.
- C10.3.3 The human section ordering, section presence rules, and clean-run byte-identity posture (025 FR-009 lineage) are unchanged; only the extra clause per C10.1.4 differs on affected entries.

## C10.4 Additive-only enforcement (testable)

- C10.4.1 Contract test diffs every PRE-028 field of `report.json` against retained 0.11.0 fixtures for equivalent scenarios and asserts byte-identical values/shapes (SC-005).
- C10.4.2 A consumer parsing only pre-028 fields must round-trip post-028 reports unchanged (unknown-field tolerance).
- C10.4.3 Title-normalization note (long-title fix, research D6) appears ONLY on cells dispatched with a shortened title, and only as an optional per-cell field — never replacing `desiredTitle`.
