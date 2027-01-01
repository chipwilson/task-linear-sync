/**
 * T024 [US1] — `buildSyncPlan`, the READ-ONLY plan pipeline (contracts/engine-pipeline.md
 * stages 1–7; research R2/R3/R6/R7/R13/R14; wired into `createSyncEngine` by T026;
 * integration tests T018/T019/T027).
 *
 * Stage map (contract table, one pass):
 *  1. Discover + parse — 003 `discoverTaskFiles` (deterministic ordering, git context for
 *     the HEAD guard) → 004 `parseTaskFile` per discovered file (conflict blocks ⇒
 *     `Task.unresolvedConflict`, matrix §4). Raw bytes are read exactly once per file and
 *     double as the guard material (stage 6).
 *  2. Route + derive titles — 005 `resolveRouting` (per file) / `deriveTitle` (per task).
 *  3. Match — 007 reads (`listIssues` in the configured scope, `listAttachments` per
 *     issue) feed 006 `projectCandidates` + `matchAllTasks`; a durable-identity collision
 *     (one taskUuid on ≥2 issues, or one issue carrying contradictory anchors) surfaces
 *     from the projection integrity scan as 006's `DurableIdentityCollisionError` and is
 *     re-raised as the 008-local `IntegrityError` — a constitution-II hard abort, never
 *     silently adopted.
 *  4. Mode + classify — `readCheckpointStore` + `selectMode` (reality wins; a disagreeing
 *     advisory hint contributes its sanitized `diagnosticReason` to every entry's reasons,
 *     R2); `classifyTask` per task under the configured profile resolved through
 *     `resolveConfiguredNormalizer` (pinned decision 2: `"standard"` ⇒ built-in
 *     `"default"`). Mirror region: the task-section BODY below the task line (pinned
 *     cross-lane decision 1) — hashed via `normalizedContentHash`, never stored raw.
 *  5. Conflict action resolution — `resolveConflictAction`/`appliedAction` against the
 *     mode's merged map (`ResolvedConfig.bootstrapConflictMap`/`syncConflictMap` — the
 *     frozen config chain already merges the FR-004 built-ins as the base), with the
 *     recency context (issue/checkpoint `updatedAt`) supplied for every resolution —
 *     `actions.ts` keeps it inert for non-`prefer-newer` actions. Completion mapping
 *     (`checkedChanged ∧ ¬descriptionConflict`, data-model §6/R7) resolves the configured
 *     state NAME through the 007 `discoverMetadata` snapshot to a state id. A completion
 *     validation failure (unknown team / missing or unknown state name) is SURFACED, not
 *     crashed: the entry reports `validation:completion-state` + the sanitized
 *     `reason:<EngineError message>` label, takes `decision:"conflict"` so it lands in the
 *     report's conflicts section, and a `completion-state-validation` FAIL security
 *     assertion rides the report; every other task plans normally (R7 "plan-time
 *     validation failure (sanitized), not a runtime surprise" — documented
 *     interpretation, see the notes on {@link buildEntry}).
 *  6. Assemble the frozen `Plan` — entries in deterministic working order (filePath asc,
 *     lineNumber asc); guards = sha256 of each scanned input file's raw bytes
 *     (repository-relative POSIX keys — the exact material `validatePlanReference`
 *     re-checks at apply) + HEAD from the 003 git context (absent HEAD tolerated,
 *     001 R1.10); structural exclusion: raw bodies/descriptions never enter the plan —
 *     content rides `descriptionContentHash` plus machine labels. ZERO tracker mutations,
 *     ZERO repository writes (constitution I) — outside the injected `StateStore`
 *     (stage 7) the pipeline touches only `listIssues`/`listAttachments`/
 *     `discoverMetadata`.
 *  7. Persist — `persistPlan` (`plans/<planId>.json`) + `writePlanReportArtifacts`
 *     (`reports/<runId>/report.json` + `report.md`, screener-passed, state directory
 *     only; `runId = deriveRunId(planId, clock, 0)` — deterministic under the injected
 *     clock, R13/R14).
 *
 * Mode observability (plan-level): the frozen `Plan` shape carries no mode/notes field,
 * so every entry's `reasons` OPENS with the machine label `mode:<bootstrap|sync>` (and a
 * disagreeing hint appends `ModeSelection.diagnosticReason` verbatim — sanitized, R2).
 * T018/T019/T027 authors: read mode from those labels.
 *
 * Title presentation (026 supersedes the pre-026 "undecorated comparison title"
 * decision note): the tracker-facing title is the PRESENTED title —
 * `presented = applyTitlePreset(derivedPresentationTitle(deriveTitle(task).baseTitle, …),
 * task.featureName, config.issueTitlePreset)` screened through the `SecurityScreener`
 * (contracts/tracker-title-presentation.md C1; research R1/R3; 034 C1: the presentation
 * base composes the 017 tag strip THEN the 034 marker strip in one seam). Classification compares
 * the screened presented title against `Checkpoint.title`; the prefix-vs-text taxonomy
 * (data-model §4, contract C3) uses the screened UNDECORATED title against
 * `checkpoint.baseTitle ?? checkpoint.title` to pick `title-prefix-changed` vs
 * `title-changed` (mutually exclusive). The apply lane records all three checkpoint
 * fields atomically (C2.1), so the one-time upgrade/preset-flip/feature-move churn
 * converges on the next run (SC-002); `"plain"` keeps every pre-026 byte pin (SC-004).
 *
 * Unmatched tasks (create) and frozen tasks (skip-unresolved) sit OUTSIDE the
 * description-conflict machinery: their entries replace whatever description label
 * classification computed with `no-description-conflict` plus a channel marker
 * (`unmatched-create` / `frozen-unresolved-block`) — first-run-bootstrap `1.3` classifies
 * `both-changed` against the empty tracker side purely because no issue exists yet;
 * `expected/plan.json` records `descriptionConflict: null` + `create` there ("create
 * classification is outside the conflict machinery"), matching the matrix §5 pattern of
 * channels that never consult the conflict table.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import type { ResolvedConfig } from "../config/schema.js";
import type { Checkpoint, ConflictResolutionMap } from "../domain/checkpoint.js";
import type { Match } from "../domain/match.js";
import type { Plan, PlanDecision, PlanTaskEntry, UnmappedIssue } from "../domain/plan.js";
import { derivePlanId } from "../domain/plan.js";
import type { RoutingResolution } from "../domain/routing.js";
import type { Task } from "../domain/task.js";
import type { BuildPlanOptions, EngineDependencies, SecurityScreener } from "../ports/engine.js";
import type {
  AttachmentView,
  IssueScope,
  IssueView,
  TeamMetadataCollections,
} from "../ports/linear-port.js";
import type { FrameworkId } from "../domain/task.js";
import {
  builtInAdapters,
  createAdapterRegistry,
  discoverTaskFiles,
  isBuiltInFrameworkId,
} from "../discovery/index.js";
import type { FrameworkAdapter } from "../discovery/index.js";
import { parseTaskFile, rollupTitleQualifiers } from "../parsing/index.js";
import type { TaskFileAdapter } from "../parsing/index.js";
import { resolveRouting } from "../routing/index.js";
import { deriveTitle } from "../titles/index.js";
import { applyTitlePreset, parseFeatureDecoration } from "../titles/decorate.js";
import { derivedPresentationTitle } from "./derived-title.js";
import { collectPersistingContainments } from "./containment.js";
import {
  DurableIdentityCollisionError,
  matchAllTasks,
  projectCandidates,
} from "../matching/index.js";
import type { MatchCandidate, TaskMatchInput } from "../matching/index.js";
import { EngineError, IntegrityError, DocumentIdentityCollisionError } from "./errors.js";
import { classifyTask, resolveConfiguredNormalizer } from "./classify.js";
import { readCheckpointStore, selectMode } from "./mode.js";
import type { ModeSelection } from "./mode.js";
import { assertBootstrapStateMapping } from "./state-validation.js";
import { appliedAction, resolveConflictAction } from "./actions.js";
import { desiredCompletionStateName, resolveCompletionTarget, resolveLaneState, resolveWorkflowStateId, stateMappingActive } from "./completion.js";
import type { CompletionTarget } from "./completion.js";
import { loadMissionStatuses, missionDirectory } from "./status-load.js";
import type { MissionStatus } from "./status-load.js";
import { normalizedContentHash } from "./normalize.js";
import { resolveScreener } from "./options.js";
import type { DescriptionNormalizer, ResolvedEngineOptions } from "./options.js";
import {
  buildPlanReportJson,
  derivePlanReportRunId,
  persistPlan,
  renderPlanReportMarkdown,
  writePlanReportArtifacts,
} from "./report.js";
import type { PlanReportAssertion } from "./report.js";

/** One task with everything the later stages read — assembled in stages 1–2. */
interface TaskUnit {
  readonly task: Task;
  /** Repository-relative POSIX path (003 canonical key). */
  readonly filePath: string;
  /** Mirrored region: the task-section BODY below the task line (pinned decision 1). */
  readonly specSection: string;
  readonly routing: RoutingResolution;
  /** UNDECORATED presentation base — `adapterDerivedTitle(baseTitle)`; see header note (026 C1). */
  readonly derivedTitle: string;
  /** 026 C1: preset-gated presentation title (pre-screening) — `applyTitlePreset(derivedTitle, …)`. */
  readonly presentedTitle: string;
}

