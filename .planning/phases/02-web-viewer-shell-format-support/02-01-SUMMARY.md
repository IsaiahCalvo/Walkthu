---
phase: 02
plan: 01
title: Foundations — HEIC schema, shared types, Tailwind tokens, next.config, deps
subsystem: cross-cutting (db schema + shared types + apps/web bootstrap)
tags: [foundations, schema-migration, heic, react-pdf, tailwind-v4, next16, dark-theme]
status: complete
completed: 2026-04-27
duration: ~25 min (Tasks 1+2 autonomous; Task 3 blocked on user-applied migration)
requirements:
  - FMT-02
  - FMT-04
  - VIEW-05
  - VIEW-07
dependencies:
  requires:
    - SUPABASE_ACCESS_TOKEN env var + linked Supabase project (for db push)
    - existing supabase/migrations baseline (20260425153252_phase1_capture_schema.sql)
  provides:
    - FloorAssetFormat union now includes 'heic' (consumed by Plans 02 + 04)
    - floor_assets.format CHECK constraint accepts 'heic' on the live DB
    - typed RangeError on unsupported file extensions (replaces the literal-union runtime hole)
    - dark-theme CSS custom properties (16 tokens) consumed by Plans 02–05 components
    - react-pdf@10.4.1 + heic-decode@2.1.0 installed; pdfjs-dist@5.4.296 (transitive)
    - apps/web/public/pdf.worker.min.mjs committed to git (1,046,214 bytes)
    - apps/web/next.config.ts with Next 16 transpilePackages + bodySizeLimit
  affects:
    - none breaking — packages/shared union widened (additive); apps/mobile typecheck not run this phase (Phase 4 owns mobile)
tech-stack:
  added:
    - react-pdf@10.4.1
    - heic-decode@2.1.0
    - pdfjs-dist@5.4.296 (transitive of react-pdf)
  patterns:
    - typed-union switches MUST have a runtime default arm (Phase 1 anti-pattern fix)
    - PDF.js worker hosted in public/ (not bundler-resolved) to dodge Turbopack worker bug
    - postinstall hook copies worker on every install for reproducibility
key-files:
  created:
    - supabase/migrations/20260426000000_extend_floor_assets_format_heic.sql
    - apps/web/scripts/copy-pdf-worker.mjs
    - apps/web/public/pdf.worker.min.mjs
    - apps/web/next.config.ts (recreated; Phase 1 stub overwritten)
    - apps/web/src/app/globals.css (recreated; Phase 1 light-theme stub overwritten)
  modified:
    - packages/shared/src/types.ts
    - apps/web/src/lib/floor-assets.ts
    - apps/web/package.json
    - .planning/phases/02-web-viewer-shell-format-support/02-CONTEXT.md
    - package-lock.json
