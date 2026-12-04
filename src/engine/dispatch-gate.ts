/**
 * T018 [US2] — the shared pre-create carrier-uniqueness gate + the per-run
 * dispatch-claim registry (feature 030, contract C16;
 * specs/030-match-honesty-remediation/contracts/carrier-uniqueness-gate.md).
 *
 * The law (C16.1.1): NO apply path may issue an `issueCreate` whose canonical
 * (normalized presented) title already has an OBSERVED carrier in the same project —
 * per this run's carrier observations or this run's own claim registry. Every dispatch
 * leg (first create, 027 guarded re-dispatch / spawned intent, later-run re-attempt of an
 * ambiguous row of ANY class) passes through THIS function (C16.1.2); on block the row
 * follows ordinary classification (C16.1.3) — the routing lives in `apply.ts`, which
 * reuses the existing adopt / multi-carrier-containment / zero-carrier vocabularies
 * (C16.4.2: no new report field, finding kind, or exit code).
 *
 * Purity and determinism (C16.4.1, Principle IV): `checkCarrierGate` is a pure function
 * of the supplied observations + claims + input key — identical scripted inputs produce
 * identical decisions. The gate consumes ONLY observations the run already made (the
 * fresh apply-time tracker scan and the claim registry): it issues zero tracker requests
 * of its own. Absence is not a gate concept — a timed-out or failed search simply
 * contributes no observation; the EXISTING positive same-run absence proof (027/028)
 * remains the dispatch precondition (C16.1.4), so the gate never manufactures absence
 * and never blocks on a non-observation.
 *
 * Ownership exclusions (029 D12.2, frozen): a carrier this run's fresh match PAIRED TO
 * ANOTHER PLAN TASK is that task's legitimate carrier — distinct plan tasks may each
 * hold a carrier even when their decorated titles normalize equal (the frozen 027/028/
 * 029 re-dispatch lanes depend on it). Such carriers never block; a carrier paired to
 * the INPUT task (or left unmapped by pairing) is an observed carrier for the title and
 * DOES block — the blocked dispatch routes to classification, which adopts / contains.
 *
 * The claim registry (C16.2) is per-run, keyed `(targetTeamKey, targetProject,
 * normalizedPresentedTitle)` (the same `normalizeTitle` comparison form as the title
 * channel), lives only inside the run context, is NEVER persisted, and has zero
 * cross-run coupling. A claimed canonical title cannot be claimed again THIS run
 * (kills same-run double-dispatch, C16.2.2); the second claimer routes to classification.
 */
import { normalizeTitle } from "../matching/normalize.js";

/** One carrier candidate OBSERVED by the run (identity-blind title evidence is enough —
 * the gate asks only "does this canonical title already have a carrier in the project?").
 * `detail` carries the caller's payload through untouched (apply.ts parks the IssueView). */
export interface CarrierGateObservation<TDetail = unknown> {
  readonly issueId: string;
  readonly teamKey: string;
  /** The issue's RESOLVED project id (compare against the resolved dispatch target). */
  readonly projectId: string;
  readonly title: string;
  /** Set when this run's fresh match paired the issue to a plan task (ownership signal). */
  readonly pairedTaskUuid?: string;
  readonly detail?: TDetail;
}

/** Per-run dispatch-claim registry value. */
export interface DispatchClaim {
  readonly intentId: string;
}

/** Per-run gate state: the observation ledger + the claim registry. NEVER persisted. */
export interface CarrierGateRunState<TDetail = unknown> {
  /** Carrier observations gathered so far THIS run (fresh scan; grows only via seeding). */
  readonly observations: Array<CarrierGateObservation<TDetail>>;
  /** Canonical-title dispatch claims granted so far THIS run (C16.2.1). */
  readonly claims: Map<string, DispatchClaim>;
}

export function newCarrierGateRunState<TDetail = unknown>(): CarrierGateRunState<TDetail> {
  return { observations: [], claims: new Map<string, DispatchClaim>() };
}

/** The C16.2.1 registry key: `(targetTeamKey, targetProject, normalizedPresentedTitle)`. */
export function carrierGateKey(teamKey: string, project: string, normalizedPresentedTitle: string): string {
  return `${teamKey}\u0000${project}\u0000${normalizedPresentedTitle}`;
}

/** The gate's comparison form — the SAME `normalizeTitle` the title channel uses. */
export function canonicalTitleOf(title: string): string {
  return normalizeTitle(title);
}

export interface CarrierGateInput {
  readonly teamKey: string;
  /** The dispatch target project, RESOLVED to the issue-side project id. */
  readonly project: string;
  readonly normalizedPresentedTitle: string;
  /** The dispatching task — carriers paired to a DIFFERENT plan task are siblings. */
  readonly taskUuid: string;
}

export type CarrierGateDecision<TDetail = unknown> =
  | { readonly decision: "allow" }
  | {
      readonly decision: "block";
      /** The blocking carriers (possibly empty when ONLY a same-run claim blocks). */
      readonly carriers: readonly CarrierGateObservation<TDetail>[];
      /** True when the run's own claim registry contributed to the block (C16.2.2). */
      readonly claimed: boolean;
    };

/**
 * C16.1.1 + C16.2.2 — the single gate function. Pure: reads NOTHING outside its
 * arguments, records NOTHING, issues no requests. A title is BLOCKED when the run has
 * observed any same-project issue whose canonical title collides — except issues
 * paired to another plan task (legitimate sibling carriers, 029 D12.2) — or when the
 * run has already claimed the canonical title for a dispatched create.
 */
export function checkCarrierGate<TDetail = unknown>(
  observations: Iterable<CarrierGateObservation<TDetail>>,
  claims: ReadonlyMap<string, DispatchClaim>,
  input: CarrierGateInput,
): CarrierGateDecision<TDetail> {
  const blocking: CarrierGateObservation<TDetail>[] = [];
  for (const observation of observations) {
    if (observation.teamKey !== input.teamKey || observation.projectId !== input.project) continue;
    if (canonicalTitleOf(observation.title) !== input.normalizedPresentedTitle) continue;
    if (observation.pairedTaskUuid !== undefined && observation.pairedTaskUuid !== input.taskUuid) continue;
    blocking.push(observation);
  }
  if (blocking.length > 0) return { decision: "block", carriers: blocking, claimed: false };
  if (claims.has(carrierGateKey(input.teamKey, input.project, input.normalizedPresentedTitle))) {
    // C16.2.2 — the canonical title is already claimed by THIS run's own dispatched
    // create; no other intent may create it again this run. Classification observes the
    // just-created carrier on this or a later run — never a blind second create.
    return { decision: "block", carriers: [], claimed: true };
  }
  return { decision: "allow" };
}

/** Grant the canonical-title dispatch claim BEFORE the create is dispatched (C16.2.1). */
export function claimDispatch(claims: Map<string, DispatchClaim>, key: string, intentId: string): void {
  claims.set(key, { intentId });
}

/**
 * Release a claim when the dispatch DEFINITELY did not land: a nothing-dispatched
 * pre-dispatch refusal, or a crash-window row whose record-time observation classified
 * ZERO carriers (the identity channel proved nothing landed). Landed or unobserved
 * (search-failure) outcomes KEEP the claim — an unproven outcome never re-opens the
 * title in the same run (C16.1.4 posture, mirrored on the registry).
 */
export function releaseDispatchClaim(claims: Map<string, DispatchClaim>, key: string, intentId: string): void {
  const holder = claims.get(key);
  if (holder !== undefined && holder.intentId === intentId) claims.delete(key);
}
