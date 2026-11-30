/**
 * T037 [US2] — real mutation operations replacing the T023 shell (contracts/tracker-adapter.md
 * rows 3–6): `getIssue` maps the `issue(id)` node (GraphQL null / HTTP 404 ⇒ `null`);
 * `createIssue` resolves `teamKey → teamId` (+ project identity → project id) through the R10
 * discovery cache BEFORE dispatch — unknown identities are `TrackerConfigError`s "so it is not
 * indeterminate" — and runs the ONLY `retryClass: "never"` path: exactly one request; any
 * post-dispatch retryable failure surfaces as `IndeterminateCreateError` ("a failed create is
 * recorded as indeterminate and reconciled, not replayed"). `updateIssue` passes the partial
 * patch through, resolving `stateTypeId` through the discovery cache by id → type → name and
 * refusing unknown identities pre-dispatch as `TrackerConfigError`s (025 R2);
 * `archiveIssue` maps `success: false` + `userError` to a deterministic `graphql` error.
 */
import type { CreateIssueInput, IssueUpdatePatch, IssueView } from "../../ports/linear-port.js";
import { TrackerConfigError, TrackerError } from "../errors.js";
import { asRecord, mapIssueNode, payloadUserError, type TeamDiscoveryRecord } from "../graphql/mapping.js";
import { ensureTeam } from "../internal/discovery.js";
import type { TrackerContext } from "../internal/request.js";

/**
 * `stateTypeId → stateId` identity mapping (025 R2/T012): three passes over the warmed
 * discovery records, in precedence order —
 *   1. exact platform state id   (unchanged, highest precedence)
 *   2. live workflow state TYPE  (unchanged — "completed", "started", …)
 *   3. live workflow state NAME  [025 fallback — configured names like "Done"]
 * — and ONLY when all three miss, a pre-dispatch `TrackerConfigError` ("unknown workflow
 * state", so it is not indeterminate). The name pass runs strictly after the id/type
 * passes, so every pre-025 input resolves bit-identically (a state whose NAME equals
 * another state's TYPE is still found by the earlier pass). Cross-team scan matches the
 * seam's existing tolerance; determinism is the records() iteration order.
 */
function resolveStateIdentity(ctx: TrackerContext, typeOrId: string): string {
  for (const team of ctx.discovery.records()) {
    const direct = team.workflowStates.find((s) => s.id === typeOrId);
    if (direct) return direct.id;
  }
  for (const team of ctx.discovery.records()) {
    const byType = team.workflowStates.find((s) => s.type === typeOrId);
    if (byType) return byType.id;
  }
  for (const team of ctx.discovery.records()) {
    const byName = team.workflowStates.find((s) => s.name === typeOrId);
    if (byName) return byName.id;
  }
  // 025 R2: the silent verbatim forward is replaced by the named pre-dispatch refusal —
  // an unresolvable identity must never reach the platform from this seam.
  throw new TrackerConfigError(
    `state identity '${typeOrId}' was not resolved by discovery — unknown workflow state (id, type, and name passes all missed)`,
  );
}

function mutationUserError(data: Record<string, unknown>, key: string, ctx: TrackerContext): void {
  const userError = payloadUserError(asRecord(data[key]));
  if (userError !== "") {
    // Deterministic platform rejection — a user-input error, never indeterminate, never retried.
    throw new TrackerError({ category: "graphql", retryable: false, attempts: 1, detail: ctx.sanitize(`${key}: ${userError}`) });
  }
}

export async function getIssueImpl(ctx: TrackerContext, id: string): Promise<IssueView | null> {
  return ctx.exec.exec("issue", { id }, (d) => (d["issue"] == null ? null : mapIssueNode(d["issue"])), {
    retryClass: "non-create",
    notFoundMeansNull: true,
  });
}

export async function createIssueImpl(ctx: TrackerContext, input: CreateIssueInput): Promise<IssueView> {
  const team: TeamDiscoveryRecord = await ensureTeam(ctx, input.teamKey);
  const projectId = ctx.discovery.resolveProjectId(input.teamKey, input.projectId);
  const variables: Record<string, unknown> = {
    teamId: team.teamId,
    projectId,
    title: input.title,
    description: input.description,
  };
  if (input.stateType !== undefined) {
    // 025 R2/T012: id → type → NAME before rejecting (the name pass makes a config-valid
    // completion-state NAME resolvable, FR-002); the miss posture is unchanged —
    // pre-dispatch `TrackerConfigError`, never indeterminate ("so it is not indeterminate").
    const state = team.workflowStates.find(
      (s) => s.id === input.stateType || s.type === input.stateType || s.name === input.stateType,
    );
    if (!state) {
      throw new TrackerConfigError(
        `state type '${input.stateType}' for team '${input.teamKey}' was not resolved by discovery — unknown workflow state`,
      );
    }
    variables["stateId"] = state.id;
  }
  if (input.parentId !== undefined) variables["parentId"] = input.parentId;
  return ctx.exec.exec(
    "issueCreate",
    variables,
    (d) => {
      mutationUserError(d, "issueCreate", ctx);
      const issue = asRecord(d["issueCreate"])?.["issue"];
      if (issue == null) {
        throw new TrackerError({
          category: "create-indeterminate",
          retryable: false,
          attempts: 1,
          detail: "issueCreate returned neither an issue nor a userError — outcome indeterminate, recorded, not replayed",
        });
      }
      return mapIssueNode(issue);
    },
    { retryClass: "never" },
  );
}

export async function updateIssueImpl(ctx: TrackerContext, id: string, patch: IssueUpdatePatch): Promise<IssueView> {
  const variables: Record<string, unknown> = { id };
  if (patch.title !== undefined) variables["title"] = patch.title;
  if (patch.description !== undefined) variables["description"] = patch.description;
  if (patch.stateTypeId !== undefined) variables["stateId"] = resolveStateIdentity(ctx, patch.stateTypeId);
  return ctx.exec.exec(
    "issueUpdate",
    variables,
    (d) => {
      mutationUserError(d, "issueUpdate", ctx);
      const issue = asRecord(d["issueUpdate"])?.["issue"];
      if (issue == null) {
        throw new TrackerError({
          category: "not-found",
          retryable: false,
          attempts: 1,
          detail: ctx.sanitize(`issueUpdate returned no issue for '${id}'`),
        });
      }
      return mapIssueNode(issue);
    },
    { retryClass: "non-create" },
  );
}

export async function archiveIssueImpl(ctx: TrackerContext, id: string): Promise<void> {
  await ctx.exec.exec(
    "issueArchive",
    { id },
    (d) => {
      mutationUserError(d, "issueArchive", ctx);
      return null;
    },
    { retryClass: "non-create" },
  );
}
