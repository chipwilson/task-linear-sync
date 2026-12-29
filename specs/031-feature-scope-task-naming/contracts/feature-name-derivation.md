# Contract: Feature-name derivation — deepest marker, archive pass-through, audit matrix (feature 031)

Noted against feature 031 in `docs/contract-amendments.md` as **A-031-1** (004
`segment-after` semantics) and **A-031-2** (kiro/spec-kit rule re-home + built-in
template exclusions), together with the implementing change. Mirrors research R1/R2/R8
and data-model §2. Amends 001 R7.5 "meaningful segment after `openspec/`, `changes/`,
or `specs/`" (Requirement 7) — "meaningful" is now defined as deepest.

## C1. `segment-after` semantics (open-spec row; any consumer row using the kind)

```
candidates = every index i where segments[i] ∈ markers        // all occurrences
for i in candidates ordered by DESCENDING i:                  // deepest first
    cand = segments[i + 1]                                    // requires i+1 ≤ len−2
    if cand is undefined or cand ∈ markers: continue          // never a marker word
    if cand === "archive":                                    // pass-through container
        dated = segments[i + 2]                               // requires i+2 ≤ len−2
        if dated !== undefined and dated ∉ markers: return dated
        continue
    return cand
return undefined                                              // no feature segment
```

1. Markers unchanged: `["openspec", "changes", "specs"]` (declaration order becomes
   irrelevant — depth wins).
2. `archive` is a pass-through ONLY when it directly follows a marker occurrence; an
   `archive` segment elsewhere is an ordinary candidate-suppressor (never returned).
3. The returned segment is never a marker word and never `archive` (FR-001 absolute).
4. A file directly inside a marker dir (`openspec/changes/tasks.md`) or at the marker
   end derives NOTHING (spec edge; 026 no-prefix posture applies).
5. `featureNameOverride` (programmatic) keeps absolute precedence over the rule
   (unchanged 002 posture); detection (path-prefix claiming) is unchanged.

## C2. Audit matrix (normative; FR-003)

Per-adapter rules and exemptions per research R2 and data-model §2 — pinned by the
framework-consistency contract suite (016-style): no built-in adapter may derive a
literal marker/framework word (`changes`, `openspec`, `specs`, `templates`, `archive`)
as a feature name for ANY well-formed path. Row-by-row outcomes appear verbatim in the
FR-012 per-framework naming-convention table (docs).

## C3. Built-in template exclusions (FR-008)

| Adapter | Entry | `skipByExclusion` semantics |
|---|---|---|
| open-spec | `templates` | bare entry — directory NAME at any depth ⇒ every `…/templates/…` subtree |
| kiro | `.kiro/settings/templates/` | root-relative directory prefix |

1. Entries flow through the existing enabled-adapter exclusion union
   (`src/discovery/discover.ts:58-66`); they apply only when the owning adapter is
   enabled.
2. Consumer `skipDirectories` keeps its frozen wholesale-replace semantics for the
   GLOBAL list; the union mechanism guarantees built-ins survive consumer
   configuration (FR-008) with no merge change (R8).
3. Excluded paths produce zero discovery entries — before detection, adapter
   selection, and parsing.

## C4. Non-changes (regression fence)

- `parent-or-basename` (bmad), `segment-under-base` (spec-kitty),
  `date-stripped-basename` + `identityFileScope` (spec-superpower), `parent-dir`
  (generic) — byte-unchanged semantics (R2 exemptions).
- 018 date-stripping remains spec-superpower display-name behavior only; the 031
  pipeline performs no date-stripping (R8 — the dated archive id is title-visible).
- Archive dated ids are used verbatim as `Feature_Name` (identity = display), keeping
  injection per change directory (FR-002; the MAY date-strip branch is rejected).
- No changes to adapter selection ranking, `taskFilePatterns`, or detection ranks.
