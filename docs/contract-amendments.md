# Contract amendments (FR-008)

The modules under `src/domain`, `src/config`, `src/state`, `src/urls`, `src/gates`, and
`src/ports` are the **frozen contract surface** of feature 002: every shape and behavior
they define mirrors a normative document in
[`specs/002-core-domain-contracts/contracts/`](../specs/002-core-domain-contracts/contracts/).
Later features (003–013) consume these contracts and may **not** edit them.

## The amendment rule

A contract change is a **constitution-governed cross-feature amendment**. One amendment
updates all three artifacts **together, in one change**, noted against feature 001:

1. the contract document in `specs/002-core-domain-contracts/contracts/`,
2. the `src/` module that mirrors it,
3. the contract-test snapshot `tests/contract/snapshots/frozen-surface.json`.

Nothing else may ride along with the amendment; behavior changes additionally require
spec/plan updates for the affected consumer features.

## How drift is enforced

`tests/contract/frozen-surface.test.ts` parses the generated `.d.ts` of every frozen
module and diffs the exported-name sets against the checked-in snapshot. Any addition,
removal, or module rename fails the suite with a per-module drift list:

```
config/schema: ADDED NewThing
domain/task:   REMOVED IssueRef
```

Regenerating the snapshot is deliberate, never automatic:

```sh
UPDATE_FROZEN_SNAPSHOT=1 npm run test:contract
```

Because `npm test` runs that suite on every CI run, an unnoticed edit to a frozen module
breaks the build — amendments are visible by construction (feature 002 SC-004
"contract-drift" scenario).

## Companion freeze tests

- `tests/contract/report-schema.test.ts` — the plan-report schema forbids raw
  task-body/issue-description fields structurally (`additionalProperties: false` +
  schema scan).
- `tests/contract/package-surface.test.ts` — the exports map must keep resolving for the
  root and all six subpaths.
- `tests/contract/defaults-scan.test.ts` — shipped defaults stay free of real
  organization identifiers.

## Log — 002 frozen surface

Amendments to the 002 frozen contracts, same entry format as the per-surface logs below
(`YYYY-MM-DD · surface · element-id · before → after · rationale · migration`), recorded in
the same change as the contract doc + module + snapshot trio (three-artifact rule).

- 2026-11-10 · domain · `type.FrameworkId` · `"bmad" | "spec-kit" | "open-spec" | "kiro" |
  "generic"` → `"bmad" | "spec-kit" | "open-spec" | "kiro" | "spec-superpower" | "generic"` ·
  A-018-0 (feature 018): `spec-superpower` ships as a built-in, default-enabled identity
  (FR-001); the widening was pre-authorized as an amendment candidate in
  `src/discovery/types.ts`. Mirrored in lockstep within this entry: `src/domain/task.ts`,
  `specs/002-core-domain-contracts/contracts/task-model.md`, the `plan-report.schema.json`
  `framework` enum, `specs/002-core-domain-contracts/data-model.md` §1, and the regenerated
  `tests/contract/snapshots/frozen-surface.json` · no migration: the member is additive,
  existing records and seeds are unchanged

