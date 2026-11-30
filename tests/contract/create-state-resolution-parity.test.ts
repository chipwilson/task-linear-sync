/**
 * T010 [P] [US1] (feature 025) — contract-tier parity test (Constitution VI contract
 * type; pattern of the shared-journey fake-vs-real suites): the create-state resolution
 * table (contracts/create-state-resolution.md C2; data-model §5 — id → type → name →
 * `TrackerConfigError`) behaves IDENTICALLY on the real `Linear_Port` (scripted transport,
 * discovery records shaped like the 007 corpus) and the shipped fake
 * `createFakeLinearPort` — the fake is a faithful double of the resolution seam, so the
 * engine integration lanes exercise the same resolution semantics the fleet hits (R2:
 * "a config-valid completion name can never pre-dispatch-throw").
 *
 * One parameterized journey runs against both ports; normalized outcomes must deep-equal
 * row for row: {id hit, type hit, NAME hit [025], precedence trap (name = foreign type),
 * full miss ⇒ TrackerConfigError by NAME, no-state default}.
 *
 * Hermetic (constitution VI): zero network; placeholder identities (Principle III).
 */
import { test } from "node:test";
import assert from "node:assert/strict";

import { builtInDefaults } from "task-linear-sync/config";
import { createLinearPort, type CreateIssueInput, type LinearPort } from "task-linear-sync/tracker";
import type { HttpRequest, HttpResponse, HttpTransport } from "task-linear-sync/tracker";
import { createFakeLinearPort, type FakeWorldSeed } from "task-linear-sync/tracker/testing";

import { FakeClock, FakeSleeper, fixtureEnv, splitmixRng } from "../helpers/tracker-harness.js";

// ───────────────────────────────────────────────────────── fixture (shared)

const TEAM_X_STATES = [
  { id: "st-1", name: "To Do", type: "backlog" },
  { id: "st-2", name: "backlog", type: "unstarted" },
  { id: "st-3", name: "Done", type: "completed" },
];
const TEAM_Y_STATES = [
  { id: "st-4", name: "In Progress", type: "started" },
  { id: "st-5", name: "Shipped", type: "completed" },
];
const TEAMS = [
  { key: "TEAM-X", id: "team-x-id", projects: [{ id: "proj-x", name: "Project X" }], workflowStates: TEAM_X_STATES },
  { key: "TEAM-Y", id: "team-y-id", projects: [{ id: "proj-y", name: "Project Y" }], workflowStates: TEAM_Y_STATES },
];

function fakeWorldSeed(): FakeWorldSeed {
  return { teams: TEAMS.map((t) => ({ ...t })), issues: [] };
}

function realPort(): LinearPort {
  const allStates = TEAMS.flatMap((t) => t.workflowStates);
  const firstTypeByTeamId = new Map(TEAMS.map((t) => [t.id, t.workflowStates[0]!.type]));
  let created = 0;
  let lastTeamId = TEAMS[0]!.id;
  const transport: HttpTransport = {
    async postJson(req: HttpRequest): Promise<HttpResponse> {
      const { operationName, variables } = req.json as { operationName: string; variables: Record<string, unknown> };
      if (operationName === "teamMetadata") {
        const keys = (variables["teamKeys"] ?? []) as string[];
        return {
          status: 200,
          headers: {},
          body: {
            data: {
              teams: {
                nodes: TEAMS.filter((t) => keys.includes(t.key)).map((t) => ({
                  id: t.id,
                  key: t.key,
                  projects: { nodes: t.projects.map((p) => ({ ...p })) },
                  states: { nodes: t.workflowStates.map((s) => ({ ...s })) },
                })),
              },
            },
          },
        };
      }
      if (operationName === "issueCreate") {
        const teamId = String(variables["teamId"] ?? "");
        lastTeamId = teamId;
        created += 1;
        const stateId = variables["stateId"];
        const stateType =
          stateId === undefined
            ? firstTypeByTeamId.get(teamId) ?? "unstarted"
            : allStates.find((s) => s.id === stateId)?.type ?? "unstarted";
        return {
          status: 200,
          headers: {},
          body: {
            data: {
              issueCreate: {
                success: true,
                userError: null,
                issue: {
                  id: `created-${created}`,
                  identifier: `X-${created}`,
                  title: String(variables["title"] ?? ""),
                  description: String(variables["description"] ?? ""),
                  updatedAt: "2026-11-30T00:00:00.000Z",
                  archivedAt: null,
                  state: { type: stateType },
                  team: { key: TEAMS.find((t) => t.id === teamId)?.key ?? "TEAM-X" },
                  project: { id: String(variables["projectId"] ?? "") },
                },
              },
            },
          },
        };
      }
      if (operationName === "issueUpdate") {
        const stateId = variables["stateId"];
        const stateType = stateId === undefined ? "unstarted" : allStates.find((s) => s.id === stateId)?.type ?? "unstarted";
        return {
          status: 200,
          headers: {},
          body: {
            data: {
              issueUpdate: {
                success: true,
                userError: null,
                issue: {
                  id: "created-1",
                  identifier: "X-1",
                  title: "updated",
                  description: "d",
                  updatedAt: "2026-11-30T00:00:00.000Z",
                  archivedAt: null,
                  state: { type: stateType },
                  team: { key: TEAMS.find((t) => t.id === lastTeamId)?.key ?? "TEAM-X" },
                  project: { id: "proj-x" },
                },
              },
            },
          },
        };
      }
      throw new Error(`fixture miss: unexpected operation '${operationName}'`);
    },
  };
  return createLinearPort({
    config: { ...builtInDefaults },
    options: { transport, env: fixtureEnv(), clock: new FakeClock("2026-11-30T00:00:00.000Z"), rng: splitmixRng(25), sleep: new FakeSleeper().sleep },
  });
}

