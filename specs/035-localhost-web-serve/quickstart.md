# Quickstart & Validation: Localhost Web Links and One-Command Local History Server

Validation guide for feature 035 — proves the default links resolve on the local
machine and `serve` starts the history server with one command. Behavior is
normative in [contracts/default-link-base.md](./contracts/default-link-base.md) and
[contracts/serve-command.md](./contracts/serve-command.md); entities in
[data-model.md](./data-model.md).

## Prerequisites

- Node.js ≥ 22.0.0; dependencies from the locked manifest (`npm ci`).
- Repository with a valid `<toolId>.json` config (placeholder identifiers per
  docs/configuration.md; team/project identities are consumer-required).
- For the manual tracker scenario only: a real Linear token in the environment
  (`LINEAR_ACCESS_TOKEN`) and a web token
  (`<PREFIX>_WEB_TOKEN`, default `TASK_LINEAR_SYNC_WEB_TOKEN`). The automated
  validation below is hermetic — no real Linear traffic.

## 1. Automated validation (hermetic)

```bash
npm test                       # full gate: build + compile tests + all tiers
```

Targeted tiers for this feature (details of what each locks: data-model §7):

```bash
npm run test:unit          # default value == http://localhost:8790; settings resolver;
                           # link-base alignment (localhost ≡ 127.0.0.1 same-port; warnings)
npm run test:contract      # serve grammar conformance; DEFAULT_SERVE_PORT ≡ link-base port;
                           # release defaults scan over the new default
npm run test:integration   # default-config plan renders localhost links; golden worlds
                           # byte-identical under the harness host pin
npm run test:e2e           # serve lifecycle over injected context: announce → fetch page
                           # → interrupt exit 0; token-missing exit 3; port-in-use exit 5
```

**Expected**: all pass; zero skipped acceptance-criterion tests; fixture goldens
unchanged (the harness pins the legacy host for historical worlds — research R7).

## 2. Manual scenario — one command, clickable links (US1 + US2, SC-001/SC-002)

In a configured repository whose config sets NO `attachmentBaseHost` override:

```bash
export LINEAR_ACCESS_TOKEN=lin_api_xxx        # placeholder value
export TASK_LINEAR_SYNC_WEB_TOKEN=<any-token> # private-mode gate (feature 011)

node dist/cli/main.js serve
```

**Expected** (serve-command.md §3):

```text
history: serving at http://localhost:8790
```

- No divergence warning (default base `http://localhost:8790` ≡ default bind
  `127.0.0.1:8790`).
- After a prior `plan`/`sync`, open a canonical attachment link from a synced issue
  (or its same-scheme URL `http://localhost:8790/<toolId>/<taskUuid>`) in a browser on
  the same machine → the sync-history page renders. `Ctrl+C` →
  `history: stopped`, exit 0.

## 3. Manual scenario — failure postures (FR-006, SC-003)

```bash
unset TASK_LINEAR_SYNC_WEB_TOKEN && node dist/cli/main.js serve
# exit 3; message names 'TASK_LINEAR_SYNC_WEB_TOKEN' only — never any value

node dist/cli/main.js serve                    # second terminal, same defaults
# exit 5; "port already in use; choose another with --port"

node dist/cli/main.js serve --port 9911
# serving announced on :9911 + divergence warning naming both addresses

node dist/cli/main.js serve --host 0.0.0.0     # exit 2, allowlist listed
node dist/cli/main.js serve --apply            # exit 2 (read-only lane)
```

## 4. Migration check (US3, SC-005)

On a repository previously synced under the placeholder default: upgrade, leave the
legacy host pinned OR switch to the new default, run `plan` → verify zero
`create-issue` actions for already-tracked tasks (pairing survives via the non-durable
signals; durable anchors restart at the new canonical URL — research R8 correction);
follow the docs guidance for history-chain continuity.

## Cleanup

`Ctrl+C` releases the listener; automated tests bind ephemeral ports only and never
contact the real tracker.
