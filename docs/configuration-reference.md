# Configuration reference — every key and its intelligent default

This page is the **complete list of every configuration parameter** the tool
exposes, and the intelligent default each one ships with. Model semantics —
layering, merge rules, failure categories, identity validation — live in
[configuration.md](./configuration.md); this is the per-key catalogue.

Source of truth: `src/config/defaults.ts` (the frozen defaults, a release-scan
target), `src/config/schema.ts` (the `ResolvedConfig` model), and the
group-resolver validators in `src/queue/config.ts`, `src/mcp/config.ts`, and
`src/history-server/options.ts`. The catalogue covers the complete
`ResolvedConfig` (including every nested typed sub-key), the additive `queue`
group, and the extra `mcp` launch keys — every parameter the tool reads.

## How configuration works (in one screen)

- **Layers** (constitution III, lowest wins): built-in defaults → JSON config
  file → programmatic overrides. Objects merge recursively; **arrays and
  scalars replace wholesale**; `null` is a value, `undefined` means "absent".
- **The config file** is `<repositoryRoot>/<configFileName>` by default
  (`task-linear-sync.json` in the repo root); `--config <path>` points
  elsewhere. It is a plain JSON object — no comments, no schema includes.
- **Every key is optional** except the four routing identities (below), which
  intentionally have **no defaults** — the tool refuses to guess where your
  work lands in Linear.
- **Credential values are never configuration.** Only the *environment-variable
  names* that hold them are; the values are read from the environment at use
  time and never enter `ResolvedConfig`, files, logs, or output.
- **Strict groups**: the `queue` and `mcp` groups validate their own keys at
  use time — an unknown key or out-of-range value is refused, naming *every*
  problem in one line (never a silent fallback).
