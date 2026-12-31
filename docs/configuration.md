# Configuration model

`loadConfig()` resolves the complete configuration in a fixed precedence order
(constitution III):

```
built-in defaults  →  JSON config file  →  programmatic overrides
```

Per-key truth — every key's default, bounds, and refusal point — lives in
[configuration-reference.md](./configuration-reference.md); `maxTaskIssueDepth`, for
instance, is refused at the parsing entry (`TaskDepthConfigError`), never inside
`loadConfig()`, which stays merge-only.

- **Objects merge recursively**; keys absent from higher layers are retained.
- **Arrays and scalars replace wholesale** — never concatenated or element-merged.
- `null` is a value (it replaces); `undefined` means "absent" (ignored).
- Output is `ResolvedConfig`: complete and post-defaults, with a deep-partial twin
  (`ConfigOverrides`) as input. `canonicalizeConfig()` serializes it deterministically
  (sorted keys) so identical inputs are byte-identical across runs (SC-001).

## Failure categories (config file)

Exactly three categories abort loading, always naming **file path + category**, and **no
partial configuration from that file is ever applied** (FR-006, SC-002):

| Category | Condition |
| --- | --- |
| `missing` | path is set but does not resolve to a file |
| `unreadable` | stat succeeds but reading throws |
| `invalid-json` | read succeeds but parsing fails or the root is not an object |

## Consumer-required workspace identities (no defaults — ever)

Identity values intentionally have **no defaults** (constitution III).
`validateWorkspaceIdentity()` runs once over the fully merged config and throws
`MissingIdentityError` naming **every** missing/empty value simultaneously (SC-002) —
empty strings and empty arrays count as absent:

- `teams` — ≥ 1 team key; per team: ≥ 1 project identity (`teams[<key>].projects`)
- Workflow states **default on** (feature 024): an unconfigured team resolves to
  Linear's default states (`Backlog`/`Todo`/`In Progress`/`Done`) through the
  built-in lane table — see [configuration-reference.md](configuration-reference.md);
  explicit `teams[<key>].workflowStates` entries override lane by lane. An
  explicit mapping disable (`stateMappingEnabled: false` at the root, or
  `teams[<key>].workflowStates.mappingEnabled: false` per team) restores the
  pre-024 posture — and with it the classic identity floor: under a disable,
  each team needs ≥ 1 workflow-state identity
  (`teams[<key>].workflowStates`: backlog/todo/inProgress/done)
- `projectByPath[n].teamKey` and `projectByPath[n].project` — both required per entry
  (project-only shapes are unsupported)
- `defaultTeamKey`, `defaultProject` — non-empty

Example file (`task-linear-sync.json`) using placeholder identifiers only
(`attachmentBaseHost` shown as a shared-host override — omit it to use the built-in
`http://localhost:8790` default, which resolves for anyone running
`task-linear-sync serve` locally):

```json
{
  "attachmentBaseHost": "https://history.example.invalid",
  "teams": {
    "acme": {
      "projects": ["proj-alpha"],
      "workflowStates": { "backlog": "Backlog", "done": "Done", "completedTypes": ["completed"], "ignoredTypes": ["canceled", "duplicate"] }
    }
  },
  "projectByPath": [{ "prefix": "specs/", "teamKey": "acme", "project": "proj-alpha" }],
  "defaultTeamKey": "acme",
  "defaultProject": "proj-alpha"
}
```

## Credentials are never configuration

Only environment-variable **names** are configuration
(`credentialEnvVarNames.token` = `LINEAR_ACCESS_TOKEN`, `…apiKey` = `LINEAR_API_KEY`);
values are read at use time by later features and never enter `ResolvedConfig`.
A release-scan contract test (`tests/contract/defaults-scan.test.ts`) proves the shipped
defaults carry no token-shaped, UUID-shaped, email, or non-`example.invalid` host values.

## toolId derivations (001 R17.9)

Setting `toolId` re-derives every dependent default — each value independently
overridable (an explicit `metadataNamespaceKey`, for instance, always wins):

| Derived key | Formula |
| --- | --- |
| `envVarPrefix` | upper-snake-case `toolId` |
| `binName`, `stateDirAppSegment` | `toolId` |
| `configFileName` | `<toolId>.json` |
| `metadataNamespaceKey` | `__<toolId>` (avoids Linear reserved keys) |
| `syncAttachmentTitle` | `<toolId> sync state` |
| `manifestKeyEnvVarName` | `<PREFIX>_MANIFEST_KEY` |
| `web.authEnvVarName` / `mcp.authEnvVarName` | `<PREFIX>_WEB_TOKEN` / `<PREFIX>_MCP_TOKEN` |

## Per-adapter discovery overrides (programmatic layer)

The highest discovery layer (`DiscoveryOverrides.adapters.<id>`) overrides one built-in
row without touching the config file. Arrays and scalars **replace wholesale** (002 merge
semantics) — a programmatic `taskFilePatterns` is the complete new list, never a union:

