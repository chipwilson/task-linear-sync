# Contract: `issueTitlePreset` — configuration surface (feature 026)

Noted against feature 026 in `docs/contract-amendments.md` as **A-026-1** (005 title
contract: decoration becomes preset-gated, default-on) together with the code that
implements it. Extends the frozen 002 configuration contract additively; mirrors
plan research R2 and data-model §1.

## Normative behavior

1. `ResolvedConfig` gains member `issueTitlePreset: "feature-prefixed" | "plain"`,
   built-in default `"feature-prefixed"`, documented in `docs/configuration-reference.md`
   in the same change (documentation duty).
2. Resolution follows the existing deep-merge precedence verbatim: built-in default,
   then configuration file, then programmatic overrides. The resolved value MUST
   appear in the effective configuration surfaced by `config`-inspection surfaces.
3. An invalid value (wrong type, unknown string, null) MUST be refused BEFORE any
   file read, parse, or tracker call, with a named diagnostic identifying the key and
   the offending value (020 `maxTaskIssueDepth` diagnostic precedent). No default
   fallback is applied silently.
4. `TitleConfigSlice` (005-owned type) gains `issueTitlePreset`; `deriveTitle` MUST
   apply `decorateFeaturePrefix` only when the value is `"feature-prefixed"`.
   When `"plain"`, `TitleDerivation.finalTitle === baseTitle` and `decorated === false`
   for every rule path (matched, unmatched, pass-through).
5. The decoration remains **exact-once** under `"feature-prefixed"`: the
   detect-then-prepend rule in `src/titles/decorate.ts` is unchanged; repeated
   derivation over unchanged inputs is byte-for-byte identical (constitution IV).
6. The preset applies workspace-wide — one value per run; it is not routable per team
   or per path prefix (clarification Q5). Custom title rules, `titleStripPrefixes`,
   and adapter title transforms are orthogonal and unchanged (spec FR-008).
7. Amendment wording: `docs/routing-and-titles.md` § "The `<Feature_Name>: `
   discipline" and `specs/005-routing-title-derivation/contracts/title-derivation.md`
   change "built-in, NON-CONFIGURABLE" to "built-in, default-on, preset-overridable
   via `issueTitlePreset`" — the exactly-once and strip-on-render clauses are
   retained verbatim.

## Configuration examples (placeholders only — zero organization literals)

```jsonc
// default — nothing to write; equivalent to:
"issueTitlePreset": "feature-prefixed"   // → "auth: Rotate the alpha report"

// escape hatch — reproduces the pre-026 release exactly:
"issueTitlePreset": "plain"              // → "Rotate the alpha report"
```

## Validation matrix

| Input | Outcome |
|---|---|
| absent | default `"feature-prefixed"` |
| `"feature-prefixed"` | accepted |
| `"plain"` | accepted |
| `"Feature-Prefixed"`, `""`, `"decorated"`, `true`, `null`, `{}` | refused, named diagnostic, run aborts before any read/mutation |

## Consumer-visible invariants

- `plain` ⇒ every tracker title equals the byte-for-byte output of the current
  release for identical inputs (spec SC-004) — including full-file fixture diffs.
- `feature-prefixed` ⇒ title equals `<Feature_Name>: ` + current-release title
  exactly once whenever a `Feature_Name` is present and the derived title is
  non-empty; equals the current-release title otherwise (no-feature / empty-title edges).
- Flipping the preset is convergence-safe: at most one title update per affected
  task, then zero (spec FR-007).