- In JSON config files, regex sources need JSON escaping: write each `\` in the
  patterns below as `\\`.

## Tool identity

| Key | Type | Intelligent default | Notes |
|---|---|---|---|
| `toolId` | string | `"task-linear-sync"` | Anchor for every derived name below. Changing it re-derives each dependent default — individually overridable. |
| `envVarPrefix` | string | `"TASK_LINEAR_SYNC"` | Derived: upper-snake-case `toolId`. Prefixes the tool-owned env-var names. |
| `binName` | string | `"task-linear-sync"` | Derived: `toolId`. The command written into managed git hooks and agent-hook scaffolds. |
| `configFileName` | string | `"task-linear-sync.json"` | Derived: `<toolId>.json`. Auto-discovered in the repository root. |
| `stateDirAppSegment` | string | `"task-linear-sync"` | Derived: `toolId`. Application segment of the platform state directory. |

### toolId-derived values (each independently overridable)

Setting `toolId` re-derives these **unless** the file or programmatic layer
sets them explicitly (001 R17.9):

| Key | Formula | Shipped value |
|---|---|---|
| `metadataNamespaceKey` | `__<toolId>` | `__task-linear-sync` (leading `__` avoids Linear reserved keys) |
| `syncAttachmentTitle` | `<toolId> sync state` | `task-linear-sync sync state` |
| `manifestKeyEnvVarName` | `<PREFIX>_MANIFEST_KEY` | `TASK_LINEAR_SYNC_MANIFEST_KEY` |
| `web.authEnvVarName` | `<PREFIX>_WEB_TOKEN` | `TASK_LINEAR_SYNC_WEB_TOKEN` |
| `mcp.authEnvVarName` | `<PREFIX>_MCP_TOKEN` | `TASK_LINEAR_SYNC_MCP_TOKEN` |

## Discovery

| Key | Type | Intelligent default | Notes |
|---|---|---|---|
| `frameworkAdapters` | string[] | `["bmad", "spec-kit", "open-spec", "kiro", "spec-superpower", "spec-kitty", "generic"]` | All seven built-in adapters enabled. Array order is not selection precedence (that order is fixed in the registry — see [framework-adapters.md](./framework-adapters.md)); narrow it to pin a repo to one lane. |
| `taskFilePatterns` | string[] | `["tasks.md", "TASKS.md"]` | Basename patterns claiming task files. Widen instead of forking (e.g. `["*.md"]` for a homegrown convention). |
| `specsBaseDirectories` | string[] | `["specs/", ".kiro/specs/", "openspec/", "bmad/"]` | Discovery hints — where to look, not selection markers. |
| `skipDirectories` | string[] | `[".git", "node_modules", "dist", ".next", "coverage"]` | Directory *names* skipped at any depth without descending. |
| `siblingDocuments` | string[] | `["spec.md", "plan.md", "research.md"]` | Spec documents attached alongside a task file when present; absent siblings are omitted without error. |

Per-adapter detection markers, sibling-document sets, and feature-name rules
are fixed conventions in the built-in adapter modules — not configuration keys
(programmatic `overrides.adapters.<id>` widens them per call).

## Grammar

Regex sources are compiled by the parser/renderer lane (004/005).

| Key | Type | Intelligent default | Notes |
|---|---|---|---|
| `headingIdGrammar` | regex source | `^\s{0,3}#{1,6}\s+(?:(?<id>[0-9]+(?:\.[0-9]+)*|[A-Za-z][A-Za-z0-9-]*\d[A-Za-z0-9-]*)[.:]?\s+)?(?<title>.+)$` | Heading → task. Captures a single leading id token (`T001`, `TASK-1`, `1.2`). The word-form branch **requires a digit** (021 amendment A-021-2): digit-bearing word ids still capture, while a digit-less leading word (`## Implementation Plan`) yields no id and the title keeps its full text — so in `## Task 1.2 …` no id is captured at all (the single token `Task` bears no digit). Id-less headings remain heading tasks. |
| `phasePattern` | regex source | `^\s{0,3}#{1,2}\s+Phase\s+[0-9]+[.:]?\s*(?<phase>.*)$` | Tracks the current phase from the most recent matching H1/H2 heading. |
| `summaryPattern` | regex source | `^\s{0,3}#{2,4}\s+(?:Summary\|Overview)\b` | H2–H4 summary/overview sections are excluded from task extraction. |
| `rollupPattern` | regex source | `\b(?:parent\|roll-?up)\b` | Lines mentioning a parent/roll-up are rollup labels, not tasks. |
| `flatChecklistMarkers` | string[] | `["- [ ]", "- [x]", "- [X]", "* [ ]", "* [x]", "* [X]"]` | Checkbox markers recognized as task lines (both bullet styles, both case spellings of checked); also the marker trigger of the flat-document pre-scan. Flat-document detection (021 amendment A-021-3): a document is flat when **no** grammar-matching heading exists **or** its only grammar-matching heading is the **document-title heading** — the first non-blank, non-fenced line at level 1 that the grammar yields no id for (the amended default grammar makes `# Implementation Plan`-style titles qualify) — that title heading is disregarded as a task parent, so top-level checkboxes beneath it are parentless depth-1 tasks, which the default `maxTaskIssueDepth: 1` flat board keeps. |
| `tabWidth` | integer | `2` | Column width used when normalizing indentation. |
| `maxTaskIssueDepth` | integer | `1` (flat board; set `64` for effectively unlimited) | 1..64, named refusal at the parsing entry (`TaskDepthConfigError` names the key and the offending value; CLI exit 3) — an out-of-range value is never silently clamped or ignored. Default `1`: only depth-1 tasks (top-level checklists and all heading tasks) become issues; deeper checklists fold verbatim into the nearest surviving ancestor's body. `64` restores the pre-020 behavior; validation is shared by every lane at `parseTaskFile`, never inside `loadConfig` (merge-only) — 020 amendment A-020-1. Document sources (023): for `spec-kitty` work-package documents the same cap governs SUB-TASK promotion — at `1` every `### Subtask Tnnn` section folds verbatim into the document's mirrored body (byte-identical to the v0.6 posture), at `≥ 2` each anchored sub-task becomes a child issue of its work-package issue; roster ids without a body anchor are excluded (`subtask-no-anchor`) at every depth. |

Checklist local-id capture is **not a configuration key**: it is governed by the
built-in module-local span grammar `LOCAL_ID_SPAN_RE` (`src/parsing/content.ts`),
which strips a leading local-id from checkbox lines and heading title spans. A
digit is required; word-form ids and bare integers still need a trailing
separator (`.`/`:`/`—`/`–`/`-`), while a **dotted-numeric** id (`4.1`, or deeper
dotted forms) additionally captures with whitespace alone, separator-free (021 amendment
A-021-2). An adapter-supplied `checklistIdPattern`
(`overrides.adapters.<id>` — programmatic lane, no config-file key) takes
precedence over the built-in span.

## Routing identities — deliberately **no defaults**

