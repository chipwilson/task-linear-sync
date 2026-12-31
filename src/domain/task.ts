/**
 * Canonical task-model shapes (frozen — 002 owns the shape; 004 owns derivation/computation).
 * Mirror: specs/002-core-domain-contracts/contracts/task-model.md, data-model.md §1–2.
 * Amendment rule (FR-008): changes here are constitution-governed cross-feature amendments.
 */

/** Canonical framework identifiers (001 Glossary: Supported_Framework). */
export type FrameworkId = "bmad" | "spec-kit" | "open-spec" | "kiro" | "spec-superpower" | "spec-kitty" | "generic";

/**
 * Task extraction kinds. Amended 2026-11-21 by feature 022 (docs/contract-amendments.md,
 * A-022-0): `"document"` added for the document-unit task mode (one work-package document
 * = one task). Additive only — every prior value keeps its meaning, its state payloads,
 * and its `Stable_UUID` seeds.
 */
export type TaskKind = "heading" | "checklist" | "document";

/**
 * The six status classes of the configurable status mapping (034 amendment A-034-0;
 * specs/034-fix-done-status-derivation/data-model.md §1). Parsing records the BUILT-IN
 * default class of a recognized status line (`Task.statusDefaultClass`); the engine
 * resolves class → the team's mapped workflow-state NAME (contracts/
 * derived-completion-state-ops.md C1). A vocabulary/config concept, never a tracker
 * state-type enum.
 */
export type StatusClass = "done" | "started" | "review" | "todo" | "backlog" | "canceled";

/**
 * Inclusive line range of the mirrored task section (001 R2.17).
 *
 * Amended 2026-11-24 by feature 023 (docs/contract-amendments.md, A-023-0): additive
 * `promotedRanges` — the inclusive line spans mirrored OUT of a DOCUMENT task because
 * their subtask sections ride promoted child issues instead. Consumed ONLY by the
 * document-kind mirror slice (`kind === "document"` with non-empty ranges); every other
 * kind — and every empty/absent case — keeps the contiguous `startLine..endLine` slice
 * byte-for-byte. Additive only: no existing field's seed, payload, or behavior changes.
 */
export interface TaskBodyExtent {
  /** 1-based, the task's own line. */
  readonly startLine: number;
  /** Inclusive; last line before next task / sibling-or-shallower heading. */
  readonly endLine: number;
  /**
   * 023 A-023-0 (additive): inclusive `[startLine, endLine]` spans promoted to child
   * issues; present only on document tasks with promoted children (depth ≥ 2).
   */
  readonly promotedRanges?: ReadonlyArray<readonly [number, number]>;
}

export interface IssueRef {
  /** Equals the configured confirmationKey when parsed from the line. */
  readonly key: string;
  /** >= 1 */
  readonly number: number;
}

/**
 * Stable positional identity, line-accurate location, nesting, and sync-relevant state of
 * one actionable unit (data-model §1).
 */
