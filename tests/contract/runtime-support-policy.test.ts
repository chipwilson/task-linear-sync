/**
 * Feature 032 — runtime-support-policy contract
 * (specs/032-node-22-runtime-floor/contracts/runtime-support-policy.md;
 * FR-001..FR-010, SC-002..SC-005). Machine checks over checked-in files that
 * the runtime support floor is 22 and that every declaration, workflow, and
 * document agrees. Static, deterministic, hermetic — no network, no runtime.
 *
 * Rules are appended in story order as the feature lands:
 *   US1 — RC-001 (floor form + open-floor semantics), RC-002 (lockfile agreement)
 *   US2 — RC-011 (refusal contract: the floor rejects every major < 22)
 *   US3 — RC-003 (CI matrix legs + fail-fast), RC-004 (every workflow pin >= 22, even-major)
 *   US4 — RC-005 (scoped stale-floor grep guard), RC-006 (README wording),
 *         RC-007 (ci-enforcement example matrix), RC-008 (versioning policy section),
 *         RC-009 (CHANGELOG [Unreleased] entry + no version bump)
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";

const pkgRoot = fileURLToPath(new URL("../../../", import.meta.url));

const SUPPORTED = ["22.x", "24.x", "26.x"];

const SCRATCH = mkdtempSync(join(tmpdir(), "runtime-policy-032-"));

/** Evaluate a strict `>=major.minor.patch` range against a `major.minor.patch` candidate. */
function floorAccepts(range: string, version: string): boolean {
  const m = /^\s*>=(\d+)\.(\d+)\.(\d+)\s*$/.exec(range);
  assert.ok(m, `range must be a strict ">=X.Y.Z" open floor, got: ${JSON.stringify(range)}`);
  const [rm, rn, rp] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const [vm, vn, vp] = version.split(".").map(Number);
  if (vm !== rm) return vm > rm;
  if (vn !== rn) return vn > rn;
  return vp >= rp;
}

