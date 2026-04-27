---
phase: 02
plan: 09
id: 02-09
type: fix-addendum
autonomous: true
depends_on: [02-08]
wave: post-08
subsystem: web/lib + web/dev-tooling
requirements: []
---

# Phase 02 Plan 09 — Diagnostic + Capture Refinement

## Objective

Three small, surgical follow-ups to Plan 02-08, driven by the user's latest smoke-test observation
that `[getWalkthroughDetails:floors]` printed `{}` even though the diagnostic site fired correctly.
Plus DX improvements to capture richer error context and keep per-press log dumps tidy.

## Context

Last user smoke test (post-02-08):

- Upload chain succeeded fully (HAR confirmed: createSignedUploadUrl 200, PUT 200, registerFloorAsset 200, RSC GET 200).
- Viewer still showed empty-state.
- Ctrl+Shift+L captured `[getWalkthroughDetails:floors] {}` — proves Plan 02-08 FIX 1 fires, but the
  Supabase / PostgREST error object stringifies to `{}` because its own properties are non-enumerable.
  `JSON.stringify` (used by DevLogger's `safeStringify`) skips non-enumerable props.
- User also wants Next.js dev-overlay-style error info (Error Type, Code Frame, Component Stack) captured —
  Next 16 routes those through `window.onerror` + `unhandledrejection`, not `console.error` directly.
- Three log files at the root of `Logs/` per press are getting messy across runs — wants per-press subfolders.

## Fixes

### FIX 1 — Extract Supabase error fields explicitly + use explicit FK in floors join

File: `apps/web/src/lib/walkthroughs.ts`

- Add `pgrErrorFields(err: unknown)` helper near the top of the file that returns a plain object
  with explicitly-pulled `message`, `code`, `details`, `hint`, `name` — none of those are own
  enumerable on Supabase / PostgREST errors so naive `JSON.stringify(err)` returns `{}`.
- Each of the 6 `console.error("[getWalkthroughDetails:<table>]", err)` sites pipes through the helper.
- The structured `[getWalkthroughDetails] result` log routes each error in the `errors:` map through
  the helper too.
- Harden the floors `select` against PostgREST embed-resolution ambiguity by switching to the explicit
  FK constraint name: `floor_assets!floor_assets_floor_id_fkey(...)`. Constraint name is the Postgres
  default per Phase 1 schema migration line 89 (`references public.floors(id) on delete cascade`).

Commit: `fix(02-09): extract Supabase error fields + use explicit FK in floors join`

### FIX 2 — Capture window.onerror + unhandledrejection in DevLogger

File: `apps/web/src/components/dev/dev-logger.tsx`

- Inside the existing useEffect (the one that patches console + fetch + XHR), add listeners for
  `window.addEventListener("error", ...)` and `window.addEventListener("unhandledrejection", ...)`.
- Push entries onto the existing `consoleBuf` ring buffer with `level: "error"` and `source` set to
  `"window.onerror"` or `"unhandledrejection"`.
- Capture filename + lineno + colno + stack for `error`; capture `reason.message` + `reason.stack` for
  `unhandledrejection` if reason is an Error, otherwise stringify.
- Cleanup function removes the listeners alongside the existing teardown.
- Widen the `ConsoleEntry` type to tolerate the extra fields.

Commit: `feat(02-09): capture window.onerror + unhandledrejection in DevLogger`

### FIX 3 — Per-press subfolder for log captures

File: `apps/web/src/app/api/dev/save-logs/route.ts`

- Switch from three flat files at `<repoRoot>/Logs/<slug>-{console,network,terminal}.{json,log}` to a
  per-press subfolder: `<repoRoot>/Logs/<slug>/{console.json, network.json, terminal.log, meta.json}`.
- `meta.json` carries `{ userAgent, locationHref, capturedAt }`.
- `console.json` and `network.json` carry just the buffer entries (no need to repeat metadata in each).
- Slug uses Windows-safe `YYYY-MM-DDTHH-mm-ss-mmm` format already in use.
- Response shape: `{ ok: true, dir: "<slug>", files: ["console.json", "network.json", "terminal.log", "meta.json"] }`.
- DevLogger toast: `Logs saved → /Logs/<slug>/`.
- Old subfolders accumulate — no rotation. `Logs/` is already gitignored from Plan 02-08.

Commit: `feat(02-09): per-press subfolder for log captures`

## Verification

- `npm --workspace=@walkthrough/web run typecheck && lint && build && test` — all exit 0.
- Plan 05 REQUIRED_MARKERS still present (24 testids).
- `02-VERIFICATION.md` untouched.

## Output

`.planning/phases/02-web-viewer-shell-format-support/02-09-SUMMARY.md`