- 2026-11-10 · discovery (003 contract) · `selectAdapter` zero-match rule +
  `DEFAULT_PRECEDENCE` · zero matches → unconditional `generic` fallback; precedence
  `kiro → open-spec → spec-kit → bmad → generic` → zero matches → `generic` ONLY when the
  basename still matches generic's effective `taskFilePatterns`, else unclaimed (`null`,
  omitted from `DiscoveryResult.files`, no diagnostic); precedence `kiro → open-spec →
  spec-kit → bmad → spec-superpower → generic` · A-018-1 (feature 018): a date-named plan
  outside the configured plans root must never enter the sync through the catch-all
  (spec-superpower-adapter.md Rule 2, US1-AC4); amends
  `specs/003-task-discovery-framework-adapters/contracts/framework-adapter.md` and
  `docs/framework-adapters.md` in the same change · migration: pre-existing candidates are
  unaffected (every built-in row's patterns include `tasks.md`/`TASKS.md`); only files that
  matched NO enabled rule while their basename also missed generic's patterns — previously
  claimed noise — change behavior

- 2026-11-10 · parsing (004 contract) · `TaskFileAdapter.identityFileScope` · absent →
  optional whitelisted member consumed at the `parseTaskFile` seed call site · A-018-2
  (feature 018): plans sharing a derived feature name need file-scoped seed inputs to keep
  pairwise-distinct `Stable_UUID`s (FR-010); amends
  `specs/004-task-parsing-line-rendering/contracts/adapter-consumption.md` rule 2 —
  `taskStableSeed` and its frozen layout are unchanged · no migration: adapters omitting the
  member (all current ones) keep byte-identical seed inputs

- 2026-12-31 · config (002 defaults) · `attachmentBaseHost` · `"https://sync.example.invalid"`
  → `"http://localhost:8790"` · A-035-0 (feature 035): web links written into tracker
  content must resolve for operators out of the box, so the link base defaults to the
  address `task-linear-sync serve` binds by default (the new constant
  `DEFAULT_SERVE_PORT`, `src/config/serve-port.ts`, a non-frozen module — the frozen
  `config/defaults` export surface is untouched, snapshot unchanged). The release-scan
  invariant (zero real organization identifiers in defaults) is preserved: `localhost`
  carries none. Affected surfaces: CLI link rendering (plan/report/issue attachment
  URLs), history routing (`parseAttachmentUrl`/`parseHistoryRoute` under the default),
  docs (`configuration-reference.md`, `configuration.md`, `history-server.md`, `cli.md`,
  `README.md`) · migration: none required — pairing survives the flip via the
  non-durable signals (zero duplicates, zero orphans, 035 SC-005); the durable anchor
  restarts a fresh page-0 chain at the new canonical URL, the stale placeholder-domain
  attachment stays on the issue operator-deletable, and chain continuity until cutover
  is the documented optional pin
  (`{ "attachmentBaseHost": "https://sync.example.invalid" }`)

## Surface contract freezes (011/012) — feature 014

The history server (011) and the MCP server (012) carry the same freeze regime as the 002
surface, one snapshot each, built **from the runtime registries** at test time and compared
against checked-in JSON (never hand-written):

| Surface | Frozen contract docs | Snapshot |
|---|---|---|
| history | `specs/011-sync-history-web-page/contracts/{http-surface,access-control,history-reconstruction,component-api}.md` | `tests/contract/snapshots/history-surface.json` |
| mcp | `specs/012-ai-agent-tool-interface/contracts/{tool-definitions,jsonrpc-stdio,transport-auth,apply-gating,component-api}.md` | `tests/contract/snapshots/mcp-surface.json` |

Frozen elements: tool names/descriptions/`inputSchema`, route patterns + methods, HTTP status
codes + constant bodies/envelopes, JSON-RPC error codes, protocol-revision set, `web.*`/`mcp.*`
config keys + defaults, transports, SSE framing constants, cookie attribute set. The drift
posture mirrors 002 (`ADDED`/`REMOVED`/`CHANGED`, one line per element). Full format:
[`specs/014-preview-to-stable-hardening/contracts/surface-freeze.md`](../specs/014-preview-to-stable-hardening/contracts/surface-freeze.md).

### Amendment-entry rule

Changing a frozen element requires an **entry in the per-surface log below**, in the same
change as the snapshot regeneration (`UPDATE_SURFACE_SNAPSHOTS=1 npm run test:contract`):

```text
YYYY-MM-DD · surface · element-id · before → after · rationale · migration
```

`element-id` forms: `tool.<name>`, `tool.<name>.inputSchema`, `route.<pattern>`,
`status.<code>`, `error.<CODE>`, `config.<dotted.key>`, `protocol.<revision>`,
`transport.<name>`, `sse.<aspect>`. Entries are append-only; corrections append a new
entry. The freeze tests assert every logged entry-id still exists in the current snapshot,
so entries can never be silently dropped.

### Log — history surface

- 2026-11-06 · history · `config.web.maxCacheEntries` / `config.web.maxConcurrentWalks` /
  `config.web.maxConcurrentSseStreams` / `config.web.secureCookies` · absent → 500 / 8 / 16 /
  false · 014 R1 resource bounds, defaults preserve pre-amendment behavior · no migration
  (defaults keep every existing deployment byte-identical)
- 2026-11-06 · history · `status.429` · tracker-origin trigger only → also self-protective
  (walk/stream admission) with `Retry-After: 1` header · 014 R3 bounded inbound load ·
  clients treat the self-protective 429 exactly like the tracker one (retry later)
- 2026-11-06 · history · `sse.cookieAttributes` / `sse.cookieSecure` · base set → base set
  (default unchanged) with `sse.cookieSecure` gaining conditional `Secure` on
  `web.secureCookies: true` · 014 R4 TLS-front-door deployments · default `false` keeps
  the cookie byte-identical
- 2026-11-06 · history · `status.401` / `status.403` · case-sensitive `Bearer ` prefix
  with any `Authorization` header counting as a presented credential → MCP-canonical
  `<ows>* bearer <token>` (case-insensitive, whitespace-tolerant); a malformed scheme
  or empty token now reads as NO credential ⇒ `401` challenge (was `403`) · 014 R5
  cross-surface bearer parity · envelopes themselves unchanged; well-formed credentials
  keep the exact 401-absent / 403-invalid split

### Log — mcp surface

- 2026-11-06 · mcp · `config.mcp.planReferenceTtlSeconds` / `config.mcp.planReferenceMaxEntries`
  · absent → 3600 / 1000 · 014 R6 bounded session store · no migration (defaults generous)
- 2026-11-06 · mcp · `protocol.2025-06-18` · `{2024-11-05, 2025-03-26}` →
  `{2024-11-05, 2025-03-26, 2025-06-18}`, default `2025-06-18` · 014 R7 current agent hosts ·
  older clients still negotiate their supported revision (unchanged echo/fallback)
- 2026-11-06 · mcp · `tool.task_sync_apply` (apply-gating step 3) · session-membership-only →
  session membership with TTL/capacity expiry folded in; refusal vocabulary unchanged
  (`PLAN_REFERENCE_UNKNOWN`) · 014 R6 long-lived servers · none; expired references refuse
  exactly as unknown ones always did
- 2026-11-06 · mcp · `protocol.default` / `error.-32602` · a PRESENT non-string
  `initialize` `protocolVersion` answered the fallback → answered `-32602` invalid
  params without consuming the handshake (a corrected retry may initialize); a
  MISSING value keeps the lenient fallback · 014 quickstart Scenario 5 shape fault ·
  clients sending string versions (supported or not) see unchanged behavior

## Feature 017 amendments — the `spec-kitty` identity

Adding the `spec-kitty` built-in framework identity (the seventh, after 018 landed
`spec-superpower` first) touches three frozen contracts at once. Each entry names the
amended element, the before → after change, the artifacts moved
together in the same change, and the gate that pins it.

- 2026-11-10 · domain · `FrameworkId` / `BUILT_IN_FRAMEWORK_IDS` · six literals (after
  018 A-018-0) → seven, with `spec-kitty` inserted immediately before `generic` · 017 C1.1 (a Spec Kitty mission
  must be syncable end to end, and the engine refuses any identity outside the frozen
  union) · artifacts: `specs/002-core-domain-contracts/contracts/task-model.md`,
  `src/domain/task.ts`, `tests/contract/snapshots/frozen-surface.json` (regenerated with
  `UPDATE_FROZEN_SNAPSHOT=1 npm run test:contract`; the exported-name sets are unchanged, so
  the snapshot diff is empty) · gate: `tests/contract/frozen-surface.test.ts` plus the
  016 consistency suite · migration: none for existing repositories — every prior value
  keeps its meaning, its state payloads, and its `Stable_UUID` seeds; a state file written
  with `spec-kitty` is simply unreadable by an older build
- 2026-11-10 · parsing · `src/parsing/adapter.ts` member whitelist · the consumed adapter
  members gain optional `checklistIdPattern` and `titleTagPattern` (regex **source** strings,
  like every other grammar member) · 017 C3.4/C3.5 (a Spec Kitty checklist prints its own id
  at the start of the line text, and `[P]`/`[Pn]`/`[USn]` capability tags belong to the file
  rather than to the derived title) · artifacts:
  `specs/004-task-parsing-line-rendering/contracts/adapter-consumption.md` (boundary rule 2),
  `src/parsing/{adapter,extract,title,render}.ts`, `src/discovery/{adapter,conventions}.ts`
  (the members are overridable through `DiscoveryOverrides.adapters["spec-kitty"]` and
  `CustomAdapterDescriptor`, and introduce **no** new `ResolvedConfig` key, C5.1) · gate:
  `tests/unit/parsing-conventions-017.test.ts` · migration: none — both members are absent on
  every other built-in, where resolution falls back to the existing `LOCAL_ID_SPAN_RE` and
  tag-free title cleaning, so every other identity (018's `spec-superpower` included) parses
  byte-identically (C5.3)
- 2026-11-10 · discovery · `frameworkSpecificExclusions` entry grammar · a prefix-or-basename
  entry → an entry whose whole segment is `*` now compiles to exactly one path segment
  (`kitty-specs/*/tasks/` matches `kitty-specs/<mission>/tasks`), root-relative, and a
  matching directory skips its whole subtree · 017 C2.5 (the generated per-work-package agent
  prompts must never be candidates for **any** adapter, including `generic`, at mission depth)
  · artifacts: `specs/003-task-discovery-framework-adapters/contracts/framework-adapter.md`,
  `src/discovery/traverse.ts` (`skipByExclusion`), `docs/framework-adapters.md` · gate:
  `tests/unit/discovery-traverse.test.ts` (exclusion + disable-restores-prior-behavior) ·
  migration: entries without `*` compile to the unchanged predicates; no shipped default used
  `*` before this feature, so a custom entry that carried a literal `*` in a segment now
  needs that segment spelled without the wildcard to keep matching literally

## Feature 020 amendments — task-depth folding

The `maxTaskIssueDepth` cap (records A-020-1/A-020-2/A-020-3, authored in
`specs/020-task-depth-folding/contracts/configuration-amendment.md`) touches four surfaces
at once. Each entry is recorded together with the module + contract-doc + snapshot moves it
licenses, and all four carry the same honest posture: the shipped built-in default `1` — a
flat board — is a **behavior change for existing consumers**, and `maxTaskIssueDepth: 64`
restores the pre-020, effectively unlimited behavior byte-for-byte (0.x breaking-ish
lineage; no schema break, and the behavior change is called out in the CHANGELOG).

- 2026-11-18 · config (002 contract) · `ResolvedConfig.maxTaskIssueDepth` (Grammar group)
  + `builtInDefaults.maxTaskIssueDepth` · absent → optional key, integers `1..64`, built-in
  default `1` · A-020-1 (feature 020): the intelligent default is a **flat board** — only
  depth-1 tasks become issues (Maintainer Ruling 2026-11-18); the added default is a benign
  integer, so the distributed-defaults scan stays green; layering, merge semantics, and the
  three config-file failure categories are unchanged, and `loadConfig` stays merge-only —
  the range guard lives at the parsing entry (see the `depth.ts` entry) · artifacts: the
  `configuration.md` dated amendment (2026-11-18 block), `src/config/{schema,defaults}.ts`,
  the regenerated `tests/contract/snapshots/frozen-surface.json`
  (`UPDATE_FROZEN_SNAPSHOT=1`) · gate: `tests/contract/frozen-surface.test.ts` and
  `tests/contract/defaults-scan.test.ts` (verify green) plus the config-schema
  optional-key/merge pins · migration: **behavior change** — consumers relying on nested
  sub-issues set `maxTaskIssueDepth: 64`, the escape hatch pinned to reproduce pre-feature
  output byte-for-byte (C1 fidelity gate); every other consumer opts into the flat-board
  default

- 2026-11-18 · parsing (004 contract) · `ExclusionRecord.reason` · `"summary-section" |
  "rollup"` → `"summary-section" | "rollup" | "depth-folded"` · A-020-2 (feature 020): a
  task over the cap becomes recognized-but-excluded content and each folded line earns
  exactly one `depth-folded` exclusion, ascending with the grammar exclusions, which were
  decided upstream and win over folding (C3/C5) · artifacts: `src/parsing/extract.ts` and
  `src/parsing/taskfile.ts`, the amended parsing-surface snapshot
  (`UPDATE_PARSING_SNAPSHOT=1`) · gate: `tests/contract/parsing-surface.test.ts` and the
  fold-exclusion unit matrix · migration: additive union member — existing reason values
  keep their meaning; consumers switching exhaustively over `reason` must handle the new
  member, and consumers who want no folding at all set `maxTaskIssueDepth: 64`

- 2026-11-18 · parsing (004 contract) · new module `src/parsing/depth.ts` + barrel export
  `TaskDepthConfigError` from `task-linear-sync/parsing` · absent → `MIN_TASK_DEPTH` (`1`)
  / `MAX_TASK_DEPTH` (`64`) / `DEFAULT_TASK_DEPTH_CAP` (`1`), `TaskDepthFailureReason`,
  `TaskDepthConfigError`, `validateTaskDepthCap`, `computeDepthByLine`, `DepthFoldResult`,
  `foldDraftsOverCap`; the barrel re-exports only the error class · A-020-1/A-020-2
  (feature 020): pure depth/fold/validation module; the cap is validated at the
  `parseTaskFile` entry BEFORE any parsing work so every lane refuses identically
  (C2/C3/C6) — non-integer, `NaN`/`Infinity`, or non-number values refuse as
  `not-an-integer`, `< 1` as `below-minimum`, `> 64` as `above-maximum`, and the diagnostic
  names only the key and the offending value · artifacts: `src/parsing/depth.ts`,
  `src/parsing/taskfile.ts`, `src/parsing/index.ts`,
  `specs/020-task-depth-folding/contracts/depth-folding.md`, the regenerated
  parsing-surface snapshot (`UPDATE_PARSING_SNAPSHOT=1`) · migration: purely additive
  exports, no existing name changes; existing consumers gain no new refusal path unless
  they set an invalid cap, and nested-issue consumers restore pre-020 behavior with `64`

- 2026-11-18 · cli (009 contract) · `exitCodeForError` exit-3 name list ·
  `ConfigFileError` / `MissingIdentityError` / `StatePlacementError` /
  `TrackerConfigError` → those plus `TaskDepthConfigError` mapped to
  `CONFIGURATION_ERROR` (3) · C6 (feature 020): an invalid `maxTaskIssueDepth` is a
  configuration failure, recognized by the stable error `name` like every other class on
  the list · artifacts: `src/cli/exit-codes.ts`; the same-change documentation duty
  extends the `docs/cli.md` exit-code table row 3 with the new mapped error name · gate:
  the 020 e2e CLI pin (invalid cap refuses with exit 3 before any parse output) ·
  migration: the new name fires only for the key this feature adds — consumers setting
  `maxTaskIssueDepth: 64` keep pre-020 behavior and never reach the new exit-3 path


## Feature 022 amendments — the `spec-kitty` work-package task source

Feature 022 corrects the 017 defect: the `spec-kitty` task source is the
per-work-package **document collection** under `kitty-specs/<mission>/tasks/`, not the
roll-up's checkbox lines. Five frozen-surface amendments landed, each with its
contract-doc edit, module change, and (where applicable) regenerated snapshot in the
same change; the corrected behavior itself is owned by
[specs/022-spec-kitty-wp-tasks/contracts/spec-kitty-work-packages.md](../specs/022-spec-kitty-wp-tasks/contracts/spec-kitty-work-packages.md).

- 2026-11-19 · domain · `TaskKind` · `"heading" | "checklist"` → widened union with
  `"document"` · A-022-0 (research R7/R8: one work-package document is one task, and
  duplicate ids inside one mission are a hard refusal, never a silent collision) ·
  artifacts: `specs/002-core-domain-contracts/contracts/task-model.md`,
  `src/domain/task.ts`, the frozen-surface snapshot (regenerated with
  `UPDATE_FROZEN_SNAPSHOT=1`) · gate: `tests/contract/frozen-surface.test.ts` and the
  022 unit tier · migration: additive union member — existing consumers that branch
  exhaustively on `kind` must handle the new member, and no other identity ever emits it

- 2026-11-19 · discovery · `FrameworkAdapter` / `AdapterConventions` · two optional
  members: `taskPathPatterns` (repository-root-relative POSIX globs claiming task files
  by FULL path, `*` one segment / `**` zero-or-more, joined into the candidate union)
  and the `Feature_Name` rule kind `segment-under-base` · A-022-1 (research R2/R3: the
  collection lives under the adapter's base path and the mission — not the intermediate
  directory — names the feature) · artifacts:
  `specs/003-task-discovery-framework-adapters/contracts/framework-adapter.md`,
  `docs/discovery.md`, `src/discovery/{adapter,conventions,patterns,traverse,registry}.ts` ·
  gate: `tests/unit/discovery-traverse.test.ts`, `tests/unit/discovery-adapter-plumbing.test.ts` ·
  migration: both members are absent on the other six built-in rows, whose selection
  decisions are byte-identical (SC-005, pinned by the discovery contract snapshots)

- 2026-11-19 · parsing · adapter member whitelist + `parseTaskFile` lane · optional
  `documentTaskRule` `{ collectionPattern, idKey, titleKey, fileNameIdPattern }` (regex
  **source** strings; `(?i)` prefix compiles to the `i` flag) selects the document-unit
  pipeline INSTEAD of heading/checklist extraction for claimed files (0-or-1
  `document`-kind draft per file, zero line scanning, title cascade, body-minus-front-
  matter extent) · A-022-2 (research R4–R7: front matter without a YAML dependency;
  identity = mission + normalized `WP<digits>` id, stable across renames) · artifacts:
  `specs/004-task-parsing-line-rendering/contracts/parsing-api.md` (rule 13) and
  `adapter-consumption.md`, `src/parsing/{document,taskfile,adapter}.ts`,
  `src/discovery/{adapter,conventions}.ts` (pass-through of the member, same-amendment
  follow-up in 003's `framework-adapter.md`) · gate: `tests/unit/parsing-document.test.ts`,
  `tests/unit/discovery-spec-kitty.test.ts` · migration: the rule is declared ONLY by the
  built-in `spec-kitty` row; every other row keeps heading/checklist extraction unchanged

- 2026-11-21 · matching · pairing-signal rules · a `kind: "document"` task is scored
  through the durable-identity signal ONLY (no other signal is evaluated at any weight
  configuration), and every unanchored document pair is excluded with the new
  `PairExclusion` member `document-kind-not-durable`, which outranks the container gates
  and the plausible floor · A-022-3 (research R9: roll-up-era titles are index prose about
  the work package — heuristic title pairing onto documents is the recurrence of the
  defect, FR-011 is absolute) · artifacts:
  `specs/006-task-issue-matching/contracts/confidence-scoring.md` (§1 scope note, §2 veto
  bullet) and `matching-api.md` (invariant 10), `src/matching/{scoring,gating,types}.ts` ·
  gate: `tests/unit/matching-document-kind.test.ts` + the untouched 006 suites +
  `tests/integration/sync-spec-kitty-rollup-leftovers.test.ts` · migration: heading/
  checklist scoring is byte-identical; consumers switching exhaustively over
  `PairExclusion` must handle the new member

- 2026-11-20 · engine · plan-build and apply lanes for document-kind units · duplicate
  document identities inside one mission refuse plan build with a deterministic
  `DocumentIdentityCollisionError` finding (precedent: `DurableIdentityCollisionError`);
  the mirror region is kind-conditional (`document` slices `startLine..endLine`
  inclusive); an empty mirrored document carries the `no-content` entry label; document
  units take zero render assignments (empty `expectedMarkdownChanges`; `renderTaskLines`
  rejects a document-kind assignment defensively) · A-022-4 (research R8/R10/R11) ·
  artifacts: `specs/022-spec-kitty-wp-tasks/contracts/spec-kitty-work-packages.md`
  (C2.3/C2.4/C6), `src/engine/{build,apply,errors}.ts`, `src/parsing/render.ts` ·
  gate: `tests/integration/engine-spec-kitty-world.test.ts`,
  `tests/integration/sync-spec-kitty-lifecycle.test.ts`,
  `tests/unit/engine-collision-022.test.ts` · migration: only document-kind units change
  lanes; the other six identities' build/apply bytes are untouched (SC-005)

**017 supersession.** Feature 017's task-shaping rules — C2.4/C2.5 (the roll-up as task
file and the `kitty-specs/*/tasks/` exclusion), C3.1–C3.8 (the roll-up line/heading
grammars, capability-tag title stripping, checklist-id capture), and the C4 seed
*inputs* (roll-up line identity) — are SUPERSEDED by
`specs/022-spec-kitty-wp-tasks/contracts/spec-kitty-work-packages.md`. Retained and
still owned by 017: C1 (path-only detection, scaffold-request refusal), C2.1–C2.3/C2.6
(base-directory claiming, mission-level feature attribution, precedence, disable
parity), the C4.2 stance (identity never re-derives from content), C5 (override lanes:
programmatic-only adapter members, no new `ResolvedConfig` keys), and C6 (sibling
documentation). The generic whole-segment `*` exclusion grammar added by 017 remains
available to every adapter — only `spec-kitty` stops declaring it (an empty
`frameworkSpecificExclusions` set; see C8.3 and the README/docs re-bases in 022 T032/T033).

## Feature 023 amendments — `spec-kitty` sub-task depth & status authority

Sub-task depth, the artifact-folder collection gate, and the event-log status
authority for the `spec-kitty` identity, measured against the upstream reference
repository. The normative feature contract is
[specs/023-spec-kitty-subtask-depth/contracts/spec-kitty-subtask-status.md](../specs/023-spec-kitty-subtask-depth/contracts/spec-kitty-subtask-status.md)
(C0–C9). Amendments land test-first, one change each, with the three-artifact rule
where a frozen surface is touched.

- 2026-11-24 · domain · `TaskBodyExtent` · additive optional
  `promotedRanges?: ReadonlyArray<readonly [number, number]>` (inclusive line spans
  promoted OUT of a document task) · A-023-0(a) (research R2: contiguous
  `startLine..endLine` cannot express the holes left by promoted subtask sections; a
  segment-list rework would churn every kind — FR-013 violation) · artifacts:
  `specs/002-core-domain-contracts/contracts/task-model.md`, `src/domain/task.ts`,
  the regenerated `tests/contract/snapshots/frozen-surface.json` (no name-set drift:
  the member is additive to an existing interface) · gate:
  `tests/unit/domain-task.test.ts` (absence renders the contiguous slice byte-for-byte;
  seeds untouched) · migration: consumed ONLY by the document-kind mirror slice; every
  other kind and every absent/empty case renders exactly as 0.6.0

- 2026-11-24 · domain+config · `WorkflowStateIdentities` / config-init gate · additive
  optional `lanes?: Record<LaneName, string>` (per-team lane → workflow-state NAME) +
  new frozen exports `LANE_VOCABULARY` and `LaneMapError` · A-023-0(b) (research R6:
  state names are per-team routing data — NO built-in default ships, the
  `workflowStates` consumer-required class; malformed maps fail the config-init gate
  naming every offending team key, never partially applied) · artifacts:
  `specs/002-core-domain-contracts/data-model.md` §4, `src/domain/routing.ts`,
  `src/config/{schema,validate}.ts`, the regenerated frozen-surface snapshot · gate:
  `tests/unit/config-lanes.test.ts` · migration: an absent map validates and behaves
  exactly as 0.6.0; unmapped lanes leave tracker state untouched + reported

- 2026-11-24 · discovery (003 contract) · `FrameworkAdapter` / `AdapterConventions` /
  `CustomAdapterDescriptor` · additive optional `statusEventFileName?: string` (file
  sought directly beneath each mission directory; built-in `spec-kitty` ships
  `"status.events.jsonl"`) · A-023-1 (research R5/R7: the append-only lane-event log is
  mission-scoped status material, never a task source — it joins no candidate union and
  is read during plan build only; `taskPathPatterns` semantics unchanged so artifact
  files stay claimed, never `generic`) · artifacts:
  `specs/003-task-discovery-framework-adapters/contracts/framework-adapter.md`,
  `docs/framework-adapters.md`, `src/discovery/{adapter,conventions}.ts`,
  `src/discovery/adapters/spec-kitty.ts` · gate:
  `tests/contract/discovery-surface.test.ts` (member-level pin; barrel name set
  unchanged) · migration: absent on every other row; the engine consumes built-in row
  values only (022 engine-registry precedent)

- 2026-11-24 · parsing (004 contract) · `DocumentTaskRule` / `parseTaskFile` document
  lane / `ExclusionRecord` / `scanFrontMatter` · additive subtask derivation
  (rule 13 widening): optional `subtaskRule = { rosterKey, anchorPattern,
  anchorRegionStopPattern }`; new exports `deriveDocumentTasks`, `DocumentDerivation`,
  `SubtaskDraft`, `SubtaskRosterMiss`; `scanFrontMatter` gains the additive `lists`
  capture (single-level block/flow; scalars byte-identical); `ExclusionRecord` kind
  `subtask` + reason `subtask-no-anchor` (`depth-folded` reused) · A-023-2
  (feature contract C2: roster ∪ in-region anchors derive depth-2 `document` drafts
  with the compose-slot seed `${wpId}\u0000${subtaskId}`; anchor-less roster ids are
  recognized-but-excluded, never empty issues; duplicate anchors keep identical seeds
  for the EXISTING collision guard; the `collectionPattern` narrowing (C1.2') makes
  per-WP artifact sub-folders derive zero drafts while staying claimed) · artifacts:
  `specs/004-task-parsing-line-rendering/contracts/parsing-api.md` (rule 13),
  `src/parsing/{document,taskfile,extract,adapter}.ts`,
  `src/discovery/adapters/spec-kitty.ts`, the regenerated
  `tests/contract/snapshots/parsing-surface.json` (+4 names) · gates:
  `tests/unit/parsing-document-frontmatter.test.ts`,
  `tests/unit/parsing-spec-kitty-subtasks.test.ts`,
  `tests/integration/engine-spec-kitty-two-level.test.ts` (collision refusal included) ·
  migration: absent `subtaskRule` ⇒ the single-draft document path and the contiguous
  mirror slice stay byte-identical to 0.6.0 for every adapter

- 2026-11-24 · engine (008 contract) · `SyncHistoryEventKind` / plan build / apply · additive
  history kind `lane-changed` + event-log lane-status authority (C6): the frozen
  eight-kind union grows by exactly ONE append-only kind — no frozen kind changes meaning,
  `checkbox-changed` is never reused for lane moves — while plan build gains a read-only
  status-event seam (`src/parsing/status.ts`, `src/engine/status-load.ts`) feeding the
  entry-assembly drift beside the completion path (`resolveLaneState`,
  `src/engine/completion.ts`), apply resolves the mapped state against the LIVE snapshot
  (unmapped ⇒ untouched + `lane-state-unmapped`; unresolvable name ⇒ the conflict posture;
  mapped-and-matching ⇒ idempotent no-change; creates carry the mapped `stateType`), and
  the report gains the `status-event-log` (malformed COUNT only — content never
  propagates) and `status-event-unknown-wp` (named, ignored) findings · A-023-3 (research
  R5/R6: the mission's `status.events.jsonl` is the SOLE status authority — `status.json`
  and front-matter `lane:` are never read; no built-in lane map default; status files are
  never written back and status text never enters mirrored content) · artifacts:
  `specs/002-core-domain-contracts/contracts/task-model.md` +
  `specs/002-core-domain-contracts/data-model.md` §3 (union),
  `specs/008-sync-engine-apply-rollback/contracts/history-log.md` §2 (kind table),
  `src/domain/state-payload.ts`, `src/engine/{build,apply,completion,ops}.ts` · gate:
  `tests/unit/engine-history-rollover.test.ts` (frozen-eight ∪ additive pin),
  `tests/unit/{parsing-status,engine-lane-state}.test.ts`,
  `tests/integration/engine-spec-kitty-event-status.test.ts`,
  `tests/e2e/spec-kitty-023-reference.test.ts` · migration: absent log or absent `lanes`
  map ⇒ zero state moves, plans byte-identical to 0.6.0 apart from additive findings; the
  snapshot manifest keys module export NAMES so the union growth needs no snapshot regen

**023 supersession ledger.** Feature 023 supersedes three 022 positions, recorded in
`specs/023-spec-kitty-subtask-depth/contracts/spec-kitty-subtask-status.md` (C1.2', C5,
C2/C4):

- **022 C1.1 (collection pattern clause)** — the `documentTaskRule.collectionPattern`
  clause matching any depth beneath `kitty-specs/<mission>/tasks/` (`. +` spanning `/`)
  is superseded by the C1.2' direct-children gate (plus the nine legacy lane-folder
  spellings); the broad `taskPathPatterns` CLAIM is retained verbatim, so artifact
  sub-folder files stay `spec-kitty`-claimed and derive zero drafts — the upstream
  duplicated-`work_package_id` collision abort (R4, measured) becomes structurally
  unreachable.
- **022 C2 "lane/status fields are content only"** — true for MIRRORED content still
  (no status text ever enters a description, no front matter ever mirrors), but superseded
  for tracker STATE: the mission's event log is a first-class status input at plan build
  (read-only), deciding an optional lane-driven state transition through the per-team
  lane map; `status.json` remains non-authoritative and unread.
- **022 "subtasks are never tasks"** — the 022 assumption that every front-matter
  sub-task id and `### Subtask` section is ordinary document content is superseded at
  depth ≥ 2: anchored sub-tasks derive real `document`-kind child tasks (mission +
  work-package id + bare `T` token identity, durable-only pairing, promoted spans holed
  from the parent mirror). At the shipped default cap of 1 the old posture IS the
  behavior — folding renders the parent body byte-identical to 0.6.0.

## Feature 024 amendments — default-on task state mapping & bootstrap validation

Linear's default state names ship as built-in defaults, an enablement switch pair
governs them, and bootstrap validates every mapped name against the team's live
workflow. The normative feature contract is
[specs/024-default-state-mapping/contracts/state-mapping-defaults.md](../specs/024-default-state-mapping/contracts/state-mapping-defaults.md)
(C1–C7). This is the feature's BREAKING default-behavior change: "no lanes configured
⇒ no state moves" now requires the explicit disable (see the CHANGELOG callout).

- 2026-11-25 · config · `DEFAULT_WORKFLOW_STATE_NAMES` / `DEFAULT_LANE_STATE_MAP` ·
  new frozen exports in `src/config/defaults.ts` — the four workflow-state identity
  defaults and the lane→state table over Linear's own default workflow names (no
  `blocked` entry; `canceled` carries NO name identity) · A-024-0 (constitution v1.1.0
  Principle III platform-default exception; supersedes ONLY the "NO built-in default
  ships" clause of A-023-0(b) for these tables — configured values still win per the
  existing deep-merge precedence and authored blanks still fail `LaneMapError`) ·
  artifacts: `src/config/{defaults,load}.ts` (`applyStateMappingDefaults` resolution
  pass), the regenerated `tests/contract/snapshots/frozen-surface.json` · gate:
  `tests/unit/config-state-mapping-defaults.test.ts`,
  `tests/integration/state-mapping-defaults.test.ts` · migration: a team row with only
  `projects` now moves issues on checkbox/lane movement; the pre-024 posture is restored
  verbatim by `stateMappingEnabled: false` / per-team `mappingEnabled: false` /
  `lanes: null`

- 2026-11-25 · config+engine · `stateMappingEnabled` (root, built-in `true`) ·
  `WorkflowStateIdentities.mappingEnabled?` (per-team) · new engine helper
  `stateMappingActive(config, teamKey)` · A-024-1 (research R7: one enablement rule
  across both arms — an inactive team derives NO state change from a checkbox or lane
  event, reports `state-mapping-disabled`, and validates vacuously) · artifacts:
  `src/config/{schema,defaults,load}.ts`, `src/domain/routing.ts`,
  `src/engine/{completion,build,apply}.ts` · gate:
  `tests/integration/state-mapping-disable.test.ts`,
  `tests/unit/state-validation.test.ts` · migration: additive optional keys; absent ⇒
  enabled (the new default); a disabled run is otherwise byte-identical to the pre-024
  default-off posture (US4-AC2)

- 2026-11-25 · engine · `StateMappingBootstrapError` · new named engine-family error +
  `computeBootstrapMappingReports` / `assertBootstrapStateMapping` (new module
  `src/engine/state-validation.ts`, re-exported from the engine surface) · A-024-2
  (research R4/R5/R6: bootstrap mode validates every mapped name — default or
  configured — against the stage-3 snapshot at plan build and again in apply before the
  first mutation; one error carries every team's PASS/FAIL, entry paths, available
  `name (type)` states — never ids — case-differing hints that never clear a miss, and
  correction steps; `exitCodeForError` registers it AND the previously unmapped
  `LaneMapError` as `CONFIGURATION_ERROR` (3)) · artifacts:
  `src/engine/{build,apply,exit-codes via src/cli/exit-codes}.ts` · gate:
  `tests/unit/state-validation.test.ts`,
  `tests/integration/bootstrap-mapping-validation.test.ts`,
  `tests/e2e/cli-bootstrap-refusal.test.ts`, `tests/unit/cli-exit-codes.test.ts` ·
  migration: sync-mode runs never execute the check (FR-011); a corrected config or
  Linear workflow makes an otherwise-identical re-run succeed (SC-004)

## Feature 026 amendments — default-on `<Feature_Name>: ` issue titles, preset-overridable

Tracker titles present the feature identity by default; one workspace-wide key governs
the presentation and `plain` reproduces the pre-026 release byte-for-byte. The
normative feature contracts are
[specs/026-feature-prefixed-issue-titles/contracts/issue-title-preset.md](../specs/026-feature-prefixed-issue-titles/contracts/issue-title-preset.md)
and
[specs/026-feature-prefixed-issue-titles/contracts/tracker-title-presentation.md](../specs/026-feature-prefixed-issue-titles/contracts/tracker-title-presentation.md).

- 2026-12-01 · config+titles · `issueTitlePreset` (root, built-in `"feature-prefixed"`) ·
  `applyTitlePreset` (new non-frozen helper in `src/titles/decorate.ts`;
  `decorateFeaturePrefix` itself stays byte-identical) · A-026-1 (contract
  issue-title-preset.md §7: the 005 discipline wording "built-in, NON-CONFIGURABLE"
  becomes "built-in, default-on, preset-overridable via `issueTitlePreset`" in
  `docs/routing-and-titles.md` and the 005 title-derivation contract — the exactly-once
  and strip-on-render clauses are retained verbatim; the preset gate wraps decoration in
  `deriveTitle`, `"plain"` ⇒ `finalTitle === baseTitle`, `decorated === false` on every
  rule path; the load-time refusal uses a new named error class deliberately kept OUT of
  the frozen config barrel exports — mapped to exit 3 by stable name, so the frozen NAME
  set does not move) · artifacts: `src/config/{schema,defaults,load,title-preset}.ts`,
  `src/titles/{derive,decorate}.ts`, `docs/configuration-reference.md` · gate:
  `tests/unit/config-title-preset.test.ts`, `tests/unit/titles-preset.test.ts`,
  `tests/integration/engine-feature-prefix-plain.test.ts` · migration: nothing to write
  ⇒ the decorated default; `"plain"` restores the current-release bytes; an invalid value
  aborts the run before any read or mutation (no silent fallback)

- 2026-12-01 · state · `Checkpoint.baseTitle?` · `Checkpoint.featureName?` · A-026-2
  (002 checkpoint record describes what was WRITTEN: every title-advancing write lands
  `title`/`baseTitle`/`featureName` atomically; `featureName` is recorded only when the
  identity participated — a `plain` write records none; a record without `baseTitle`
  reads as pre-upgrade state, which is what makes the one-time churn detectable —
  data-model §3) · artifacts: `src/domain/checkpoint.ts`, `src/engine/apply.ts`
  (`advanceCheckpoint`) · gate: `tests/integration/engine-feature-prefix-upgrade.test.ts`,
  `tests/integration/engine-feature-prefix-plain.test.ts` · migration: additive optional
  members; legacy records parse unchanged and converge on first write

- 2026-12-01 · engine+report · `PlanTaskEntry.desiredTitle?` (screened presentation
  title the apply lane writes — SC-005 byte-equality) · plan `reasons` vocabulary gains
  `title-prefix-changed` (prefix-driven move; mutually exclusive with `title-changed`) ·
  A-026-3 (`specs/002` `plan-report.schema.json` `$defs.reportTaskEntry` gains optional
  `desiredTitle` — additive, the report still carries no raw body; and the 025
  `title-channel-consistency` guarantee accepts `title-prefix-changed` exactly where it
  accepted `title-changed`) · artifacts: `src/engine/{classify,build,apply,report}.ts`,
  `specs/002-core-domain-contracts/contracts/plan-report.schema.json` · gate:
  `tests/integration/cli-plan-report.test.ts`,
  `tests/contract/engine-plan-report-schema.test.ts`,
  `tests/integration/engine-feature-prefix-upgrade.test.ts` · migration: consumers that
  pinned the pre-026 write channel re-pin to the presented title (the SPEC task line
  keeps the undecorated base — the prefix is tracker presentation only)
## Feature 027 amendments — reconcile indeterminate creates (additive ledger + report)

- 2026-12-01 · state (002 frozen surface) · `transitionCreateIntent` (new export of
  `src/state/intent.ts`) · absent → new lifecycle-transition writer (additive field patch +
  append-only `transitions` audit entry; terminal-resolution rows refuse rewrites) ·
  feature 027 FR-012: ambiguity class, resolution lifecycle, guard evidence and lifecycle
  transitions must be recorded durably in the create-intent ledger
  (`specs/027-reconcile-indeterminate-creates/contracts/ambiguity-classification.md` C1.4) ·
  artifacts (three-artifact rule): `src/state/intent.ts`, the `run-state.md` intent snippet
  (also mirroring the 025 `failed` status it had not yet carried), and the regenerated
  `tests/contract/snapshots/frozen-surface.json` (`state/intent` gains
  `transitionCreateIntent`) · migration: none — pure addition; existing rows, readers, and
  the two existing writers are unchanged

- 2026-12-01 · report (002 contract) · `plan-report.schema.json` · added optional top-level
  `reconciliations` projection (`count`, `entries[mode ∈ carrier-adopted |
  guarded-re-dispatch-landed]`; `additionalProperties:false` preserved at every level) ·
  feature 027 FR-011/FR-010: consumers distinguish heal modes from the run report alone;
  ABSENT (not empty) when nothing healed, so every pre-027 report stays valid and
  converged-run output byte-identical · artifacts: the schema, `src/engine/report.ts`
  (`ReconciliationEntry`/`RunReconciliations` — engine module, outside the frozen surface),
  `specs/027-reconcile-indeterminate-creates/contracts/run-report-reconciliations.md` ·
  migration: none (additive optional field; `degradations`, its kind enum, and all exit
  codes unchanged)

- 2026-12-01 · documentation note (FR-010/FR-014) · the Degradations **cause sentence is
  not a stable matching surface** — newly-recorded indeterminates name their observed
  ambiguity class (a failed carrier search is never described as a zero-carrier
  observation), while the finding `kind` enum, section presence, the JSON `degradations`
  field, and the exit-code map (0–9) stay byte-identical; consumers match the `kind` enum
  and the additive `reconciliations` projection instead · mirrored in
  `docs/cli.md`, `docs/engine.md`, `docs/tracker-integration.md` in the same change

## Feature 028 amendments — recognize and escalate deterministically re-ambiguating creates

- 2026-12-02 · state (002 frozen surface) · `recordReAmbiguityObservation` (new export of
  `src/state/intent.ts`) · absent → atomic re-ambiguity recorder (one read-modify-write
  appends the ordered `trail` entry, advances `reAmbiguityCount`, links the original row via
  `reAmbiguity.linkedIntentId`, and applies the frozen-terminal transition in the same act;
  a `countObservation: false` variant records the alternate-channel attempt without
  counting — C9.2.4) · feature 028 FR-006/FR-007: recognition must be durable across runs
  and crash-safe as ONE ledger act
  (`specs/028-re-ambiguity-escalation/contracts/reambiguity-ledger.md` C9) ·
  artifacts (three-artifact rule): `src/state/intent.ts`, the additive row fields on
  `src/domain/run-records.ts` (`CreateIntent.reAmbiguous`/`reAmbiguityCount`/`reAmbiguity`/
  `trail` — additive JSON, absent ⇒ pre-028 posture), and the regenerated
  `tests/contract/snapshots/frozen-surface.json` (`state/intent` gains
  `recordReAmbiguityObservation`) · migration: none — pure addition; existing rows,
  readers, and the existing writers are unchanged

- 2026-12-02 · report (002 contract) · `plan-report.schema.json` · added optional
  per-entry attributes on the EXISTING `degradations` entries (`reAmbiguous` const-true,
  `reAmbiguityCount ≥ 2`, `ambiguityClass`, `intentId`, `attemptCount ≤ 2`, `terminal`
  const `contained-reambiguated`) and `viaAlternateChannel` const-true on `reconciliations`
  entries; `additionalProperties:false` preserved at every level · feature 028 FR-009/
  FR-013: machine-distinguishability of re-ambiguity from the run report alone
  (`specs/028-re-ambiguity-escalation/contracts/run-report-reambiguity-projection.md` C10) ·
  artifacts: the schema, `src/engine/report.ts` additive types (engine module, outside the
  frozen surface), `tests/contract/report-028-additivity.test.ts` with byte-baseline
  fixtures under `tests/fixtures/reports/028-reambiguity/` · migration: none (additive
  optional fields; `kind` enum, section presence, count/byKind semantics, and the exit-code
  map 0–9 unchanged — re-ambiguity remains exit 9)

- 2026-12-02 · tracker port (002 contract; 007 R12 boundary) · optional `LinearPort.
  issueCandidateSearch?` capability member + `IssueCandidate` (identity fields `id`/`key`/
  `title` ONLY) · absent → MAY-declared read-only capability for the bounded
  alternate-channel search (`specs/028-re-ambiguity-escalation/contracts/
  alternate-channel-search.md` C11): never required, never mutating, failures map through
  the same R12 taxonomy with the non-create retry posture · the SHIPPING adapter declares
  NO capability — the frozen R12 GraphQL document allow-list (007 FR-004, structural
  invariant 3) forbids search documents, and adding one is out of scope — so real trackers
  run the engine's ladder leg 2 (run-shared bounded `listIssues` enumeration, C11.2.2),
  which uses only frozen documents · artifacts: `src/ports/linear-port.ts` (optional member),
  `src/tracker/testing/fake-port.ts` (`searchIssueCandidates` world scan + `scriptCandidates`
  scripting), the name-scan exemption for `searchIssueCandidates` in
  `tests/unit/tracker-fake.test.ts` (identity-fields-only candidates asserted), and
  `tests/contract/port-candidate-search.test.ts` · migration: none — undeclared ports
  observe ZERO candidate-search calls (C11.2.2, pinned)

- 2026-12-02 · documentation note · the Degradations cause sentence REMAINS not a matching
  surface: re-ambiguous entries append "reproducible — observed N times (028 re-ambiguity;
  never transient)", while consumers match `kind` + the C10.1 attributes; the terminal
  `contained-reambiguated` is FROZEN (never re-probed, re-dispatched, or reopened, and
  frozen rows make ZERO port calls) · mirrored in `docs/cli.md` (exit table) and
  `docs/engine.md` (intent ledger + report rows) in the same change; no `titleCharLimit`
  option shipped — the US3 audit (specs/028-re-ambiguity-escalation/investigation-long-title.md)
  found NO client-side truncation to bound, so the long-title contract is the two
  sanctioned end states, both test-pinned

