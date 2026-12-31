/**
 * Feature 035 T014 — the `serve` command handler (contracts/serve-command.md).
 * Pure settings resolution (complete problem listing, queue/mcp posture) plus the
 * handler wiring: construct the frozen feature-011 app over the lane-guarded
 * read-only port and run the injectable-signal serve loop. Handlers never touch
 * `process` (009 context seam precedent) — the production signal installer is
 * provided by `CliContext.installSignals`.
 */
import { DEFAULT_SERVE_PORT } from "../../config/serve-port.js";
import { createSyncHistoryServer } from "../../history-server/create.js";
import { runServeLoop } from "../../history-server/serve-runner.js";
import { RunAbortedError, UsageError } from "../errors.js";
import { ExitCode } from "../exit-codes.js";
import type { CommandHandler } from "../index.js";

export interface ServeSettings {
  readonly port: number;
  readonly host: string;
}

export type ServeSettingsResult =
  | { readonly ok: true; readonly settings: ServeSettings }
  | { readonly ok: false; readonly problems: readonly string[] };

/** Loopback-only bind allowlist (research R3; MCP HTTP posture). */
const LOOPBACK_HOSTS = ["127.0.0.1", "localhost", "::1"] as const;

/** Resolve `--port`/`--host` (defaults: DEFAULT_SERVE_PORT on 127.0.0.1). */
export function resolveServeSettings(
  flags: Readonly<Record<string, string | true>>,
): ServeSettingsResult {
  const problems: string[] = [];
  let port = DEFAULT_SERVE_PORT;
  let host: string = "127.0.0.1";

  const portFlag = flags["port"];
  if (typeof portFlag === "string") {
    if (/^\d+$/.test(portFlag) && Number(portFlag) <= 65535) {
      port = Number(portFlag);
    } else {
      problems.push(`--port: must be an integer 0..65535 (got '${portFlag}')`);
    }
  }
  const hostFlag = flags["host"];
  if (typeof hostFlag === "string") {
    if ((LOOPBACK_HOSTS as readonly string[]).includes(hostFlag)) {
      host = hostFlag;
    } else {
      problems.push(`--host: must be one of ${LOOPBACK_HOSTS.join("|")} (got '${hostFlag}')`);
    }
  }

  if (problems.length > 0) return { ok: false, problems };
  return { ok: true, settings: { port, host } };
}

export const serveHandler: CommandHandler = async (run, context) => {
  const resolved = resolveServeSettings(run.invocation.flags);
  if (!resolved.ok) {
    throw new UsageError(`serve: ${resolved.problems.join("; ")}`);
  }
  // The frozen feature-011 app over the lane-guarded read-only port (constitution V).
  const app = createSyncHistoryServer({ port: run.port, config: run.config, env: context.env });
  const result = await runServeLoop({
    app,
    port: resolved.settings.port,
    host: resolved.settings.host,
    configuredBase: run.config.attachmentBaseHost,
    write: (line) => run.out.write(line),
    installSignals: context.installSignals ?? (() => () => undefined),
  });
  if (result.kind === "bind-failure") {
    throw new RunAbortedError(result.message);
  }
  return ExitCode.SUCCESS;
};
