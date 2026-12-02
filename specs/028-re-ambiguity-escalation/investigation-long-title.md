# Investigation: deterministic re-ambiguity on a ~300-character title (feature 028, US3 / T022)

Status: **client-path audit complete**; the end-state contract is enforced by
`tests/integration/long-title-determinism.test.ts`. The one step requiring live
credentials (the real-tracker probe of the single suspected row) is maintainer-gated.

## The symptom (fleet)

One row, six weeks, twenty-eight identical applies. Every apply dispatches the create
for a task whose derived title is ~300 characters, every dispatch ends
outcome-indeterminate, every carrier search says zero, nothing ever converges. The
operators cannot tell whether a carrier exists, and the report describes each run like
a first-time accident.

## Audit of the v0.11.0 client paths (code read, `v0.11.0`)

| Path | Finding |
| --- | --- |
| Title derivation + length | `build.ts` derives `${featureName}: ${taskTitle}` with **no client-side truncation or clamping**; the adapter sends the title verbatim as a GraphQL variable. The ~300-char fixture title dispatches at 311 characters (verified in the test). A long title therefore does not, by itself, introduce any client-side nondeterminism: the payload bytes are identical on every run (deterministic ordering, `stableUuid`-derived identity, deterministic decoration). |
| Attachment identity | The identity attachment URL is derived from the task's stable UUID — fully deterministic. A zero-carrier classification on every run means the *identity-URL* query genuinely returns nothing: no client-side lookup bug. |
| Retry posture | Creates are "mutations with unknown commit" and are **never transport-retried** (007 R7). An ambiguous wire shape (timeout mid-request, dropped response) therefore ends the attempt indeterminate BY DESIGN — correct, but historically reported as a fresh finding every run with no cross-run linkage: that reporting gap is exactly what made the fleet loop look like a recurring first-time accident. |
| Idempotency | The tracker API shape offers no client idempotency token for creates, so a deterministically re-ambiguating create cannot be de-duplicated client-side; containment + honest escalation is the only sound response (spec Assumption). |

**Root-cause statement:** the client cannot deterministically *re-ambiguate* a create
on title length alone — the payload is deterministic and the ambiguity comes from the
wire/tracker side of each attempt. What the client *can* (and before 028 did not) fix
is the diagnosis: repeating the first-time narrative forever, re-probing forever, and
never giving the operator an actionable, stable verdict. That is the defect 028 closes.

## The two sanctioned end states (spec FR-010) — and their tests

End state **(a) deterministic landing**: definite nothing-dispatched failures (the 025
recognized-rejection class) keep the replay-allowed posture — no ambiguity is recorded,
the next run re-attempts and lands. `long-title-determinism.test.ts` (a) exercises this
with the long title: run 2 definite refusal → run 3 confirmed-created, no terminal.

End state **(b) reported-as-reproducible**: ambiguous wire shapes drive the 028 ladder —
recognition on the second identical observation → one bounded alternate-channel search →
frozen `contained-reambiguated` with the actionable cause
(`… reproducible — observed 2 times (028 re-ambiguity; never transient)`). Every later
run repeats the identical cell byte-stably with **zero** port calls for the row.
`long-title-determinism.test.ts` (b) exercises runs 1–6 with exactly the two sanctioned
dispatches; the ten-apply fleet-scale shape is in `tests/integration/reambiguous-create-lane.test.ts`.

A run set that ends in NEITHER state — an unexplained first-time-style repeat after two
identical observations — is structurally unreachable: recognition runs inside the
guarded attempt's classification (D3), so the second identical ambiguous outcome always
either confirms/heals or terminates.

## Pending maintainer step (T023, credential-gated)

Probe the single suspected row against the live tracker: exact derived title + the
identity attachment URL. Expected outcome per this audit: either a carrier exists that
the identity URL does not reference (creation committed, attachment write lost — the
alternate-channel confirmation path) or nothing exists (the tracker deterministically
drops/fails the create — end state (b) is what the fleet will see after upgrade, with
the terminal + report pointing at the tracker-side cause). Execute with the maintainer's
explicit approval before the fix deploys; the row's frozen terminal does not need to be
lifted either way (the ledger records the truth; the probe informs tracker-side cleanup).
