/**
 * Feature 035 T012 — end-to-end `serve` lifecycle over the real command surface
 * (contracts/serve-command.md §5; spec US2 acceptance scenarios; SC-002/SC-003).
 * Hermetic: `runCli` in-process over an injected context — fake Linear_Port from the
 * history chain world, scripted signals, ephemeral port, no real tracker, no fixed
 * ports. Placeholder identities (Principle III).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";

import { ExitCode, runCli } from "../../src/cli/index.js";
import { loadConfig } from "../../src/config/index.js";
import { buildChainWorld } from "../helpers/history-harness.js";
import { buildCliWorld } from "../helpers/cli-harness.js";

const cliWorldDir = (name: string): string =>
  fileURLToPath(new URL(`../../../tests/fixtures/cli/worlds/${name}`, import.meta.url));

const WEB_TOKEN = "TASK_LINEAR_SYNC_WEB_TOKEN";
const SERVE_TOKEN_VALUE = "e2e-serve-web-token-value-never-echoed";

const freshDefaults = () => loadConfig({});

async function waitFor(check: () => boolean, why: string, limitMs = 15000): Promise<void> {
  const started = Date.now();
  for (;;) {
    if (check()) return;
    if (Date.now() - started > limitMs) throw new Error(`timeout waiting for ${why}`);
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}

test("serve e2e — one command: announce, serve a history page, clean interrupt exit 0", async () => {
  const w = await buildCliWorld(cliWorldDir("zero-task"));
  const chain = buildChainWorld();
  const sig: { fire: (() => void) | null } = { fire: null };
  const { cliContext, stdout } = w.createContext({
    env: { ...w.env, [WEB_TOKEN]: SERVE_TOKEN_VALUE },
    loadConfig: () => freshDefaults(),
    makePort: () => chain.fake,
    installSignals: (h) => {
      sig.fire = () => h.SIGINT();
      return () => undefined;
    },
  });
  const outcome = runCli(["serve", w.repositoryRoot, "--port", "0"], cliContext);
  await waitFor(() => stdout.some((l) => l.includes("serving at")), "the announce line");
  const announce = stdout.find((l) => l.includes("serving at")) ?? "";
  const port = Number(/http:\/\/localhost:(\d+)/.exec(announce)?.[1]);
  assert.ok(Number.isInteger(port) && port > 0, `ephemeral port announced: ${announce}`);
  // Ephemeral bind against the default link base must warn (serve-command.md §3).
  assert.ok(stdout.some((l) => /warning/.test(l)), "divergence warning printed");

  const path = new URL(chain.canonicalUrl).pathname;
  const url = `http://127.0.0.1:${port}${path}`;
  // Private-by-default: a cold request is challenged (401), bearer access serves.
  const challenge = await fetch(url);
  assert.equal(challenge.status, 401, "private-by-default challenge");
  const res = await fetch(url, { headers: { authorization: `Bearer ${SERVE_TOKEN_VALUE}` } });
  assert.equal(res.status, 200, "the task's history page is served");
  assert.match(res.headers.get("content-type") ?? "", /text\/html/);

  assert.ok(sig.fire !== null);
  sig.fire?.();
  const result = await outcome;
  assert.equal(result.exitCode, ExitCode.SUCCESS);
  assert.ok(stdout.includes("history: stopped"), "clean-stop line");
  await assert.rejects(fetch(`http://127.0.0.1:${port}${path}`), "listener released");
  await w.dispose();
});

test("serve e2e — missing web token fails with exit 3 naming the variable NAME only", async () => {
  const w = await buildCliWorld(cliWorldDir("zero-task"));
  const chain = buildChainWorld();
  const env: Record<string, string | undefined> = { ...w.env };
  delete env[WEB_TOKEN];
  const { cliContext, stdout, stderr } = w.createContext({
    env,
    loadConfig: () => freshDefaults(),
    makePort: () => chain.fake,
    installSignals: () => () => undefined,
  });
  const outcome = await runCli(["serve", w.repositoryRoot], cliContext);
  assert.equal(outcome.exitCode, ExitCode.CONFIGURATION_ERROR);
  const printed = [...stdout, ...stderr].join("\n");
  assert.match(printed, new RegExp(WEB_TOKEN), "names the required variable");
  assert.ok(!printed.includes(SERVE_TOKEN_VALUE));
  await w.dispose();
});

test("serve e2e — port already in use fails with exit 5 and the corrective step", async () => {
  const w = await buildCliWorld(cliWorldDir("zero-task"));
  const chain = buildChainWorld();
  const blocker = createServer();
  await new Promise<void>((resolve) => blocker.listen(0, "127.0.0.1", () => resolve()));
  const blockerPort = (blocker.address() as { port: number }).port;
  const { cliContext, stdout, stderr } = w.createContext({
    env: { ...w.env, [WEB_TOKEN]: SERVE_TOKEN_VALUE },
    loadConfig: () => freshDefaults(),
    makePort: () => chain.fake,
    installSignals: () => () => undefined,
  });
  const outcome = await runCli(["serve", w.repositoryRoot, "--port", String(blockerPort)], cliContext);
  await new Promise<void>((resolve) => blocker.close(() => resolve()));
  assert.equal(outcome.exitCode, ExitCode.RUN_ABORTED);
  const printed = [...stdout, ...stderr].join("\n");
  assert.match(printed, /port already in use/);
  assert.match(printed, /--port/);
  await w.dispose();
});

test("serve e2e — usage failures: non-loopback host, out-of-range port, apply flags — all exit 2", async () => {
  const w = await buildCliWorld(cliWorldDir("zero-task"));
  const chain = buildChainWorld();
  for (const argv of [
    ["serve", "--host", "0.0.0.0"],
    ["serve", "--port", "70000"],
    ["serve", "--apply"],
  ]) {
    const { cliContext, stdout, stderr } = w.createContext({
      env: { ...w.env, [WEB_TOKEN]: SERVE_TOKEN_VALUE },
      loadConfig: () => freshDefaults(),
      makePort: () => chain.fake,
      installSignals: () => () => undefined,
    });
    const outcome = await runCli([...argv, w.repositoryRoot], cliContext);
    assert.equal(outcome.exitCode, ExitCode.USAGE_ERROR, `exit 2 for: ${argv.join(" ")}`);
    if (argv[1] === "--host") {
      assert.match([...stdout, ...stderr].join("\n"), /127\.0\.0\.1/, "allowlist listed");
    }
  }
  await w.dispose();
});