/** Frozen IssueScope assembled from the merged config (007 FR-001 per-team filters). */
function buildIssueScope(deps: EngineDependencies): IssueScope {
  const teamKeys = Object.keys(deps.config.teams);
  const perTeam: Record<
    string,
    { readonly projects: readonly string[]; readonly ignoredStateTypes: readonly string[] }
  > = {};
  for (const teamKey of teamKeys) {
    const team = deps.config.teams[teamKey]!;
    perTeam[teamKey] = {
      projects: team.projects,
      // Frozen scope default; the merged config normally carries the team's own row.
      ignoredStateTypes: team.workflowStates.ignoredTypes ?? ["canceled", "duplicate"],
    };
  }
  return { teamKeys, perTeam, pageSize: deps.config.pageSize };
}

/** Exhaust the frozen `Page` cursor of `listAttachments` (read-only; stable order). */
async function fetchAllAttachments(
  deps: EngineDependencies,
  issueId: string,
): Promise<readonly AttachmentView[]> {
  const all: AttachmentView[] = [];
  let cursor: string | null = null;
  do {
    const page = await deps.port.listAttachments(issueId, cursor);
    all.push(...page.items);
    cursor = page.nextCursor;
  } while (cursor !== null);
  return all;
}

/** Stage-3 fetch: in-scope issues + per-issue attachments → 006 candidates. */
async function projectMatchCandidates(
  deps: EngineDependencies,
): Promise<{ issues: IssueView[]; candidates: MatchCandidate[] }> {
  const issues: IssueView[] = [];
  for await (const issue of deps.port.listIssues(buildIssueScope(deps))) {
    issues.push(issue);
  }
  const attachmentsByIssue: Record<string, readonly AttachmentView[]> = {};
  for (const issue of issues) {
    attachmentsByIssue[issue.id] = await fetchAllAttachments(deps, issue.id);
  }
  let candidates: MatchCandidate[];
  try {
    candidates = projectCandidates({ issues, attachmentsByIssue, config: deps.config });
  } catch (error) {
    // Constitution II: durable-identity collisions are hard integrity failures — 006's
    // projection abort re-surfaces as the 008-local taxonomy member (same taskUuid +
    // issueIds payload), never as a silently-adopted match or a foreign error type.
    if (error instanceof DurableIdentityCollisionError) {
      throw new IntegrityError(error.taskUuid, error.issueIds);
    }
    throw error;
  }
  return { issues, candidates };
}

/**
 * The mirrored task-section region: the BODY BELOW the task line (pinned cross-lane
 * decision 1 — never the task line itself, never the heading), extracted from the raw
 * file lines. `Task.taskBody.startLine` is the task's own 1-based line; the body runs
 * through `endLine` inclusive. A task whose extent is its own line mirrors as `""`.
 * Lines are joined with `\n`; the profile normalization (R5) erases terminator drift, so
 * the hash never depends on the file's EOL style (SC-002).
 */
function mirrorRegion(rawLines: readonly string[], task: Task): string {
  // 022 C6.2: a document task's mirror region IS its extent — `startLine..endLine`
  // INCLUSIVE (the leading heading line rides the mirror; front matter is outside the
  // extent, R11). Every other kind keeps the frozen cross-lane decision 1: the body
  // BELOW the task line (the task's own line never mirrors).
  const start = task.kind === "document" ? task.taskBody.startLine : task.taskBody.startLine + 1; // 1-based first mirrored line
  const end = task.taskBody.endLine; // inclusive
  if (start > end) return "";
  // 023 A-023-0/A-023-3 (C2.4): the document-kind slice is the hole-slice of its extent
  // — promoted subtask spans appear ONLY on the child issues. Every other kind and the
  // empty/absent-ranges case stay the contiguous slice byte-for-byte (FR-013).
  const promoted = task.taskBody.promotedRanges;
  if (task.kind === "document" && promoted !== undefined && promoted.length > 0) {
    const kept: string[] = [];
    for (let line = start; line <= end; line += 1) {
      if (!promoted.some(([from, to]) => line >= from && line <= to)) kept.push(rawLines[line - 1] ?? "");
    }
    return kept.join("\n");
  }
  return rawLines.slice(start - 1, end).join("\n");
}

/** Working order over parsed tasks: filePath asc, then lineNumber asc (FR-011 basis). */
function compareWorkingOrder(a: TaskUnit, b: TaskUnit): number {
  return a.filePath.localeCompare(b.filePath, "en") || a.task.lineNumber - b.task.lineNumber;
}

