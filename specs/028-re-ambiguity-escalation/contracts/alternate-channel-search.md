# Contract C11: Alternate-Channel Candidate Search (port capability amendment, additive)

**Owns**: the optional `Linear_Port` capability for candidate discovery during re-ambiguity recognition, its fake-port parity behavior, and the adoption safety rules around it.
**Consumers**: engine apply lane (recognition step), adapter implementers, contract-test suite.
**Amendment record**: `docs/contract-amendments.md` entry required (002 contract-change rule). Optional members only — existing frozen port behavior byte-unchanged.

## C11.1 Capability declaration

- C11.1.1 The adapter MAY declare capability `"issueCandidateSearch"`; the engine MUST check the declaration before use (Principle VII) and MUST NOT import transport types for it.
- C11.1.2 Port member (optional):
  `searchIssueCandidates?(q: { teamKey: string; project: string; title: string; limit: number }): Promise<IssueCandidate[]>` — exact-title predicate over the presentation title (026-decorated form); returns at most `limit` candidates; `IssueCandidate` exposes issue identity fields ONLY (id, title, createdAt, url) — never descriptions.

## C11.2 Resolution ladder (engine behavior)

1. Declared capability → one bounded `searchIssueCandidates` call (the failed identity-URL criterion is never re-run in this step).
2. Not declared → ONE run-shared bounded enumeration pass of the target container via the frozen `listIssues` scope filter (shared by all recognition candidates in the run; page-count-capped; NOT per-row).
3. Neither available/configured → recorded `skipped-no-capability`; proceed straight to the terminal.

## C11.3 Safety rules (non-negotiable)

- C11.3.1 Candidates NEVER adopt on candidate evidence: each candidate is confirmed via the durable identity carrier (`findIssuesByAttachmentUrl` / attachment scan); only `identityConfirmed === 1` adopts (027 reconciled-adoption posture, never recreated). 007 FR-004 intact: text/title matching proposes, attachment metadata confirms.
- C11.3.2 `identityConfirmed > 1` ⇒ existing multi-carrier permanent containment unchanged.
- C11.3.3 The channel is read-only: zero create/update/archive calls; standard non-create retry posture (Resilience clause); at most ONE attempt per row for its lifetime (contract C9.3.1).
- C11.3.4 Adoption through this channel marks `viaAlternateChannel` (contract C10.2) and treats the issue as pre-existing for title decoration (feature 026 exactly-once).

## C11.4 Fake-port parity (Principle VI)

- C11.4.1 `src/tracker/testing/fake-port.ts` implements the same member with scripted candidate results and request counting; shared contract suite (`tests/contract/port-candidate-search.test.ts`) exercises fake ↔ real semantics: scope filtering, title equality, `limit` enforcement, error mapping to the same R12 error classes.
- C11.4.2 Fake-world request counters expose per-method counts so reproduction tests assert: ≤ 1 candidate-search call per recognized row (or 1 shared enumeration per container/run in fallback mode) and ZERO create calls during recognition.

## C11.5 Skip posture

When the attempt is skipped (`skipped-no-capability`), the engine records the skip in the trail and terminates the row per C9.3 — the honesty contract (degradation + exit 9) never depends on the capability existing.
