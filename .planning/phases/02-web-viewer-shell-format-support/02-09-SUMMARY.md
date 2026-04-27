---
phase: 02
plan: 09
subsystem: web/lib + web/dev-tooling
tags: [diagnostics, supabase-error-shape, dev-overlay, log-capture]
dependency_graph:
  requires: [02-08]
  provides:
    - Supabase / PostgREST errors render with real fields (message/code/details/hint/name) in the Ctrl+Shift+L console capture instead of an empty `{}`.
    - Floors `select` uses the explicit FK constraint name (`floor_assets!floor_assets_floor_id_fkey`) — eliminates PostgREST embed-resolution ambiguity as a candidate failure mode.
    - DevLogger captures `window.onerror` + `unhandledrejection` events alongside the existing console / fetch / XHR streams — the same structured info Next 16's dev overlay shows is now in the dump.
    - Per-press log subfolders under `Logs/<timestamp>/` (instead of three flat files at the root). Each test run is one self-contained, shareable folder.
  affects: [walkthroughs, dev-logger, api-dev-save-logs]
tech_stack:
  added: []
  patterns:
    - "Explicit field-extraction helper for non-enumerable error objects — standard pattern for Supabase / PostgREST and any class that defines accessors on the prototype."
    - "useEffect-only registration of `window.addEventListener('error', ...)` and `window.addEventListener('unhandledrejection', ...)` mirroring the existing console/fetch/XHR patch discipline (SSR-safe, hydration-safe)."
    - "Per-run subfolder layout (`Logs/<slug>/{console,network,terminal,meta}.{json,log}`) — easier to share than scattered timestamped files."
key_files:
  modified:
    - apps/web/src/lib/walkthroughs.ts
    - apps/web/src/components/dev/dev-logger.tsx
    - apps/web/src/app/api/dev/save-logs/route.ts
decisions:
  - "Pull Supabase error fields explicitly with a tiny `pgrErrorFields` helper rather than reaching for a serializer library — three lines of plain JS, zero deps, exact shape we want."
  - "Switch the floors `select` to the explicit FK constraint name preemptively rather than waiting for the next smoke test to confirm it's the embed-resolution path failing — costs nothing, eliminates one entire class of failure mode."
  - "Per-press subfolder, no rotation. User can `rm -rf Logs/2026-04-2*` manually if it gets crowded; auto-rotation is overkill for a dev-only artifact."
metrics:
  duration: ~10 min
  completed: 2026-04-27
---

# Phase 02 Plan 09: Diagnostic + Capture Refinement Summary

Fourth fix-plan addendum to Phase 02. Three small surgical follow-ups to Plan 02-08, all driven by the user's smoke-test feedback after dropping a PDF and pressing Ctrl+Shift+L.

## Why the empty `{}` happened (the headline)

Plan 02-08's diagnostic at `apps/web/src/lib/walkthroughs.ts:175` (now line 198) DID fire when the floors query erred — that's confirmed by the user's `[getWalkthroughDetails:floors] {}` log entry. But the error object stringified to `{}` because **Supabase / PostgREST error instances define `message`/`code`/`details`/`hint` as non-enumerable own properties.** `JSON.stringify(err)` (which is what DevLogger's `safeStringify` ultimately calls to package the buffer) silently drops non-enumerable keys, so the captured payload is an empty object even though the runtime `console.error` printed something useful in the live DevTools view.

FIX 1 below extracts those fields explicitly into a plain object before logging — JSON.stringify can now serialize them.

## Fixes

### FIX 1 — Extract Supabase error fields explicitly + use explicit FK in floors join — FIXED

**File:** `apps/web/src/lib/walkthroughs.ts`

- **Lines 3–20** — new `pgrErrorFields(err)` helper. Returns `{ message, code, details, hint, name }` for object-shaped errors, `{ value: String(err) }` for primitives, `null` for nullish.
- **Lines 159–163** — floors `select` switched from implicit `floor_assets(...)` embed to explicit FK `floor_assets!floor_assets_floor_id_fkey(...)`. The constraint name is the Postgres default for `floor_id uuid not null references public.floors(id) on delete cascade` (Phase 1 schema migration `20260425153252_phase1_capture_schema.sql:89`). Eliminates PostgREST embed-resolution ambiguity as a candidate failure mode.
- **Lines 198–237** — six tagged `console.error` sites all spread `pgrErrorFields(err)` into the logged object instead of pulling fields by hand.
- **Lines 251–272** — the structured `[getWalkthroughDetails] result` log routes each entry in the `errors:` map through `pgrErrorFields` so JSON.stringify captures real fields rather than `{}`.

**Commit:** `13411a4`.

### FIX 2 — Capture window.onerror + unhandledrejection in DevLogger — FIXED

**File:** `apps/web/src/components/dev/dev-logger.tsx`

Next 16's dev overlay surfaces "Error Type / Console Error / Error Message / Code Frame / Component Stack" by intercepting `window.onerror` and `unhandledrejection` (NOT only `console.error`), which is why the previous DevLogger never saw them.

