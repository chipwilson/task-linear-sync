/**
 * `parseTaskFile` orchestrator (contracts/parsing-api.md; spec Purpose: "a pure function
 * over file content plus the adapter conventions"). Pipeline (tasks.md T023):
 * split → conflict scan → extract (skipping block-interior lines) → extents → per task
 * `unresolvedConflict = blocksIntersecting(taskBody)` (FR-009),
 * `stableUuid = deriveStableUuid(taskStableSeed(task, { ordinal, filePath }), config.toolId)`
 * with ordinal = 0-based index in ascending-line order (parsing-api rule 11),
 * `frameworkId = adapter.id`, `featureName` from `adapter.featureName(filePath)` onto
 * file + ParseResult + every task (FR-008).
 *
 * Validation (data-model § 1): conflict spans never overlap (scan invariant); no task
 * start line lies inside a block (frozen lines are never extracted); exclusions are
 * non-fenced lines (the scan only excludes unfenced lines).
 *
 * A-022-2 (022, T019): when the consumed adapter carries `documentTaskRule`, the file
 * goes through the document-unit pipeline INSTEAD of heading/checklist extraction
 * (contracts/parsing-api.md rule 13): 0-or-1 `document`-kind draft, zero line-scanning
 * for files that fail recognition (claimed documentation). The conflict scan and the
 * depth-cap refusal run unchanged upstream of the branch; 020 folding is inert for a
 * single parentless depth-1 draft (R4).
 */
import { taskStableSeed } from "../domain/task.js";
import type { Task, TaskFile } from "../domain/task.js";
import type { ResolvedConfig } from "../config/schema.js";
import type { TaskFileAdapter } from "./adapter.js";
import { splitLines } from "./content.js";
import { scanConflictBlocks, frozenLineSet, blocksIntersecting } from "./conflict.js";
import type { ConflictBlock } from "./conflict.js";
import { extractTasks } from "./extract.js";
import type { ExclusionRecord, TaskDraft } from "./extract.js";
import { validateTaskDepthCap, foldDraftsOverCap } from "./depth.js";
import { deriveDocumentTasks } from "./document.js";
import { deriveCompletionFacts } from "./completion.js";
import { deriveExtents } from "./extent.js";
import { collectDuplicateWarnings } from "./warnings.js";
import type { ParseWarning } from "./warnings.js";
import { deriveStableUuid } from "./identity.js";

/** Complete output of one parse of one task file (data-model § 1). */
export interface ParseResult {
  readonly file: TaskFile;
  /** Sorted ascending by `lineNumber`; excluded items appear ONLY here (FR-004). */
  readonly exclusions: readonly ExclusionRecord[];
  /** Ascending `startLine`; the renderer's freeze set (FR-009, FR-012). */
  readonly conflictBlocks: readonly ConflictBlock[];
  /** Deterministic order: by kind, then by shared value (FR-007). */
  readonly warnings: readonly ParseWarning[];
  /** Adapter-derived file-level `Feature_Name` (FR-008); ABSENT when underivable. */
  readonly featureName?: string;
}

/**
 * 018 A-018-2: an `identityFileScope` adapter composes the file basename into the local-id
 * SEED INPUT only — `taskStableSeed`, its frozen layout, and every other adapter's seeds
 * stay byte-identical; `Task.localTaskId` stays the bare id. Shared by the extraction and
 * document pipelines (A-022-2).
 *
 * 038 (contract superpowers-archive-root.md C4): an OPTIONAL file-scoped `identityQualifier`
 * (same-stem duplicate across the two recognized roots) is composed between basename and
 * local id — seed INPUT only, and only while the duplicate persists; absent qualifier keeps
 * the pre-038 composition byte-identical (SC-005).
 */
function composeSeedLocalTaskId(
  adapter: TaskFileAdapter,
  filePath: string,
  localTaskId: string | undefined,
  identityQualifier?: string,
): string | undefined {
  if (localTaskId === undefined || adapter.identityFileScope !== true) return localTaskId;
  const basename = filePath.slice(filePath.lastIndexOf("/") + 1);
  const scope = identityQualifier === undefined ? basename : `${basename}\u0000${identityQualifier}`;
  return `${scope}\u0000${localTaskId}`;
}

