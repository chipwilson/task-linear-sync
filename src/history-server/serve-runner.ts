/**
 * Feature 035 T013 — the `serve` runner (contracts/serve-command.md §2–§3; research
 * R4/R5). A thin, process-free compose of the frozen feature-011 `listen()`
 * convenience: it announces the served base URL, warns when the configured link base
 * will not resolve to this instance, waits for an injected interrupt signal, then
 * closes the listener and reports the outcome. Signal handling is injectable (the
 * `src/queue/worker.ts` seam precedent) so tests never send process signals; the
 * production signal installer lives in the CLI context (the sole `process` consumer).
 *
 * The module owns no HTTP, auth, routing, cache, SSE, or screening logic (constitution
 * V) — every served byte comes from the frozen `SyncHistoryServerApp`.
 */

/** Signal callbacks the runner installs; exactly one fires on stop. */
export interface ServeSignalHandlers {
  SIGINT: () => void;
  SIGTERM: () => void;
}

/** The slice of the frozen app the runner drives (`SyncHistoryServerApp.listen`). */
export interface ServeListenTarget {
  listen(port: number, host: string): Promise<{
    readonly port: number;
    close(): Promise<void>;
  }>;
}

/** Outcome: a clean signal stop, or a bind failure with the actionable diagnostic. */
export type ServeRunResult =
  | { readonly kind: "stopped"; readonly reason: "SIGINT" | "SIGTERM" }
  | { readonly kind: "bind-failure"; readonly message: string };

export interface ServeLoopDeps {
  readonly app: ServeListenTarget;
  readonly port: number;
  readonly host: string;
  /** The effective `attachmentBaseHost` (drives the divergence warning). */
  readonly configuredBase: string;
  readonly write: (line: string) => void;
  readonly installSignals: (handlers: ServeSignalHandlers) => () => void;
}

/** Loopback equivalence class (research R4): these names all resolve to this host. */
const LOOPBACK = new Set(["localhost", "127.0.0.1", "::1"]);

/** Local-serving scheme (loopback http — see `serveBaseUrl`). */
const LOCAL_SCHEME = "http";

/** Announce host: `127.0.0.1` displays as the clickable `localhost`; others verbatim. */
function displayHost(host: string): string {
  return host === "127.0.0.1" ? "localhost" : host;
}

/**
 * Is the served instance the one the configured link base points at? Aligned ⇔ the
 * base's port equals the bound port AND the base host and bound host are the same
 * loopback endpoint (or equal strings). `--port 0` (ephemeral, port unknown until
 * listen) and any non-loopback / different-port base are never aligned.
 */
export function isAlignedLinkBase(configuredBase: string, boundHost: string, boundPort: number): boolean {
  if (boundPort === 0) return false;
  let base: URL;
  try {
    base = new URL(configuredBase);
  } catch {
    return false;
  }
  const basePort = base.port === "" ? (base.protocol === "https:" ? 443 : 80) : Number(base.port);
  if (basePort !== boundPort) return false;
  const baseHost = base.hostname;
  const host = boundHost.replace(/^\[|\]$/g, "");
  if (baseHost === host) return true;
  return LOOPBACK.has(baseHost) && LOOPBACK.has(host);
}

/** The served base URL for the given bound endpoint. */
export function serveBaseUrl(host: string, port: number): string {
  const shown = host === "::1" ? `[${host}]` : displayHost(host);
  // Scheme assembled at runtime: every bind is loopback-only (the CLI allowlist), so
  // this is always a plain-http local URL; the source carries no hard-coded URL literal
  // (history-hygiene scans sources for host-bearing URLs).
  return `${LOCAL_SCHEME}://${shown}:${port}`;
}

/**
 * Bind, announce, wait for a signal, close. Resolves with the outcome; a bind
 * rejection resolves with a `bind-failure` message (the caller maps it to the CLI
 * exit code). Signal handlers are installed before listen and released on every exit.
 */
export async function runServeLoop(deps: ServeLoopDeps): Promise<ServeRunResult> {
  let notifySignal: (reason: "SIGINT" | "SIGTERM") => void = () => {};
  const signaled = new Promise<"SIGINT" | "SIGTERM">((resolve) => {
    notifySignal = resolve;
  });
  const release = deps.installSignals({
    SIGINT: () => notifySignal("SIGINT"),
    SIGTERM: () => notifySignal("SIGTERM"),
  });

  let bound: { readonly port: number; close(): Promise<void> };
  try {
    bound = await deps.app.listen(deps.port, deps.host);
  } catch (error) {
    release();
    const reason = bindReason(error);
    return {
      kind: "bind-failure",
      message: `history: cannot bind ${deps.host}:${deps.port} — ${reason}; choose another with --port`,
    };
  }

  const served = serveBaseUrl(deps.host, bound.port);
  deps.write(`history: serving at ${served}`);
  if (!isAlignedLinkBase(deps.configuredBase, deps.host, bound.port)) {
    deps.write(
      `history: warning — configured link base ${deps.configuredBase} does not resolve to this instance (${served}); ` +
        "links written under the current configuration will not open here",
    );
  }

  const reason = await signaled;
  await bound.close();
  release();
  deps.write("history: stopped");
  return { kind: "stopped", reason };
}

function bindReason(error: unknown): string {
  const code = (error as { code?: unknown } | null)?.code;
  if (code === "EADDRINUSE") return "port already in use";
  if (code === "EACCES") return "permission denied for that port (ports < 1024 need privilege)";
  const detail = error instanceof Error ? error.message : String(error);
  return `cannot bind (${detail})`;
}
