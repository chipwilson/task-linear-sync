/**
 * 029 — the remediation path for permanently-contained zero-carrier ambiguity
 * (specs/029-zero-carrier-remediation: contracts C13/C14; research D1–D8).
 *
 * Three surfaces live here, sharing one rule set:
 *
 *  1. `evaluateUncontainment` (C14.1) — the PURE trigger evaluator: row evidence +
 *     the CURRENT plan's derived normalized titles + runId in, `UncontainmentDecision`
 *     out. No tracker access, no clock, no environment. Only the gated apply lane ever
 *     calls it (C14.1.2); legacy and multi-carrier rows always decide "remain contained"
 *     (C14.1.5, FR-010, clarification Q3).
 *  2. The `containments` report projection (C13.1) — escalation and accounting built
 *     from DURABLE ledger rows joined to the current plan: zero tracker reads, present
 *     iff ≥1 contained intent is observable, ABSENT (not empty) otherwise (FR-011).
 *  3. the C14.3 operator release surface lives in `release.ts` (single writer,
 *     clean precondition diagnostics, ONE ledger append per explicit invocation).
 */
import type { Plan, PlanTaskEntry } from "../domain/plan.js";
import type { ContainmentCarrier, ContainmentEvidence, CreateIntent, UncontainmentTrigger } from "../domain/run-records.js";
import type { EngineDependencies } from "../ports/engine.js";
import type { RunContainments } from "./report.js";
import { normalizeTitle } from "../matching/normalize.js";
import { listAllIntents, pendingReleaseOf } from "../state/intent.js";

// ─────────────────────────────── C14.1 — the pure trigger evaluator

/** One current-plan derived title (the exact derivation title matching uses). */
export interface CurrentPlanDerivedTitle {
  readonly taskUuid: string;
  /** The plan's derived PRESENTATION title for the task (matching profile input). */
  readonly title: string;
  /** The task's feature decoration, when any (same opts matching passes). */
  readonly featureName?: string;
}

/** C14.1.1 / data-model §4 — pure decision output; recomputed per gated apply. */
export interface UncontainmentDecision {
  readonly uncontain: boolean;
  readonly trigger?: UncontainmentTrigger;
  readonly proof: {
    readonly currentTitle: string;
    readonly stillColliding: boolean;
    readonly pendingReleaseKey?: string;
  };
}

/** The matching-profile normalization of one derived title (same profile, no new rule). */
function matchingNorm(entry: CurrentPlanDerivedTitle): string {
  return normalizeTitle(entry.title, entry.featureName !== undefined ? { featureName: entry.featureName } : {});
}

/**
 * 030 (V3, C17.1.2) — the row's NEWEST evidence snapshot: `class` plus collision
 * titles plus the carrier set. Eligibility and escalation read THIS, never the
 * frozen top-level block (029 FR-005 discipline, widened for the multi-carrier
 * evidence). `carriers` is present only on multi-carrier snapshots (V1).
 */
export interface NewestContainmentSnapshot {
  readonly class: "zero-carrier" | "multi-carrier";
  readonly collisionTitles: readonly string[];
  readonly carriers?: readonly ContainmentCarrier[];
  /** 030 T033 (C17.3.1) — the snapshot's own dispatched title: the lineage anchor the
   *  multi-carrier evidence-change rule compares its carriers against. */
  readonly dispatchedTitle?: string;
  /** 030 T036 (C17.5.2) — set on the snapshot produced by a `reclassified-zero-carrier`
   *  entry: the class transition that opened 029's exits for a multi-carrier row. */
  readonly reclassified?: boolean;
}

/** Snapshot view of one stored `ContainmentEvidence` (absent ⇒ omitted, never `undefined` keys). */
function snapshotOf(evidence: ContainmentEvidence): NewestContainmentSnapshot {
  return {
    class: evidence.class,
    collisionTitles: evidence.collisionTitles,
    ...(evidence.carriers !== undefined ? { carriers: evidence.carriers } : {}),
    dispatchedTitle: evidence.dispatchedTitle,
  };
}

/** Shared newest-first resolution (one rule for both accessors): the LATEST
 *  `retry-cycle-recontained` evidence wins, then a `reclassified-zero-carrier`
 *  entry (C17.5/§3 — from it on the newest snapshot is zero-carrier, no carriers),
 *  else the first containment's frozen block; undefined for legacy rows. */
