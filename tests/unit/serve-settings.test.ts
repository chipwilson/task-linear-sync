/**
 * Feature 035 T010 — unit locks for the serve settings resolver and the
 * link-base alignment rule (data-model §2–§3; contracts/serve-command.md §1/§3;
 * research R3/R4). Complete problem listing; loopback-class equivalence.
 */
import { test } from "node:test";
import assert from "node:assert/strict";

import { resolveServeSettings } from "../../src/cli/commands/serve.js";
import { isAlignedLinkBase } from "../../src/history-server/serve-runner.js";
import { DEFAULT_SERVE_PORT } from "../../src/config/serve-port.js";

test("serve settings — defaults: DEFAULT_SERVE_PORT on loopback", () => {
  const r = resolveServeSettings({});
  assert.equal(r.ok, true);
  assert.equal(r.ok && r.settings.port, DEFAULT_SERVE_PORT);
  assert.equal(r.ok && r.settings.host, "127.0.0.1");
});

test("serve settings — accepted flags: port 0..65535 integers and the loopback host allowlist", () => {
  for (const port of ["0", "8790", "65535"]) {
    const r = resolveServeSettings({ port });
    assert.equal(r.ok, true, `port ${port} must be accepted`);
  }
  for (const host of ["127.0.0.1", "localhost", "::1"]) {
    const r = resolveServeSettings({ host });
    assert.equal(r.ok, true, `host ${host} must be accepted`);
    assert.equal(r.ok && r.settings.host, host);
  }
});

test("serve settings — rejected values produce one dotted-flag line EACH (complete listing)", () => {
  const r = resolveServeSettings({ port: "abc", host: "0.0.0.0" });
  assert.equal(r.ok, false);
  if (r.ok) return;
  assert.equal(r.problems.length, 2, `both problems listed: ${r.problems.join(" | ")}`);
  assert.ok(r.problems.some((p) => p.includes("--port") && /integer 0\.\.65535/.test(p)));
  assert.ok(
    r.problems.some((p) => p.includes("--host") && p.includes("127.0.0.1") && p.includes("localhost") && p.includes("::1")),
    "host problem names the full allowlist",
  );
  for (const bad of ["1.5", "65536", "-1", ""]) {
    assert.equal(resolveServeSettings({ port: bad }).ok, false, `port '${bad}' must be rejected`);
  }
  for (const bad of ["0.0.0.0", "example.com", ""]) {
    assert.equal(resolveServeSettings({ host: bad }).ok, false, `host '${bad}' must be rejected`);
  }
});

test("link-base alignment — loopback class equivalence at equal ports is aligned (default happy path, no warning)", () => {
  assert.equal(isAlignedLinkBase("http://localhost:8790", "127.0.0.1", 8790), true);
  assert.equal(isAlignedLinkBase("http://127.0.0.1:8790", "localhost", 8790), true);
  assert.equal(isAlignedLinkBase("http://localhost:8790", "::1", 8790), true);
  // Equal non-loopback host strings still align.
  assert.equal(isAlignedLinkBase("https://history.example.invalid:8790", "history.example.invalid", 8790), true);
});

test("link-base alignment — port mismatch, non-loopback bases, and ephemeral binds never align", () => {
  assert.equal(isAlignedLinkBase("http://localhost:8790", "127.0.0.1", 9911), false);
  assert.equal(isAlignedLinkBase("https://history.example.invalid", "127.0.0.1", 8790), false);
  assert.equal(isAlignedLinkBase("http://localhost:8790", "127.0.0.1", 0), false, "ephemeral never aligns");
  assert.equal(isAlignedLinkBase("https://history.example.invalid:8790", "127.0.0.1", 8790), false);
  assert.equal(isAlignedLinkBase("not a url", "127.0.0.1", 8790), false);
});