// --- RC-001 (US1): the declared floor is exactly ">=22.0.0" and admits every
//     current + future line >= 22 (open floor — no ceiling, no union). T005.
test("runtime-support-policy: engines.node is the exact open floor \">=22.0.0\" (RC-001/FR-001)", () => {
  const pkg = JSON.parse(readFileSync(join(pkgRoot, "package.json"), "utf8")) as {
    engines?: { node?: string };
  };
  const range = pkg.engines?.node ?? "";
  assert.equal(range, ">=22.0.0", "engines.node must be exactly the string \">=22.0.0\"");
  assert.ok(!range.includes("||"), "must NOT be a union of line ranges (would block future lines)");
  assert.ok(!/[<(]/.test(range), "must NOT carry a ceiling (open floor admits future majors)");
});

test("runtime-support-policy: the floor is an OPEN bound — accepts >= 22, rejects every line < 22 (RC-001/RC-011)", () => {
  const range = (JSON.parse(readFileSync(join(pkgRoot, "package.json"), "utf8")).engines as { node: string }).node;
  for (const v of ["22.0.0", "22.14.0", "23.0.0", "24.0.0", "26.4.0", "27.0.0", "28.0.0", "99.0.0"]) {
    assert.ok(floorAccepts(range, v), `floor must ACCEPT Node ${v} (>= 22, including future lines)`);
  }
  for (const v of ["20.19.0", "21.7.3", "18.20.0", "16.0.0"]) {
    assert.ok(!floorAccepts(range, v), `floor must REJECT Node ${v} (< 22 / EOL)`);
  }
});

// --- RC-002 (US1): the lockfile's root package carries the same floor — no
//     lock/manifest drift. T006.
test("runtime-support-policy: package-lock root engines agrees with the manifest (RC-002)", () => {
  const manifest = (JSON.parse(readFileSync(join(pkgRoot, "package.json"), "utf8")).engines as { node: string }).node;
  const lock = JSON.parse(readFileSync(join(pkgRoot, "package-lock.json"), "utf8")) as {
    packages?: Record<string, { engines?: { node?: string } }>;
  };
  const locked = lock.packages?.[""]?.engines?.node;
  assert.equal(locked, manifest, "package-lock root engines.node must equal package.json (RC-002)");
});

// --- RC-011 (US2): the refusal contract binds the SHIPPED artifact — the
//     packed manifest a consumer's package manager evaluates at install time
//     carries the same ">=22.0.0" floor, so Node < 22 installs surface
//     EBADENGINE naming ">=22.0.0" (refusal under engine enforcement, warning
//     otherwise). The live refusal on an EOL runtime is scripted in
//     quickstart.md §2; the per-leg acceptance on 22/24/26 is the CI matrix. T007.
test("runtime-support-policy: the packed tarball manifest carries the floor for consumer installs (RC-011)", () => {
  const packed = JSON.parse(sh("tar", ["-xzOf", npmPackTarball(), "package/package.json"]).stdout) as {
    engines?: { node?: string };
  };
  assert.equal(packed.engines?.node, ">=22.0.0", "packed manifest must carry the consumer-visible floor");
  for (const v of ["20.19.0", "18.20.0"]) {
    assert.ok(!floorAccepts(packed.engines!.node, v), `install on Node ${v} must be refused (EBADENGINE)`);
  }
  for (const v of ["22.0.0", "24.0.0", "26.0.0"]) {
    assert.ok(floorAccepts(packed.engines!.node, v), `install on Node ${v} must be accepted`);
  }
});

function npmPackTarball(): string {
  const out = sh("npm", ["pack", "--pack-destination", SCRATCH]).stdout.trim().split("\n").at(-1)!;
  const path = join(SCRATCH, out.split(/[\\/]/).at(-1)!);
  assert.ok(existsSync(path), `npm pack produced no tarball (got: ${out})`);
  return path;
}

function sh(cmd: string, args: string[]): { stdout: string; status: number } {
  const r = spawnSync(cmd, args, { cwd: pkgRoot, encoding: "utf8" });
  assert.equal(r.status, 0, `${cmd} ${args.join(" ")} failed: ${r.stderr}`);
  return { stdout: r.stdout, status: r.status ?? 0 };
}

// --- RC-003 (US3): the validate job's matrix is exactly the supported LTS legs
//     with fail-fast disabled so every leg reports a verdict. T009.
test("runtime-support-policy: ci.yml validate matrix is exactly 22.x/24.x/26.x with fail-fast false (RC-003/FR-004)", () => {
  const ci = readFileSync(join(pkgRoot, ".github", "workflows", "ci.yml"), "utf8");
  const validate = ci.slice(ci.indexOf("  validate:"), ci.indexOf("  release-dry-run:"));
  assert.ok(validate.length > 0, "validate job exists");
  const m = /node-version:\s*\[([^\]]*)\]/.exec(validate);
  assert.ok(m, "validate job declares a node-version matrix array");
  const legs = m[1].split(",").map((s) => s.trim().replace(/^["']|["']$/g, ""));
  assert.deepEqual([...legs].sort(), [...SUPPORTED].sort(), "matrix legs must equal the supported LTS lines");
  assert.match(validate, /fail-fast:\s*false/, "fail-fast: false so every leg reports its verdict");
});

// --- RC-004 (US3): every node-version pin in every workflow names an even-major
//     LTS line >= 22 — no EOL runtime, no Current/odd line, no alpha. T009.
test("runtime-support-policy: every workflow node-version pin is an even-major LTS line >= 22 (RC-004/FR-005)", () => {
  const wfDir = join(pkgRoot, ".github", "workflows");
  const pins: Array<{ file: string; pin: string }> = [];
  for (const file of ["ci.yml", "release.yml"]) {
    const text = readFileSync(join(wfDir, file), "utf8");
    for (const line of text.split("\n")) {
      if (!line.includes("node-version:")) continue;
      // Quoted scalars and array entries ("22.x"); bare scalars (node-version: 20);
      // matrix expressions (${{ ... }}) are indirect and checked via RC-003.
      const quoted = [...line.matchAll(/"(\d+\.x)"/g)].map((m) => m[1]);
      const bare = [...line.matchAll(/node-version:\s*(\d+)(?=\s|#|$)/g)].map((m) => `${m[1]}.x`);
      for (const pin of [...quoted, ...bare]) pins.push({ file, pin });
    }
  }
  assert.ok(pins.length >= 4, `expected matrix legs + job pins to be discovered, found: ${JSON.stringify(pins)}`);
  for (const { file, pin } of pins) {
    const m = /^(\d+)\.x$/.exec(pin);
    assert.ok(m, `${file}: pin "${pin}" must be a "<major>.x" LTS line (no alpha, no exact pin)`);
    const major = Number(m[1]);
    assert.ok(major >= 22 && major % 2 === 0, `${file}: pin "${pin}" must be an even-major line >= 22 (no EOL, no Current)`);
  }
});
