/**
 * Feature 035 T009 — `serve` grammar conformance (contracts/serve-command.md §1).
 * Additive 14th registration after the frozen thirteen (names + order unchanged,
 * 029 precedent); flags `--port`/`--host` value-kind with globals; the read-only
 * lane rejects the apply vocabulary at parse time like `plan`/`check`; help lists
 * the command; the frozen usage strings stay byte-identical.
 */
import { test } from "node:test";
import assert from "node:assert/strict";

import { parseInvocation } from "../../src/cli/index.js";
import { COMMAND_NAMES, COMMAND_REGISTRY, helpLines } from "../../src/cli/commands.js";

const FROZEN_THIRTEEN = [
  "inventory",
  "discover-metadata",
  "plan",
  "bootstrap",
  "sync",
  "check",
  "install-hooks",
  "install-agent-hook",
  "enqueue",
  "worker",
  "last-run",
  "rollback",
  "intent-release",
] as const;

test("serve grammar — additive 14th command name; the frozen thirteen are unchanged in name and order", () => {
  assert.deepEqual(COMMAND_NAMES.slice(0, 13), [...FROZEN_THIRTEEN]);
  assert.deepEqual(COMMAND_NAMES.slice(13), ["serve"]);
});

test("serve grammar — registry spec: repo positional 0–1, value flags port/host, globals, read-only lane", () => {
  const spec = COMMAND_REGISTRY.serve;
  assert.equal(spec.name, "serve");
  assert.match(spec.summary, /read-only/);
  assert.deepEqual({ ...spec.positional }, { min: 0, max: 1, noun: "repository path" });
  assert.equal(spec.flags["port"]?.kind, "value");
  assert.equal(spec.flags["host"]?.kind, "value");
  assert.ok(spec.flags["config"], "global --config accepted");
  assert.ok(spec.flags["version"], "global --version accepted");
  assert.equal(spec.rejectsApplyFlags, true, "serve rejects the apply vocabulary at parse time");
});

test("serve grammar — parse accepts the command, repo positional, and flag values", () => {
  const ok = (argv: string[]): void => {
    const r = parseInvocation(argv);
    assert.equal(r.ok, true, `expected parse success for ${argv.join(" ")}: ${r.ok ? "" : r.failure.message}`);
  };
  ok(["serve"]);
  ok(["serve", "/work/repo"]);
  ok(["serve", "--port", "9911"]);
  ok(["serve", "--port", "0"]);
  ok(["serve", "--host", "::1"]);
  ok(["serve", "--config", "/work/tool.json"]);
  const parsed = parseInvocation(["serve", "/work/repo", "--port", "9911", "--host", "localhost"]);
  assert.equal(parsed.ok && parsed.invocation.command, "serve");
  assert.deepEqual(parsed.ok && parsed.invocation.positional, ["/work/repo"]);
  assert.equal(parsed.ok && parsed.invocation.flags["port"], "9911");
  assert.equal(parsed.ok && parsed.invocation.flags["host"], "localhost");
});

test("serve grammar — apply vocabulary fails naming every offending flag (FR-002 posture)", () => {
  const r = parseInvocation(["serve", "--apply", "--confirm", "SYNC"]);
  assert.equal(r.ok, false);
  if (r.ok) return;
  assert.match(r.failure.message, /refusing plan with apply flag\(s\)/);
  assert.deepEqual(r.failure.flags, ["--apply", "--confirm"]);
});

test("serve grammar — unknown flags fail naming the token", () => {
  const r = parseInvocation(["serve", "--tls"]);
  assert.equal(r.ok, false);
  if (r.ok) return;
  assert.match(r.failure.message, /--tls/);
});

test("serve grammar — --help lists the command; the frozen usage strings are unchanged", () => {
  const lines = helpLines();
  assert.ok(
    lines.some((l) => /^\s+serve\b/.test(l)),
    `--help must list serve; got:\n${lines.join("\n")}`,
  );
  const unknown = parseInvocation(["frobnicate"]);
  assert.equal(unknown.ok, false);
  if (unknown.ok) return;
  assert.match(unknown.failure.message, /the twelve commands/, "frozen usage phrasing unchanged");
});
