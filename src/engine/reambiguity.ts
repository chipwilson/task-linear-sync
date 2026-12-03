/**
 * 028 — re-ambiguity recognition and the bounded alternate channel
 * (specs/028-re-ambiguity-escalation: research D2–D5/D7; contracts C9/C10/C11).
 *
 * The engine's posture: an ambiguous create whose guarded re-dispatch (or crashed
 * guarded attempt) re-observes the SAME ambiguity class the row already recorded is NOT
 * a first-time transient — it is a REPRODUCIBLE condition. Recognition appends the
 * observation + count atomically (state/intent.ts), runs the ONE bounded alternate-channel
 * attempt (C11 — candidates only propose, the durable identity carrier confirms), then
 * terminates the row `contained-reambiguated` (frozen: never re-probed, never reopened —
 * clarification 2026-12-02) or adopts the confirmed carrier (never recreated).
 * Honesty is unchanged: the row still degrades, the run still exits 9.
 */
import type { AlternateChannelAttempt, ContainmentEvidence, CreateIntent, CreateIntentAmbiguityClass, ReAmbiguityAttributes } from "../domain/run-records.js";
import type { EngineDependencies } from "../ports/engine.js";
import type { IssueView } from "../ports/linear-port.js";
import { readCreateIntent, recordReAmbiguityObservation } from "../state/intent.js";
import { canonicalAttachmentUrl } from "../urls/attachment-url.js";

export type { ReAmbiguityAttributes } from "../domain/run-records.js";

/** Per-run state: shared enumeration pass (C11.2.2) + findings attachment for the report. */
export interface ReAmbiguityRunState {
  /** `teamKey|projectId` → title-matchable issues gathered by the ONE shared pass. */
  readonly enumeration: Map<string, IssueView[]>;
  readonly enumerationDone: Set<string>;
  /** taskUuid → additive degradation attributes for this run's projection. */
  readonly findings: Map<string, ReAmbiguityAttributes>;
  /**
   * 029 C14.2.3 — intents whose ONE alternate-channel attempt is SPENT this run.
   * The channel is re-granted per un-containment/termination EVENT (a new run, or a
   * distinct intent, starts fresh) while AT MOST ONE channel attempt per intent per
   * run holds under ALL paths, retry cycles included (C12.4.3, Q2 bound).
   */
  readonly channelSpent: Set<string>;
}

export function newReAmbiguityRunState(): ReAmbiguityRunState {
  return { enumeration: new Map(), enumerationDone: new Set(), findings: new Map(), channelSpent: new Set() };
}

/** C10.1.4 — the non-matching cause clause appended to a reproducible failure. */
export function reproducibleClause(count: number): string {
  return ` — reproducible — observed ${count} times (028 re-ambiguity; never transient)`;
}

/**
 * D2 — recognition fires only on class EQUALITY. Zero-carrier equality terminates after
 * the alternate channel; search-failure equality ANNOTATES but never terminates (an
 * unobserved probe must not harden — 027 US4 AC3 stands); anything else is first-time.
 */
export function isReAmbiguity(
  parentClass: CreateIntentAmbiguityClass | undefined,
  observedClass: CreateIntentAmbiguityClass,
): boolean {
  return parentClass !== undefined && parentClass === observedClass;
}

/** The guarded-attempt parent's recorded class (C9.1.2 link target); undefined ⇒ first-time. */
export async function recordedClassOf(deps: EngineDependencies, row: CreateIntent): Promise<CreateIntentAmbiguityClass | undefined> {
  if (row.spawnedFromIntentId === undefined) return undefined;
  const parent = await readCreateIntent(deps.state, row.spawnedFromIntentId);
  return parent?.ambiguityClass;
}

