/**
 * Extraction pass (FR-001…FR-006; contracts/parsing-api.md rules 1–6).
 *
 * Convention resolution is exactly research R2: `adapter.<member> ?? config.<grammar key>`
 * over `headingIdGrammar`, `phasePattern`, `summaryPattern`, `rollupPattern` — "No key is
 * added to the frozen `ResolvedConfig`". Phase/summary semantics follow research R6;
 * nesting is the monotonic indent stack with the orphan rule (FR-002, research R5).
 *
 * Pure over the line model — zero I/O, zero clock, no adapter internals (R1 boundary).
 */
import type { IssueRef, TaskKind } from "../domain/task.js";
import type { ResolvedConfig } from "../config/schema.js";
import type { TaskFileAdapter } from "./adapter.js";
import { escapeRegExp, headingLevelOf, isPlaceholderSpan, LOCAL_ID_SPAN_RE, matchCheckbox, stripLeadingLocalId } from "./content.js";
import type { ContentLine } from "./content.js";

/** 004-local exclusion record (data-model § 2; FR-004). */
export interface ExclusionRecord {
  readonly lineNumber: number;
  /** A-023-2 (023): `"subtask"` — document-mode roster/anchor records; extraction kinds unchanged. */
  readonly kind: "heading" | "checklist" | "subtask";
  /** A-023-2 (023): `"subtask-no-anchor"` added; `"depth-folded"` (020) is REUSED for folded subtasks.
   * A-031 (031) C4.3: `"placeholder"` — a heading title span or checkbox title empty after
   * HTML-comment + whitespace removal (never a draft; the line still binds document structure). */
  readonly reason: "summary-section" | "rollup" | "depth-folded" | "subtask-no-anchor" | "placeholder";
  readonly text: string;
}

/** Internal extraction draft: Task fields before uuid/extent/nesting-link materialization. */
export interface TaskDraft {
  readonly kind: TaskKind;
  readonly lineNumber: number;
  /** Raw title with the visible issue reference stripped (parsing-api rule 6). */
  readonly title: string;
  readonly checked?: boolean;
  readonly localTaskId?: string;
  readonly issueRef?: IssueRef;
  readonly phase?: string;
  readonly headingLevel?: number;
  /** 031 A-031-4: container tag on structural heading drafts (see `Task.structuralRole`). */
  readonly structuralRole?: "rollup" | "group";
  /** 031 A-031-4: policy `structure` — enclosing group heading's title span (see `Task.groupHeading`). */
  readonly groupHeading?: string;
  /** 036 A-036-2: the document-title heading draft under EVERY adapter (see
   * `Task.documentHeader`); a structural rollup carries BOTH this and `structuralRole`. */
  readonly documentHeader?: true;
  readonly indentWidth: number;
  parent: TaskDraft | null;
  readonly children: TaskDraft[];
}

export interface ResolvedConventions {
  readonly headingGrammar: RegExp;
  readonly phasePattern: RegExp;
  readonly summaryPattern: RegExp;
  readonly rollupPattern: RegExp;
  /** 017 amendment 2: adapter `checklistIdPattern` ?? built-in `LOCAL_ID_SPAN_RE` (no config key). */
  readonly checklistIdPattern: RegExp;
}

/** Override precedence (adapter-consumption rule 3, verbatim): `adapter.<member> ?? config.<grammar key>`. */
export function resolveConventions(adapter: TaskFileAdapter, config: ResolvedConfig): ResolvedConventions {
  return {
    headingGrammar: new RegExp(adapter.headingGrammar ?? config.headingIdGrammar, "u"),
    phasePattern: new RegExp(adapter.phasePattern ?? config.phasePattern, "u"),
    summaryPattern: new RegExp(adapter.summaryPattern ?? config.summaryPattern, "u"),
    rollupPattern: new RegExp(adapter.rollupPattern ?? config.rollupPattern, "u"),
    checklistIdPattern: new RegExp(adapter.checklistIdPattern ?? LOCAL_ID_SPAN_RE.source, "u"),
  };
}

