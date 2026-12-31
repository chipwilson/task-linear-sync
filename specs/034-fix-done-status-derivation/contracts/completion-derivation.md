# Contract: Completion Derivation (feature 034, incl. the 2026-12-31 status-line amendments 1–3)

Covers FR-001, FR-002, FR-003, FR-014–FR-018 (spec §Requirements). Owner: 004 parsing
(`src/parsing/completion.ts`, wired by `taskfile.ts` after 020 depth folding) for SIGNAL RECORDING;
the 008 engine for CONFIGURABLE RESOLUTION (`src/engine/completion.ts`,
contracts/derived-completion-state-ops.md C1). Adds amendment **A-034-0** (`Task` additive fields,
data-model.md §2; registered in `docs/contract-amendments.md`).
Purity: zero I/O, zero clock, zero tracker input (constitution IV); every parsing rule is a pure
function of the parsed file. The six-class vocabulary default table is parsing data; user vocabulary
and class→state mapping are CONFIGURATION resolved engine-side (Amendment 3) — parsing never reads
the mapping, it records the normalized value and the default class.

## C1 — Marker signal

**Given** a parsed task with `kind === "heading"` and final parsed title span `Task.title`:

1. **When** `Task.title` matches `/[ \t]✅$/u` — a SINGLE trailing U+2705 preceded by whitespace
   (the span is already right-trimmed by `cleanTitle`; local-task-ID and `[KEY-N]` spans are already
   extracted) — **Then** the marker signal fires and `completionSignal = "marker"` is set.
2. **Then** non-firing forms are ordinary text: variant glyphs (`✔`, `✔️`, `✓`, `☑`), a mid-title or
   leading `✅`, a title of exactly `✅` (no separating whitespace), and a second trailing marker
   (`T001: a ✅ ✅` fires ONCE, consuming the last token; the first `✅` stays title text).
3. **Then** `kind === "checklist"` and `kind === "document"` tasks NEVER receive the marker signal
   (own-box / lane authority — C5), and their titles keep the marker as content/presentation
   (title-marker-presentation.md C2).
4. **Then** the marker is a content signal in the `done` direction: it decides placement only when no
   C3 status signal exists (C3.4 precedence); it is RECORDED regardless (the presentation strip and
   labels depend on it even when a status line outranks it).

## C2 — Criteria signal

**Given** a parsed heading task `t`, let `S` be the set of checkbox lines (matched with the
configured `flatChecklistMarkers` grammar — fence interiors never match) whose owning draft was
**folded into** `t` by the depth cap (020 `foldDraftsOverCap`), attribution walking up through folded
parents to the **nearest surviving ancestor** (data-model.md §7).

1. **When** `|S| ≥ 1` and every line in `S` is checked — **Then** `completionSignal = "criteria"`
   (unless C1 already set `"marker"` — C1.4 tie-break; a C3 status signal still outranks both).
2. **When** any line in `S` is unchecked — **Then** no criteria signal (marker still applies — OR
   semantics of the convention; a C3 status signal still overrides both).
3. **When** `|S| = 0` — **Then** NO signal: an absent/empty criteria list is “no criteria”, never
   vacuous “all checked”.
4. **Then** checkbox lines belonging to surviving child tasks are NOT in `S` (assessed per child,
   never against the parent — spec edge); with the shipped default `maxTaskIssueDepth: 1` header-style
   criteria fold ⇒ they ARE in `S` (the user’s reported shape).
5. **Then** summary-section/rollup/placeholder exclusions and the task’s own heading line are
   outside `S`.

## C3 — Status-line signal (amendments 1–3 — highest precedence, six classes)