/** Transitive checklist/heading descendants of one task (task-tree lineage, cycle-safe). */
function descendantTasks(task: Task, byUuid: ReadonlyMap<string, Task>): Task[] {
  const out: Task[] = [];
  const seen = new Set<string>([task.stableUuid]);
  const queue = [...task.childUuids];
  while (queue.length > 0) {
    const uuid = queue.shift()!;
    if (seen.has(uuid)) continue;
    seen.add(uuid);
    const child = byUuid.get(uuid);
    if (child === undefined) continue;
    out.push(child);
    queue.push(...child.childUuids);
  }
  return out;
}

/**
 * `UnmappedIssue.parentMapped` — "true iff any descendant issue is mapped" (009 FR-007;
 * frozen schema). The port view carries no issue-hierarchy field, so the only derivable
 * lineage is the SPEC-side task tree: an unmapped issue U is `parentMapped` when some
 * task references U's issue key (`Task.issueRef`) and one of that task's descendant
 * tasks is mapped to an issue (that descendant's issue is U's derived descendant).
 * Deterministic; false whenever no task lineage claims the issue.
 */
function deriveParentMapped(
  issue: IssueView,
  tasks: readonly TaskUnit[],
  byUuid: ReadonlyMap<string, Task>,
  matchByTaskUuid: ReadonlyMap<string, Match>,
): boolean {
  for (const unit of tasks) {
    const issueRef = unit.task.issueRef;
    if (issueRef === undefined) continue;
    if (`${issueRef.key}-${issueRef.number}` !== issue.key) continue;
    if (descendantTasks(unit.task, byUuid).some((d) => matchByTaskUuid.has(d.stableUuid))) {
      return true;
    }
  }
  return false;
}

/** Shared inputs for entry assembly (stage 4–5 products, one per plan build). */
interface EntryContext {
  readonly config: ResolvedConfig;
  readonly mode: ModeSelection;
  /** The mode's ACTIVE merged conflict map (FR-004 defaults are the frozen chain base). */
  readonly conflictMap: ConflictResolutionMap;
  readonly checkpoints: Readonly<Record<string, Checkpoint>>;
  readonly normalizer: DescriptionNormalizer;
  readonly issueById: ReadonlyMap<string, IssueView>;
  /**
   * 030 C15.1.1: issueId → the carrier's Feature_Component (canonical metadata
   * `featureName` first, exact decoration grammar fallback; empty for the `plain`
   * preset — undecorated presentation carries no feature component, C15.4.2).
   */
  readonly carrierFeatureByIssueId: ReadonlyMap<string, string>;
  readonly matchByTaskUuid: ReadonlyMap<string, Match>;
  readonly unmatchedTaskUuids: ReadonlySet<string>;
  readonly snapshot: ReadonlyArray<TeamMetadataCollections>;
  /** 026 C1: the run's screener — `buildEntry` screens the presentation title with it. */
  readonly screener: SecurityScreener;
  /** 023 C6: mission-directory → event-log posture (read ONLY during plan build; empty when no log). */
  readonly statusByMission: ReadonlyMap<string, MissionStatus>;
}

/** Entry assembly result: the frozen entry plus report-level side-channel assertions. */
interface EntryBuild {
  readonly entry: PlanTaskEntry;
  readonly assertions: readonly PlanReportAssertion[];
}

/**
 * Swap classification's description-conflict channel label for the null label. Used by
 * the two channels that sit OUTSIDE the conflict machinery (frozen §4, create): the plan
 * reports the description channel as clean and marks WHY (`frozen-unresolved-block` /
 * `unmatched-create` appended by the caller).
 */
function replaceDescriptionLabel(reasons: string[]): string[] {
  const index = reasons.findIndex((label) => label.startsWith("description-conflict:"));
  if (index === -1) return reasons;
  const next = [...reasons];
  next.splice(index, 1, "no-description-conflict");
  return next;
}

/**
 * Assemble one frozen `PlanTaskEntry` (stage 6) from the classification (stage 4), the
 * resolved action / completion mapping (stage 5), and the 006 match.
 *
 * Decision precedence (contract-fixed):
 *  1. `Task.unresolvedConflict` ⇒ `skip-unresolved` (matrix §4 freeze): NO action is
 *     resolved against the task, the description channel reports none, nothing is
 *     planned on either side (T019: zero planned file/issue mutation), and report.ts
 *     surfaces the entry exactly once via `unresolvedConflict: true`.
 *  2. `descriptionConflict` ⇒ `conflict` (R13: conflicts ride `decision:"conflict"`
 *     entries) — EXCEPT action `skip`, which matrix §2 records internally only ("NOT a
 *     report conflict entry") ⇒ the entry stays `no-change` and the
 *     `conflict:`/`action:skip`/`reason:` labels carry the record.
 *  3. `titleChanged` or a completion op (matched task) ⇒ `update`.
 *  4. Unmatched task ⇒ `create`; otherwise `no-change`.
 *
 * FR-005 reason labels (report-lane decision: the frozen report schema admits no
 * dedicated `conflictType` field): `conflict:<type>`, `action:<action>` (always the
 * MAP-READ action, including degraded `prefer-newer`), `degraded:true` (degradations
 * only), `reason:<resolved reason text>`. Completion success adds
 * `completion:state-name:<name>` + `completion:state-id:<id>`.
 *
 * Completion validation failure (documented ambiguity call): surfaced, never crashed —
 * `validation:completion-state` + `reason:<sanitized EngineError message>` labels,
 * `decision:"conflict"` so the report's conflicts section names the task for a human,
 * and a `completion-state-validation` FAIL security assertion; every other task plans
 * normally (R7: plan-time validation failure, sanitized, not a runtime surprise).
 */