## Feature 029 amendments — remediation path for permanently-contained zero-carrier ambiguity

- 2026-12-03 · clarification narrowing (028 posture) · "terminal rows are never reopened"
  is NARROWED for post-029 ZERO-CARRIER containments only, by contract C12 alone:
  `uncontainCreateIntent` (`src/state/intent.ts`) is the ONE writer permitted to move such
  a row, and only on a gated apply carrying a valid same-run trigger proof — an
  evidence-change (the RECORDED sibling collision disappeared from the current plan,
  C14.1.4/Q1) or an operator-release consuming a pending `release-recorded` key (C12.3.2) ·
  **multi-carrier containments stay permanently frozen (FR-010) and pre-029 legacy
  containments (no `containment` evidence block) stay permanently frozen (Q3)** — neither
  can satisfy the writer's preconditions; `TERMINAL_RESOLUTIONS` and every existing guard
  are UNTOUCHED (C12.2.1) · `specs/029-zero-carrier-remediation/contracts/
  containment-ledger.md` C12/C14 · artifacts: `src/state/intent.ts`
  (`uncontainCreateIntent`, `appendReleaseRecord`, `pendingReleaseOf` — the regenerated
  `tests/contract/snapshots/frozen-surface.json` records the additive surface),
  `src/domain/run-records.ts` (additive `containment` block + `release-recorded`/
  `release-consumed`/`uncontained`/`retry-cycle-landed`/`retry-cycle-recontained` trail
  vocabulary), `tests/contract/report-029-additivity.test.ts` + the 028 byte-baseline
  fixtures amended under the `UPDATE_028_FIXTURES` governance (an amendment act) ·
  migration: none — pure addition; the block's PRESENCE is the era marker (D8)

