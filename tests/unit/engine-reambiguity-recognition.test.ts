/**
 * Feature 028 (T007) — engine re-ambiguity RECOGNITION unit reproduction
 * (quickstart Scenario 1; contracts C9/C10; research D2/D7). Hermetic fake-port
 * lanes via the shared engine harness:
 *
 *  (a) a first-time ambiguity records the 027 posture and NONE of the 028 fields
 *      (C10.1.2 — presence of `reAmbiguous` is the machine discriminator);
 *  (b) the identical zero-carrier class re-observed on the guarded re-dispatch
 *      recognizes: trail entry, `reAmbiguous: true`, count 2, original-class link,
 *      the ONE recorded `AlternateChannelAttempt`, and the frozen
 *      `contained-reambiguated` terminal with the actionable clause;
 *  (c) D2 — a `search-failure` re-observation annotates (count) but NEVER terminates;
 *  (d) FR-012/D2 — a DIFFERENT class (one carrier appears) heals via adoption and
 *      is never labeled re-ambiguous;
 *  (e) a frozen row is short-circuited BEFORE any port call (FR-014, clarification Q2).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import type { Checkpoint, Plan } from "task-linear-sync/domain";
import type { GateRequest } from "task-linear-sync/gates";
import type { ApplyResult, CreateIssueInput, IssueView, LinearPort } from "task-linear-sync/ports";
import type { CreateIntent, ReAmbiguityTrailEntry } from "task-linear-sync/state";
import { listIntentsByTask } from "task-linear-sync/state";

import {
  attachmentUrlFor,
  attachEngine,
  buildWorld,
  callsMark,
  callsOf,
  readExpectedJson,
  seedCheckpoints,
  uuidFromLabel,
  type EngineWorld,
} from "../helpers/engine-harness.js";

import { createSyncEngine } from "../../src/engine/create.js";

interface ExpectedPlanEntry {
  readonly taskUuid: string;
  readonly localTaskId: string;
  readonly title: string;
}

function passingGates(world: EngineWorld, plan: Plan): GateRequest {
  return {
    applyFlag: true,
    confirmationKey: world.config.confirmationKey,
    acceptLowConfidence: plan.lowConfidencePresent,
    planReference: plan.planId,
  };
}

/** Seed one carrier issue + attachment at the canonical identity URL; `viaUrl` controls
 *  identity-URL visibility (false ⇒ invisible to `findIssuesByAttachmentUrl`, still
 *  enumerable by title and confirmable via the attachment scan). */
function seedCarrier(world: EngineWorld, url: string, taskUuid: string, n: number, title: string, viaUrl = true): IssueView {
  const issueId = uuidFromLabel(`t028/carrier-${n}`);
  const view: IssueView = {
    id: issueId,
    key: `CAR-${900 + n}`,
    teamKey: "TEAM-A",
    projectId: "proj-alpha",
    title,
    description: "Placeholder carrier body — the create response was lost.\n",
    stateType: "todo",
    updatedAt: "2026-01-01T00:00:03.000Z",
    archived: false,
  };
  world.fake.world.issues.set(issueId, view);
  const attachmentId = `att-t028-carrier-${n}`;
  world.fake.world.attachments.set(attachmentId, {
    id: attachmentId,
    issueId,
    url,
    title: "task-linear-sync sync state",
    metadata: { taskUuid },
  });
  if (viaUrl) {
    const carriers = world.fake.world.byUrl.get(url) ?? new Set<string>();
    carriers.add(issueId);
    world.fake.world.byUrl.set(url, carriers);
  }
  const perIssue = world.fake.world.perIssue.get(issueId) ?? [];
  perIssue.push(attachmentId);
  world.fake.world.perIssue.set(issueId, perIssue);
  return view;
}

interface DegradationEntry {
  taskUuid: string;
  kind: string;
  field?: string;
  cause: string;
  reAmbiguous?: true;
  reAmbiguityCount?: number;
  ambiguityClass?: string;
  intentId?: string;
  attemptCount?: number;
  terminal?: string;
}
interface RunReport {
  degradations?: { count: number; byKind: Record<string, number>; entries: DegradationEntry[] };
  reconciliations?: { count: number; entries: { taskUuid: string; mode: string; intentId: string; issueId: string; viaAlternateChannel?: true }[] };
}

function runReport(w: EngineWorld, runId: string): { json: RunReport; markdown: string } {
  const dir = join(w.state.paths.reports, runId);
  return {
    json: JSON.parse(readFileSync(join(dir, "report.json"), "utf8")) as RunReport,
    markdown: readFileSync(join(dir, "report.md"), "utf8"),
  };
}

async function intentsFor(w: EngineWorld, taskUuid: string): Promise<CreateIntent[]> {
  return listIntentsByTask(w.state, taskUuid);
}

function outcomeFor(result: ApplyResult, taskUuid: string) {
  return result.operations.find((o) => o.taskUuid === taskUuid);
}

/** Port wrapper that throws `error` for the FIRST `createIssue` whose title matches. */
function failNextCreate(port: LinearPort, title: string, error: () => Error): LinearPort {
  let armed = true;
  return {
    ...port,
    async createIssue(input: CreateIssueInput) {
      if (armed && input.title.includes(title)) {
        armed = false;
        throw error();
      }
      return port.createIssue(input);
    },
  };
}