function buildEntry(unit: TaskUnit, context: EntryContext): EntryBuild {
  const { task } = unit;
  const checkpoint = context.checkpoints[task.stableUuid];
  const match = context.matchByTaskUuid.get(task.stableUuid);
  const issue = match === undefined ? undefined : context.issueById.get(match.issueId);
  const matched = match !== undefined && issue !== undefined;
  const isCreate = !matched && context.unmatchedTaskUuids.has(task.stableUuid);
  // 026 C1: the SCREENED presentation title is the single tracker-facing value (plan
  // display `desiredTitle`, create/patch write, checkpoint record) — decoration lands
  // BEFORE screening (research R6.2); the screened UNDECORATED base is the classification
  // input for the prefix-vs-text taxonomy (C3).
  const desiredTitle = context.screener.screen(unit.presentedTitle).output;
  const screenedBaseTitle = context.screener.screen(unit.derivedTitle).output;

  // 034 A-034-0 (state-ops C1/C3): resolve the desired placement ONCE per cell and read
  // the checkpoint's last-synced target NAME (C3.2 legacy read through CURRENT config — a
  // team that only reconfigures still converges). A resolution failure leaves both
  // undefined ⇒ classification falls back to the byte-identical pre-034 boolean checkbox
  // comparison and the drift branch below re-surfaces the error through the existing
  // validation-conflict posture.
  const mappingActive = stateMappingActive(context.config, unit.routing.teamKey);
  let completionTarget: CompletionTarget | undefined;
  let completionCheckpointName: string | undefined;
  if (mappingActive && (matched || isCreate)) {
    try {
      completionTarget = resolveCompletionTarget(context.config, unit.routing.teamKey, task);
      if (checkpoint !== undefined) {
        completionCheckpointName =
          checkpoint.completionState ??
          desiredCompletionStateName(context.config, unit.routing.teamKey, checkpoint.checked === true);
      }
    } catch (error) {
      if (!(error instanceof EngineError)) throw error;
      completionTarget = undefined;
      completionCheckpointName = undefined;
    }
  }

  const outcome = classifyTask({
    mode: context.mode.mode,
    task,
    derivedTitle: unit.derivedTitle,
    desiredTitle,
    derivedBaseTitle: screenedBaseTitle,
    specSection: unit.specSection,
    issueDescription: issue?.description ?? "",
    ...(checkpoint !== undefined ? { checkpoint } : {}),
    normalizer: context.normalizer,
    ...(issue !== undefined ? { liveIssueStateType: issue.stateType } : {}),
    ...(issue !== undefined && context.carrierFeatureByIssueId.has(issue.id)
      ? { carrierFeatureName: context.carrierFeatureByIssueId.get(issue.id) }
      : {}),
    ...(completionTarget !== undefined && completionCheckpointName !== undefined
      ? { completionTargetName: completionTarget.stateName, completionCheckpointName }
      : {}),
  });

  const labels: string[] = [`mode:${outcome.mode}`, ...outcome.reasons];
  const changedFields: string[] = [];
  const expectedMarkdownChanges: string[] = [];
  const assertions: PlanReportAssertion[] = [];
  let decision: PlanDecision;
  let unresolvedConflict: boolean | undefined;
  // 025 R6/T017 — the conflict branch's resolved action + effect, consumed by the
  // post-branch title-channel pass below (mutable vs deferred classification).
  let conflictAction: string | undefined;
  let conflictRenderFile = false;

  if (outcome.unresolvedConflict) {
    // ── FR-007 / matrix §4 freeze — plan-side: nothing consulted, nothing planned. ──
    const replaced = replaceDescriptionLabel(labels);
    replaced.push("frozen-unresolved-block");
    labels.length = 0;
    labels.push(...replaced);
    decision = "skip-unresolved";
    unresolvedConflict = true;
  } else if (isCreate) {
    // Create sits outside the conflict machinery (first-run-bootstrap 1.3 expectation):
    // the both-sides-differ verdict against the absent tracker side is a classification
    // artifact of the empty mirror, not a plan conflict.
    const replaced = replaceDescriptionLabel(labels);
    replaced.push("unmatched-create");
    labels.length = 0;
    labels.push(...replaced);
    decision = "create";
  } else if (outcome.descriptionConflict !== null) {
    // ── Conflict path (R13): resolve against the mode's merged map with recency context. ──
    const resolved = resolveConflictAction(context.mode.mode, outcome.descriptionConflict, context.conflictMap, {
      ...(issue !== undefined ? { issueUpdatedAt: issue.updatedAt } : {}),
      ...(checkpoint !== undefined ? { checkpointIssueUpdatedAt: checkpoint.issueUpdatedAt } : {}),
    });
    const applied = appliedAction(task.stableUuid, outcome.descriptionConflict, resolved);
    conflictAction = applied.action;
    conflictRenderFile = resolved.effect === "render-file";
    labels.push(`conflict:${applied.conflictType}`, `action:${applied.action}`);
    if (applied.degraded) labels.push("degraded:true");
    labels.push(`reason:${applied.reason}`);
    if (applied.action === "skip") {
      // Matrix §2: `skip` is recorded internally only (journal/plan reasons) — NOT a
      // report conflict entry; the entry keeps the no-change decision.
      decision = "no-change";
    } else {
      decision = "conflict";
      changedFields.push("description");
      if (resolved.effect === "render-file") {
        // overwrite-spec: the section body becomes the R4 marker block (static summary —
        // raw sides never ride the plan; matrix §2).
        expectedMarkdownChanges.push(
          "task section body replaced by the git-style conflict-marker block embedding local then tracker content",
        );
      }
    }
  } else {
    // ── Drift path (no description conflict): completion + title channels. ──
    decision =
      matched && (outcome.titleChanged || outcome.checkedChanged || outcome.featureIdentityMismatch !== undefined)
        ? "update"
        : "no-change";
    if (outcome.titleChanged) {
      changedFields.push("title");
    }
    if (outcome.checkedChanged && matched) {
      // FR-006/R7 completion mapping — name via config, id via the discoverMetadata
      // snapshot captured at plan time (re-fetched pre-mutation by apply).
      if (!stateMappingActive(context.config, unit.routing.teamKey)) {
        // C3.2 (T023): mapping OFF for this team ⇒ a checkbox change derives NO state
        // change — the unit carries `state-mapping-disabled` and otherwise behaves
        // byte-identically to the pre-024 default-off posture.
        labels.push("state-mapping-disabled");
      } else {
        try {
          // 034 (state-ops C1.3): the RESOLVED target name when available (six classes);
          // a failed resolution falls back to the legacy boolean arm so the EngineError
          // lands in the unchanged validation-conflict posture below.
          const stateName =
            completionTarget?.stateName ??
            desiredCompletionStateName(context.config, unit.routing.teamKey, task.checked ?? false);
          const stateId = resolveWorkflowStateId(context.snapshot, unit.routing.teamKey, stateName);
          labels.push(`completion:state-name:${stateName}`, `completion:state-id:${stateId}`);
          changedFields.push("state");
        } catch (error) {
          if (!(error instanceof EngineError)) throw error;
          labels.push("validation:completion-state", `reason:${error.message}`);
          decision = "conflict"; // surfaced for the human via the report conflicts section
          assertions.push({
            guarantee: "completion-state-validation",
            status: "fail",
            detail: error.message,
          });
        }
      }
    }
  }

  // 023 C6.3 — lane-state drift BESIDE the completion path, evaluated only for level-1
  // document tasks (children derive no state; C6 keys on work-package ids only) and only
  // when the decision lanes above left a mutable cell (skip-unresolved/conflict stay
  // frozen). Authority: the mission's event log ONLY — status.json and front-matter lane
  // never reach this seam (they are never read). Unmapped lane ⇒ untouched +
  // `lane-state-unmapped`; mapped name unresolvable ⇒ the conflict posture of the
  // completion path; mapped-and-live-matches ⇒ idempotent no-change; creates carry the
  // mapped state (the label is the apply-side discriminator).
  if (
    task.kind === "document" &&
    task.parentUuid === undefined &&
    (decision === "create" || decision === "update" || decision === "no-change")
  ) {
    const mission = missionDirectory(task.filePath);
    const lane = mission === undefined ? undefined : context.statusByMission.get(mission)?.lanes.get(task.localTaskId ?? "");
    if (lane !== undefined) {
      if (!stateMappingActive(context.config, unit.routing.teamKey)) {
        // C3.2 (T023): mapping OFF ⇒ the lane event derives no state change and no
        // create-carrier label; the unit reports why. (`lanes: null` is NOT this case —
        // an active team with a null map keeps the `lane-state-unmapped` posture, C3.3.)
        labels.push("state-mapping-disabled");
      } else {
      try {
        const resolved = resolveLaneState(context.config, context.snapshot, unit.routing.teamKey, lane);
        if (resolved === null) {
          labels.push("lane-state-unmapped"); // never a silent guess (C6.2)
        } else if (isCreate) {
          labels.push(`lane:${lane}`); // the create carries the mapped state (C6.3)
        } else if (issue !== undefined && issue.stateType !== resolved.stateType) {
          labels.push(`lane:${lane}`);
          changedFields.push("state");
          if (decision === "no-change") decision = "update";
        }
        // mapped AND live state already matches ⇒ no drift, no label (idempotent, C6.2)
      } catch (error) {
        if (!(error instanceof EngineError)) throw error;
        labels.push("validation:lane-state", `reason:${error.message}`);
        decision = "conflict"; // surfaced for the human via the report conflicts section
        assertions.push({ guarantee: "lane-state-validation", status: "fail", detail: error.message });
      }
      }
    }
  }

  // 034 A-034-0 (state-ops C4.4; data-model §5): derivation honesty — derived cells carry
  // `completion-derived:<signal>`, status-driven cells add `status-class:<class>`, and an
  // UNRECOGNIZED status line rides the task's row even on an otherwise no-change cell
  // (observability without any status decision of its own — FR-013/FR-017). Frozen cells
  // gain nothing (matrix §4); a disabled mapping keeps the 024 byte-identical disabled
  // posture (C2.2: zero state semantics, this module included).
  if (!outcome.unresolvedConflict && mappingActive && completionTarget !== undefined) {
    if (completionTarget.signal !== "checkbox") labels.push(`completion-derived:${completionTarget.signal}`);
    if (completionTarget.signal === "status" && completionTarget.statusClass !== undefined) {
      labels.push(`status-class:${completionTarget.statusClass}`);
    }
    // US4-3 (data-model §5): a value recognized through the team's CONFIG vocabulary is
    // visible as such — and carries NO unrecognized label (the mark only ever pairs with
    // a miss in BOTH vocabularies).
    if (completionTarget.signal === "status" && completionTarget.recognizedViaConfig) {
      labels.push("status-vocabulary:config");
    }
    if (completionTarget.statusLineUnrecognized) labels.push("status-line-unrecognized");
  } else if (
    !outcome.unresolvedConflict &&
    !mappingActive &&
    (task.checked !== undefined || task.statusValue !== undefined || task.completionSignal !== undefined) &&
    !labels.includes("state-mapping-disabled")
  ) {
    // FR-023 honesty on every fact-bearing cell while mapping is OFF — the drift branch
    // labels its own cells; this arm extends the visibility to creates and no-change
    // confirmations so the report always explains the absence of a state channel.
    labels.push("state-mapping-disabled");
  }

  // 034 A-034-0 (state-ops C2.4 channel-bound lesson, generalized; FR-006/AC5, matrix §5):
  // a description conflict freezes DESCRIPTION semantics only — a completion drift on a
  // conflict cell whose action PUSHES to the issue (`overwrite-linear`/`linear-wins`/
  // `prefer-newer` — 025 R6/T017's push classification) rides the SAME updateIssue patch.
  // Without it, the feature's core flow — a STATUS LINE or CRITERIA edit, which lives in
  // the mirrored body region — would resolve to `spec-changed`/`overwrite-linear` and have
  // its state move silently dropped (the fleet's channel-drop defect class; spec
  // scenarios 4/5/12 mandate the move lands). The move never rides frozen, skipped,
  // report-only/degraded or `overwrite-spec` cells — the tracker goes untouched there and
  // the drift re-presents next run.
  if (
    decision === "conflict" &&
    matched &&
    !isCreate &&
    outcome.checkedChanged &&
    mappingActive &&
    completionTarget !== undefined &&
    conflictAction !== undefined &&
    conflictAction !== "overwrite-spec" &&
    conflictAction !== "skip" &&
    !labels.includes("degraded:true")
  ) {
    try {
      const stateId = resolveWorkflowStateId(context.snapshot, unit.routing.teamKey, completionTarget.stateName);
      labels.push(`completion:state-name:${completionTarget.stateName}`, `completion:state-id:${stateId}`);
      changedFields.push("state");
    } catch (error) {
      if (!(error instanceof EngineError)) throw error;
      // C2.3: the validation posture holds for EVERY class beside a conflict too —
      // sanitized label + FAIL assertion (the cell is already a conflict decision).
      labels.push("validation:completion-state", `reason:${error.message}`);
      assertions.push({ guarantee: "completion-state-validation", status: "fail", detail: error.message });
    }
  }

  // 025 R6/T017 — post-branch title-channel pass (contracts/plan-entry-title-consistency.md C1,
  // placed beside the lane-state block — the shipped "add a channel to mutable cells"
  // precedent). The conflict path freezes DESCRIPTION semantics only; a title drift on a
  // conflict cell whose action pushes to the issue rides the SAME updateIssue patch as the
  // description (the fleet's 473-row class: title drift asserted, channel silently dropped).
  // Frozen cells never gain a channel — they gain exactly one verbatim `title-deferred:*`
  // label instead, so the plan is honest instead of silent. Creates sit outside the rule
  // (the created issue carries the derived title directly); I-T1/I-T2 (data-model §2).
  if (matched && !isCreate && outcome.titleChanged) {
    if (decision === "skip-unresolved") {
      labels.push("title-deferred:frozen-unresolved-block");
    } else if (conflictAction === "skip") {
      labels.push("title-deferred:conflict-skip");
    } else if (conflictRenderFile) {
      labels.push("title-deferred:conflict-render-file");
    } else if (decision === "update" || decision === "no-change" || decision === "conflict") {
      if (!changedFields.includes("title")) changedFields.push("title"); // dedup vs the drift-branch push
      if (decision === "no-change") decision = "update"; // a mutating channel promotes the cell
    }
  }

  if (context.mode.hintDisagreed && context.mode.diagnosticReason !== undefined) {
    labels.push(context.mode.diagnosticReason);
  }

  if (task.kind === "document" && unit.specSection === "") {
    // 022 C3.3/R11 — a front-matter-only document mirrors to visible empty content; the
    // entry-label channel carries the `no-content` label (no schema change, never a
    // silent drop). Pushed AFTER the branch lanes so create/frozen label resets keep it.
    labels.push("no-content");
  }

  const entry: PlanTaskEntry = {
    taskUuid: task.stableUuid,
    decision,
    frameworkId: task.frameworkId,
    ...(task.featureName !== undefined ? { featureName: task.featureName } : {}),
    filePath: unit.filePath,
    confidence: match?.confidence ?? "unmatched",
    score: match?.score ?? 0,
    margin: match?.margin ?? 0,
    reasons: labels,
    alternatives: match?.alternatives ?? [],
    changedFields,
    descriptionContentHash: normalizedContentHash(context.normalizer, unit.specSection),
    expectedMarkdownChanges,
    // Frozen gate rule 2 (engine-gates.md): `acceptLowConfidence === false` refuses when
    // ANY entry sits below `high` — the plan-time projection of that gate.
    lowConfidenceGateStatus: (match?.confidence ?? "unmatched") === "high" ? "passed" : "failed",
    ...(unresolvedConflict !== undefined ? { unresolvedConflict } : {}),
    // 026 C4.1/C4.3: the screened presented title rides create cells and every matched
    // cell that CAN carry a title (conflict/deferred cells included — their deferral
    // labels mark them); cells that never write a title (unresolved-block skips) omit it.
    ...(decision === "skip-unresolved" ? {} : { desiredTitle }),
    // 031 A-031-4: container tags ride the entry only when present (absence = 0.13.x shape).
    ...(task.structuralRole !== undefined ? { structuralRole: task.structuralRole } : {}),
    // 036 A-036-2: the document-header display tag rides under BOTH policies.
    ...(task.documentHeader === true ? { documentHeader: true as const } : {}),
    ...(task.groupHeading !== undefined ? { groupHeading: context.screener.screen(task.groupHeading).output } : {}),
    routing: unit.routing,
    ...(match !== undefined ? { match } : {}),
  };

  // 036 T014 (contracts/container-issue-policy.md C2, amended 2026-12-31; contract
  // suppressed-cell-plan-report.md C1.2 placement: cell assembly is after this cell's
  // matching and title derivation, before action assignment and gate arming): container
  // recognition is vocabulary-based — the document header (tag), the structural rollup,
  // and id-LESS group headings are containers; an ID-bearing group heading names actual
  // work (FR-003: `## 2.1: Create schema` stays a task — the quickstart-B pin). Under
  // `"suppress"` the cell re-marks: mutation channels clear (changedFields, expected
  // markdown, title-drift labels, unresolvedConflict, the low-confidence arm), display
  // and match provenance stay (S4 feeds the cleanup-candidate ledger). Under `"issues"`
  // nothing here runs — the pre-036 decision lane is byte-untouched (C3); the display
  // tag above is the only addition.
  const containerKind: PlanTaskEntry["containerKind"] =
    task.documentHeader === true
      ? "document-header" // precedence: the rollup IS the header line (data-model E2)
      : task.structuralRole === "rollup"
        ? "rollup"
        : task.structuralRole === "group" && task.localTaskId === undefined
          ? "group"
          : undefined;
  if (context.config.containerIssuePolicy === "suppress" && containerKind !== undefined) {
    const suppressed: PlanTaskEntry = {
      ...entry,
      decision: "suppressed-container",
      containerKind,
      changedFields: [],
      expectedMarkdownChanges: [],
      lowConfidenceGateStatus: "passed",
      reasons: entry.reasons.filter((r) => r !== "title-changed" && r !== "title-prefix-changed"),
    };
    delete (suppressed as { unresolvedConflict?: boolean }).unresolvedConflict;
    return { entry: suppressed, assertions };
  }
  return { entry, assertions };
}