- 2026-12-03 · report (002 contract) · `plan-report.schema.json` (A-029-1) · added the
  OPTIONAL top-level `containments` section (`count`, `byClass`, `entries[]` with
  `intentId`/`taskUuid`/`class`/`terminal?`/`conflictingTitles?`/`planRef?`/`remediation`/
  `note?`/`reAmbiguityCount?` — PRESENT iff ≥1 contained intent is observable, ABSENT
  (never empty) otherwise) and the additive `contained`/`containmentClass` attributes on
  EXISTING `create-indeterminate` `degradations` entries · feature 029 FR-007/FR-008/
  FR-011 (`specs/029-zero-carrier-remediation/contracts/run-report-containment-
  projection.md` C13) · the `kind` enum gains NO value, `count`/`byKind` meanings are
  unchanged, and a fully converged run's report stays byte-identical to 0.12.0 (SC-005) ·
  artifacts: the schema, `src/engine/report.ts`/`src/engine/containment.ts` (projection —
  engine modules outside the frozen surface), retained 029 baselines under
  `tests/fixtures/reports/029-additivity/` (`UPDATE_029_FIXTURES` governance) ·
  migration: none (additive optional; pre-029 readers round-trip, C13.5.2)

- 2026-12-03 · CLI + CI surfaces (additive registration) · `intent-release
  <intentId|taskUuid> [--reason] [--json]` — the thirteenth command (the frozen twelve
  unchanged; a durable-state write OUTSIDE the read-only guard exactly like `apply`, zero
  tracker calls), engine API `releaseContainedIntent` (`src/engine/release.ts`) ·
  `action.yml` gains TWO inputs (`fail-on-contained`, default `"true"` — omission gates
  merges; `contained-threshold`, default `0`) and the action-shape contract test pins
  fifteen inputs · `src/ci/evaluate.ts` `ConditionId` gains `"contained-zero-carrier"` as
  condition (d) (stable order last; `counts` always reports it; `triggered` gains it only
  when enabled, C13.4.4) · `specs/029-zero-carrier-remediation/contracts/
  containment-ledger.md` C14 + `run-report-containment-projection.md` C13.4 ·
  artifacts: `src/cli/commands/intent-release.ts`, `src/cli/commands.ts`, `src/ci/*`,
  `action.yml`, `docs/cli.md`, `docs/ci-enforcement.md` · migration: none — the exit-code
  table is UNCHANGED end to end (usage 2, precondition refusal 5, degraded 9; no new code)

