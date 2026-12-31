/**
 * Layered config load: built-in defaults -> JSON file -> programmatic overrides
 * (constitution III). Abort semantics with exactly three failure categories (R4):
 * on ANY category loading aborts naming the file path and the category, and applies NO
 * partial configuration from that file (FR-006, SC-002).
 */
import { statSync, readFileSync } from "node:fs";

import { builtInDefaults, DEFAULT_LANE_STATE_MAP, DEFAULT_WORKFLOW_STATE_NAMES, DERIVATIONS } from "./defaults.js";
import { deepMerge } from "./merge.js";
import { ConfigFileError, StatusMappingConfigError } from "./schema.js";
import type { ConfigOverrides, LoadConfigOptions, ResolvedConfig } from "./schema.js";
import { validateIssueTitlePreset } from "./title-preset.js";
import { validateHeadingTaskPolicy } from "./heading-task-policy.js";
import { validateContainerIssuePolicy } from "./container-issue-policy.js";
import { validateArchivedPlansPolicy } from "./archived-plans-policy.js";
import { normalizeStatusValue } from "../parsing/completion.js";

/** R4 category decision order: stat-miss → missing; read throw → unreadable; parse/root → invalid-json. */
function readConfigFileObject(configFilePath: string): Record<string, unknown> {
  try {
    const st = statSync(configFilePath);
    if (!st.isFile()) {
      throw new ConfigFileError("unreadable", configFilePath, "path is not a regular file");
    }
  } catch (e) {
    if (e instanceof ConfigFileError) throw e;
    const code = (e as NodeJS.ErrnoException).code;
    if (code === "ENOENT" || code === "ENOTDIR") {
      throw new ConfigFileError("missing", configFilePath, code);
    }
    throw new ConfigFileError("unreadable", configFilePath, code ?? String(e));
  }
  let text: string;
  try {
    text = readFileSync(configFilePath, "utf8");
  } catch (e) {
    throw new ConfigFileError("unreadable", configFilePath, (e as NodeJS.ErrnoException).code ?? String(e));
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (e) {
    throw new ConfigFileError("invalid-json", configFilePath, (e as Error).message);
  }
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new ConfigFileError("invalid-json", configFilePath, "root must be a JSON object");
  }
  return parsed as Record<string, unknown>;
}

/** Dot-paths explicitly present in a layer (undefined leaves are absent). */
function collectPresentPaths(layer: unknown, prefix: string, into: Set<string>): void {
  if (layer === null || layer === undefined) return;
  if (Array.isArray(layer)) {
    into.add(prefix);
    return;
  }
  if (typeof layer !== "object") {
    into.add(prefix);
    return;
  }
  for (const [key, value] of Object.entries(layer as Record<string, unknown>)) {
    if (value === undefined) continue; // undefined = absent (R3)
    const path = prefix.length === 0 ? key : `${prefix}.${key}`;
    if (value !== null && typeof value === "object" && !Array.isArray(value)) {
      collectPresentPaths(value, path, into);
      into.add(path); // presence of a partial group object must also suppress re-derivation of its own path only
    } else {
      into.add(path);
    }
  }
}

function setDeep(target: Record<string, unknown>, dotPath: string, value: unknown): void {
  const parts = dotPath.split(".");
  let node = target;
  for (const part of parts.slice(0, -1)) {
    const next = node[part];
    if (next === undefined || typeof next !== "object" || next === null) {
      node[part] = {};
    }
    node = node[part] as Record<string, unknown>;
  }
  node[parts[parts.length - 1]] = value;
}

/**
 * 001 R17.9: when the merged toolId differs from the shipped default, every toolId-derived
 * value re-derives — UNLESS it was explicitly provided by the file or overrides layer
 * (each derivable value independently overridable).
 */
function applyToolIdDerivations(merged: Record<string, unknown>, explicit: Set<string>): void {
  const toolId = merged.toolId;
  if (typeof toolId !== "string" || toolId === builtInDefaults.toolId) return;
  for (const { path, derive } of DERIVATIONS) {
    if (explicit.has(path)) continue;
    setDeep(merged, path, derive(toolId));
  }
}