/** Port wrapper whose canonical-URL search throws for `url` from the Nth call onward. */
function failSearchFrom(port: LinearPort, url: string, n: number): LinearPort {
  let seen = 0;
  return {
    ...port,
    async findIssuesByAttachmentUrl(target: string) {
      if (target === url) {
        seen += 1;
        if (seen >= n) {
          throw Object.assign(new Error("gateway exploded mid-flight"), { name: "TrackerTransportError" });
        }
      }
      return port.findIssuesByAttachmentUrl(target);
    },
  };
}

async function run1(w: EngineWorld): Promise<ApplyResult> {
  const engine = attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider });
  const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
  const result = await engine.applySyncPlan(plan, passingGates(w, plan));
  assert.notEqual(result.status, "refused", "run 1 executes");
  return result;
}

async function runN(w: EngineWorld, port?: LinearPort): Promise<ApplyResult> {
  const engine =
    port === undefined
      ? attachEngine(w, createSyncEngine, { keyProvider: w.keyProvider })
      : createSyncEngine({ ...w.deps, port }, { keyProvider: w.keyProvider });
  const plan = await engine.buildSyncPlan({ repositoryRoot: w.repositoryRoot });
  return engine.applySyncPlan(plan, passingGates(w, plan));
}

async function seeded(): Promise<{ world: EngineWorld; probe: ExpectedPlanEntry }> {
  const world = await buildWorld("indeterminate-create");
  const expected = readExpectedJson<{ entries: readonly ExpectedPlanEntry[] }>(world, "plan.json");
  await seedCheckpoints(world, readExpectedJson<Record<string, Checkpoint>>(world, "checkpoint-seed.json"));
  return { world, probe: expected.entries[0]! };
}

// ──────────────────────────────────────────────────────────────────────── tests

test("028(a) — a first-time ambiguity records the 027 posture and NONE of the re-ambiguity fields", async () => {
  const { world: w, probe } = await seeded();
  try {
    await run1(w);
    const [row] = await intentsFor(w, probe.taskUuid);
    assert.equal(row?.status, "indeterminate");
    assert.equal(row?.ambiguityClass, "zero-carrier");
    assert.equal(row?.resolution, "re-resolvable");
    assert.equal(row?.reAmbiguous, undefined, "first-time discriminator (C10.1.2)");
    assert.equal(row?.reAmbiguityCount, undefined);
    assert.equal(row?.trail, undefined);
    assert.equal(row?.terminal, undefined);
  } finally {
    await w.dispose();
  }
});

test("028(b) — the identical zero-carrier class on the guarded re-dispatch recognizes, records the attempt, and terminates frozen", async () => {
  const { world: w, probe } = await seeded();
  try {
    await run1(w);
    const url = attachmentUrlFor(w, probe.taskUuid);

    // Run 2: guard granted (zero/zero), the guarded attempt is ambiguous AGAIN, and
    // its carrier search re-observes the SAME zero-carrier class ⇒ recognition.
    const ambiguous = failNextCreate(w.port, probe.title, () => new Error("connection reset mid-request"));
    const result2 = await runN(w, ambiguous);
    const probeOp = outcomeFor(result2, probe.taskUuid);
    assert.equal(probeOp?.status, "failed");
    assert.match(probeOp?.detail ?? "", /reproducible — observed 2 times/, "actionable clause per C10.1.4");
    assert.match(probeOp?.detail ?? "", /outcome indeterminate/, "the kind discriminator survives");

    const rows = await intentsFor(w, probe.taskUuid);
    const spawned = rows.find((r) => r.spawnedFromIntentId !== undefined)!;
    assert.ok(spawned, "recognition rode the guarded-attempt row");
    assert.equal(spawned.reAmbiguous, true);
    assert.equal(spawned.reAmbiguityCount, 2);
    assert.equal(spawned.terminal, "contained-reambiguated", "frozen terminal (C9.3.1)");
    assert.equal(spawned.resolution, "permanently-contained", "027 semantics preserved");
    assert.equal(spawned.status, "indeterminate");
    assert.equal(spawned.reAmbiguity?.originalClass, "zero-carrier", "linked to the ORIGINAL classification (C9.1.2)");
    assert.equal(spawned.trail?.some((e) => !("kind" in e) && e.trigger === "guarded-redispatch-carrier-search"), true);
    const reObsEntries = (spawned.trail ?? []).filter((e): e is ReAmbiguityTrailEntry => !("kind" in e));
    assert.equal(reObsEntries[0]?.class, "zero-carrier", "class EQUALITY is what recognized (D2)");
    const attempt =
      spawned.reAmbiguity?.alternateChannel ?? reObsEntries.find((e) => e.alternateChannel !== undefined)?.alternateChannel;
    assert.ok(attempt, "the ONE AlternateChannelAttempt was recorded (C11)");
    assert.ok(["no-confirmation", "skipped-no-capability", "search-failed"].includes(attempt!.outcome));
    assert.equal(spawned.transitions?.some((t) => t.kind === "contained-reambiguated"), true);
    assert.equal(rows.filter((r) => r.intentId === spawned.intentId).length, 1, "no row rewriting — the same row froze");

    // The report entry is the SAME `create-indeterminate` finding, additively tagged.
    const report = runReport(w, result2.runId);
    const entry = (report.json.degradations?.entries ?? []).find((e) => e.taskUuid === probe.taskUuid);
    assert.equal(entry?.kind, "create-indeterminate", "no new kind (C10.1.1)");
    assert.equal(entry?.reAmbiguous, true);
    assert.equal(entry?.reAmbiguityCount, 2);
    assert.equal(entry?.ambiguityClass, "zero-carrier");
    assert.equal(entry?.intentId, spawned.intentId);
    assert.equal(entry?.attemptCount, 2, "never more than two dispatches (C10.1.3)");
    assert.equal(entry?.terminal, "contained-reambiguated");
    assert.match(report.markdown, /Root cause:.*reproducible/s, "actionable degradation (FR-004)");
    assert.match(report.markdown, /Next step:.*contained-reambiguated/s);
    assert.equal(result2.status, "degraded", "honest verdict — exit 9 posture (C10.3.1)");
    void url;
  } finally {
    await w.dispose();
  }
});