- **Lines 13–27** — widened `ConsoleEntry` type with optional `source`, `message`, `filename`, `lineno`, `colno`, `stack`, `reason` fields. `args` made optional (existing console-patch path still uses it; new sources don't).
- **Lines ~228–272** — new `onErrorHandler(ErrorEvent)` and `onRejectionHandler(PromiseRejectionEvent)` push structured records onto the same 500-entry `consoleBuf` ring buffer with `level: "error"` and `source: "window.onerror"` / `"unhandledrejection"`. Captures `filename` + `lineno` + `colno` + `stack` for errors; captures `reason.message` + `reason.stack` for promise rejections (or stringified reason if not an `Error`).
- **Cleanup** — both listeners removed alongside the existing teardown.
- All listener registration stays inside the existing `useEffect` (SSR-safe, React 19 hydration-safe).

**Commit:** `5c33f90`.

### FIX 3 — Per-press subfolder for log captures — FIXED

**Files:** `apps/web/src/app/api/dev/save-logs/route.ts`, `apps/web/src/components/dev/dev-logger.tsx`

Old layout: three flat files at `<repoRoot>/Logs/<slug>-{console,network,terminal}.{json,log}` accumulating across runs.
New layout: one self-contained subfolder per Ctrl+Shift+L press.

- **`route.ts:64–119`** — `mkdir -p <repoRoot>/Logs/<slug>/`, then write four files inside:
  - `console.json` — just the buffer entries (metadata moved to `meta.json`).
  - `network.json` — same.
  - `terminal.log` — copy of `<repoRoot>/Logs/dev-server.log` (still lives at the top level of `Logs/`, truncated each `npm run dev` by `dev-with-tee.mjs`).
  - `meta.json` — `{ userAgent, locationHref, capturedAt }`.
- Response shape changed: `{ ok: true, dir: "<slug>", files: [...] }` (was `dir: <absolute-path>`).
- **`dev-logger.tsx:312–322`** — toast text now `Logs saved → /Logs/<slug>/`; falls back gracefully if the response shape ever drifts.
- No rotation. Subfolders accumulate; `Logs/` is gitignored from Plan 02-08.

**Commit:** `eec77ca`.

## User instructions for the next test

> Drop the PDF onto the home dropzone. As soon as the empty-state viewer renders, hit **Ctrl+Shift+L**. Toast confirms `Logs saved → /Logs/<timestamp>/`. Share that one folder under `Logs/` — it has `console.json`, `network.json`, `terminal.log`, `meta.json` all together. The `console.json` will now contain a real `[getWalkthroughDetails:floors]` entry with the actual PostgREST `message` / `code` / `details` / `hint` instead of `{}`, plus any `window.onerror` / `unhandledrejection` events Next 16's dev overlay was capturing on its own.

## Files Modified

- `apps/web/src/lib/walkthroughs.ts` — `pgrErrorFields` helper, six error sites + result log piped through it, explicit FK in floors `select`.
- `apps/web/src/components/dev/dev-logger.tsx` — widened `ConsoleEntry` type; `window.onerror` + `unhandledrejection` capture; toast text uses per-press slug.
- `apps/web/src/app/api/dev/save-logs/route.ts` — per-press subfolder layout (`Logs/<slug>/{console,network,terminal,meta}.{json,log}`); response returns slug instead of absolute path.

## Verification

| Check | Result |
|-------|--------|
| `npm --workspace=@walkthrough/web run typecheck` | exit 0 |
| `npm --workspace=@walkthrough/web run lint` | exit 0 (2 pre-existing tolerated `<img>` warnings in image-renderer / heic-renderer) |
| `npm --workspace=@walkthrough/web run build` | exit 0; `/api/dev/save-logs` route still listed |
| `cd apps/web && npx vitest run` | 26/26 tests pass |
| Plan 05 REQUIRED_MARKERS — all 24 testids present | PASS |
| `02-VERIFICATION.md` untouched | PASS (last touched by `a159c04`, Plan 02-05) |
| Phase 1 leftover files in working tree untouched | PASS |
| `grep -n 'pgrErrorFields' apps/web/src/lib/walkthroughs.ts` | helper at line 9; 12 call sites |
| `grep -n 'floor_assets!floor_assets_floor_id_fkey' apps/web/src/lib/walkthroughs.ts` | line 163 |
| `grep -n 'window.addEventListener("error"' apps/web/src/components/dev/dev-logger.tsx` | line ~268 |
| `grep -n 'window.addEventListener("unhandledrejection"' apps/web/src/components/dev/dev-logger.tsx` | line ~269 |
| All capture / patching inside useEffect | confirmed |
| `grep -n 'logsDir = path.join(logsRoot, slug)' apps/web/src/app/api/dev/save-logs/route.ts` | confirms per-press subfolder |
| `grep '/Logs/' .gitignore` | matched (still gitignored from Plan 02-08) |

## Deviations from Plan

None of substance. The DevLogger toast had to handle both the new slug-only response shape and the old absolute-path fallback — added a small ternary to keep the toast readable in either case (path-vs-slug check on `/`).

## Self-Check: PASSED

- `apps/web/src/lib/walkthroughs.ts` — exists, contains `pgrErrorFields` and `floor_assets!floor_assets_floor_id_fkey`.
- `apps/web/src/components/dev/dev-logger.tsx` — exists, contains `window.addEventListener("error", ...)` and `window.addEventListener("unhandledrejection", ...)`.
- `apps/web/src/app/api/dev/save-logs/route.ts` — exists, per-press subfolder layout.
- All 4 commits present in `git log`: `fba7f5e` (plan), `13411a4` (FIX 1), `5c33f90` (FIX 2), `eec77ca` (FIX 3).
- All 24 Plan 05 REQUIRED_MARKERS present.
- 02-VERIFICATION.md untouched.