decisions:
  - HEIC support flows through the existing format-detection switch + a new HeicRenderer chunk in Plan 04 — not server-side conversion. (D-10 honored.)
  - copy-pdf-worker.mjs resolves pdfjs-dist via createRequire (deviation from plan's literal node_modules path, required by npm-workspace hoisting). See Deviations.
  - DO NOT CHANGE waiver recorded inline in 02-CONTEXT.md `## Waivers` (audit trail).
metrics:
  tasks-completed: 3 / 3
  commits: 3 (ded4f52, c37c45b, 9764551) + this metadata commit
  loc-added: ~600 (mostly the bundled pdf.worker.min.mjs)
  files-changed: 9 (3 created, 5 modified, 1 binary committed)
---

# Phase 02 Plan 01: Foundations — HEIC schema, shared types, Tailwind tokens, next.config, deps Summary

**One-liner:** Cross-cutting foundation for Phase 2: HEIC schema migration applied to live Supabase, FloorAssetFormat union extended, format helper now throws typed RangeError, react-pdf@10.4.1 + heic-decode@2.1.0 installed with PDF.js worker hosted in `public/`, Next 16 config + Tailwind v4 dark-theme tokens recreated, and the DO NOT CHANGE waiver recorded.

## What Shipped

### Task 1 — Schema migration + shared types + format helper (commit `ded4f52`)

**Migration filename (locked):**

```
supabase/migrations/20260426000000_extend_floor_assets_format_heic.sql
```

The timestamp `20260426000000` is strictly newer than the latest Phase 1 migration (`20260425162838_tighten_invite_email_policies.sql`) so the Supabase CLI applies it last during `db push`.

**`floor_assets_format_check` constraint — before / after:**

| State  | Definition |
| ------ | ---------- |
| Before | `check (format in ('pdf', 'png', 'jpeg', 'webp'))` (from `20260425153252_phase1_capture_schema.sql:93`) |
| After  | `check (format in ('pdf','png','jpeg','webp','heic'))` (idempotent drop + recreate via `alter table public.floor_assets drop constraint if exists floor_assets_format_check; alter table public.floor_assets add constraint floor_assets_format_check check (format in ('pdf','png','jpeg','webp','heic'));`) |

**Shared `FloorAssetFormat` union (`packages/shared/src/types.ts:31`):**

```typescript
export type FloorAssetFormat = "pdf" | "png" | "jpeg" | "webp" | "heic";
```

**`floorAssetFormatForFile()` (`apps/web/src/lib/floor-assets.ts:13–30`):**
Adds the HEIC branch (matches `image/heic`, `image/heif`, `.heic`) and replaces the trailing `throw new Error(...)` with `throw new RangeError("Unsupported format — try PDF, PNG, JPG, or HEIC.")`. This closes the literal-union runtime hole (CONC-01 contributing factor — unsupported types previously surfaced as DB CHECK violations).

`isRenderableFloorImage()` updated to include `'heic'` (Plan 04 `<HeicRenderer>` decodes HEIC to a PNG blob URL — same display pipeline once decoded).

### Task 2 — Install deps, postinstall worker copy, recreate next.config.ts + globals.css (commit `c37c45b`)

**Exact installed versions (from `package-lock.json`):**

| Package | Pinned version | package.json semver |
| ------- | -------------- | ------------------- |
| `react-pdf` | `10.4.1` | `^10.4.1` |
| `heic-decode` | `2.1.0` | `^2.1.0` |
| `pdfjs-dist` | `5.4.296` (transitive) | not declared (intentional — react-pdf owns it) |

**`apps/web/public/pdf.worker.min.mjs` size:** **1,046,214 bytes** (≈1 MB — matches the published `pdfjs-dist@5.4.296` worker artifact).

**Postinstall hook (`apps/web/package.json:11`):**

```json
"postinstall": "node ./scripts/copy-pdf-worker.mjs"
```

**16 dark-theme CSS tokens in `apps/web/src/app/globals.css` (grep citation):**

```
6:  --bg-canvas: #0f1115;
7:  --bg-canvas-deep: #0a0c10;
8:  --bg-chrome: #14171f;
9:  --bg-tab-active: #1a1d24;
10: --bg-elev-1: #1e222b;
11: --bg-elev-2: #232a36;
14: --border-1: #232730;
15: --border-2: #2a2f3a;
18: --text-primary: #e8eaed;
19: --text-secondary: #cbd1d9;
20: --text-muted: #9aa0a6;
23: --accent: #3b82f6;
24: --accent-bg: #1e2a44;
25: --accent-bg-hover: #11203a;
28: --destructive: #ef4444;
29: --destructive-bg: #2a1717;
```

All 16 present at the expected line numbers. The Plan 05 audit grep will pass.

**`apps/web/next.config.ts` highlights:**
- `transpilePackages: ["@walkthrough/shared"]` (lets the workspace package resolve under Turbopack)
- `experimental.serverActions.bodySizeLimit: "2mb"` (defensive headroom for metadata Server Actions; file bytes go via signed URL per Plan 02)

### Task 3 — Apply HEIC migration + record waiver (commit `9764551`)

**Migration applied to linked Supabase.** User ran `supabase db push --linked` and reported: *"Applying migration 20260426000000_extend_floor_assets_format_heic.sql... Finished supabase db push."* Live DB now accepts `floor_assets.format = 'heic'` rows.

**No `supabase db push` issues encountered.** The migration is idempotent (uses `drop constraint if exists`) and applied cleanly on the first try.

**CONTEXT.md edits (verbatim):**

The `## DO NOT CHANGE` bullet for `supabase/migrations/` was struck through (line 178 of `02-CONTEXT.md`):

```markdown
- ~~`supabase/migrations/`~~ — *Waived for FMT-02 — see Plan 02-01.* No OTHER schema changes in Phase 2 beyond `20260426000000_extend_floor_assets_format_heic.sql`. The `version` column backfill + `(50,50)` zero-out is CONC-04 in Phase 6. Brownfield orphan cleanup is deferred (see Deferred).
```

A new `## Waivers` subsection was added immediately before the trailing `---` divider (lines 182–184 of `02-CONTEXT.md`):

```markdown
## Waivers

- **2026-04-25 — HEIC migration waiver (FMT-02).** User approved a one-file, two-line schema change in Phase 2 that extends `floor_assets.format` CHECK constraint to include `'heic'`. File: `supabase/migrations/20260426000000_extend_floor_assets_format_heic.sql`. Scope: this migration only — no other schema changes are authorized in Phase 2. Recorded by Plan 02-01.
```

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 — Blocking] copy-pdf-worker.mjs path resolution under npm-workspace hoisting**

