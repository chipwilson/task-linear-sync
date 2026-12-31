# Contract: `archivedPlansPolicy` — configuration, scope, load-time refusal (feature 038)

Noted against feature 038 in `docs/contract-amendments.md` as **A-038-0** (new
workspace-wide config key), together with the implementing change. Mirrors research R1 and
data-model §1. Shape precedent: 031 `heading-task-policy.md` C1 and 036
`container-issue-policy.md` C1.

## C1. Key, values, default, validation

1. `archivedPlansPolicy: "exclude" | "include"`, built-in default `"include"`; resolved into
   `ResolvedConfig` (new member, `src/config/schema.ts`), defaulted in
   `src/config/defaults.ts`.
2. Any other value — including `"legacy"`, `true`, `null`, and the empty string — MUST be
   refused at config load with the named `ArchivedPlansPolicyConfigError` (new module
   `src/config/archived-plans-policy.ts`, `heading-task-policy.ts` shape) before any
   repository read, parse, or mutation. Load-time refusal maps to `ExitCode.CONFIGURATION_ERROR`
   (3) in `src/cli/exit-codes.ts` via the `isErrorNamed` lane. No silent fallback, no legacy
   value, no migration flag (spec FR-006; 031/036 precedent).
3. Precedence: built-in default → config file → programmatic overrides (unchanged deep-merge);
   the resolved value appears in the effective-configuration output.

## C2. Scope of application

1. The policy governs ONLY claims made by the `spec-superpower` identity beneath its ARCHIVE
   root (`docs/archive/plans/`): `"exclude"` removes those claims pre-read; `"include"` keeps
   them. (data-model §2.)
2. For every other adapter, and for `spec-superpower`'s live root
   (`docs/superpowers/plans/`), the policy value has NO effect — plans, identities, and
   reports are byte-identical to 0.14.x for those lanes (FR-015 / SC-005).
3. Detection/eligibility is policy-INDEPENDENT: an archive-only repo is an eligible
   `spec-superpower` repo under either value; `"exclude"` reports its excluded claims through
   `contracts/archive-exclusion-report.md` rather than pretending the repo has nothing
   (the honesty requirement).

## C3. Interaction with the adapters override lane

1. Root and pattern overrides keep working through `DiscoveryOverrides.adapters["spec-superpower"]`
   (018 Rule 7, amended by A-038-1): a consumer that replaces `baseDirectories` decides for
   itself whether an archive root exists; the policy filters claims beneath
   `docs/archive/plans/` specifically.
2. Disabling the identity through `frameworkAdapters` removes BOTH roots, both detection
   prefixes, and the policy's only point of application — opt-out exactness unchanged.

## Verification hooks

- `tests/unit/config-archived-plans-policy.test.ts` — C1: both values load; `"legacy"`, `true`,
  `null`, `""`, and non-string values throw `ArchivedPlansPolicyConfigError`; default `include`
  when absent; effective-config output shows the resolved value.
- `tests/e2e/cli-config-policy.test.ts` — C1.2: `plan` on a fixture config carrying an invalid
  value exits 3 with the named diagnostic before any repository read (no tracker call, no
  output file).
- `tests/integration/discovery-superpower-archived.test.ts` — C2: live-root and non-adapter
  lanes byte-identical under both values; archive-only repo eligible under both; C3 override
  lanes.
