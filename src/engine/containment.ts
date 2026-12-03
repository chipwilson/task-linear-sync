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
 *  3. `releaseContainedIntent` (C14.3) — the single engine writer behind the
 *     `intent-release` command and the programmatic API: validates preconditions and
 *     performs ONE ledger append (C12.3). Zero tracker mutations, zero repository
 *     writes; honesty is untouched — the row stays contained until a gated apply
 *     honors the release exactly once (C12.3.2).
 */
import type { Plan, PlanTaskEntry } from "../domain/plan.js";
import type { ContainmentEvidence, CreateIntent, UncontainmentTrigger } from "../domain/run-records.js";
import type { EngineDependencies } from "../ports/engine.js";
import type { RunContainments } from "./report.js";
import { normalizeTitle } from "../matching/normalize.js";
import {
  appendReleaseRecord,
  listAllIntents,
  listIntentsByTask,
  pendingReleaseOf,
  readCreateIntent,
} from "../state/intent.js";
import { EngineError } from "./errors.js";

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

/** Newest stored collision snapshot (C12.4.2): the latest `retry-cycle-recontained`
 *  evidence wins; else the first containment's frozen titles. */
function newestSnapshot(row: CreateIntent): readonly string[] | undefined {
  let latest: readonly string[] | undefined;
  for (const entry of row.trail ?? []) {
    if ("kind" in entry && entry.kind === "retry-cycle-recontained" && entry.evidence !== undefined) {
      latest = entry.evidence.collisionTitles;
    }
  }
  return latest ?? row.containment?.collisionTitles;
}

/** True when the row's RECORDED evidence shows a standing collision: the newest
 *  snapshot is NON-EMPTY. Capture sites record collision titles ONLY when a sibling
 *  actually collided at containment time (data-model §2 "observed in collision"), so a
 *  non-empty snapshot IS the recorded collision. Absent a recorded collision a source
 *  edit cannot have REMOVED one — evidence-change never applies (clarification Q1: the
 *  trigger is the collision's disappearance, not its absence). */
