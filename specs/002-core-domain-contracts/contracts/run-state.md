# Contract: Run-State Lifecycle

Modules: `src/state/{paths,fs,lock,manifest,intent,marker,clock}.ts`. **Fully implemented by
this feature** for the lifecycle owned by 002 (placement, permissions, expiry rule, lock
rule, intent-before-attempt, reports + last-run marker); 008 exercises journaling/rollback
semantics over these primitives and 010 over the queue/last-run surface.

```ts
export interface StateStoreOptions {
  readonly repositoryRoot: string;       // canonicalized (realpath, symlinks resolved)
  readonly config: ResolvedConfig;
  readonly clock: Clock;                 // injected (R16)
}

export interface StateStore {
  /** Resolution (FR-001): configured stateDirectory verbatim; else platform default
   *  <base>/<toolId>/<hash16> with base per-platform (R6) and hash16 = first 16 hex of
   *  sha256(canonical repo root). ABORTS (StatePlacementError) if the resolved path is
   *  inside or equal to the repository root — never falls back to an in-tree location. */
  readonly root: string;
  readonly paths: {
    readonly lock: string;               // lock.json
    readonly syncState: string;          // sync-state.json (checkpoints; 008 read/write)
    readonly plans: string;              // plans/<planId>.json
    readonly manifests: string;          // manifests/<runId>.manifest.json
    readonly intents: string;            // intents/<intentId>.json
    readonly reports: string;            // reports/<runId>/{report.json,report.md}
    readonly lastRun: string;            // last-run.json
    readonly queue: string;              // pending-job.json (010 behavior)
  };
  /** mkdir 0o700 recursively; every state file via temp+rename chmod 0o600 (R7). */
  ensure(): Promise<void>;
  writeJson(rel: string, value: unknown): Promise<void>;   // atomic, owner-only
  readJson<T>(rel: string): Promise<T | null>;             // rejects non-object roots
}

// ── Advisory run lock (FR-003) ──────────────────────────────────────────────────
export interface RunLockRecord { readonly runId: string; readonly pid: number;
                                 readonly acquiredAt: string }
export type LockAcquisition =
  | { readonly acquired: true; readonly record: RunLockRecord; readonly tookOverStale: boolean }
  | { readonly acquired: false; readonly heldBy: RunLockRecord; readonly reason: "live-process" | "within-stale-window" };

/** Exclusive-create fast path; on EEXIST takeover ONLY when process.kill(pid,0) proves
 *  death (ESRCH; EPERM counts as alive) AND age > staleLockTakeoverSeconds (default 60).
 *  Compare-runId-before-unlink + retry exclusive create makes simultaneous contenders
 *  single-winner (edge case "lock race": loser reports and exits). */
export function acquireRunLock(s: StateStore, runId: string): Promise<LockAcquisition>;
export function releaseRunLock(s: StateStore, record: RunLockRecord): Promise<void>; // only own runId

// ── Audit manifest (FR-002; envelope + expiry) ─────────────────────────────────
export interface ManifestEnvelope { readonly schemaVersion: 1; readonly keyId: string;
  readonly iv: string; readonly tag: string; readonly ciphertext: string;   // all base64
  readonly createdAt: string }             // unencrypted header (R9): expiry without keys

/** Expiry: elapsed(clock.now, createdAt) > manifestExpiryDays (default 30) — evaluated
 *  regardless of encryption state. Expired => { valid: false } => rollback refuses. */
export function isManifestExpired(env: ManifestEnvelope | { createdAt: string },
                                  cfg: ResolvedConfig, clock: Clock): boolean;

export interface KeyProvider {            // injectable; env-var name or platform keystore
  getKey(keyId: string): Promise<Uint8Array | null>;   // null => abort, key unavailable
}
/** seal: AES-256-GCM over canonical JSON; key never stored with ciphertext; tag failure
 *  on open() rejects with ManifestTamperError and returns NO plaintext. Encryption off =>
 *  plain JSON manifest, still atomic + owner-only. */
export function sealManifest(m: unknown, cfg: ResolvedConfig, kp: KeyProvider,
                             clock: Clock): Promise<ManifestEnvelope>;
export function openManifest(env: ManifestEnvelope, cfg: ResolvedConfig,
                             kp: KeyProvider): Promise<unknown>;

// ── Create intent (FR-004) — amended 2026-11-30 (025 R4: `failed`) and 2026-12-01
//    (027: ambiguity class / resolution / guard / transitions — additive-optional;
//    absent fields mark pre-amendment rows; see
//    specs/027-reconcile-indeterminate-creates/contracts/ambiguity-classification.md) ─
export type CreateIntentStatus = "pending" | "confirmed-created" | "indeterminate" | "reconciled" | "failed";
export type CreateIntentAmbiguityClass = "zero-carrier" | "multi-carrier" | "search-failure";
export type CreateIntentResolution = "re-resolvable" | "permanently-contained"
  | "reconciled-by-adoption" | "guarded-re-dispatch-granted";
export interface CreateIntentGuard { readonly bornOfGuardedAttempt?: true;
  readonly evidence?: { readonly runId: string; readonly observedAt: string; readonly recheckAt: string };
  readonly spawnedIntentId?: string }
export interface CreateIntentTransition { readonly at: string; readonly kind: string; readonly cause: string }
export interface CreateIntent { readonly intentId: string; readonly runId: string;
  readonly taskUuid: string; readonly targetTeamKey: string; readonly targetProject: string;
  readonly status: CreateIntentStatus; readonly createdAt: string; readonly updatedAt: string;
  readonly ambiguityClass?: CreateIntentAmbiguityClass; readonly resolution?: CreateIntentResolution;
  readonly ambiguityCause?: string; readonly guard?: CreateIntentGuard;
  readonly spawnedFromIntentId?: string; readonly transitions?: readonly CreateIntentTransition[] }

/** Resolves only after the pending record's atomic rename completed — the caller may not
 *  attempt the create before this promise resolves (crash-window guarantee, R10). */
export function writeCreateIntentBeforeAttempt(s: StateStore, i: Omit<CreateIntent,
  "status" | "createdAt" | "updatedAt">): Promise<CreateIntent>;
export function updateCreateIntentStatus(s: StateStore, intentId: string,
  status: CreateIntentStatus): Promise<void>;
/** 027 FR-012 — apply an additive field patch AND append one audit entry to the row's
 *  append-only `transitions` trail. Attempts to move a terminal-resolution row throw;
 *  rows are never deleted. */
export function transitionCreateIntent(s: StateStore, intentId: string,
  patch: Partial<Pick<CreateIntent, "status" | "ambiguityClass" | "resolution" |
    "ambiguityCause" | "guard" | "spawnedFromIntentId">>,
  transition: { kind: string; cause: string }): Promise<void>;
export function listIntentsByTask(s: StateStore, taskUuid: string): Promise<CreateIntent[]>;

// ── Reports + last-run marker (FR-005) ─────────────────────────────────────────
export interface LastRunMarker { readonly runId: string;
  readonly outcome: "completed" | "failed" | "aborted"; readonly completedAt: string;
  readonly reportPaths: { json: string; markdown: string } | null;
  readonly notificationSuppressed: boolean }

/** Writes the paired sanitized reports (SecurityScreener-serialized; the writer itself
 *  refuses values containing configured secret-keyed material) under reports/<runId>/ and
 *  atomically updates last-run.json referencing the completed run. Never writes inside the
 *  repository tree. */
export function writeRunReports(s: StateStore, runId: string,
  reports: { json: unknown; markdown: string }, screener: SecurityScreener,
  marker: Omit<LastRunMarker, "reportPaths" | "completedAt">): Promise<LastRunMarker>;
export function readLastRunMarker(s: StateStore): Promise<LastRunMarker | null>;
```

