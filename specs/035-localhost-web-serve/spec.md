# Feature Specification: Localhost Web Links and One-Command Local History Server

**Feature Branch**: `035-localhost-web-serve`

**Created**: 2026-12-31

**Status**: Draft

**Input**: User description: "currently the web link used in the linear issues points to a dummy domain by default. Instead, i want the links by default to point to localhost, so that they work if the linear user has the web server running on their local machine. I also want to ensure it is trivial to start the web server on the local machine via the command line interface."

## Context

Every synced issue carries web links (the sync-history page addresses) built from a
shared "link base address" configuration value. Today the built-in default is a
reserved placeholder domain that can never serve anything, so links clicked from the
issue tracker are always dead unless the operator manually configures their own host.
The history web component that serves those pages exists only as an embeddable
library — there is no command-line way to run it, so the local-machine scenario
("run the web server on my laptop, click the link, see the history") is impractical.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Sync links resolve on the local machine out of the box (Priority: P1)

A developer syncs their spec tasks to the issue tracker without customizing any
web-related configuration. Later, viewing a synced issue in Linear, they click a
sync-history link and — because they have the tool's web server running on the same
machine — the history page opens in their browser showing the task's sync timeline.
No manual host configuration, no placeholder-domain dead end.

**Why this priority**: This is the user's core request: the shipped default must
point at the operator's own machine so the links are functional in the common
solo/preview workflow instead of pointing at a domain that can never work.

**Independent Test**: With a fresh configuration (no web/link-base overrides), run a
sync against a tracker stand-in and inspect the links written into issue content;
they MUST all carry the local-machine base address. Then, with the web server started
at its defaults, requesting one of those links MUST return that task's history page.

**Acceptance Scenarios**:

1. **Given** a repository whose configuration sets no link base address, **When** a
   sync writes links into tracker content, **Then** every link's base is the
   local-machine address (localhost with the default port), not the placeholder domain.
2. **Given** such a link and the web server running with default settings on the same
   machine, **When** the link is opened in a browser, **Then** the task's sync-history
   page is served.
3. **Given** an operator who DOES override the link base address, **When** a sync
   writes links, **Then** the override wins and the localhost default is not used.

---

### User Story 2 - Start the local web server with one command (Priority: P1)

The same developer wants to serve the history pages on their laptop. They run a
single command-line command in their repository (no arguments required beyond the
usual repository/config conventions other commands already use) and the read-only
history web server starts listening on the local machine at exactly the address the
issue links point to. It prints a clear "serving at <address>" line, runs until
interrupted, and stops cleanly on Ctrl+C.

**Why this priority**: Equally core: without a trivial start path the localhost links
would still be dead for anyone who has not hand-written embedding code. The two
halves of the request only deliver value together.

**Independent Test**: From a clean checkout of a configured repository with the
web-access token available in the environment, invoke the serve command with no
flags and verify the server answers requests for a known task's history page at the
default address; interrupt it and verify it exits promptly and cleanly.

**Acceptance Scenarios**:

1. **Given** a configured repository with the web-access token set, **When** the
   operator runs the serve command with no flags, **Then** the server starts on the
   default local address/port, announces the full base URL for clicking, and serves
   history pages until interrupted.
2. **Given** the web-access token is not set, **When** the operator runs the serve
   command, **Then** startup fails with a message naming the required environment
   variable (name only, never a value) and explaining how to satisfy it, and the
   process exits with a nonzero status.
3. **Given** the default port is already occupied, **When** the operator runs the
   serve command, **Then** startup fails with a clear "port in use" style message
   suggesting how to pick another port, and nothing is served.
4. **Given** the operator passes an explicit port, **When** the server starts,
   **Then** it binds that port, announces the actual base URL, and — because the
   links in issues still carry the default port — also warns that links written under
   the default configuration will not resolve to this instance.
5. **Given** the server is running, **When** the operator presses Ctrl+C, **Then**
   it shuts down cleanly (no stray listener, normal exit).

---

### User Story 3 - Shared/production hosting and upgrades stay first-class (Priority: P2)

A team that runs the history server behind their own hostname keeps working
unchanged: their configured link base override still drives every link, and the serve
command still runs the same read-only component for local use. A team upgrading from
a previous release, whose already-synced issues carry placeholder-domain links, finds
documented guidance for moving to the new default without losing track of existing
synced issues.

**Why this priority**: The default change must not break the override path
(constitution: every default overridable) and must not silently strand installs that
already wrote placeholder-domain links into tracker content.

**Independent Test**: Set a custom link base in the config file and verify syncs and
link rendering use it end-to-end; then follow the published migration guidance on a
repository previously synced with the placeholder default and verify a subsequent
sync does not duplicate issues or lose the durable identity of already-tracked tasks.

**Acceptance Scenarios**:

1. **Given** a config file that sets a custom link base, **When** any surface renders
   links or serves pages, **Then** the custom value is used everywhere and the
   localhost default never appears.
2. **Given** an install that previously synced with the placeholder-domain default,
   **When** the operator upgrades and follows the published migration guidance,
   **Then** re-running a sync does not create duplicate issues for already-tracked
   tasks.
3. **Given** the documentation, **When** an operator looks up the link base setting
   or how to start the web server, **Then** the docs describe the new localhost
   default and the serve command (updated in the same change as the behavior).

---

### Edge Cases

- **Server not running when a link is clicked**: the browser reports a refused
  connection to the local machine. This replaces the current guaranteed-dead
  placeholder domain and is considered acceptable; the limitation is documented.
- **Link clicked from a different machine/person**: a localhost link points at the
  viewer's own machine, not the operator's. Documented limitation; teams needing
  shared access override the link base (User Story 3).