- 2026-12-03 · read-path determinism note · `listIntentsByTask` returns a DETERMINISTIC
  durable order (`createdAt`, `intentId` tie-break) instead of directory luck — "newest"
  now means the same thing on every machine (C14.3.1 requires it); no writer changed and
  no stored byte changed

## Feature 030 amendments — honest pairing (feature-identity gate) and honest exits from multi-carrier containment

Cross-feature title look-alikes can no longer carry a pairing: the title channel gains an
identity PART — when the task's and the candidate's FeatureIdentities are both known and
differ, the whole title-credit block is skipped. Multi-carrier containment — the one class
029 left permanently frozen — gains structured carrier evidence and honest, non-creating
exits. The normative feature contracts are
[match-honesty-pairing.md](../specs/030-match-honesty-remediation/contracts/match-honesty-pairing.md)
(C15), [carrier-uniqueness-gate.md](../specs/030-match-honesty-remediation/contracts/carrier-uniqueness-gate.md)
(C16 — amends none; it generalizes the existing per-leg re-check into one shared gate),
[multicarrier-remediation-ledger.md](../specs/030-match-honesty-remediation/contracts/multicarrier-remediation-ledger.md)
(C17) and
[run-report-ci-multicarrier.md](../specs/030-match-honesty-remediation/contracts/run-report-ci-multicarrier.md)
(C18).

- 2026-12-04 · matching (BEHAVIOR amendment) · `scorePair` gains an OPTIONAL fourth
  parameter `preset` (absent ⇒ the built-in `"feature-prefixed"` default — existing
  callers byte-identical) · C15.2 (both FeatureIdentity values defined AND different ⇒
  NO `title-exact`, NO `title-contained`, NO `title-fuzzy` for that pair; either side
  undefined ⇒ the channel behaves EXACTLY as pre-030; the gate awards no points of its
  own; `durable-uuid`/`issue-ref-exact`/`local-task-id`/alignment signals UNTOUCHED —
  Constitution II move/rename survival; `normalizeTitle` and all frozen weights/bands
  byte-unchanged) · feature derivation C15.1: task side `task.featureName`; candidate
  side metadata `featureName` first, else the exact grammar `^([A-Za-z0-9_-]+): ` for
  `feature-prefixed` presets only — no case folding, no similarity; `plain` yields
  `undefined` both sides (escape hatch retained, C15.4.2) · artifacts:
  `src/matching/{scoring,matching}.ts`, `src/titles/decorate.ts` (new non-frozen helper
  `parseFeatureDecoration`, exported from `src/titles/index.ts`) · gate:
  `tests/unit/matching-feature-identity-gate.test.ts`,
  `tests/integration/match-honesty-twin-tasks.test.ts`,
  `tests/integration/match-honesty-near-title-pair.test.ts` · migration: none — pure
  scoring behavior, no stored byte or schema moves

- 2026-12-04 · engine+report (additive) · durable-anchor disagreement posture C15.3: a
  feature-component disagreement on a matched pair SUPPRESSES the title write (neither
  title rewritten), keeps the pair and every non-title channel, and reports a LOUD
  finding every run — the `degradations` entry vocabulary gains additive attributes
  `featureIdentityMismatch: true` + `expectedFeature` + `actualFeature` on EXISTING
  `channel-not-applied` entries (the `kind` enum gains NO value, `count`/`byKind`
  meanings unchanged, no new exit code) · plan entry `reasons` gains the machine label
  `feature-identity-mismatch:expected=<feature>,actual=<feature>` (free-string channel,
  no schema change) · suppressed cells record the CARRIER's identity (checkpoint
  title/baseTitle/featureName describe what the tracker holds; the canonical payload's
  `frameworkMetadata.featureName` is preserved, never re-stamped) so the disagreement
  stays re-derivable until resolved at the source · artifacts:
  `src/engine/{classify,build,apply,report}.ts`, `src/ports/engine.ts`
  (`DegradationFinding.featureIdentity?`),
  `specs/002-core-domain-contracts/contracts/plan-report.schema.json` (additive
  degradation-entry properties per the 028/029 amendment precedent) · gate:
  `tests/integration/durable-anchor-feature-mismatch.test.ts`,
  `tests/contract/engine-plan-report-schema.test.ts` · migration: none (additive
  optional; converged runs stay byte-identical)

- 2026-12-04 · ledger (BEHAVIOR amendment — C12 narrowing, C17.2) · the 029 posture
  "multi-carrier containments stay permanently frozen (FR-010)" is AMENDED **solely** for
  rows whose NEWEST evidence snapshot stores `class: "multi-carrier"` AND non-empty
  `carriers[]` (C17.2.1): `uncontainCreateIntent` (`src/state/intent.ts`) generalizes its
  preconditions to evaluate the NEWEST snapshot's class (C17.2.2 — enabling the C17.5
  transition), staying the ONE writer, still gated, still same-run-trigger-proof-only;
  `releaseContainedIntent` accepts evidence-bearing multi-carrier rows under C12.3's
  semantics reused verbatim (one cycle, durable pairing, never self-renewing — C17.2.3) ·
  **evidence-less multi-carrier rows (pre-030 count-in-prose) keep the frozen,
  escalation/accounting-only posture VERBATIM — writer and release refuse them
  structurally (C17.6.3, clarification Q1 option B)**; pre-029 legacy rows unchanged (Q3);
  `TERMINAL_RESOLUTIONS` and the ordinary terminal guards UNTOUCHED · the authorized
  retry cycle owns NO dispatch call — structurally zero `issueCreate` (C17.4.1, working
  name `multiCarrierRetryPipeline` in `src/engine/apply.ts`) — with exhaustive outcomes
  (C17.4.2): one carrier ⇒ adopt (`retry-cycle-landed`), ≥ 2 ⇒ re-contain LOUDLY with a
  fresh snapshot (`retry-cycle-recontained`), all-carriers-proven-absent ⇒ append-only
  `reclassified-zero-carrier` transition (`appendReclassificationRecord`) after which the
  row keeps 029's TWO exits with class read from the newest snapshot and the C16 gate
  still blocking any lineage shortcut into a create (C17.5.2); row-body
  `ambiguityClass`/`resolution`/`terminal` are never rewritten (C17.5.3) · artifacts:
  `src/state/intent.ts`, `src/domain/run-records.ts` (additive `carriers` evidence shape +
  `reclassified-zero-carrier` trail kind), `src/engine/{containment,release,apply}.ts` ·
  gate: `tests/integration/multi-carrier-{escalation,evidence-change,release-no-create,
  release-adopts,reclass-zero,legacy-count-only-contained}.test.ts`,
  `tests/property/uncontainment-determinism.test.ts` (C17.6.1) · migration: none —
  pre-030 rows gain NOTHING retroactively (C17.1.3)