function recordedCollision(row: CreateIntent): boolean {
  return (newestSnapshot(row)?.length ?? 0) > 0;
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

/** Newest collision snapshot for escalation (C12.4.2/C13.1.3): the LATEST
 *  `retry-cycle-recontained` entry carrying evidence wins; otherwise the first
 *  containment's frozen titles. Undefined for legacy rows without stored evidence. */
function newestCollisionSnapshot(row: CreateIntent): readonly string[] | undefined {
  let latest: readonly string[] | undefined;
  for (const entry of row.trail ?? []) {
    if ("kind" in entry && entry.kind === "retry-cycle-recontained" && entry.evidence !== undefined) {
      latest = entry.evidence.collisionTitles;
    }
  }
  return latest ?? row.containment?.collisionTitles;
}

/** Remediation paths ACTUALLY available (C13.1.4): both for post-029 zero-carrier rows;
 *  [] for permanently frozen classes and pre-029 rows (FR-010, Q3). */
function remediationPathsOf(row: CreateIntent): readonly ("source-title-fix" | "intent-release")[] {
  return row.containment !== undefined && row.ambiguityClass === "zero-carrier"
    ? ["source-title-fix", "intent-release"]
    : [];
}

/** Project one durable contained row joined to its current plan entry (if present).
 *  The CURRENT file wins when the task is still planned; the stored line (known at
 *  containment time) is the only durable line — honest for a since-moved task. */
function containmentEntryOf(
  row: CreateIntent,
  plan: Plan,
): RunContainments["entries"][number] {
  const entry = plan.entries.find((e) => e.taskUuid === row.taskUuid);
  const titles = newestCollisionSnapshot(row);
  const storedRef = row.containment?.planRef;
  const file = entry?.filePath ?? storedRef?.file;
  const line = storedRef?.line;
  const planRef =
    file !== undefined || line !== undefined
      ? { ...(file !== undefined ? { file } : {}), ...(line !== undefined ? { line } : {}) }
      : undefined;
  return {
    intentId: row.intentId,
    taskUuid: row.taskUuid,
    class: row.ambiguityClass ?? row.containment?.class ?? "zero-carrier",
    ...(row.terminal !== undefined ? { terminal: row.terminal } : {}),
    ...(titles !== undefined && titles.length > 0 ? { conflictingTitles: [...titles] } : {}),
    ...(planRef !== undefined ? { planRef } : {}),
    remediation: remediationPathsOf(row),
    ...(row.containment === undefined ? { note: "legacy-contained" as const } : {}),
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
  const rows = containedRows.filter((row) => row.resolution === "permanently-contained");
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

// ─────────────────────────────── C14.3 — the operator release surface

/** Result of a granted release: the durable pointers the CLI prints. */
export interface ContainmentReleaseResult {
  readonly intentId: string;
  readonly releaseKey: string;
  readonly actor: string;
  readonly reason?: string;
}

/**
 * C14.3.4 — the ONE writer behind `intent-release` and the programmatic API (Principle
 * V: the CLI is a thin adapter, no divergent validation). Preconditions (C14.3.2, clean
 * diagnostics): the row exists; it carries the post-029 `containment` block; the class
 * is `zero-carrier`; the resolution is `permanently-contained`. Every explicit
 * invocation grants ONE cycle (a fresh idempotency key, C12.3.3 — a prior pending
 * release does not block a fresh invocation). ZERO tracker calls; ONE ledger append
 * (C12.3); the row stays contained until a gated apply honors the trigger (C14.3.3).
 */
export async function releaseContainedIntent(
  deps: EngineDependencies,
  target: { intentId: string } | { taskUuid: string },
  options: { actor: string; reason?: string } = { actor: "operator" },
): Promise<ContainmentReleaseResult> {
  let row: CreateIntent | null;
  if ("intentId" in target) {
    row = await readCreateIntent(deps.state, target.intentId);
    if (row === null) throw new EngineError(`create intent '${target.intentId}' not found`);
  } else {
    const rows = await listIntentsByTask(deps.state, target.taskUuid);
    row = rows.length > 0 ? rows[rows.length - 1]! : null; // newest first-containment row by durable order (C14.3.1)
    if (row === null) throw new EngineError(`no create intent is recorded for task '${target.taskUuid}'`);
  }
  if (row.containment === undefined) {
    throw new EngineError(
      `create intent '${row.intentId}' is not a post-029 zero-carrier containment (no containment evidence recorded) — release refused`,
    );
  }
  if (row.ambiguityClass !== "zero-carrier") {
    throw new EngineError(
      `create intent '${row.intentId}' is ${row.ambiguityClass ?? "unclassified"} — only zero-carrier containments are releasable (FR-010)`,
    );
  }
  if (row.resolution !== "permanently-contained") {
    throw new EngineError(
      `create intent '${row.intentId}' is not permanently contained (resolution '${row.resolution ?? "(none)"}') — release refused`,
    );
  }
  // Fresh explicit invocation ⇒ fresh grant key (C12.3.3); a prior un-honored release
  // stays pending and the newest-wins pairing (pendingReleaseOf) honors exactly once.
  const releaseKey = `${row.intentId}|release|${deps.clock.now().getTime()}|${(await releaseNonce(deps))}`;
  const updated = await appendReleaseRecord(deps.state, row.intentId, {
    idempotencyKey: releaseKey,
    actor: options.actor,
    ...(options.reason !== undefined ? { reason: options.reason } : {}),
  });
  return {
    intentId: updated.intentId,
    releaseKey,
    actor: options.actor,
    ...(options.reason !== undefined ? { reason: options.reason } : {}),
  };
}

/**
 * Replay-distinctness nonce WITHOUT environment/randomness in the engine's pure
 * posture: the durable count of existing `release-recorded` entries — an explicit
 * second invocation always produces a distinct key, while tests stay deterministic.
 */
async function releaseNonce(deps: EngineDependencies): Promise<number> {
  // The caller's row is re-read inside appendReleaseRecord; counting from the listing is
  // one extra local read, zero tracker calls.
  let n = 0;
  for (const row of await listAllIntents(deps.state)) {
    for (const entry of row.trail ?? []) {
      if ("kind" in entry && entry.kind === "release-recorded") n += 1;
    }
  }
  return n;
}

export type { ContainmentEvidence };