/**
 * 024 resolution pass (research R1; contract C2.1/C2.2; data-model §2): after the
 * defaults→file→overrides merge, materialize the task-state-mapping defaults for
 * EVERY team key present in `merged.teams` — the resolved config is the single
 * source of truth, so `resolveLaneState`/`desiredCompletionStateName` consume the
 * defaults as ordinary configured values (zero mapping-logic change).
 *
 * Fill rules (deterministic and total — identical inputs ⇒ byte-identical
 * `canonicalizeConfig`, C2.3):
 *  - identity entries (`backlog`/`todo`/`inProgress`/`done`): `undefined` ⇒ filled
 *    from `DEFAULT_WORKFLOW_STATE_NAMES`; a configured non-empty string wins (FR-006);
 *    a configured blank/`null` string is KEPT (validation unchanged — C2.4; the
 *    resolver treats `null` as missing, research R7);
 *  - `lanes`: absent ⇒ a FRESH per-team copy of `DEFAULT_LANE_STATE_MAP`; present
 *    map ⇒ every absent table key filled, configured lane keys kept; an explicit
 *    `null` map SURVIVES as `null` (lane-mapping OFF — research R3; `"lanes": {}`
 *    is NOT the disable — it deep-merges into all-defaults);
 *  - a team ABSENT from the config is never created; a non-object team row or
 *    `workflowStates` value is left untouched (the identity gate names it).
 */
export function applyStateMappingDefaults(merged: Record<string, unknown>): void {
  // FR-007: the global disable lever means "leave issue state untouched" — the
  // default table fills NOTHING, configured or not (the legacy no-mapping posture).
  if (merged.stateMappingEnabled === false) return;
  const teams = merged.teams;
  if (teams === null || typeof teams !== "object" || Array.isArray(teams)) return;
  for (const teamKey of Object.keys(teams as Record<string, unknown>)) {
    const team = (teams as Record<string, unknown>)[teamKey];
    if (team === null || typeof team !== "object" || Array.isArray(team)) continue;
    const teamRecord = team as Record<string, unknown>;
    let workflowStates = teamRecord.workflowStates;
    if (workflowStates === undefined) {
      // A team row with only `projects` adopts the full default mapping (SC-001).
      workflowStates = {};
      teamRecord.workflowStates = workflowStates;
    }
    if (workflowStates === null || typeof workflowStates !== "object" || Array.isArray(workflowStates)) continue;
    const ws = workflowStates as Record<string, unknown>;
    if (ws.mappingEnabled === false) continue; // per-team disable adopts nothing (FR-007)
    for (const [identity, defaultName] of Object.entries(DEFAULT_WORKFLOW_STATE_NAMES)) {
      if (ws[identity] === undefined) ws[identity] = defaultName; // configured (incl. blank/null) wins — kept verbatim
    }
    if (ws.lanes === undefined) {
      ws.lanes = { ...DEFAULT_LANE_STATE_MAP }; // fresh per-team copy — never a shared object (C2.2)
    } else if (ws.lanes !== null && typeof ws.lanes === "object" && !Array.isArray(ws.lanes)) {
      const lanes = ws.lanes as Record<string, unknown>;
      for (const [lane, defaultName] of Object.entries(DEFAULT_LANE_STATE_MAP)) {
        if (lanes[lane] === undefined) lanes[lane] = defaultName;
      }
    }
    // `lanes: null` — explicit lane-mapping-off — survives untouched (R3).
  }
}

/**
 * 034 A-034-0 (data-model.md §8) — the per-team `statusMapping.words` KEYS normalize at
 * load, exactly where the 024 state-mapping defaults materialize: the resolved config
 * is the single truth, so the engine's lookup against the normalized `Task.statusValue`
 * is normalization-insensitive on BOTH sides with zero per-lookup work. Values keep
 * their exact bytes (state names are verbatim; class keys are already bare vocabulary).
 * NO default materializes here — an absent class/word entry stays absent (FR-019:
 * partial config keeps platform defaults PER ENTRY, applied engine-side). Two keys
 * collapsing onto one normalized value refuse the WHOLE load with
 * `StatusMappingConfigError` (ambiguous comparison — the 026/031 load-time-gate
 * precedent: refused before any parse or tracker call, never resolved by order).
 * Absent/null mapping or words map passes untouched (the pre-034 posture).
 */
