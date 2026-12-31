/**
 * Checkpoint & Conflict Resolution Map shapes (frozen — behavior 008; shape here).
 * Mirror: data-model.md §6–7 (built-in maps from 001 R17.4, overridable).
 */

/** Local per-task record in sync-state.json inside the state directory (read/write 008). */
export interface Checkpoint {
  /** Key. */
  readonly taskUuid: string;
  /** Paired issue. */
  readonly issueId: string;
  /** Last known. */
  readonly checked?: boolean;
  /**
   * 034 A-034-0 (docs/contract-amendments.md, additive, optional): the last-synced resolved
   * target workflow-state NAME — necessary because ANY of the six status classes (and any
   * configuration change to the status mapping) must be drift-detectable (contracts/
   * derived-completion-state-ops.md C3, FR-017a): a stored class enum would read
   * "unchanged" after a retarget and strand issues on the old state, while a stored
   * resolved NAME makes both author edits and operator reconfiguration converge. Legacy
   * records lacking the field read through `checked` via CURRENT configuration
   * (`completionState ?? (checked === true ? doneName : backlogName)`); no migration pass.
   * Written whenever `checked` is written (the task carried a completion/status fact).
   */
  readonly completionState?: string;
  /** Last known derived title. */
  readonly title: string;
  /**
   * 026 amendment A-026-2 (additive, optional): the screened UNDECORATED title the tool
   * wrote — the exact classification input for the prefix-vs-text taxonomy
   * (contracts/tracker-title-presentation.md C3). Legacy records lacking the field read
   * as pre-upgrade state (`effectiveBase := title`); no migration pass, no back-fill
   * without a write. A title-advancing write sets `title`/`baseTitle`/`featureName`
   * atomically (C2.1) — `featureName` is recorded only when the feature identity
   * participated in the presentation title (the record describes what was WRITTEN).
   */
  readonly baseTitle?: string;
  /** 026 amendment A-026-2: the feature identity used for the presentation title (FR-010; explicit move detection, FR-013). */
  readonly featureName?: string;
  /** ISO-8601 tracker-side update time at last sync. */
  readonly issueUpdatedAt: string;
  /** Workflow state type at last sync. */
  readonly issueStateType: string;
  /** sha256 hex of mirrored description at last sync. */
  readonly descriptionContentHash: string;
}

export type DescriptionConflictType = "linear-changed" | "spec-changed" | "both-changed";

export type ConflictAction =
  | "overwrite-linear"
  | "overwrite-spec"
  | "report-only"
  | "skip"
  | "prefer-newer"
  | "fail";

/** Independently configured per mode (bootstrap / sync). */
export type ConflictResolutionMap = Record<DescriptionConflictType, ConflictAction>;