/**
 * Build the plan over `o.repositoryRoot` with the advisory `o.mode` hint (reality wins —
 * research R2). Persists `StoredPlan` to `plans/<planId>.json` and the paired
 * `reports/<runId>/report.json` + `report.md` (state directory only; frozen
 * `plan-report.schema.json` conformance; screener-passed — research R13).
 * ZERO tracker mutations and ZERO repository writes end-to-end (constitution I; frozen
 * `SyncEngine` contract; T027 asserts the fake-port call log and repo bytes).
 */
export async function buildSyncPlan(
  deps: EngineDependencies,
  options: ResolvedEngineOptions,
  o: BuildPlanOptions,
): Promise<Plan> {
  const config = deps.config;
  const screener = resolveScreener(deps, options);

  // ── Stage 1: discover + parse (deterministic 003 order; bytes read exactly once). ──
  const discovery = await discoverTaskFiles({
    repositoryRoot: o.repositoryRoot,
    config,
    gitContext: true, // HEAD guard material; absence tolerated (001 R1.10)
  });
  const registry = createAdapterRegistry(config);
  const adapterById = new Map<string, FrameworkAdapter>(registry.enabledAdapters.map((a) => [a.id, a]));

  let units: TaskUnit[] = [];
  const fileHashes: Record<string, string> = {};
  for (const file of discovery.files) {
    const bytes = readFileSync(join(discovery.root, file.filePath));
    fileHashes[file.filePath] = createHash("sha256").update(bytes).digest("hex");
    const adapter = adapterById.get(file.adapterId) ??
      (Object.hasOwn(builtInAdapters, file.adapterId)
        ? builtInAdapters[file.adapterId as FrameworkId]
        : undefined);
    if (adapter === undefined) {
      throw new EngineError(
        `discovery selected adapter '${file.adapterId}' for '${file.filePath}' but the registry does not carry it — plan build aborted`,
      );
    }
    if (!isBuiltInFrameworkId(adapter.id)) {
      // Custom adapters (003 FR-011) arrive only through `DiscoveryOverrides`, which the
      // engine never carries; the frozen `TaskFile.frameworkId` union would not admit a
      // custom identity into the plan surface.
      throw new EngineError(
        `adapter '${adapter.id}' is not a built-in framework identity — custom adapters require discovery overrides the sync engine does not accept`,
      );
    }
    const content = bytes.toString("utf8");
    const rawLines = content.split(/\r\n|\r|\n/);
    const parseAdapter = adapter as TaskFileAdapter; // `id` narrowed to the frozen literal above
    const parsed = parseTaskFile(file.filePath, content, parseAdapter, config, file.identityQualifier);
    const routing = resolveRouting(file.filePath, config);
    for (const task of parsed.file.tasks) {
      const derivedBase = derivedPresentationTitle(deriveTitle(task, config).baseTitle, task, adapter, config);
      units.push({
        task,
        filePath: file.filePath,
        specSection: mirrorRegion(rawLines, task),
        routing,
        // Undecorated presentation base (026 C1) — adapters carrying
        // `titleTagPattern` strip capability tags from it (017 C3.5, inert otherwise);
        // the preset gate composes the tracker-facing form on top of it.
        derivedTitle: derivedBase,
        presentedTitle: applyTitlePreset(derivedBase, task.featureName, config.issueTitlePreset),
      });
    }
  }
  // ── 038 T016 (contract superpowers-archive-root.md C4.2): same-stem title
  // qualification. Files carrying the discovery-computed `identityQualifier` (a stem
  // claimed under BOTH recognized roots — all but the first, ascending path order)
  // present `<title> (<claiming base-directory>)`. Derived-title only (031 posture):
  // the RAW task title render span is untouched, re-parse re-derives the identical
  // qualifier every run, checkpoints/desiredTitle/census carry it, and single-
  // occurrence stems — every other file — stay byte-identical (SC-005). ──
  {
    const fileQualifiers = new Map(
      discovery.files
        .filter((file) => file.identityQualifier !== undefined)
        .map((file) => [file.filePath, file.identityQualifier as string]),
    );
    if (fileQualifiers.size > 0) {
      units = units.map((unit) => {
        const qualifier = fileQualifiers.get(unit.filePath);
        if (qualifier === undefined) return unit;
        const derivedTitle = `${unit.derivedTitle} (${qualifier})`;
        return {
          ...unit,
          derivedTitle,
          presentedTitle: applyTitlePreset(derivedTitle, unit.task.featureName, config.issueTitlePreset),
        };
      });
    }
  }

  // 031 T027 (structural-issue-tree C3.2/R9): same-title rollup qualification within a
  // feature — every same-title file after the first (ascending path order) presents its
  // rollup as `<title> (<basename>)`. The RAW task title (the render span) is untouched;
  // the qualifier joins the derived base so checkpoints, plan `desiredTitle`, and the
  // reports all carry it (and the census sees the titles as distinct).
  {
    const rollupQualifiers = rollupTitleQualifiers(units.map((unit) => unit.task));
    if (rollupQualifiers.size > 0) {
      units = units.map((unit) => {
        const qualifier = rollupQualifiers.get(unit.task.stableUuid);
        if (qualifier === undefined) return unit;
        const derivedTitle = unit.derivedTitle + qualifier;
        return {
          ...unit,
          derivedTitle,
          presentedTitle: applyTitlePreset(derivedTitle, unit.task.featureName, config.issueTitlePreset),
        };
      });
    }
  }
  units.sort(compareWorkingOrder);

  // ── 022 C2.4 / R8: repository-side durable-identity scan, after parse and BEFORE
  // matching. Two or more parsed tasks sharing one `Stable_UUID` (for document
  // identities: one mission, two documents, one normalized WP id) refuse plan build with
  // the deterministic finding — framework, mission, id, colliding paths byte-wise
  // ascending. No plan object exists, so no apply is reachable and no winner is guessed.
  {
    const unitsByUuid = new Map<string, TaskUnit[]>();
    for (const unit of units) {
      const bucket = unitsByUuid.get(unit.task.stableUuid);
      if (bucket === undefined) unitsByUuid.set(unit.task.stableUuid, [unit]);
      else bucket.push(unit);
    }
    for (const [uuid, bucket] of [...unitsByUuid.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
      // Scoped to DOCUMENT-kind units (C2.4 is the document-identity rule): duplicate
      // ids among heading/checklist tasks stay on their pinned legacy warn-and-continue
      // lane (SC-005 — other identities' plan output is byte-identical).
      if (bucket.filter((unit) => unit.task.kind === "document").length < 2) continue;
      const first = bucket[0]!.task;
      throw new DocumentIdentityCollisionError(
        uuid,
        first.frameworkId,
        first.featureName ?? "",
        first.localTaskId ?? "",
        [...new Set(bucket.map((unit) => unit.filePath))],
      );
    }
  }

  // ── Stage 3: match (006 over the 007-fetched scope; integrity abort on collision). ──
  const { issues, candidates } = await projectMatchCandidates(deps);
  const taskInputs: TaskMatchInput[] = units.map((unit) => ({ task: unit.task, routing: unit.routing }));
  const matching = matchAllTasks(taskInputs, candidates, config);

  const issueById = new Map(issues.map((issue) => [issue.id, issue]));
  const matchByTaskUuid = new Map(matching.matches.map((m) => [m.taskUuid, m]));
  const unmatchedTaskUuids = new Set(matching.unresolved.map((u) => u.taskUuid));

  // 030 C15.1.1 — resolve each candidate's carrier Feature_Component once per run:
  // metadata `featureName` FIRST, the exact decoration grammar as fallback; `plain` ⇒
  // no component anywhere (the gate and the loud posture are inert there, C15.4.2).
  const carrierFeatureByIssueId = new Map<string, string>();
  if (config.issueTitlePreset !== "plain") {
    for (const candidate of candidates) {
      const feature = candidate.featureName ?? parseFeatureDecoration(candidate.title, config.issueTitlePreset);
      if (feature !== undefined) carrierFeatureByIssueId.set(candidate.issueId, feature);
    }
  }

  // Workflow snapshot for completion name→id resolution (data-model §6: captured at
  // plan time; apply re-fetches before mutation).
  const snapshot = await deps.port.discoverMetadata(Object.keys(config.teams));

  // ── Stage 4: mode (checkpoint reality wins over the hint) + checkpoint map. ──
  const storeFile = await readCheckpointStore(deps.state);
  const mode = selectMode(storeFile, o.mode);

  // ── 024 C4.1 (T014): bootstrap existence validation — ONLY in bootstrap mode, against
  // the stage-3 snapshot already fetched (C4.3: no extra Linear_Port calls). A mapped
  // name the team's live workflow does not offer (default or configured) refuses the run
  // HERE, before planning, reporting, journaling, or any mutation (C4.5); sync runs
  // never execute it (FR-011).
  if (mode.mode === "bootstrap") {
    assertBootstrapStateMapping(config, snapshot);
  }

  const conflictMap: ConflictResolutionMap =
    mode.mode === "bootstrap" ? config.bootstrapConflictMap : config.syncConflictMap;
  const normalizer = resolveConfiguredNormalizer(
    config.descriptionNormalizationProfile,
    options.normalizationProfiles,
  );

  // ── 023 C6.1/C6.3: mission status-event logs — read-only, plan-build-only, the SOLE
  // status authority. Only level-1 document units consult them (children derive no
  // state), and only adapters whose row ships a `statusEventFileName` (built-in
  // spec-kitty, A-023-1). A missing log is the empty posture, never an error.
  const statusByMission = new Map<string, MissionStatus>();
  const docIdsByMission = new Map<string, Set<string>>();
  {
    const taskPathsByFileName = new Map<string, Set<string>>();
    for (const unit of units) {
      const task = unit.task;
      if (task.kind !== "document" || task.parentUuid !== undefined) continue;
      const fileName = builtInAdapters[task.frameworkId].statusEventFileName;
      const mission = missionDirectory(unit.filePath);
      if (fileName === undefined || mission === undefined) continue;
      const paths = taskPathsByFileName.get(fileName) ?? new Set<string>();
      paths.add(unit.filePath);
      taskPathsByFileName.set(fileName, paths);
      const ids = docIdsByMission.get(mission) ?? new Set<string>();
      if (task.localTaskId !== undefined) ids.add(task.localTaskId);
      docIdsByMission.set(mission, ids);
    }
    for (const [fileName, paths] of [...taskPathsByFileName.entries()].sort(([a], [b]) => (a < b ? -1 : 1))) {
      for (const [mission, status] of loadMissionStatuses(discovery.root, paths, fileName)) {
        statusByMission.set(mission, status);
      }
    }
  }

  // ── Stages 5–6: classify + resolve + assemble per task (working order). ──
  const context: EntryContext = {
    config,
    mode,
    conflictMap,
    checkpoints: storeFile.checkpoints,
    normalizer,
    issueById,
    carrierFeatureByIssueId,
    matchByTaskUuid,
    unmatchedTaskUuids,
    snapshot,
    statusByMission,
    screener,
  };
  const entries: PlanTaskEntry[] = [];
  const validationAssertions: PlanReportAssertion[] = [];
  // Findings ride the report's assertion channel (C6.3): malformed lines leave behind
  // only their COUNT — the bytes never reach plan or report — and unknown wp_ids are
  // named but ignored, nothing is conjured for them. Mission order is deterministic.
  for (const mission of [...statusByMission.keys()].sort()) {
    const status = statusByMission.get(mission)!;
    if (status.malformedCount > 0) {
      validationAssertions.push({
        guarantee: "status-event-log",
        status: "fail",
        detail:
          `${mission}: status-event log carries ${status.malformedCount} malformed line(s) — ` +
          `counted and skipped; their content never propagates (C6.3)`,
      });
    }
    const known = docIdsByMission.get(mission) ?? new Set<string>();
    const unknownIds = [...status.lanes.keys()].filter((id) => !known.has(id)).sort();
    if (unknownIds.length > 0) {
      validationAssertions.push({
        guarantee: "status-event-unknown-wp",
        status: "fail",
        detail:
          `${mission}: status-event log names work-package id(s) outside the mission's ` +
          `documents (${unknownIds.join(", ")}) — ignored, no task is conjured (C6.3)`,
      });
    }
  }
  const byUuid = new Map<string, Task>(units.map((unit) => [unit.task.stableUuid, unit.task]));
  for (const unit of units) {
    const built = buildEntry(unit, context);
    entries.push(built.entry);
    validationAssertions.push(...built.assertions);
  }

  // ── Stage 6.5: 036 T014 (contracts/container-issue-policy.md C2;
  // contracts/suppressed-cell-plan-report.md C1.2) — container disposition happens in
  // `buildEntry` (the cell-assembly point inside this loop): the recognition rule needs
  // the task vocabulary (`localTaskId`) and applies AFTER that cell's matching and
  // title derivation, before action-adjacent validation and gate arming. See the guard
  // in buildEntry; `lowConfidencePresent` and the census below read the final entries.

  // 025 T018 — `title-channel-consistency` (contracts/plan-entry-title-consistency.md C2;
  // mirrors the completion/lane-state validation pattern): I-T1 aggregated per plan —
  // every entry asserting title drift carries the `title` channel or a
  // `title-deferred:*` label. 026 C3.2 — the guarantee accepts the machine label
  // `title-prefix-changed` exactly where it accepted `title-changed`. Deferrals ⇒ one
  // aggregated PASS naming the causes (emitted only when N ≥ 1 — clean plans stay
  // byte-identical, FR-009). Unlabeled disagreement (the fleet's 473-row class) ⇒ FAIL;
  // by-construction unreachable after the T017 post-branch pass — this guards future
  // branch edits.
  {
    const titleLabels = new Set(["title-changed", "title-prefix-changed"]);
    const driftCells = entries.filter((entry) => entry.reasons.some((r) => titleLabels.has(r)));
    const offenders = driftCells.filter(
      (entry) => !entry.changedFields.includes("title") && !entry.reasons.some((r) => r.startsWith("title-deferred:")),
    );
    if (offenders.length > 0) {
      validationAssertions.push({
        guarantee: "title-channel-consistency",
        status: "fail",
        detail: `${offenders.length} cell(s) assert title drift without a title channel or deferral label`,
      });
    } else {
      const causes = [
        ...new Set(
          driftCells.flatMap((entry) =>
            entry.reasons.filter((r) => r.startsWith("title-deferred:")).map((r) => r.slice("title-deferred:".length)),
          ),
        ),
      ].sort();
      const deferredCount = driftCells.filter((entry) => entry.reasons.some((r) => r.startsWith("title-deferred:"))).length;
      if (deferredCount > 0) {
        validationAssertions.push({
          guarantee: "title-channel-consistency",
          status: "pass",
          detail: `title drift deferred for ${deferredCount} cell(s): ${causes.join(", ")}`,
        });
      }
    }
  }

  // Unmapped issues — separate report section (009 FR-007); titles screened.
  const unmappedIssues: UnmappedIssue[] = matching.unmappedIssues.flatMap((issueId) => {
    const issue = issueById.get(issueId);
    if (issue === undefined) return [];
    return [
      {
        issueId: issue.id,
        teamKey: issue.teamKey,
        project: issue.projectId,
        title: screener.screen(issue.title).output,
        parentMapped: deriveParentMapped(issue, units, byUuid, matchByTaskUuid),
      },
    ];
  });

  const planWithoutId = {
    generatedAt: deps.clock.now().toISOString(),
    repositoryRoot: discovery.root,
    guards: {
      fileHashes,
      headCommit: discovery.git?.headCommit ?? null,
    },
    lowConfidencePresent: entries.some((entry) => entry.lowConfidenceGateStatus === "failed"),
    entries,
    unmappedIssues,
    // 038 T021 (contract archive-exclusion-report.md C1.2): the discovery observation
    // rides the plan verbatim, present iff non-empty — every surface (plan reports and
    // apply run reports, which rebuild from this plan) renders it identically.
    ...(discovery.excludedArchivedPlans !== undefined && discovery.excludedArchivedPlans.length > 0
      ? {
          archivedPlanExclusions: {
            count: discovery.excludedArchivedPlans.length,
            files: discovery.excludedArchivedPlans,
          },
        }
      : {}),
  };
  const plan: Plan = { planId: derivePlanId(planWithoutId), ...planWithoutId };

  // ── Stage 7: persist plan + paired reports (state directory ONLY; R13). ──
  await persistPlan(deps.state, plan);
  const runId = derivePlanReportRunId(plan.planId, deps.clock);
  const pipelineAssertions: PlanReportAssertion[] = [
    {
      guarantee: "zero-tracker-mutations",
      status: "pass",
      detail:
        "plan build invoked read-only port members only (listIssues, listAttachments, discoverMetadata); no create/update/archive/upsert calls (constitution I)",
    },
    {
      guarantee: "zero-repository-writes",
      status: "pass",
      detail:
        "no bytes were written to the repository tree; artifacts land only under the state directory (plans/, reports/)",
    },
    ...validationAssertions,
  ];
  // 029 T028 (C13.1.1) — the read-only containment projection: durable ledger rows +
  // plan join ONLY (zero tracker reads; the lane's zero-mutation posture is untouched).
  // ABSENT when nothing is contained — plan/check bytes stay identical (FR-011).
  const containments = await collectPersistingContainments(deps, plan);
  const report = buildPlanReportJson(plan, {
    assertions: pipelineAssertions,
    ...(containments !== undefined ? { containments } : {}),
    // 039 T020 — the declared-zero BMAD projection rides the discovery evidence
    // (ABSENT upstream ⇒ ABSENT here; untouched plans stay byte-identical, C5.2).
    ...(discovery.bmadEvidence !== undefined ? { bmadEvidence: discovery.bmadEvidence } : {}),
  });
  const markdown = renderPlanReportMarkdown(report);
  await writePlanReportArtifacts(deps.state, runId, report, markdown, screener);

  return plan;
}