/** Attributes carried by a re-ambiguous row for the per-run projection (zero tracker reads). */
export function rowReAmbiguityAttributes(row: CreateIntent): ReAmbiguityAttributes | undefined {
  if (row.reAmbiguous !== true || row.ambiguityClass === undefined) return undefined;
  return {
    intentId: row.intentId,
    reAmbiguityCount: row.reAmbiguityCount ?? 2,
    ambiguityClass: row.reAmbiguity?.originalClass ?? row.ambiguityClass,
    attemptCount: 2,
    ...(row.terminal !== undefined ? { terminal: row.terminal } : {}),
  };
}

// ───────────────────────────────────────────────── alternate channel (C11)

/** Candidate identity confirmation: ≤ pages walked per candidate, ≤ candidates confirmed. */
const CONFIRM_PAGE_CAP = 3;
const CANDIDATE_CAP = 5;
const SEARCH_LIMIT = 10;
/** Issues consumed by ONE shared enumeration pass per container per run (C11.2.2 cap). */
const ENUMERATION_ISSUE_CAP = 2000;

export interface AlternateChannelResult extends AlternateChannelAttempt {
  /** Set exactly when `outcome === "adopted"` — the IDENTITY-CONFIRMED carrier (C11.3.1). */
  readonly carrier?: IssueView;
}

/** The title actually dispatched (screened presentation title — what a candidate would carry). */
function dispatchedTitle(deps: EngineDependencies, presentedTitle: string): string {
  return deps.screener.screen(presentedTitle).output;
}

/** C11.2.1/2.2 — candidate discovery: declared capability search, else ONE shared bounded enumeration. */
async function discoverCandidates(
  deps: EngineDependencies,
  runState: ReAmbiguityRunState,
  teamKey: string,
  project: string,
  title: string,
): Promise<{ candidates: Array<{ id: string; title: string }> } | { failed: true }> {
  try {
    if (typeof deps.port.searchIssueCandidates === "function") {
      const found = await deps.port.searchIssueCandidates({ teamKey, project, title, limit: SEARCH_LIMIT });
      return { candidates: found.slice(0, CANDIDATE_CAP).map((c) => ({ id: c.id, title: c.title })) };
    }
    const scopeKey = `${teamKey}|${project}`;
    if (!runState.enumerationDone.has(scopeKey)) {
      runState.enumerationDone.add(scopeKey);
      const bucket = runState.enumeration.get(scopeKey) ?? [];
      // ONE shared pass per container per run; the frozen listIssues scope filters per team.
      const team = deps.config.teams[teamKey];
      const scope = {
        teamKeys: [teamKey],
        perTeam: {
          [teamKey]: {
            projects: team?.projects ?? [project],
            ignoredStateTypes: team?.workflowStates.ignoredTypes ?? ["canceled", "duplicate"],
          },
        },
        pageSize: deps.config.pageSize,
      };
      let consumed = 0;
      for await (const issue of deps.port.listIssues(scope)) {
        if (consumed++ >= ENUMERATION_ISSUE_CAP) break;
        bucket.push(issue);
      }
      runState.enumeration.set(scopeKey, bucket);
    }
    const matchTitle = title;
    const matches = (runState.enumeration.get(scopeKey) ?? []).filter((i) => i.title === matchTitle);
    return { candidates: matches.slice(0, CANDIDATE_CAP).map((i) => ({ id: i.id, title: i.title })) };
  } catch {
    return { failed: true };
  }
}

/** C11.3.1 — candidates only PROPOSE: the durable identity carrier confirms (007 FR-004). */
async function confirmCarrier(deps: EngineDependencies, candidateId: string, uuid: string): Promise<IssueView | undefined> {
  const canonical = canonicalAttachmentUrl(deps.config, uuid);
  let cursor: string | null | undefined = undefined;
  for (let page = 0; page < CONFIRM_PAGE_CAP; page++) {
    const slice = await deps.port.listAttachments(candidateId, cursor ?? null);
    if (slice.items.some((att) => att.url === canonical)) {
      return (await deps.port.getIssue(candidateId)) ?? undefined;
    }
    cursor = slice.nextCursor;
    if (cursor === null || cursor === undefined) break;
  }
  return undefined;
}

