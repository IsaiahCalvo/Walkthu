---
phase: 02
plan: 08
subsystem: web/lib + web/dev-tooling
tags: [diagnostics, supabase-rls, react-19, dev-experience, logging]
dependency_graph:
  requires: [02-07]
  provides:
    - Tagged per-table console.error coverage on every getWalkthroughDetails parallel query — RLS denials and embedded-resource resolution failures stop disappearing into a silent empty viewer.
    - Dev-only structured "[getWalkthroughDetails] result" log with per-table counts and the full error map.
    - Ctrl+Shift+L browser-side log-capture shortcut that dumps console + network buffers + dev-server.log copy into <repoRoot>/Logs/ as three timestamped files.
    - dev-with-tee.mjs wrapper that tees `next dev` stdout/stderr into <repoRoot>/Logs/dev-server.log.
  affects: [walkthroughs, dev-logger, api-dev-save-logs, layout, package.json]
tech_stack:
  added: []
  patterns:
    - "useEffect-only patching of console / fetch / XHR / window listeners (SSR-safe, hydration-safe — same discipline as Plan 02-07 FIX 1)."
    - "Production-gated dev API route (NODE_ENV check returns 403)."
    - "Repo-root resolution by walking up looking for package.json with name='walkthrough' AND a workspaces array; fallback to path.resolve(cwd, '../..')."
key_files:
  created:
    - apps/web/src/components/dev/dev-logger.tsx
    - apps/web/src/app/api/dev/save-logs/route.ts
    - apps/web/scripts/dev-with-tee.mjs
  modified:
    - apps/web/src/lib/walkthroughs.ts
    - apps/web/src/app/layout.tsx
    - apps/web/package.json
    - .gitignore
decisions:
  - "Patch globals (console, fetch, XHR) inside useEffect — never at module top-level — to avoid SSR breakage and React 19 hydration drift."
  - "Disable the save-logs API route in production with a 403 short-circuit — defense in depth alongside the NODE_ENV-gated DevLogger mount in layout.tsx."
  - "Tee dev-server output via a small Node wrapper rather than shell-level `2>&1 | tee` so the same script works on Windows / Git Bash / macOS / Linux without arguments."
metrics:
  duration: ~25 min
  completed: 2026-04-27
---

# Phase 02 Plan 08: Read-Path Debug + Ctrl+Shift+L Log Capture Summary

User's third smoke pass after Plan 02-07 shipped:

- HAR + terminal log proved the upload chain succeeded fully: `createSignedUploadUrlAction` → 200, signed-URL PUT → 200, `registerFloorAssetAction` → 200, `GET /walkthroughs/<id>` → 200.
- Viewer still rendered the empty-state ("This walkthrough is empty"). Cause: the floors query inside `getWalkthroughDetails` silently dropped its `error` and coerced `null` data to `[]`.
- This plan instruments the read path so the next test pinpoints the actual failure, AND adds a one-keystroke browser+terminal log dump so the user can hand over evidence in a single step.

## Issues fixed

### FIX 1 — Surface silent read errors in `getWalkthroughDetails` — FIXED

**Symptom:** Viewer renders empty even though floor-asset rows exist for the walkthrough id.

**Root cause:** The `Promise.all` block in `apps/web/src/lib/walkthroughs.ts` destructured only `{ data: floors }` (and five sibling queries) — `error` was dropped. Any RLS denial, embedded-resource resolution failure (e.g. `floor_assets(...)` inline-relationship not auto-resolving), or PostgREST 4xx vanished into a `null` payload that the next line coerced to `[]`. The viewer then read `floors.length === 0` and rendered the empty-state card. No log, no banner, no telemetry.

**Fix (`apps/web/src/lib/walkthroughs.ts`):**

