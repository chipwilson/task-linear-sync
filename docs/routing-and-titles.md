# Path routing and title derivation

Feature 005 ships two pure, dependency-free rule engines over the frozen 002 shapes:
`resolveRouting` (path → team + project) and the title module set (`deriveTitle`,
`stripTitleForRender`, …). Neither touches the tracker, the filesystem, or the network —
routing consults only `task.filePath` and the configuration; title derivation is pure over
task attributes. Every example below uses **placeholder identifiers only** (`acme-team`,
`proj-alpha`, `<areaPrefixA>`, …); the tool ships **zero** organization-specific values.

## Routing: longest prefix wins, defaults, unassigned

`resolveRouting(filePath, { projectByPath, defaultTeamKey, defaultProject })` evaluates the
consumer-supplied `ProjectByPath` map and returns the frozen `RoutingResolution`
(imported from `src/domain/routing.js`, never widened):

```jsonc
// consumer configuration — placeholders, supplied entirely by the consumer
"projectByPath": [
  { "prefix": "specs/",          "teamKey": "acme-team",   "project": "proj-alpha" },
  { "prefix": "specs/api/",      "teamKey": "acme-team-b", "project": "proj-beta"  },
  { "prefix": "specs/api/auth/", "teamKey": "acme-team",   "project": "proj-gamma" }
],
"defaultTeamKey": "acme-team",
"defaultProject": "proj-default"
```

| Outcome | When | Result |
| --- | --- | --- |
| Matched | ≥1 non-empty prefix matches (`filePath.startsWith(prefix)`, literal, no segment normalization) | **greatest character length wins**; `matchedPrefix` records it; `defaulted: false` |
| Tied match | ≥2 matching prefixes of equal max length | earliest entry **by map order** wins + `tieBreak: "first-by-map-order"` (deterministic, re-run identical) |
| Defaulted | no prefix matches; `defaultTeamKey` AND `defaultProject` non-empty | defaults apply, `defaulted: true` |
| Unassigned | no prefix matches and no complete default | `{ teamKey: "", project: "", defaulted: false, unassigned: true }` — an **indication**, not an abort; remaining tasks keep processing |

- An **absent or empty map** applies the default path to every task (else every task is
  unassigned).
- **Routing values are consumer-required — there are ZERO built-in teams, projects, or path
  prefixes** (constitution III). Routing never invents a destination: with no match and no
  defaults the task is left visibly unassigned.
- Consumers branch on `res.unassigned === true`, not on the empty strings; `006` consumes
  the frozen `RoutingResolution` without importing any 005 internals.

## Title rules: an ordered, conditional string grammar

`ResolvedConfig.titleRules` is frozen as `readonly string[]`; 005 owns its interpretation
via a total, deterministic grammar:

```
<rule>      ::= <guard> " => " <template>   |   <template>       // no arrow ⇒ catch-all
<guard>     ::= <cond> ( "," <cond> )*                           // AND of all conditions
<cond>      ::= [ "!" ] <attr> [ <op> <literal> ]
<attr>      ::= featureName | localId | phase | framework | kind | path | child | issueRef
<op>        ::= "=" (equality)  |  "~" (starts-with, path only)
<template>  ::= text with {placeholder} tokens; a literal arrow is escaped as "\=>"
```

Rules are evaluated **in config order; the first matching rule wins** (`matchedRuleIndex`).
A rule with no guard is a catch-all. A malformed rule raises `TitleRuleParseError`
(carrying `index` + `rule`) at parse time — never a silent template pass.

Example preset (the shape from the 001 Requirement 6 informative note — area names and
prefixes are consumer-supplied placeholders):

```jsonc
"titleRules": [
  "path~specs/infra/,   localId => <areaPrefixA> {localId}: {title}",
  "path~specs/delivery/,  phase => <areaPrefixB> Phase {phase}: {title}",
  "path~specs/delivery/, !phase => <areaPrefixB>: {title}",
  "child => {title}",
  "<areaPrefixC>: {title}"
],
"titleStripPrefixes": [
  "<areaPrefixA> ", "<areaPrefixB> Phase Setup: ", "<areaPrefixB>: ", "<areaPrefixC>: "
]
```

Substituted placeholders: `{title}`, `{featureName}` (alias `{feature}`), `{localId}`,
`{framework}`, `{phase}`, `{prefix}` (the visible `[KEY-N]` issue reference). A placeholder
whose attribute is absent or empty — or an unknown token — is replaced with an **empty
string and reported in `unresolvedPlaceholders`**; a token is never left literal. With no
rule matching (or none configured, the built-in default), the **pass-through default**
applies: the raw title carries through unchanged (`matchedRuleIndex: -1`, `defaulted: true`).

## The `<Feature_Name>: ` discipline — decorate exactly once, strip on render

The feature-prefix rule is a built-in, **default-on, preset-overridable via
`issueTitlePreset`** step (026 amendment A-026-1) applied on every derivation path
(consumer rule, no match, pass-through alike):

- A task **with** a `Feature_Name` gets `<Feature_Name>: ` prepended **exactly once**. If
  the derived title already begins with that exact prefix it is retained unchanged, so
  repeated derivations are byte-for-byte identical — titles are never progressively
  prefixed across runs (SC-002).
- A task **without** a `Feature_Name` is never prefixed.

