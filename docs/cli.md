# Operator CLI (`task-linear-sync`)

The operator command surface (feature [009](../specs/009-operator-cli-plan-report/spec.md)).
One bin, twelve commands, every sync behavior routed through the single engine
(`task-linear-sync/engine`); the same logic is importable as
`runCli(argv, context)` from `task-linear-sync/cli`.

Sources of truth: [contracts/command-surface.md](../specs/009-operator-cli-plan-report/contracts/command-surface.md)
(grammar, exit map, `check` contract, output posture) and
[contracts/queue-surface.md](../specs/009-operator-cli-plan-report/contracts/queue-surface.md)
(the queue seam). This document mirrors them for operators; the contracts win on conflict.

## Global grammar

```
task-linear-sync <command> [repo] [flags]
```

- `[repo]` — repository root (default: current directory). For `rollback`, when a second
  positional is present the first positional is the repository root.
- `--config <path>` — configuration file (default: `<repo>/<toolId>.json`).
- `--version` — print `task-linear-sync <version>` (the package version, the one
  version source) and exit 0; given alone it is the only action (no config load, no
  engine), and alongside a command it prints first and the command then proceeds.
- Unknown flags, unknown commands, and arity violations fail with exit 2 naming the
  offending token. `--help` prints the synopsis.

## Commands

### `inventory` — read-only spec inventory

```
task-linear-sync inventory [repo] [--config <path>]
task-linear-sync inventory ~/repos/my-project
```

Discovery + parse only: one sorted line per task file (`tasks=N …`), zero writes, zero
tracker mutations.

### `discover-metadata` — tracker metadata readout

```
task-linear-sync discover-metadata [repo] [--config <path>]
task-linear-sync discover-metadata --config /work/my-tool.json
```

Lists teams, projects, workflow states, and milestones for the configured team keys.
Read-only: zero writes, zero mutations. Every printed line passes the security screener.

### `plan` — build a plan and write the review-report pair

```
task-linear-sync plan [repo] [--config <path>]
task-linear-sync plan ~/repos/my-project
```