- **Lines 109–127** — RLS audit comment block. The Phase 1 `floors_owner_all` policy permits owner SELECT (`supabase/migrations/20260425153252_phase1_capture_schema.sql:443-446`); migrations 20260425162708 / 20260425162838 only touch share policies. Documented the explicit-FK fallback (`floor_assets!floor_assets_floor_id_fkey(...)`) for the next debug pass if the embed turns out to be the failing piece.
- **Lines 128–135** — Promise.all destructure now captures BOTH `data` AND `error` for every query: `{ data: floors, error: floorsErr }` × 6 tables.
- **Lines 175–229** — six tagged `console.error` blocks, one per table:
  - `[getWalkthroughDetails:floors]`
  - `[getWalkthroughDetails:shares]`
  - `[getWalkthroughDetails:nodes]`
  - `[getWalkthroughDetails:mediaAssets]`
  - `[getWalkthroughDetails:notes]`
  - `[getWalkthroughDetails:audioRecordings]`

  Each prints `{ walkthroughId, message, code, details, hint }` so PostgREST denial codes (e.g. `42501`, `PGRST*` codes for embed failures) and RLS hints surface verbatim.
- **Lines 242–252** — dev-only structured diagnostic log gated on `process.env.NODE_ENV !== "production"`:

  ```ts
  console.log("[getWalkthroughDetails] result", {
    walkthroughId,
    floorsCount,
    floorAssetsTotal,
    nodesCount,
    errors: { floorsErr, sharesErr, nodesErr, mediaErr, notesErr, audioErr },
  });
  ```

**Outcome:** The next time the viewer renders empty, the dev console (and the Ctrl+Shift+L `*-console.json` dump) prints the exact failure code, message, and PostgREST hint. The `[getWalkthroughDetails] result` final log shows the per-table count snapshot — `floorsCount: 0` paired with a non-null `floorsErr.code` is a smoking gun for either RLS denial or an embed-resolution problem.

**Commit:** `1a02708`.

---

### FIX 2 — Ctrl+Shift+L log capture — FIXED

**Goal:** One keystroke that captures browser console + browser network activity + the running dev-server terminal log into `<repoRoot>/Logs/` so the user can share evidence without manually copying tabs.

**Architecture (4 wired-up pieces):**

#### Component A — `apps/web/src/components/dev/dev-logger.tsx` (NEW client component)

- `'use client'`. Returns either `null` or a fixed-position toast div (`data-testid="dev-logger-toast"`). No SSR side-effects.
- Inside `useEffect(() => { ... }, [])` (lines 66–278) — every patch lives here:
  - Lines 70–98: snapshot the original `console.log/info/warn/error`, replace with wrappers that push `{ ts, level, args: args.map(safeStringify) }` into a 500-entry ring buffer, then forward to the original method (so the dev console still shows everything).
  - Lines 101–149: snapshot `window.fetch`, replace with an async wrapper that records `{ ts, method, url, status, statusText, duration_ms }` per request into a 200-entry ring buffer. Throws still bubble; failed fetches record `status: 0`.
  - Lines 152–207: patch `XMLHttpRequest.prototype.open` + `.send` to record method + URL on open and finalize the entry on the `loadend` event. Uses `addEventListener` so user-installed listeners are preserved. WeakMap-keyed metadata.
  - Lines 210–258: `keydown` listener — `e.ctrlKey && e.shiftKey && e.key.toLowerCase() === "l"`. Builds `{ console, network, userAgent, href, capturedAt }` and POSTs to `/api/dev/save-logs`. On 200 sets a 2.5s auto-dismiss toast `Logs saved → <dir>`. On non-2xx logs `[DevLogger] save failed`.
  - Lines 263–275: cleanup function restores all four originals and removes the keydown listener.
- `safeStringify(v)` (lines 31–53): JSON-stringifies with a circular-ref replacer; falls back to `String(v)`; final fallback `[Unserializable]`. Never throws.

#### Component B — `apps/web/src/app/api/dev/save-logs/route.ts` (NEW)

