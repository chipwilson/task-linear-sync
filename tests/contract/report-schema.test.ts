/**
 * T012 — report-schema contract test. Validates report fixtures against
 * contracts/plan-report.schema.json (draft 2020-12, additionalProperties:false throughout)
 * with a minimal dependency-free validator, and runs the schema-scan test asserting no
 * property admits raw task-body / issue-description free text
 * (contracts/plan-artifact.md § Test obligations).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const pkgRoot = fileURLToPath(new URL("../../../", import.meta.url));
const schema = JSON.parse(
  readFileSync(new URL("specs/002-core-domain-contracts/contracts/plan-report.schema.json", `file://${pkgRoot}`), "utf8"),
) as JsonSchema;

interface JsonSchema {
  type?: string | string[];
  const?: unknown;
  enum?: unknown[];
  pattern?: string;
  format?: string;
  required?: string[];
  additionalProperties?: boolean | JsonSchema;
  properties?: Record<string, JsonSchema>;
  items?: JsonSchema;
  minItems?: number;
  maxItems?: number;
  minimum?: number;
  maxLength?: number;
  $ref?: string;
  [key: string]: unknown;
}

const DATE_TIME = /^\d{4}-\d{2}-\d{2}[Tt]\d{2}:\d{2}:\d{2}(\.\d+)?([Zz]|[+-]\d{2}:\d{2})$/;

/** Minimal draft-2020-12 subset validator: type/const/enum/pattern/format/required/
 *  additionalProperties/properties/items/min|maxItems/minimum/maxLength/$ref. */
function validate(value: unknown, s: JsonSchema, root: JsonSchema, path: string, errors: string[]): void {
  if (s.$ref) {
    const m = /^#\/\$defs\/(.+)$/.exec(s.$ref);
    assert.ok(m, `unsupported $ref: ${s.$ref}`);
    const target = (root as { $defs?: Record<string, JsonSchema> }).$defs?.[m[1]];
    assert.ok(target, `unresolved $ref: ${s.$ref}`);
    validate(value, target, root, path, errors);
    return;
  }
  if (s.const !== undefined && value !== s.const) errors.push(`${path}: must equal ${JSON.stringify(s.const)}`);
  if (s.enum && !s.enum.includes(value)) errors.push(`${path}: must be one of ${JSON.stringify(s.enum)}`);

  const types = s.type === undefined ? undefined : Array.isArray(s.type) ? s.type : [s.type];
  if (types) {
    const rawType = value === null ? "null" : Array.isArray(value) ? "array" : typeof value;
    // JSON Schema "integer" accepts any finite number with zero fractional part.
    const actual = rawType === "number" && Number.isInteger(value as number) ? "integer" : rawType;
    const ok = types.includes(actual) || (actual === "integer" && types.includes("number"));
    if (!ok) {
      errors.push(`${path}: expected type ${types.join("|")}, got ${rawType}`);
      return;
    }
  }
  if (typeof value === "string") {
    if (s.pattern && !new RegExp(s.pattern).test(value)) errors.push(`${path}: fails pattern ${s.pattern}`);
    if (s.format === "date-time" && !DATE_TIME.test(value)) errors.push(`${path}: not date-time`);
    if (s.maxLength !== undefined && value.length > s.maxLength) errors.push(`${path}: exceeds maxLength`);
  }
  if (typeof value === "number" && s.minimum !== undefined && value < s.minimum) {
    errors.push(`${path}: below minimum ${s.minimum}`);
  }
  if (Array.isArray(value)) {
    if (s.minItems !== undefined && value.length < s.minItems) errors.push(`${path}: fewer than ${s.minItems} items`);
    if (s.maxItems !== undefined && value.length > s.maxItems) errors.push(`${path}: more than ${s.maxItems} items`);
    if (s.items) value.forEach((v, i) => validate(v, s.items as JsonSchema, root, `${path}[${i}]`, errors));
  }
  if (value !== null && typeof value === "object" && !Array.isArray(value)) {
    const obj = value as Record<string, unknown>;
    for (const key of s.required ?? []) {
      if (!(key in obj)) errors.push(`${path}: missing required '${key}'`);
    }
    const props = s.properties ?? {};
    for (const [key, v] of Object.entries(obj)) {
      if (props[key]) validate(v, props[key], root, `${path}.${key}`, errors);
      else if (s.additionalProperties === false) errors.push(`${path}: additional property '${key}' not allowed`);
      else if (typeof s.additionalProperties === "object") validate(v, s.additionalProperties, root, `${path}.${key}`, errors);
    }
  }
}

function expectValid(fixturePath: string): unknown {
  const value = JSON.parse(
    readFileSync(new URL(fixturePath, `file://${pkgRoot}`), "utf8"),
  ) as unknown;
  const errors: string[] = [];
  validate(value, schema, schema, "$", errors);
  assert.deepEqual(errors, [], `expected schema conformance:\n${errors.join("\n")}`);
  return value;
}

