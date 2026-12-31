# Phase 1 Data Model: Localhost Web Links and One-Command Local History Server

Feature 035. Entities from spec §Key Entities, refined with research decisions R1–R6.

## 1. `DEFAULT_SERVE_PORT` (constant) + new default link base

| Item | Value |
|---|---|
| Constant | `DEFAULT_SERVE_PORT = 8790` (single source, exported from the config layer) |
| New default | `builtInDefaults.attachmentBaseHost = "http://localhost:${DEFAULT_SERVE_PORT}"` |
| Legacy value (frozen for fixtures/guidance) | `"https://sync.example.invalid"` (harness pin, research R7) |

Validation (unchanged `src/urls` rules): non-empty, no whitespace, no query/fragment.
The new default satisfies them; `http` scheme is accepted by the existing builders.

Override precedence unchanged: built-in default → config file → programmatic
overrides (deep merge). FR-002 is satisfied by construction — no merge change.

## 2. `ServeSettings` (resolved per run)

| Field | Type | Source | Default | Validation |
|---|---|---|---|---|
| `port` | integer | `--port` flag → default | `DEFAULT_SERVE_PORT` | integer `0..65535`; else usage error (exit 2). `0` = ephemeral (bind port announced after listen) |
| `host` | string | `--host` flag → default | `127.0.0.1` | one of `127.0.0.1`, `localhost`, `::1`; else usage error listing allowed values (research R3) |
| `config` | `ResolvedConfig` | normal CLI config load | — | workspace identity validation as every other command |

Pure resolver `resolveServeSettings(invocation, defaults)`; all flag problems listed
complete-style (one line each) before any bind attempt.

## 3. `ServeAnnouncement` (stdout lines, screened via `Run.out`)

1. `history: serving at http://localhost:<effectivePort>` — display host is
   `localhost` when the bound host is loopback-default; a non-default bind host is
   shown verbatim.
2. Conditional warning (research R4):
   `history: warning — configured link base <attachmentBaseHost> does not resolve to this instance (<servedBase>); links written under the current configuration will not open here`.
   Emitted iff NOT aligned, where **aligned** ⇔ bound port === port in configured
   `attachmentBaseHost` AND both hosts are in the loopback equivalence class
   `{localhost, 127.0.0.1, ::1}` (or the base host string equals the bind host).
   `--port 0` is never aligned (port unknown at plan time → always warns).
3. On interrupt: `history: stopped`.

`isAlignedLinkBase(configuredBase, boundHost, boundPort): boolean` is a pure function
(unit-testable in isolation).

## 4. Serve runner state machine (`serve-runner.ts`)

```text
idle ──start(port,host)──▶ listening        (app.listen resolved; announcement printed)
listening ──bind error──▶ failed             (EADDRINUSE etc. → wrapped abort, exit 5)
listening ──SIGINT/SIGTERM──▶ closing ──▶ stopped   (close() awaited, exit 0)
idle ──construction error──▶ failed          (HistoryServerConfigError, exit 3, nothing bound)
```

Signal handling behind an injectable seam (`onSignal(handlers): () => void`,
worker.ts precedent); production = `process` SIGINT/SIGTERM, tests = scripted.

## 5. CLI surface deltas (`commands.ts` / `index.ts` / `exit-codes.ts`)

- `COMMAND_NAMES += "serve"` (14th, additive registration; frozen twelve unchanged).
- Spec: summary `serve the read-only sync-history web page locally (read-only)`;
  positional `[repo]` 0–1; flags `port`/`host` (value) + globals;
  `rejectsApplyFlags: true`.
- `READ_ONLY_LANES.serve = []` — guarded port/state, zero writes; help surface lists
  the command.
- Exit mapping additions (research R6, name-recognition pattern):
  | Failure | Error | Exit |
  |---|---|---|
  | bad flag value / non-loopback host | parse usage error | 2 |
  | missing web token, invalid `web.*` settings, unusable URL scheme | `HistoryServerConfigError` | 3 |
  | config/identity load failure | existing `ConfigFileError`/`MissingIdentityError` | 3 |
  | bind failure (port in use) | `RunAbortedError`-class abort w/ actionable message | 5 |
  | clean interrupt | normal return | 0 |

## 6. Migration entity (docs only, research R8)

**LegacyLinkMigration** note, published in `configuration-reference.md` /
`history-server.md`: (a) matching after upgrade is host-independent (issue-listing
anchors) — no duplicate issues; (b) history chains restart at the new canonical
URL; optional chain continuity = temporarily pin the legacy host; (c) stale
placeholder-domain attachments are operator-deletable in Linear. No new persisted
data, no engine state.

## 7. Test-visible entities (Principle VI mapping)

| Artifact | Locks |
|---|---|
| unit: `builtInDefaults.attachmentBaseHost` value; `resolveServeSettings`; `isAlignedLinkBase` | FR-001, FR-004, FR-005 |
| contract: serve grammar conformance (registry/help/parser), frozen-command-surface scan | FR-003, R2/R3 |
| contract: defaults scan of packed config defaults with new value | FR-009 |
| integration: default-config plan renders localhost links; harness golden pin | FR-002, R7 |
| integration: serve over injected context + fake port — announce, warn, serve page, close | FR-005, FR-007, FR-008 |
| e2e CLI: token-missing (exit 3, name-only), port-in-use (exit 5), Ctrl+C (exit 0), link fetched from started server resolves | US1, US2, FR-006 |

## Relationships

`DEFAULT_SERVE_PORT` → feeds both §1 (default link base string) and §2 (serve default
port) — the FR-004 match-by-construction guarantee. `ServeSettings` + `Run.config` →
`ServeAnnouncement` via §3. `serve` handler → §4 runner → frozen `SyncHistoryServerApp`
(unchanged). Migration entity references §1's legacy constant retained by the harness.