/** Strict TRAIL-snapshot scan (030 C18.1.1): resolves ONLY from `retry-cycle-recontained`
 *  / `reclassified-zero-carrier` trail entries — never falls back to the containment
 *  block (the block is recorded history; the class of record may not silently derive
 *  from it — C18.1.3 keeps 029 semantics for rows without trail snapshots). */
function newestTrailSnapshot(row: CreateIntent): NewestContainmentSnapshot | undefined {
  let latest: NewestContainmentSnapshot | undefined;
  for (const entry of row.trail ?? []) {
    if ("kind" in entry && entry.kind === "retry-cycle-recontained" && entry.evidence !== undefined) {
      latest = snapshotOf(entry.evidence);
    } else if ("kind" in entry && entry.kind === "reclassified-zero-carrier") {
      latest = { class: "zero-carrier", collisionTitles: entry.evidence.collisionTitles, reclassified: true };
    }
  }
  return latest;
}

function newestEvidenceSnapshot(row: CreateIntent): NewestContainmentSnapshot | undefined {
  return newestTrailSnapshot(row) ?? (row.containment !== undefined ? snapshotOf(row.containment) : undefined);
}

/** Newest stored evidence snapshot for the evaluator lane (C12.4.2/C14.1, 030-widened):
 *  resolves `class` AND `carriers` from the newest trail snapshot when present. */
export function newestSnapshot(row: CreateIntent): NewestContainmentSnapshot | undefined {
  return newestEvidenceSnapshot(row);
}

/** True when the row's RECORDED evidence shows a standing collision: the newest
 *  snapshot is NON-EMPTY. Capture sites record collision titles ONLY when a sibling
 *  actually collided at containment time (data-model §2 "observed in collision"), so a
 *  non-empty snapshot IS the recorded collision. Absent a recorded collision a source
 *  edit cannot have REMOVED one — evidence-change never applies (clarification Q1: the
 *  trigger is the collision's disappearance, not its absence). */
function recordedCollision(row: CreateIntent): boolean {
  return (newestSnapshot(row)?.collisionTitles.length ?? 0) > 0;
}

/** True when the row records a `reclassified-zero-carrier` transition (C17.5): from it
 *  on, 029's ZERO-carrier rules govern the row even though the row body keeps its
 *  recorded multi-carrier class as history (V4, C17.5.2). */
export function reclassifiedToZeroCarrier(row: CreateIntent): boolean {
  return (row.trail ?? []).some((e) => "kind" in e && e.kind === "reclassified-zero-carrier");
}

/** One comparison form shared by plan titles and recorded carrier titles (same
 *  normalization profile, no new rule — C17.3.1). */
function normTitle(title: string, entry: CurrentPlanDerivedTitle): string {
  return normalizeTitle(title, entry.featureName !== undefined ? { featureName: entry.featureName } : {});
}

/**
 * C17.3.1 lineage guard — the multi-carrier evidence-change rule governs TITLE-COLLISION
 * carriers only: at least one recorded carrier's title must normalize-equal to the
 * dispatched title the snapshot's carriers came from. Identity-duplicate carriers (027
 * reconcile shape: same attachment, their own titles) never shared the row's title, so
 * renaming cannot have "removed the row from the collision set" — an always-firing rule
 * there would re-probe a contained row EVERY run, violating the zero-request invariant
 * (FR-014, D10). Those rows keep the 0.13.0 frozen posture; operator-release stays open.
 */
function titleCollisionLineage(snap: NewestContainmentSnapshot): boolean {
  if (snap.dispatchedTitle === undefined) return false;
  const anchor = normalizeTitle(snap.dispatchedTitle, {});
  return (snap.carriers ?? []).some((c) => normalizeTitle(c.title, {}) === anchor);
}

/**
 * C14.1/C12.2.2 — decide whether THIS gated run may lift the containment.
 * Guards (all decide "remain contained", escalations still render): legacy row without
 * the `containment` block (Q3); non-zero-carrier class (FR-010); a row that is not a
 * frozen permanently-contained containment; and a contained task ABSENT from the current
 * plan (no current evidence to evaluate — honesty posture: remain contained).
 * Truth table: a pending release wins whenever present (consumed either way, C14.1.3);
 * a current title colliding with NO other planned task is an evidence change (renaming
 * the contained task OR any sibling counts — C14.1.4); otherwise remain contained.
 *
 * 030 (C17.3, data-model §4) adds the MULTI-CARRIER branch, evaluated against the
 * NEWEST evidence snapshot: a pending release lifts any EVIDENCE-BEARING row (structured
 * `carriers` present — evidence-less rows stay frozen ALWAYS, C17.2.1/C17.6.3); an
 * evidence-change fires iff the row had title-collision lineage (D8 guard) and the
 * current derived title now matches NO recorded carrier title. The 029 zero-carrier
 * path below is UNTOUCHED (FR-013).
 */
