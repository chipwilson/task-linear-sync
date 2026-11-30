# Quickstart: Validating Feature 025 (fix apply-path defects)

Hermetic validation on `main` — zero real Linear credentials (fake `Linear_Port`, Constitution VI). Fleet re-verification against real Linear happens after release re-pin (final section). Details: [research.md](./research.md), [data-model.md](./data-model.md), [contracts/](./contracts/).

## Prerequisites

```bash
node --version        # ≥ 20 (dev env v22)
npm ci                # locked manifest, zero runtime deps
```

## Run the guard suites

```bash
npm run typecheck
npm run lint
npm run test:unit          # resolution table, title-channel matrix, verdict derivation, exit totals
npm run test:integration   # fake-port scenarios 1–4 below
npm run test:contract      # fake-vs-real create-state resolution parity
npm test                   # full gate (build + all tiers + coverage threshold)
```

## Validation scenarios (map to spec acceptance a–d)

### Scenario 1 — checked-task bootstrap, zero create-loss (acceptance a; contracts/create-state-resolution.md)

1. Fixture: `kiro/kiro-ec2autoshutdown`-shaped task file — 13 `- [x]` + 1 open task; fake team workflow `{ type: "completed", name: "Done" }` (the fleet signature).
2. Plan + apply once.
3. **Expect**: 14 issues created; the 13 checked issues carry state type `completed`; **zero** intents with status `indeterminate`; run `applied`, exit 0. Mixed checked/unchecked files land every task.
4. Regression pin: no port create payload ever carries `stateType: "done"`.

### Scenario 2 — adjacent-pair reorder converges with title+body (acceptance b; contracts/plan-entry-title-consistency.md)

1. Sync a two-adjacent-task file; swap the blocks (re-keys position-seeded identity — title AND section text change together, fleet signature `efcfcc6a+d5c1bcd0`-shaped).
2. Apply, re-plan, apply again if needed.
3. **Expect**: ≤ 2 rounds to zero-diff; both uuid-matched issues carry the NEW title and NEW body; run report shows a `title` mutation op for the re-keyed cells; plan entries with reason `title-changed` all carry `title` in `changedFields` or a `title-deferred:*` label (zero unlabeled disagreements — the 473-row class).

### Scenario 3 — loud containment, honest verdict (acceptance d; contracts/run-verdict-and-exit.md)

1. **Lost create**: force `TrackerConfigError` pre-dispatch (fake team missing the configured completion state, injected at the resolution seam).
   **Expect**: cell `failed`; intent `failed` (not `indeterminate`); zero reconcile queries; run `Outcome: degraded`; CLI exit **9**; Degradations section names the create; re-run after fixing config lands the task (replay allowed).
2. **Bounded-out channel**: prefer-newer conflict whose apply-time winner is tracker-newer, with `title` planned.
   **Expect**: conflict markers rendered; report line `title: planned, not applied`; `convergence-honesty` assertion `fail`; exit 9; next plan applies the title.
3. **Genuine crash window**: fake port drops the `issueCreate` response.
   **Expect**: unchanged posture — reconcile once, zero carriers ⇒ terminal `indeterminate`, replay permanently prohibited — but now reported `degraded`/exit 9 instead of bare `applied`.
4. **Clean control**: unchanged re-run of a converged repo ⇒ `applied`, exit 0, no Degradations section (byte-identical report).

### Scenario 4 — non-regression sweep (FR-009; scenario for lane/unchecked/conflict classes)

- Lane-labeled creates still dispatch `resolveLaneState(...).stateType` bit-identically; unchecked creates send no `stateType`; unresolved-conflict freeze, conflict description semantics, and skip actions unchanged; description-only drift never gains a title channel or deferral label.

## Fleet re-verification (post-release, external TLSIT fleet)

1. Release a **minor** containing this feature; fleet re-pins.
2. Lanes must turn green **without expectation changes**: three create-loss repos + depth-3 lane (383 tasks / 147 checked) ⇒ zero-diff vs approved baselines; five description-swap repos ⇒ zero-diff; checked-bootstrap and reorder lanes per scenarios 1–2; any degradation lane ⇒ degraded report + non-zero exit.
3. Any lane failing with a *bare applied* verdict while artifacts show a lost create ⇒ feature defect (SC-005 violation), not a fleet-expectation problem.

## Expected command outcomes

| Command | Success signal |
|---|---|
| `npm test` | all tiers green, coverage ≥ configured minimum |
| integration scenario 1 | 14/14 issues, 0 indeterminate intents |
| integration scenario 2 | ≤ 2 rounds, title mutation present in report |
| integration scenario 3 | exit 9 + `Outcome: degraded` + named findings |
| integration scenario 4 | artifacts byte-identical to pre-feature pins |
