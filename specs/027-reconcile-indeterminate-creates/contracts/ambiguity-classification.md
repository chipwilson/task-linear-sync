# Contract C1: Record-Time Ambiguity Classification

**Scope**: the create-intent ledger (`intents/<intentId>.json`) as written by
applying runs. Normative for FR-001, FR-002, FR-012 (record-time parts),
US4. Consumes: `contracts/cross-run-reconciliation.md` (C2) for recovery.

## C1.1 Classification rule

When a create attempt ends ambiguous (post-dispatch outcome unknown —
transport loss, throttled ambiguous response, or the create throwing
anything other than a named `TrackerConfigError`), the engine MUST record
`status: "indeterminate"` together with exactly one `ambiguityClass`:

| Carrier-probe outcome at record time | `ambiguityClass` | `resolution` written | Finding cause sentence |
|---|---|---|---|
| search completed, 0 carriers | `zero-carrier` | `re-resolvable` | the 0.9.0 sentence, unchanged (`no carrier reconciled`) |
| search completed, ≥2 carriers | `multi-carrier` | `permanently-contained` | the 0.9.0 sentence, unchanged (`N carriers share the canonical identity — integrity diagnostic`) |
| search FAILED (throttle/network/permission/limit) | `search-failure` | `re-resolvable` | NEW class-honest sentence naming the failure category; MUST NOT contain `no carrier reconciled` |

Every sentence MUST keep the substring `"outcome indeterminate"` (the
stable `kind` discriminator). A failed search MUST NEVER be recorded as, or
described as, a zero result.

## C1.2 Audit-quality cause

`ambiguityCause` and the finding `cause` are sanitized (tracker error
category + bounded, screened detail; zero credentials, zero raw payloads —
Principle I propagation screening applies). Each classification appends a
`transitions` entry `{ at, kind: "classified", cause }`.

## C1.3 Era rule (legacy records)

A row with `status: "indeterminate"` and **no** `ambiguityClass` is a
pre-feature record: it is never re-classified, never re-probed, never
re-dispatched, and every later run reproduces the 0.9.0 skip
byte-identically (`"prior create outcome indeterminate — replay permanently
prohibited (FR-012); subtree remains skipped"`). Rows written by this
feature's path always carry a class — era detection is by field presence
only.

## C1.4 Ledger invariants

- Rows are never deleted; `transitions` entries are append-only within a
  row; terminal `resolution` values are never rewritten.
- `multi-carrier` containment, once recorded, is permanent — no later
  observation (including one-carrier observations) lifts it.
- No run-report schema element other than the additive `reconciliations`
  field (C3) may change shape; the finding `kind` enum is frozen.

## C1.5 Enforcement

Unit: classification table incl. the failed-search branch (fake port
scripted failure on `findIssuesByAttachmentUrl`). Integration: US4
independent test — search-failure recorded, later success re-classifies
(1→adopt, 0→re-dispatch-eligible, ≥2→contain); persistent probe failure
stays degraded without consuming eligibility. Non-regression: the 025
multi-carrier and degraded-reporting suites stay green unmodified.