/**
 * C11 — the ONE bounded alternate-channel attempt for a recognized row: ladder
 * (capability search → shared enumeration → skip), then identity confirmation of every
 * candidate. Exactly one confirmed carrier may be adopted (C11.3.1); more keep the
 * multi-carrier posture (C11.3.2); zero/failure report honestly (C11.5). Read-only:
 * the channel never dispatches (C11.3.3).
 */
export async function runAlternateChannel(
  deps: EngineDependencies,
  runState: ReAmbiguityRunState,
  uuid: string,
  intentId: string,
  presentedTitle: string,
  teamKey: string,
  project: string,
): Promise<AlternateChannelResult> {
  const attemptedAt = deps.clock.now().toISOString();
  // 029 C14.2.3 — the Q2 bound: ONE channel attempt per intent per RUN, enforced at
  // the single channel entry so it holds under ALL paths (retry cycles included).
  // A spent intent is honestly skipped — zero port calls, no carrier, no hardening.
  if (runState.channelSpent.has(intentId)) {
    return { attemptedAt, channel: "skipped-no-capability", candidates: 0, identityConfirmed: 0, outcome: "skipped" };
  }
  runState.channelSpent.add(intentId);
  const channel = typeof deps.port.searchIssueCandidates === "function" ? "capability-search" : "container-enumeration";
  const title = dispatchedTitle(deps, presentedTitle);
  const discovery = await discoverCandidates(deps, runState, teamKey, project, title);
  if ("failed" in discovery) {
    // C11.2: a capability failure reports as a failed search; when NO channel is
    // available at all (undeclared + unenumerable container) the skip is recorded (C11.5).
    return {
      attemptedAt,
      channel: channel === "capability-search" ? "capability-search" : "skipped-no-capability",
      candidates: 0,
      identityConfirmed: 0,
      outcome: channel === "capability-search" ? "search-failed" : "skipped",
    };
  }
  try {
    const confirmed: IssueView[] = [];
    for (const candidate of discovery.candidates) {
      const carrier = await confirmCarrier(deps, candidate.id, uuid);
      if (carrier !== undefined) confirmed.push(carrier);
    }
    if (confirmed.length === 1) return { attemptedAt, channel, candidates: discovery.candidates.length, identityConfirmed: 1, outcome: "adopted", carrier: confirmed[0]! };
    if (confirmed.length > 1) return { attemptedAt, channel, candidates: discovery.candidates.length, identityConfirmed: confirmed.length, outcome: "contained-multi-carrier" };
    return { attemptedAt, channel, candidates: discovery.candidates.length, identityConfirmed: 0, outcome: "no-confirmation" };
  } catch {
    return { attemptedAt, channel, candidates: discovery.candidates.length, identityConfirmed: 0, outcome: "search-failed" };
  }
}

// ─────────────────────────────────────────────────────────── recognition

export type RecognitionResult =
  | { kind: "first-time" }
  | { kind: "annotated"; attrs: ReAmbiguityAttributes }
  | { kind: "terminated"; attrs: ReAmbiguityAttributes }
  | { kind: "adopted"; carrier: IssueView; attrs: ReAmbiguityAttributes }
  /** C11.3.2 — the channel evidence shows >1 identity-confirmed carriers: unchanged multi-carrier permanent containment (never a re-ambiguity label). */
  | { kind: "multi-carrier-contained" };

/**
 * Recognition at the guarded attempt's classification point (FR-001/FR-003, C9.3):
 * class equality ⇒ alternate channel (zero-carrier only) ⇒ adoption OR frozen terminal,
 * every durable write through the ONE atomic recorder (D7). Anything but equality falls
 * back to the 027 posture byte-for-byte.
 */
