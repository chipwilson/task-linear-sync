# Phase 0 Research: Localhost Web Links and One-Command Local History Server

Feature 035. All spec unknowns resolved here; no NEEDS CLARIFICATION remains.

## R1 — New default link base: `http://localhost:8790`

- **Decision**: `builtInDefaults.attachmentBaseHost` changes from
  `"https://sync.example.invalid"` to `"http://localhost:8790"`. A single shared
  constant (`DEFAULT_SERVE_PORT = 8790`) feeds both the default link base string and
  the `serve` command's default bind port.
- **Rationale**: `8790` is the port already used in the history-server usage example
  (`docs/history-server.md`), so docs and behavior converge. `localhost` + `http` is
  exactly the "works if the web server runs on this machine" target (spec FR-001,
  SC-001). The URL-scheme builders (`src/urls/attachment-url.ts`) validate only
  whitespace/query/fragment — an `http://host:port` base is accepted unchanged;
  history routing re-anchors the request path under the configured base and ignores
  the `Host` header (`src/history-server/routes.ts`), so a server bound on
  `127.0.0.1` serves links written as `localhost`.
- **Alternatives considered**:
  - Keep the placeholder domain, require opt-in config — rejected: that is today's
    dead-link behavior the feature exists to remove.
  - Ephemeral default port (0) — rejected: links in issues must be stable and
    writable before the server ever runs; an unknown port can never be embedded.
  - `http://127.0.0.1:8790` as the default link text — rejected for links: browsers
    and Linear render `localhost` more legibly and IPv6-only dev machines resolve
    `localhost` to `::1`; the bind default remains `127.0.0.1` (R3).
- **Scan posture (FR-009)**: `localhost` is a reserved generic name — the release
  defaults scan (`scripts/lib/secret-scan.mjs`: token values, PEM, credential
  headers, fictional-org names, emails, UUIDs, hex digests) has no pattern that
  matches it; a contract test locks the new default passing the scan.

## R2 — `serve` registration as the fourteenth additive command

- **Decision**: register `serve` in `COMMAND_NAMES`/`COMMAND_REGISTRY`
  (`src/cli/commands.ts`) following the feature-029 `intent-release` precedent — the
  frozen twelve stay unchanged in name and order; the frozen "twelve commands" usage
  strings are left verbatim. Flags: `--port <n>` (0–65535, default
  `DEFAULT_SERVE_PORT`), `--host <iface>` (allowlist R3), plus the global `--config`
  and `--version`. Positional: `[repo]` 0–1. `rejectsApplyFlags: true` — the serve
  lane rejects the apply vocabulary at parse time like `plan`/`check`. Handler added
  to `HANDLERS`; `READ_ONLY_LANES.serve = []` (zero state writes; guarded
  `Linear_Port`).
- **Rationale**: the command table, parser, help surface, and read-only guard are the
  established single registration seam (contracts/command-surface.md §1–§2;
  data-model §5 lane posture). Serve is strictly additive (constitution V).
- **Alternatives considered**:
  - Separate bin (like an imagined `task-linear-sync-serve`) — rejected: violates the
    one-bin convention and duplicates context wiring.
  - Reusing `worker` with a flag — rejected: different surface, different lifecycle;
    mixing lanes would blur the read-only guard story.

## R3 — Loopback-only bind; default `127.0.0.1`

- **Decision**: `--host` accepts only loopback interfaces: `127.0.0.1` (default),
  `localhost`, `::1`. Anything else is a usage error (exit 2) listing the allowed
  values — the MCP HTTP transport's loopback-only posture (`docs/agent-tools.md`:
  "loopback only (`127.0.0.1` / `::1`); anything else is a configuration error").
- **Rationale**: the history pages expose repository/task metadata to any machine
  that can reach the port; exposing beyond the local machine is explicitly out of
  scope (spec Assumptions) and teams needing shared access front the embeddable
  handler themselves. Keeping the allowlist at parse time makes the safe posture
  structurally impossible to bypass from the CLI.