export function evaluateUncontainment(
  row: CreateIntent,
  currentPlanDerivedTitles: readonly CurrentPlanDerivedTitle[],
  _runId: string,
): UncontainmentDecision {
  const current = currentPlanDerivedTitles.find((t) => t.taskUuid === row.taskUuid);
  const currentTitle = current?.title ?? row.containment?.dispatchedTitle ?? "";
  const pending = pendingReleaseOf(row);
  const proofBase = { currentTitle, ...(pending !== undefined ? { pendingReleaseKey: pending.idempotencyKey } : {}) };

  const snap = newestSnapshot(row);
  if (
    row.resolution === "permanently-contained" &&
    current !== undefined &&
    snap !== undefined &&
    row.ambiguityClass === "multi-carrier"
  ) {
    if (snap.class === "multi-carrier" && (snap.carriers?.length ?? 0) > 0) {
      // 030-era (or re-contained) evidence-bearing multi-carrier row — data-model §4.
      if (pending !== undefined) {
        // §4 rows 2/4: the release wins whenever both triggers hold (consumed either
        // way, C17.3.2).
        return { uncontain: true, trigger: "operator-release", proof: { ...proofBase, stillColliding: true } };
      }
      if (titleCollisionLineage(snap)) {
        const matchesAnyCarrier = snap.carriers!.some((c) => normTitle(c.title, current) === normTitle(currentTitle, current));
        if (!matchesAnyCarrier) {
          // §4 row 3: the row's task was renamed away from EVERY recorded carrier title
          // — the title collision the evidence recorded has disappeared (C17.3.1).
          return { uncontain: true, trigger: "evidence-change", proof: { ...proofBase, stillColliding: false } };
        }
      }
      // §4 rows 1/5 (and lineage-less rows): the carriers still compete — stay put.
      return { uncontain: false, proof: { ...proofBase, stillColliding: true } };
    }
    if (snap.class === "zero-carrier" && reclassifiedToZeroCarrier(row)) {
      // C17.5.2 — from the reclassification on, 029's zero-carrier posture governs:
      // operator-release is the exit (a create still needs 029's absence-proof-guarded
      // path with a FRESH trigger; evidence-change stays 029-gated on its own record).
      if (pending !== undefined) {
        return { uncontain: true, trigger: "operator-release", proof: { ...proofBase, stillColliding: false } };
      }
      return { uncontain: false, proof: { ...proofBase, stillColliding: false } };
    }
    // §4 row 6 (V2/D10): newest snapshot WITHOUT carriers[] — legacy count-in-prose
    // rows (either era) — remain contained under EVERY input, release included.
    const stillCollidingMc =
      currentPlanDerivedTitles.some((t) => t.taskUuid !== row.taskUuid && matchingNorm(t) === matchingNorm(current));
    return { uncontain: false, proof: { ...proofBase, stillColliding: stillCollidingMc } };
  }

  if (
    row.containment === undefined ||
    row.ambiguityClass !== "zero-carrier" ||
    row.resolution !== "permanently-contained" ||
    row.terminal !== "contained-reambiguated" ||
    current === undefined
  ) {
    const stillColliding =
      current !== undefined &&
      currentPlanDerivedTitles.some((t) => t.taskUuid !== row.taskUuid && matchingNorm(t) === matchingNorm(current));
    return { uncontain: false, proof: { ...proofBase, stillColliding } };
  }

  const norm = matchingNorm(current);
  const stillColliding = currentPlanDerivedTitles.some((t) => t.taskUuid !== row.taskUuid && matchingNorm(t) === norm);
  if (pending !== undefined) {
    return { uncontain: true, trigger: "operator-release", proof: { ...proofBase, stillColliding } };
  }
  if (!stillColliding && recordedCollision(row)) {
    // C14.1.4 (clarification Q1): the evidence change is the collision's DISAPPEARANCE —
    // a rename of the contained task or a sibling such that the current derived title
    // collides with nothing. A row whose recorded evidence never showed a sibling
    // collision has nothing to disappear: it stays contained (unchanged content — and
    // an unchanged plan — never un-contains; operator-release remains available).
    return { uncontain: true, trigger: "evidence-change", proof: { ...proofBase, stillColliding: false } };
  }
  return { uncontain: false, proof: { ...proofBase, stillColliding } };
}

