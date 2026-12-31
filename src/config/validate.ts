/**
 * Required-workspace-identity validation (research R5, FR-007, SC-002): ONE pass over the
 * fully merged config collecting ALL missing/empty required values before failing, naming
 * each. Never fail-fast-on-first-error. Empty strings and empty arrays count as absent
 * (001 R17.5). Identity values intentionally have NO defaults (constitution III), so this
 * validation is the only enforcement point and must be complete.
 */
import { MissingIdentityError, LaneMapError, StatusMappingConfigError } from "./schema.js";
import type { ResolvedConfig } from "./schema.js";
import type { TeamIdentity, WorkflowStateIdentities } from "../domain/routing.js";
import { LANE_VOCABULARY } from "../domain/routing.js";
import { normalizeStatusValue } from "../parsing/completion.js";

const isBlank = (v: unknown): boolean =>
  typeof v !== "string" || v.trim().length === 0;

const isNonEmptyStringList = (v: unknown): boolean =>
  Array.isArray(v) && v.some((x) => !isBlank(x));

const WORKFLOW_STATE_IDENTITIES = ["backlog", "todo", "inProgress", "done"] as const;

function hasAnyWorkflowStateIdentity(ws: WorkflowStateIdentities | undefined): boolean {
  if (!ws) return false;
  return WORKFLOW_STATE_IDENTITIES.some((name) => !isBlank(ws[name]));
}

/**
 * 023 A-023-0: the optional per-team `lanes` map is validated whenever PRESENT.
 * Keys must sit inside the nine-lane vocabulary; values must be non-empty strings.
 * Every offender across every team is collected before the single fail (no partial
 * application, MissingIdentityError precedent); the diagnostic names only the
 * offending team keys — never lane values or mapping content.
 */
function collectLaneMapOffenders(c: ResolvedConfig): string[] {
  const offenders: string[] = [];
  for (const teamKey of Object.keys(c.teams ?? {})) {
    const lanes = c.teams[teamKey]?.workflowStates?.lanes as Record<string, unknown> | undefined;
    if (lanes === undefined || lanes === null) continue;
    for (const [lane, stateName] of Object.entries(lanes)) {
      if (!(LANE_VOCABULARY as readonly string[]).includes(lane)) {
        offenders.push(`teams[${teamKey}].workflowStates.lanes.${lane} (unknown lane key)`);
      }
      if (isBlank(stateName)) {
        offenders.push(`teams[${teamKey}].workflowStates.lanes.${lane} (blank state name)`);
      }
    }
  }
  return offenders;
}

/** 034 A-034-0 — the six-class vocabulary keying `statusMapping.states`. */
const STATUS_CLASS_VOCABULARY = ["done", "started", "review", "todo", "backlog", "canceled"] as const;

/**
 * 034 A-034-0 (data-model.md §8): the optional per-team `statusMapping` is validated
 * whenever PRESENT (null/absent reads as the pre-034 posture). `states` keys must sit
 * inside the six-class vocabulary and name non-empty workflow-state names; `words` keys
 * must normalize to a non-empty comparison value, must not collide on one normalized
 * value, and must carry non-empty class-key/state-name values. Every offender across
 * every team is collected before the single fail (LaneMapError precedent); diagnostics
 * name the offending keys only.
 */
function collectStatusMappingOffenders(c: ResolvedConfig): string[] {
  const offenders: string[] = [];
  for (const teamKey of Object.keys(c.teams ?? {})) {
    const mapping = c.teams[teamKey]?.statusMapping as
      | { states?: Record<string, unknown> | null; words?: Record<string, unknown> | null }
      | null
      | undefined;
    if (mapping === undefined || mapping === null) continue;
    if (typeof mapping !== "object" || Array.isArray(mapping)) {
      offenders.push(`teams[${teamKey}].statusMapping (not an object)`);
      continue;
    }
    const states = mapping.states;
    if (states !== undefined && states !== null) {
      if (typeof states !== "object" || Array.isArray(states)) {
        offenders.push(`teams[${teamKey}].statusMapping.states (not an object)`);
      } else {
        for (const [cls, stateName] of Object.entries(states)) {
          if (!(STATUS_CLASS_VOCABULARY as readonly string[]).includes(cls)) {
            offenders.push(`teams[${teamKey}].statusMapping.states.${cls} (unknown class key)`);
          }
          if (isBlank(stateName)) {
            offenders.push(`teams[${teamKey}].statusMapping.states.${cls} (blank state name)`);
          }
        }
      }
    }
    const words = mapping.words;
    if (words !== undefined && words !== null) {
      if (typeof words !== "object" || Array.isArray(words)) {
        offenders.push(`teams[${teamKey}].statusMapping.words (not an object)`);
      } else {
        const seen = new Set<string>();
        for (const [word, target] of Object.entries(words)) {
          const normalized = normalizeStatusValue(word);
          if (normalized === "") {
            offenders.push(`teams[${teamKey}].statusMapping.words.${word} (normalizes to nothing)`);
          } else if (seen.has(normalized)) {
            offenders.push(`teams[${teamKey}].statusMapping.words.${normalized} (normalized collision)`);
          } else {
            seen.add(normalized);
          }
          if (isBlank(target)) {
            offenders.push(`teams[${teamKey}].statusMapping.words.${word} (blank target)`);
          }
        }
      }
    }
  }
  return offenders;
}

/**
 * Initialization gate over the fully merged config (FR-007). Required (no defaults exist):
 * >=1 team; per team >=1 project identity and >=1 workflow-state identity; every
 * ProjectByPath entry carries teamKey AND project; default team and default project
 * non-empty. Throws MissingIdentityError naming EVERY missing value.
 */
export function validateWorkspaceIdentity(c: ResolvedConfig): void {
  const missing: string[] = [];

  const teamKeys = Object.keys(c.teams ?? {});
  if (teamKeys.length === 0) {
    missing.push("teams");
  } else {
    for (const teamKey of teamKeys) {
      const team: TeamIdentity | undefined = c.teams[teamKey];
      if (!isNonEmptyStringList(team?.projects)) {
        missing.push(`teams[${teamKey}].projects`);
      }
      if (!hasAnyWorkflowStateIdentity(team?.workflowStates)) {
        missing.push(`teams[${teamKey}].workflowStates`);
      }
    }
  }

  (c.projectByPath ?? []).forEach((entry, i) => {
    if (isBlank(entry.teamKey)) missing.push(`projectByPath[${i}].teamKey`);
    if (isBlank(entry.project)) missing.push(`projectByPath[${i}].project`);
  });

  if (isBlank(c.defaultTeamKey)) missing.push("defaultTeamKey");
  if (isBlank(c.defaultProject)) missing.push("defaultProject");

  if (missing.length > 0) {
    throw new MissingIdentityError(missing);
  }

  // A-023-0: the optional `lanes` map is checked only once every REQUIRED identity is
  // present — required-identity failures keep priority; a malformed map never lands
  // partially applied (the config is rejected whole).
  const laneOffenders = collectLaneMapOffenders(c);
  if (laneOffenders.length > 0) {
    throw new LaneMapError(laneOffenders);
  }

  // A-034-0: the optional per-team `statusMapping` is checked at the same gate, after
  // the required identities and the lanes map (both keep priority).
  const mappingOffenders = collectStatusMappingOffenders(c);
  if (mappingOffenders.length > 0) {
    throw new StatusMappingConfigError(mappingOffenders);
  }
}
