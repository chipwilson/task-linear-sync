/**
 * T007 [P] [US1] (feature 025) — tracker-side create-state resolution unit tests over the
 * REAL `Linear_Port` (inline scripted transport; discovery records shaped exactly like the
 * 007 recorded corpus): `createIssueImpl` and `resolveStateIdentity` must resolve
 * id → type → NAME before rejecting, and throw `TrackerConfigError` ONLY after all three
 * passes miss (contracts/create-state-resolution.md C2; data-model §5; research R2).
 *
 * Pinned behavior:
 * - id pass and type pass keep producing BIT-IDENTICAL dispatched payloads (name pass
 *   runs only after misses) — the pre-025 pins below are asserted field-for-field.
 * - Precedence non-regression: a state whose NAME equals another state's TYPE still
 *   resolves through the earlier TYPE pass.
 * - A configured completion-state NAME (fleet signature "Done") resolves — never a
 *   pre-dispatch throw (FR-002).
 * - Full miss ⇒ error `name === "TrackerConfigError"`, thrown BEFORE dispatch (zero
 *   `issueCreate`/`issueUpdate` requests), message naming the input + team only.
 *
 * Hermetic (constitution VI): inline scripted transport, zero network, fixture token,
 * placeholder identities only (Principle III).
 */
import { test } from "node:test";
import assert from "node:assert/strict";

import { builtInDefaults } from "task-linear-sync/config";
import { createLinearPort, type LinearPort } from "task-linear-sync/tracker";
import type { HttpTransport, HttpRequest, HttpResponse } from "task-linear-sync/tracker";

import { FakeClock, FakeSleeper, fixtureEnv, splitmixRng, type RecordedRequest } from "../helpers/tracker-harness.js";

// ────────────────────────────────────────────────────────── discovery fixture

/** TEAM-X: the name S2 "backlog" deliberately collides with S1's TYPE (precedence trap). */
const TEAM_X_STATES = [
  { id: "st-1", name: "To Do", type: "backlog" },
  { id: "st-2", name: "backlog", type: "unstarted" },
  { id: "st-3", name: "Done", type: "completed" },
];
/** TEAM-Y: shares the TYPE "completed" with TEAM-X (cross-team determinism trap) and adds a unique name. */
const TEAM_Y_STATES = [
  { id: "st-4", name: "In Progress", type: "started" },
  { id: "st-5", name: "Shipped", type: "completed" },
];

const TEAMS = [
  { key: "TEAM-X", id: "team-x-id", projects: [{ id: "proj-x", name: "Project X" }], workflowStates: TEAM_X_STATES },
  { key: "TEAM-Y", id: "team-y-id", projects: [{ id: "proj-y", name: "Project Y" }], workflowStates: TEAM_Y_STATES },
];

function teamNode(team: (typeof TEAMS)[number]): Record<string, unknown> {
  return {
    id: team.id,
    key: team.key,
    projects: { nodes: team.projects.map((p) => ({ ...p })) },
    states: { nodes: team.workflowStates.map((s) => ({ ...s })) },
  };
}

function issueNode(id: string, title: string, stateType: string): Record<string, unknown> {
  return {
    id,
    identifier: `X-${id}`,
    title,
    description: "d",
    updatedAt: "2026-11-30T00:00:00.000Z",
    archivedAt: null,
    state: { type: stateType },
    team: { key: "TEAM-X" },
    project: { id: "proj-x" },
  };
}

// ────────────────────────────────────────────────────────── scripted transport

interface ScriptedPort {
  readonly port: LinearPort;
  requests(): RecordedRequest[];
}

function scriptedPort(): ScriptedPort {
  const log: RecordedRequest[] = [];
  const transport: HttpTransport = {
    async postJson(req: HttpRequest): Promise<HttpResponse> {
      const { operationName, variables } = req.json as { operationName: string; variables: Record<string, unknown> };
      log.push({ operationName, variables });
      const teamKeys = (variables["teamKeys"] ?? []) as string[];
      if (operationName === "teamMetadata") {
        return { status: 200, headers: {}, body: { data: { teams: { nodes: TEAMS.filter((t) => teamKeys.includes(t.key)).map(teamNode) } } } };
      }
      if (operationName === "issueCreate") {
        const resolved = Object.values(TEAMS)
          .flatMap((t) => t.workflowStates)
          .find((s) => s.id === variables["stateId"]);
        return {
          status: 200,
          headers: {},
          body: { data: { issueCreate: { success: true, userError: null, issue: issueNode("new-1", String(variables["title"] ?? ""), resolved?.type ?? "unstarted") } } },
        };
      }
      if (operationName === "issueUpdate") {
        return { status: 200, headers: {}, body: { data: { issueUpdate: { success: true, userError: null, issue: issueNode("new-1", "updated", "unstarted") } } } };
      }
      throw new Error(`fixture miss: unexpected operation '${operationName}'`);
    },
  };
  const port = createLinearPort({
    config: { ...builtInDefaults },
    options: { transport, env: fixtureEnv(), clock: new FakeClock("2026-11-30T00:00:00.000Z"), rng: splitmixRng(25), sleep: new FakeSleeper().sleep },
  });
  return { port, requests: () => [...log] };
}

const baseCreate = {
  teamKey: "TEAM-X",
  projectId: "proj-x",
  title: "Checked create task",
  description: "body",
};

