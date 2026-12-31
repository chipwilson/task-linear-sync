# upgrade-link-base

Feature 035 T020 (spec US3-AS2, SC-005; research R8). A steady-state install from
BEFORE the 035 default flip: both tasks are matched, checkpoint-seeded, and clean on
both sides, and each issue's page-0 anchor rides the LEGACY placeholder host
(`https://sync.example.invalid`). Driver:
`tests/integration/engine-upgrade-link-base.test.ts`.

- Upgrade run (config resolves the shipped localhost default): pairing survives and the
  plan contains ZERO `create` actions — no task is orphaned, no duplicate issue is
  planned (SC-005).
- Pinned run (config pins the legacy host, the documented chain-continuity posture):
  the same pairing and decisions, with the durable anchors owning the match. (Pre-026
  bare titles carry the 026 title-decorator churn in both runs — baseline behavior,
  unrelated to 035, same as the `linear-changed` world.)

Placeholder identities only (Principle III). Anchor UUIDs and content hashes are the
values the parser/normalizer actually derive for these inputs.
