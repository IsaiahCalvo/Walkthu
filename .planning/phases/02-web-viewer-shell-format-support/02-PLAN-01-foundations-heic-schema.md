---
id: 02-01
title: Foundations — HEIC schema migration, shared types, Tailwind tokens, next.config, deps
phase: 02
plan: 01
type: execute
wave: 1
depends_on: []
files_modified:
  - supabase/migrations/20260426000000_extend_floor_assets_format_heic.sql
  - packages/shared/src/types.ts
  - apps/web/src/lib/floor-assets.ts
  - apps/web/package.json
  - apps/web/scripts/copy-pdf-worker.mjs
  - apps/web/next.config.ts
  - apps/web/src/app/globals.css
  - apps/web/public/pdf.worker.min.mjs
  - .planning/phases/02-web-viewer-shell-format-support/02-CONTEXT.md
autonomous: false
requirements:
  - FMT-02
  - FMT-04
  - VIEW-05
  - VIEW-07
must_haves:
  truths:
    - "DB accepts INSERT INTO floor_assets (..., format='heic', ...) without CHECK violation."
    - "TypeScript `FloorAssetFormat` literal union includes 'heic'."
    - "`floorAssetFormatForFile()` returns 'heic' for *.heic files; throws RangeError for unknown extensions instead of generic Error."
    - "Tailwind v4 entry stylesheet exists at apps/web/src/app/globals.css with all 13 dark-theme CSS variables."
    - "next.config.ts exists with transpilePackages: ['@walkthrough/shared'] and serverActions.bodySizeLimit: '2mb'."
    - "react-pdf and heic-decode are installed; pdf.worker.min.mjs is in apps/web/public/ and committed to git."
    - "Running supabase db push applies the new migration to the linked project."
    - "CONTEXT.md DO NOT CHANGE list records the HEIC migration waiver."
  artifacts:
    - path: "supabase/migrations/20260426000000_extend_floor_assets_format_heic.sql"
      provides: "DDL extending floor_assets_format_check to include 'heic'"
      contains: "alter table public.floor_assets drop constraint"
    - path: "packages/shared/src/types.ts"
      provides: "FloorAssetFormat union with 'heic'"
      contains: "'pdf' | 'png' | 'jpeg' | 'webp' | 'heic'"
    - path: "apps/web/src/lib/floor-assets.ts"
      provides: "floorAssetFormatForFile() with 'heic' branch + RangeError default"
      contains: "return \"heic\""
    - path: "apps/web/src/app/globals.css"
      provides: "Tailwind v4 entry + dark-theme CSS custom properties"
      contains: "--bg-canvas: #0f1115"
    - path: "apps/web/next.config.ts"
      provides: "Next 16 config — transpilePackages + bodySizeLimit"
      contains: "transpilePackages"
    - path: "apps/web/scripts/copy-pdf-worker.mjs"
      provides: "Postinstall script copying pdf.worker.min.mjs into public/"
      contains: "pdf.worker.min.mjs"
    - path: "apps/web/public/pdf.worker.min.mjs"
      provides: "PDF.js worker bundled outside Turbopack"
    - path: "apps/web/package.json"
      provides: "react-pdf@10 + heic-decode@2 installed; postinstall hook"
      contains: "react-pdf"
  key_links:
    - from: "apps/web/src/lib/floor-assets.ts"
      to: "packages/shared/src/types.ts"
      via: "import type { FloorAssetFormat } from '@walkthrough/shared'"
      pattern: "FloorAssetFormat"
    - from: "supabase/migrations/20260426000000_extend_floor_assets_format_heic.sql"
      to: "DB constraint floor_assets_format_check"
      via: "supabase db push"
      pattern: "floor_assets_format_check"
    - from: "apps/web/package.json"
      to: "apps/web/public/pdf.worker.min.mjs"
      via: "postinstall script copy-pdf-worker.mjs"
      pattern: "postinstall"
user_setup:
  - service: supabase
    why: "HEIC migration must be applied to the linked Supabase project DB; the project links to a remote Supabase via the existing supabase CLI configuration. Without it, FMT-02 (HEIC upload) would 500 silently in prod even though TypeScript type-checks pass (types come from generated TS, not the live DB)."
    env_vars:
      - name: SUPABASE_ACCESS_TOKEN
        source: "Supabase Dashboard → Account → Access Tokens (already required for prior phase 1 migrations)."
    dashboard_config: []
---

<objective>
Lay the cross-cutting foundation that every subsequent plan in Phase 2 depends on:

