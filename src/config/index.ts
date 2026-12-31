/** Configuration model & validation — frozen contract module barrel (contracts/configuration.md). */
export * from "./schema.js";
export * from "./defaults.js";
export * from "./serve-port.js"; // feature 035: DEFAULT_SERVE_PORT (additive, non-frozen module)
export * from "./merge.js";
export * from "./load.js";
export * from "./validate.js";
export * from "./title-preset.js";
export * from "./heading-task-policy.js";
export * from "./container-issue-policy.js";
export * from "./archived-plans-policy.js";
// 034 A-034-0: the per-team `statusMapping` shape lives in the frozen domain routing
// barrel (TeamIdentity carrier); re-exported here for config-contract consumers.
export type { StatusMappingConfig } from "../domain/routing.js";
