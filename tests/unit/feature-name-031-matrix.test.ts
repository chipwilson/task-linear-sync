/**
 * 031 T020 [P] [US2] — the R2 exemption matrix (contracts/feature-name-derivation.md
 * C2.2/C5): the deepest-marker rule lands ONLY on `structuralHeadings` adapters
 * (kiro, open-spec). generic, bmad, spec-kitty, and spec-superpower keep their 0.13.x
 * Feature_Name rule — same inputs, same outputs (research R2; spec edge "Frameworks
 * without structural headings"). Every probe is chosen so a leaking deepest-marker
 * rule WOULD change the answer.
 */
import { test } from "node:test";
import assert from "node:assert/strict";

import { builtInAdapters } from "task-linear-sync/discovery";

const name = (id: keyof typeof builtInAdapters, filePath: string): string | undefined =>
  builtInAdapters[id].featureName(filePath);

test("031 R2 — generic (parent-dir IF under base) is byte-unchanged by 031", () => {
  assert.equal(name("generic", "specs/auth/tasks.md"), "auth");
  assert.equal(name("generic", "specs/changes/migrate/tasks.md"), "migrate", "0.13.x: immediate parent, marker-blind");
  assert.equal(name("generic", "specs/work/2026-01-01-flush/tasks.md"), "2026-01-01-flush", "leak probe: a segment-after rule would answer 'work'");
  assert.equal(name("generic", "docs/changes/migrate/tasks.md"), undefined, "parent outside every base — no name");
});

test("031 R2 — bmad (parent-or-basename) is byte-unchanged by 031", () => {
  assert.equal(name("bmad", "bmad/specs/payment/tasks.md"), "payment");
  assert.equal(name("bmad", "bmad/specs/telemetry/sub/tasks.md"), "sub", "leak probe: parent-dir wins, deepest marker would answer 'telemetry'");
  assert.equal(name("bmad", "bmad/tasks.md"), "tasks", "file directly in the base ⇒ task-file basename rule");
});

test("031 R2 — spec-kitty (segment-under-base) is byte-unchanged by 031", () => {
  assert.equal(name("spec-kitty", "kitty-specs/telemetry/tasks.md"), "telemetry");
  assert.equal(name("spec-kitty", "kitty-specs/changes/telemetry/tasks.md"), "changes", "leak probe: the FIRST segment under the base wins even when it reads like a marker (0.13.x)");
  assert.equal(name("spec-kitty", "kitty-specs/tasks.md"), undefined, "directly in the base — no segment");
});

test("031 R2 — spec-superpower (date-stripped-basename) is byte-unchanged by 031", () => {
  assert.equal(name("spec-superpower", "specs/changes/2026-05-05-x/2026-05-05-x.md"), "x", "leak probe: a marker rule would answer '2026-05-05-x'");
  assert.equal(name("spec-superpower", "specs/work/naming.md"), "naming");
});

test("031 R2 — the structural adapters carry the corrected rule", () => {
  // open-spec: folder-as-identity, deepest marker, dated archives (full table in
  // discovery-feature-name-derivation.test.ts — these are the US2 matrix edges).
  assert.equal(name("open-spec", "openspec/changes/add-init-command/sub/tasks.md"), "add-init-command");
  assert.equal(name("open-spec", "openspec/changes/add-init-command/deep/deeper/tasks.md"), "add-init-command");
  // kiro: re-homed parent-dir → segment-under-base; nesting now resolves.
  assert.equal(name("kiro", ".kiro/specs/auth/tasks.md"), "auth");
  assert.equal(name("kiro", ".kiro/specs/auth/sub/deep/tasks.md"), "auth");
  assert.equal(name("kiro", ".kiro/specs/tasks.md"), undefined);
  // spec-kit: same re-home — the feature spec folder beneath `specs/`, never a deeper dir.
  assert.equal(name("spec-kit", "specs/011-matrix/tasks.md"), "011-matrix");
  assert.equal(name("spec-kit", "specs/001-a/specs/verify/tasks.md"), "001-a", "0.13.x parent-dir would answer 'verify'");
});
