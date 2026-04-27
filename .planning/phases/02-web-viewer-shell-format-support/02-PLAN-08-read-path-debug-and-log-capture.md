---
id: 02-08
title: Read-path diagnostic + Ctrl+Shift+L log capture — third smoke-pass addendum
phase: 02
plan: 08
type: execute
wave: 7
depends_on: [02-07]
autonomous: true
files_modified:
  - apps/web/src/lib/walkthroughs.ts
  - apps/web/src/components/dev/dev-logger.tsx
  - apps/web/src/app/api/dev/save-logs/route.ts
  - apps/web/scripts/dev-with-tee.mjs
  - apps/web/src/app/layout.tsx
  - apps/web/package.json
  - .gitignore
requirements: []
must_haves:
  truths:
    - "getWalkthroughDetails captures and surfaces every parallel-query error (floors / shares / nodes / mediaAssets / notes / audioRecordings) via tagged console.error so RLS or join-resolution failures stop disappearing into a silent empty-state."
    - "A dev-only diagnostic log at the end of getWalkthroughDetails prints walkthroughId + per-table counts + per-query errors so the next manual smoke pass shows the exact reason the viewer renders empty."
    - "Ctrl+Shift+L in the browser captures the in-memory console-buffer + network-buffer + the running dev-server terminal log into three timestamped files under <repoRoot>/Logs/."
    - "The dev script tees Next 16's stdout/stderr to <repoRoot>/Logs/dev-server.log so the Ctrl+Shift+L API route has terminal output to copy."
    - "All client-side patching (console / fetch / XHR / keydown listener) runs inside useEffect — never at module top-level — so SSR and React 19 hydration are unaffected."
  artifacts:
    - path: ".planning/phases/02-web-viewer-shell-format-support/02-08-SUMMARY.md"
      provides: "FIX 1 diagnostic patch citations + FIX 2 log-capture flow + one-paragraph user instruction for the next test."
      contains: "## Issues fixed"
user_setup: []
---

<objective>
Two scoped pieces of work after Plan 02-07 shipped its diagnostic instrumentation but the user's third smoke pass still landed on an empty viewer despite a fully successful upload chain (HAR + terminal logs prove it):

1. **Surface the silent read error in `getWalkthroughDetails`.** The Promise.all block at lines 111–154 destructures `{ data: floors }` (and five sibling queries) WITHOUT capturing `error`. If RLS denies the SELECT, or the embedded `floor_assets(...)` relationship can't be auto-resolved, `floors` becomes `null`, the function coerces to `[]`, and the viewer renders the "This walkthrough is empty" state — with zero clue why. Capture every error, console.error each one with a tag, and add a structured dev-only diagnostic log at the bottom of the function so the next test print-points the actual cause.

2. **Add Ctrl+Shift+L log capture.** A browser-side keyboard shortcut that POSTs the patched-console buffer + patched-fetch/XHR network buffer to a dev-only API route, which writes three timestamped files (console JSON, network JSON, terminal log copy) into `<repoRoot>/Logs/`. The terminal log requires teeing `next dev` stdout/stderr into `<repoRoot>/Logs/dev-server.log` via a small Node wrapper script.

Output: per-fix atomic commits + a 02-08-SUMMARY.md with file:line citations, the user instruction for the next test, and a recommended next test.
</objective>

<context>
@apps/web/src/lib/walkthroughs.ts
@apps/web/src/app/layout.tsx
@apps/web/src/app/actions.ts
@apps/web/package.json
@supabase/migrations/20260425153252_phase1_capture_schema.sql
@.planning/phases/02-web-viewer-shell-format-support/02-PLAN-07-hydration-and-upload-fixes.md
@.planning/phases/02-web-viewer-shell-format-support/02-07-SUMMARY.md
</context>

<tasks>

