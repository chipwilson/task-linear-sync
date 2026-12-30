# Contract: `headingTaskPolicy` — configuration, scope, grammar freeze (feature 031)

Noted against feature 031 in `docs/contract-amendments.md` as **A-031-3** (new
workspace-wide config key + `structuralHeadings` convention member), together with the
implementing change. Mirrors research R3/R4/R6/R7 and data-model §1–§3.

## C1. Key, values, default, validation

1. `headingTaskPolicy: "container" | "structure"`, built-in default `"container"`;
   resolved into `ResolvedConfig`; a policy slice joins the parsing conventions input
   so the pure parse layer reads exactly what it needs (026 preset precedent).
2. Any other value — including `"legacy"`, `true`, or `null` — MUST be refused at
   config load with the named `HeadingTaskPolicyConfigError` before any parsing or
   mutation (load-time refusal, exit 3; 020/026 precedent). There is NO legacy value
   and NO migration flag (spec Clarifications 2026-12-29; FR-005).
3. Precedence: built-in default → config file → programmatic overrides (unchanged
   deep-merge); the resolved value appears in the effective configuration output.

## C2. Scope of application

1. The policy governs extraction ONLY for adapters whose conventions declare
   `structuralHeadings: true` — built-in rows: kiro, open-spec.
2. For all other adapters (including `generic` and consumer-defined adapters without
   the flag) heading drafts keep 0.13.x treatment: grammar-matching headings are
   heading tasks, the 021 document-title rule applies, phase/summary organizers are
   unchanged, and the policy value has no effect.
3. The flag is a declarative conventions member (discovery owns layout knowledge);
   parsing consumes it via `TaskFileAdapter` without importing adapter internals
   (004 R1 boundary preserved).

## C3. Container semantics (policy-governed adapters)

| Element | `container` | `structure` |
|---|---|---|
| Document-title heading (021 C1 detection) | the file's single **rollup** draft (`structuralRole: "rollup"`); synthesized with base title `Tasks` when the file has no title heading | same single rollup |
| Other grammar-matching headings | **group** drafts (`structuralRole: "group"`), section-binding, orphan-adopting as heading tasks do today | NO draft; title span recorded as `groupHeading` on the checkbox drafts of the section |
| Phase / summary organizer headings | unchanged non-tasks | unchanged non-tasks |
| Checkbox items | leaf tasks | leaf tasks |

1. Exactly one rollup per task file; it is the parent of every group and top-level
   leaf in that file (the issue tree root for the file's list).
2. `groupHeading` metadata is report/tree-facing only; it NEVER reaches the tracker
   (data-model §5).
3. Switching the policy value converges like the 026 preset flip: at most one
   reconciling update per affected task on the next apply, then zero changes (SC-003);
   headings that stop/return being issues pair through their container identity and
   line refs — never title-similarity guesswork.

## C4. Grammar freeze and depth accounting (FR-006; R6)

1. The checkbox grammar (`checkboxPatterns`, `flatChecklistMarkers`), checklist id
   stripping, and issue-ref parsing are BYTE-UNCHANGED; this feature changes heading
   treatment only.
2. `foldDraftsOverCap` never folds a `structuralRole` draft, and containers do not
   count toward descendants' checkbox depth: leaf depth = 1 + enclosing CHECKLIST
   chain only. The checkbox-leaf set discovered for one file is identical between
   `container` and `structure`.
3. Placeholder guard (R7): a heading title span or checkbox title empty after
   HTML-comment + whitespace removal yields an exclusion (`reason: "placeholder"`),
   never a draft — under EVERY adapter and policy (FR-009 absolute); the heading line
   still binds document structure.

## C5. Non-changes (regression fence)

- 020 folding semantics for CHECKLIST chains, 023 subtask anchoring, extent binding,
  body-mirror rendering of non-container sections — unchanged.
- `rollupPattern` checklist-line exclusion (013 vocabulary) unchanged and orthogonal:
  a checkbox line matching it remains excluded as today; it does NOT create a rollup.
- No new config keys besides `headingTaskPolicy`; no per-team/per-path scoping.
