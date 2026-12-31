# Implementation Plan: Localhost Web Links and One-Command Local History Server

**Branch**: `035-localhost-web-serve` | **Date**: 2026-12-31 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/035-localhost-web-serve/spec.md`

## Summary

Change the built-in default `attachmentBaseHost` from the reserved placeholder domain
(`https://sync.example.invalid`) to the local-machine address `http://localhost:8790`,
and add a fourteenth, read-only `serve` command to the operator CLI that starts the
existing sync-history web component (`createSyncHistoryServer` + `listen`) at exactly
that default address. The link-base default and the serve defaults are one shared
constant pair so default-configuration links resolve with zero setup; every existing
override, route, access-control, and safety behavior is reused unchanged.

## Technical Context

**Language/Version**: TypeScript on Node.js ≥ 22.0.0 (ESM, strict; constitution floor)

**Primary Dependencies**: none new — runtime deps stay Node built-ins only (the CLI,
history server, and `node:http` front already exist)

**Storage**: N/A — the history server is a pure read of the tracker through
`Linear_Port`; run state untouched

**Testing**: `node:test` (unit / integration / e2e / contract), existing
`tests/helpers/engine-harness.ts` + `history-harness.ts` + `cli-harness.ts` patterns;
fake `Linear_Port`, zero real Linear traffic

**Target Platform**: operator local machine (loopback web serving), Linux/macOS/Windows
dev workstations; Node 22/24/26 CI matrix

**Project Type**: npm library + CLI binary (single published package, `exports`
subpath map)

**Performance Goals**: first served response ≤ 5 s after `serve` invocation (SC-002);
history page behavior unchanged from feature 011

**Constraints**: loopback-only bind; read-only surface (zero mutations, zero repo
writes); every default benign/generic for the release defaults scan; deterministic
goldens preserved

**Scale/Scope**: one config default value, one new CLI command, two docs surfaces,
harness pinning for ~existing fixture worlds, new contract/integration/e2e tests

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Gate | Verdict |
|---|---|---|
| I. Safety First | `serve` is a read-only surface: guarded `Linear_Port` (read-only lane, zero allowed state writes), zero mutations; all page text already passes the `Security_Screener` (feature 011 path, reused verbatim); token-gated private mode retained | PASS |
| II. Durable Identity | No identity change; anchor stays in page-0 attachment metadata. Upgrade behavior analyzed (research R8): plan-time matching reads each issue's own attachment list (host-independent) ⇒ no duplicate issues from the default change | PASS |
| III. Intelligent Defaults, Overridable Config | New default is generic and benign (`http://localhost:8790`), overridable through the unchanged deep-merge precedence; zero org literals — passes the release scan (FR-009) | PASS |
| IV. Determinism and Idempotency | One shared port constant keeps link base ≡ serve address deterministically; existing goldens byte-stable via harness pinning (research R7); announcement output deterministic | PASS |
| V. One Engine, Additive Surfaces | `serve` is purely additive: registers in the existing command table, runs the existing `createSyncHistoryServer` app — no new HTTP, gating, or screening path; all tracker access via `Linear_Port` | PASS |
| VI. Test-First and Quality Gates | Every acceptance scenario mapped to an automated test (unit default, contract grammar, integration mismatch warning, e2e serve lifecycle over injected context); hermetic — injected env/ports/signals | PASS |
| Additional constraints | Loopback-only bind mirrors the MCP HTTP posture; credentials read from env NAMEs only, names (never values) in diagnostics; no new runtime dependency; `CI_Enforcement_Action` untouched | PASS |
| Documentation duty | FR-010 mapped to same-change updates: `docs/cli.md`, `docs/configuration-reference.md`, `docs/configuration.md`, `docs/history-server.md` | PASS |

**Post-design re-check (after research.md + data-model.md + contracts/)**: no
violations introduced — no new exit code or frozen-table amendment was needed
(research R6), no fixture regeneration was needed (R7), and the serve surface reuses
the frozen 011 component (R5). Gate PASSES.

## Project Structure

### Documentation (this feature)

```text
specs/035-localhost-web-serve/
├── plan.md              # This file
├── research.md          # Phase 0 output
├── data-model.md        # Phase 1 output
├── quickstart.md        # Phase 1 output
├── contracts/
│   ├── default-link-base.md   # new built-in default + override + scan posture
│   └── serve-command.md       # CLI grammar, behavior, exit codes for `serve`
└── tasks.md             # Phase 2 output (/speckit.tasks command - NOT created by /speckit.plan)
```

### Source Code (repository root)

```text
src/
├── config/defaults.ts              # FR-001: attachmentBaseHost default → http://localhost:8790
├── urls/                           # unchanged (builders already host-agnostic)
├── cli/
│   ├── commands.ts                 # registry: 14th additive name `serve` + flags (029 precedent)
│   ├── index.ts                    # HANDLERS + READ_ONLY_LANES entry (serve: [])
│   ├── exit-codes.ts               # named-error recognition: HistoryServerConfigError → 3
│   └── commands/serve.ts           # NEW handler: settings → app.listen → announce → await interrupt → close
├── history-server/                 # reused verbatim (create/listen/routes/auth/screen)
│   └── serve-runner.ts             # NEW thin testable loop: signal seam, announce, mismatch warn, close
└── ports/, engine/, tracker/       # untouched
tests/
├── unit/                           # default-value + serve settings resolution + mismatch logic
├── contract/                       # serve grammar conformance + default-link-base scan
├── integration/                    # harness-backed serve lifecycle (fake port, ephemeral port)
└── e2e/                            # CLI serve over injected context: announce, token-missing,
                                    #   port-in-use, Ctrl+C, link-resolves
docs/
├── cli.md                          # serve command section + synopsis line
├── configuration-reference.md      # new default column value + serve pairing note
├── configuration.md                # example/config guidance update
└── history-server.md               # "run it locally" section pointing at the CLI command
```

**Structure Decision**: single published package (existing layout) — the feature is one
default-value change plus one additive CLI command riding the existing handler table,
context seam, and history-server component. No new directories beyond one CLI command
module, one history-server runner module, and this spec's artifacts.

## Complexity Tracking

Not required — no constitution violations.
