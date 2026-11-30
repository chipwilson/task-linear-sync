# Phase 1 Data Model: Default-On `<Feature_Name>:` Issue Title with Configurable Title Preset (feature 026)

**Feature**: `specs/026-feature-prefixed-issue-titles/spec.md` | **Date**: 2026-11-30
Terminology follows the `specs/requirements.md` glossary (`Feature_Name`, `Stable_UUID`,
`Checkpoint`); research decisions R1–R8 as cited.

## 1. New configuration entity — `issueTitlePreset`

| Member | Type | Default | Rules |
|---|---|---|---|
| `issueTitlePreset` | `"feature-prefixed" \| "plain"` | `"feature-prefixed"` | Workspace-wide single value (clarification Q5); deep-merged per existing precedence (built-in → config file → programmatic overrides); invalid value refused before any parsing/mutation with a named diagnostic (R2). |

- `feature-prefixed` — tracker presentation title = `<Feature_Name>: ` + derived title,
  decoration applied exactly once (exact-front detect-then-prepend, `src/titles/decorate.ts`).
- `plain` — tracker presentation title = derived title, no automatic decoration
  (reproduces the current release byte-for-byte; spec SC-004).
- Resolved value rides `ResolvedConfig` and is projected into `TitleConfigSlice`
  (`issueTitlePreset` member) so `deriveTitle` reads it as pure configuration.

## 2. Title value taxonomy (one derivation per task per surface)

| Value | Definition | Where consumed |
|---|---|---|
| `baseTitle` | 005 rule output (or pass-through raw title), adapter transforms NOT yet applied — unchanged from 005 | title-rule internals; unit vocabulary |
| comparison title | `adapterDerivedTitle(baseTitle, …)` — undecorated | description-conflict machinery inputs unchanged; NOT the checkpoint title |
| `presentedTitle` | preset-gated decoration of `adapterDerivedTitle(baseTitle, …)`: prefixed ⇒ `decorateFeaturePrefix(adapterTitle, featureName)`; plain ⇒ `adapterTitle` (R3/R4) | create `title` input; update `patch.title`; checkpoint `title`; plan `desiredTitle`; report/MCP display — after `screenText` |

Validation rules (from spec Edge Cases / R6):

- `featureName` absent/empty ⇒ `presentedTitle === adapterTitle` under any preset (FR-004).
- `adapterTitle` empty/whitespace-only ⇒ `presentedTitle === adapterTitle` — the prefix
  is never written alone (R6.1).
- Decoration is exact-front: `adapterTitle.startsWith("<featureName>: ")` ⇒ unchanged;
  never fuzzy, never compounding (FR-003).
- Decoration precedes screening; the screener's output is the transmitted string (R6.2).

## 3. Entity: `Checkpoint` (002 frozen shape — additive amendment A-026-2)

| Field | Status | Meaning from this feature |
|---|---|---|
| `title` | existing | **unchanged semantics** — the exact screened string the tool wrote to the tracker; equals the screened `presentedTitle` from feature 026 on (pre-026 records hold the undecorated title and read as pre-upgrade state; no migration, R4) |
| `baseTitle` | NEW optional | screened undecorated title the tool wrote (classification input, §4) |
| `featureName` | NEW optional | feature identity used for the presentation title (FR-010; explicit move detection, FR-013) |

- Legacy record (fields absent): `effectiveBase := title` (pre-026, title WAS the
  undecorated write); `featureName` treated as unrecorded.
- Field additions are additive-only; absent fields are never back-filled silently —
  a write advances all three fields atomically with the run's checkpoint persistence.

## 4. Classification state machine (per matched task with a checkpoint; R5)

```
derivedBase      = adapterDerivedTitle(deriveTitle(task, config).baseTitle, …)   // undecorated
desired          = screenText(present(preset, derivedBase, featureName))
stored           = checkpoint.title
effectiveBase    = checkpoint.baseTitle ?? checkpoint.title
titleChanged     = desired !== stored
prefixDriven     = titleChanged && derivedBase === effectiveBase
```

| Condition | Reason label | changedFields |
|---|---|---|
| `titleChanged && prefixDriven` | `title-prefix-changed` (NEW machine label) | `["title"]` |
| `titleChanged && !prefixDriven` | `title-changed` (existing) | `["title"]` |
| `!titleChanged` | (none for title) | unchanged |

- The two title labels are mutually exclusive on an entry.
- Frozen / conflict-deferred cells defer prefix churn exactly like text churn:
  `title-deferred:*` labels unchanged, 025 `title-channel-consistency` guarantee
  extended to accept `title-prefix-changed` where it accepted `title-changed` (R5).
- Create cells: no checkpoint exists ⇒ no title reason; the create input simply
  carries `desired` (bootstrap edge case, spec).
- Preset `plain`: `presentedTitle === adapterTitle`; churn fires only when the
  stored write differs (e.g. flipping from prefixed ⇒ one `title-prefix-changed`).

## 5. Transition table — the three one-time-update populations

| Stored state (start) | Preset | Derived | Outcome run 1 | Outcome run 2+ (unchanged inputs) |
|---|---|---|---|---|
| `title="Rotate the alpha report"`, no new fields (legacy) | `feature-prefixed` | desired `auth: Rotate the alpha report` | ONE update, label `title-prefix-changed`; checkpoint advances `{title:"auth: …", baseTitle:"Rotate …", featureName:"auth"}` | no-change (SC-002, SC-007) |
| decorated checkpoint `{title:"auth: …", baseTitle:"Rotate …", featureName:"auth"}` | `plain` | desired `Rotate the alpha report` | ONE update, label `title-prefix-changed`; all three fields advance | no-change |
| decorated checkpoint, feature `auth` | `feature-prefixed`, task file moved to `specs/billing/` | desired `billing: Rotate the alpha report` | ONE update, label `title-prefix-changed`; same issue id (durable identity, FR-013) | no-change |

Text-change cases (derivedBase ≠ effectiveBase) keep `title-changed` and carry the
correct prefix in the same write; they are NOT counted as prefix-driven (SC-007).

## 6. Entity: `PlanTaskEntry` (002 frozen plan shape — additive amendment A-026-3)

| Field | Status | Meaning |
|---|---|---|
| `desiredTitle` | NEW optional | screened `presentedTitle` for cells that can carry a title (create + matched cells, incl. deferred cells); equals byte-for-byte the title the apply lane writes (SC-005); omitted on cells that never write a title (skipped/unresolved) |

- Report JSON `entries[].desiredTitle` and the markdown report title column surface the
  same string; MCP read-only tools pass the plan through unchanged (FR-005).
- Unmapped-issue report entries keep their existing screened `title` field — unchanged.

## 7. Vocabulary delta (machine labels)

| Label | Status | Emits |
|---|---|---|
| `title-changed` | existing | title text differs (`derivedBase !== effectiveBase`) |
| `title-prefix-changed` | NEW | title write caused purely by the preset/decoration/feature-change (R5) |
| `title-deferred:<cause>` | existing | deferral semantics unchanged; now also cover prefix churn |

No new exit codes, no new plan decisions, no new port methods, no new attachment
metadata keys.