// ─────────────────────────────────────────────────────── shared journey

/** Normalized observable outcome — identical shape on both ports. */
interface CellOutcome {
  readonly cell: string;
  readonly errorName: string | null;
  readonly resultingStateType: string | null;
}

function baseCreate(over: Partial<CreateIssueInput> = {}): CreateIssueInput {
  return { teamKey: "TEAM-X", projectId: "proj-x", title: "parity cell", description: "d", ...over };
}

async function runJourney(port: LinearPort): Promise<CellOutcome[]> {
  const rows: CellOutcome[] = [];
  const cell = async (name: string, run: () => Promise<{ stateType: string }>): Promise<void> => {
    try {
      const view = await run();
      rows.push({ cell: name, errorName: null, resultingStateType: view.stateType });
    } catch (error) {
      rows.push({ cell: name, errorName: error instanceof Error ? error.name : "non-error", resultingStateType: null });
    }
  };

  // Warm BOTH teams (the update seam consults the discovered record set on both ports).
  // The first successful create's REAL id feeds the update cells — the two ports mint
  // different ids, so the journey must target whatever each port actually returned.
  let firstIssueId = "created-1";
  await cell("warm-x", async () => {
    const view = await port.createIssue(baseCreate({ stateType: "completed" }));
    firstIssueId = view.id;
    return view as { stateType: string };
  });
  await cell("warm-y", async () => (await port.createIssue({ teamKey: "TEAM-Y", projectId: "proj-y", title: "warm", description: "d", stateType: "started" })) as { stateType: string });

  await cell("create-id-hit", () => port.createIssue(baseCreate({ stateType: "st-3" })) as Promise<{ stateType: string }>);
  await cell("create-type-hit", () => port.createIssue(baseCreate({ stateType: "completed" })) as Promise<{ stateType: string }>);
  await cell("create-name-hit", () => port.createIssue(baseCreate({ stateType: "Done" })) as Promise<{ stateType: string }>);
  await cell("create-name-equals-foreign-type", () => port.createIssue(baseCreate({ stateType: "backlog" })) as Promise<{ stateType: string }>);
  await cell("create-full-miss", () => port.createIssue(baseCreate({ stateType: "No Such State" })) as Promise<{ stateType: string }>);
  await cell("create-no-state", () => port.createIssue(baseCreate()) as Promise<{ stateType: string }>);

  // Update seam (stateTypeId): id → type → name → TrackerConfigError.
  await cell("update-id-hit", () => port.updateIssue(firstIssueId, { stateTypeId: "st-3" }) as Promise<{ stateType: string }>);
  await cell("update-type-hit", () => port.updateIssue(firstIssueId, { stateTypeId: "completed" }) as Promise<{ stateType: string }>);
  await cell("update-name-hit", () => port.updateIssue(firstIssueId, { stateTypeId: "Shipped" }) as Promise<{ stateType: string }>);
  await cell("update-full-miss", () => port.updateIssue(firstIssueId, { stateTypeId: "Ghost State" }) as Promise<{ stateType: string }>);
  return rows;
}

test("fake-vs-real parity of the id → type → name create-state resolution table (C2)", async () => {
  const [real, fake] = await Promise.all([runJourney(realPort()), runJourney(createFakeLinearPort(fakeWorldSeed()))]);
  assert.deepEqual(
    fake.map((row) => `${row.cell}:${row.errorName ?? row.resultingStateType}`),
    real.map((row) => `${row.cell}:${row.errorName ?? row.resultingStateType}`),
    "the fake double must resolve exactly like the real port (name fallback + TrackerConfigError posture)",
  );
  // Spot-pins (belt-and-braces so a both-wrong fork cannot pass the parity leg alone):
  const byCell = new Map(real.map((r) => [r.cell, r]));
  assert.equal(byCell.get("create-name-hit")?.resultingStateType, "completed", "name pass resolves to the real type");
  assert.equal(byCell.get("create-name-equals-foreign-type")?.resultingStateType, "backlog", "type pass precedes the name pass");
  assert.equal(byCell.get("create-full-miss")?.errorName, "TrackerConfigError", "full miss is a pre-dispatch named config error");
  assert.equal(byCell.get("update-full-miss")?.errorName, "TrackerConfigError", "update seam rejects too (R2)");
});