```ts
import { discoverTaskFiles } from "task-linear-sync/discovery";

await discoverTaskFiles({
  repositoryRoot: repo,
  config,
  overrides: {
    adapters: {
      "spec-superpower": {
        // move the plans root (detection.pathPrefixes defaults to baseDirectories),
        baseDirectories: ["plans/superpowers/"],
        detection: { pathPrefixes: ["plans/superpowers/"] },
        // or widen the filename convention from dated plans to every plan file
        // (array replace: the dated basename glob no longer applies):
        taskFilePatterns: ["*.md"],
      },
    },
  },
});
```

With `taskFilePatterns: ["*.md"]` the plans-root gate stays — files above
`baseDirectories` remain unclaimed (feature 018, research R8). By default the row binds
TWO roots — the live `docs/superpowers/plans/` and the archive `docs/archive/plans/`
(feature 038): completed plans moved to the archive keep syncing with unchanged identity,
and `archivedPlansPolicy: "exclude"` opts out with a counted, declared
`archivedPlanExclusions` report observation instead of a silent zero. Replacing
`baseDirectories` overrides decide for themselves whether an archive root exists. Precedence and
selection overrides (`overrides.precedence`, `overrides.selection`) short-circuit
detection entirely; see [framework-adapters.md](./framework-adapters.md).

## State directory placement

Unless `stateDirectory` is configured (used verbatim after canonicalization), the default
is `<platform-base>/<stateDirAppSegment>/<sha16(canonical repo root)>` — platform base =
`$XDG_STATE_HOME` or `~/.local/state` (Linux), `~/Library/Application Support` (macOS),
`%APPDATA%` (Windows). A resolved path inside or equal to the repository root **aborts**
with `StatePlacementError`; there is no in-tree fallback (SC-003). Directories are created
`0700`, every state file written via temp-file + rename at `0600`.

Full per-key catalogue with every intelligent default:
[configuration-reference.md](./configuration-reference.md); grouped data-model
view: `specs/002-core-domain-contracts/data-model.md` §17; defaults source:
`src/config/defaults.ts` (release-scan target).

## `statusMapping` — the six-class status mapping (034)

Every SDD framework's status vocabulary maps onto the team's real Linear workflow
through ONE per-team surface, `teams[<key>].statusMapping` (`StatusMappingConfig`,
amendment **A-034-0**). It decides ONLY tracker state — never titles, never
descriptions, never document tasks (the 023 lane-event log stays the sole authority
there).

```jsonc
"teams": {
  "ACME": {
    "projects": ["proj-a"],
    "workflowStates": { "backlog": "Icebox", "done": "Shipped", "lanes": null },
    "statusMapping": {
      "states": {                       // class → workflow-state NAME (034 FR-019)
        "review": "QA Cave",            //   unlisted classes keep their defaults
        "canceled": null                //   explicit null = class deliberately unmapped
      },
      "words": {                        // NORMALIZED status value → target (FR-020)
        "under review": "review",       //   a class key: routes through states[class]
        "deployed": "Shipped",          //   a bare state name: direct target, no class
        "wip": null                     //   explicit null: SHADOW the default wordlist
      }                                 //   entry out — value falls through, marked
    }
  }
}
```

- **Six classes** — `started`, `review`, `todo`, `backlog`, `done`, `canceled` — each
  resolving to a workflow-state NAME. Resolution order per class: `statusMapping.states
  [class]` override → the team's EXISTING aligned identity (`done`/`started`/`todo`/
  `backlog` come from `workflowStates.done/inProgress/todo/backlog`, always materialized
  from platform defaults when unset) → the platform defaults `review → "In Review"` /
  `canceled → "Canceled"`. Every resolved NAME is validated against the LIVE team
  workflow at plan time: unresolvable ⇒ per-cell `validation:completion-state` conflict,
  never a silent fallback (FR-022).
- **Vocabulary** — the recognized `- Status:` value (post-normalization) first meets the
  team's `words`, then the built-in default wordlist. A user entry SHADOWS the default
  wordlist for the same normalized value; a `null` value SHADOWS it into nothing — the
  value then behaves as unrecognized. A miss in BOTH vocabularies applies no status
  override: the content mechanisms (marker/criteria/checkbox) decide and the cell is
  marked `status-line-unrecognized` (FR-017) — an explicit `null` never means "done".
- **Defaults and deep merge** — the section is entirely optional: ABSENT ⇒ platform
  defaults; PARTIAL ⇒ only the listed entries override (per class key and per word
  entry, FR-019). The loader never materializes defaults here, so untouched teams stay
  byte-stable (SC-005). `words` keys are normalized at load (`normalizeStatusMappingWords`)
  and a key that normalizes into a COLLISION with another key is a load-time refusal,
  never a silent merge.
- **Per-team scoping and gating** — the mapping is read ONLY through the team the task
  routes to (the same task under two teams resolves twice, FR-021). The global
  `stateMappingEnabled: false` or a per-team `workflowStates.mappingEnabled: false`
  disables ALL of it: zero state mutations across every class (creates stay in the
  legacy posture, updates never carry `stateTypeId`), while title/description channels
  keep syncing — the cells carry `state-mapping-disabled` so the report says why
  (FR-023).