- **Alternatives considered**: any-host flag defaulting to loopback — rejected for
  this feature (scope boundary; a future feature can amend the contract); bind on
  `0.0.0.0` with firewall warnings — rejected for the same reason.

## R4 — Link-base/serve-address alignment and the divergence warning

- **Decision**: the serve announcement prints `history: serving at
  http://localhost:<boundPort>` (display host `localhost`; bound host printed only
  when it is not the default). When the configured `attachmentBaseHost` and the
  effective serve address disagree, a second line warns that links produced under the
  current configuration will not resolve to this instance, naming both addresses.
  Alignment compares **port equality** plus **loopback-group membership**:
  `{localhost, 127.0.0.1, ::1}` are one equivalence class (a `localhost:8790` link
  served by a `127.0.0.1:8790` bind produces NO warning); any non-loopback or
  different-port base produces the warning. `--port 0` (ephemeral) always warns.
- **Rationale**: spec FR-005 and edge case "Serve port differs from the link base
  port". The equivalence class avoids a false alarm in the default happy path while
  catching every case where links genuinely dead-end. Announcing the clickable URL
  makes SC-002 ("one command, then click") work without opening the docs.
- **Alternatives considered**: fail startup on mismatch — rejected: serve is still
  useful for `/history/<taskUuid>` path form and JSON APIs, and teams with a custom
  base may still serve locally deliberately; silent serve — rejected by FR-005.

## R5 — Lifecycle: signal seam over the existing `listen()` convenience

- **Decision**: a new thin runner in `src/history-server/serve-runner.ts` composes
  `createSyncHistoryServer(...).listen(port, host)` and an **injectable signal
  source** (`onSignal(handlers): () => void`, production default = `process`
  SIGINT/SIGTERM — the exact seam precedent of `src/queue/worker.ts`). The CLI
  handler (`src/cli/commands/serve.ts`) constructs the app from `Run.config`,
  `Run.port` (already read-only-guarded), and `CliContext.env` — never touching
  `process` itself (context seam, research 009-R1). On signal: `close()` the listener,
  print `history: stopped`, exit 0.
- **Rationale**: constitution V (reuse the 011 component verbatim — routes, auth,
  cache, SSE, screening unchanged) and Principle VI (hermetic tests: tests inject a
  fake signal source and port 0, no process signals, no fixed ports).
- **Alternatives considered**: `await new Promise(() => {})` + handler-exit hack —
  rejected: no clean close, unclosed keep-alive sockets; the worker already proves the
  signal-seam pattern; putting the loop inside the CLI handler — rejected: the
  listen/announce/wait/close sequence wants its own unit-testable unit.

## R6 — Error mapping without amending the frozen exit-code table

- **Decision**: extend `exitCodeForError`'s named-error recognition with
  `HistoryServerConfigError` → `CONFIGURATION_ERROR` (3) — the established pattern
  for named config refusals (`TrackerConfigError`, `LaneMapError`, 020/024/026/031
  precedents). A listener `EADDRINUSE` (and other bind failures) is wrapped as
  `RunAbortedError`-class abort with an actionable message
  (`history: cannot bind 127.0.0.1:8790 — port already in use; choose another with
  --port`), exiting 5 (`RUN_ABORTED`). Bad `--port` values / non-loopback `--host`
  are parse-time usage errors (2). No new `ExitCode` values.
- **Rationale**: the frozen 009 table plus the single 025 additive row stays intact
  (no contract amendment, no docs table rewrite); every spec FR-006 failure mode
  lands in an existing, documented bucket: missing token → 3 (message names the
  env-var NAME only, already produced by `createSyncHistoryServer`), invalid web
  settings → 3, port in use → 5 with the corrective step.
- **Alternatives considered**: new `EXIT_BIND_FAILURE` — rejected: 029/032 precedent
  shows additive command behavior needs no new code; mapping bind failure to 3 —
  rejected: it is not a configuration-shape error and 5's "run aborted" reads truer.

## R7 — Fixture/golden stability: pin the legacy host in the engine harness

