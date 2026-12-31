# Contract: `serve` Command (feature 035)

Additive registration on the frozen operator command surface (029 `intent-release`
precedent; contracts/command-surface.md §1–§2 remain authoritative for everything
unchanged here).

## §1 Grammar

```text
task-linear-sync serve [repo] [--config <path>] [--port <n>] [--host <iface>]
```

- `[repo]` — repository root, 0–1 positional (default `cwd`), as the repo-root
  commands.
- `--port <n>` — integer `0..65535`; default `DEFAULT_SERVE_PORT` (8790). `0` binds
  an ephemeral port (announced after listen; always triggers the §3 warning).
- `--host <iface>` — allowlist `127.0.0.1` (default), `localhost`, `::1`.
  Loopback-only: any other value is a parse-time usage error (exit 2) listing the
  allowed values.
- Unknown flags, arity violations, and any apply-vocabulary flag
  (`--plan/--apply/--confirm/--accept-low-confidence`) fail at parse time, exit 2 —
  serve is a read-only lane like `plan`/`check`.
- Registration adds the name after the frozen twelve-command set in name/order
  stability; the frozen usage strings are not re-edited.

## §2 Behavior

1. Config loads exactly like every other command (`--config` else
   `<repo>/<toolId>.json`; workspace identity validated; exit 3 on failure).
2. The command constructs the frozen feature-011 app
   (`createSyncHistoryServer` with the run's guarded read-only `Linear_Port`, the
   merged config, and the injected env view) and binds `host:port` via the existing
   `listen()` convenience. No new HTTP, auth, routing, cache, SSE, or screening
   path may be introduced (constitution V; FR-008).
3. Read-only posture: zero tracker mutations, zero repository writes
   (`READ_ONLY_LANES.serve = []`); every printed line passes the screener; every
   served page already passes the component's response screening.
4. The process runs until SIGINT/SIGTERM, then closes the listener and exits 0
   (`history: stopped`). Signal handling is injectable (worker.ts seam) so tests
   never send process signals.

## §3 Output (stdout, screened)

- `history: serving at http://localhost:<boundPort>` on success (loopback-default
  bind shows `localhost`; a non-default bind host prints verbatim).
- Divergence warning when NOT aligned: bound port differs from the port embedded in
  the configured `attachmentBaseHost`, or the configured base host is not in the
  loopback class `{localhost, 127.0.0.1, ::1}` (or equal to the bind host). The
  warning names both the served base and the configured base. The default
  configuration (`http://localhost:8790` default, `127.0.0.1:8790` bind) is aligned
  — no warning on the happy path.

## §4 Exit codes (no new values; frozen table intact)

| Situation | Diagnostic | Exit |
|---|---|---|
| flag value / host-allowlist / arity / apply-flag violations | parse failure naming the offending token | 2 |
| missing web token, invalid `web.*` settings, unusable URL scheme, config/identity failure | component/config error; names env-var NAME only, never a value | 3 |
| bind failure (e.g. port in use) | `history: cannot bind <host>:<port> — port already in use; choose another with --port` | 5 |
| clean interrupt | `history: stopped` | 0 |

## §5 Conformance locks

- Registry/help/parser conformance test over the §1 grammar (contract).
- e2e over injected `CliContext` (fake `Linear_Port`, scripted signals, ephemeral
  ports): happy announce + fetch a served page; token-missing exit 3 name-only
  message; port-in-use exit 5; interrupt exit 0 with the listener released.
- No test may contact a real tracker or bind a fixed production-adjacent port.