1. Extend the `floor_assets.format` CHECK constraint to include `'heic'` (with explicit user waiver of the DO NOT CHANGE rule recorded in CONTEXT.md).
2. Update the shared `FloorAssetFormat` literal union to add `'heic'`.
3. Tighten `floorAssetFormatForFile()` to add the HEIC branch AND the runtime `default: throw new RangeError(...)` arm that closes the Phase 1 literal-code-runtime-hole anti-pattern (CONC-01 contributing factor — unsupported types currently leak as constraint violations instead of typed errors).
4. Recreate the `next.config.ts` and `globals.css` files (deleted in working tree) with the Next 16 config and Tailwind v4 dark-theme tokens RESEARCH.md prescribes.
5. Install `react-pdf@10` and `heic-decode@2` and wire the `postinstall` script that copies `pdf.worker.min.mjs` into `apps/web/public/` (committed to git so first-clone works).
6. Apply the migration to the linked Supabase DB via `supabase db push` BEFORE any plan that inserts a HEIC row runs.

Purpose: Plans 02 (upload pipeline) and 04 (viewer + HEIC renderer) cannot work until (a) the schema accepts `'heic'`, (b) the type union allows `'heic'`, (c) the unknown-format branch throws a typed `RangeError` instead of letting an unsupported file leak through to the DB, (d) the dark-theme tokens are in scope, (e) the deps and PDF worker are in place. This plan front-loads ALL of those so Wave 2 plans can run in parallel without stepping on each other.

Output: One Supabase migration applied to the linked DB; one updated shared type module; one tightened format helper; one new postinstall script + public worker file; one Next 16 config; one Tailwind v4 entry stylesheet; two new npm dependencies installed; CONTEXT.md DO NOT CHANGE list amended with the recorded waiver.
</objective>

<execution_context>
@$HOME/.claude/get-shit-done/workflows/execute-plan.md
@$HOME/.claude/get-shit-done/templates/summary.md
</execution_context>

<context>
@.planning/PROJECT.md
@.planning/ROADMAP.md
@.planning/STATE.md
@.planning/REQUIREMENTS.md
@.planning/phases/02-web-viewer-shell-format-support/02-CONTEXT.md
@.planning/phases/02-web-viewer-shell-format-support/02-RESEARCH.md
@.planning/phases/02-web-viewer-shell-format-support/02-PATTERNS.md
@.planning/phases/02-web-viewer-shell-format-support/02-UI-SPEC.md
@AGENTS.md
@CLAUDE.md
@apps/web/src/lib/floor-assets.ts
@packages/shared/src/types.ts
@apps/web/package.json
@supabase/migrations/20260425162708_fix_phase1_advisor_warnings.sql
@supabase/migrations/20260425153252_phase1_capture_schema.sql

<interfaces>
<!-- Key types this plan must update so Wave 2 plans can typecheck -->

From packages/shared/src/types.ts (BEFORE — line 31):
```typescript
export type FloorAssetFormat = "pdf" | "png" | "jpeg" | "webp";
```

From packages/shared/src/types.ts (AFTER — this plan):
```typescript
export type FloorAssetFormat = "pdf" | "png" | "jpeg" | "webp" | "heic";
```

From supabase/migrations/20260425153252_phase1_capture_schema.sql:93 (existing CHECK):
```sql
format text not null check (format in ('pdf','png','jpeg','webp')),
```

From supabase/migrations/20260425162708_fix_phase1_advisor_warnings.sql (drop+recreate constraint analog):
```sql
drop policy if exists walkthroughs_shared_select on public.walkthroughs;
create policy walkthroughs_shared_select on public.walkthroughs ...
```

The `walkthroughStoragePath` helper from `@walkthrough/shared` already accepts any filename via the file-extension branch, so no shared-package change is needed beyond `FloorAssetFormat`.
</interfaces>
</context>

<tasks>