- **Decision**: `tests/helpers/engine-harness.ts` resolves each world's config with
  an explicit `attachmentBaseHost` default of the legacy
  `"https://sync.example.invalid"` applied in the harness override bag (worlds may
  still override per-world). `tests/helpers/history-harness.ts` keeps following
  `builtInDefaults` (it builds URLs dynamically — the new value flows through with
  zero edits). New tests lock the shipped default itself: a unit assertion on
  `builtInDefaults.attachmentBaseHost === "http://localhost:8790"`, a
  default-config link-rendering integration test (plan artifacts/attachment drafts
  carry the localhost base), and a contract test running the new default through the
  release defaults scanner.
- **Rationale**: ~30 fixture worlds seed attachment URLs with the old host
  (`tests/fixtures/engine/worlds/*/world.json`) and goldens are byte-compared
  (Principle IV). Pinning in the harness keeps every historical golden byte-identical
  (they are historical tracker states — the host is part of their recorded reality)
  and avoids a large, risk-laden fixture rewrite that would add zero behavioral
  coverage.
- **Alternatives considered**: regenerate all fixture worlds under the new default —
  rejected: churns ~30 files + goldens, obscures review, weakens the
  "historical world" semantics; per-world config in every world.json — rejected:
  repetitive; one harness-level pin is the single source.

## R8 — Upgrade behavior for installs with placeholder-domain links

- **Decision**: no engine change. Plan-time durable-identity matching fetches each
  in-scope issue's **own attachment list** and reads the namespaced anchor
  (`src/engine/build.ts` stage-3 → `projectCandidates`), which is host-independent —
  upgraded installs keep matching existing issues and create no duplicates
  (spec SC-005). What DOES change after upgrade: the canonical page-0 attachment is
  addressed by URL, so the first apply under the new default writes a fresh
  page-0/history chain at the new canonical URL while the old placeholder-domain
  attachment stays on the issue with its dead link. Migration guidance
  (docs/`configuration-reference.md` + a `history-server.md` note, FR-010) states:
  (1) re-sync normally — matching is unaffected, (2) the previous history chain
  restarts under the new address; to preserve chain continuity until old links are
  retired, pin the legacy host in config and switch later, (3) stale placeholder
  attachments can be removed manually in Linear.
  **Implementation correction (T020, verified in
  `tests/integration/engine-upgrade-link-base.test.ts`)**: the anchor READ is
  per-issue but `projectCandidates` qualifies attachments through
  `parseAttachmentUrl`, so a legacy-host anchor is NOT durable-eligible under the new
  default. Pairing nonetheless survives via the non-durable signals (exact title,
  container context — high confidence, zero creates, zero orphans; SC-005 holds), so
  guidance (1) stands for same-title installs; renamed/moved tasks would lose the
  durable signal, which is exactly why the pin-the-legacy-host posture in (2) is
  documented; pinning restores full durable pairing verbatim.
- **Rationale**: matches the spec Assumption that full retroactive rewriting of
  tracker content is out of scope, while satisfying SC-005 through the signals-based
  pairing path (durable where the URL still qualifies) — verified in code, not assumed.
- **Alternatives considered**: engine-side "legacy anchor scan" reading attachments at
  former default URLs — rejected: invents a URL-history concept in the engine for a
  pre-1.0 default change, violating YAGNI and Principle IV determinism (which past
  hosts to remember?); automatic deletion of stale attachments — rejected: violates
  the minimal-write posture and Safety First.

## R9 — Documentation set (documentation duty, same change)

- **Decision**: update, in the implementation change: `docs/cli.md` (serve command
  section, synopsis, "one bin, … commands" count text),
  `docs/configuration-reference.md` (`attachmentBaseHost` default column + pairing
  with `serve` + migration note R8), `docs/configuration.md` (default value mention;
  the example config keeps a custom-host illustration so the override story stays
  visible), `docs/history-server.md` (new "Run it locally" section: `task-linear-sync
  serve` replaces the hand-written embed snippet as the fast path; embedding stays
  documented), `README.md` quickstart if it references the placeholder default.
- **Rationale**: constitution documentation duty — docs land with the behavior change;
  placeholder identifiers only.
- **Alternatives considered**: docs follow-up PR — rejected: documentation duty
  forbids it.