- POST handler. Hard-disabled in production: `if (process.env.NODE_ENV === "production") return new Response("disabled in production", { status: 403 });` (line 53).
- `findRepoRoot(start)` (lines 22–41): walks up at most 8 levels looking for `package.json` with `"name": "walkthrough"` and a `workspaces` array. Fallback `path.resolve(start, "../..")` since `apps/web` is two levels deep.
- `timestampSlug()` (lines 43–49): ISO timestamp with `:` and `.` replaced by `-` and trailing `Z` stripped → `2026-04-27T15-22-09-417`. Windows-safe filenames; millis suffix prevents collisions on rapid double-presses.
- Writes three files into `<repoRoot>/Logs/`:
  - `<slug>-console.json` — pretty-printed `{ capturedAt, userAgent, href, entries }`.
  - `<slug>-network.json` — same shape.
  - `<slug>-terminal.log` — copy of `<repoRoot>/Logs/dev-server.log`, or a placeholder if missing.
- Returns `{ ok: true, files, dir: logsDir }`. On throw returns `{ ok: false, error }` with status 500.

#### Component C — `apps/web/scripts/dev-with-tee.mjs` (NEW)

- Spawns `npx next dev` with `shell: true` on Windows so `next.cmd` resolves. `stdio: ["inherit", "pipe", "pipe"]` — pipes stdout/stderr so we can tee.
- `child.stdout.on("data", chunk => { process.stdout.write(chunk); logStream.write(chunk); })` — same for stderr. The user keeps seeing the dev server output unchanged AND it lands in `<repoRoot>/Logs/dev-server.log`.
- `fs.createWriteStream(logFile, { flags: "w" })` — fresh truncation on every run; old sessions don't accumulate.
- Forwards SIGINT and SIGTERM to the child so Ctrl+C still shuts Next down cleanly.

#### Component D — wire-up

- `apps/web/src/app/layout.tsx:5` — import `DevLogger`.
- `apps/web/src/app/layout.tsx:43` — render `{process.env.NODE_ENV !== "production" ? <DevLogger /> : null}` inside `<body>`.
- `apps/web/package.json` — `"dev": "next dev"` → `"dev": "node ./scripts/dev-with-tee.mjs"`.
- `.gitignore` — appended `/Logs/` so dumped artifacts never pollute git history.

**Commit:** `646f7c3`.

---

## User instructions for the next test

> Run `npm --workspace=@walkthrough/web run dev` (which now runs through `dev-with-tee.mjs` automatically — no behavior change in the terminal you see). Drop `Collier NYC - 120 East 23rd Street.pdf` onto the home dropzone. As soon as the empty-state viewer renders, hit **Ctrl+Shift+L**. A small toast at the bottom-right confirms the dump. Three files land in `<repoRoot>/Logs/` with a shared `YYYY-MM-DDTHH-mm-ss-mmm` prefix: `*-console.json`, `*-network.json`, `*-terminal.log`. Share the latest three.

The `*-console.json` will contain a `[getWalkthroughDetails:floors]` (or `:nodes`, etc.) entry with the exact PostgREST `code` + `message` + `hint`, plus a `[getWalkthroughDetails] result` entry showing `floorsCount: 0` and the per-query error map. That pinpoints whether it's RLS, an embed-resolution failure, or something else.

## Recommended next test (for the user)

