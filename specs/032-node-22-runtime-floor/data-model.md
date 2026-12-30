# Phase 1 Data Model: Runtime Support Policy

**Plan**: [plan.md](plan.md) | **Research**: [research.md](research.md) | **Spec**: [spec.md](spec.md)

The feature's "data" is a small support-policy record spread across declaration, workflow, and
documentation surfaces, plus lifecycle rules binding them to the Node.js release schedule.

## Entities

### E1. RuntimeSupportPolicy (policy of record — `docs/versioning.md ## Runtime support policy`)

| Field | Value as of 2026-12-30 | Validation rule |
|---|---|---|
| `supportRule` | support equals all non-EOL Node.js LTS lines | MUST be stated in the policy section |
| `dropMechanism` | a line is dropped in a regular feature change once it reaches EOL | MUST be stated in the policy section |
| `breakingChangeStance` | raising the floor is NOT a breaking change for consumers on supported runtimes | MUST be stated in the policy section |
| `floor` | 22 | MUST equal the declared floor (E3) |
| `testedLines` | {22, 24, 26} | MUST equal the CI validation matrix (E4) and the non-EOL LTS set (E2) |

Relationships: binds E2 (what exists upstream), E3 (what we declare), E4 (what we test), and E5
(what we tell users) — all four MUST agree (contract RC-008/RC-009/RC-010).

### E2. SupportedRuntimeLine (static table, from the official Node.js schedule)

| major | codename | status | EOL | inSupport |
|---|---|---|---|---|
| 20 | Iron | EOL | 2026-03-24 (last release) | **false** |
| 22 | Jod | Maintenance LTS | 2027-04 | true |
| 24 | Krypton | Maintenance LTS | 2028-04 | true |
| 26 | Lithium | Active LTS | (announced later) | true |

Lifecycle transitions: `Active LTS → Maintenance LTS → EOL → dropped-by-regular-feature-change`
(dropping updates E3/E4/E5/E1 in one change; history entries are appended, never edited).
Odd-numbered Current lines are never members (six-month support; never production targets).

### E3. DeclaredRuntimeFloor (`package.json.engines.node`, mirrored in `package-lock.json`)

- Field: `engines.node` — **exact string `">=22.0.0"`** (open floor; no ceiling, no union).
- Consumers: package managers emit EBADENGINE (refusal with engine enforcement; warning
  otherwise) naming `>=22.0.0` and the running version (spec US2, R3).
- Machine rules: RC-001 (manifest exact value), RC-002 (lockfile agreement), RC-006 (packed
  tarball agreement — asserted by the updated existing `archive-verification` /
  `verify-package` checks).

### E4. ValidationMatrix (`.github/workflows/ci.yml` `validate` job)

| Field | Value | Validation rule |
|---|---|---|
| `legs` | `["22.x", "24.x", "26.x"]` | set-equal to E1.testedLines (RC-003) |
| `failFast` | `false` | every leg reports a verdict (RC-003) |
| `gatesPerLeg` | install → lint → build → typecheck → test (coverage-enforcing) | merge-blocking on every leg (RC-003, FR-012) |
| `forbiddenPins` | any `node-version` < 22 or odd-major, in ANY workflow job | grep guard (RC-004/RC-005) |

### E5. PolicyStatements (documentation surfaces)

| Surface | Invariant | Check |
|---|---|---|
| `README.md` (== tarball README) | contains "Requires Node 22 or newer"; no "Node 20" claim | RC-006 |
| `docs/ci-enforcement.md` example workflow | demonstrates `["22.x", "24.x", "26.x"]`; no `node-version: 20` | RC-007 |
| `docs/versioning.md` | `## Runtime support policy` section present with the three E1 clauses + floor 22 | RC-008 |
| `CHANGELOG.md` | `[Unreleased]` carries the support-policy entry; no new version heading; package version unchanged (0.13.1) | RC-009 |

### E6. AmendmentRecord (governance — `.specify/memory/constitution.md`)

- Field: "Technology stack" constraint floor `20.0.0 → 22.0.0`; version `1.1.0 → 1.1.1` (PATCH,
  R11); Sync Impact Report per the amendment procedure (scratch, removed before commit).
- Transition: `conflicting → amended` only via the documented amendment path (FR-013); there is
  no other lawful state change.

## Invariants (global)

- **I1 — One policy, four mirrors**: E1 = E3 = E4 = E5 (floor 22, lines {22,24,26}, rule wording
  consistent). Enforced by RC-001..RC-009 agreement rules.
- **I2 — Append-only history**: `docs/validation-*.md`, `tests/fixtures/**`, prior CHANGELOG
  entries, and archived `specs/**` text mentioning Node 20 never change (FR-011); RC-010's grep
  guard is scoped to active-declaration files so history is exempt by design, not by exemption
  lists.
- **I3 — Monotone floor**: once raised, the floor only ever rises again in a future
  drop-at-EOL feature change; no change lowers it back to an EOL line.
- **I4 — Release-free**: this feature records under `[Unreleased]`; `package.json.version`
  (0.13.1) is byte-unchanged (RC-009).