**Given** a parsed task with `kind === "heading"` or `kind === "checklist"`; let `B` be the task's
own body region (lines after the task's own line within its extent), excluding fence interiors and
excluding lines owned by a deeper surviving task (innermost-owner attribution, data-model.md §7).

1. **Line grammar.** A body line is a STATUS LINE when, after optional leading whitespace, it
   matches, case-insensitively: optional list bullet (`-`/`*`/`+`), optional emphasis markers
   (`**`/`__`) around the label, the label `Status`, optional closing emphasis, `:`, then a non-empty
   VALUE to end of line. `- Status: ✅ Complete`, `- **Status:** ✅ Complete`, and `**Status**: Done`
   match; `Some note about status: fine` does NOT (label must start the line). Only the FIRST status
   line in `B` (file order) is considered; later ones are plain content.
2. **Value normalization (parsing).** Strip emoji and emphasis characters from the value, trim,
   strip trailing punctuation, case-fold ⇒ the NORMALIZED VALUE. Parsing records
   `statusValue = <normalized>` (plus the raw text for reporting) whenever C3.1 fires.
3. **Default-class classification (parsing data, overridable by config at resolution).**
   `StatusClass = "done" | "started" | "review" | "todo" | "backlog" | "canceled"`. Built-in default
   wordlist (Amendment 3's table):
   - `done` — value contains U+2705, OR word ∈ {`complete`, `completed`, `done`}
   - `started` — word ∈ {`in progress`, `in-progress`, `wip`, `blocked`}
   - `review` — word ∈ {`in review`, `review`, `under review`}
   - `todo` — word ∈ {`todo`, `to do`}
   - `backlog` — word ∈ {`pending`, `not started`, `backlog`}
   - `canceled` — word ∈ {`cancelled`, `canceled`, `failed`}
   When a default word matches, parsing records `statusDefaultClass`. When none matches, NO class is
   recorded — the value may still resolve through the team's CONFIGURED vocabulary engine-side
   (state-ops C1.4); only a miss in BOTH vocabularies is final-unrecognized (FR-017: no override,
   visible `status-line-unrecognized` label, other mechanisms decide — never a silent guess).
4. **Override semantics (resolution, spec FR-015–FR-016b).** A status line whose value is recognized
   by either vocabulary OUTRANKS every other status-determination mechanism for its task and sets
   the target state: class → the team's mapped state for that class (defaults: done→Done identity,
   started→In Progress identity, todo→Todo identity, backlog→Backlog identity, review→"In Review",
   canceled→"Canceled"), or, for a vocabulary entry naming a state directly, that state. The override
   holds in every combination: own checked box, trailing marker, fully checked criteria are all
   beaten. C1/C2 signals are still RECORDED where their grammars fire (presentation and labels are
   unaffected by C3).
5. **Kind scope.** `kind === "document"` tasks NEVER receive a C3 record — their state authority is
   the mission lane-event log (023 C6, "SOLE status authority"); status-line text inside those
   documents stays mirrored content (FR-018).
6. **Framework scope (Amendment 4 — adapter consistency, FR-024).** The recognizer runs on EVERY
   task produced by ANY supported adapter (`FrameworkId` = bmad, spec-kit, open-spec, kiro,
   spec-superpower, spec-kitty, generic) over the task's FINAL parsed spans (post-extraction,
   post-folding) — adapters supply extraction grammar only and never recognize, classify, or
   resolve status (research R13). Equivalent status-line content under any adapter profile yields
   byte-identical `statusValue`/`statusDefaultClass` records; structural-container adapters
   (kiro/open-spec `structuralHeadings`) treat container headings as ordinary heading tasks for
   status purposes. The recognition logic is single-sourced in this module — no adapter-local
   variant may exist.
7. **Precedence (total order):** C3 status (recognized via config vocab → default vocab) >
   C1 marker > C2 criteria > own checkbox is orthogonal (see C5) > default class `backlog`. Among
   content signals marker beats criteria when both fire (deterministic).

## C4 — Field shape, configuration seam, and non-regression

1. Additive `Task` fields (A-034-0, data-model.md §2):
   - `completionSignal?: "marker" | "criteria"` — content signal, heading kind only;
   - `statusValue?: string` — normalized status-line value; present iff C3.1 fired (heading or
     checklist kind);
   - `statusDefaultClass?: StatusClass` — present iff `statusValue` is present AND a C3.3 default
     word matched.
   There is deliberately **no** `unrecognizedStatusLine` Task fact: final recognition needs the
   team's configured vocabulary, so the unrecognized determination (and its `status-line-unrecognized`
   label) is an ENGINE decision over the recorded fields (state-ops C4.4). All fields absent ⇒
   every pre-034 reader sees identical bytes/behavior (SC-005 fleet guard: no status line ⇒ today's
   behavior).