<task type="auto">
  <name>Task 1: Schema migration + shared types + format helper</name>
  <files>supabase/migrations/20260426000000_extend_floor_assets_format_heic.sql, packages/shared/src/types.ts, apps/web/src/lib/floor-assets.ts</files>
  <read_first>
    - apps/web/src/lib/floor-assets.ts (full file — 41 lines; current `floorAssetFormatForFile` and `isRenderableFloorImage`)
    - packages/shared/src/types.ts (lines 30–47 — `FloorAssetFormat` and `FloorAsset` shape)
    - supabase/migrations/20260425153252_phase1_capture_schema.sql lines 85–110 (the original `floor_assets` table + CHECK constraint named `floor_assets_format_check`)
    - supabase/migrations/20260425162708_fix_phase1_advisor_warnings.sql (drop+recreate pattern analog, lines 1–80)
    - .planning/phases/02-web-viewer-shell-format-support/02-RESEARCH.md §"Runtime State Inventory" (the schema CHECK conflict + waiver) and §"Anti-Patterns to Avoid" (the literal-union-runtime-default rule)
    - .planning/phases/01-foundations-spikes/.continue-here.md "Critical Anti-Patterns" table (Plan literal-code runtime hole)
  </read_first>
  <action>
    **Step 1 — Write the migration file.**

    Create `supabase/migrations/20260426000000_extend_floor_assets_format_heic.sql` with this exact body:

    ```sql
    -- Phase 02 (web-viewer-shell-format-support) — extend floor_assets.format to accept 'heic'.
    -- Approved waiver of the Phase 02 DO NOT CHANGE rule on supabase/migrations/ (see 02-CONTEXT.md
    -- ## Waivers). Required to unlock FMT-02 (HEIC upload) without leaving the DB returning
    -- silent CHECK constraint violations on every iPhone HEIC photo.

    alter table public.floor_assets drop constraint if exists floor_assets_format_check;
    alter table public.floor_assets
      add constraint floor_assets_format_check
      check (format in ('pdf','png','jpeg','webp','heic'));
    ```

    Filename **must** be `20260426000000_extend_floor_assets_format_heic.sql` — strictly newer than the latest migration `20260425162838_tighten_invite_email_policies.sql` so `supabase db push` applies it in order.

    **Step 2 — Extend the shared FloorAssetFormat union.**

    Edit `packages/shared/src/types.ts` line 31. Change:

    ```typescript
    export type FloorAssetFormat = "pdf" | "png" | "jpeg" | "webp";
    ```

    to:

    ```typescript
    export type FloorAssetFormat = "pdf" | "png" | "jpeg" | "webp" | "heic";
    ```

    Do NOT modify any other line in this file. Do NOT touch `coords.ts`, `outbox.ts`, or `__snapshots__/coords.test.ts.snap` (locked Phase 1 contracts per CONTEXT.md DO NOT CHANGE).

    **Step 3 — Tighten floor-assets.ts.**

    Rewrite `apps/web/src/lib/floor-assets.ts` `floorAssetFormatForFile` to:
    1. Add the HEIC branch.
    2. Replace the trailing `throw new Error(...)` with `throw new RangeError(...)` carrying a structured message that matches the UI-SPEC error copy.
    3. Update `isRenderableFloorImage` to also return `true` for `'heic'` (since the `<HeicRenderer>` in Plan 04 produces a PNG blob URL — same display pipeline as PNG/JPEG once decoded).

    Concrete replacement for `floorAssetFormatForFile` (keep the chained-if pattern; it's readable and the runtime default arm is clearer at the bottom):

    ```typescript
    export function floorAssetFormatForFile(file: File): FloorAssetFormat {
      const mime = file.type.toLowerCase();
      const name = file.name.toLowerCase();

      if (mime === "application/pdf" || name.endsWith(".pdf")) return "pdf";
      if (mime === "image/png" || name.endsWith(".png")) return "png";
      if (mime === "image/jpeg" || name.endsWith(".jpg") || name.endsWith(".jpeg")) {
        return "jpeg";
      }
      if (mime === "image/webp" || name.endsWith(".webp")) return "webp";
      if (mime === "image/heic" || mime === "image/heif" || name.endsWith(".heic")) {
        return "heic";
      }

      throw new RangeError(
        "Unsupported format — try PDF, PNG, JPG, or HEIC.",
      );
    }
    ```

    And `isRenderableFloorImage`:

    ```typescript
    export function isRenderableFloorImage(format: FloorAssetFormat) {
      return format === "png" || format === "jpeg" || format === "webp" || format === "heic";
    }
    ```

    **Step 4 — Verify the shared package still builds.**

    Since `packages/shared` has its own `tsconfig.json` and is consumed via `file:../../packages/shared`, run `npm --workspace=@walkthrough/shared run build` if a build script exists, otherwise `npx tsc --noEmit -p packages/shared/tsconfig.json`. The shared package must compile cleanly before Wave 2 plans rely on the new union member.
  </action>
  <verify>
    <automated>node -e "const t = require('fs').readFileSync('packages/shared/src/types.ts','utf8'); if (!/FloorAssetFormat = \"pdf\" \| \"png\" \| \"jpeg\" \| \"webp\" \| \"heic\"/.test(t)) { console.error('FloorAssetFormat union missing heic'); process.exit(1); } console.log('OK shared type'); " && node -e "const t = require('fs').readFileSync('apps/web/src/lib/floor-assets.ts','utf8'); if (!/return \"heic\"/.test(t) || !/throw new RangeError/.test(t)) { console.error('floor-assets.ts missing heic branch or RangeError'); process.exit(1); } console.log('OK floor-assets'); " && node -e "const t = require('fs').readFileSync('supabase/migrations/20260426000000_extend_floor_assets_format_heic.sql','utf8'); if (!/floor_assets_format_check/.test(t) || !/'heic'/.test(t)) { console.error('migration missing constraint or heic'); process.exit(1); } console.log('OK migration'); " && npx tsc --noEmit -p packages/shared/tsconfig.json</automated>
  </verify>
  <done>
    - `supabase/migrations/20260426000000_extend_floor_assets_format_heic.sql` exists and contains both `alter table public.floor_assets drop constraint if exists floor_assets_format_check` and `'heic'`.
    - `packages/shared/src/types.ts` line containing `FloorAssetFormat` matches the regex `/FloorAssetFormat = "pdf" \| "png" \| "jpeg" \| "webp" \| "heic"/`.
    - `apps/web/src/lib/floor-assets.ts` contains both `return "heic"` and `throw new RangeError(`.
    - `npx tsc --noEmit -p packages/shared/tsconfig.json` exits 0.
  </done>
</task>

<task type="auto">
  <name>Task 2: Install react-pdf + heic-decode, write copy-pdf-worker.mjs, recreate next.config.ts and globals.css</name>
  <files>apps/web/package.json, apps/web/scripts/copy-pdf-worker.mjs, apps/web/next.config.ts, apps/web/src/app/globals.css, apps/web/public/pdf.worker.min.mjs</files>
  <read_first>
    - apps/web/package.json (full file — 23 lines; current scripts + deps)
    - .planning/phases/02-web-viewer-shell-format-support/02-RESEARCH.md §"Standard Stack" → "New for Phase 2" table (versions: react-pdf@10.4.1, heic-decode@2.1.0, pdfjs-dist@5.6.205 transitive)
    - .planning/phases/02-web-viewer-shell-format-support/02-RESEARCH.md §"Pattern 2: react-pdf lazy mount with ssr: false and Turbopack-safe worker" lines 359–446 (the postinstall script + worker path)
    - .planning/phases/02-web-viewer-shell-format-support/02-RESEARCH.md §"Q10. Tailwind 4 + dark theme" lines 1156–1186 (the globals.css template)
    - .planning/phases/02-web-viewer-shell-format-support/02-RESEARCH.md §"File-to-component map" line 228 (the next.config.ts shape)
    - .planning/phases/02-web-viewer-shell-format-support/02-PATTERNS.md §"apps/web/scripts/copy-pdf-worker.mjs" + §"apps/web/next.config.ts" + §"apps/web/src/app/globals.css"
    - .planning/phases/02-web-viewer-shell-format-support/02-UI-SPEC.md §"Color" (the 13 CSS variables that MUST appear in globals.css)
    - AGENTS.md ("This is NOT the Next.js you know. Read the relevant guide in node_modules/next/dist/docs/ before writing any code")
    - node_modules/next/dist/docs/01-app/03-api-reference/05-config/01-next-config-js/serverActions.md (the bodySizeLimit option in Next 16)
  </read_first>
  <action>
    **Step 1 — Install dependencies.**

    From the repo root run:

    ```bash
    npm install --workspace=@walkthrough/web react-pdf@10 heic-decode@2
    ```

    This monorepo uses npm workspaces (verified via root `package.json`); do NOT introduce pnpm or yarn. `pdfjs-dist` will install as a transitive of `react-pdf` — do NOT install it directly.

    **Step 2 — Add the postinstall script and hook.**

    Create `apps/web/scripts/copy-pdf-worker.mjs` with this exact body:

    ```js
    // Phase 02 — copy the pdf.js worker into apps/web/public/ so react-pdf can load it
    // via /pdf.worker.min.mjs (sidesteps the Turbopack bundler-resolution bug; see
    // https://github.com/wojtekmaj/react-pdf/issues/1856 — closed-as-not-planned, so
    // hosting from public/ is the long-term fix).
    import fs from "node:fs";
    import path from "node:path";

    const src = path.resolve("node_modules/pdfjs-dist/build/pdf.worker.min.mjs");
    const dst = path.resolve("public/pdf.worker.min.mjs");

    if (!fs.existsSync(src)) {
      console.error("[pdf-worker] source missing:", src);
      console.error("[pdf-worker] run `npm install` first.");
      process.exit(1);
    }

    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.copyFileSync(src, dst);
    console.log("[pdf-worker] copied to", dst);
    ```

    Add a `"postinstall"` script entry in `apps/web/package.json` (use Edit tool — do NOT rewrite the whole file). The scripts section becomes:

    ```json
    "scripts": {
      "dev": "next dev",
      "build": "next build",
      "start": "next start",
      "lint": "eslint",
      "typecheck": "tsc --noEmit",
      "postinstall": "node ./scripts/copy-pdf-worker.mjs"
    },
    ```

    Then run the postinstall once explicitly so the worker file lands in public/ even if npm did not retrigger it after the install (some Windows npm versions skip postinstall on workspace re-installs):

    ```bash
    cd apps/web && node ./scripts/copy-pdf-worker.mjs && cd ../..
    ```

    **CRITICAL:** Add `apps/web/public/pdf.worker.min.mjs` to git (do NOT add it to `.gitignore`). RESEARCH.md §Runtime State Inventory: "keep in git so first-clone runs without npm install first."

    **Step 3 — Recreate apps/web/next.config.ts.**

    The working tree shows it deleted (`D next.config.ts` in `git status`). Create `apps/web/next.config.ts` with this exact body (verbatim from RESEARCH.md File-to-component map line 228):

    ```ts
    import type { NextConfig } from "next";

    const config: NextConfig = {
      transpilePackages: ["@walkthrough/shared"],
      experimental: {
        serverActions: {
          // Defensive headroom for metadata Server Actions. File bytes go via signed
          // upload URL + XHR (see plan 02), NOT through Server Actions.
          bodySizeLimit: "2mb",
        },
      },
    };

    export default config;
    ```

    Do NOT add `images.remotePatterns` — Supabase signed URLs use `<Image unoptimized>` per the existing pattern (legacy detail page line 292) and `<HeicRenderer>` uses raw `<img>` on a blob URL.

    **Step 4 — Recreate apps/web/src/app/globals.css.**

    The working tree shows it deleted. Create with this exact body (matches UI-SPEC §Color; tokens validated against `docs/mockups/walkthrough-screen.html`):

    ```css
    @import "tailwindcss";

    :root {
      /* Surfaces (dark palette extracted from docs/mockups/walkthrough-screen.html
         + home-screen.html, locked by 02-UI-SPEC.md §Color) */
      --bg-canvas: #0f1115;
      --bg-canvas-deep: #0a0c10;
      --bg-chrome: #14171f;
      --bg-tab-active: #1a1d24;
      --bg-elev-1: #1e222b;
      --bg-elev-2: #232a36;

      /* Borders */
      --border-1: #232730;
      --border-2: #2a2f3a;

      /* Text */
      --text-primary: #e8eaed;
      --text-secondary: #cbd1d9;
      --text-muted: #9aa0a6;

      /* Accent (reserved per 02-UI-SPEC §"Accent reserved for") */
      --accent: #3b82f6;
      --accent-bg: #1e2a44;
      --accent-bg-hover: #11203a;

      /* Destructive (used on the upload error banner per 02-UI-SPEC) */
      --destructive: #ef4444;
      --destructive-bg: #2a1717;
    }

    body {
      color-scheme: dark;
    }
    ```

    All 16 variables MUST appear (the audit task in Plan 05 will grep for each one). Do NOT collapse, rename, or omit any.

    **Step 5 — Verify the install + worker copy.**

    Run:

    ```bash
    npm --workspace=@walkthrough/web run typecheck
    ls -la apps/web/public/pdf.worker.min.mjs
    ```

    `typecheck` must exit 0. The worker file must exist and be > 100KB (real pdf.worker.min.mjs is ~1MB).
  </action>
  <verify>
    <automated>node -e "const p = require('./apps/web/package.json'); if (!p.dependencies['react-pdf']) { console.error('react-pdf not installed'); process.exit(1); } if (!p.dependencies['heic-decode']) { console.error('heic-decode not installed'); process.exit(1); } if (!p.scripts.postinstall || !p.scripts.postinstall.includes('copy-pdf-worker')) { console.error('postinstall script missing'); process.exit(1); } console.log('OK package.json'); " && node -e "const fs = require('fs'); const stat = fs.statSync('apps/web/public/pdf.worker.min.mjs'); if (stat.size < 100000) { console.error('pdf.worker.min.mjs too small or missing'); process.exit(1); } console.log('OK worker', stat.size, 'bytes'); " && node -e "const c = require('fs').readFileSync('apps/web/next.config.ts','utf8'); if (!/transpilePackages.*@walkthrough\/shared/s.test(c)) { console.error('next.config missing transpilePackages'); process.exit(1); } if (!/bodySizeLimit.*2mb/s.test(c)) { console.error('next.config missing bodySizeLimit'); process.exit(1); } console.log('OK next.config'); " && node -e "const css = require('fs').readFileSync('apps/web/src/app/globals.css','utf8'); const required = ['--bg-canvas','--bg-canvas-deep','--bg-chrome','--bg-tab-active','--bg-elev-1','--bg-elev-2','--border-1','--border-2','--text-primary','--text-secondary','--text-muted','--accent','--accent-bg','--accent-bg-hover','--destructive','--destructive-bg']; const missing = required.filter(v => !css.includes(v)); if (missing.length) { console.error('globals.css missing tokens:', missing); process.exit(1); } console.log('OK globals.css all 16 tokens present'); " && npm --workspace=@walkthrough/web run typecheck</automated>
  </verify>
  <done>
    - `apps/web/package.json` has `react-pdf`, `heic-decode` in `dependencies`, and a `postinstall` script invoking `node ./scripts/copy-pdf-worker.mjs`.
    - `apps/web/scripts/copy-pdf-worker.mjs` exists and is the copy script above.
    - `apps/web/public/pdf.worker.min.mjs` exists and is >100KB.
    - `apps/web/next.config.ts` exists with `transpilePackages: ["@walkthrough/shared"]` and `bodySizeLimit: "2mb"`.
    - `apps/web/src/app/globals.css` exists with all 16 CSS custom properties listed.
    - `npm --workspace=@walkthrough/web run typecheck` exits 0.
  </done>
</task>

<task type="checkpoint:human-action" gate="blocking">
  <name>Task 3: [BLOCKING] Apply HEIC migration to linked Supabase + record waiver in CONTEXT.md</name>
  <files>.planning/phases/02-web-viewer-shell-format-support/02-CONTEXT.md</files>
  <read_first>
    - .planning/phases/02-web-viewer-shell-format-support/02-CONTEXT.md (current `## DO NOT CHANGE` list — line 173–179 — verify the exact `supabase/migrations/` line is there)
    - supabase/migrations/20260426000000_extend_floor_assets_format_heic.sql (the migration file written in Task 1; must exist before the push runs)
  </read_first>
  <what-built>
    Tasks 1+2 created:
    - The HEIC migration file (`20260426000000_extend_floor_assets_format_heic.sql`).
    - The shared TS union extension and the tightened format helper.
    - The deps + worker + globals.css + next.config.ts.

    The migration file exists ON DISK but has NOT yet been applied to the linked Supabase project. Plans 02 (upload pipeline) and 04 (viewer) cannot proceed until the live DB CHECK constraint accepts `'heic'` — otherwise FMT-02 silently 500s in prod despite TypeScript compiling clean (types come from generated Supabase TS, not the live DB).

    This task also records the user-approved waiver in CONTEXT.md `## DO NOT CHANGE` so the audit trail is intact.
  </what-built>
  <how-to-verify>
    **Step A — Apply the migration to the linked Supabase project.**

    From the repo root, run (non-interactive form):

    ```bash
    SUPABASE_ACCESS_TOKEN=$SUPABASE_ACCESS_TOKEN supabase db push --linked
    ```

    If `SUPABASE_ACCESS_TOKEN` is not in the shell env, set it from the Supabase Dashboard → Account → Access Tokens (the user has used this same token for prior phase 1 migrations — they already have it).

    Expected output: `Applying migration 20260426000000_extend_floor_assets_format_heic.sql ... Finished supabase db push.` exit code 0.

    If `supabase db push` requires interactive confirmation that cannot be suppressed in this environment, escalate to the user — they run the push from their own terminal and confirm completion.

    **Step B — Confirm the constraint accepts 'heic'.**

    From the repo root, query the linked DB to verify (replace `<project-ref>` with the actual ref or use `supabase db remote commit-list` to confirm the migration is in the applied list):

    ```bash
    supabase db diff --linked --schema public
    ```

    Expected: empty diff (no pending changes — migration is now applied).

    Optional one-shot verification using `psql` against the linked project:

    ```sql
    select pg_get_constraintdef(oid)
    from pg_constraint
    where conname = 'floor_assets_format_check';
    ```

    Expected output contains `'heic'`.

    **Step C — Edit CONTEXT.md to record the waiver.**

    Edit `.planning/phases/02-web-viewer-shell-format-support/02-CONTEXT.md`:

    1. Find the `## DO NOT CHANGE` section (line 172–179).
    2. Strike-through the `supabase/migrations/` bullet (the existing line `- supabase/migrations/ — No DB schema changes in Phase 2. The version column backfill + (50,50) zero-out is CONC-04 in Phase 6. Brownfield orphan cleanup is deferred (see Deferred).`):

       Change it to:

       ```markdown
       - ~~`supabase/migrations/`~~ — *Waived for FMT-02 — see Plan 02-01.* No OTHER schema changes in Phase 2 beyond `20260426000000_extend_floor_assets_format_heic.sql`. The `version` column backfill + `(50,50)` zero-out is CONC-04 in Phase 6. Brownfield orphan cleanup is deferred (see Deferred).
       ```

    3. Add a `## Waivers` subsection IMMEDIATELY before the trailing `---` divider at the end of the file, with this exact body:

       ```markdown
       ## Waivers

       - **2026-04-25 — HEIC migration waiver (FMT-02).** User approved a one-file, two-line schema change in Phase 2 that extends `floor_assets.format` CHECK constraint to include `'heic'`. File: `supabase/migrations/20260426000000_extend_floor_assets_format_heic.sql`. Scope: this migration only — no other schema changes are authorized in Phase 2. Recorded by Plan 02-01.
       ```

    Do NOT modify any other content in CONTEXT.md.
  </how-to-verify>
  <resume-signal>
    Once the user confirms the migration applied and the CONTEXT.md waiver is recorded, type "approved" or "applied". If `supabase db push` fails with an error, paste the full output and we'll diagnose before proceeding.
  </resume-signal>
  <verify>
    <automated>node -e "const c = require('fs').readFileSync('.planning/phases/02-web-viewer-shell-format-support/02-CONTEXT.md','utf8'); if (!/Waived for FMT-02/.test(c)) { console.error('CONTEXT.md missing FMT-02 waiver strikethrough'); process.exit(1); } if (!/## Waivers/.test(c)) { console.error('CONTEXT.md missing ## Waivers section'); process.exit(1); } console.log('OK CONTEXT waiver'); "</automated>
  </verify>
  <done>
    - `supabase db push` applied `20260426000000_extend_floor_assets_format_heic.sql` to the linked Supabase project (user confirmed).
    - `pg_get_constraintdef` for `floor_assets_format_check` includes `'heic'` in the allowed list.
    - `02-CONTEXT.md` `## DO NOT CHANGE` line for `supabase/migrations/` is strikethrough with the FMT-02 waiver note.
    - `02-CONTEXT.md` has a new `## Waivers` subsection recording the migration.
  </done>
</task>

</tasks>

<threat_model>
## Trust Boundaries

| Boundary | Description |
|----------|-------------|
| Migration applier → Postgres CHECK | DDL runs against the linked Supabase DB; affects every future row in `floor_assets`. |
| Local dev → npm registry | New deps (`react-pdf`, `heic-decode`) brought in via `npm install`; supply-chain attack surface. |
| Deleted-then-recreated config files (next.config.ts, globals.css) | Working tree removed them; recreating from scratch must not silently drop a Phase 1 setting. |

## STRIDE Threat Register

| Threat ID | Category | Component | Disposition | Mitigation Plan |
|-----------|----------|-----------|-------------|-----------------|
| T-02-01-01 | T (Tampering) | Migration file 20260426000000_*.sql | mitigate | Migration drops then re-adds the `floor_assets_format_check` constraint. The DROP uses `if exists` to be idempotent. The re-add lists ONLY the 5 allowed format strings — no wildcard. Reviewer (Task 3 user gate) inspects the file before pushing. |
| T-02-01-02 | E (Elevation of privilege) | floorAssetFormatForFile() default arm | mitigate | Existing helper threw a generic Error; an unsupported format could leak into a Server Action and surface as a CHECK violation downstream (CONC-01 contributing factor). New `RangeError` is caught at the action boundary in Plan 02 (`{ ok: false, reason }` shape) — typed error becomes typed user-visible message instead of leaking DB constraint internals. |
| T-02-01-03 | I (Information disclosure) | RangeError message string | accept | The new message `"Unsupported format — try PDF, PNG, JPG, or HEIC."` reveals the supported list — that's the intended UX (UI-SPEC error copy). No PII / no internals exposed. |
| T-02-01-04 | D (Denial of service) | postinstall script | mitigate | `copy-pdf-worker.mjs` exits non-zero with a clear message if `node_modules/pdfjs-dist/build/pdf.worker.min.mjs` is missing — fails build loudly instead of silently shipping a broken viewer. No network calls in the script. |
| T-02-01-05 | S (Spoofing) | npm install of `react-pdf` / `heic-decode` | accept | Both packages are pinned major versions. `react-pdf` is wojtekmaj/react-pdf (verified via npm registry, latest 10.4.1 published 2026-02-25). `heic-decode` is catdad-experiments/heic-decode (verified). Lock file commits as part of this plan ensure reproducible installs. No `--ignore-scripts` is needed because the only postinstall is our own. |
| T-02-01-06 | T (Tampering) | apps/web/public/pdf.worker.min.mjs (committed binary) | mitigate | File comes from `node_modules/pdfjs-dist/build/pdf.worker.min.mjs` — its provenance is the `pdfjs-dist` published artifact. The postinstall script re-derives it on every install, so a malicious commit-time substitution would be overwritten on the next `npm install`. |
| T-02-01-07 | E (Elevation of privilege) | next.config.ts `bodySizeLimit: '2mb'` | mitigate | Defensive headroom for METADATA Server Actions (which receive only filename + size, well under 1KB). File bytes are explicitly NOT routed through Server Actions (Plan 02 enforces signed-URL upload). 2MB is well below platform request caps (Vercel free 4.5MB) and prevents Server Action DoS via large form bodies. |
</threat_model>

<verification>
1. `npx tsc --noEmit -p packages/shared/tsconfig.json` exits 0.
2. `npm --workspace=@walkthrough/web run typecheck` exits 0.
3. `supabase db push --linked` applied the new migration (Task 3 confirmation).
4. Querying `pg_get_constraintdef` for `floor_assets_format_check` includes `'heic'`.
5. `apps/web/public/pdf.worker.min.mjs` is committed to git and is >100KB.
6. CONTEXT.md `## DO NOT CHANGE` line for `supabase/migrations/` is strikethrough; `## Waivers` section exists.
</verification>

<success_criteria>
- HEIC schema migration applied to the linked Supabase DB; live DB now accepts `floor_assets.format = 'heic'` rows.
- Shared `FloorAssetFormat` union includes `'heic'`; downstream TypeScript compiles when consumers pattern-match `'heic'`.
- `floorAssetFormatForFile()` returns `'heic'` for *.heic files and throws `RangeError` (not generic `Error`) for unknown extensions — the structured error replaces the Phase 1 anti-pattern of literal-union switches with no runtime default.
- Tailwind v4 dark-theme tokens declared in `globals.css`; Wave 2 components can reference `var(--bg-canvas)` etc.
- `next.config.ts` recreated with `transpilePackages: ['@walkthrough/shared']` (so the workspace package resolves correctly under Next 16 + Turbopack) and a defensive `bodySizeLimit: '2mb'`.
- `react-pdf@10` + `heic-decode@2` installed; PDF.js worker copied into `apps/web/public/pdf.worker.min.mjs` and committed (so first-clone runs without `npm install` first).
- CONTEXT.md DO NOT CHANGE waiver recorded for the audit trail.
</success_criteria>

<output>
Note: packages/shared FloorAssetFormat union extension affects apps/mobile but mobile typecheck is intentionally not run this phase (Phase 4 owns mobile). The union extension is forward-compatible — current mobile code does not pattern-match on format, so no breakage.

After completion, create `.planning/phases/02-web-viewer-shell-format-support/02-01-SUMMARY.md` recording:
- The exact migration filename and the constraint definition before/after.
- The exact `react-pdf` and `heic-decode` versions installed (paste from `apps/web/package.json` after install).
- The pdf.worker.min.mjs file size in bytes.
- A grep-line citation for each of the 16 CSS variables in globals.css.
- The CONTEXT.md DO NOT CHANGE strikethrough text and the new `## Waivers` block (verbatim).
- Any noteworthy issues during `supabase db push` (e.g., interactive prompt encountered, retried with --linked, etc.).
</output>
</content>
</invoke>