export async function recognizeGuardedAmbiguity(
  deps: EngineDependencies,
  runState: ReAmbiguityRunState,
  args: {
    row: CreateIntent;
    uuid: string;
    runId: string;
    parentClass: CreateIntentAmbiguityClass | undefined;
    observedClass: Extract<CreateIntentAmbiguityClass, "zero-carrier" | "search-failure">;
    observationKind: string;
    /** Cause recorded on the row (sanitized/screened by the caller). */
    baseCause: string;
    presentedTitle: string;
    teamKey: string;
    project: string;
    /**
     * 029 D2 — the containment-evidence inputs known only at the apply site: the
     * normalized collision title(s) from the CURRENT plan (excluding the row's own title)
     * and the plan location. Consumed ONLY by the zero-carrier terminal write, which
     * records the additive `containment` block exactly once (C12.1.1); the recorder never
     * re-derives titles (no tracker probing, no similarity — FR-012).
     */
    containment?: {
      readonly collisionTitles: readonly string[];
      readonly file?: string;
      readonly line?: number;
    };
  },
): Promise<RecognitionResult> {
  if (!isReAmbiguity(args.parentClass, args.observedClass) || args.parentClass === undefined) return { kind: "first-time" };

  if (args.observedClass === "search-failure") {
    // D2: recurring search failure annotates the trail + count, NEVER terminates (027 rule:
    // unobserved evidence never hardens; there is nothing for the alternate channel to find).
    const updated = await recordReAmbiguityObservation(deps.state, args.row.intentId, {
      runId: args.runId,
      observationKind: args.observationKind,
      class: args.observedClass,
      trigger: "guarded-redispatch-carrier-search",
      originalClass: args.parentClass,
      linkedIntentId: args.row.spawnedFromIntentId,
      patch: {
        status: "indeterminate",
        ambiguityClass: "search-failure",
        resolution: "permanently-contained",
        ambiguityCause: args.baseCause,
      },
      transition: {
        kind: "re-ambiguity-observed",
        cause: "recurring search-failure observation annotated (count only) — never terminates (028 D2); born row stays permanently contained (027 FR-007)",
      },
    });
    return { kind: "annotated", attrs: attributes(updated, args.row.intentId, args.parentClass) };
  }

  // zero-carrier equality: ONE bounded alternate-channel attempt BEFORE terminating (FR-003 order).
  const attempt = await runAlternateChannel(deps, runState, args.uuid, args.row.intentId, args.presentedTitle, args.teamKey, args.project);
  if (attempt.outcome === "adopted" && attempt.carrier !== undefined) {
    const carrier = attempt.carrier;
    const updated = await recordReAmbiguityObservation(deps.state, args.row.intentId, {
      runId: args.runId,
      observationKind: args.observationKind,
      class: args.observedClass,
      trigger: "guarded-redispatch-carrier-search",
      originalClass: args.parentClass,
      linkedIntentId: args.row.spawnedFromIntentId,
      alternateChannel: stripCarrier(attempt),
      patch: {
        status: "reconciled",
        resolution: "reconciled-by-adoption",
        ambiguityCause: `re-ambiguity alternate channel found the identity-confirmed carrier (${carrier.id}) — adopted, never recreated (028 US2)`,
      },
      transition: {
        kind: "reconciled-by-adoption",
        cause: `re-ambiguity recognized; alternate channel (${attempt.channel}) confirmed exactly one carrier (${carrier.id}) — adopted with no create (C11.3.1)`,
      },
    });
    return { kind: "adopted", carrier, attrs: attributes(updated, args.row.intentId, args.parentClass) };
  }
  if (attempt.outcome === "contained-multi-carrier") {
    // C11.3.2 — the channel proves >1 identity-confirmed carriers: the UNCHANGED
    // multi-carrier permanent containment, with the attempt recorded in the trail
    // (non-counting, C9.2.4). Never a `contained-reambiguated` terminal.
    await recordReAmbiguityObservation(deps.state, args.row.intentId, {
      runId: args.runId,
      observationKind: "guarded-redispatch-carrier-search",
      class: args.observedClass,
      trigger: "guarded-redispatch-carrier-search",
      originalClass: args.parentClass,
      linkedIntentId: args.row.spawnedFromIntentId,
      alternateChannel: stripCarrier(attempt),
      countObservation: false,
      patch: {
        status: "indeterminate",
        ambiguityClass: "multi-carrier",
        resolution: "permanently-contained",
        ambiguityCause: `alternate channel confirmed ${attempt.identityConfirmed} identity carriers — duplicate hazard: permanently contained (C11.3.2)`,
      },
      transition: {
        kind: "contained",
        cause: `re-ambiguity alternate channel confirmed ${attempt.identityConfirmed} carriers — multi-carrier permanent containment unchanged (C11.3.2), never recreated`,
      },
    });
    return { kind: "multi-carrier-contained" };
  }

  const cause = `${args.baseCause}${reproducibleClause((args.row.reAmbiguityCount ?? 1) + 1)}`;
  const updated = await recordReAmbiguityObservation(deps.state, args.row.intentId, {
    runId: args.runId,
    observationKind: args.observationKind,
    class: args.observedClass,
    trigger: "guarded-redispatch-carrier-search",
    originalClass: args.parentClass,
    linkedIntentId: args.row.spawnedFromIntentId,
    alternateChannel: stripCarrier(attempt),
    patch: {
      status: "indeterminate",
      ambiguityClass: "zero-carrier",
      resolution: "permanently-contained",
      ambiguityCause: cause,
      terminal: "contained-reambiguated",
      // 029 D2 — structured containment evidence written at THE zero-carrier terminal
      // write, exactly once, never re-pointed (the recorder enforces C12.1.1). Presence
      // is the post-029 era marker (D8); machine data, never prose (ambiguityCause untouched).
      containment: containmentEvidence(deps, args),
    },
    transition: {
      kind: "contained-reambiguated",
      cause: `identical zero-carrier ambiguity re-observed on the guarded attempt — reproducible failure; alternate channel outcome '${attempt.outcome}'; row frozen (never re-probed, never reopened) — exit 9 honesty intact (028 US1)`,
    },
  });
  return { kind: "terminated", attrs: attributes(updated, args.row.intentId, args.parentClass) };
}

