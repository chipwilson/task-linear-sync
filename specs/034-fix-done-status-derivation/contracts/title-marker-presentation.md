# Contract: Checkmark-Free Title Presentation (feature 034)

Covers FR-008, FR-009, FR-010, FR-011 (spec §Requirements). Owner: the engine presentation seam
(`src/engine/derived-title.ts` composing a new `titles/` primitive), used identically by the plan
lane (`build.ts`) and the apply lane (`apply.ts` Unit build + 031 rollup re-composition) — SC-005
byte-equality by single shared code path (constitution V). Mirrors the 026 `applyTitlePreset` and
017 C3.5 (raw-vs-presented) precedents.

## C1 — Presentation composition (new, ordered)

```text
rawBaseTitle   = deriveTitle(task, config).baseTitle            # render span — marker KEPT (005)
baseTitle      = stripConsumedMarker(adapterDerivedTitle(raw, task, adapter, config), task)   # 017 tag strip, then 034 strip
presentedTitle = applyTitlePreset(baseTitle [+ rollup qualifier], featureName, preset)        # 026 composition, unchanged
```

1. `stripConsumedMarker(title, task)` is exported from `src/titles/` (byte-exact sibling of
   `applyTitlePreset`/`decorateFeaturePrefix`). It removes the trailing marker **iff**
   `task.kind === "heading"` and the title ends with the exact C1.1 grammar token of
   `completion-derivation.md` (`/\s✅$/` after right-trim): the removed bytes are exactly the marker
   plus its single separating whitespace, applied ONCE.
2. **Then** the predicate is the marker grammar itself — the same predicate that fires the C1
   completion signal — so “marker consumed as completion” and “marker stripped from the title”
   cannot disagree (one grammar, no drift seam).
3. **Then** `criteria`-complete tasks with no trailing marker, all checklist tasks, and all document
   tasks pass through byte-identically (C4 authority matrix of completion-derivation.md).
4. **Then** the 031 rollup qualifier (` (N tasks)`) appends AFTER the strip, so
   `## Tasks ✅` + qualifier presents `Tasks (N tasks)` — the strip never has to see a mid-string marker.
5. **Then** mid-title markers stay intact in presentation: `T009: ✅ is not a valid prefix here` is
   returned unchanged (spec US2 scenario 4).
6. Idempotence: `strip(strip(x)) === strip(x)`; presenting an already-stripped title through the
   composition again changes nothing (constitution IV; no progressive mutation across runs).

## C2 — Classification and checkpoint inputs

1. `titleChanged` compares the NEW `presentedTitle` (marker-free for marked-complete heading tasks)
   against `Checkpoint.title`; a pre-fix checkpoint written with the marker therefore yields exactly
   one rename cell, after which `advanceCheckpoint` stores the marker-free `title`/`baseTitle`
   atomically (026 A-026-2 C2.1) and further runs are no-ops (SC-004).
2. The prefix-vs-text taxonomy (026 contract C3) compares the marker-free `baseTitle` against
   `Checkpoint.baseTitle ?? Checkpoint.title`; the one-time post-upgrade flip is a
   `title-prefix-changed`/`title-changed` cell of the ordinary convergence pattern — no new taxonomy member.
3. Create cells carry the marker-free presented title from the first dispatch (FR-008 without a
   follow-up rename).

## C3 — Render-side byte fidelity (the non-negotiable half)

1. The repository write-back (`landAssignedTaskLine` → `renderTaskLines`, and the conflict
   `render-file` path) keeps consuming `rawBaseTitle` — the marker — UNCHANGED. No renderer or
   strip function may remove the marker from repository bytes (FR-010).
2. `stripTitleForRender` gains no marker logic: it strips the feature prefix / configured prefixes
   from the PRESENTED form only when composing render input elsewhere; the 034 strip never runs on
   the render side, so the author’s completion signal can never be erased from the source.
3. Round-trip: for any fixture containing markers, `render(parse(file))` is byte-identical when no
   title change is planned, and the only bytes that ever change on the task line remain the
   `[KEY-N]` span and (for checklist kinds) the checkbox state byte (004 contract unchanged).
4. Descriptions are untouched: the mirrored section (including `✅` body lines and checked criteria
   wherever they sit in the body) propagates as today — this feature changes title presentation and
   completion derivation only (FR-011).

## C4 — Matching non-regression (research R9)

1. Matching inputs are the marker-free presented title from C1 — matching code and `normalizeTitle`
   are NOT modified (no emoji-folding, no fleet-wide band shifts).
2. Already-paired issues stay paired: durable-identity matching (constitution II) precedes
   title/margin gating, so the rename flows through the ordinary update channel of the SAME pair —
   a marker drift never orphans, re-keys, or duplicates a tool-owned issue (identity seed excludes
   title text — `taskStableSeed` unchanged).

## Verification hooks

- Unit (titles): strip grammar table (fires; every non-firing form of completion-derivation C1.2;
  checklist/document inert; idempotence; mid-title preservation); byte-equality of `strip` output
  against hand-computed spans.
- Integration (fake port): bootstrap create carries marker-free title AND done state (US2-1);
  stranded issue with marker title + Backlog state renames AND moves in ONE update cell —
  `changedFields: ["title", "state"]` (US2-2, 025 lesson asserted); second run zero cells (US2-3).
- e2e (CLI plan/report): plan JSON shows the title-only cell for an already-Done marker issue.
- Regression: every pre-034 title fixture is byte-identical (C1.3 non-firing kinds; SC-005).
