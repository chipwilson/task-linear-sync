# Contract: Default Link Base (feature 035)

Normative for `attachmentBaseHost` defaults and their consumers. Amends the shipped
default only; the config key, merge precedence, and URL-scheme rules are unchanged
(frozen `src/urls` behavior).

## §1 Built-in default

```text
attachmentBaseHost = "http://localhost:8790"
```

- `8790` is `DEFAULT_SERVE_PORT`, the single shared constant also used as the `serve`
  command's default bind port (see serve-command.md §2). The two MUST stay equal; a
  contract test fails if they diverge.
- Every link written into tracker content (canonical attachment URL, continuation
  pages, history links) derives from this value through the existing builders — no
  consumer, template, or surface may special-case the localhost default.

## §2 Override precedence (unchanged)

1. built-in default (§1) → 2. config file → 3. programmatic overrides, deep-merged.
   A consumer-set value (any host, including the legacy placeholder domain or a real
   history host) wins everywhere: link rendering, plan/report text, and history
   routing. Nothing in this feature adds a second link-base setting.

## §3 Benign-default posture

- The default string carries zero organization identifiers, tokens, or UUID values
  and MUST pass the distributed-defaults release scan (`scripts/lib/secret-scan.mjs`)
  exactly as shipped — locked by a contract test.
- `localhost` is a reserved generic name; it is not a "fictional org" pattern and
  never identifies any real tenant.

## §4 Historical-value pinning (fixtures and goldens)

- `"https://sync.example.invalid"` remains the harness-pinned default for engine
  fixture worlds (research R7): `tests/helpers/engine-harness.ts` applies it in the
  world-config override bag unless a world overrides it. Historical goldens stay
  byte-identical (Principle IV); new default-value assertions target
  `builtInDefaults`, never the harness pin.

## §5 Upgrade semantics

- Plan-time durable-identity matching reads each issue's own attachment list and is
  independent of the configured base host: upgrading MUST NOT create duplicate
  issues for already-tracked tasks (SC-005).
- After a base change, the first apply writes the canonical page-0 attachment at the
  new URL; the previous attachment (old base) remains as tracker content and any
  previously written links keep their old addresses. Chain-continuity and
  stale-attachment guidance is documentation-owned (docs duty, FR-010); the engine
  MUST NOT scan former default hosts or delete legacy attachments.