/**
 * 031 T027 (structural-issue-tree C3.2/R9; data-model §5) — same-title rollup
 * qualification: when ONE feature contains more than one task file whose rollup titles
 * collide, EVERY same-title file after the first, in ascending path order, gets
 * ` (<basename>)` appended to its rollup's BASE TITLE (e.g. `Tasks (follow-ups)`).
 *
 * The qualifier is part of the DERIVED base title only — it lands in checkpoints, plan
 * `desiredTitle`, and reports, and never in a repository line (renders write the RAW
 * task title, so heading text is never rewritten and re-parse re-derives the identical
 * qualifier every run). An already-qualified heading text is never double-prefixed
 * (FR-007). Keyed by rollup `stableUuid`.
 */
export function rollupTitleQualifiers(tasks: readonly Task[]): Map<string, string> {
  const byKey = new Map<string, Task[]>();
  for (const task of tasks) {
    if (task.structuralRole !== "rollup") continue;
    const key = `${task.featureName ?? ""}\u0000${task.title}`;
    const bucket = byKey.get(key);
    if (bucket === undefined) byKey.set(key, [task]);
    else bucket.push(task);
  }
  const out = new Map<string, string>();
  for (const bucket of byKey.values()) {
    const files = [...new Set(bucket.map((task) => task.filePath))].sort((a, b) => a.localeCompare(b, "en"));
    if (files.length < 2) continue; // unique title within the feature — no qualifier
    for (const task of bucket) {
      if (files.indexOf(task.filePath) === 0) continue; // the FIRST file keeps the plain title
      const base = task.filePath.slice(task.filePath.lastIndexOf("/") + 1).replace(/\.[^.]+$/, "");
      const qualifier = ` (${base})`;
      if (task.title.endsWith(qualifier)) continue; // FR-007: never double-prefixed
      out.set(task.stableUuid, qualifier);
    }
  }
  return out;
}

/**
 * Parse one task file. Pure and total: malformed Markdown still parses; there is no I/O,
 * no clock, and no adapter internals — only the frozen config and the `TaskFileAdapter`
 * interface members (research R1/R2). Identical inputs produce structurally identical
 * `ParseResult`s, field-for-field, including array orders (parsing-api rule 12).
 */