/**
 * The CURRENT collision titles for the row's task — sibling planned tasks whose
 * normalized derived title equals the row's, plus the row's own title, but ONLY when at
 * least one sibling collides (data-model §2: titles "observed in collision"; a row with
 * no sibling collision records an EMPTY set — the absence is the honest evidence that
 * no collision existed to remove, C14.1.4/Q1). Stable-sorted, deduplicated.
 */
export function currentCollisionTitles(
  row: CreateIntent,
  currentPlanDerivedTitles: readonly CurrentPlanDerivedTitle[],
): string[] {
  const current = currentPlanDerivedTitles.find((t) => t.taskUuid === row.taskUuid);
  if (current === undefined) return [];
  const norm = matchingNorm(current);
  const siblings = currentPlanDerivedTitles
    .filter((t) => t.taskUuid !== row.taskUuid && matchingNorm(t) === norm)
    .map((t) => t.title);
  if (siblings.length === 0) return [];
  return [...new Set([...siblings, current.title])].sort();
}

/** Plan → evaluator input: the create-capable derived titles of the current plan. */
export function planDerivedTitles(plan: Plan): CurrentPlanDerivedTitle[] {
  return plan.entries
    .filter((entry): entry is PlanTaskEntry & { desiredTitle: string } => entry.desiredTitle !== undefined)
    .map((entry) => ({
      taskUuid: entry.taskUuid,
      title: entry.desiredTitle,
      ...(entry.featureName !== undefined ? { featureName: entry.featureName } : {}),
    }));
}

// ─────────────────────────────── C13.1 — the `containments` projection

/** Newest collision snapshot for escalation (C12.4.2/C13.1.3, 030-widened): same
 *  newest-first rule as `newestSnapshot` — `class` and `carriers` resolve from the
 *  newest trail snapshot when present. Undefined for legacy rows without stored evidence. */
export function newestCollisionSnapshot(row: CreateIntent): NewestContainmentSnapshot | undefined {
  return newestEvidenceSnapshot(row);
}

/** Remediation paths ACTUALLY available (C13.1.4, widened by C18.1.2/C17.5.2): both
 *  for post-029 zero-carrier rows; both for EVIDENCE-BEARING multi-carrier rows (the
 *  two exits — rename or release — are real when the carriers are named); both for a
 *  reclassified row (029's exits govern from the transition on); [] for evidence-less
 *  multi-carrier rows and pre-029 rows (frozen classes, FR-010, Q3 — no false promise
 *  of a release the writers structurally refuse). */
function remediationPathsOf(
  row: CreateIntent,
  snap: NewestContainmentSnapshot | undefined,
): readonly ("source-title-fix" | "intent-release")[] {
  if (row.containment !== undefined && row.ambiguityClass === "zero-carrier") return ["source-title-fix", "intent-release"];
  if (snap?.class === "multi-carrier" && (snap.carriers?.length ?? 0) > 0) return ["source-title-fix", "intent-release"];
  if (snap?.class === "zero-carrier" && reclassifiedToZeroCarrier(row)) return ["source-title-fix", "intent-release"];
  return [];
}

/** The honest frozen marker (030 C18.1.2): pre-029 rows (no block at all, either
 *  class) AND count-era multi-carrier blocks that never recorded structured carriers
 *  — rows the release path structurally refuses (C17.6.3) must not pretend otherwise. */
function legacyFrozen(row: CreateIntent, snap: NewestContainmentSnapshot | undefined): boolean {
  return row.containment === undefined || (snap?.class === "multi-carrier" && (snap.carriers?.length ?? 0) === 0);
}

/** Project one durable contained row joined to its current plan entry (if present).
 *  The CURRENT file wins when the task is still planned; the stored line (known at
 *  containment time) is the only durable line — honest for a since-moved task. */