<task type="auto">
  <name>Task 1: Surface read-path errors in getWalkthroughDetails + audit floors join</name>
  <files>
    - apps/web/src/lib/walkthroughs.ts
  </files>
  <action>
    - Refactor the Promise.all block in `getWalkthroughDetails` so each parallel query captures BOTH `data` AND `error` (rename: floorsErr / sharesErr / nodesErr / mediaErr / notesErr / audioErr).
    - For every non-null error, `console.error("[getWalkthroughDetails:<table>]", { walkthroughId, message, code, details, hint })` so RLS denials and join-resolution failures stop disappearing.
    - Audit the floors `select(...)` string. The current inline relationship `floor_assets(id,kind,...)` relies on Supabase auto-detecting the FK. The Phase 1 schema names that FK `floor_assets_floor_id_fkey` (line 89 of `20260425153252_phase1_capture_schema.sql`). If the per-query error log fingers an "embedded resource" / "ambiguous relationship" message, switch the syntax to the explicit form `floor_assets!floor_assets_floor_id_fkey(id,kind,format,storage_path,original_filename,width,height)`. For this plan, leave the implicit form in place but add a single-line code comment pointing at the explicit-FK fallback so the user's next-test screenshot pinpoints whether to switch.
    - Verify RLS — the Phase 1 schema policy `floors_owner_all` (line 443–446) is `using (owner_id = auth.uid()) with check (owner_id = auth.uid())`, which permits owner SELECT. No RLS gap. (Migrations 20260425162708 and 20260425162838 only touch `walkthroughs_shared_select` and `walkthrough_shares_invitee_select` — the owner policy on `floors` is unchanged.) Document this audit in a code comment so the next read-path debug session doesn't re-walk it.
    - Add a dev-only diagnostic log at the bottom of the function, gated on `process.env.NODE_ENV !== "production"`:

      ```ts
      console.log("[getWalkthroughDetails] result", {
        walkthroughId,
        floorsCount: ((floors as FloorRecord[] | null) ?? []).length,
        floorAssetsTotal: ((floors as FloorRecord[] | null) ?? [])
          .reduce((n, f) => n + (f.floor_assets?.length ?? 0), 0),
        nodesCount: ((nodes as NodeRecord[] | null) ?? []).length,
        errors: { floorsErr, sharesErr, nodesErr, mediaErr, notesErr, audioErr },
      });
      ```
  </action>
  <verification>
    - `npm --workspace=@walkthrough/web run typecheck && lint && build`
    - `cd apps/web && npx vitest run` — no regressions (existing viewer/walkthrough lib tests still pass).
    - `grep -n '\[getWalkthroughDetails:' apps/web/src/lib/walkthroughs.ts` shows six tagged console.error sites (one per parallel query).
    - `grep -n '\[getWalkthroughDetails\] result' apps/web/src/lib/walkthroughs.ts` shows the structured diagnostic log gated on NODE_ENV.
  </verification>
  <commit>fix(02-08): surface getWalkthroughDetails query errors + audit floors join</commit>
</task>

