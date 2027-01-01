/**
 * Feature 033 — runtime-support-policy contract
 * (specs/033-node-22-runtime-floor/contracts/runtime-support-policy.md;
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
 *         RC-009 (CHANGELOG support-policy entry — [Unreleased] until released,
 *               then under its version heading; amended at release 0.14.1)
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

const SCRATCH = mkdtempSync(join(tmpdir(), "runtime-policy-033-"));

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
      // Quoted scalars and array entries ("22.x"); bare scalars (unquoted pins);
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

// --- RC-005 (US4): the scoped stale-floor grep guard. ACTIVE-declaration files
//     only — historical validation records, prior CHANGELOG entries, frozen
//     fixtures, and archived specs are out of scope by construction (and MUST
//     NOT be edited to satisfy this rule). T014.
test("runtime-support-policy: no active-declaration file still asserts the retired pre-22 floor (RC-005/SC-003)", () => {
  const activeFiles = [
    "package.json",
    "package-lock.json",
    "README.md",
    "action.yml",
    join(".github", "workflows", "ci.yml"),
    join(".github", "workflows", "release.yml"),
    join("docs", "ci-enforcement.md"),
    join("scripts", "verify-package.mjs"),
  ];
  const stale = /node ?20|>=20|node-version: ?20/i;
  for (const rel of activeFiles) {
    const text = readFileSync(join(pkgRoot, rel), "utf8");
    const hits = text.split("\n").map((l, i): [number, string] => [i + 1, l]).filter(([, l]) => stale.test(l));
    assert.deepEqual(hits, [], `${rel} must contain no retired-floor token (RC-005): ${JSON.stringify(hits)}`);
  }
});

// --- RC-006 (US4): README + the README shipped in the tarball carry the
//     identical prerequisite statement. T014.
test("runtime-support-policy: README (repo and packed) states \"Requires Node 22 or newer\" (RC-006/FR-006)", () => {
  const readme = readFileSync(join(pkgRoot, "README.md"), "utf8");
  // The house convention bolds the lead-in ("**Requires**"); allow the markers.
  assert.ok(/Requires\*{0,2} Node 22 or newer/.test(readme), "README prerequisite wording (FR-006)");
  assert.ok(!/Requires\*{0,2} Node 20/i.test(readme), "README must not claim pre-22 Node support");
  const packedReadme = sh("tar", ["-xzOf", npmPackTarball(), "package/README.md"]).stdout;
  assert.ok(/Requires\*{0,2} Node 22 or newer/.test(packedReadme), "tarball README carries identical wording");
});

// --- RC-007 (US4): the CI-enforcement guide's example workflow demonstrates the
//     supported matrix, not a retired single pin. T014.
test("runtime-support-policy: docs/ci-enforcement.md example demonstrates the 22/24/26 matrix (RC-007/FR-007)", () => {
  const doc = readFileSync(join(pkgRoot, "docs", "ci-enforcement.md"), "utf8");
  assert.match(doc, /node-version:\s*\[\s*"22\.x",\s*"24\.x",\s*"26\.x"\s*\]/, "example shows the supported matrix");
  assert.ok(!/node-version:\s*20\b/.test(doc), "no retired pre-22 pin in the example");
});

// --- RC-008 (US4): docs/versioning.md states the runtime support policy: all
//     three clauses + the floor. T014.
test("runtime-support-policy: docs/versioning.md carries the runtime support policy (RC-008/FR-008)", () => {
  const doc = readFileSync(join(pkgRoot, "docs", "versioning.md"), "utf8");
  const start = doc.indexOf("\n## Runtime support policy\n");
  assert.ok(start >= 0, "docs/versioning.md must contain a '## Runtime support policy' section");
  const body = doc.slice(start + 1).split("\n## ")[0] ?? "";
  const flat = body.replace(/\s+/g, " ");
  assert.match(flat, /all non-EOL Node\.?j?s? LTS lines/i, "clause (a): support equals all non-EOL LTS lines");
  assert.match(flat, /regular feature change/i, "clause (b): drop at EOL via a regular feature change");
  assert.match(flat, /not.{0,40}breaking change/i, "clause (c): raising the floor is not a breaking change");
  assert.match(flat, /22/, "the section names floor 22");
});

// --- RC-009 (US4): CHANGELOG records the support-policy change and the package
//     version is a released version. Amended at release 0.14.1 (2026-12-31): the
//     entry's home evolves with the release it rides — under [Unreleased] while
//     unridden (the state feature 033 shipped in), then under the released
//     heading that ships it. Amended again at the 0.15.0 cut: "the release that
//     ships it" is 0.14.1 forever — later cuts leave the entry in that heading
//     (history is not re-authored per release), so the accepted homes are
//     [Unreleased] OR ANY released version heading. The dangling-bump guard
//     (package version is a released heading) is unchanged.
test("runtime-support-policy: CHANGELOG records the support-policy change (Unreleased until released, then under its version heading); version is a released heading (RC-009/FR-009/SC-005)", () => {
  const changelog = readFileSync(join(pkgRoot, "CHANGELOG.md"), "utf8");
  const start = changelog.indexOf("## [Unreleased]");
  assert.ok(start >= 0, "[Unreleased] heading exists");
  const unreleased = changelog.slice(start + "## [Unreleased]".length).split("\n## [")[0] ?? "";
  const version = (JSON.parse(readFileSync(join(pkgRoot, "package.json"), "utf8")) as { version: string }).version;
  assert.ok(changelog.includes(`## [${version}]`), "package version must be a released CHANGELOG heading (no dangling bump)");
  const namesFloor = (s: string): boolean => /floor.{0,40}22/.test(s.replace(/\s+/g, " "));
  // Every released `## [x.y.z]` section body — the entry's home is whichever
  // release first shipped it, and it stays there for all later cuts. (Sentinel
  // heading terminates the last section: with `m`, `$` would end every line.)
  const releasedBodies = [...(changelog + "\n## [end-of-file]\n").matchAll(/^## \[\d+\.\d+\.\d+\][^\n]*\n([\s\S]*?)(?=^## \[)/gmu)].map((m) => m[1]);
  assert.ok(
    namesFloor(unreleased) || releasedBodies.some(namesFloor),
    "the support-policy entry naming the engines floor 22 is recorded — under [Unreleased] while unridden, or under the released heading that shipped it (0.14.1, where it stays)"
  );
});