export interface Task {
  /** Deterministic v5-shaped UUID — identity anchor; never an in-file marker (R11). */
  readonly stableUuid: string;
  readonly kind: TaskKind;
  /** Repository-relative POSIX path of the TaskFile. */
  readonly filePath: string;
  /** 1-based line position; integer >= 1. */
  readonly lineNumber: number;
  readonly frameworkId: FrameworkId;
  /** Adapter-derived; absent when underivable. */
  readonly featureName?: string;
  /** Parsed identifier (e.g. `Task 1.2`, `T001`) when grammar matched. */
  readonly localTaskId?: string;
  /** Text of most recent phase-pattern heading. */
  readonly phase?: string;
  /** 031 A-031-4: container role — present iff a heading task is a structural container
   * (`structuralHeadings` adapter under policy `container`): exactly one `"rollup"` per
   * file (first draft in file order), `"group"` for the section headings beneath it. */
  readonly structuralRole?: "rollup" | "group";
  /** 031 A-031-4: policy `structure` only — the enclosing group heading's title span
   * recorded on the checklist tasks of that section; report/tree-facing, never sent to
   * the tracker. */
  readonly groupHeading?: string;
  /** 036 A-036-2: the heading draft IS the document-title heading (021 C1 detection:
   * first non-blank/non-fenced line, ATX level 1, grammar-matching, yields no
   * `Local_Task_ID`) — set under EVERY adapter, policy-independent (a structural
   * rollup carries BOTH this tag and `structuralRole: "rollup"`; a synthesized rollup
   * carries only `structuralRole`). Container recognition
   * (contracts/container-issue-policy.md C2). */
  readonly documentHeader?: true;
  /** Raw title as parsed (pre-derivation). */
  readonly title: string;
  /** Present iff kind === "checklist". */
  readonly checked?: boolean;
  /**
   * 034 A-034-0 (docs/contract-amendments.md): the content-derived completion signal
   * (done-direction). Present iff a marker/criteria signal of
   * specs/034-fix-done-status-derivation/contracts/completion-derivation.md (C1/C2) fired;
   * heading kind only. Excluded from the Stable_UUID seed (mutable content — frozen
   * `taskStableSeed` below). Document-kind tasks never carry these fields — the mission
   * lane-event log remains their SOLE status authority (023 C6).
   */
  readonly completionSignal?: "marker" | "criteria";
  /**
   * 034 A-034-0: the NORMALIZED value of the task's first recognized status line
   * (completion-derivation.md C3.1/C3.2 grammar; heading OR checklist kind). A FACT
   * recorded by parsing, NOT a decision — the engine resolves it through the team's
   * configurable vocabulary/mapping (`resolveCompletionTarget`, contracts/
   * derived-completion-state-ops.md C1). No field ⇒ no status line.
   */
  readonly statusValue?: string;
  /**
   * 034 A-034-0: the BUILT-IN default class of `statusValue` when the default wordlist
   * matches (completion-derivation.md C3.3). Absent with a present `statusValue` ⇒ no
   * default match (the team's config vocabulary may still recognize it; a miss in both
   * is final-unrecognized, decided engine-side — never a parsing guess).
   */
  readonly statusDefaultClass?: StatusClass;
  /** Nearest enclosing checklist/heading task (indent-stack result). */
  readonly parentUuid?: string;
  /** Ordered nested checklist children; entries reference tasks in the same filePath. */
  readonly childUuids: readonly string[];
  /** Visible `[<KEY>-<N>]` reference where key equals the configured Confirmation_Key. */
  readonly issueRef?: IssueRef;
  /** Inclusive line range of the mirrored section. */
  readonly taskBody: TaskBodyExtent;
  /** true iff taskBody region contains Conflict_Markers; freezes the task for reconciliation (008). */
  readonly unresolvedConflict: boolean;
}

export interface TaskFile {
  /** Repo-relative POSIX; sorted deterministically within results. */
  readonly filePath: string;
  /** Selected by adapter detection (003). */
  readonly frameworkId: FrameworkId;
  readonly featureName?: string;
  /** Repo-relative paths of existing configured sibling spec docs; absent siblings omitted without error. */
  readonly siblingDocuments: readonly string[];
  /** In file order (ascending lineNumber). */
  readonly tasks: readonly Task[];
}

/** Machine-readable framework context persisted with sync state (001 Glossary). */
export interface FrameworkMetadata {
  readonly frameworkId: FrameworkId;
  readonly featureName?: string;
  readonly filePath: string;
  readonly localTaskId?: string;
}

/**
 * Stable positional seed for Stable_UUID derivation (constitution Principle II, research R11).
 * 002 freezes the seed *string* layout; 004 computes the UUID.
 *
 * Frozen layout:
 *   frameworkId + "\u0000" + (featureName ?? "") + "\u0000" + (localTaskId ?? `${ordinal}:${filePath}`)
 *
 * The ordinal+file fallback uses a colon so the NUL separator never becomes ambiguous.
 * Excluded by construction: visible issue prefix, checkbox state, title text.
 */
export function taskStableSeed(
  t: Pick<Task, "frameworkId" | "featureName" | "localTaskId">,
  fallback: { ordinal: number; filePath: string },
): string {
  const stableIdentity = t.localTaskId ?? `${fallback.ordinal}:${fallback.filePath}`;
  return [t.frameworkId, t.featureName ?? "", stableIdentity].join("\u0000");
}
