# Contract: `archivedPlanExclusions` — the declared-exclusion report projection (feature 038)

Noted in `docs/contract-amendments.md` as **A-038-2** (plan-JSON and run-report projection),
together with the implementing change. Mirrors research R4/R5 and data-model §2, §5.
Absence-posture precedent: `acceptedCreateLosses` (032 amendment A-032-1) — the field is
ABSENT when there is nothing to say, never present-and-empty.

## C1. Projection shape

1. `archivedPlanExclusions?: { count: number; files: readonly string[] }` on the plan JSON and
   on the run report; the run report renders a markdown section `## Archived Plan Exclusions`
   reading "N archived plans excluded by archivedPlansPolicy" with the filenames listed.
2. `count === files.length`; `files` are repository-relative POSIX paths in ascending byte
   order, copied verbatim from `DiscoveryResult.excludedArchivedPlans`
   (`contracts/superpowers-archive-root.md` C1; `data-model.md` §2).
3. The projection is a pure function of run inputs (determinism, constitution IV): identical
   inputs ⇒ identical plan and report bytes.

## C2. Presence rules (the honesty requirement)

1. Present iff at least one `spec-superpower` archive-root claim was removed by
   `archivedPlansPolicy: "exclude"` this run (count ≥ 1).
2. ABSENT — field omitted entirely, section not rendered — when the policy is `"include"`,
   when nothing was excluded, or when the archive root is empty or absent. Never `null`,
   never `count: 0`, never an empty array.
3. Read-only surfaces (`plan`, `check`, MCP read tools, CI wrapper output) carry the
   projection exactly like apply runs — discovery produced it; no mutation is involved
   (constitution I).
4. Files never claimed by the identity (traversal skips: `skipDirectories`, pooled
   `frameworkSpecificExclusions` such as `…/templates/…`) are NOT counted: the observation
   counts archived PLANS removed BY POLICY, nothing else. Task-level placeholder exclusions
   belong to claimed documents and never affect the count.

## C3. Downstream honesty

1. The two zero-signal states stay distinguishable: "archived plans excluded" (projection
   present) vs "no plans exist" (projection absent, zero features) — spec US3/SC-003.
2. Under `"exclude"`, features that previously synced from a now-archived document vanish
   from the plan and follow the engine's existing vanished-task posture unchanged; the
   projection is what makes that report self-explanatory (spec Assumptions).
3. Report filenames pass the existing `Security_Screener` report lane before transmission
   (constitution I) like every other report path value.

## Verification hooks

- `tests/integration/discovery-superpower-archived.test.ts` — C1/C2: exclude-policy run over a
  three-document archive yields exactly the projection with the three paths; include-policy
  and empty-archive runs omit the field entirely.
- `tests/e2e/cli-report-archived-exclusions.test.ts` — C2/C3: plan JSON and run report show the
  section iff excluded; "no plans" repo reports zero features with no section.
- `tests/contract/archive-exclusion-report.test.ts` — C1.2/C1.3/C2: schema validation (never
  empty when present), determinism (two builds over the same fixture ⇒ identical bytes),
  frozen-report-schema regeneration committed with the change.
