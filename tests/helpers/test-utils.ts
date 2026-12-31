/** Shared test helpers (not compiled into the shipped package; tsconfig rootDir keeps tests out of dist). */

/**
 * Feature 035 research R7 — legacy link base host. Fixture worlds (engine worlds,
 * tracker scenario recordings, matching corpora) recorded attachment URLs under the
 * reserved placeholder host that was the built-in default; every fixture-replay
 * config construction re-pins it so historical goldens/replays stay byte-identical
 * while the shipped default moved to `http://localhost:8790`.
 */
export const LEGACY_LINK_BASE_DEFAULT = "https://sync.example.invalid";

/** Deterministic injected clock (research R16) — tests control time, never sleep. */
export class FakeClock {
  private currentMs: number;

  constructor(startIso: string) {
    this.currentMs = Date.parse(startIso);
  }

  now(): Date {
    return new Date(this.currentMs);
  }

  elapsed(sinceIso: string): number {
    return this.currentMs - Date.parse(sinceIso);
  }

  advanceMs(ms: number): void {
    this.currentMs += ms;
  }

  advanceDays(days: number): void {
    this.advanceMs(days * 86_400_000);
  }

  iso(): string {
    return new Date(this.currentMs).toISOString();
  }
}

/** Screened-text test screener implementing the SecurityScreener shape. */
export function makeScreener(): {
  screen(text: string): { output: string; blocked: readonly string[]; findings: readonly string[] };
} {
  return {
    screen(text: string) {
      const findings: string[] = [];
      let output = text;
      if (/SECRET\d+/.test(output)) {
        findings.push("secret-redacted");
        output = output.replace(/SECRET\d+/g, "[REDACTED]");
      }
      const blocked: string[] = [];
      if (/BLOCKED/.test(output)) {
        blocked.push("blocking-secret");
      }
      return { output, blocked, findings };
    },
  };
}

/**
 * Feature 029 (type-only helper): narrow a `trail` union to the 028 re-observation
 * vocabulary (029's five entry kinds carry a `kind` discriminator; the 028 shape is
 * unchanged and kindless). Runtime behavior of the 025–028 suites is untouched —
 * this only restores type navigation over the widened `trail[]` vocabulary.
 */
export function reObsEntries(
  trail: readonly import("task-linear-sync/domain").CreateIntentTrailEntry[] | undefined,
): import("task-linear-sync/domain").ReAmbiguityTrailEntry[] {
  return (trail ?? []).filter((e): e is import("task-linear-sync/domain").ReAmbiguityTrailEntry => !("kind" in e));
}