2. The fields are EXCLUDED from `taskStableSeed` (mutable content — constitution II); re-running
   discovery/parse after apply (folded lines, marker bytes, and status lines untouched) re-derives
   identical field values (round-trip, constitution IV).
3. Parsing NEVER reads status-mapping configuration (purity + framework neutrality: the same parse
   serves every team). The engine resolves targets ONLY through
   `resolveCompletionTarget(task, teamStatusMapping)` (contracts/derived-completion-state-ops.md C1);
   no surface may read `statusValue`/`statusDefaultClass`/`completionSignal` directly
   (one-engine, Principle V).
4. **Configuration shape** (per team, deep-merged over platform defaults — FR-019/FR-020):
   `statusMapping.states: Partial<Record<StatusClass, string>>` (class → workflow-state NAME;
   defaults: `done`/`todo`/`backlog`/`started` aligned to the existing `workflowStates` identities,
   `review` → "In Review", `canceled` → "Canceled") and
   `statusMapping.words: Record<normalizedValue, StatusClass | stateName>` (extra/override vocabulary;
   an entry whose value is a class key routes through that class's state, an entry naming a state
   directly targets it; a user entry SHADOWS the default wordlist for the same normalized value).
   Exact schema/validation keys are fixed in plan/research (R12).

## C5 — Authority matrix (per task kind)

| `Task.kind` | Status authority (highest first) | Additive fields possible |
|---|---|---|
| `checklist` | C3 status line (config vocab → default vocab → unresolved ⇒ fall through) → own checkbox (`checked` ⇒ done/backlog) | `statusValue`, `statusDefaultClass` |
| `heading` | C3 status line → C1 marker → C2 criteria → default class `backlog` | all three |
| `document` | mission lane-event log (023 C6) — unchanged | none |

The matrix applies identically under EVERY supported adapter (C3.6 / FR-024): adapter identity
never changes an authority row, the recognizer, or the resolver.

## Verification hooks

- Unit (parsing): marker grammar table (fires / every C1.2 non-firing form / checklist + document
  inertness); criteria conjunction (all-checked fires, one-unchecked silent, empty silent, fence
  decoys ignored, `maxTaskIssueDepth: 2` re-attribution, folded subtree under surviving child,
  structural-container non-completion); **status-line grammar table (C3.1 forms: bullet, bold-label,
  bold-colon variants, case-insensitivity, mid-sentence rejection, fence exclusion, first-line-wins,
  child-region exclusion); normalization table (emoji/emphasis/punctuation/case folding of the value);
  default-class classification table (every C3.3 word of all six classes, emoji-only `✅`, `Done ✅`,
  `In Progress` with emoji, `Blocked`, `Pending`, `Cancelled`, `Failed`, punctuation tails, and a
  value with NO default class); parsing vocabulary-independence (no config input); document-kind
  inertness (C3.5); **framework-scope matrix (C3.6): byte-identical recognizer results for
  equivalent status-line content under all seven `FrameworkId` profiles, structural containers
  included (SC-008)**.
- Unit (engine): vocabulary resolution (default hit / config word shadowing default / config word to
  class / config word to bare state name / miss in both ⇒ unrecognized); class→state resolution
  (defaults, per-team overrides, partial config keeps defaults).
- Property: `parse → render(parse) → parse` reproduces the additive fields, `title`, and the full
  file bytes for every fixture containing markers/folded criteria/status lines (round-trip, C4.2).
- Integration (fake port): the spec-kit legacy fixture of data-model.md §7 creates its issue in the
  configured done state with zero checkpoint prehistory; status-line fixtures drive US1 scenarios
  7–12 and US4 scenarios 1–10 (spec).