These four fail `validateWorkspaceIdentity()` when missing or empty
(`MissingIdentityError` names *every* missing value at once; CLI exit code 3).
The intelligent default is "never guess a workspace identity":

| Key | Type | Default | Required shape |
|---|---|---|---|
| `teams` | record | `{}` (invalid) | ≥ 1 team key; per team ≥ 1 entry in `projects` (workflow-state identities default on since 024 — the config-shape floor applies only under an explicit mapping disable) |
| `projectByPath` | array | `[]` (empty is legal, but each entry then must carry both fields) | every entry: non-empty `teamKey` **and** `project` |
| `defaultTeamKey` | string | `""` (invalid) | non-empty |
| `defaultProject` | string | `""` (invalid) | non-empty |

Per team, `teams[<key>].workflowStates.lanes` maps the nine Spec Kitty lane
names (`planned`, `claimed`, `in_progress`, `for_review`, `in_review`,
`approved`, `done`, `blocked`, `canceled`) to workflow-state **names** — the
bridge from the mission's `status.events.jsonl` lanes to tracker states
(023 amendment A-023-0). Since feature 024 the map **defaults**: an
unconfigured lane resolves through the built-in table below, so a zero-config
team drives state moves with no mapping at all. Absent or configured lanes
are checked at bootstrap against the live workflow (missing names, or a
missing `completed`/`canceled` type category, refuse the bootstrap run with
exit 3 naming every gap; the sync mode still reports the 023 plan-time
conflict finding). Keys outside the vocabulary and blank state names are
refused by `validateWorkspaceIdentity()` (`LaneMapError`) whenever the map is
explicitly present.

**State mapping defaults (feature 024).** The built-in table — materialized
into every team's lane map at config load, overridable per lane, names
resolved case-sensitively against the live workflow:

| Lane | Default |
|---|---|
| `planned`, `claimed` | `Todo` (creates start in `Backlog`, the Linear convention) |
| `in_progress`, `for_review`, `in_review`, `approved` | `In Progress` |
| `done` | `Done` (requires a `completed`-type state) |
| `blocked` | none — configure it explicitly to get blocked moves |
| `canceled` | requires a `canceled`-type state (natively `Canceled`; `Done` serves when there is none) |

Identity entries (`backlog`/`todo`/`in_progress`/`done`) and lane entries are
two arms of the same resolution: config wins, else the table, else the lane
is unmapped. A lane with no counterpart anywhere (e.g. `blocked` by default)
keeps the 023 posture: state untouched, `lane-state-unmapped` reported —
never a guessed state.

Two explicit disables opt out of all of it (validation and mapping both,
byte-identical to the pre-024 posture): `stateMappingEnabled: false` at the
config root, or `teams[<key>].workflowStates.mappingEnabled: false` for one
team. `lanes: null` is the per-lane-set disable — it requests no lane moves
at all (no defaults, no lane validation) while identity entries keep their
own validation; `{}` is **not** the null and still fills every default.

## Matching (task ↔ issue pairing)

| Key | Type | Intelligent default | Notes |
|---|---|---|---|
| `scoringWeights.durableUuid` | number | `1000` | The deterministic UUID in the sync attachment matches — effectively conclusive. |
| `scoringWeights.issueRefExact` | number | `500` | The visible `[KEY-N]` reference token matches exactly. |
| `scoringWeights.titleExact` | number | `60` | Titles equal after normalization. |
| `scoringWeights.titleTokenOverlap` | number | `30` | Partial title similarity (token overlap). |
| `scoringWeights.featureNameMatch` | number | `20` | Same derived feature name. |
| `scoringWeights.filePathProximity` | number | `10` | Task file sits near where the issue's work lives. |
| `scoringWeights.samePhase` | number | `5` | Same phase label. |
| `scoringWeights.kindMatch` | number | `2` | Same task kind. |
| `confidenceFloors.medium` | number | `50` | Pair totals ≥ this band as **high**; below, low (selected pairs are ≥ `plausible`). |
| `confidenceFloors.plausible` | number | `18` | Usability floor — below this a pair never auto-matches (report-only). |
| `minimumMatchMargin` | number | `10` | A high match whose lead over the best rival is smaller is downgraded to **medium** (`ambiguous-margin`) unless it is a durable match. |

All weights must be ≥ 0; a bad group is refused with a complete problem
listing.

## Tracker (Linear API behavior)