/** The `[<KEY>-(\d+)]` pattern built from `config.confirmationKey` (research R2, exact key). */
function issueRefRe(confirmationKey: string, flags: string): RegExp {
  return new RegExp(`\\[${escapeRegExp(confirmationKey)}-(\\d+)\\]`, `u${flags}`);
}

/**
 * Parse the first visible `\[(<confirmationKey>)-(\d+)\]` reference (number ≥ 1) and
 * strip every occurrence from the stored raw title (parsing-api rule 6).
 */
export function parseIssueRefAndCleanTitle(text: string, confirmationKey: string): { rest: string; issueRef?: IssueRef } {
  const first = issueRefRe(confirmationKey, "").exec(text);
  const number = first?.[1] !== undefined ? Number(first[1]) : undefined;
  const stripped = text.replace(issueRefRe(confirmationKey, "g"), "").replace(/[ \t]{2,}/gu, " ").trim();
  const issueRef = number !== undefined && number >= 1 ? { key: confirmationKey, number } : undefined;
  return issueRef ? { rest: stripped, issueRef } : { rest: stripped };
}

/**
 * C1 (021 amendment A-021-1; data-model §1) — the **document-title heading**: the heading
 * that names the DOCUMENT rather than a task. Verbatim conditions: the document's first
 * non-blank, non-fenced line; ATX level exactly 1; matches the effective heading-id
 * grammar (it would otherwise be a heading task); its title span yields no
 * `Local_Task_ID`; at most one per document (a second level-1 heading mid-file is an
 * ordinary heading task). Fenced `#` lines never qualify (V2); a checkbox-first file has
 * none (V3). Returns the title heading's line number when the determination holds.
 */
export function detectDocumentTitleHeading(
  lines: readonly ContentLine[],
  conventions: ResolvedConventions,
): number | undefined {
  for (const line of lines) {
    if (line.inFence || line.text.trim() === "") continue; // scan to the FIRST non-blank, non-fenced line
    if (headingLevelOf(line.text) !== 1) return undefined; // ATX level exactly 1
    const m = conventions.headingGrammar.exec(line.text);
    if (!m || m.groups?.title === undefined) return undefined; // a grammar-matching heading TASK
    return m.groups?.id === undefined ? line.number : undefined; // yields no Local_Task_ID → title heading
  }
  return undefined;
}

/**
 * FR-005 flat-document pre-scan (021 amendment A-021-3 / contract C3; "a pure pre-scan of
 * the fenced-line set"). The determination is normative for top-level checkbox parenting:
 * flat iff NO grammar-matching heading exists OR the only grammar-matching heading is the
 * document-title heading (previously false for title-headed documents — the defect);
 * the configured flat-checklist marker trigger is unchanged.
 */
export function detectFlatDocument(
  lines: readonly ContentLine[],
  conventions: ResolvedConventions,
  config: ResolvedConfig,
): boolean {
  const titleHeadingLine = detectDocumentTitleHeading(lines, conventions);
  const hasOtherGrammarHeading = lines.some(
    (line) =>
      !line.inFence &&
      headingLevelOf(line.text) !== undefined &&
      line.number !== titleHeadingLine &&
      conventions.headingGrammar.test(line.text),
  );
  if (!hasOtherGrammarHeading) return true; // C3 rows 1–2: none, or only the title heading
  const firstTextLine = lines.find((line) => line.text.trim() !== "" && !line.inFence);
  if (!firstTextLine) return false;
  return config.flatChecklistMarkers.some(
    (marker) => new RegExp(`^[ \\t]*${escapeRegExp(marker)}`, "u").test(firstTextLine.text),
  );
}

export interface ExtractOutput {
  readonly drafts: TaskDraft[];
  readonly exclusions: ExclusionRecord[];
  readonly flatDocument: boolean;
}

/** 031 data-model §5/R9: deterministic base title for a synthesized rollup. */
export const SYNTHESIZED_ROLLUP_TITLE = "Tasks";