- 2026-12-04 · report + CI + CLI + trail-surface registration (additive) ·
  `plan-report.schema.json` (A-030-1): `containments.entries[]` gains the OPTIONAL
  `carriers` array (`{ issueKey, title }[]`, newest snapshot, stable-sorted, never
  fabricated — C18.1.1) and the `remediation` description now states the REAL per-row
  paths (both for evidence-bearing multi-carrier and reclassified rows, `[]` for
  evidence-less/legacy — C18.1.2; enum and shape unchanged); the human escalation clause
  names the carriers by key · `action.yml` gains TWO inputs (`fail-on-contained-multi`
  default `"true"` — omission gates merges; `contained-multi-threshold` default `0`), the
  action-shape contract test pins **seventeen** inputs, and `src/ci/evaluate.ts`
  `ConditionId` gains `"contained-multi-carrier"` as condition (e) — stable order last,
  count ALWAYS computed from `containments.byClass["multi-carrier"]` (absent ⇒ 0), the
  ONLY addition: conditions (a)–(d), predicates and the exit map unchanged (C18.3.1) ·
  `intent-release` ACCEPTANCE widened (same command, flags, outputs and exit codes —
  refusals stay 5): evidence-bearing multi-carrier and reclassified rows release;
  evidence-less and legacy refuse with a clean diagnostic; the release NEVER creates ·
  the additive ledger/trail surface (`ContainmentCarrier`, `ReclassifiedZeroCarrierTrailEntry`,
  `appendReclassificationRecord`) is recorded by the regenerated
  `tests/contract/snapshots/frozen-surface.json` (deliberate `UPDATE_FROZEN_SNAPSHOT=1
  npm run test:contract` amendment acts in the T002–T004 and T032–T037 commits) · gate:
  `tests/contract/report-030-additivity.test.ts` (C18.4.1 byte-identity vs retained
  0.13.0-era fixtures under `UPDATE_030_FIXTURES` governance; 028/029 fixtures untouched),
  `tests/contract/engine-plan-report-schema.test.ts` (A-030-1 validation),
  `tests/integration/ci-contained-multi-condition.test.ts` · migration: none — pre-030
  fields byte-identical, converged reports byte-identical (SC-006), pre-030 readers
  round-trip (C18.4.3)

## Feature 031 amendments — feature-scoped task-list naming (feature-folder identity + container heading policy)

Task-file identity binds the framework's **feature folder** — an inner directory never
outranks it — and generic-heading frameworks stop producing colliding issue titles. The
normative feature contracts are
[feature-name-derivation.md](../specs/031-feature-scope-task-naming/contracts/feature-name-derivation.md),
[heading-task-policy.md](../specs/031-feature-scope-task-naming/contracts/heading-task-policy.md),
[structural-issue-tree.md](../specs/031-feature-scope-task-naming/contracts/structural-issue-tree.md)
and
[duplicate-title-census.md](../specs/031-feature-scope-task-naming/contracts/duplicate-title-census.md).
Per explicit direction (spec Clarifications 2026-12-29) every amendment below carries
**no migration tooling, no compatibility mode, and no byte-for-byte 0.13.x pin**.

- 2026-12-29 · **A-031-1** — `segment-after` derivation semantics (amends the 003/004
  framework-adapter feature-name rule) · `segment-after` becomes DEEPEST-marker: all
  marker occurrences considered deepest-first; a candidate is valid only when a further
  segment follows it (a file sits below), the candidate is not itself a marker word
  (FR-001 "never a literal marker word" made absolute — `…/changes/changes/tasks.md`
  cannot yield `changes`), and the candidate is not the pass-through segment `archive`;
  when the candidate IS `archive` and a dated sub-folder sits directly beneath it, that
  dated id is the name (archived changes keep the dated folder identity, never the
  literal `archive`) · marker set unchanged (`openspec/`, `changes/`, `specs/`); no valid
  candidate ⇒ no feature name (spec edge "marker at end of path") · artifacts:
  `src/discovery/conventions.ts` (`applyFeatureNameRule`) · gate:
  `tests/unit/discovery-feature-name-derivation.test.ts`,
  `tests/unit/feature-name-031-matrix.test.ts`,
  `tests/integration/engine-openspec-corpus.test.ts` · migration: none — corrected
  derivation re-keys affected `Stable_UUID`s and previously synced rows land under the
  existing durable-anchor-miss posture (checkpoint miss → re-bootstrap; orphans surface
  as unmapped issues)

- 2026-12-29 · **A-031-2** — kiro/spec-kit rule re-home + built-in template exclusions
  (amends the 003 built-in adapter table rows) · kiro and spec-kit `featureNameRule`
  re-home from `parent-dir` to `segment-under-base` (`.kiro/specs/auth/sub/tasks.md` →
  `auth`; `specs/042-cli/…` → `042-cli` — canonical files byte-identical; spec-kit
  `T###` local ids untouched) · built-in `frameworkSpecificExclusions`: open-spec gains
  the bare entry `templates` (directory NAME at any depth ⇒ every `…/templates/…`
  subtree), kiro gains the root-relative prefix `.kiro/settings/templates/` · entries
  flow through the existing enabled-adapter exclusion union — they apply only while the
  owning adapter is enabled, and consumer `skipDirectories` keeps its frozen
  wholesale-replace semantics for the GLOBAL list (the union guarantees built-ins
  survive consumer configuration, FR-008) · excluded paths produce zero discovery entries
  BEFORE detection, adapter selection, and parsing · artifacts:
  `src/discovery/adapters/{kiro,spec-kit,open-spec}.ts` · gate:
  `tests/unit/discovery-template-exclusions.test.ts`,
  `tests/unit/discovery-adapters-builtin.test.ts`,
  `tests/contract/feature-name-audit-matrix.test.ts` · migration: nothing to migrate —
  exclusions are additive discovery behavior

- 2026-12-29 · **A-031-3** — `headingTaskPolicy` config key + `structuralHeadings`
  conventions member (amends the 002 configuration surface + the 004 conventions input) ·
  new workspace-wide key `headingTaskPolicy: "container" | "structure"` (built-in default
  `"container"`); any other value — including `"legacy"`, `true`, or `null` — refused AT
  CONFIG LOAD with the named `HeadingTaskPolicyConfigError` (exit 3, 020/026 precedent)
  before any parsing or mutation: there is NO legacy value and NO migration flag
  (FR-005) · new declarative conventions member `structuralHeadings: true` on the kiro
  and open-spec rows ONLY; parsing consumes it via `TaskFileAdapter` without importing
  adapter internals (004 R1 boundary preserved) · for every adapter WITHOUT the flag
  (including `generic` and custom adapters) heading drafts keep 0.13.x treatment and the
  policy value has no effect (C2.2) · checkbox grammar, checklist id stripping, and
  issue-ref parsing byte-unchanged (FR-006) · artifacts:
  `src/config/heading-task-policy.ts` (new), `src/config/{load,index}.ts`,
  `src/cli/exit-codes.ts`, `src/discovery/adapters/{kiro,open-spec}.ts`,
  `src/parsing/extract.ts` · gate: `tests/unit/config-heading-task-policy.test.ts`,
  `tests/unit/parsing-heading-policy.test.ts`,
  `tests/integration/engine-heading-policy-flip.test.ts` · migration: none — switching
  the value converges like the 026 preset flip (at most one reconciling update per
  affected task, then zero changes)

- 2026-12-29 · **A-031-4** — additive `Task` fields + reserved-namespace container
  identities (amends the 002 data-model `Task` and the 004 identity derivation) ·
  `Task`/`TaskDraft` gain OPTIONAL `structuralRole: "rollup" | "group"` and
  `groupHeading` (absence is the exact 0.13.x shape; `groupHeading` is report/tree-facing
  only and NEVER reaches the tracker) · container `stableIdentity` strings occupy the
  reserved namespaces `:rollup:<filePath>`, heading-id-reuse or
  `:group:<filePath>:<headingOrdinal>` (0-based over ALL group headings in file order);
  structural adapters additionally seed unidentified leaves with
  `:line:<filePath>:<lineNumber>` — headings never move, so the seed is
  policy-invariant across a `container`↔`structure` flip (deliberate 0.14.0 identity
  change for these two adapters; no byte-for-byte 0.13.x pin retained) · the seed STRING
  layout `frameworkId \0 featureName \0 stableIdentity` is unchanged and every draft in a
  run holds a distinct seed (C2.1) · `foldDraftsOverCap` never folds a `structuralRole`
  draft and containers do not count toward checkbox depth · container mirrored
  `Task_Body` stays the heading's own section (child lines are boundaries — SC-003
  fixpoint); render-back renders refs into the original heading lines and never rewrites
  heading TEXT; the same-title qualification ` (<basename>)` is part of the derived BASE
  title (checkpoints, plan `desiredTitle`, reports) and never of the raw task title, so
  render-back never double-qualifies (FR-007) · `plan-report.schema.json` entry gains the
  OPTIONAL `structuralRole`/`groupHeading` keys (additive — reports without them stay
  valid) · artifacts: `src/domain/{task,plan}.ts`, `src/parsing/{extract,taskfile,depth,
  extent}.ts`, `src/engine/{build,apply,report}.ts` · gate:
  `tests/integration/engine-cc-sdd-structural.test.ts`,
  `tests/integration/engine-pre031-rekey.test.ts`,
  `tests/integration/parsing-roundtrip.test.ts` (ten-cycle property, both policies),
  `tests/contract/parsing-surface.test.ts` (regenerated snapshot — amendment act) ·
  migration: none — 0.14.0 is the first release with container identities; pre-031 synced
  rows follow the durable-anchor-miss posture

- 2026-12-29 · **A-031-5** — `duplicateTitleCensus` report projection + markdown section
  (amends the 002 plan-report contract) · `report.json` gains the top-level
  `duplicateTitleCensus` projection: per team/project rows over normalized PRESENTED
  titles — the census keys with the matching gate's own `normalizeTitle` applied to the
  presented title, featureless repeats count through a `(no feature)` sentinel
  (`minItems: 1` on the features array), zero-placeholder rows (projects or groups with
  no duplicate never appear) · markdown report gains `## Duplicate Title Census`
  rendered between the Contained-remediation material and the Unmapped Issues section · purely a REPORTING projection: no
  decision, gate, exit code, or tracker behavior changes — collisions stay visible
  before they hit the tracker (FR-011) · artifacts: `src/engine/{build,report}.ts`,
  `specs/002-core-domain-contracts/contracts/plan-report.schema.json` · gate:
  `tests/unit/duplicate-census.test.ts`,
  `tests/integration/report-duplicate-census.test.ts`,
  `tests/contract/engine-plan-report-schema.test.ts` · migration: nothing to migrate —
  additive report surface, pre-031 readers round-trip

- 2026-12-30 · **A-032-1** — `acceptedCreateLosses` report projection + `receipts/`
  ledger (amends the 002 plan-report + run-state contracts;
  `specs/032-accepted-create-receipts/contracts/`) · `report.json` gains the top-level
  `acceptedCreateLosses` projection — APPLY RUNS ONLY, present iff the run observed
  ≥1 accepted-then-absent pairing OR ≥1 unverified receipt, ABSENT (never empty)
  otherwise (untouched scenarios byte-identical, FR-015) · each entry pairs BOTH
  evidence halves: the durable acceptance receipt (`issueId`/`issueKey` honest-optional,
  `acceptedAt`, `stepIndex`, `attempt`) and every absence attestation
  (`attestedAbsentAt`, oldest first, `minItems: 1`) — the ONLY surface permitted to
  attribute loss to the server (FR-016) · `count` = loss entries and is EXACTLY what CI
  condition (f) `accepted-create-loss` counts (`fail-on-accepted-create-loss` default
  `true`, threshold `0`, strict-exceed); `unverifiedCount` is the honest unknown —
  never a loss, never a (f) input, never degrades the verdict · no new exit code: a
  loss degrades through the existing `RUN_DEGRADED` (9) mapping · state layout gains
  `receipts/<intentId>.json` (commit-gated acceptance rows written BEFORE
  `confirmed-created` — "no record, no claim"; append-only attestations with
  replay-stable `idempotencyKey`; rows NEVER deleted, permanent retention) · a receipt
  that cannot be written leaves the intent `indeterminate` UNCLASSIFIED (permanent
  containment, never re-dispatched) and a receipted `confirmed-created` task is never
  re-created even when the tracker lost the issue (FR-004) · artifacts:
  `src/domain/run-records.ts`, `src/state/{paths,receipts}.ts`,
  `src/engine/{apply,report}.ts`, `src/ci/{evaluate,settings,main,report-input,summary}.ts`,
  `action.yml`, `specs/002-core-domain-contracts/contracts/plan-report.schema.json` ·
  gate: `tests/unit/state-receipts.test.ts`,
  `tests/unit/create-receipt-commit-gate.test.ts`,
  `tests/integration/accepted-create-loss.test.ts`,
  `tests/integration/{delayed-visibility,persistent-absent-repeat,read-outage-readback,interrupted-receipt-recovery}.test.ts`,
  `tests/unit/{ci-accepted-create-loss-condition,lane-state-dispatch-answer,state-receipts-redaction,engine-report-accepted-losses}.test.ts`,
  `tests/contract/report-032-additivity.test.ts` · snapshot:
  `tests/contract/snapshots/frozen-surface.json` regenerated — four genuinely new
  `domain/run-records` names (`CreateReceipt`, `ReceiptAttestation`, `ReceiptOutcome`,
  `UNRESOLVED_RECEIPT_OUTCOMES`) · migration: none — pre-032 states have no ledger and
  pre-032 report readers round-trip the absent key

