# Contract C18: Run Report and CI — Multi-Carrier Escalation Detail and Condition (e)

**Owns**: additive `report.json` fields for multi-carrier entries (`src/engine/report.ts`), the human clause extension, `check` surfacing, and the new CI ConditionId (e) (`src/ci/evaluate.ts`, `src/ci/settings.ts`, `src/ci/main.ts`, `action.yml`).
**Consumers**: operators, pinned external fleet (ledger/report readers), `check`/CLI output, `CI_Enforcement_Action`.
**Base**: 029 C13 (containments projection, condition (d), decomposition arithmetic) — AMENDED additively only; condition (d) semantics UNCHANGED (spec FR-013).

## C18.1 Projection extensions (additive-optional)

- C18.1.1 `ContainmentEntry` gains optional `carriers: [{ issueKey, title }]`, emitted for multi-carrier rows whose newest snapshot stores them (data-model §7). Absent otherwise; zero tracker reads (ledger-only projection posture of `build.ts` L872–878 / `apply.ts` L2830–2832 unchanged).
- C18.1.2 `remediation` for evidence-bearing multi-carrier rows lists BOTH paths (`source-title-fix`, `intent-release`); evidence-less rows keep `remediation: []` + `note: "legacy-contained"` (029 C13.1.4 pattern reused — escalation without a false promise).
- C18.1.3 `byClass`/`count` semantics unchanged (029); decomposition arithmetic (C13.3.1) unchanged; contained entries keep existing degradation vocabularies with 029's additive attributes only.

## C18.2 Human clause extension

- C18.2.1 The "Contained — remediation required" section renders one clause per multi-carrier entry naming the row, BOTH+ carriers (issue key + title) from the newest snapshot, and the two exits with the rename guidance ("rename one side so the decorated titles become distinct; then re-apply, or record `intent-release` for a single non-creating re-resolution"). Sufficient to choose the right rename from the report alone (FR-008).
- C18.2.2 Re-contained rows name the CURRENT (newest-snapshot) carriers; persisting containment keeps the run honestly degraded (exit 9, `RUN_DEGRADED`, `src/cli/exit-codes.ts` L31 — table unchanged end-to-end).
- C18.2.3 `check` prints the same clauses and `containments` projection (read-only, zero transitions, check exit semantics unchanged).

## C18.3 CI condition (e) `contained-multi-carrier`

- C18.3.1 New ConditionId joining the stable order after (d); evaluated PURELY from `containments.byClass["multi-carrier"]` > `containedMultiThreshold` (default 0) when enabled. Condition (d) `contained-zero-carrier` keeps its exact zero-carrier scope, settings, and byte-stable payload semantics (FR-013).
- C18.3.2 Settings: `fail-on-contained-multi` / `TLS_CI_FAIL_ON_CONTAINED_MULTI` (default TRUE) + `contained-multi-threshold` / `TLS_CI_CONTAINED_MULTI_THRESHOLD` (default 0) via the standard config deep-merge (Principle III; platform-generic, zero organization literals). Opting out is explicit and documented.
- C18.3.3 Additive-only consumers: pinned pre-030 CI settings parse (a)(b)(c)(d) unchanged; `counts`/`triggered` gain the new condition only when enabled; `action.yml` gains the matching additive inputs (029 precedent form).

## C18.4 Additive-only enforcement (testable)

- C18.4.1 Contract tests byte-diff every pre-030 field of `report.json` against retained 0.13.0 fixtures for equivalent scenarios; fully converged runs stay byte-identical (SC-006).
- C18.4.2 Determinism: identical inputs/durable state ⇒ byte-identical reports including carrier order (stable-sorted by `issueKey`), clause text, and counts (Principle IV).
- C18.4.3 The degradation/finding `kind` enum gains no value; multi-carrier escalation rides 029's `containments` projection vocabulary plus the C15 additive `featureIdentityMismatch` attributes.