| Key | Type | Intelligent default | Notes |
|---|---|---|---|
| `pageSize` | integer | `100` | Linear GraphQL pagination page size. |
| `maxRetries` | integer | `5` | Up to 5 *additional* attempts for retryable request classes (≤ 6 requests total; `never`-class requests get exactly 1). |
| `concurrency` | integer | `4` | In-flight tracker requests (semaphore bound on fan-out). |
| `personalKeyPrefix` | string | `"lin_api_"` | Recognized Linear personal-key prefix — diagnostics and output screening only; never a token. |
| `credentialEnvVarNames.token` | string | `"LINEAR_ACCESS_TOKEN"` | Env-var **name** holding the Linear API token. |
| `credentialEnvVarNames.apiKey` | string | `"LINEAR_API_KEY"` | Alternate credential env-var name. |
| `completedStateTypes` | string[] | `["completed"]` | Linear workflow-state types counted as done. |
| `ignoredStateTypes` | string[] | `["canceled", "duplicate"]` | Workflow-state types excluded from sync consideration. |

## Attachments & sync history

| Key | Type | Intelligent default | Notes |
|---|---|---|---|
| `attachmentUrlTemplate` | string | `"{baseHost}/{toolId}/{uuid}"` | URL recorded on each issue's sync attachment — exactly the address the history server serves. Placeholders: `{baseHost}`, `{toolId}`, `{uuid}`. |
| `continuationUrlTemplate` | string | `"{baseHost}/{toolId}/{uuid}/{page}"` | Continuation-page URLs (adds `{page}`). |
| `attachmentBaseHost` | string | `"http://localhost:8790"` | The web link base for every URL written into tracker content (035 amendment A-035-0). The default points at **this machine**: `task-linear-sync serve` binds port 8790 by default, so issue links resolve for anyone running the history server locally with zero configuration. For a shared/production history host, **set this** to that host — every link, plan/report URL, and the history router derive from it. Benign by construction: the default carries zero organization identifiers (release-scan guarantee) and stays fully overridable. |
| `metadataNamespaceKey` | string | `"__task-linear-sync"` | Team-metadata namespace key carrying durable sync state (toolId-derived; must avoid Linear reserved keys). |
| `syncAttachmentTitle` | string | `"task-linear-sync sync state"` | Attachment title (toolId-derived). |
| `syncAttachmentSubtitle` | string | *absent* | Optional attachment subtitle. |
| `syncAttachmentIconUrl` | string | *absent* | Optional attachment icon URL. |
| `historyLogMaxEntries` | integer | `50` | History rollover threshold in the sync-attachment metadata — newest entries survive. |
| `historyLogMaxBytes` | integer | *absent* | Optional byte-size rollover threshold in addition to the entry count. |

### Upgrading from the placeholder-domain default (feature 035)

Installs that synced **before** feature 035 wrote issue links and the page-0 identity
anchor under the former default host `https://sync.example.invalid`. After upgrading:

- **No duplicates.** Re-running `plan`/`sync` under the new default does not orphan
  already-tracked tasks and creates no replacement issues: pairing continues through
  the non-durable signals (exact title, container context), so every previously
  synced task keeps its issue.
- **History chains restart.** The first apply under the new base writes a fresh
  page-0 anchor at the new canonical URL; the old placeholder-domain attachment stays
  on the issue with its (always-dead) link and can be deleted manually in Linear.
- **Optional chain continuity.** To keep the durable anchor authoritative at the old
  address until you are ready to cut over, pin the legacy host in your config file —
  full durable pairing (renames and moves included) is retained while it is set:

  ```json
  { "attachmentBaseHost": "https://sync.example.invalid" }
  ```

  Remove the key (or set your real host) whenever you choose; the same
  no-duplicate/titled-pairing behavior applies at that step.

## Sync semantics