- **Serve port differs from the link base port**: links written under the default
  configuration will not resolve to the running instance; the serve command MUST
  announce the actual base URL and warn about the divergence (scenario US2-4).
- **Port already in use**: clean startup failure with actionable message (US2-3);
  the server never silently picks a different port while the links still point at
  the default one.
- **Missing web-access token**: startup fails naming the required variable NAME
  only, never a value (US2-2) — the read-only private-mode credential posture is
  preserved.
- **Binding a non-loopback interface**: the local-serving posture is loopback-only;
  exposing the server beyond the local machine is out of scope for this feature's
  defaults and command.
- **Upgrade with existing placeholder-domain links**: must not duplicate
  already-tracked issues; migration guidance is part of this feature (US3-2).
- **Custom link base set to a non-localhost host while using the serve command**:
  the command still serves locally, but announces that configured links point
  elsewhere.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The built-in default link base address for all web links written into
  issue-tracker content MUST be the local-machine address (loopback hostname with the
  product's default serve port), replacing the reserved placeholder domain.
- **FR-002**: The new default MUST flow through the existing default/override
  precedence (built-in default → config file → programmatic override) so any
  consumer-set link base value wins over it, unchanged.
- **FR-003**: The command-line interface MUST provide a dedicated serve command that
  starts the read-only sync-history web server, using the same repository-root and
  config-file discovery conventions as the existing commands, with no required
  arguments.
- **FR-004**: The serve command's default bind address and port MUST match the
  default link base address so that default-configuration links resolve with no
  extra setup; the port (and loopback bind host) MUST be overridable via command
  flags.
- **FR-005**: On successful startup the serve command MUST print the full base URL
  where history pages are reachable; if the effective serve address differs from the
  configured link base, it MUST warn that links produced under the current
  configuration will not resolve to this instance.
- **FR-006**: Startup failures — missing web-access token, invalid web settings, port
  in use — MUST produce a concise, actionable message (environment variable NAMES
  only, never values), exit with the CLI's established error status, and serve
  nothing.
- **FR-007**: The serve command MUST run until interrupted and shut down cleanly on
  an interrupt signal (listener released, prompt exit, normal status).
- **FR-008**: The serve command MUST reuse the existing history web component as-is:
  same routes, same private-by-default access control, same read-only posture with
  zero tracker mutations and zero repository writes, and all tracker access through
  the single injectable port (constitution principles I and V — no divergent
  serve path may be implemented).
- **FR-009**: The new default link base value MUST remain benign and generic — zero
  real organization identifiers, tokens, or UUID values — so the distributed-defaults
  release scan continues to pass with it shipped.
- **FR-010**: Documentation MUST be updated in the same change: the configuration
  reference for the link base default, a serve-command usage scenario in the CLI
  documentation and the history-server documentation, and migration guidance for
  installs whose existing issues carry placeholder-domain links (existing synced
  tasks must not be duplicated when moving to the new default).

### Key Entities

- **Link Base Address**: the configuration value (with a built-in default) that all
  web links written into tracker content and all history-page routes are derived
  from; this feature changes only its built-in default, from placeholder domain to
  local-machine address.
- **Local History Serving Settings**: the bind host (loopback-only) and port the
  serve command listens on; default-matched to the link base, flag-overridable.
- **Serve Announcement**: the startup output — the clickable base URL plus, when
  applicable, a link-base divergence warning.
- **Migration Guidance**: documented steps for an install upgrading from
  placeholder-domain links to the new default without stranding existing synced
  issues.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: With a fresh configuration, 100% of web links written into tracker
  content carry the local-machine base address, and with the serve command running
  at its defaults, opening any such link reaches that task's history page.
- **SC-002**: An operator can go from a configured repository to serving history
  pages with exactly one command and zero flags; the server answers its first request
  within 5 seconds of invocation.
- **SC-003**: 100% of serve startup failures (missing token, bad web settings, port
  in use) print a message naming the exact cause and the single corrective step, and
  no partial/broken server is left running.
- **SC-004**: Existing behavior is preserved: any install with a configured link
  base override sees zero change in rendered links, and the new default introduces
  zero tracker mutations or repository writes on any surface.
- **SC-005**: Following the published migration guidance, an upgraded install
  re-syncing after the default change creates no duplicate issues for tasks already
  tracked before the upgrade.

## Assumptions

- "The web link used in the linear issues" means the sync-history page links (the
  attachment/history addresses) derived from the shared link base configuration
  value; today's placeholder default is a reserved domain that can never resolve.
- Default local port: one fixed default port is chosen for both the link base default
  and the serve command's default bind (8790, matching the address already used in
  the history-server usage examples); exact constant is a planning detail as long as
  link base default and serve default match.
- The serve command binds loopback only by default; making the server reachable from
  other machines is out of scope — teams wanting shared access override the link base
  and front the server themselves (the component already supports embedding).
- The private-by-default access model is retained: the serve command requires the
  same web-access token the history component already requires (fail-fast naming the
  variable, never the value).
- The package is pre-1.0 (0.14.x line); changing a shipped default is an acceptable
  behavior change handled through documentation and migration guidance, not a
  removal of the override path.
- Links already written into tracker content keep their placeholder addresses until a
  subsequent sync/apply refreshes what the engine writes; full retroactive rewriting
  of past tracker content beyond normal sync behavior is out of scope.
- The command name itself (e.g., `serve`) and flag spellings are planning choices;
  this spec constrains behavior, not naming.
- Dependency: the existing history web component and the existing config-merge
  precedence; no new external services are required.