/**
 * 031 T024 (contracts/heading-task-policy.md C3; contracts/structural-issue-tree.md
 * C1) — structural heading treatment context: active iff the adapter is flagged
 * `structuralHeadings` AND the resolved policy is read from config. The container
 * drafts ride the existing heading-draft machinery; `structure` mode records the
 * section heading's title span on the section's checkbox drafts instead.
 */
interface StructuralContext {
  readonly policy: "container" | "structure";
  /** Full title span INCLUDING the grammar id for a heading line (data-model §5). */
  titleSpan(text: string): string;
}

/** Strip the ATX marker/indent, keep the remainder verbatim (grammar id included). */
function headingTitleSpan(text: string): string {
  return text.replace(/^[ \t]*#{1,6}[ \t]+/, "").trim();
}

/**
 * Single forward scan producing Task drafts (ascending lineNumber) and exclusion
 * records (FR-001…FR-006). Lines inside fences or conflict blocks are never tasks;
 * excluded items "never appear in `file.tasks`" but still act as document structure
 * (headings bound extents — see extent.ts).
 */
export function extractTasks(
  lines: readonly ContentLine[],
  frozen: ReadonlySet<number>,
  adapter: TaskFileAdapter,
  config: ResolvedConfig,
): ExtractOutput {
  const conv = resolveConventions(adapter, config);
  const drafts: TaskDraft[] = [];
  const exclusions: ExclusionRecord[] = [];

  let currentPhase: string | undefined;
  let summaryLevel: number | undefined;
  const stack: TaskDraft[] = []; // monotonic indent stack of open CHECKLIST tasks (R5)
  let currentHeading: TaskDraft | null = null; // nearest enclosing heading TASK
  // C2 (021 A-021-1): the document-title heading names the document, never a task parent.
  const titleHeadingLine = detectDocumentTitleHeading(lines, conv);
  let currentHeadingIsTitle = false;

  // 031 T024 (contracts/heading-task-policy.md C3): structural heading treatment is
  // active ONLY for adapters flagged `structuralHeadings` — every other adapter keeps
  // the 0.13.x heading treatment regardless of the policy value (C2.2). The rollup is
  // the file's single list-leading container; `structure` mode instead records the
  // group heading's title span as `groupHeading` section metadata on the section's
  // checkbox drafts (section resets at each group heading).
  const structural: StructuralContext | undefined =
    adapter.structuralHeadings === true
      ? { policy: config.headingTaskPolicy ?? "container", titleSpan: headingTitleSpan }
      : undefined;
  let rollupDraft: TaskDraft | null = null;
  let currentGroupHeading: string | undefined;

  for (const line of lines) {
    if (line.inFence || frozen.has(line.number)) continue; // fenced pseudo-tasks / conflict interiors are non-task text
    const level = headingLevelOf(line.text);

    if (level !== undefined) {
      // Every heading line starts a fresh section: the checklist stack resets and the
      // orphan target moves to this section's heading task (or none for non-task headings).
      stack.length = 0;
      currentHeading = null;
      currentHeadingIsTitle = false;
      currentGroupHeading = undefined; // 031: every heading closes the previous group section
      if (summaryLevel !== undefined && level <= summaryLevel) summaryLevel = undefined; // section closed (FR-004)

      if (conv.phasePattern.test(line.text)) {
        // FR-003 + R6: phase headings are section organizers, NOT tasks.
        const m = conv.phasePattern.exec(line.text);
        const captured = m?.groups?.phase?.trim();
        currentPhase = captured && captured.length > 0 ? captured : line.text.trim();
        continue;
      }
      if (conv.summaryPattern.test(line.text)) {
        summaryLevel = level; // opens the summary section (R6); the heading itself is not a task
        continue;
      }
      const hm = conv.headingGrammar.exec(line.text);
      const rawTitle = hm?.groups?.title;
      if (!hm || rawTitle === undefined) continue; // a heading matching NO grammar is structure only
      const localId = hm.groups?.id;
      const { rest, issueRef } = parseIssueRefAndCleanTitle(rawTitle, config.confirmationKey);
      if (isPlaceholderSpan(rest)) {
        // 031 R7/C4.3: empty after HTML-comment + whitespace removal — an exclusion,
        // NEVER a draft, under every adapter and policy (FR-009 "ever"). The line stays
        // document structure: section/extents bound above still hold.
        exclusions.push({ lineNumber: line.number, kind: "heading", reason: "placeholder", text: line.text });
        continue;
      }

      if (structural !== undefined) {
        // 031 T024 — container heading treatment for `structuralHeadings` adapters.
        if (line.number === titleHeadingLine) {
          // The 021-C1 document-title heading: the file's SINGLE rollup draft (the
          // title heading carries no Local_Task_ID, so `rest` IS its title span).
          currentHeading = rollupDraft = {
            kind: "heading",
            lineNumber: line.number,
            title: rest,
            structuralRole: "rollup",
            documentHeader: true, // 036 T013: structural rollups carry BOTH tags (research R4)
            ...(issueRef !== undefined ? { issueRef } : {}),
            ...(currentPhase !== undefined ? { phase: currentPhase } : {}),
            headingLevel: level,
            indentWidth: line.indentWidth,
            parent: null,
            children: [],
          };
          currentHeadingIsTitle = true;
          drafts.push(currentHeading);
          continue;
        }
        // The group heading's title span KEEPS the grammar id (data-model §5).
        const span = parseIssueRefAndCleanTitle(structural.titleSpan(line.text), config.confirmationKey);
        currentGroupHeading = span.rest;
        if (structural.policy === "container") {
          currentHeading = {
            kind: "heading",
            lineNumber: line.number,
            title: span.rest,
            structuralRole: "group",
            ...(localId !== undefined ? { localTaskId: localId } : {}),
            ...(span.issueRef !== undefined ? { issueRef: span.issueRef } : {}),
            ...(currentPhase !== undefined ? { phase: currentPhase } : {}),
            headingLevel: level,
            indentWidth: line.indentWidth,
            parent: rollupDraft,
            children: [],
          };
          rollupDraft?.children.push(currentHeading); // C1 tree: the rollup parents every group
          drafts.push(currentHeading);
          continue;
        }
        // `structure`: the group heading is section METADATA, never a draft — leaves
        // below carry `groupHeading` and parent to the rollup (parent set at the
        // checkbox branch below; `currentHeading` stays null after this reset).
        continue;
      }

      const draft: TaskDraft = {
        kind: "heading",
        lineNumber: line.number,
        title: rest,
        // 036 T013: policy-independent tag on the document-title heading draft under
        // non-structural adapters (V1: tag iff this line IS the title heading; mid-file
        // level-1 headings, fenced `#` lines, and placeholder headings never reach here
        // tagged — the guards above own those).
        ...(line.number === titleHeadingLine ? { documentHeader: true as const } : {}),
        ...(localId !== undefined ? { localTaskId: localId } : {}),
        ...(issueRef !== undefined ? { issueRef } : {}),
        ...(currentPhase !== undefined ? { phase: currentPhase } : {}),
        headingLevel: level,
        indentWidth: line.indentWidth,
        parent: null,
        children: [],
      };
      currentHeading = draft;
      currentHeadingIsTitle = line.number === titleHeadingLine;
      drafts.push(draft);
      continue;
    }

    const cb = matchCheckbox(line.text, config.flatChecklistMarkers);
    if (!cb) continue; // plain content line

    // FR-004 exclusions: summary-section first (a whole configured section), then rollup.
    if (summaryLevel !== undefined) {
      exclusions.push({ lineNumber: line.number, kind: "checklist", reason: "summary-section", text: line.text });
      continue;
    }
    if (conv.rollupPattern.test(line.text)) {
      exclusions.push({ lineNumber: line.number, kind: "checklist", reason: "rollup", text: line.text });
      continue;
    }

    // FR-002 indent stack: pop entries at-or-deeper than this line, adopt the stack top,
    // else the enclosing heading task (orphan rule), else none (flat/top-level).
    // C2 (021 A-021-1): with an EMPTY indent stack the enclosing heading task is skipped
    // when it is the document-title heading — top-level checkboxes beneath the document
    // title attach to no heading (parent null → depth 1). All other orphan adoption,
    // including beneath `## 9.0:`-style organizer headings, is unchanged.
    while (stack.length > 0 && (stack[stack.length - 1]?.indentWidth ?? 0) >= line.indentWidth) stack.pop();
    // 031 C1 tree: for structural adapters a top-level checkbox's parent is the rollup —
    // `currentHeading` IS the rollup beneath the title heading, and before any heading
    // (or under `structure`, where group headings are metadata, not parents) the leading
    // rollup adopts it. Non-structural adapters keep the 0.13.x orphan rule verbatim.
    const parent =
      stack.length > 0
        ? (stack[stack.length - 1] as TaskDraft)
        : structural !== undefined
          ? (currentHeading ?? rollupDraft)
          : currentHeadingIsTitle
            ? null
            : currentHeading;

    const idSplit = stripLeadingLocalId(cb.rest, conv.checklistIdPattern);
    const localPart = idSplit?.[0];
    const afterId = idSplit ? idSplit[1] : cb.rest;
    const { rest, issueRef } = parseIssueRefAndCleanTitle(afterId, config.confirmationKey);
    if (isPlaceholderSpan(rest)) {
      // 031 R7/C4.3: placeholder checkbox title — exclusion, never a draft (FR-009).
      exclusions.push({ lineNumber: line.number, kind: "checklist", reason: "placeholder", text: line.text });
      continue;
    }

    const draft: TaskDraft = {
      kind: "checklist",
      lineNumber: line.number,
      title: rest,
      checked: cb.checked, // present iff checklist (frozen invariant)
      ...(localPart !== undefined ? { localTaskId: localPart } : {}),
      ...(issueRef !== undefined ? { issueRef } : {}),
      ...(currentPhase !== undefined ? { phase: currentPhase } : {}),
      // 031 C3 `structure`: the enclosing group heading's title span rides the section's
      // checkbox drafts as metadata (never a draft, never tracker content).
      ...(structural?.policy === "structure" && currentGroupHeading !== undefined
        ? { groupHeading: currentGroupHeading }
        : {}),
      indentWidth: line.indentWidth,
      parent,
      children: [],
    };
    parent?.children.push(draft);
    stack.push(draft);
    drafts.push(draft);
  }

  // 031 spec edge "Task file with no list-title heading" (and research R7: the ONLY
  // title heading was a placeholder): the rollup synthesizes with base title `Tasks` as
  // the FIRST draft — line 0, no line of its own (the render lane skips it as
  // out-of-range, so a synthesized rollup never rewrites bytes) — and adopts every
  // parentless draft as its child. A scan with NO extractable item keeps NO rollup
  // ("nothing to lead").
  if (structural !== undefined) {
    if (rollupDraft === null && drafts.length > 0) {
      rollupDraft = {
        kind: "heading",
        lineNumber: 0,
        title: SYNTHESIZED_ROLLUP_TITLE,
        structuralRole: "rollup",
        indentWidth: -1,
        parent: null,
        children: [],
      };
      drafts.unshift(rollupDraft);
      for (const draft of drafts) {
        if (draft !== rollupDraft && draft.parent === null) {
          draft.parent = rollupDraft;
          rollupDraft.children.push(draft);
        }
      }
    }
    if (rollupDraft !== null && rollupDraft.lineNumber === 0 && drafts.length === 1) {
      drafts.splice(0, 1);
      rollupDraft = null;
    }
  }

  return { drafts, exclusions, flatDocument: detectFlatDocument(lines, conv, config) };
}