- 2026-12-30 · **A-032-2** — carrier attribution: `duplicateCarriers` breakdown on the
  `acceptedCreateLosses` projection + `receipted` on persisted carrier entries (amends
  the 002 plan-report contract;
  `specs/032-accepted-create-receipts/contracts/run-report-accepted-create-losses.md`
  C3.7 + `contracts/ci-condition-accepted-create-loss.md` C4.5) · EVERY carrier entry a
  multi-carrier containment snapshot persists gains the derived `receipted` boolean —
  `true` ⇔ the carrier's durable `issueId` matches an accepted-create receipt of the
  CURRENT run (this run created it — duplicate-storm responsibility with the dispatch
  path), `false` ⇒ external or predates this run (reported as such, never repaired,
  never touched; missing `issueId` ⇒ false, the honest default) · attribution is derived
  AT OBSERVATION TIME and frozen into snapshots written then — later runs never
  re-derive, pre-amendment snapshots stay byte-identical (era marker, never
  retro-filled) · `acceptedCreateLosses` gains optional `duplicateCarriers`
  (`{count, receiptedCount, entries[{taskUuid, carriers[…{issueId?, issueKey, title,
  receipted}]}]}`) — present iff THIS run's dispatch-gate carrier-uniqueness check
  observed ≥1 multi-carrier identity; a breakdown-only projection (`count: 0`,
  `unverifiedCount: 0`, `entries: []`) is legal; the unreceipted count is derived
  (`count − receiptedCount`), never stored · CI condition (f) now counts
  `count + duplicateCarriers.receiptedCount` (receipted duplicates gate; unreceipted
  carriers are an environment-condition signal, never a gating input; pre-amendment
  artifacts contribute 0) · the breakdown is NOT a degradation source — the existing
  030 containment already degrades the run honestly, the verdict is untouched · zero
  new tracker requests, zero new exit codes · artifacts:
  `src/domain/run-records.ts` (`ContainmentCarrier.receipted`),
  `src/engine/{apply,report}.ts`, `src/ci/report-input.ts`,
  `specs/002-core-domain-contracts/contracts/plan-report.schema.json` · gate:
  `tests/integration/carrier-attribution.test.ts`,
  `tests/unit/{ci-accepted-create-loss-condition,engine-report-accepted-losses}.test.ts`,
  `tests/contract/report-schema.test.ts`,
  `tests/e2e/ci-enforcement-action.test.ts` · snapshot:
  `tests/contract/snapshots/frozen-surface.json` UNCHANGED — the amendment rides the
  A-032-1 registered names (no new frozen-surface exports) · migration: none —
  pre-amendment snapshots and report readers round-trip the absent fields

- 2026-12-31 · **A-034-0** — six-class derived completion: `Task.completionSignal?` +
  `Task.statusValue?` + `Task.statusDefaultClass?` + `Checkpoint.completionState?`
  (amends the 002 task-model contract; `specs/034-fix-done-status-derivation/`
  data-model §1–§4 + `contracts/derived-completion-state-ops.md`) · `Task` gains three
  PURE-FACT fields recorded by parsing with zero config reads: `completionSignal?:
  "marker" | "criteria"` (trailing-`✅` marker heading or all-checked folded criteria),
  `statusValue?` (normalized `- Status:` line value, first-line-wins), and
  `statusDefaultClass?: StatusClass` (the DEFAULT six-class wordlist's class for that
  value: `started | review | todo | backlog | done | canceled`) — a recognized status
  line with an unrecognized value records `statusValue` with NO class · `Checkpoint`
  gains `completionState?: string` — the resolved target state NAME of the last landed
  completion placement; the legacy read
  `completionState ?? (checked === true ? doneName : backlogName)` runs through CURRENT
  configuration, so pre-034 stores need no migration (no migration pass, ever) and
  drift compares resolved NAMES (stable task + stable config ⇒ equal names ⇒ zero
  cells) · `statusMapping` (root + per-team, deep-merged): `states` maps each class to
  a workflow-state NAME (aligned classes default to the team's existing
  `workflowStates` identities; `review`/`canceled` default to "In Review"/"Canceled")
  and `words` maps a normalized status value to a class, a bare state name, or `null`
  (explicit unmapped shadow); a config word SHADOWS the default wordlist for the same
  normalized value, and an unrecognized value in BOTH vocabularies applies no override,
  falls through to the content mechanisms, and marks the cell
  `status-line-unrecognized` · the mapping NEVER applies to document tasks (the 023
  lane-event log stays the SOLE status authority) and the `✅` marker is consumed for
  STATE only — presentation strips it from tracker titles through one shared grammar
  (`src/parsing/completion.ts` ⇄ `src/titles/decorate.ts`, "one grammar, no drift
  seam") while repository bytes stay byte-identical (round-trip property
  `tests/property/marker-round-trip.test.ts`) · recognition lives ONLY in parsing,
  resolution ONLY in the engine (`resolveCompletionTarget`); `frameworkId` is never an
  input to either, so all seven FrameworkId profiles derive identical facts, labels,
  and dispatches (FR-024/SC-008 seven-profile matrix) · artifacts:
  `src/domain/task.ts`, `src/domain/checkpoint.ts`, `src/parsing/{completion,taskfile,index}.ts`,
  `src/config/{schema,defaults,status-mapping-normalization}.ts`,
  `src/engine/{completion,classify,build,apply,derived-title}.ts`, `src/titles/decorate.ts` ·
  gate: `tests/unit/{parsing-completion-marker,parsing-completion-criteria,parsing-completion-statusline,config-status-mapping,engine-resolve-status-target,titles-marker-strip}.test.ts`,
  `tests/integration/{completion-status-engine,status-mapping-configurable,status-mapping-adapter-matrix,derived-title-rename,derived-completion-reporting}.test.ts`,
  `tests/e2e/cli-derived-completion.test.ts`, `tests/property/marker-round-trip.test.ts` ·
  snapshot: `tests/contract/snapshots/frozen-surface.json` regenerated for the
  A-034-0 frozen names (`StatusClass` on `domain/task`, `StatusMappingConfig` on
  `domain/routing`, `StatusMappingConfigError` on `config/schema`,
  `normalizeStatusMappingWords` on `config/load`, `DEFAULT_STATUS_WORD_CLASS`) and
  `parsing-surface.json` for `TRAILING_MARKER_RE` — the resolution seam
  (`resolveCompletionTarget` and friends) rides the non-frozen `./engine` subpath and
  the presentation seam (`stripConsumedMarker`, `derivedPresentationTitle`) the
  `src/titles` / `src/engine` module barrels ·
  migration: none — pre-034 checkpoints round-trip the absent `completionState` through
  the legacy read; fact-free tasks keep byte-stable checkpoints and repository bytes
  (SC-005)
- 2026-12-31 · **A-036-1** — `containerIssuePolicy` config key (036
  `specs/036-exclude-container-issues/contracts/container-issue-policy.md` C1) ·
  new workspace-wide key `containerIssuePolicy: "suppress" | "issues"` (built-in
  default `"suppress"`) shipped as CODE, not a config-schema enum (the schema keeps
  its `additionalProperties: true` posture): invalid values — `"legacy"`, `"none"`,
  `true`, `null` included — are refused AT CONFIG LOAD with the named
  `ContainerIssuePolicyConfigError` (CLI exit 3), never a silent fallback; no third
  value, no per-team/per-path scoping · artifacts:
  `src/config/{container-issue-policy,load,schema,defaults,index}.ts`,
  `src/cli/exit-codes.ts` · gate: `tests/unit/config-container-issue-policy.test.ts`
  · migration: none — absent key resolves to the default; `"issues"` reproduces the
  pre-036 behavior byte-for-byte (escape hatch, contract C3)

- 2026-12-31 · **A-036-2** — additive `Task`/`TaskDraft`/plan-entry field
  `documentHeader?: true` (036 data-model E1; mirrors the A-031-4 ride-along
  posture) · set by EXTRACTION on the document-title heading draft under EVERY
  adapter (021 C1 detection; policy-independent — parse output byte-identical
  across both policy values); a structural rollup taken from the title heading
  carries BOTH `documentHeader` and `structuralRole`, a synthesized rollup carries
  only `structuralRole` · rides draft→task→plan entry as display-only metadata
  under BOTH policies; reports without the key stay valid · artifacts:
  `src/parsing/{extract,taskfile}.ts`, `src/domain/{task,plan}.ts`,
  `src/engine/build.ts` · gate: `tests/unit/extract-document-header.test.ts` ·
  migration: none — additive optional field

- 2026-12-31 · **A-036-3** — `suppressed-container` plan decision +
  `suppressedContainers` report projection (amends the 002 plan-report contract;
  036 `specs/036-exclude-container-issues/contracts/suppressed-cell-plan-report.md`)
  · `PlanDecision` gains exactly one member `"suppressed-container"` and plan cells
  gain optional `containerKind` (present iff that decision) · `report.json` gains
  the top-level `suppressedContainers` ledger — one row per suppressed cell in
  plan-entry order (`filePath`/`taskUuid`/`containerKind`/screened display `title`/
  `framework`/`featureName?`/`issueId?`/`teamKey?`/`project?`/`cleanupCandidate`),
  ABSENT (never empty) when nothing is suppressed so every other report stays
  byte-identical; markdown gains `## Suppressed Containers` rendered IFF present ·
  purely REPORTING + a build-time disposition: suppressed cells perform zero port
  calls and zero repository writes at apply, arm no gates, never join the
  duplicate-title census, never appear in the rollback journal, and change no exit
  semantics; `cleanupCandidate` is raised ONLY by a durable-identity-anchor match
  and is flag-only (the tool never closes/deletes a candidate — operator-driven) ·
  artifacts: `src/domain/plan.ts`, `src/engine/{build,apply,report}.ts`,
  `specs/002-core-domain-contracts/contracts/plan-report.schema.json` · gate:
  `tests/integration/engine-036-header.test.ts`,
  `tests/integration/engine-036-pre-existing-issue.test.ts`,
  `tests/integration/engine-036-structural-containers.test.ts`,
  `tests/integration/engine-036-properties.test.ts`,
  `tests/unit/engine-report-suppressed.test.ts`, `tests/e2e/cli-036-report.test.ts` ·
  amendment act: eight pre-036 engine worlds (the 031 structural pair, the bootstrap/
  degraded pair, kiro-plan, open-spec corpus, pre031 rekey, framework-matrix default)
  carry `containerIssuePolicy: "issues"` — they pin the PRE-036 issue-tree shape
  byte-for-byte and double as the contract-C3 legacy pin; the report additivity
  baselines under `tests/fixtures/reports/` needed NO re-pin (unchanged runs stay
  byte-identical — the projection is absent when empty, verified by the full green
  suite) · migration: none — pre-036 readers round-trip the absent projection

