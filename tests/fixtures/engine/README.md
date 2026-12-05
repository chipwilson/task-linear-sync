# Engine fixture worlds (008)

Fixture worlds drive the sync-engine suites through `tests/helpers/engine-harness.ts`.
The harness is the single reader of this layout; see its header docblock for the normative
`world.json` schema.

## Conventions (Principle III — zero organization-specific literals)

- **Placeholders only.** No real organization identifiers, team keys, tokens, or UUIDs
  anywhere — not in spec files, `world.json`, or expected artifacts. Use the harness
  deterministic seed helpers (e.g. synthetic uuids, `TEAM-A`/`ACME`-style placeholder keys
  as used by the 006/007 fixtures).
- **No secrets, even shaped ones**, except the deliberate secret sentinels used by the
  screening security tests (they are harness-generated markers, never real credentials).

## Layout

Each world lives in `worlds/<world-name>/`:

```text
worlds/<world>/
├── repo/        # spec-side files materialized into a temp fixture repo (tasks/*.md)
├── world.json   # fake-Linear seed: workflow states, issues, attachments, scripted failures
├── expected/    # optional expected artifacts (plan fragments, marker goldens)
└── README.md    # one-paragraph scenario description
```

## Worlds

| World | Scenario |
|---|---|
| `first-run-bootstrap/` | No checkpoints — bootstrap mode seeds the tracker |
| `linear-changed/` | Only the issue description moved — `linear-changed` |
| `spec-changed/` | Only the task section moved — `spec-changed` |
| `both-changed/` | Both sides moved — `both-changed` |
| `unresolved-block/` | Task section already holds a conflict block — frozen run |
| `completion-toggle/` | Checkbox toggled, description unchanged — workflow-state op |
| `indeterminate-create/` | Create failure + identity reconcile finds 0 or >1 |
| `history-rollover/` | History exceeds entry/byte thresholds — continuation pages |
| `formatting-noise/` | Round-trip formatting drift only — zero conflicts (SC-002) |
| `rollback-full/` | Full apply → total-restoration rollback (SC-003) |
| `rollback-interrupted/` | Rollback interrupted at every step index — resumable |
| `spec-kitty-basic/` | Spec Kitty roll-up layout — engine lifecycle with the five-identity results shape (017 SC-005) |
| `kiro-plan-basic/` | Kiro implementation-plan per-task splitting at shipped defaults — the 021 regression world |
| `duplicate-carrier-invariant/` | Clean create lane whose plan freezes before a same-canonical-title carrier arrives out of band — the C16 mid-run guard race (030 US2) |
| `seeded-multi-carrier-containment/` | Create fails once; two imported same-title carriers appear before the next run — multi-carrier containment, no winner, no third carrier (030 US2 AC4) |
| `spawned-intent-over-live-row/` | Ambiguous row + out-of-band same-title carrier — the guarded re-dispatch lane the carrier gate must block (030 US2 AC3, C16.2.3) |
| `title-uniqueness-sweep/` | Case-twin tasks sharing one canonical title plus a control — the same-run double-claim lane (030 US2 C16.2.2) |