function expectInvalid(fixturePath: string, ...mustMention: string[]): string[] {
  const value = JSON.parse(readFileSync(new URL(fixturePath, `file://${pkgRoot}`), "utf8")) as unknown;
  const errors: string[] = [];
  validate(value, schema, schema, "$", errors);
  assert.ok(errors.length > 0, `expected schema violations in ${fixturePath}`);
  for (const needle of mustMention) {
    assert.ok(
      errors.some((e) => e.includes(needle)),
      `expected an error mentioning '${needle}', got:\n${errors.join("\n")}`,
    );
  }
  return errors;
}

test("valid report fixture conforms to plan-report.schema.json", () => {
  expectValid("tests/fixtures/reports/report-valid.json");
});

test("raw description field is structurally rejected (additionalProperties:false)", () => {
  expectInvalid("tests/fixtures/reports/report-invalid-raw-description.json", "description");
});

test("missing required fields and bad patterns are rejected", () => {
  const errors = expectInvalid("tests/fixtures/reports/report-invalid-missing-fields.json");
  assert.ok(errors.some((e) => e.includes("missing required")));
  assert.ok(errors.some((e) => e.includes("pattern")));
});

test("schema scan: no property admits raw body/description/content free text", () => {
  // Per plan-artifact.md: no property named like `body|description|content` may exist
  // unless it is hash/summary-bearing (`*ContentHash`, `expected*`, `description*` under
  // a `Hash`-suffixed name).
  const offenders: string[] = [];
  const walk = (node: unknown, path: string): void => {
    if (Array.isArray(node)) return node.forEach((v, i) => walk(v, `${path}[${i}]`));
    if (node === null || typeof node !== "object") return;
    for (const [key, child] of Object.entries(node as Record<string, unknown>)) {
      if (key === "properties" && child && typeof child === "object") {
        for (const propName of Object.keys(child as Record<string, unknown>)) {
          const lower = propName.toLowerCase();
          const namesRawText = /(^|.*)(body|description|content)(\b|$)/.test(lower) &&
            !lower.endsWith("hash") && !lower.startsWith("expected");
          if (namesRawText) offenders.push(`${path}.properties.${propName}`);
        }
      }
      walk(child, `${path}.${key}`);
    }
  };
  walk(schema, "$");
  assert.deepEqual(offenders, [], `raw-text-bearing properties found: ${offenders.join(", ")}`);
});

test("assertions block shape is fixed (guarantee + status enum pass|fail, closed object)", () => {
  const assertions = schema.properties?.["securityAssertions"] as JsonSchema | undefined;
  assert.ok(assertions, "securityAssertions present at root");
  assert.equal(assertions.type, "array");
  assert.ok((assertions.minItems as number) >= 1, "at least one discrete assertion");
  const items = assertions.items as JsonSchema;
  assert.deepEqual(items.required, ["guarantee", "status"]);
  assert.equal(items.additionalProperties, false);
  assert.deepEqual(items.properties?.["status"]?.enum, ["pass", "fail"]);
});

// ── T009 (feature 032, amendment A-032-1) — acceptedCreateLosses shape ──────────────

function baseReport(): Record<string, unknown> {
  return JSON.parse(
    readFileSync(new URL("tests/fixtures/reports/report-valid.json", `file://${pkgRoot}`), "utf8"),
  ) as Record<string, unknown>;
}

function validateDoc(doc: unknown): string[] {
  const errors: string[] = [];
  validate(doc, schema, schema, "$", errors);
  return errors;
}

test("032 A-032-1: acceptedCreateLosses VALID-present shape conforms (both evidence halves)", () => {
  const doc = baseReport();
  doc["acceptedCreateLosses"] = {
    count: 1,
    unverifiedCount: 1,
    entries: [
      {
        intentId: "i".repeat(64),
        taskUuid: "0a0b0c0d-0000-4000-8000-000000000032",
        issueId: "issue-abc",
        issueKey: "ACME-123",
        stepIndex: 2,
        attempt: 1,
        acceptedAt: "2026-12-30T10:00:01.000Z",
        attestedAbsentAt: ["2026-12-30T10:00:02.000Z"],
      },
    ],
  };
  assert.deepEqual(validateDoc(doc), []);
});

test("032 A-032-1: count 0 + unverifiedCount > 0 with empty entries is LEGAL (unknown is never loss)", () => {
  const doc = baseReport();
  doc["acceptedCreateLosses"] = { count: 0, unverifiedCount: 3, entries: [] };
  assert.deepEqual(validateDoc(doc), []);
});

test("032 A-032-1: the ABSENT field still validates — untouched reports are unaffected", () => {
  const base = baseReport();
  const without = validateDoc(base);
  assert.deepEqual(without, [], "the base fixture is valid");
  delete base["acceptedCreateLosses"];
  assert.deepEqual(validateDoc(base), [], "ABSENT (not empty) is the untouched-report posture");
});