export function normalizeStatusMappingWords(merged: Record<string, unknown>): void {
  const teams = merged.teams;
  if (teams === null || typeof teams !== "object" || Array.isArray(teams)) return;
  for (const teamKey of Object.keys(teams as Record<string, unknown>)) {
    const team = (teams as Record<string, unknown>)[teamKey];
    if (team === null || typeof team !== "object" || Array.isArray(team)) continue;
    const mapping = (team as Record<string, unknown>).statusMapping;
    if (mapping === null || typeof mapping !== "object" || Array.isArray(mapping)) continue; // absent/null/non-object → the validator names it
    const words = (mapping as Record<string, unknown>).words;
    if (words === null || typeof words !== "object" || Array.isArray(words)) continue;
    const out: Record<string, unknown> = {};
    const collisions: string[] = [];
    for (const [key, value] of Object.entries(words as Record<string, unknown>)) {
      const normalized = normalizeStatusValue(key);
      const entryKey = normalized === "" ? key : normalized; // a key normalizing to nothing stays raw — the validator names it
      if (Object.hasOwn(out, entryKey)) {
        collisions.push(`teams[${teamKey}].statusMapping.words.${entryKey} (normalized collision)`);
      }
      out[entryKey] = value;
    }
    if (collisions.length > 0) throw new StatusMappingConfigError(collisions);
    (mapping as Record<string, unknown>).words = out;
  }
}

/** Layered load: built-in defaults -> JSON file -> programmatic overrides (constitution III). */
export function loadConfig(o: LoadConfigOptions = {}): ResolvedConfig {
  // `o.env` and `o.clock` are accepted per contract: env supplies NAME-based lookups at use
  // time (credential values never enter the model) and the clock is reserved for derived
  // values (none are time-based today).
  void o.env;
  void o.clock;

  const fileValue = o.configFile === undefined ? undefined : readConfigFileObject(o.configFile);

  const explicit = new Set<string>();
  collectPresentPaths(fileValue, "", explicit);
  collectPresentPaths(o.overrides as Record<string, unknown> | undefined, "", explicit);

  const merged = deepMerge(
    deepMerge(structuredClone(builtInDefaults), fileValue),
    o.overrides as ConfigOverrides | undefined,
  ) as Record<string, unknown>;

  applyToolIdDerivations(merged, explicit);
  // 024 (research R1): resolution pass runs immediately after the toolId
  // re-derivations — before any consumer (validation, engine, reports) reads the
  // config, so the resolved document is the single truth (C2.4).
  applyStateMappingDefaults(merged);
  // 034 (data-model.md §8): statusMapping words-key normalization runs beside the 024
  // resolution pass — before any consumer reads the config (single-truth rule).
  normalizeStatusMappingWords(merged);
  // 026 (contract issue-title-preset.md §3): the preset gate runs at load — the earliest
  // point common to every surface — so an invalid value is refused BEFORE any task-file
  // read, parse, or tracker call, with the named diagnostic (020 `TaskDepthConfigError`
  // precedent for the diagnostic shape; unlike the depth cap the VALUE is presentation-
  // only, so a load-time gate is safe and the refusal can be earliest). No silent
  // fallback: the throw aborts the whole load.
  merged.issueTitlePreset = validateIssueTitlePreset(merged.issueTitlePreset);
  // 031 (contract heading-task-policy.md C1.2): the policy gate runs at load, exactly
  // like the 026 preset gate — an invalid value (including the nonexistent `"legacy"`)
  // is refused BEFORE any parse or mutation with `HeadingTaskPolicyConfigError`; no
  // silent fallback.
  merged.headingTaskPolicy = validateHeadingTaskPolicy(merged.headingTaskPolicy);
  // 036 (contract container-issue-policy.md C1.2): the policy gate runs at load, exactly
  // like the 031 policy gate — an invalid value (including `"none"`, `"legacy"`,
  // booleans, null) is refused BEFORE any parse or mutation with
  // `ContainerIssuePolicyConfigError`; no silent fallback.
  merged.containerIssuePolicy = validateContainerIssuePolicy(merged.containerIssuePolicy);
  // 038 (contract archived-plans-policy.md C1.2): the policy gate runs at load, exactly
  // like the 031/036 policy gates — an invalid value (including `"legacy"`, `true`,
  // `null`, the empty string) is refused BEFORE any repository read, parse, or mutation
  // with `ArchivedPlansPolicyConfigError`; no silent fallback.
  merged.archivedPlansPolicy = validateArchivedPlansPolicy(merged.archivedPlansPolicy);
  return merged as unknown as ResolvedConfig;
}