Runs `engine.buildSyncPlan` (guarded, read-only toward the tracker) and prints the
`planId` plus both artifact paths (see [Review-report artifacts](#review-report-artifacts)).
Apply flags are refused by design: `plan` with any of `--apply`, `--confirm`,
`--accept-low-confidence` exits 2 naming every offending flag with zero effects —
plan is read-only.

### `check` — machine-readable plan gate (for CI, feature 013)

```
task-linear-sync check [repo] [--config <path>]
task-linear-sync check --config /work/my-tool.json
```

Rebuilds the plan on the same guarded lane, writes the same artifact pair, and prints
**exactly one JSON object** on stdout — the `CheckSummary` machine contract:

```json
{
  "schemaVersion": 1,
  "planId": "<64-hex sha256>",
  "reportJson": "<state-dir>/reports/<runId>/report.json",
  "reportMarkdown": "<state-dir>/reports/<runId>/report.md",
  "counts": { "entries": 12, "unmapped": 2, "unresolvedConflicts": 1, "lowConfidence": 3 }
}
```

- `counts` are read **off the generated report artifact**, never re-derived.
- Exit `0` = completed with no findings; exit `8` = findings present (an entry with
  `decision === "conflict"` or `unresolvedConflict === true`, or a security assertion
  with `status: "fail"`). A missing/malformed report artifact is an abort (5), never a
  silent 0.
- All diagnostics go to stderr; stdout carries only the one JSON object. CI thresholds
  and protected-branch rules are evaluated by 013 from the report JSON — the CLI
  computes none of them.

### `bootstrap` / `sync` — confirmation-gated apply

```
task-linear-sync bootstrap [repo] --plan <planId> --apply --confirm <KEY> [--accept-low-confidence] [--config <path>]
task-linear-sync sync    [repo] --plan <planId> --apply --confirm <KEY> [--accept-low-confidence] [--config <path>]
task-linear-sync bootstrap ~/repos/my-project --plan 4f2b…af90 --apply --confirm ACME --accept-low-confidence
```

The frozen gate trio: `--plan` (a stored `planId` — Plan_Reference), `--apply`, and
`--confirm <KEY>` (must equal the configured confirmation key);
`--accept-low-confidence` acknowledges low-confidence entries. Mode
(bootstrap vs sync) is engine-selected from checkpoints — the CLI never forces it.
On success prints the applied `runId` and report paths; refusals exit 4 naming the
frozen gate code (`CONFIRMATION_KEY_MISMATCH`, `PLAN_REFERENCE_UNKNOWN`,
`LOW_CONFIDENCE_NOT_ACCEPTED`, …) with zero mutations. A completed run that did not
fully converge — a failed or indeterminate create, a planned channel the apply pass
could not write, or a create the tracker accepted and later proved absent (feature 032
`acceptedCreateLosses` — permanent, never re-dispatched) — prints the same counters and
report paths, then exits 9
(`RUN_DEGRADED`): the run report's `Degradations` section names every finding
(feature 025; safe to re-run once the cause is addressed — pre-dispatch failures
replay, genuine indeterminates keep their containment). A bootstrap apply
additionally validates the default-on state mapping against the live workflow
first (feature 024): a configured lane name or required type category the
team's workflow lacks exits 3 (`StateMappingBootstrapError`) listing every
gap with the available states — zero writes, zero checkpoints, zero
telemetry; sync mode keeps the plan-time conflict finding instead.

### `rollback` — reverse a journaled run

```
task-linear-sync rollback [repo] <runId> [--config <path>]
task-linear-sync rollback ~/repos/my-project 9c31…d210
```

`engine.rollbackRun(runId)`: the journaled reversal, end-to-end. Unknown/unjournaled or
expired runs exit 4 (`MANIFEST_UNJOURNALED` / `MANIFEST_EXPIRED`) with zero mutations;
a held lock exits 6 (never wait, never steal).

### `intent-release` — grant ONE retry cycle to a contained create (feature 029; widened in 030)

```
task-linear-sync intent-release <intentId|taskUuid> [--reason <text>] [--config <path>] [--json]
task-linear-sync intent-release 0a0b0c0d-…-000000000290 --reason "competing issue deleted out of band" --json
```

The operator's remediation path for a permanently-contained create (029 contract C14.3,
widened by 030 contract C17.4): `engine.releaseContainedIntent(deps, target)` validates the
preconditions — the row exists, carries the post-029 `containment` evidence block,
is `permanently-contained`, and is release-eligible: `zero-carrier`, or a `multi-carrier`
row whose newest evidence snapshot stores structured `carriers` (030 C17.4.3) — then
appends ONE `release-recorded` trail entry with a fresh idempotency key. It is ledger-only:
**zero tracker calls, zero repository writes**, NEVER creates anything (030 FR-008), and
the row stays honestly contained until an applying run honors the grant. The NEXT gated
apply consumes the key exactly once (`release-consumed` in the same trail, same key); an
aborted or gate-refused run leaves it pending for a later one; a consumed release never
self-renews.

- `<intentId|taskUuid>`: a 64-hex intent id resolves directly; a UUID resolves via
  the ledger — several contained rows under one `taskUuid` select the NEWEST and
  the output prints the resolved `intentId` (C14.3.1). Anything else is usage
  error (exit 2).
- Legacy (pre-029, no evidence block) rows and EVIDENCE-LESS multi-carrier rows (pre-030
  era, carrier count only in the prose cause) are **permanently frozen**: the release
  refuses with a clean precondition diagnostic and ZERO writes (exit 5 — the existing
  table, no new code). Rows reclassified `reclassified-zero-carrier` (030 C17.5) accept
  the release like any zero-carrier row.
- `--json` prints exactly one object (`intentId`, `releaseKey`, `actor`,
  `reason`); the human output prints the pointers plus the honest statement that
  the next applying run retries exactly once.

### Queue commands — the `QueueSurface` seam

```
task-linear-sync install-hooks       [repo] [--config <path>]
task-linear-sync install-agent-hook  [repo] [--framework <id>] [--config <path>]
task-linear-sync enqueue             [repo] [--mode bootstrap|sync] [--config <path>]
task-linear-sync worker              [repo] [--once] [--config <path>]
task-linear-sync last-run            [repo] [--json] [--config <path>]
```

These five route through the `QueueSurface` seam, not the engine:

- Today the default wiring lazy-imports `task-linear-sync/queue`, which feature **010**
  provides. Until 010 lands, `install-hooks`, `install-agent-hook`, `enqueue`, and
  `worker` refuse with exit **7** (`SURFACE_UNAVAILABLE`) naming the module — with zero
  side effects. `last-run` works today (default wiring reads the frozen
  `last-run.json` marker): it prints the last run cleanly (exit 0) whether or not a run
  is recorded — `--json` switches to one JSON object (`{ "found": false }` when none).
- Refusals from the surface (`status: "refused"`, e.g. "a job is already pending")
  exit 4 naming the detail; `install-agent-hook` performs **zero issue-tracker
  network** by contract.

### `serve` — local read-only history server (feature 035)

```
task-linear-sync serve [repo] [--port <n>] [--host <iface>] [--config <path>]
```

Runs the read-only `Sync_History_Server` (feature **011**) on the local machine — a
read-only lane: **zero tracker mutations, zero repository writes**. It binds
`127.0.0.1:8790` by default, the exact address the built-in `attachmentBaseHost`
default (`http://localhost:8790`) points at, so the sync links already written into
issues resolve with zero configuration. Private-by-default: it requires the web-access
token (`<PREFIX>_WEB_TOKEN`) in the environment, exactly as the embeddable component
does.

- On success it prints `history: serving at http://localhost:<port>`. If the
  configured link base does not resolve to the bound instance (a different port, a
  non-loopback base, or `--port 0`), it adds a `history: warning —` line naming both
  addresses. `Ctrl+C` prints `history: stopped` and exits 0.
- `--host` accepts loopback interfaces only (`127.0.0.1` default, `localhost`, `::1`);
  anything else is a usage error (exit 2) listing the allowed values. `--port` is an
  integer `0..65535` (`0` binds an ephemeral port).

| Situation | Exit |
|---|---|
| clean interrupt (`history: stopped`) | 0 |
| flag/host/arity violation (naming the token) | 2 |
| missing web token, invalid `web.*` settings, config/identity failure (env-var NAME only, never a value) | 3 |
| bind failure, e.g. `port already in use; choose another with --port` | 5 |

## Exit-code map (stable, CI-facing)

| Code | Name | Meaning |
|---|---|---|
| 0 | `SUCCESS` | command completed normally |
| 1 | `UNEXPECTED_ERROR` | anything unmapped (sanitized one-line stderr) |
| 2 | `USAGE_ERROR` | parse failures: unknown command/flag, arity, missing `--plan`, apply flags on `plan`/`check` |
| 3 | `CONFIGURATION_ERROR` | config file errors (category + path), missing workspace identity, state placement, `TaskDepthConfigError` (invalid `maxTaskIssueDepth`: key + value only, 020), credential-preflight diagnostics (names only, never values), bootstrap state-mapping refusals `StateMappingBootstrapError` (every missing name with available states, 024) and malformed lane maps `LaneMapError` |
| 4 | `GATE_REFUSED` | frozen gate refusals: `APPLY_FLAG_MISSING`, `CONFIRMATION_KEY_MISMATCH`, `LOW_CONFIDENCE_NOT_ACCEPTED`, `PLAN_REFERENCE_UNKNOWN`, `PLAN_REFERENCE_STALE`, `MANIFEST_UNJOURNALED`, `MANIFEST_EXPIRED` (plus queue-surface `refused` outcomes) |
| 5 | `RUN_ABORTED` | aborted apply, integrity errors, report-screening failures, read-only violations, blocked output lines; also `intent-release` precondition refusals — legacy/evidence-less-multi-carrier/uncontained targets (029; 030 widened release ACCEPTANCE to evidence-bearing multi-carrier rows — no new code, the table itself is UNCHANGED) |
| 6 | `LOCK_HELD` | another sync holds the lock — reported, never waited on or stolen |
| 7 | `SURFACE_UNAVAILABLE` | queue command while `task-linear-sync/queue` (010) is absent |
| 8 | `CHECK_FINDINGS` | `check` only: findings present in the report |
| 9 | `RUN_DEGRADED` | applying run COMPLETED but ≥1 degradation: failed/indeterminate creates or a planned, not-applied channel — the report's `Degradations` section names them; safe to re-run (025). Feature 027: re-running is how an indeterminate create HEALS — a later run adopts a discovered carrier or grants the ONE evidence-guarded re-dispatch (exit 0 once healed); permanently-contained lanes keep exiting 9 honestly every run. Feature 028: a deterministically re-ambiguating create stays exit 9 — NO new code — but the finding is now actionable: `reAmbiguous`/`reAmbiguityCount`/`ambiguityClass`/`intentId`/`attemptCount`/`terminal` attributes ride the entry and the cause appends "reproducible — observed N times"; the frozen row never re-probes or re-dispatches, so re-running remains safe forever. Feature 032: a create the tracker ACCEPTED and later proves absent (`acceptedCreateLosses`, report section `## Accepted-Create Losses`) also exits 9 — the same code; the receipted loss is permanent (never re-created, never re-dispatched), so the exit repeats honestly every run until the tracker is repaired; unverified receipts (read outage) alone never produce 9 |

No code outside this table is ever returned.

## Review-report artifacts

`plan` and `check` write the same pair, and only this pair, under the configured state
directory (plus the stored plan under `plans/`):

```
<state-dir>/reports/<runId>/report.json   # schema-frozen machine artifact (002 plan-report schema)
<state-dir>/reports/<runId>/report.md     # human review report
```

- Entries are grouped by **project → milestone**; unmapped issues form a separate
  section with an explicit `parentMapped` marker (true iff a descendant is mapped);
  unresolved conflict-marker tasks surface in **both** artifacts, flagged
  `AWAITING HUMAN MARKER RESOLUTION` in the Markdown.
- An applying run that HEALED an indeterminate create (feature 027) carries the additive
  `reconciliations` projection — `{ count, entries: [{ taskUuid, mode, intentId,
  issueId, spawnedFromIntentId? }] }` with `mode` `carrier-adopted` or
  `guarded-re-dispatch-landed` — in `report.json`, plus a `## Reconciliations` section in
  the Markdown. Both are ABSENT (never empty) when nothing healed; `plan`/`check` runs
  never carry them. Prose cause sentences (Degradations/Reconciliations) are
  human-facing and **not a stable matching surface** — consumers key on the structured
  `kind`/`mode` fields.
- Sanitization is structural: the report schema admits **no** raw task body or issue
  description field — description material appears only as sha-256 content hashes and
  screened summaries — and the report carries computed security assertions
  (`no-raw-body-or-description-fields`, `description-material-hashed-only`) alongside
  the engine's `zero-tracker-mutations` / `zero-repository-writes` guarantees.
- The repository tree is never modified by `plan`/`check`; only the state dir gains
  artifacts. Read-only lanes are guard-enforced (`ReadOnlyGuard`): a mid-run mutation
  attempt aborts with exit 5 naming the attempt.

## Output posture

Every printed line (stdout and stderr) passes the configured security screener first;
a blocking finding suppresses the line and maps the outcome to exit 5. Credential
values never appear in output (environment-variable **names** only).