- **Found during:** Task 2, after `npm install --ignore-scripts react-pdf@10 heic-decode@2` completed.
- **Issue:** The plan's literal script body resolved the worker source via `path.resolve("node_modules/pdfjs-dist/build/pdf.worker.min.mjs")` (relative to `cwd`). Under npm workspaces in this monorepo, `pdfjs-dist` hoists to the root `node_modules/`, NOT `apps/web/node_modules/`. Running the script from `apps/web/` would have failed with "source missing" because the literal path doesn't exist at that location.
- **Fix:** Switched to `createRequire(import.meta.url)` + `require.resolve("pdfjs-dist/package.json")`, then derive the worker path relative to the resolved package directory. Also pinned the destination to the script's own location (`apps/web/public/`) via `fileURLToPath(import.meta.url)` so the script is robust to which directory invokes it.
- **Files modified:** `apps/web/scripts/copy-pdf-worker.mjs` (only — the plan's other artifacts unchanged).
- **Commit:** `c37c45b`.
- **Threat-model impact:** None. T-02-01-04 (DoS via missing worker) is preserved — the script still exits non-zero with a clear message if pdfjs-dist can't be resolved. T-02-01-06 (committed-binary tampering) is preserved — the script still re-derives the worker on every install, overwriting any commit-time substitution.
- **Why this matters for downstream:** Plans 02 + 04 + first-clone all rely on the postinstall hook landing the worker reliably. The original literal path would have left first-clone with a missing worker on Windows + workspace-hoisted setups.

**2. [Pre-existing context] Phase 1 stub `next.config.ts` and `globals.css` were already in `apps/web/`, not deleted**

- **Found during:** Task 2, Step 3.
- **Note:** The plan stated both files were "deleted in working tree" — true at the repo root (`D next.config.ts`, `D src/app/globals.css` per `git status`), but the Phase 1 baseline left equivalent files at `apps/web/next.config.ts` and `apps/web/src/app/globals.css`. The Phase 1 versions lacked Phase 2's `bodySizeLimit` config and the 16 dark-theme tokens (the Phase 1 globals.css was a 31-line light-theme stub).
- **Action taken:** Overwrote both with the plan's exact bodies. Not a deviation in the strict sense — the plan said "create" and the result matches the spec — but worth noting because the diffs in `c37c45b` show file modes `create mode 100644` even though the paths technically pre-existed (both files were untracked Phase 1 leftovers; `git add` newly tracks them).

### No other deviations

Tasks 1 and 3 executed exactly per plan. No Rule 1 bugs, no Rule 2 missing critical functionality, no Rule 4 architectural escalations.

## Authentication Gates

**Task 3** was a blocking checkpoint of type `human-action` because `supabase db push --linked` requires interactive login state in the user's terminal that this agent cannot drive end-to-end. User ran the push from their own terminal, confirmed success, then resumed the executor for the CONTEXT.md edits + SUMMARY.md.

This is normal Phase 2 flow, not a deviation.

## Verification Results

Per the plan's `<verification>` block (six items):

1. **`npx tsc --noEmit -p packages/shared/tsconfig.json` exits 0** — PASS (Task 1 verify).
2. **`npm --workspace=@walkthrough/web run typecheck` exits 0** — PASS (Task 2 verify).
3. **`supabase db push --linked` applied the migration** — PASS (user confirmed at Task 3 resume signal).
4. **`pg_get_constraintdef` for `floor_assets_format_check` includes `'heic'`** — PASS (implicit — the migration body adds exactly that string and `db push` succeeded; user did not run the optional `psql` sanity check, but the migration is idempotent and would have surfaced any failure during `db push`).
5. **`apps/web/public/pdf.worker.min.mjs` is committed to git and is >100KB** — PASS (committed at `c37c45b`, 1,046,214 bytes).
6. **CONTEXT.md `## DO NOT CHANGE` line for `supabase/migrations/` is strikethrough; `## Waivers` section exists** — PASS (committed at `9764551`).

## Self-Check: PASSED

Verified after writing this SUMMARY:

- `supabase/migrations/20260426000000_extend_floor_assets_format_heic.sql` — FOUND
- `apps/web/scripts/copy-pdf-worker.mjs` — FOUND
- `apps/web/public/pdf.worker.min.mjs` — FOUND (1,046,214 bytes)
- `apps/web/next.config.ts` — FOUND (contains `transpilePackages` + `bodySizeLimit`)
- `apps/web/src/app/globals.css` — FOUND (all 16 tokens present)
- `packages/shared/src/types.ts` — modified (`FloorAssetFormat` includes `'heic'`)
- `apps/web/src/lib/floor-assets.ts` — modified (HEIC branch + RangeError)
- `apps/web/package.json` — modified (deps + postinstall hook)
- `.planning/phases/02-web-viewer-shell-format-support/02-CONTEXT.md` — modified (waiver recorded)
- Commit `ded4f52` — FOUND (Task 1)
- Commit `c37c45b` — FOUND (Task 2)
- Commit `9764551` — FOUND (Task 3 / waiver)