/** Errors thrown by the resolution seam must be pre-dispatch `TrackerConfigError`s. */
function expectTrackerConfigError(error: unknown, input: string): void {
  assert.ok(error instanceof Error);
  assert.equal((error as Error).name, "TrackerConfigError", "matched by stable error NAME (R3 convention)");
  const message = (error as Error).message;
  assert.match(message, new RegExp(input.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")), "names the input identity");
  assert.match(message, /unknown workflow state/, "message posture unchanged (contract C2)");
}

// ───────────────────────────────────────────────── createIssueImpl (create seam)

test("create seam, pass 1 (id): resolved payload is BIT-IDENTICAL to the pre-025 pin", async () => {
  const { port, requests } = scriptedPort();
  await port.createIssue({ ...baseCreate, stateType: "st-3" });
  const dispatched = requests().filter((r) => r.operationName === "issueCreate");
  assert.deepEqual(dispatched, [
    {
      operationName: "issueCreate",
      variables: { teamId: "team-x-id", projectId: "proj-x", title: "Checked create task", description: "body", stateId: "st-3" },
    },
  ]);
});

test("create seam, pass 2 (type): resolved payload is BIT-IDENTICAL to the pre-025 pin", async () => {
  const { port, requests } = scriptedPort();
  await port.createIssue({ ...baseCreate, stateType: "completed" });
  const dispatched = requests().filter((r) => r.operationName === "issueCreate");
  assert.deepEqual(dispatched, [
    {
      operationName: "issueCreate",
      variables: { teamId: "team-x-id", projectId: "proj-x", title: "Checked create task", description: "body", stateId: "st-3" },
    },
  ]);
});

test("create seam, pass 3 (name — NEW in 025): a configured completion NAME resolves, never a pre-dispatch throw (FR-002)", async () => {
  const { port, requests } = scriptedPort();
  await port.createIssue({ ...baseCreate, stateType: "Done" });
  const dispatched = requests().filter((r) => r.operationName === "issueCreate");
  assert.equal(dispatched.length, 1, "resolved, so the create dispatched exactly once");
  assert.equal(dispatched[0]!.variables["stateId"], "st-3");
});

test("create seam precedence: a state NAME equal to another state's TYPE still resolves by the earlier TYPE pass", async () => {
  const { port, requests } = scriptedPort();
  await port.createIssue({ ...baseCreate, stateType: "backlog" });
  const dispatched = requests().filter((r) => r.operationName === "issueCreate");
  // "backlog" is TEAM-X S1's TYPE and S2's NAME — the type pass (earlier) wins: st-1.
  assert.equal(dispatched[0]!.variables["stateId"], "st-1", "pass 2 precedes pass 3 — existing dispatches stay bit-identical");
});

test("create seam miss: TrackerConfigError by NAME, pre-dispatch (zero issueCreate requests)", async () => {
  const { port, requests } = scriptedPort();
  await assert.rejects(() => port.createIssue({ ...baseCreate, stateType: "No Such State" }), (error: unknown) => {
    expectTrackerConfigError(error, "No Such State");
    assert.match((error as Error).message, /TEAM-X/, "names the team identity");
    return true;
  });
  assert.deepEqual(requests().filter((r) => r.operationName === "issueCreate"), [], "nothing dispatched — 'so it is not indeterminate'");
});

test("create seam: stateType absent keeps the payload state-free (FR-009 unchecked pin)", async () => {
  const { port, requests } = scriptedPort();
  await port.createIssue({ ...baseCreate });
  const dispatched = requests().filter((r) => r.operationName === "issueCreate");
  assert.equal("stateId" in dispatched[0]!.variables, false);
});

// ───────────────────────────────────────── resolveStateIdentity (update seam)

async function warmedUpdatePort(): Promise<ScriptedPort> {
  const scripted = scriptedPort();
  // Warm discovery for BOTH teams through a real create on each (records() order: X then Y).
  await scripted.port.createIssue({ ...baseCreate, stateType: "Done" });
  await scripted.port.createIssue({ teamKey: "TEAM-Y", projectId: "proj-y", title: "T", description: "d", stateType: "started" });
  return scripted;
}

test("update seam, passes 1–2 (id/type) dispatch bit-identically; type hits are deterministic across teams", async () => {
  const { port, requests } = await warmedUpdatePort();
  await port.updateIssue("new-1", { stateTypeId: "st-3" });
  await port.updateIssue("new-1", { stateTypeId: "completed" });
  const updates = requests().filter((r) => r.operationName === "issueUpdate");
  assert.deepEqual(updates.map((u) => u.variables), [
    { id: "new-1", stateId: "st-3" },
    // "completed" exists on BOTH teams — the first discovered hit (TEAM-X st-3) wins, verbatim pre-025 behavior.
    { id: "new-1", stateId: "st-3" },
  ]);
});

test("update seam, pass 3 (name — NEW in 025): a completion/state NAME resolves (cross-team tolerance kept)", async () => {
  const { port, requests } = await warmedUpdatePort();
  await port.updateIssue("new-1", { stateTypeId: "Shipped" });
  const updates = requests().filter((r) => r.operationName === "issueUpdate");
  assert.equal(updates.at(-1)!.variables["stateId"], "st-5", "resolved through TEAM-Y's record by name");
});

test("update seam miss: TrackerConfigError replaces the silent verbatim forward (dispatch-free, 025 R2)", async () => {
  const { port, requests } = await warmedUpdatePort();
  const before = requests().filter((r) => r.operationName === "issueUpdate").length;
  await assert.rejects(() => port.updateIssue("new-1", { stateTypeId: "Ghost State" }), (error: unknown) => {
    expectTrackerConfigError(error, "Ghost State");
    return true;
  });
  assert.equal(requests().filter((r) => r.operationName === "issueUpdate").length, before, "rejected BEFORE dispatch");
});