test("032 A-032-1: unknown ENTRY keys are REJECTED (closed entry object)", () => {
  const doc = baseReport();
  doc["acceptedCreateLosses"] = {
    count: 1,
    unverifiedCount: 0,
    entries: [
      {
        intentId: "i".repeat(64),
        taskUuid: "0a0b0c0d-0000-4000-8000-000000000032",
        stepIndex: 0,
        attempt: 1,
        acceptedAt: "2026-12-30T10:00:01.000Z",
        attestedAbsentAt: ["2026-12-30T10:00:02.000Z"],
        blame: "the tracker",
      },
    ],
  };
  const errors = validateDoc(doc);
  assert.ok(errors.some((e) => e.includes("additional property 'blame'")), errors.join("\n"));
});

test("032 A-032-1: unknown PROJECTION keys are REJECTED and an empty attestation trail is illegal", () => {
  const doc = baseReport();
  doc["acceptedCreateLosses"] = { count: 1, unverifiedCount: 0, entries: [], suspicion: true };
  assert.ok(validateDoc(doc).some((e) => e.includes("additional property 'suspicion'")));
  const doc2 = baseReport();
  doc2["acceptedCreateLosses"] = {
    count: 1,
    unverifiedCount: 0,
    entries: [
      {
        intentId: "i".repeat(64),
        taskUuid: "0a0b0c0d-0000-4000-8000-000000000032",
        stepIndex: 0,
        attempt: 1,
        acceptedAt: "2026-12-30T10:00:01.000Z",
        attestedAbsentAt: [],
      },
    ],
  };
  assert.ok(validateDoc(doc2).some((e) => e.includes("attestedAbsentAt") && e.includes("fewer than 1 items")));
});

// ── 032 AMENDMENT A-032-2 (C3.7) — duplicateCarriers breakdown shape ────────────────

function breakdownDoc(breakdown: unknown, projection: Record<string, unknown> = {}): Record<string, unknown> {
  const doc = baseReport();
  doc["acceptedCreateLosses"] = {
    count: 0,
    unverifiedCount: 0,
    entries: [],
    ...(breakdown === undefined ? {} : { duplicateCarriers: breakdown }),
    ...projection,
  };
  return doc;
}

const VALID_BREAKDOWN = {
  count: 2,
  receiptedCount: 1,
  entries: [
    {
      taskUuid: "0a0b0c0d-0000-4000-8000-000000000032",
      carriers: [
        { issueId: "issue-abc", issueKey: "ACME-123", title: "Demo carrier", receipted: true },
        { issueKey: "ACME-124", title: "Demo carrier without a durable id", receipted: false },
      ],
    },
  ],
};

test("032 C3.7: the breakdown-only projection (count 0 + unverifiedCount 0 + entries [] + duplicateCarriers) is LEGAL", () => {
  assert.deepEqual(validateDoc(breakdownDoc(VALID_BREAKDOWN)), []);
});

test("032 C3.7: the breakdown rides a loss projection too (carrier evidence next to pairings)", () => {
  const doc = breakdownDoc(VALID_BREAKDOWN, {
    count: 1,
    entries: [
      {
        intentId: "i".repeat(64),
        taskUuid: "0a0b0c0d-0000-4000-8000-000000000032",
        stepIndex: 0,
        attempt: 1,
        acceptedAt: "2026-12-30T10:00:01.000Z",
        attestedAbsentAt: ["2026-12-30T10:00:02.000Z"],
      },
    ],
  });
  assert.deepEqual(validateDoc(doc), []);
});

test("032 C3.7: without the breakdown the projection validates unchanged (pre-amendment reports unaffected)", () => {
  assert.deepEqual(validateDoc(breakdownDoc(undefined)), []);
});

test("032 C3.7: a carrier row WITHOUT receipted is REJECTED — attribution is not optional", () => {
  const breakdown = {
    count: 1,
    receiptedCount: 0,
    entries: [{ taskUuid: "0a0b0c0d-0000-4000-8000-000000000032", carriers: [{ issueKey: "ACME-123", title: "Demo carrier" }] }],
  };
  const errors = validateDoc(breakdownDoc(breakdown));
  assert.ok(errors.some((e) => e.includes("missing required 'receipted'")), errors.join("\n"));
});

test("032 C3.7: unknown keys in the breakdown, its entries, and carrier rows are REJECTED (closed objects)", () => {
  const errors = validateDoc(
    breakdownDoc({
      count: 1,
      receiptedCount: 0,
      blame: "the tracker",
      entries: [{ taskUuid: "0a0b0c0d-0000-4000-8000-000000000032", carriers: [{ issueKey: "K", title: "T", receipted: false, repaired: true }] }],
    }),
  );
  assert.ok(errors.some((e) => e.includes("additional property 'blame'")));
  assert.ok(errors.some((e) => e.includes("additional property 'repaired'")));
});

test("032 C3.7: an empty breakdown (entries: [] / count 0) is ILLEGAL — presence means observation", () => {
  const errors = validateDoc(breakdownDoc({ count: 0, receiptedCount: 0, entries: [] }));
  assert.ok(errors.some((e) => e.includes("entries") && e.includes("fewer than 1 items")), errors.join("\n"));
});
