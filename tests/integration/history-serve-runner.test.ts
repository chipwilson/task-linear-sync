/**
 * Feature 035 T011 — serve-runner lifecycle integration tests (data-model §3–§4;
 * contracts/serve-command.md §2–§3; research R4/R5). Scripted signals and a fake
 * listen target — zero process signals, zero real sockets. Hermetic per Principle VI.
 */
import { test } from "node:test";
import assert from "node:assert/strict";

import { runServeLoop, type ServeListenTarget, type ServeRunResult, type ServeSignalHandlers } from "../../src/history-server/serve-runner.js";

interface Harness {
  readonly lines: string[];
  readonly result: Promise<ServeRunResult>;
  fire(signal: "SIGINT" | "SIGTERM"): void;
  readonly releases: { count: number };
}

function harness(opts: {
  app: ServeListenTarget;
  port?: number;
  host?: string;
  configuredBase?: string;
}): Harness {
  const lines: string[] = [];
  const releases = { count: 0 };
  let handlers: ServeSignalHandlers | null = null;
  let fireSignal: ((reason: "SIGINT" | "SIGTERM") => void) | null = null;
  const result = runServeLoop({
    app: opts.app,
    port: opts.port ?? 8790,
    host: opts.host ?? "127.0.0.1",
    configuredBase: opts.configuredBase ?? "http://localhost:8790",
    write: (line) => lines.push(line),
    installSignals: (h) => {
      handlers = h;
      fireSignal = (reason) => (reason === "SIGINT" ? h.SIGINT() : h.SIGTERM());
      return () => {
        releases.count += 1;
      };
    },
  });
  return {
    lines,
    result,
    fire: (signal) => {
      assert.ok(handlers !== null, "installSignals must have been called");
      fireSignal?.(signal);
    },
    releases,
  };
}

const appListeningOn = (boundPort: number, closed: () => void): ServeListenTarget => ({
  listen: async (port) => ({
    port: port === 0 ? boundPort : port,
    close: async () => closed(),
  }),
});

async function settle(): Promise<void> {
  for (let i = 0; i < 50; i += 1) await new Promise((resolve) => setTimeout(resolve, 1));
}

test("serve runner — aligned default announces the clickable localhost URL and stops cleanly on SIGINT", async () => {
  let closed = false;
  const h = harness({ app: appListeningOn(8790, () => (closed = true)) });
  await settle();
  assert.deepEqual(h.lines, ["history: serving at http://localhost:8790"], "aligned default: no warning line");
  h.fire("SIGINT");
  const result = await h.result;
  assert.deepEqual(result, { kind: "stopped", reason: "SIGINT" });
  assert.deepEqual(h.lines, ["history: serving at http://localhost:8790", "history: stopped"]);
  assert.equal(closed, true, "listener closed before the result resolves");
  assert.equal(h.releases.count, 1, "signal handlers released on exit");
});

test("serve runner — SIGTERM stops too", async () => {
  const h = harness({ app: appListeningOn(8790, () => undefined) });
  await settle();
  h.fire("SIGTERM");
  assert.deepEqual(await h.result, { kind: "stopped", reason: "SIGTERM" });
});

test("serve runner — divergent link base adds a warning naming BOTH addresses (FR-005)", async () => {
  const h = harness({
    app: appListeningOn(8790, () => undefined),
    configuredBase: "https://history.example.invalid",
  });
  await settle();
  h.fire("SIGINT");
  await h.result;
  assert.equal(h.lines.length, 3);
  assert.equal(h.lines[0], "history: serving at http://localhost:8790");
  assert.match(h.lines[1] ?? "", /warning/);
  assert.ok((h.lines[1] ?? "").includes("https://history.example.invalid"), "names the configured base");
  assert.ok((h.lines[1] ?? "").includes("http://localhost:8790"), "names the served base");
  assert.equal(h.lines[2], "history: stopped");
});

test("serve runner — ephemeral bind announces the bound port and always warns", async () => {
  const h = harness({ app: appListeningOn(45123, () => undefined), port: 0 });
  await settle();
  assert.equal(h.lines[0], "history: serving at http://localhost:45123");
  assert.match(h.lines[1] ?? "", /warning/);
  h.fire("SIGINT");
  await h.result;
});

test("serve runner — non-default bind host prints verbatim", async () => {
  const h = harness({ app: appListeningOn(8790, () => undefined), host: "::1" });
  await settle();
  assert.equal(h.lines[0], "history: serving at http://[::1]:8790");
  h.fire("SIGINT");
  await h.result;
});

test("serve runner — bind rejection returns a named bind-failure with the actionable message, no announcement, handlers released", async () => {
  const rejecting: ServeListenTarget = {
    listen: async () => {
      throw Object.assign(new Error("listen EADDRINUSE"), { code: "EADDRINUSE" });
    },
  };
  const h = harness({ app: rejecting });
  const result = await h.result;
  assert.equal(result.kind, "bind-failure");
  const message = result.kind === "bind-failure" ? result.message : "";
  assert.match(message, /port already in use/);
  assert.match(message, /--port/);
  assert.match(message, /127\.0\.0\.1:8790/, "names the bind target");
  assert.match(message, /^history: cannot bind/);
  assert.deepEqual(h.lines, [], "nothing announced when the bind failed");
  assert.equal(h.releases.count, 1);
});