- 2026-12-31 · **A-037-1** — OpenSpec layout scope assertion over the 036 container
  vocabulary (037
  `specs/037-openspec-exclude-container-issues/contracts/openspec-container-recognition.md`) ·
  036 `container-issue-policy.md` C2's suppression vocabulary is asserted — and now
  regression-proven — for task files claimed by the `open-spec` adapter row: the
  document-leading `# Tasks`-style title heading (S1 → `document-header`), the
  SYNTHESIZED list-title rollup with base title `Tasks` for files with no heading
  (S2 → `rollup`; with the 026 prefix it composes the reported
  `"<change-id>: Tasks"` artifact — display-only), and id-less group headings including
  MID-file level-1 `# Tasks` (S3 → `group`; never S1) all land on
  `"suppressed-container"` under the default posture; ID-bearing headings (S4), every
  checkbox (S5 — including one literally titled `Tasks`), title-heading-only files (S7),
  fences (S8), and the `templates` exclusion (S9) stay in their shipped lanes;
  `containerKind` presence rules, the escape hatch (`"issues"` restores the ≤ 0.14.1
  decision set byte-for-byte), and the identity-anchor-only `cleanupCandidate` posture
  are restated for open-spec cells unchanged · NO new keys, decisions, fields, exit
  codes, or remediation channels — a scope extension plus proof, not a schema change ·
  artifacts: none in `src/` (the 036 engine lanes already cover every shape; audit in
  037 research R2) — the amendment's teeth are fixtures and suites:
  `tests/fixtures/engine/worlds/openspec-{change-header,heading-less,groups,legacy-container}`,
  `tests/unit/extract-openspec-containers.test.ts`,
  `tests/contract/openspec-container-matrix.test.ts`,
  `tests/integration/engine-037-openspec-{header,synthesized,groups,cleanup,escape-hatch}.test.ts`,
  `tests/property/openspec-suppression-determinism.test.ts`, plus the MCP/CI
  inherited-surface pins in `tests/integration/{mcp-stdio,ci-enforcement-conditions}.test.ts` ·
  gate: `npm test` fully green including 036's spec-kit/kiro corpora byte-unchanged
  (FR-010) · migration: none — reported container issues from released builds ≤ 0.14.1
  surface as flag-only cleanup candidates on the next plan

- 2026-12-31 · **A-038-0** — `archivedPlansPolicy` config key (038
  `specs/038-superpowers-archived-plans/contracts/archived-plans-policy.md` C1) ·
  new workspace-wide key `archivedPlansPolicy: "exclude" | "include"` (built-in
  default `"include"`) shipped as CODE, not a config-schema enum (031/036 precedent —
  the schema keeps its `additionalProperties: true` posture): invalid values —
  `"legacy"`, `true`, `null`, the empty string included — are refused AT CONFIG LOAD
  with the named `ArchivedPlansPolicyConfigError` (CLI exit 3), never a silent
  fallback; no third value, no migration flag; the effect scope is the
  `spec-superpower` ARCHIVE root ONLY (C2) — the live root and every other adapter
  are unaffected · the spec's illustrative `adapters["spec-superpower"]` path is
  implemented through this workspace key because the `overrides.adapters.<id>` lane
  carries no config-file lane (research R1) · artifacts:
  `src/config/{archived-plans-policy,load,schema,defaults,index}.ts`,
  `src/cli/exit-codes.ts` · gate: `tests/unit/config-archived-plans-policy.test.ts`,
  `tests/e2e/cli-config-policy.test.ts` · migration: none — absent key resolves to
  `"include"`; behavior-shaping default shipped in a minor per the 0.14.0 posture

- 2026-12-31 · **A-038-1** — `spec-superpower` archive root + move stability +
  same-stem qualification (038
  `specs/038-superpowers-archived-plans/contracts/superpowers-archive-root.md`;
  amends the 018 contract Rules 2/6/7 in place) · the identity binds TWO plan roots
  (`docs/superpowers/plans/` + `docs/archive/plans/`, `baseDirectories` and
  `detection.pathPrefixes`; beneath-any-depth, path-only) — an archive-only repo is a
  valid, parseable superpowers repo · stable identity UNCHANGED in layout: seed inputs
  are filename-only (`spec-superpower ␀ <date-stripped stem> ␀ ("<basename> ␀ Task
  N")`), so the same stem under either root yields pairwise-identical `Stable_UUID`s
  and a live→archive move is field updates on existing carriers (C3, constitution II) ·
  NEW conditional seed INPUT (C4): when one basename is claimed under BOTH roots, all
  files but the first (ascending path order) compose the claiming-root qualifier
  between basename and local id — seed input only, `Task.localTaskId` stays the bare
  `Task N`, `taskStableSeed` untouched; matching ` (<claiming base-directory>)`
  derived-title qualification in the engine (031 C3.2 posture; never a repository
  line); resolving the duplicate restores the survivor to the bare stem identity ·
  artifacts: `src/discovery/adapters/spec-superpower.ts`,
  `src/discovery/{stem-qualification,discover,types}.ts`, `src/parsing/taskfile.ts`
  (optional `identityQualifier` input), `src/engine/build.ts` (title lane),
  `specs/018-spec-superpower-adapter/contracts/spec-superpower-adapter.md` ·
  gates: `tests/unit/parsing-spec-superpower-identity.test.ts`,
  `tests/unit/parsing-superpower-stem-qualification.test.ts`,
  `tests/property/discovery-superpower-qualification.test.ts`,
  `tests/integration/sync-spec-superpower-archive-move.test.ts` · migration: none —
  live-only and single-occurrence lanes are byte-identical (SC-005); the ONLY
  identity-input-changing state is the transient same-stem duplicate (CHANGELOG
  durable-anchor-miss note)

- 2026-12-31 · **A-038-2** — `archivedPlanExclusions` plan/report projection (038
  `specs/038-superpowers-archived-plans/contracts/archive-exclusion-report.md`) ·
  `Plan` gains the optional `{ count, files }` projection copied verbatim from
  discovery (`DiscoveryResult.excludedArchivedPlans`, repository-relative POSIX paths,
  ascending — claims removed BEFORE any read under `archivedPlansPolicy: "exclude"`);
  `report.json` mirrors it and markdown gains `## Archived Plan Exclusions` rendered
  IFF present ("N archived plans excluded by archivedPlansPolicy", filenames listed) ·
  presence rules mirror the A-032-1 `acceptedCreateLosses` posture: present iff ≥1 was
  excluded, ABSENT (never `count: 0`, never an empty array) otherwise — the two
  zero-signal states ("archived plans excluded" vs "no plans exist") stay
  distinguishable · read-only: nothing reaches the tracker; traversal-skipped files
  (template subtrees etc.) were never claims and are never counted · artifacts:
  `src/domain/plan.ts`, `src/engine/{build,report}.ts`,
  `specs/002-core-domain-contracts/contracts/plan-report.schema.json` · gates:
  `tests/contract/archive-exclusion-report.test.ts`,
  `tests/integration/discovery-superpower-archived.test.ts` · migration: none —
  pre-038 report readers round-trip the absent field

- 2027-01-01 · **A-039-1** — `bmad` adapter row: current BMAD-method output layout
  (039 `specs/039-bmad-output-story-tasks/contracts/bmad-output-layout.md` C1/C2/C4) ·
  `baseDirectories` `["bmad/", "bmad-method/", "docs/"]` →
  `["bmad/", "bmad-method/", "docs/", "_bmad-output/"]`; `detection.pathContains` gains
  `"_bmad-output/"` (the output root's name is BMAD-method-specific — unlike the
  hint-only `docs/`, it IS a selection marker); `taskPathPatterns` added (A-022-1
  mechanism, spec-kitty precedent): twelve root-anchored globs —
  `"<root>/**/stories/*.md"`, `"<root>/**/story-*.md"`, `"<root>/**/*-story*.md"` for the
  four roots; `frameworkSpecificExclusions` becomes
  `["_bmad/", "bmad/**/templates", "bmad-method/**/templates", "_bmad-output/**/templates"]`
  — BMAD-surface-anchored, so no directory's skip status changes outside the bmad roots
  (FR-009); the exclusion grammar gains `**` (zero-or-more path segments, generalizing
  017 A-3's single-segment `*`; entries without `**` compile byte-identically);
  `headingGrammar` becomes H1-ONLY (contract C2.5): BMAD stories nest checkbox lists
  under `## Acceptance Criteria`, and the default grammar + default `maxTaskIssueDepth: 1`
  would promote section headings to tasks while folding the real checkboxes away ·
  rationale: BMAD-method repos kept 200–1,800 checkbox lines in story files the tool
  never saw (spec §Context) · artifacts: `src/discovery/adapters/bmad.ts`,
  `src/discovery/traverse.ts` (`skipByExclusion` `**` grammar) · gate:
  `tests/unit/discovery-bmad-039.test.ts`,
  `tests/unit/discovery-adapters-builtin.test.ts` (row re-pin = the amendment act),
  `tests/integration/engine-039-*.test.ts`,
  `tests/contract/report-039-bmad-trio-additivity.test.ts` · migration: none — repos
  matching today's roots re-parse byte-identically (fixture-proven); newly claimed BMAD
  repos gain features/tasks, and any row that re-keys relative to a released build lands
  under the existing durable-anchor-miss posture (research R9): the old issue is never
  updated again, no bridge, no migration flag, no compatibility mode

- 2027-01-01 · **A-039-2** — `parent-or-basename` feature-name rule: optional
  `structuralSegments` guard + bmad folder precedence (039 contract C3/C4.1) ·
  `{ kind: "parent-or-basename" }` → `{ kind: "parent-or-basename",
  structuralSegments?: string[] }`; with the list, derivation walks UP from the immediate
  parent past structural segments and returns the first non-structural directory —
  reaching a base directory or the repo root keeps the basename fallback (file-as-feature),
  and a structural word is NEVER returned (mirror of 031 C1.2/C1.3); bmad declares
  `["output", "stories", "planning-artifacts", "implementation-artifacts",
  "_bmad-output", "bmad-method"]`; WITHOUT the field the rule is the exact 0.13.x
  behavior (031 matrix unmodified); additionally, inside discovery (bmad rows only): a
  folder's checkbox task LIST (`tasks.md`-class basename) supersedes story documents
  claiming the same (base directory, `Feature_Name`) — demoted stories yield zero task
  documents and ride the winner's `siblingDocuments` evidence lane; purely
  content-derived: deleting the list file re-binds the stories next run · rationale:
  BMAD scaffold folders (`stories/`, `*-artifacts/`) must never name features, and one
  folder holds exactly one task identity set · artifacts: `src/discovery/adapter.ts`,
  `src/discovery/conventions.ts`, `src/discovery/discover.ts` · gate:
  `tests/unit/discovery-feature-name-derivation.test.ts`,
  `tests/unit/feature-name-031-matrix.test.ts` (untouched),
  `tests/integration/engine-039-bmad-mixed-folder.test.ts` (incl. the DM3.4 flip) ·
  migration: same durable-anchor-miss posture as A-039-1

- 2027-01-01 · **A-039-3** — additive optional top-level `bmadDiscovery` key in
  `plan-report.schema.json` (039 contract C5; the `acceptedCreateLosses` A-032-1
  absent-never-empty posture) · present IFF the run bound ZERO bmad task documents while
  discovery sighted BMAD evidence (root marker folders `lstat`-probed + template-excluded
  subtree paths + claimed bmad document paths — DM4, no extra filesystem walk); shape
  `{ count: ≥1, observations: [{ kind: enum("markers-seen-no-artifacts",
  "artifacts-seen-none-bound"), seenPaths: string[] (paths only, screened), reason }] }`;
  projected at the single `buildPlanReportJson` seam so plan reports, apply run reports,
  CLI, MCP, CI `check`, and the history server agree; markdown gains `## BMAD Discovery`
  rendered IFF present; gates NOTHING — no exit code, decision, or remediation changes ·
  rationale: BMAD method/tool-DISTRIBUTION repos (templates only) must report an honest
  counted zero instead of silence (SC-003/SC-004) · artifacts:
  `specs/002-core-domain-contracts/contracts/plan-report.schema.json`,
  `src/discovery/{types,discover}.ts`, `src/engine/{report,build,apply}.ts` · gate:
  `tests/integration/engine-039-bmad-templates.test.ts` (incl. the C5.2 three-state
  contrast pins), `tests/contract/engine-plan-report-schema.test.ts` (present/absent
  validation rows) · migration: none — pre-039 readers round-trip the absent key
