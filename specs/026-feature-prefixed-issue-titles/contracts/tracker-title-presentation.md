# Contract: Tracker title presentation — engine write path, checkpoint record, labels (feature 026)

Noted against feature 026 in `docs/contract-amendments.md` as **A-026-2** (002
`Checkpoint` additive fields) and **A-026-3** (002 `PlanTaskEntry.desiredTitle`),
together with the implementing change. Mirrors research R1/R4/R5/R6/R7 and
data-model §2–§6. All titles crossing this contract are POST-`SecurityScreener`
strings unless stated otherwise.

## C1. Presentation derivation (per task, per surface)

```
adapterTitle  = adapterDerivedTitle(deriveTitle(task, config).baseTitle, task, adapter, config)
presented     = issueTitlePreset === "feature-prefixed"
                  ? decorateFeaturePrefix(adapterTitle, task.featureName)
                  : adapterTitle
trackerTitle  = screenText(screener, presented)
```

1. `trackerTitle` is the ONLY value used for: `createIssue` `title` input; update
   `patch.title`; `Checkpoint.title`; `PlanTaskEntry.desiredTitle`; report/MCP/CLI
   display. The five former `flow.baseTitle` sites in `src/engine/apply.ts`
   (~849, 951, 1300, 1677–1679, 1962) consume it unchanged (research R1).
2. Adapter transforms apply BEFORE decoration; the 017 tag-strip behavior is
   untouched (decoration never re-tags stripped titles).
3. Empty/whitespace-only `adapterTitle` ⇒ `presented === adapterTitle` (no
   prefix-only title is ever written; data-model §2).
4. Decoration precedes screening (research R6.2); no local length limit exists
   (clarification Q4) — tracker-side rejections ride existing per-task failure
   reporting.

## C2. Checkpoint record (frozen 002 shape, additive)

```ts
interface Checkpoint {                       // existing fields unchanged
  readonly title: string;                    // now: screened presented write ("what the tracker holds")
  readonly baseTitle?: string;               // NEW — screened undecorated write
  readonly featureName?: string;             // NEW — feature identity used
  /* taskUuid, issueId, checked?, issueUpdatedAt, issueStateType, descriptionContentHash unchanged */
}
```

1. A title-advancing write sets all three of `title`/`baseTitle`/`featureName`
   atomically with the checkpoint persistence (a partial update is a defect).
2. Legacy records (fields absent) are read as pre-upgrade state:
   `effectiveBase := title`; no migration pass, no back-fill without a write.
3. `Checkpoint.title` MUST equal the exact string the port received for the issue
   title (R12 posture — the screener output, what the tracker holds).

## C3. Reason labels (extending the 025 title-channel vocabulary)

| Predicate | Label | Notes |
|---|---|---|
| `screened presented !== checkpoint.title` AND `derivedBase === (checkpoint.baseTitle ?? checkpoint.title)` | `title-prefix-changed` | upgrade churn, preset flip, feature move (data-model §5) |
| `screened presented !== checkpoint.title` otherwise | `title-changed` | text change; prefix rides the same write |

1. Exactly one of the two labels per title-asserting entry (mutually exclusive).
2. Both assert the `title` channel in `changedFields` or carry a
   `title-deferred:<cause>` label — the `title-channel-consistency` plan guarantee
   (025 contracts/plan-entry-title-consistency.md C2) accepts the new label where it
   accepted `title-changed`; deferral causes are unchanged.
3. Create cells emit neither label (no checkpoint); the create title follows C1.
4. History event wording ("title updated to '<title>'") quotes the presented title.

## C4. Plan entry display (frozen 002 plan shape, additive)

1. `PlanTaskEntry` gains `desiredTitle?: string` = C1's `trackerTitle`, present on
   create cells and every matched cell that can carry a title (including
   conflict/frozen-deferred cells, whose deferral labels already mark them).
2. Byte-equality: for every applied cell, the written title equals the
   plan's `desiredTitle` (SC-005). Plan JSON key `desiredTitle`; markdown report
   column "desired title"; MCP `task_sync_plan`/`task_sync_status` pass it through.
3. Cells that never write a title (skipped, unresolved-block skips) omit the field.
4. Stability guards unchanged: a drifted HEAD/content-hash aborts apply per
   Requirement 12 exactly as today — the new field rides the frozen plan.

## C5. Non-changes (regression fence)

- `Stable_UUID` seed, matching inputs, attachment metadata, description/conflict
  machinery, render-back strip order (`src/titles/strip.ts`) — untouched (FR-010,
  FR-006). Render-back removes the leading `<Feature_Name>: ` prefix as today, so
  repository Markdown never carries the automatic prefix (SC-003).
- The unmapped-issues report section keeps its existing screened `title`.
- No new exit codes, port methods, state files, or attachment URL forms.