The preset selects whether the step composes at all: `issueTitlePreset:
"feature-prefixed"` (the shipped default) decorates as described; `"plain"` leaves every
path's title exactly as the pre-026 release wrote it (`finalTitle === baseTitle`,
`decorated === false` everywhere). Flipping the preset is convergence-safe — at most one
title update per affected task per flip, then zero (026 FR-007); the discipline clauses
above hold verbatim under `feature-prefixed`.

**The decoration is an identity part (feature 030, C15.1).** Under `feature-prefixed`,
the leading `<Feature_Name>: ` is not cosmetic: the matching layer resolves each
candidate's Feature_Component from metadata `featureName` FIRST, falling back to the
exact grammar `^([A-Za-z0-9_-]+): ` on the title, and compares it BYTE-EXACT against the
task's `featureName` — disagreement suppresses all title credit and silences the title
channel with a loud, repeating diagnostic (`docs/matching.md`, C15.2–C15.3). Nothing else
about derivation changes: the decorate-once discipline, byte-stability and the strip-back
order are untouched. `"plain"` is the documented escape hatch (C15.4.1): plain-presented
tasks carry no feature component in their presentation, the identity gate is inert on
every path, and such repositories keep the pre-030 pairing behavior exactly — the route
for orgs whose titles must not own identity.

On render-back into Markdown, `stripTitleForRender(finalTitle, task, config)` removes —
from the front, **in this order** — (1) the leading `<Feature_Name>: ` prefix,
(2) every configured `titleStripPrefixes` entry (leading the framework adapter's default
strip prefixes), (3) a redundant leading `[<confirmationKey>-<N>]` issue prefix, and
(4) a duplicate leading `<localTaskId>: ` prefix (only when the rendered line already
carries that identifier). All other characters are preserved. With `titleStripPrefixes`
empty, the built-in default strip removes **only** the leading local-ID prefix and any
redundant leading issue prefix — and no other prefix; no organization- or product-specific
literal prefix exists in any default.

Round trip (proven as a 10-cycle property test):

```
raw title ──deriveTitle──▶ "user-authentication: <derived>"
          ──(008 writes it to the tracker)──▶ stored title
          ──(004 renders)── stripTitleForRender ──▶ clean Markdown title
          ──re-parse + deriveTitle──▶ identical final title (byte-for-byte)
```

## Module surface and Wave-3 wiring

`src/routing/` (`resolve.ts`, `types.ts`) and `src/titles/` (`rules`, `match`, `template`,
`decorate`, `strip`, `derive`, `types`) are 005-owned with barrel `index.ts` files.
Public subpath export registration (`./routing`, `./titles`) is deferred to Wave-3
integration; consumers use the frozen `RoutingResolution` plus the 005-local value objects
(`TitleRule`, `TitleDerivation`) and plain strings documented in
`specs/005-routing-title-derivation/contracts/` — never module internals. The final
`Feature_Name`-prefixed title is screened by the propagation owner (008/009) via the
`SecurityScreener` before leaving the process.

## Checkmark-free presentation (034)

The tracker never sees the authored `✅` completion marker; the repository never loses
it. One seam owns the split (feature 034, `contracts/title-marker-presentation.md`):

```text
rawBaseTitle   = deriveTitle(task, config).baseTitle                  # render span — marker KEPT
baseTitle      = stripConsumedMarker(adapterDerivedTitle(raw, …), task)  # 017 tag strip, THEN 034 strip
presentedTitle = applyTitlePreset(baseTitle [+ rollup qualifier], featureName, preset)
```

- `stripConsumedMarker(title, task)` (`src/titles/decorate.ts`) removes the trailing
  marker iff the task is a HEADING task and the title ends with the grammar token — the
  constant is IMPORTED from `src/parsing/completion.ts`, so the predicate that consumes
  the marker as a completion signal and the predicate that strips it are one regex
  ("one grammar, no drift seam"). Removal is exactly the marker plus its single
  separating whitespace, applied ONCE; checklist and document kinds, criteria-complete
  titles without a marker, and every mid-title glyph (`T009: ✅ is not a valid prefix
  here`) pass through byte-identically; the strip is INDEPENDENT of the derived status
  class — a `started`/`review`/`canceled` status-class heading still presents clean
  ("the state comes from the status line, the clean title from the grammar").
- The 031 rollup qualifier appends AFTER the strip, so a `## Tasks ✅` rollup presents
  `Tasks (follow-ups)` — the qualifier never has to see a mid-string marker.
- `derivedPresentationTitle` (`src/engine/derived-title.ts`) is the ONLY composition and
  BOTH lanes (plan and apply, incl. the 031 re-composition) run through it — SC-005
  byte-equality by single code path. Creates carry the marker-free title from birth; a
  pre-034 checkpoint written with the marker converges through exactly ONE update cell
  whose `changedFields` carry BOTH `"title"` and `"state"` (a state move never drops the
  title channel), through the SAME durable pair (identity seeds exclude title text — a
  rename never orphans or duplicates).
- Render input is `rawBaseTitle`, never the stripped form: repository task lines keep
  the marker byte forever (FR-010), round-trip-pinned by
  `tests/property/marker-round-trip.test.ts`; `stripTitleForRender` gains no marker
  logic, and descriptions mirror their `✅` body lines untouched (FR-011).