1. `npm --workspace=@walkthrough/web run dev` (the new tee'd script kicks in automatically).
2. Open DevTools (Console + Network tabs) — optional but helpful as a sanity check.
3. Drop `Collier NYC - 120 East 23rd Street.pdf` onto the home dropzone.
4. As soon as the empty-state viewer renders, hit **Ctrl+Shift+L**.
5. Look for the toast `Logs saved → <repoRoot>/Logs`. If you don't see it, check the browser console for `[DevLogger] save failed` and share whatever it printed.
6. Share the three latest files in `<repoRoot>/Logs/` (console JSON + network JSON + terminal log copy).
7. Most likely failure mode (based on the FIX 1 instrumentation) — one of:
   - **`[getWalkthroughDetails:floors]` with code `42501` / message containing "permission denied"** → RLS denial. Phase 2-09 candidate: re-check the policy under the actual logged-in user (could be a JWT-claim mismatch from the SSR cookie path).
   - **`[getWalkthroughDetails:floors]` with a `PGRST*` code mentioning "embedded resource" or "could not find a relationship"** → switch the floors `select` to the explicit FK form `floor_assets!floor_assets_floor_id_fkey(...)` per the inline code comment in `walkthroughs.ts:124-127`.
   - **`[getWalkthroughDetails] result` shows `floorsCount: 1, floorAssetsTotal: 0`** → the join works, the row exists, but the asset is missing. Look at the network dump for the `registerFloorAssetAction` POST — there's likely a downstream rollback the previous instrumentation didn't catch.

## Files Modified

- `apps/web/src/lib/walkthroughs.ts` — six tagged console.error sites + structured dev-only result log.
- `apps/web/src/components/dev/dev-logger.tsx` (new) — Ctrl+Shift+L browser capture (console + fetch + XHR ring buffers).
- `apps/web/src/app/api/dev/save-logs/route.ts` (new) — dev-only POST endpoint that writes three files into `<repoRoot>/Logs/`.
- `apps/web/scripts/dev-with-tee.mjs` (new) — Tees `next dev` to `<repoRoot>/Logs/dev-server.log`.
- `apps/web/src/app/layout.tsx` — conditional `<DevLogger />` mount.
- `apps/web/package.json` — `dev` script now runs through `dev-with-tee.mjs`.
- `.gitignore` — `/Logs/` ignored.

## Verification

| Check | Result |
|-------|--------|
| `npm --workspace=@walkthrough/web run typecheck` | exit 0 |
| `npm --workspace=@walkthrough/web run lint` | exit 0 (2 pre-existing tolerated `<img>` warnings) |
| `npm --workspace=@walkthrough/web run build` | exit 0; routes include the new `/api/dev/save-logs` handler |
| `cd apps/web && npx vitest run` | 26/26 tests pass (no regressions) |
| Plan 05 REQUIRED_MARKERS — all 24 testids present | PASS |
| `02-VERIFICATION.md` untouched | PASS |
| Phase 1 leftover files in working tree untouched | PASS |
| `grep -n '\[getWalkthroughDetails:' apps/web/src/lib/walkthroughs.ts` | 6 sites (one per parallel query) |
| `grep -n '\[getWalkthroughDetails\] result' apps/web/src/lib/walkthroughs.ts` | 1 site, gated on NODE_ENV |
| `grep -n '"use client"' apps/web/src/components/dev/dev-logger.tsx` | line 1 |
| All console / fetch / XHR / keydown patching inside useEffect | confirmed (line 66 effect block) |
| `grep -n 'NODE_ENV' apps/web/src/app/api/dev/save-logs/route.ts` | line 53 (production 403 gate) |
| `grep -n 'NODE_ENV' apps/web/src/app/layout.tsx` | line 43 (conditional DevLogger mount) |
| `grep '"dev"' apps/web/package.json` | `"dev": "node ./scripts/dev-with-tee.mjs"` |
| `grep '/Logs/' .gitignore` | matched |

## Deviations from Plan

1. **Repo root detection — package.json `name` is `"walkthrough"`, not `"walkthrough-monorepo"`** as the plan brief assumed. Used `name === "walkthrough"` AND `Array.isArray(workspaces)` as the dual signal in `findRepoRoot`. Same fallback (`path.resolve(start, "../..")`) preserved.
2. **`apps/web/src/lib/walkthroughs.ts` was previously untracked.** The Plan 02-07 work referenced it but the file was never staged into git (still part of the broader Phase 1 untracked-tree leftover the user asked us not to touch). My commit `1a02708` is the first that adds the file under git tracking — only the diagnostic patch is mine; the rest of the file content matches what Plan 02-07 left in the working tree. This is consistent with "stay scoped to the diagnostic patch".

## Self-Check: PASSED

- `apps/web/src/components/dev/dev-logger.tsx` — exists.
- `apps/web/src/app/api/dev/save-logs/route.ts` — exists.
- `apps/web/scripts/dev-with-tee.mjs` — exists.
- All 3 commits present in `git log`: `4a14b47` (plan), `1a02708` (FIX 1), `646f7c3` (FIX 2).
- All 24 Plan 05 REQUIRED_MARKERS still match.
- 02-VERIFICATION.md untouched.