<task type="auto">
  <name>Task 2: Ctrl+Shift+L browser+terminal log capture (DevLogger + API route + tee'd dev script)</name>
  <files>
    - apps/web/src/components/dev/dev-logger.tsx
    - apps/web/src/app/api/dev/save-logs/route.ts
    - apps/web/scripts/dev-with-tee.mjs
    - apps/web/src/app/layout.tsx
    - apps/web/package.json
    - .gitignore
  </files>
  <action>
    Build four wired-up pieces. Documentation reminder per AGENTS.md: this is NOT the Next.js you know — read `node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/route.md` before writing the route handler if the conventions look unfamiliar. React 19 hydration: all `console`/`fetch`/`XMLHttpRequest`/`window`-keyed listeners MUST be patched inside `useEffect`, never at module top-level (same hydration class as Plan 02-07 FIX 1).

    **A. `apps/web/src/components/dev/dev-logger.tsx` (NEW client component, `'use client'`):**
    - Component renders `null` (or a hidden marker div with `data-testid="dev-logger-toast"` for future tests).
    - Inside `useEffect(() => { ... }, [])`:
      - Allocate two ring buffers in refs: `consoleBuf` (max 500 entries) and `networkBuf` (max 200 entries). Each entry has `{ ts, level, args }` (console) or `{ ts, method, url, status, duration_ms, statusText }` (network).
      - Save the original `console.log/info/warn/error`. Reassign to wrappers that push `{ ts: new Date().toISOString(), level, args: args.map(safeStringify) }` to `consoleBuf` (drop oldest when full) and then call the original method.
      - Save `window.fetch`. Reassign to a wrapper that records `{ ts, method, url }` at start, awaits the response, records `{ status, statusText, duration_ms }`, pushes the merged entry, returns the response. On throw, record `{ status: 0, statusText: error message }`.
      - Save `XMLHttpRequest.prototype.send`. Wrap so each XHR pushes a network entry on `loadend` with the same shape (use `addEventListener` so we don't blow away user listeners). Capture method+url from the `open()` patch as well.
      - Add a single `keydown` listener on `window`: if `e.ctrlKey && e.shiftKey && e.key.toLowerCase() === "l"`, prevent default, build the payload, POST to `/api/dev/save-logs` with JSON body `{ console: consoleBuf.current, network: networkBuf.current, userAgent: navigator.userAgent, href: location.href, capturedAt: new Date().toISOString() }`. On 200 response, render a non-intrusive toast div (absolute-positioned bottom-right, auto-dismiss 2.5s, z-index high, `data-testid="dev-logger-toast"`). On non-2xx, `console.error("[DevLogger] save failed", { status, body })`.
      - Cleanup function (returned from useEffect) restores original `console.*`, `window.fetch`, `XMLHttpRequest.prototype.send`, removes the keydown listener.
    - `safeStringify(v)`: tries `JSON.stringify(v, replacer)` with a circular-ref replacer; on throw, falls back to `String(v)`.
    - No external deps. The toast is a plain JSX div with inline styles or Tailwind classes already in the project.

    **B. `apps/web/src/app/api/dev/save-logs/route.ts` (NEW route handler):**
    - `import { NextRequest } from "next/server";` `import fs from "node:fs/promises";` `import path from "node:path";` `import process from "node:process";`
    - `export async function POST(req: NextRequest)`:
      - If `process.env.NODE_ENV === "production"`, return `new Response("disabled in production", { status: 403 })`.
      - Parse JSON body. Reject malformed with 400.
      - Compute `repoRoot`: walk up from `process.cwd()` until `package.json` exists with `"name": "walkthrough"` AND a `"workspaces"` array. Fallback: `path.resolve(process.cwd(), "../..")` (apps/web is two levels deep).
      - Compute `timestamp = new Date().toISOString().replace(/[:.]/g, "-").replace(/Z$/, "")` → e.g. `2026-04-27T15-22-09-417`. Trim to `YYYY-MM-DDTHH-mm-ss` precision is fine; keep the millis suffix to avoid collisions on rapid re-presses.
      - `const logsDir = path.join(repoRoot, "Logs"); await fs.mkdir(logsDir, { recursive: true });`
      - Write `<timestamp>-console.json` (pretty-print, 2 spaces).
      - Write `<timestamp>-network.json` (pretty-print, 2 spaces).
      - Read `<repoRoot>/Logs/dev-server.log` (best-effort). On ENOENT, write the placeholder `(dev-server.log not found — start dev with the new tee'd script: npm --workspace=@walkthrough/web run dev)`. Otherwise copy the contents to `<timestamp>-terminal.log`.
      - Return `Response.json({ ok: true, files: ["<timestamp>-console.json", "<timestamp>-network.json", "<timestamp>-terminal.log"], dir: logsDir })`.
    - On any throw, return `Response.json({ ok: false, error: String(err) }, { status: 500 })`.

    **C. `apps/web/scripts/dev-with-tee.mjs` (NEW):**
    - `import { spawn } from "node:child_process";` `import fs from "node:fs";` `import path from "node:path";` `import process from "node:process";` `import { fileURLToPath } from "node:url";`
    - Compute `repoRoot` the same way the route does (walk up from `__dirname` looking for `name: "walkthrough"` + workspaces).
    - `const logsDir = path.join(repoRoot, "Logs"); fs.mkdirSync(logsDir, { recursive: true });`
    - Open `<logsDir>/dev-server.log` with `fs.createWriteStream(file, { flags: "w" })` (truncate fresh on each run).
    - Spawn `next dev` via `spawn(process.execPath, [require.resolve via `node ./node_modules/next/dist/bin/next` won't work in ESM; instead use `spawn("npx", ["next", "dev"], { stdio: ["inherit","pipe","pipe"], shell: process.platform === "win32" })` so Windows finds `next.cmd`].
    - Pipe child.stdout to BOTH process.stdout AND the write stream. Same for child.stderr → process.stderr + write stream.
    - Forward SIGINT/SIGTERM to child (`process.on("SIGINT", () => child.kill("SIGINT"));` etc).
    - On child `exit(code)`, end the stream and `process.exit(code ?? 0)`.

    **D. Wire-up:**
    - `apps/web/src/app/layout.tsx`:
      - Import `DevLogger` from `@/components/dev/dev-logger`.
      - Inside `<body>`, after the conditional shell rendering, render `{process.env.NODE_ENV !== "production" ? <DevLogger /> : null}`.
    - `apps/web/package.json`:
      - Change `"dev": "next dev"` → `"dev": "node ./scripts/dev-with-tee.mjs"`.
    - `.gitignore`:
      - Append a section `# Local diagnostic dumps from Ctrl+Shift+L (Plan 02-08)\n/Logs/` so dumped artifacts never touch git history. (Note: `*.log` is already ignored; this catches the JSON dumps too.)
  </action>
  <verification>
    - `npm --workspace=@walkthrough/web run typecheck && lint && build` all green.
    - `grep -n '"use client"' apps/web/src/components/dev/dev-logger.tsx` is line 1.
    - `grep -n 'useEffect' apps/web/src/components/dev/dev-logger.tsx` shows the patching lives inside the effect (no top-level `console.log =` etc).
    - `grep -n 'NODE_ENV' apps/web/src/app/api/dev/save-logs/route.ts` shows the production gate.
    - `grep -n 'NODE_ENV' apps/web/src/app/layout.tsx` shows the conditional `<DevLogger />` mount.
    - `cat apps/web/package.json` shows `"dev": "node ./scripts/dev-with-tee.mjs"`.
    - `grep -n '/Logs/' .gitignore` matches.
    - `cd apps/web && npx vitest run` — no regressions.
    - Plan 05 REQUIRED_MARKERS still all 24 present (a fresh `grep -n 'data-testid="..."' apps/web/src -r` per marker still hits).
  </verification>
  <commit>feat(02-08): Ctrl+Shift+L captures console + network + terminal logs to /Logs</commit>
</task>

<task type="auto">
  <name>Task 3: Write SUMMARY with diagnostic citations + user instruction for the next test</name>
  <files>.planning/phases/02-web-viewer-shell-format-support/02-08-SUMMARY.md</files>
  <action>
    - FIX 1 — diagnostic patch in `getWalkthroughDetails` with file:line citations (the six tagged console.error sites + the structured result log).
    - FIX 2 — Ctrl+Shift+L flow with one-paragraph user instructions: "Run `npm run dev` (now teed). Drop the failing PDF. Hit Ctrl+Shift+L. Three files land in `<repoRoot>/Logs/`. Share the latest 3."
    - "Recommended next test" block: drop `Collier NYC - 120 East 23rd Street.pdf`, hit Ctrl+Shift+L immediately after the empty-state renders, share the three latest files; the `[getWalkthroughDetails:floors]` console.error block in `*-console.json` (and the `[getWalkthroughDetails] result` final log) prints the exact failure code/message.
  </action>
  <verification>
    - SUMMARY.md committed; Plan 05 REQUIRED_MARKERS list still intact.
    - VERIFICATION.md untouched.
  </verification>
  <commit>docs(02-08): plan summary</commit>
</task>

</tasks>

<success_criteria>
- typecheck + lint + build + test all exit 0 after the last code commit.
- Plan 05 REQUIRED_MARKERS list still passes (24/24).
- 02-08-SUMMARY.md committed under .planning/phases/02-web-viewer-shell-format-support/.
- 02-VERIFICATION.md is NOT touched (user owns that file during the manual smoke pass).
- Phase 1 leftovers in the working tree are NOT touched.
</success_criteria>