| Key | Type | Intelligent default | Notes |
|---|---|---|---|
| `confirmationKey` | string | `"SYNC"` | The exact `--confirm` value the apply gate requires. The merged value is compared dynamically — never a hard-coded constant. |
| `bootstrapConflictMap` | map | all three → `"overwrite-linear"` | First bulk apply: the file is the source of truth. Keys `linear-changed` / `spec-changed` / `both-changed`; values `overwrite-linear` \| `overwrite-spec` \| `report-only`. |
| `syncConflictMap` | map | `linear-changed → "overwrite-spec"`, `spec-changed → "overwrite-linear"`, `both-changed → "report-only"` | Day-to-day sync: each side wins its own edits; a two-sided conflict is **reported, never guessed**. |
| `descriptionNormalizationProfile` | string | `"standard"` | The configured alias of the built-in `"default"` normalizer (NFC, LF terminators, trailing-whitespace trim, blank-line collapse, one trailing newline). Programmatic `EngineOptions.normalizationProfiles` can register more; unknown names fail loudly. |
| `titleRules` | string[] | `[]` | No custom title derivation. Entries follow the `<guard> => <template>` grammar (conditions on `featureName`, `localId`, `phase`, `framework`, `kind`, `path`, `child`, `issueRef`); malformed rules fail with the offending index. |
| `titleStripPrefixes` | string[] | `[]` | Extra literal prefixes `cleanTitle()` strips from derived issue titles (beyond its built-in reference-token/local-id cleaning). |
| `issueTitlePreset` | string | `"feature-prefixed"` | The tracker-title presentation preset (026 amendment A-026-1). `"feature-prefixed"` (default): the derived title is presented on the tracker behind `<Feature_Name>: ` exactly once; `"plain"` reproduces the pre-026 release byte-for-byte (escape hatch — zero decoration, zero title churn). Any other value (wrong type, unknown string, `null`) is refused AT CONFIG LOAD with a named diagnostic identifying the key and the offending value (`IssueTitlePresetConfigError`, CLI exit 3) — before any task-file read, parse, or tracker call, never a silent fallback. One workspace-wide value per run; not routable per team or path; orthogonal to `titleRules`/`titleStripPrefixes` (026 contract issue-title-preset.md). |
| `headingTaskPolicy` | string | `"container"` | Heading treatment for adapters declaring `structuralHeadings: true` — built-in rows: kiro, open-spec (031 amendment A-031-3; see [framework naming conventions](framework-naming-conventions.md)). `"container"` (default): each task file yields a single rollup issue plus one group issue per section heading. `"structure"`: rollup only — section headings become `groupHeading` display metadata on the section's checkbox issues; nothing group-shaped reaches the tracker. Any other value — including `"legacy"`, `true`, or `null` — is refused AT CONFIG LOAD with `HeadingTaskPolicyConfigError` (CLI exit 3), never a silent fallback: there is **no legacy value and no migration flag**. For every other adapter the policy has no effect (0.13.x heading treatment unchanged). Switching the value converges like the preset flip: at most one reconciling update per affected task, then zero changes. |
| `containerIssuePolicy` | string | `"suppress"` | Tracker disposition for **container** entries (036 amendment A-036-1): the document-title heading draft (e.g. a spec-kit file's `# Tasks: …` header — tagged `documentHeader` under EVERY adapter), structural rollups, and id-LESS group headings. `"suppress"` (default): container cells NEVER receive tracker mutations — the plan marks them `suppressed-container` (zero creates/updates/state moves/line-ref render-backs, nothing journaled), and pre-existing container issues surface read-only as **cleanup candidates** in the report's `SuppressedContainers` ledger (the tool never closes/deletes them — cleanup is operator-driven). Work-bearing headings with task ids (`## 2.1: Create schema`) and every checkbox task are unaffected. `"issues"`: the escape hatch — the pre-036 behavior, byte-for-byte (containers become ordinary issues again). Any other value — including `"legacy"`, `"none"`, `true`, or `null` — is refused AT CONFIG LOAD with `ContainerIssuePolicyConfigError` (CLI exit 3); no per-team/per-path scoping and no third value. Governs the tracker only — extraction grouping stays `headingTaskPolicy`'s. |
| `archivedPlansPolicy` | string | `"include"` | Whether `spec-superpower` ARCHIVE-root plans (`docs/archive/plans/`, where the superpowers workflow MOVES completed plans — filename stem unchanged) participate in discovery (038 amendment A-038-0). `"include"` (default): archived plans are plans — each parses exactly like a live-root plan, and because identity derives from the filename stem, a live→archive MOVE updates the existing tracker rows (zero creates/deletes on that identity; if one stem is present in BOTH roots at once, the later paths qualify with ` (<claiming root>)` titles and distinct seed inputs, never a dropped document). `"exclude"`: archive-root claims are removed BEFORE any file read and declared as the counted `archivedPlanExclusions` report projection ("N archived plans excluded by archivedPlansPolicy", filenames listed — absent, never empty, when nothing was excluded). Governs ONLY the `spec-superpower` archive root; the live root and every other adapter are unaffected. Any other value — including `"legacy"`, `true`, or `null` — is refused AT CONFIG LOAD with `ArchivedPlansPolicyConfigError` (CLI exit 3); no migration flag, no third value. |

## Run state & rollback journal

| Key | Type | Intelligent default | Notes |
|---|---|---|---|
| `stateDirectory` | path | *absent* → platform placement | `<platform base>/<stateDirAppSegment>/<sha16(canonical repo root)>`; platform base = `$XDG_STATE_HOME` (or `~/.local/state`) on Linux, `~/Library/Application Support` on macOS, `%APPDATA%` on Windows. A configured path is used verbatim; one inside the repo tree **aborts** (`StatePlacementError`). Dirs `0700`, state files `0600`. |
| `auditManifestEnabled` | boolean | `true` | Every run journals an audit manifest — rollback works out of the box. |
| `auditManifestEncryptionEnabled` | boolean | `true` | Manifests are encrypted at rest by default. |
| `manifestExpiryDays` | integer | `30` | After 30 days a manifest is expired and `rollback` refuses to replay it. |
| `staleLockTakeoverSeconds` | integer | `60` | A run lock older than this (held by a dead pid) can be taken over. |
| `manifestKeyEnvVarName` | string | `"TASK_LINEAR_SYNC_MANIFEST_KEY"` | Env-var **name** holding the manifest encryption key (toolId-derived; the key itself is never configuration). |
| `manifestKeyId` | string | `"primary"` | Logical key id handed to the KeyProvider. |

## Git hooks & agent hooks

| Key | Type | Intelligent default | Notes |
|---|---|---|---|
| `managedGitHooks` | string[] | `["pre-push", "post-merge"]` | Hooks `install-hooks` splices its fail-open managed block into. Add `"post-commit"` for every-commit queueing; `[]` leaves hooks untouched. |
| `agentHooksDirectory` | path | *absent* → per-framework default | `install-agent-hook` destination: `.kiro/hooks/` for `kiro`, `.task-linear-sync/hooks/` for `generic`; when set, applies to all enabled adapters. |

## Worker (`worker` group)

| Key | Type | Intelligent default | Notes |
|---|---|---|---|
| `worker.claimTimeoutSeconds` | integer | `300` | A claimed job older than this can be reclaimed. |
| `worker.maxConcurrentRuns` | integer | `1` | One run at a time per repository — syncs never race each other. |

## Queue (`queue` group)

Additive group validated at queue-surface use time; unknown keys are refused
by name. Defaults favor a quiet, coalescing, fail-open background.

| Key | Type | Intelligent default | Bounds | Notes |
|---|---|---|---|---|
| `queue.workerDelaySeconds` | integer | `75` | 1..3600 | Resident-worker wait between drain passes. |
| `queue.lockTimeoutSeconds` | integer | `30` | 1..300 | How long a drain waits on the queue lock before stopping the cycle. |
| `queue.maxRetries` | integer | `5` | 1..100 | Per-job retry ceiling before the job is terminally failed (`RETRY_LIMIT`). |
| `queue.notificationsEnabled` | boolean | `true` | — | Run outcomes (completed/failed/terminal) are delivered to the notifier port on every drain. |
| `queue.autoAcceptLowConfidence` | boolean | `false` | — | Background runs **never** auto-accept low-confidence matches — the gate stays a human decision. |
| `queue.hookScriptPrefix` | string | *derived: `binName`* | non-empty | Command written into the managed hook block (`"task-linear-sync" enqueue …`). |
| `queue.hooksDirectory` | path | *absent* → the repository's own hooks dir | absolute path only | Override for worktrees / shared hooks dirs. |
| `queue.agentHooksDirectory` | path | *absent* → the framework's default dir | non-empty string | `install-agent-hook` destination override (relative to the repo root). |

## History-server web surface (`web` group)

Ranges are enforced when the surface is constructed (014 resource bounds);
every violation is listed at once.

| Key | Type | Intelligent default | Bounds | Notes |
|---|---|---|---|---|
| `web.accessControlMode` | enum | `"private"` | `private` \| `public` | Private by default: bearer-token auth required. |
| `web.realtimeSse` | boolean | `true` | — | SSE streaming routes on. |
| `web.pollIntervalSeconds` | integer | `15` | 1..3600 | HTML page auto-refresh interval. |
| `web.cacheTtlSeconds` | integer | `10` | 0..3600 | Display-cache TTL (`0` disables caching). |
| `web.authEnvVarName` | string | `"TASK_LINEAR_SYNC_WEB_TOKEN"` | non-empty | Env-var name holding the web bearer token (toolId-derived). |
| `web.maxCacheEntries` | integer | `500` | 1..100000 | Display-cache LRU capacity. |
| `web.maxConcurrentWalks` | integer | `8` | 1..64 | Concurrent history chain-walks. |
| `web.maxConcurrentSseStreams` | integer | `16` | 1..1000 | Concurrent SSE streams. |
| `web.secureCookies` | boolean | `false` | — | `Secure` session cookie — an explicit TLS-front-door opt-in (safe default for loopback). |

## MCP surface (`mcp` group)

The file group accepts the extended launch keys below plus the frozen schema
keys `mutatingToolsEnabled` (alias of `enabled`), `transport`, and
`authEnvVarName` (alias of `tokenEnvVarName`).

| Key | Type | Intelligent default | Bounds | Notes |
|---|---|---|---|---|
| `mcp.enabled` | boolean | `false` | — | Gated mutating tools (`task_sync_apply`) ship **disabled**; the engine's plan-review-confirm gates stay mandatory even when enabled. |
| `mcp.transport` | enum | `"stdio"` | `stdio` \| `http` | stdio is the safe local default; http needs the bearer token. |
| `mcp.host` | string | `"127.0.0.1"` | non-empty | Bind host (http transport only) — loopback by default. |
| `mcp.port` | integer | `0` (ephemeral) | 0..65535 | The bound port is announced once to stderr at listen. |
| `mcp.tokenEnvVarName` | string | `"TASK_LINEAR_SYNC_MCP_TOKEN"` | upper-snake name | Env-var name holding the http bearer token (toolId-derived). |
| `mcp.planReferenceTtlSeconds` | integer | `3600` | 60..86400 | Session lifetime of a `task_sync_plan` reference. |
| `mcp.planReferenceMaxEntries` | integer | `1000` | 1..100000 | Plan-reference store capacity. |

## Credential & token environment variables (names are config, values never)

| Purpose | Key holding the name | Default env-var name |
|---|---|---|
| Linear API token | `credentialEnvVarNames.token` | `LINEAR_ACCESS_TOKEN` |
| Linear API key (alternate) | `credentialEnvVarNames.apiKey` | `LINEAR_API_KEY` |
| History-server bearer token | `web.authEnvVarName` | `TASK_LINEAR_SYNC_WEB_TOKEN` |
| MCP HTTP bearer token | `mcp.authEnvVarName` | `TASK_LINEAR_SYNC_MCP_TOKEN` |
| Audit-manifest encryption key | `manifestKeyEnvVarName` | `TASK_LINEAR_SYNC_MANIFEST_KEY` |

The three tool-owned names re-derive from `toolId` automatically.

## Keys that default to *absent*

`stateDirectory`, `agentHooksDirectory`, `queue.hooksDirectory`,
`queue.agentHooksDirectory`, `syncAttachmentSubtitle`,
`syncAttachmentIconUrl`, `historyLogMaxBytes` — and the four routing
identities, whose empty values fail validation. Absent means "platform-
computed", "adapter-supplied", or "feature not configured", never a silent
guess. The per-team `workflowStates.lanes` map is **no longer**
absent-by-default (feature 024): an absent map resolves to the full built-in
lane table; `lanes: null` is the explicit lane-mapping disable, and —
explicitly — `"lanes": {}` is NOT the null, it deep-merges into all-defaults
(research R3). The adapter row's `statusEventFileName` member (023) remains
absent-by-default: the status-event file name ships only on the built-in
`spec-kitty` row (re-pointable through the programmatic
`overrides.adapters["spec-kitty"]` lane — no config-file key).

`maxTaskIssueDepth` is deliberately **not** in this list: like the 014
resource bounds, it ships a built-in default (`1`) rather than defaulting to
absent — see the Grammar table.

## See also

- [Configuration model & precedence](./configuration.md) — merge semantics,
  failure categories, state-dir placement
- `specs/002-core-domain-contracts/data-model.md` §17 — grouped data-model view
- `specs/requirements.md` R17 — the normative default list this catalogue
  implements
- `src/config/defaults.ts` — the shipped defaults (release-scan target: zero
  real organization identifiers, tokens, or UUID values)