export function parseTaskFile(
  filePath: string,
  content: string,
  adapter: TaskFileAdapter,
  config: ResolvedConfig,
  /** 038 C4: file-scoped same-stem qualifier (see `composeSeedLocalTaskId`); omit for
   * single-occurrence files — every other parse stays byte-identical. */
  identityQualifier?: string,
): ParseResult {
  // 020 C6: an invalid cap refuses BEFORE any parsing work — every lane shares this
  // entry, so refusal is mutation-free everywhere (CLI maps the name to exit 3).
  const depthCap = validateTaskDepthCap(config.maxTaskIssueDepth);
  const lines = splitLines(content, config.tabWidth);
  const conflictBlocks = scanConflictBlocks(lines);
  const frozen = frozenLineSet(conflictBlocks);

  // A-022-2 (T019): the document-unit pipeline replaces heading/checklist extraction
  // wholesale for document-mode adapters (parsing-api rule 13) — 0-or-1 draft per file,
  // and NO line scanning at all for files that fail recognition (claimed documentation).
  // The conflict scan above runs unchanged (R4); the depth-cap refusal ran before this
  // branch, and 020 folding is inert for a single parentless depth-1 draft.
  // A-023-2 (023, T013): when the rule declares `subtaskRule`, in-region anchors become
  // depth-2 child drafts (kind `document`, compose-slot seed `${wpId}\0${subtaskId}`),
  // run through the SAME `foldDraftsOverCap` mechanism via a synthetic two-level draft
  // tree; surviving children are promoted spans on the parent extent, folded ones earn
  // `depth-folded` exclusions, and roster-only ids always earn `subtask-no-anchor`.
  if (adapter.documentTaskRule !== undefined) {
    const derivation = deriveDocumentTasks(filePath, lines.map((line) => line.text), adapter.documentTaskRule);
    const featureName = adapter.featureName(filePath);
    const tasks: Task[] = [];
    const exclusions: ExclusionRecord[] = [];
    if (derivation !== null) {
      const { document, subtasks, rosterMisses } = derivation;
      const parentSeedId = composeSeedLocalTaskId(adapter, filePath, document.localTaskId, identityQualifier);
      const parentUuid = deriveStableUuid(
        taskStableSeed(
          { frameworkId: adapter.id, featureName, localTaskId: parentSeedId },
          { ordinal: 0, filePath },
        ),
        config.toolId,
      );

      // Depth decision (020 mechanism reused): the document is the synthetic heading
      // draft (depth 1), every anchor a synthetic checklist draft under it (depth 2) —
      // `foldDraftsOverCap` then folds all children exactly at cap 1.
      const parentDraft: TaskDraft = {
        kind: "heading",
        lineNumber: document.lineNumber,
        title: document.title,
        indentWidth: 0,
        parent: null,
        children: [],
      };
      const childDrafts: TaskDraft[] = subtasks.map((subtask) => ({
        kind: "checklist",
        lineNumber: subtask.lineNumber,
        title: subtask.title,
        indentWidth: 0,
        parent: parentDraft,
        children: [],
      }));
      const { surviving } = foldDraftsOverCap([parentDraft, ...childDrafts], depthCap);
      const survivorLines = new Set(surviving.map((draft) => draft.lineNumber));
      const promoted = subtasks.filter((subtask) => survivorLines.has(subtask.lineNumber));
      const folded = subtasks.filter((subtask) => !survivorLines.has(subtask.lineNumber));

      tasks.push({
        stableUuid: parentUuid,
        kind: document.kind,
        filePath,
        lineNumber: document.lineNumber,
        frameworkId: adapter.id,
        ...(featureName !== undefined ? { featureName } : {}),
        localTaskId: document.localTaskId,
        title: document.title,
        childUuids: promoted.map((subtask) =>
          deriveStableUuid(
            taskStableSeed(
              {
                frameworkId: adapter.id,
                featureName,
                localTaskId: `${parentSeedId}\u0000${subtask.localTaskId}`, // compose-slot precedent (C3.1)
              },
              { ordinal: 0, filePath },
            ),
            config.toolId,
          ),
        ),
        taskBody: {
          startLine: document.startLine,
          endLine: document.endLine,
          // A-023-0: promoted spans exist ONLY when children survive the cap (C2.4);
          // the flat default never sets the key — the contiguous mirror slice stays
          // byte-identical to 0.6.0 (folded verbatim by omission, the 020 posture).
          ...(promoted.length > 0 ? { promotedRanges: promoted.map((s) => [s.startLine, s.endLine] as const) } : {}),
        },
        unresolvedConflict: blocksIntersecting(document.startLine, document.endLine, conflictBlocks),
      });

      promoted.forEach((subtask, index) => {
        tasks.push({
          stableUuid: tasks[0]!.childUuids[index]!,
          kind: "document",
          filePath,
          lineNumber: subtask.lineNumber,
          frameworkId: adapter.id,
          ...(featureName !== undefined ? { featureName } : {}),
          localTaskId: subtask.localTaskId,
          title: subtask.title,
          parentUuid,
          childUuids: [],
          taskBody: { startLine: subtask.startLine, endLine: subtask.endLine },
          unresolvedConflict: blocksIntersecting(subtask.startLine, subtask.endLine, conflictBlocks),
        });
      });

      // Exclusions (C2.5): folded anchors ride the reused `depth-folded` reason, anchor-
      // less roster ids the new `subtask-no-anchor` reason — kind `subtask` throughout,
      // recognized-but-never-issues (no empty issue ever).
      for (const subtask of folded) {
        exclusions.push({
          lineNumber: subtask.lineNumber,
          kind: "subtask",
          reason: "depth-folded",
          text: lines[subtask.lineNumber - 1]?.text ?? "",
        });
      }
      for (const miss of rosterMisses) {
        exclusions.push({ lineNumber: miss.line, kind: "subtask", reason: "subtask-no-anchor", text: miss.text });
      }
      exclusions.sort((a, b) => a.lineNumber - b.lineNumber);
    }
    const file: TaskFile = {
      filePath,
      frameworkId: adapter.id,
      ...(featureName !== undefined ? { featureName } : {}),
      // Same zero-I/O posture as the extraction lane: sibling probing is discovery's job.
      siblingDocuments: [],
      tasks,
    };
    return { file, exclusions, conflictBlocks, warnings: [], ...(featureName !== undefined ? { featureName } : {}) };
  }

  const { drafts: allDrafts, exclusions: grammarExclusions } = extractTasks(lines, frozen, adapter, config);

  // 020 C3/C5: prune over-cap drafts BEFORE uuid/index/extent building. A folded draft
  // is no longer a task: its line stays verbatim body content of the nearest surviving
  // ancestor (spans are cap-invariant — I3), and it earns exactly one ascending
  // `depth-folded` exclusion. Grammar exclusions (fence/conflict/summary/rollup) were
  // decided upstream and win over folding (precedence, C5).
  const { surviving: drafts, folded } = foldDraftsOverCap(allDrafts, depthCap);
  const exclusions: ExclusionRecord[] = [...grammarExclusions];
  for (const draft of folded) {
    exclusions.push({
      lineNumber: draft.lineNumber,
      kind: "checklist", // headings are depth 1 — only checklist drafts can fold
      reason: "depth-folded",
      text: lines[draft.lineNumber - 1]?.text ?? "",
    });
  }
  exclusions.sort((a, b) => a.lineNumber - b.lineNumber); // deterministic ascending order

  const extents = deriveExtents(drafts, lines, frozen);
  const featureName = adapter.featureName(filePath);

  // 034 T013 (contracts/completion-derivation.md C5): the completion-facts pass runs
  // AFTER 020 depth folding, over the surviving drafts, the folded set, and the body
  // extents — the framework-blind parse core, so EVERY adapter's tasks get the same
  // recognition (FR-024: heading/checklist kinds; documents ride the lane above).
  // Facts only: no configuration is read (C4.3); the fields are excluded from
  // `taskStableSeed` (mutable content — constitution II).
  const completionFacts = deriveCompletionFacts({ lines, frozen, surviving: drafts, folded, extents });

  // 031 T025 (contracts/structural-issue-tree.md C2; data-model §4): container seeds live
  // in the colon-prefixed RESERVED namespace — `:rollup:<filePath>` for the file's single
  // rollup, the heading's grammar id for an identified group, else
  // `:group:<filePath>:<headingOrdinal>` (0-based ordinal over grammar-matched group
  // headings in file order). A colon start is unreachable by grammar ids and by the
  // `${ordinal}:${filePath}` fallback, so the frozen seed layout stays byte-untouched
  // (R5) — only the identity STRING is composed here, at the existing composition point.
  //
  // Policy-invariance (heading-task-policy C3.3): under `structure`, group headings are
  // NOT drafts, so the materialization ordinal — and with it the `${ordinal}:${filePath}`
  // fallback — would shift for every leaf after the first group: the flip would embed the
  // policy in leaf identities. Structural adapters therefore seed unidentified leaves from
  // the line-anchored `:line:<filePath>:<lineNumber>` instead — headings never move, so
  // the same task derives the same uuid under BOTH policies.
  let headingOrdinal = -1;
  const containerSeed = (draft: TaskDraft): string | undefined => {
    if (draft.structuralRole === "rollup") return `:rollup:${filePath}`;
    if (draft.structuralRole === "group") {
      headingOrdinal += 1; // C2.1: every group heading counts, ascending, file order
      return draft.localTaskId ?? `:group:${filePath}:${headingOrdinal}`;
    }
    if (adapter.structuralHeadings === true && draft.localTaskId === undefined) {
      return `:line:${filePath}:${draft.lineNumber}`;
    }
    return undefined;
  };
  const seedIds = drafts.map((draft) => containerSeed(draft) ?? composeSeedLocalTaskId(adapter, filePath, draft.localTaskId, identityQualifier));
  // C2.1 distinct-seed validation — container identities are unique by construction;
  // a violation is an implementation defect, never a consumer state.
  const containerSees = new Set<string>();
  for (const [index, draft] of drafts.entries()) {
    if (draft.structuralRole === undefined) continue;
    const id = seedIds[index] as string;
    if (containerSees.has(id)) throw new Error(`031 C2.1: structural container seed '${id}' is not distinct within ${filePath}`);
    containerSees.add(id);
  }

  // Stable_UUID: the seed comes ONLY from the frozen taskStableSeed (002 R11); the
  // ordinal is the 0-based position in ascending-line (tasks) order (parsing-api rule 11).
  // The identityFileScope seed composition is shared with the document lane (A-022-2).
  const uuids = drafts.map((draft, ordinal) =>
    deriveStableUuid(
      taskStableSeed(
        {
          frameworkId: adapter.id,
          featureName,
          localTaskId: seedIds[ordinal],
        },
        { ordinal, filePath },
      ),
      config.toolId,
    ),
  );
  const indexByLine = new Map(drafts.map((draft, index) => [draft.lineNumber, index] as const));

  const tasks: Task[] = drafts.map((draft, ordinal) => {
    const taskBody = extents.get(draft.lineNumber) ?? { startLine: draft.lineNumber, endLine: draft.lineNumber };
    const parentIndex = draft.parent ? indexByLine.get(draft.parent.lineNumber) : undefined;
    const facts = completionFacts.get(draft.lineNumber);
    return {
      stableUuid: uuids[ordinal],
      kind: draft.kind,
      filePath,
      lineNumber: draft.lineNumber,
      frameworkId: adapter.id,
      ...(featureName !== undefined ? { featureName } : {}),
      ...(draft.localTaskId !== undefined ? { localTaskId: draft.localTaskId } : {}),
      ...(draft.phase !== undefined ? { phase: draft.phase } : {}),
      // 031 A-031-4: container tags ride draft→task verbatim (never populated for
      // adapters without `structuralHeadings` — the 0.13.x posture is absence).
      ...(draft.structuralRole !== undefined ? { structuralRole: draft.structuralRole } : {}),
      ...(draft.groupHeading !== undefined ? { groupHeading: draft.groupHeading } : {}),
      // 036 A-036-2: the document-header tag rides draft→task verbatim (policy-independent).
      ...(draft.documentHeader === true ? { documentHeader: true as const } : {}),
      title: draft.title,
      ...(draft.checked !== undefined ? { checked: draft.checked } : {}), // present iff checklist
      // 034 A-034-0 (completion-derivation.md C5): additive facts — heading kinds carry
      // the C1/C2 content signals, heading + checklist kinds the C3 status line. Absent
      // fields keep every pre-034 reader byte-identical (C4.1 / SC-005).
      ...(facts?.completionSignal !== undefined ? { completionSignal: facts.completionSignal } : {}),
      ...(facts?.statusValue !== undefined ? { statusValue: facts.statusValue } : {}),
      ...(facts?.statusDefaultClass !== undefined ? { statusDefaultClass: facts.statusDefaultClass } : {}),
      ...(parentIndex !== undefined ? { parentUuid: uuids[parentIndex] } : {}),
      // Surviving drafts' child lists may still reference folded drafts (020): those are
      // not tasks, so they receive no uuid and appear in no link map (C3/C8).
      childUuids: draft.children.flatMap((child) => {
        const childIndex = indexByLine.get(child.lineNumber);
        return childIndex === undefined ? [] : [uuids[childIndex]];
      }),
      ...(draft.issueRef !== undefined ? { issueRef: draft.issueRef } : {}),
      taskBody,
      unresolvedConflict: blocksIntersecting(taskBody.startLine, taskBody.endLine, conflictBlocks),
    };
  });

  const file: TaskFile = {
    filePath,
    frameworkId: adapter.id,
    ...(featureName !== undefined ? { featureName } : {}),
    // Sibling-document existence checks are discovery (003) territory — this pure module
    // performs zero filesystem access, so parsing records the empty set here.
    siblingDocuments: [],
    tasks,
  };

  return {
    file,
    exclusions,
    conflictBlocks,
    warnings: collectDuplicateWarnings(drafts),
    ...(featureName !== undefined ? { featureName } : {}),
  };
}