function stripCarrier(attempt: AlternateChannelResult): AlternateChannelAttempt {
  const { carrier: _carrier, ...rest } = attempt;
  return rest;
}

/**
 * 029 D2/C12.1 — assemble the `containment` evidence block at the zero-carrier terminal
 * write: the screened dispatched title, the caller-supplied normalized collision titles
 * (stable-sorted, deduplicated copy — frozen history), the durable plan reference, and
 * the injected-clock containment stamp. V1 by construction: this is the ONLY call site,
 * and it lives on the zero-carrier termination path.
 */
function containmentEvidence(
  deps: EngineDependencies,
  args: {
    uuid: string;
    runId: string;
    presentedTitle: string;
    containment?: { readonly collisionTitles: readonly string[]; readonly file?: string; readonly line?: number };
  },
): ContainmentEvidence {
  const collisionTitles = [...new Set(args.containment?.collisionTitles ?? [])].sort();
  return {
    class: "zero-carrier",
    dispatchedTitle: dispatchedTitle(deps, args.presentedTitle),
    collisionTitles,
    planRef: {
      taskUuid: args.uuid,
      ...(args.containment?.file !== undefined ? { file: args.containment.file } : {}),
      ...(args.containment?.line !== undefined ? { line: args.containment.line } : {}),
    },
    containedAt: deps.clock.now().toISOString(),
    containedRunId: args.runId,
  };
}

function attributes(row: CreateIntent, intentId: string, originalClass: CreateIntentAmbiguityClass): ReAmbiguityAttributes {
  return {
    intentId,
    reAmbiguityCount: row.reAmbiguityCount ?? 2,
    ambiguityClass: row.reAmbiguity?.originalClass ?? originalClass,
    attemptCount: 2,
    ...(row.terminal !== undefined ? { terminal: row.terminal } : {}),
  };
}