function containmentEntryOf(
  row: CreateIntent,
  plan: Plan,
): RunContainments["entries"][number] {
  const entry = plan.entries.find((e) => e.taskUuid === row.taskUuid);
  const snap = newestCollisionSnapshot(row);
  const titles = snap?.collisionTitles;
  const storedRef = row.containment?.planRef;
  const file = entry?.filePath ?? storedRef?.file;
  const line = storedRef?.line;
  const planRef =
    file !== undefined || line !== undefined
      ? { ...(file !== undefined ? { file } : {}), ...(line !== undefined ? { line } : {}) }
      : undefined;
  // 030 C18.1.1/C17.5.2 — the class of record follows the newest TRAIL snapshot when
  // one exists (a re-contained row escalates under its current class; a reclassified
  // row under zero-carrier). Rows without trail snapshots keep the 029 chain VERBATIM
  // (C18.1.3: zero-carrier semantics unchanged; the block is recorded history, never a
  // silent class override).
  const cls = newestTrailSnapshot(row)?.class ?? row.ambiguityClass ?? row.containment?.class ?? "zero-carrier";
  const carriers = snap?.class === "multi-carrier" && (snap.carriers?.length ?? 0) > 0
    ? [...snap.carriers!]
        .sort((a, b) => (a.issueKey < b.issueKey ? -1 : a.issueKey > b.issueKey ? 1 : 0))
        .map((c) => ({ issueKey: c.issueKey, title: c.title }))
    : undefined;
  return {
    intentId: row.intentId,
    taskUuid: row.taskUuid,
    class: cls,
    ...(row.terminal !== undefined ? { terminal: row.terminal } : {}),
    ...(titles !== undefined && titles.length > 0 ? { conflictingTitles: [...titles] } : {}),
    ...(carriers !== undefined ? { carriers } : {}),
    ...(planRef !== undefined ? { planRef } : {}),
    remediation: remediationPathsOf(row, snap),
    ...(legacyFrozen(row, snap) ? { note: "legacy-contained" as const } : {}),
    ...(typeof row.reAmbiguityCount === "number" && row.reAmbiguityCount >= 2 ? { reAmbiguityCount: row.reAmbiguityCount } : {}),
  };
}

/**
 * Build the projection from durable contained rows (already filtered to the observable
 * set) joined to the current plan. Deterministic: rows keep the caller's stable order
 * (`listAllIntents`: createdAt, intentId tie-break); `byClass` counts recorded classes.
 * ABSENT posture is the caller's: this returns `undefined` for an empty set (FR-011).
 */
export function buildContainmentsProjection(
  containedRows: readonly CreateIntent[],
  plan: Plan,
): RunContainments | undefined {
  const seen = new Set<string>();
  const rows = containedRows.filter((row) => {
    // A row sighted on BOTH lanes (apply + persisting) is accounted ONCE — the
    // decomposition identity C13.3.1 must not be inflated by joined duplicates.
    if (seen.has(row.intentId)) return false;
    seen.add(row.intentId);
    return row.resolution === "permanently-contained";
  });
  if (rows.length === 0) return undefined;
  const byClass: Record<string, number> = {};
  const entries = rows.map((row) => {
    const entry = containmentEntryOf(row, plan);
    byClass[entry.class] = (byClass[entry.class] ?? 0) + 1;
    return entry;
  });
  return { count: entries.length, byClass, entries };
}

/**
 * The plan/check lane (C13.1.1): ALL durable contained rows observable against the plan,
 * read ONLY from the local ledger (zero tracker reads, C13.1.3; fully converged states
 * still yield `undefined` ⇒ report bytes unchanged, FR-011).
 */
export async function collectPersistingContainments(
  deps: EngineDependencies,
  plan: Plan,
): Promise<RunContainments | undefined> {
  const rows = await listAllIntents(deps.state);
  return buildContainmentsProjection(rows, plan);
}

/**
 * The apply lane (C13.1.1): rows CONTAINED as observed this run — newly contained,
 * frozen-short-circuited, or re-contained by a retry cycle — re-read from the durable
 * ledger so the projection states the recorded facts, never run-time guesses.
 */
export async function collectRunContainments(
  deps: EngineDependencies,
  plan: Plan,
  sightedIntentIds: Iterable<string>,
): Promise<RunContainments | undefined> {
  const wanted = new Set(sightedIntentIds);
  if (wanted.size === 0) return undefined;
  const rows = (await listAllIntents(deps.state)).filter((row) => wanted.has(row.intentId));
  return buildContainmentsProjection(rows, plan);
}