test("028(c) — D2: a search-failure re-observation annotates (count) but NEVER terminates", async () => {
  const { world: w, probe } = await seeded();
  try {
    // Run 1: ambiguous dispatch + failed carrier search ⇒ class `search-failure`.
    const url = attachmentUrlFor(w, probe.taskUuid);
    await runN(w, failSearchFrom(w.port, url, 1));
    const [parent] = await intentsFor(w, probe.taskUuid);
    assert.equal(parent?.ambiguityClass, "search-failure");
    assert.equal(parent?.resolution, "re-resolvable");

    // Run 2: healthy probes grant the guard; the guarded attempt is ambiguous and its
    // own carrier search FAILS again ⇒ equal classes ⇒ annotate only.
    const ambiguous = failNextCreate(w.port, probe.title, () => new Error("connection reset mid-request"));
    await runN(w, failSearchFrom(ambiguous, url, 3));

    const spawned = (await intentsFor(w, probe.taskUuid)).find((r) => r.spawnedFromIntentId !== undefined)!;
    assert.ok(spawned, "the guarded attempt row exists");
    assert.equal(spawned.reAmbiguous, true, "the trail annotated");
    assert.equal(spawned.reAmbiguityCount, 2);
    assert.equal(spawned.terminal, undefined, "search-failure re-observations never terminate (D2 / 027 US4 AC3)");
    assert.equal(spawned.resolution, "permanently-contained", "the born row keeps the 027 FR-007 containment");
  } finally {
    await w.dispose();
  }
});

test("028(d) — a DIFFERENT class (one carrier appears) heals via adoption and is never labeled re-ambiguous", async () => {
  const { world: w, probe } = await seeded();
  try {
    await run1(w);
    const url = attachmentUrlFor(w, probe.taskUuid);
    seedCarrier(w, url, probe.taskUuid, 1, "Adopted carrier (028 fixture placeholder)");

    const result2 = await runN(w);
    const probeOp = outcomeFor(result2, probe.taskUuid);
    assert.equal(probeOp?.status, "applied", "027 cross-run adoption heals the lane");

    const [row] = await intentsFor(w, probe.taskUuid);
    assert.equal(row?.resolution, "reconciled-by-adoption");
    assert.equal(row?.reAmbiguous, undefined, "never a re-ambiguity label on a heal (D2)");
    assert.equal(row?.trail, undefined);
    assert.equal(row?.terminal, undefined);
  } finally {
    await w.dispose();
  }
});

test("028(e) — a frozen row short-circuits BEFORE any port call, forever (FR-014)", async () => {
  const { world: w, probe } = await seeded();
  try {
    await run1(w);
    const url = attachmentUrlFor(w, probe.taskUuid);
    const ambiguous = failNextCreate(w.port, probe.title, () => new Error("connection reset mid-request"));
    await runN(w, ambiguous);
    const [frozen] = (await intentsFor(w, probe.taskUuid)).filter((r) => r.terminal !== undefined);
    assert.ok(frozen, "run 2 froze the row");

    const mark = callsMark(w);
    const result3 = await runN(w);
    assert.equal(result3.status, "degraded", "the honest failed cell persists (027 R5 posture)");
    assert.equal(callsOf(w, "createIssue", mark).length, 0, "zero creates");
    assert.equal(callsOf(w, "findIssuesByAttachmentUrl", mark).filter((c) => c.args[0] === url).length, 0, "zero probes");
    assert.equal(callsOf(w, "searchIssueCandidates", mark).length, 0, "zero alternate-channel calls");
    const probeOp = outcomeFor(result3, probe.taskUuid);
    assert.equal(probeOp?.status, "failed");
    assert.match(probeOp?.detail ?? "", /reproducible — observed 2 times/, "the cause sentence re-surfaces from the durable row");
  } finally {
    await w.dispose();
  }
});