## Receipt ledger — accepted-create receipts (amendment, feature 032)

`src/state/receipts.ts` joins the lifecycle over the SAME store, placement, and
owner-only atomic-write posture as every other state artifact. Path entry:
`paths.receipts` → `receipts/` (rows `receipts/<intentId>.json`, one per ACCEPTED
create response; `CreateReceipt`/`ReceiptAttestation` shapes in
`specs/032-accepted-create-receipts/data-model.md` §1–§2).

```ts
/** Commit-gated durability: writes the acceptance row ONCE (re-writing identical
 *  acceptance content is a no-op that NEVER clobbers `attestations`); resolves only
 *  after the atomic rename. The commit path writes BEFORE the intent may reach
 *  `confirmed-created` ("no record, no claim", FR-002). */
export function writeCreateReceipt(s: StateStore, receipt: NewCreateReceipt): Promise<CreateReceipt>;
/** Append ONE verification observation: deduped by `idempotencyKey` =
 *  `intentId|runId|trigger` (at most once per row — a replayed run observes without
 *  double-counting), 1-based `seq`, `updatedAt` from the injected clock. `failureDetail`
 *  arrives ALREADY screened (the engine screens at the source). */
export function appendReceiptAttestation(s: StateStore, intentId: string,
  attestation: ReceiptAttestationInput): Promise<CreateReceipt>;
export function readReceipt(s: StateStore, intentId: string): Promise<CreateReceipt | null>;
/** Deterministic scan order `(createdAt, intentId)` — the `listAllIntents` precedent. */
export function listAllReceipts(s: StateStore): Promise<CreateReceipt[]>;
/** Latest attestation outcome; empty history ⇒ `unobserved` (accepted, receipted,
 *  never read — the crash-window posture). */
export function latestReceiptOutcome(r: CreateReceipt): "present" | "absent" | "read-failed" | "unobserved";
/** The pre-apply re-read set: latest outcome ∈ {absent, read-failed, unobserved}. */
export function unresolvedReceipts(rows: readonly CreateReceipt[]): CreateReceipt[];
```

Lifecycle: rows are **NEVER deleted** by any writer, prune, or maintenance pass —
permanent retention (research R2): the ledger is the durable evidence half of any
loss attribution, and lane-state inspection (C1.4) must keep answering for the whole
history. Attestation arrays only ever grow. Receipts pair 1:1 with create intents and
join to tasks by `taskUuid` through the store alone.

## Test obligations (mapped in quickstart)

- Placement across two repo fixtures (default + configured dirs): exact paths, hash naming,
  `0o700`/`0o600` permissions (POSIX), SC-003 zero in-tree files (asserted by walking the
  fixture repo after all state operations).
- Inside-repo configured `stateDirectory` and `stateDirectory === repoRoot` abort with
  `StatePlacementError` (edge case).
- Lock matrix: fresh acquire; contention (live pid → refuse); dead pid inside 60 s window →
  refuse; dead pid past window → takeover; EPERM probe → treated alive; two-process race →
  exactly one winner (SC-004).
- Expiry: aged manifest (injected clock) expired with encryption on **and** off (FR-002);
  tamper (bad tag) returns no plaintext; key-unavailable aborts without manifest I/O.
- Intent: resolved-promise implies record on disk (stat immediately after await proves it);
  status transitions indexed lookup works.
- Reports: sanitized pair written, marker updated referencing the run, no repo-tree writes.
