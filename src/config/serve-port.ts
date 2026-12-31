/**
 * Feature 035 (contracts/default-link-base.md §1) — the single shared local-serving
 * port constant. `DEFAULT_SERVE_PORT` feeds BOTH sides of the default match-by-
 * construction guarantee: the built-in `attachmentBaseHost` default string
 * (`http://localhost:<port>`, composed in `defaults.ts`) and the `serve` command's
 * default bind port (`src/cli/commands/serve.ts`). A contract test fails if the two
 * ever diverge. Lives outside the frozen 002 module set on purpose; the value is
 * benign and generic (zero organization literals — release-scan safe).
 */

export const DEFAULT_SERVE_PORT = 8790;
