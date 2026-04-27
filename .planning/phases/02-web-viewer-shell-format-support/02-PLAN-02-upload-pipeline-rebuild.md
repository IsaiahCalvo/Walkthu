---
id: 02-02
title: Upload pipeline rebuild — signed-URL flow, new Server Actions, dropzone, progress, banner, Home-tab content
phase: 02
plan: 02
type: execute
wave: 2
depends_on: [02-01]
files_modified:
  - apps/web/src/app/actions.ts
  - apps/web/src/app/actions.test.ts
  - apps/web/src/lib/upload-flow.ts
  - apps/web/src/lib/upload-flow.test.ts
  - apps/web/src/components/upload/dropzone.tsx
  - apps/web/src/components/upload/progress-bar.tsx
  - apps/web/src/components/upload/upload-banner.tsx
  - apps/web/src/components/upload/upload-progress-overlay.tsx
  - apps/web/src/components/upload/home-tab-content.tsx
  - apps/web/src/app/page.tsx
autonomous: true
requirements:
  - FMT-01
  - FMT-02
  - FMT-04
  - FMT-05
  - VIEW-01
must_haves:
  truths:
    - "Uploading a PDF, PNG, JPG, or HEIC under 100 MB creates a walkthrough + first floor + floor_asset row, uploads bytes to Supabase Storage at the RLS-correct path, and returns { ok: true, walkthroughId, floorId } to the caller."
    - "Uploading an SVG is rejected pre-stream with the exact UI-SPEC copy `SVG isn't supported yet — try PDF, PNG, JPG, or HEIC` — no walkthrough or floor row is created."
    - "Uploading a file >100 MB is rejected pre-stream with the exact copy `File too large — 100 MB max.` — no walkthrough or floor row is created."
    - "On any mid-flow Server Action failure, no orphan rows OR orphan storage objects are left behind (best-effort cleanup runs)."
    - "Upload progress is reported via real bytes-uploaded percentage (XHR upload.onprogress), not a fake interval."
    - "uploadFloorPlan() in actions.ts no longer calls redirect() between Storage and DB writes — the CONC-01 root-cause is closed structurally."
    - "Home tab content renders the dropzone on the right rail (per UI-SPEC home-screen layout) AND the walkthroughs list on the left."
    - "On successful upload, the caller receives the walkthroughId so the tab shell (Plan 03) can openWalkthrough() it as a new tab — page.tsx no longer relies on `redirect(/walkthroughs/:id)` as the only path."
    - "SVG files (renamed or not) are rejected by both client-side prefix check AND server-side magic-byte check; no SVG byte ever lands in floor_assets."
  artifacts:
    - path: "apps/web/src/app/actions.ts"
      provides: "createSignedUploadUrlAction, registerFloorAssetAction, generateReadOnlyShareLinkAction (NEW); refactored uploadFloorPlan helper (no more mid-flow redirects)"
      exports: ["createSignedUploadUrlAction", "registerFloorAssetAction", "generateReadOnlyShareLinkAction", "createWalkthroughAction", "updateWalkthroughDetailsAction", "addFloorPlanAction", "inviteViewerAction"]
    - path: "apps/web/src/lib/upload-flow.ts"
      provides: "uploadAndCreateWalkthrough() client orchestrator — pre-validates → signed URL → XHR upload → register"
      exports: ["uploadAndCreateWalkthrough", "UploadProgress", "UploadResult"]
    - path: "apps/web/src/components/upload/dropzone.tsx"
      provides: "Dropzone component with idle/hover/dragging-over/file-selected/rejected states per UI-SPEC"
      contains: "data-testid=\"dropzone\""
    - path: "apps/web/src/components/upload/progress-bar.tsx"
      provides: "Real-percentage progress bar (0–100) using accent fill"
      contains: "data-testid=\"upload-progress-bar\""
    - path: "apps/web/src/components/upload/upload-banner.tsx"
      provides: "Inline error banner with destructive-bg + Retry button"
      contains: "data-testid=\"upload-error-banner\""
    - path: "apps/web/src/components/upload/upload-progress-overlay.tsx"
      provides: "Full-viewport overlay shown during in-flight upload (per UI-SPEC §Upload progress overlay)"
      contains: "data-testid=\"upload-progress-overlay\""
    - path: "apps/web/src/components/upload/home-tab-content.tsx"
      provides: "Authed Home tab — walkthroughs list + dropzone + reassure section"
      contains: "data-testid=\"home-tab-content\""
    - path: "apps/web/src/app/page.tsx"
      provides: "Server Component: fetches walkthroughs, renders <HomeTabContent> for authed, <UnauthedLanding> for unauthed"
      contains: "HomeTabContent"
  key_links:
    - from: "apps/web/src/lib/upload-flow.ts"
      to: "apps/web/src/app/actions.ts (createSignedUploadUrlAction, registerFloorAssetAction)"
      via: "server-action import"
      pattern: "createSignedUploadUrlAction|registerFloorAssetAction"
    - from: "apps/web/src/components/upload/dropzone.tsx"
      to: "apps/web/src/lib/upload-flow.ts"
      via: "uploadAndCreateWalkthrough call from onChange handler"
      pattern: "uploadAndCreateWalkthrough"
    - from: "apps/web/src/components/upload/home-tab-content.tsx"
      to: "apps/web/src/components/upload/dropzone.tsx + upload-banner + upload-progress-overlay"
      via: "JSX composition"
      pattern: "<Dropzone|<UploadBanner|<UploadProgressOverlay"
    - from: "apps/web/src/app/actions.ts (createSignedUploadUrlAction)"
      to: "supabase.storage.from('walkthrough-assets').createSignedUploadUrl(storagePath)"
      via: "Supabase Storage signed-upload-URL API"
      pattern: "createSignedUploadUrl"
user_setup: []
---

<objective>
Rebuild the upload pipeline end-to-end. Three reasons this is its own plan:

1. **CONC-01 root-cause fix.** The legacy `uploadFloorPlan` helper in `apps/web/src/app/actions.ts` calls `redirect()` between Storage and DB writes. `redirect()` throws a Next.js control-flow exception that aborts the rest of the action, leaving Storage with bytes and the DB with no row — the exact "silent drop" failure mode CONC-01 evidenced. Fix is structural: split bytes-upload from metadata-upload via Supabase signed-upload-URL + browser XHR; return `{ ok: false, reason }` shapes from new Server Actions instead of mid-flow redirects.
2. **D-05 polished rebuild UX.** The user explicitly chose "full polished rebuild," not minimal fix: drag-drop zone with all 5 states, real-percentage progress (XHR upload.onprogress, NOT fake intervals), inline error banner with Retry, pre-upload validation (D-08 — 100 MB cap + extension allowlist + SVG explicit reject).
3. **D-06 two-place upload.** Upload is exposed (a) on the Home tab (primary path: creates walkthrough → opens tab) and (b) inside an open walkthrough tab as "Add floor" (Plan 04 wires this second path; this plan covers the Home variant).

Purpose: This plan delivers FMT-01..05 (file-format support), FMT-04 (originals preserved — bytes go directly to Storage unchanged), and the upload half of VIEW-01 (Home tab content). Plan 04 (viewer) consumes the `walkthroughId` returned on successful upload to open the new walkthrough as a tab.

Output: One new client orchestrator (`upload-flow.ts`); three new Server Actions + a refactored `uploadFloorPlan` helper; six new client components (dropzone, progress-bar, upload-banner, upload-progress-overlay, home-tab-content, plus the `apps/web/src/app/page.tsx` rewrite); one rewired Home page that delegates authed content to `<HomeTabContent>`.
</objective>

<execution_context>
@$HOME/.claude/get-shit-done/workflows/execute-plan.md
@$HOME/.claude/get-shit-done/templates/summary.md
</execution_context>

<context>
@.planning/PROJECT.md
@.planning/ROADMAP.md
@.planning/REQUIREMENTS.md
@.planning/phases/02-web-viewer-shell-format-support/02-CONTEXT.md
@.planning/phases/02-web-viewer-shell-format-support/02-RESEARCH.md
@.planning/phases/02-web-viewer-shell-format-support/02-PATTERNS.md
@.planning/phases/02-web-viewer-shell-format-support/02-UI-SPEC.md
@.planning/phases/02-web-viewer-shell-format-support/02-01-SUMMARY.md
@AGENTS.md
@CLAUDE.md
@apps/web/src/app/actions.ts
@apps/web/src/app/page.tsx
@apps/web/src/lib/auth.ts
@apps/web/src/lib/floor-assets.ts
@apps/web/src/lib/walkthroughs.ts
@apps/web/src/utils/supabase/server.ts
@packages/shared/src/types.ts
@packages/shared/src/storage.ts
@packages/shared/src/naming.ts
@docs/mockups/home-screen.html

<interfaces>
<!-- Contracts this plan creates and downstream plans (03, 04, 05) consume. -->

From apps/web/src/lib/upload-flow.ts (NEW — this plan):
```typescript
export type UploadProgress = {
  percent: number;        // 0..100, integer
  bytesUploaded: number;
  bytesTotal: number;
};

export type UploadResult =
  | { ok: true; walkthroughId: string; floorId: string }
  | { ok: false; reason: string };

export async function uploadAndCreateWalkthrough(args: {
  file: File;
  onProgress: (p: UploadProgress) => void;
}): Promise<UploadResult>;
```

From apps/web/src/app/actions.ts (NEW exports — this plan):
```typescript
export type CreateSignedUploadUrlInput = {
  fileName: string;
  fileSize: number;
  fileType: string;
};

export type CreateSignedUploadUrlResult =
  | { ok: true; walkthroughId: string; floorId: string; assetId: string; uploadUrl: string; storagePath: string }
  | { ok: false; reason: string };

export async function createSignedUploadUrlAction(
  input: CreateSignedUploadUrlInput,
): Promise<CreateSignedUploadUrlResult>;

export type RegisterFloorAssetResult =
  | { ok: true }
  | { ok: false; reason: string };

export async function registerFloorAssetAction(input: {
  walkthroughId: string;
  floorId: string;
  assetId: string;
}): Promise<RegisterFloorAssetResult>;

export type GenerateReadOnlyShareLinkResult =
  | { ok: true; url: string }
  | { ok: false; reason: string };

export async function generateReadOnlyShareLinkAction(input: {
  walkthroughId: string;
}): Promise<GenerateReadOnlyShareLinkResult>;
```

From apps/web/src/components/upload/home-tab-content.tsx (NEW — this plan, consumed by Plan 03 + Plan 04):
```typescript
export function HomeTabContent({
  user,
  walkthroughs,
}: {
  user: { id: string; email: string | null };
  walkthroughs: Array<{ id: string; name: string; address: string | null; status: string; updated_at: string }>;
}): JSX.Element;
```

The Home tab card click handler is **NOT** a `<Link>` — it dispatches a custom event `walkthrough.open` with `{ walkthroughId, name }` detail. Plan 03's `<TabShell>` listens for that event and calls `openWalkthrough()`. This keeps `home-tab-content.tsx` decoupled from the tab-state hook (so this plan can ship before Plan 03 lands).

```typescript
// Pattern: component dispatches; tab shell listens
window.dispatchEvent(new CustomEvent('walkthrough.open', { detail: { walkthroughId, name } }));
```

From apps/web/src/lib/walkthroughs.ts (existing — read-only consumer):
```typescript
export type WalkthroughSummary = {
  id: string;
  name: string;
  address: string | null;
  status: string;
  updated_at: string;
  owner_id: string;
};
export async function getWalkthroughs(): Promise<WalkthroughSummary[]>;
```

From packages/shared/src/storage.ts (existing — pattern reference for `walkthroughStoragePath`):
```typescript
// Path shape: <ownerId>/<walkthroughId>/<kind>/<fileId>/v<version>/<filename>
// Owner-prefix is REQUIRED by the walkthrough_assets_owner_insert RLS policy
// (supabase/migrations/20260425153252_phase1_capture_schema.sql:579-584).
export function walkthroughStoragePath(args: {
  ownerId: string;
  walkthroughId: string;
  kind: 'source' | 'raster' | 'overhead';
  fileId: string;
  version: number;
  filename: string;
}): string;
```
</interfaces>
</context>

<tasks>

<task type="auto">
  <name>Task 1: Refactor actions.ts — add 3 new Server Actions, fix uploadFloorPlan, never redirect mid-flow</name>
  <files>apps/web/src/app/actions.ts</files>
  <read_first>
    - apps/web/src/app/actions.ts (full file — 213 lines; understand current shape so the refactor preserves the four existing exports verbatim where used)
    - apps/web/src/lib/auth.ts (lines 1–33 — `requireUser` and `getCurrentUser` shapes)
    - apps/web/src/lib/floor-assets.ts (Plan 01 updated this — uses `floorAssetFormatForFile` + `storagePathForFloorUpload`; the new actions consume both)
    - apps/web/src/utils/supabase/server.ts (full file — `createClient`)
    - packages/shared/src/storage.ts (lines 1–80 — `walkthroughStoragePath` exact path shape, version segment mandatory)
    - packages/shared/src/naming.ts (`deriveWalkthroughName` — derives "123 Main St" from "123 Main St.pdf")
    - .planning/phases/02-web-viewer-shell-format-support/02-RESEARCH.md §"Pitfall 1: Server Action redirect() aborts the rest of the action" (lines 548-560) — the structural CONC-01 fix
    - .planning/phases/02-web-viewer-shell-format-support/02-RESEARCH.md §"Code Examples Operation 1" lines 718-853 — the full reference implementation of createSignedUploadUrlAction + registerFloorAssetAction
    - .planning/phases/02-web-viewer-shell-format-support/02-PATTERNS.md §"apps/web/src/app/actions.ts (server actions — modify)" — split between form-driven actions (keep redirect) and client-orchestrator-driven (return result objects)
    - supabase/migrations/20260425153252_phase1_capture_schema.sql lines 555–595 (walkthrough-assets bucket config + walkthrough_assets_owner_insert RLS — the path's ownerId-first segment is enforced here, not optional)
  </read_first>
  <action>
    Rewrite `apps/web/src/app/actions.ts` to deliver the new exports listed in the `<interfaces>` block above. The existing four exports (`createWalkthroughAction`, `updateWalkthroughDetailsAction`, `addFloorPlanAction`, `inviteViewerAction`) MUST keep their current `(formData: FormData) => redirect(...)` shape — they are called from `<form action={...}>` in legacy pages and from the `<form action={inviteViewerAction}>` block inside Plan 04's share modal. Do NOT change their signatures.

    The three NEW exports (`createSignedUploadUrlAction`, `registerFloorAssetAction`, `generateReadOnlyShareLinkAction`) take typed object inputs and return discriminated-union results — never call `redirect()`.

    **Concrete implementation requirements (NO improvisation — these are derived directly from RESEARCH.md §Code Examples Operation 1 + Pitfall 1):**

    1. **Imports stay as-is** plus add `revalidatePath` (already imported), `randomUUID` (already imported), and the existing `requireUser` / `floorAssetFormatForFile` / `storagePathForFloorUpload` / `createClient`.

    2. **Add type exports at the top of the file** (after `"use server"`):
       ```typescript
       export type CreateSignedUploadUrlInput = {
         fileName: string;
         fileSize: number;
         fileType: string;
       };

       export type CreateSignedUploadUrlResult =
         | { ok: true; walkthroughId: string; floorId: string; assetId: string; uploadUrl: string; storagePath: string }
         | { ok: false; reason: string };

       export type RegisterFloorAssetResult = { ok: true } | { ok: false; reason: string };

       export type GenerateReadOnlyShareLinkResult =
         | { ok: true; url: string }
         | { ok: false; reason: string };
       ```

    3. **`createSignedUploadUrlAction(input)`** — full sequence:
       a. `const user = await requireUser();` and `const supabase = await createClient();` at the top.
       b. Validate `input.fileSize > 0` else return `{ ok: false, reason: "Empty file" }`.
       c. Validate `input.fileSize <= 100 * 1024 * 1024` else return `{ ok: false, reason: "File too large — 100 MB max." }`.
       d. **Re-derive format SERVER-SIDE** by calling `floorAssetFormatForFile({ name: input.fileName, type: input.fileType } as File)`. Catch the `RangeError` (Plan 01 added this branch) and return `{ ok: false, reason: e.message }`. Special-case the SVG message — if the lowercased fileName ends with `.svg` OR `input.fileType === "image/svg+xml"`, return `{ ok: false, reason: "SVG isn't supported yet — try PDF, PNG, JPG, or HEIC" }` instead of the generic RangeError text. Do NOT trust `input.fileType` for routing decisions — always re-derive from filename.
       e. Generate three UUIDs: `walkthroughId`, `floorId`, `assetId`.
       f. Compute `storagePath = storagePathForFloorUpload({ ownerId: user.id, walkthroughId, assetId, kind: "source", file: { name: input.fileName, type: input.fileType } as File });`.
       g. Compute `name = deriveWalkthroughName({ fileName: input.fileName });` for both walkthrough.name and floor.name.
       h. **Insert metadata rows BEFORE generating the signed URL** so a CHECK / RLS rejection cannot leave an orphan storage object. Order: `walkthroughs` → `floors` → `floor_assets`. After each insert, on error: roll back the previously-inserted rows in REVERSE order (best-effort `.delete().eq("id", X).eq("owner_id", user.id)`) then return `{ ok: false, reason: error.message }`.
       i. Walkthrough insert payload: `{ id: walkthroughId, owner_id: user.id, client_id: randomUUID(), name, address: null, status: "field-ready" }`.
       j. Floor insert payload: `{ id: floorId, owner_id: user.id, walkthrough_id: walkthroughId, client_id: randomUUID(), name, level_index: 0 }`.
       k. Floor_asset insert payload: `{ id: assetId, owner_id: user.id, walkthrough_id: walkthroughId, floor_id: floorId, client_id: randomUUID(), kind: "source", format, storage_path: storagePath, original_filename: input.fileName }`.
       l. **After the three inserts succeed**, call `await supabase.storage.from("walkthrough-assets").createSignedUploadUrl(storagePath)`. On error: roll back ALL THREE inserts (`floor_assets` → `floors` → `walkthroughs`) in reverse order, return `{ ok: false, reason: signErr?.message ?? "Failed to create signed upload URL" }`.
       m. Return `{ ok: true, walkthroughId, floorId, assetId, uploadUrl: data.signedUrl, storagePath }`.

       **DO NOT call `revalidatePath` here** — the walkthrough is not yet "complete" until the bytes upload succeeds in `registerFloorAssetAction`. Premature revalidation would cause the Home tab to show the in-flight walkthrough before its asset is uploaded.

    4. **`registerFloorAssetAction(input)`** — sequence:
       a. `const user = await requireUser();` and `const supabase = await createClient();`.
       b. **Server-side magic-byte SVG check (BLOCKER 2 — belt-and-suspenders complement to client `sniffSvgPrefix`).** Look up the storage path for `input.assetId` via `select storage_path from floor_assets where id = $1 and owner_id = $2 limit 1`. Then download the first 64 bytes:

          ```typescript
          const { data: assetRow } = await supabase
            .from("floor_assets")
            .select("storage_path")
            .eq("id", input.assetId)
            .eq("owner_id", user.id)
            .maybeSingle();
          if (!assetRow) return { ok: false, reason: "Asset not found." };

          // Range-limited download — `download` returns the full Blob, but
          // 64 bytes round-trips fine for any realistic file. If a future
          // perf concern requires Range, switch to a signed URL + fetch with
          // `Range: bytes=0-63`.
          const { data: blob, error: dlErr } = await supabase
            .storage
            .from("walkthrough-assets")
            .download(assetRow.storage_path);
          if (dlErr || !blob) {
            return { ok: false, reason: dlErr?.message ?? "Failed to read uploaded bytes." };
          }
          const head = await blob.slice(0, 64).arrayBuffer();
          const text = new TextDecoder("utf-8", { fatal: false }).decode(head);
          const SVG_PREFIX_RE = /^\s*(<\?xml[^>]*\?>\s*)?(<!DOCTYPE\s+svg[^>]*>\s*)?<svg\b/i;
          if (SVG_PREFIX_RE.test(text)) {
            // Delete the storage object FIRST, then return rejection — never insert
            // a `floor_assets` row for SVG content.
            await supabase.storage.from("walkthrough-assets").remove([assetRow.storage_path]);
            // Also roll back the metadata rows from createSignedUploadUrlAction
            // (best-effort — order: floor_assets → floors → walkthroughs).
            await supabase.from("floor_assets").delete().eq("id", input.assetId).eq("owner_id", user.id);
            await supabase.from("floors").delete().eq("id", input.floorId).eq("owner_id", user.id);
            await supabase.from("walkthroughs").delete().eq("id", input.walkthroughId).eq("owner_id", user.id);
            return {
              ok: false,
              reason: "Upload rejected: SVG content detected.",
            };
          }
          ```

          The check runs ON the storage object (not the client-supplied bytes) — it cannot be bypassed by a malicious client. Residual risk: an attacker who tampers with the storage object between PUT and registerFloorAssetAction read (race window <1s, RLS-scoped to attacker's own folder) could swap a benign file for an SVG before the sniff. This is documented in the threat model T-02-02-07.
       c. Update `floors` row: `await supabase.from("floors").update({ active_asset_id: input.assetId }).eq("id", input.floorId).eq("owner_id", user.id);`. **This is the line-206 bug fix from the legacy code** — the legacy `uploadFloorPlan` only set `active_asset_id` for non-PDF formats (line 206: `if (format !== "pdf")`). The new code sets it unconditionally. PDF floors need a non-null `active_asset_id` so `getWalkthroughDetails` can pick the source asset (`floor.floor_assets.find((asset) => asset.id === floor.active_asset_id)` per legacy walkthroughs page lines 75-78).
       d. On error: return `{ ok: false, reason: error.message }`. Do NOT redirect.
       e. On success: `revalidatePath("/")` (so the Home tab list refreshes when the user returns to it) and `revalidatePath(`/walkthroughs/${input.walkthroughId}`)` (so deep-links pick up the new asset). Return `{ ok: true }`.

       **Test (Vitest stubbed integration) — `apps/web/src/app/actions.test.ts`.** Mock `createClient()` to return a stubbed `from(...)/.select/.eq/.maybeSingle` chain plus `storage.from(...).download/.remove`. Drive a scenario where `download(...)` resolves with `new Blob(["<svg></svg>"])` and assert: `remove` was called with the storage path; `floor_assets.delete` was called for the assetId; the action returned `{ ok: false, reason: "Upload rejected: SVG content detected." }`; NO `floors.update` for `active_asset_id` was called. (If end-to-end Supabase integration is too heavy in this milestone, the stubbed-mock test is acceptable per the checker — flag as a CONCERN in 02-VERIFICATION.md alongside the manual smoke.)

    5. **`generateReadOnlyShareLinkAction(input)`** — minimal Phase 2 scope:
       a. `const user = await requireUser();` and `const supabase = await createClient();`.
       b. Confirm the walkthrough is owned by the user: `const { data, error } = await supabase.from("walkthroughs").select("id").eq("id", input.walkthroughId).eq("owner_id", user.id).maybeSingle();`. If `error || !data` return `{ ok: false, reason: "Walkthrough not found." }`.
       c. The "read-only link" in Phase 2 is just the deep-link URL — `https://<host>/walkthroughs/<id>`. There is NO server-side share-token table mutation in Phase 2 (CONC-02/CONC-03 RLS rewrite is Phase 6; per CONTEXT.md `## Deferred`). Compose the URL as: `const base = process.env.NEXT_PUBLIC_APP_URL ?? "";` and `const url = \`${base}/walkthroughs/${input.walkthroughId}\`;`. If `NEXT_PUBLIC_APP_URL` is unset, return `{ ok: false, reason: "App URL not configured." }` so the modal surfaces the misconfiguration immediately rather than copying a relative path. Actual sharing semantics (RLS, expiry, access logs) land in Phase 6 + v2 SHARE-01/02.
       d. Return `{ ok: true, url }`.

    6. **Refactor the existing `uploadFloorPlan` HELPER** (the inner async function on line 147) — it remains as a **shim** for the existing form-driven `createWalkthroughAction` and `addFloorPlanAction` ONLY. The new plan-02 dropzone does NOT call it. Inside the helper, replace the four mid-flow `redirect(...)` calls (lines 168, 183, 201, and the one in `createWalkthroughAction` at line 38) with `throw new Error(...)` followed by re-throw at the call site. This way `createWalkthroughAction` and `addFloorPlanAction` (the form-driven flows) catch the error and convert to a single redirect at the very end:

       Concrete pattern for `createWalkthroughAction`:

       ```typescript
       export async function createWalkthroughAction(formData: FormData) {
         const user = await requireUser();
         const supabase = await createClient();
         const floorPlan = formData.get("floorPlan");

         if (!(floorPlan instanceof File) || floorPlan.size === 0) {
           redirect("/?error=Choose%20a%20PDF%20or%20image%20to%20start");
         }

         try {
           const name = deriveWalkthroughName({ fileName: floorPlan.name });

           const { data: walkthrough, error } = await supabase
             .from("walkthroughs")
             .insert({
               owner_id: user.id,
               client_id: randomUUID(),
               name,
               address: null,
               status: "field-ready",
             })
             .select("id")
             .single();

           if (error || !walkthrough) {
             throw new Error(error?.message ?? "Create failed");
           }

           await supabase.from("node_types").insert({
             owner_id: user.id,
             walkthrough_id: walkthrough.id,
             client_id: randomUUID(),
             name: "Default",
             color: "#2563eb",
           });

           await uploadFloorPlan({
             userId: user.id,
             walkthroughId: walkthrough.id,
             floorName: name,
             file: floorPlan,
             levelIndex: 0,
           });

           revalidatePath("/");
           redirect(`/walkthroughs/${walkthrough.id}`);
         } catch (err) {
           // redirect() throws — re-throw so Next.js handles the redirect
           if (err instanceof Error && err.message.includes("NEXT_REDIRECT")) throw err;
           const reason = err instanceof Error ? err.message : "Create failed";
           redirect(`/?error=${encodeURIComponent(reason)}`);
         }
       }
       ```

       Note the `if (err.message.includes("NEXT_REDIRECT")) throw err;` — `redirect()` throws an exception with that internal marker; we need to let Next.js's framework handler catch it (this is the canonical Next 16 pattern from `node_modules/next/dist/docs/01-app/01-getting-started/07-mutating-data.md`).

    7. Inside the `uploadFloorPlan` helper (the inner one), replace ALL `redirect(...)` calls on lines 168, 183, 201 with `throw new Error(uploadError.message ?? "Upload failed")` etc. Then update the line-206 PDF branch — `if (format !== "pdf")` becomes unconditional `await supabase.from("floors").update({ active_asset_id: assetId }).eq("id", floorId).eq("owner_id", input.userId);`. (PDFs are now treated consistently with images per RESEARCH.md §Q5 Open Question 5.)

    8. Wrap `addFloorPlanAction` body in the same try/catch + final `redirect` pattern as `createWalkthroughAction` so its `uploadFloorPlan` invocation no longer aborts mid-flow.

    9. Leave `updateWalkthroughDetailsAction` and `inviteViewerAction` untouched — they already use the `redirect()` pattern only at the end of their happy paths or after a single error check. They are NOT call-paths to `uploadFloorPlan`.
  </action>
  <verify>
    <automated>node -e "const c = require('fs').readFileSync('apps/web/src/app/actions.ts','utf8'); const required = ['createSignedUploadUrlAction','registerFloorAssetAction','generateReadOnlyShareLinkAction','createWalkthroughAction','updateWalkthroughDetailsAction','addFloorPlanAction','inviteViewerAction']; const missing = required.filter(s => !new RegExp('export async function ' + s).test(c) && !new RegExp('export\\\\s+(?:async\\\\s+)?function ' + s).test(c)); if (missing.length) { console.error('Missing exports:', missing); process.exit(1); } if (!/createSignedUploadUrl\\(storagePath\\)/.test(c)) { console.error('createSignedUploadUrl call not found'); process.exit(1); } /* SVG-rejection copy is checked via a separate `grep -F` step chained after this node script (node -e regex with embedded apostrophe is fragile under bash quoting). */ if (!/100 MB max/.test(c)) { console.error('100 MB max copy missing'); process.exit(1); } if (!/active_asset_id/.test(c)) { console.error('active_asset_id update missing'); process.exit(1); } console.log('OK actions.ts'); " && grep -F "SVG isn't supported yet" apps/web/src/app/actions.ts >/dev/null || { echo 'missing SVG rejection message in actions.ts'; exit 1; } && npm --workspace=@walkthrough/web run typecheck</automated>
  </verify>
  <done>
    - `apps/web/src/app/actions.ts` exports all 7 server actions (4 existing + 3 new).
    - `createSignedUploadUrlAction` re-derives format server-side via `floorAssetFormatForFile`, validates size ≤100MB, inserts the three metadata rows before generating the signed URL, and rolls back on any failure.
    - `registerFloorAssetAction` updates `floors.active_asset_id = assetId` unconditionally (line-206 PDF special-case is removed).
    - `generateReadOnlyShareLinkAction` returns the deep-link URL composed from `NEXT_PUBLIC_APP_URL`.
    - The internal `uploadFloorPlan` helper no longer calls `redirect()` mid-flow — it throws `Error` instead, and the form-driven actions wrap the call in try/catch + final `redirect`.
    - `npm --workspace=@walkthrough/web run typecheck` exits 0.
    - `grep -n "createSignedUploadUrl(storagePath)" apps/web/src/app/actions.ts` finds the call.
    - `grep -n "100 MB max" apps/web/src/app/actions.ts` finds the size-validation copy.
  </done>
</task>

<task type="auto">
  <name>Task 1.5: Client-side SVG magic-byte prefix check in upload-flow.ts (BLOCKER 2 mitigation)</name>
  <files>apps/web/src/lib/upload-flow.ts, apps/web/src/lib/upload-flow.test.ts</files>
  <read_first>
    - apps/web/src/lib/upload-flow.ts (the file Task 2 will write — this task adds an additional pre-flight check before `createSignedUploadUrlAction`)
    - .planning/phases/02-web-viewer-shell-format-support/02-RESEARCH.md §"Open Questions (RESOLVED)" Q-equivalent / threat model background — the SVG XSS / file-confusion class
    - .planning/phases/02-web-viewer-shell-format-support/02-PLAN-02-upload-pipeline-rebuild.md `<threat_model>` T-02-02-07 (the upgraded mitigation this task implements client-side)
  </read_first>
  <action>
    **Goal:** Before any network request, read the first 64 bytes of the user-supplied File and reject if the prefix decodes to anything matching the SVG magic-byte regex. This prevents an attacker from renaming `evil.svg` to `evil.png` (with `Content-Type: image/png`) and slipping past the extension/MIME-only checks.

    **Step 1 — Add a `sniffSvgPrefix(file: File): Promise<boolean>` helper to `apps/web/src/lib/upload-flow.ts` (place it ABOVE `uploadAndCreateWalkthrough`):**

    ```typescript
    /**
     * Read the first 64 bytes of `file` and return true if the prefix decodes to
     * something resembling an SVG document. Belt-and-suspenders complement to the
     * extension-based reject in `uploadAndCreateWalkthrough` — defends against
     * `evil.svg` renamed to `evil.png` with a spoofed `Content-Type`.
     *
     * Server-side `registerFloorAssetAction` runs the same regex against the
     * uploaded storage object before inserting the floor_assets row.
     */
    const SVG_PREFIX_RE = /^\s*(<\?xml[^>]*\?>\s*)?(<!DOCTYPE\s+svg[^>]*>\s*)?<svg\b/i;

    async function sniffSvgPrefix(file: File): Promise<boolean> {
      const head = file.slice(0, 64);
      const buf = await head.arrayBuffer();
      // UTF-8 lossy decode — non-text bytes become replacement chars, which can
      // never satisfy the regex (regex requires `<svg` ASCII bytes near the start).
      const text = new TextDecoder("utf-8", { fatal: false }).decode(buf);
      return SVG_PREFIX_RE.test(text);
    }
    ```

    **Step 2 — Call `sniffSvgPrefix` inside `uploadAndCreateWalkthrough` BEFORE `createSignedUploadUrlAction`:**

    Add this block AFTER the existing `if (file.size > MAX_BYTES)` check and BEFORE `const prep = await createSignedUploadUrlAction(...)`:

    ```typescript
      // Belt-and-suspenders: catch SVG content even when the extension/MIME lies.
      // Server-side `registerFloorAssetAction` repeats this check on the uploaded bytes.
      if (await sniffSvgPrefix(file)) {
        return {
          ok: false,
          reason: "SVG files aren't supported. Please upload a PDF, PNG, JPG, or HEIC.",
        };
      }
    ```

    The error `reason` is the user-facing copy. The internal discriminator (used in tests) is `unsupported_format` — wire this by extending `UploadResult`:

    ```typescript
    export type UploadResult =
      | { ok: true; walkthroughId: string; floorId: string }
      | { ok: false; reason: string; code?: "unsupported_format" | "too_large" | "empty" | "network" | "server" };
    ```

    Update the SVG, the existing extension reject, and the new prefix-sniff branches to set `code: "unsupported_format"`. Update the size check to set `code: "too_large"`. Update the empty-file check to set `code: "empty"`.

    **Step 3 — Write `apps/web/src/lib/upload-flow.test.ts` (Vitest).**

    The test runs in a jsdom environment (`apps/web/vitest.config.ts` should already be jsdom from prior phases; if not, add it). Use `Blob`/`File` constructors to synthesize fixtures and call `uploadAndCreateWalkthrough` with a mocked `createSignedUploadUrlAction` + `registerFloorAssetAction` (vi.mock the `@/app/actions` module).

    Required test cases:

    | # | Fixture | Filename | MIME | Expected | Reason |
    |---|---------|----------|------|----------|--------|
    | a | `<svg xmlns="...">...</svg>` | `floor.svg` | `image/svg+xml` | `ok: false, code: "unsupported_format"` | extension reject (SVG path) |
    | b | `<svg ...>` | `evil.png` | `image/png` | `ok: false, code: "unsupported_format"` | prefix sniff catches renamed SVG |
    | c | `<?xml version="1.0"?><svg ...>` | `evil.png` | `image/png` | `ok: false, code: "unsupported_format"` | XML preamble + svg |
    | d | `<!DOCTYPE svg ...><svg ...>` | `evil.png` | `image/png` | `ok: false, code: "unsupported_format"` | DOCTYPE + svg |
    | e | `\x89PNG\r\n\x1a\n` + 60 zero bytes | `legit.png` | `image/png` | proceeds past sniff (verify mocked actions called) | real PNG |
    | f | `\xff\xd8\xff\xe0` + 60 zero bytes | `legit.jpg` | `image/jpeg` | proceeds past sniff | real JPEG |
    | g | `%PDF-1.7\n` + 56 zero bytes | `legit.pdf` | `application/pdf` | proceeds past sniff | real PDF |
    | h | 4 zero bytes + `ftypheic` + 52 zero bytes | `legit.heic` | `image/heic` | proceeds past sniff | HEIC ftyp box at offset 4 |

    Concrete test skeleton:

    ```typescript
    import { describe, it, expect, vi, beforeEach } from "vitest";

    vi.mock("@/app/actions", () => ({
      createSignedUploadUrlAction: vi.fn(),
      registerFloorAssetAction: vi.fn(),
    }));

    import { uploadAndCreateWalkthrough } from "./upload-flow";
    import {
      createSignedUploadUrlAction,
      registerFloorAssetAction,
    } from "@/app/actions";

    function makeFile(bytes: Uint8Array | string, name: string, type: string): File {
      const b = typeof bytes === "string" ? new TextEncoder().encode(bytes) : bytes;
      return new File([b], name, { type });
    }

    describe("uploadAndCreateWalkthrough — SVG prefix sniff", () => {
      beforeEach(() => {
        vi.clearAllMocks();
        // Mock the network half so success paths don't fail; the SVG cases must
        // never reach these.
        (createSignedUploadUrlAction as any).mockResolvedValue({
          ok: false, reason: "should-not-be-called",
        });
        (registerFloorAssetAction as any).mockResolvedValue({ ok: true });
      });

      it("rejects plain <svg ...> renamed as .png", async () => {
        const file = makeFile("<svg xmlns=\"http://www.w3.org/2000/svg\"></svg>", "evil.png", "image/png");
        const out = await uploadAndCreateWalkthrough({ file, onProgress: () => {} });
        expect(out.ok).toBe(false);
        expect((out as any).code).toBe("unsupported_format");
        expect(createSignedUploadUrlAction).not.toHaveBeenCalled();
      });

      it("rejects <?xml ...?><svg> renamed as .png", async () => {
        const file = makeFile("<?xml version=\"1.0\"?><svg></svg>", "evil.png", "image/png");
        const out = await uploadAndCreateWalkthrough({ file, onProgress: () => {} });
        expect(out.ok).toBe(false);
        expect((out as any).code).toBe("unsupported_format");
      });

      it("rejects <!DOCTYPE svg><svg> renamed as .png", async () => {
        const file = makeFile("<!DOCTYPE svg PUBLIC \"\"><svg></svg>", "evil.png", "image/png");
        const out = await uploadAndCreateWalkthrough({ file, onProgress: () => {} });
        expect(out.ok).toBe(false);
        expect((out as any).code).toBe("unsupported_format");
      });

      it("rejects .svg by extension (existing path)", async () => {
        const file = makeFile("<svg></svg>", "floor.svg", "image/svg+xml");
        const out = await uploadAndCreateWalkthrough({ file, onProgress: () => {} });
        expect(out.ok).toBe(false);
        expect((out as any).code).toBe("unsupported_format");
      });

      it("accepts a real PNG (89 50 4E 47 magic)", async () => {
        const png = new Uint8Array(64);
        png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
        const file = makeFile(png, "legit.png", "image/png");
        await uploadAndCreateWalkthrough({ file, onProgress: () => {} });
        expect(createSignedUploadUrlAction).toHaveBeenCalledTimes(1);
      });

      it("accepts a real JPEG (FF D8 FF E0 magic)", async () => {
        const jpg = new Uint8Array(64);
        jpg.set([0xff, 0xd8, 0xff, 0xe0], 0);
        const file = makeFile(jpg, "legit.jpg", "image/jpeg");
        await uploadAndCreateWalkthrough({ file, onProgress: () => {} });
        expect(createSignedUploadUrlAction).toHaveBeenCalledTimes(1);
      });

      it("accepts a real PDF (%PDF- magic)", async () => {
        const pdf = new TextEncoder().encode("%PDF-1.7\n" + "\0".repeat(56));
        const file = makeFile(pdf, "legit.pdf", "application/pdf");
        await uploadAndCreateWalkthrough({ file, onProgress: () => {} });
        expect(createSignedUploadUrlAction).toHaveBeenCalledTimes(1);
      });

      it("accepts a real HEIC (ftyp box at offset 4)", async () => {
        const heic = new Uint8Array(64);
        // bytes 0-3: box size (irrelevant for sniff); bytes 4-11: 'ftypheic'
        const ftyp = new TextEncoder().encode("ftypheic");
        heic.set(ftyp, 4);
        const file = makeFile(heic, "legit.heic", "image/heic");
        await uploadAndCreateWalkthrough({ file, onProgress: () => {} });
        expect(createSignedUploadUrlAction).toHaveBeenCalledTimes(1);
      });
    });
    ```
  </action>
  <verify>
    <automated>npm --workspace=@walkthrough/web exec -- vitest run src/lib/upload-flow.test.ts && grep -E "<svg\\\\b" apps/web/src/lib/upload-flow.ts >/dev/null || { echo 'missing client-side SVG sniff regex in upload-flow.ts'; exit 1; } && grep -F "sniffSvgPrefix" apps/web/src/lib/upload-flow.ts >/dev/null || { echo 'missing sniffSvgPrefix helper in upload-flow.ts'; exit 1; } && grep -E "file\\.slice\\(0, ?64\\)" apps/web/src/lib/upload-flow.ts >/dev/null || { echo 'missing file.slice(0, 64) call in upload-flow.ts'; exit 1; } && echo 'OK upload-flow client sniff'</automated>
  </verify>
  <done>
    - `apps/web/src/lib/upload-flow.ts` defines `sniffSvgPrefix` reading the first 64 bytes; `uploadAndCreateWalkthrough` calls it before `createSignedUploadUrlAction`.
    - `apps/web/src/lib/upload-flow.test.ts` covers all 8 cases (a-h) listed above; all pass.
    - The SVG-rejection branches set `code: "unsupported_format"` on the `UploadResult`.
  </done>
</task>

<task type="auto">
  <name>Task 2: Write upload-flow.ts client orchestrator + the 4 upload UI components</name>
  <files>apps/web/src/lib/upload-flow.ts, apps/web/src/components/upload/dropzone.tsx, apps/web/src/components/upload/progress-bar.tsx, apps/web/src/components/upload/upload-banner.tsx, apps/web/src/components/upload/upload-progress-overlay.tsx</files>
  <read_first>
    - apps/web/src/app/actions.ts (the file Task 1 just rewrote — confirm `createSignedUploadUrlAction` and `registerFloorAssetAction` signatures match the `<interfaces>` block)
    - .planning/phases/02-web-viewer-shell-format-support/02-RESEARCH.md §"Code Examples Operation 1" lines 644-715 (the full `uploadAndCreateWalkthrough` reference implementation)
    - .planning/phases/02-web-viewer-shell-format-support/02-RESEARCH.md §"Don't Hand-Roll" table → "Drag-drop file zone" + "Upload progress" rows (the trap is forgetting `event.preventDefault()` in `onDragOver`)
    - .planning/phases/02-web-viewer-shell-format-support/02-RESEARCH.md §"Pitfall 9: Tab state corrupted by older localStorage shape" — irrelevant here but informs the same versioning discipline for any local cache
    - .planning/phases/02-web-viewer-shell-format-support/02-UI-SPEC.md §"Dropzone" interaction states table (idle / hover / dragging-over / file-selected / pre-validation-rejected)
    - .planning/phases/02-web-viewer-shell-format-support/02-UI-SPEC.md §"Upload error banner" copy table (every failure has an exact verbatim message — DO NOT improvise copy)
    - .planning/phases/02-web-viewer-shell-format-support/02-UI-SPEC.md §"Upload progress overlay" interaction table
    - .planning/phases/02-web-viewer-shell-format-support/02-UI-SPEC.md §"Upload card" copy table (heading "Start a new walkthrough", description, dropzone primary "Drop a file here, or click to browse", file-types hint ".pdf · .jpg · .png · .heic", primary CTA "Open walkthrough", reassure heading "What happens next" + 3 bullets)
    - docs/mockups/home-screen.html (visual canon — extract dropzone exact pixel sizes if needed)
    - .planning/phases/02-web-viewer-shell-format-support/02-PATTERNS.md §"apps/web/src/components/upload/dropzone.tsx" + §"apps/web/src/components/upload/upload-banner.tsx"
  </read_first>
  <action>
    **Step 1 — Write `apps/web/src/lib/upload-flow.ts`.**

    File starts with `"use client"`. Implement `uploadAndCreateWalkthrough` per the `<interfaces>` block + RESEARCH.md §Code Examples Operation 1. Concrete structure:

    ```typescript
    "use client";

    import {
      createSignedUploadUrlAction,
      registerFloorAssetAction,
    } from "@/app/actions";

    export type UploadProgress = {
      percent: number;
      bytesUploaded: number;
      bytesTotal: number;
    };

    export type UploadResult =
      | { ok: true; walkthroughId: string; floorId: string }
      | { ok: false; reason: string };

    const SUPPORTED_EXTENSIONS = ["pdf", "png", "jpg", "jpeg", "heic"] as const;
    const MAX_BYTES = 100 * 1024 * 1024;

    export async function uploadAndCreateWalkthrough({
      file,
      onProgress,
    }: {
      file: File;
      onProgress: (p: UploadProgress) => void;
    }): Promise<UploadResult> {
      // Pre-upload validation (D-08 — fast-fail before any network)
      const ext = file.name.split(".").pop()?.toLowerCase() ?? "";

      if (ext === "svg") {
        return {
          ok: false,
          reason: "SVG isn't supported yet — try PDF, PNG, JPG, or HEIC",
        };
      }
      if (!SUPPORTED_EXTENSIONS.includes(ext as (typeof SUPPORTED_EXTENSIONS)[number])) {
        return {
          ok: false,
          reason: "That file type isn't supported — try PDF, PNG, JPG, or HEIC.",
        };
      }
      if (file.size <= 0) {
        return { ok: false, reason: "Empty file" };
      }
      if (file.size > MAX_BYTES) {
        return { ok: false, reason: "File too large — 100 MB max." };
      }

      // Step 1: Server Action creates metadata rows + returns signed upload URL
      const prep = await createSignedUploadUrlAction({
        fileName: file.name,
        fileSize: file.size,
        fileType: file.type,
      });
      if (!prep.ok) return { ok: false, reason: prep.reason };

      // Step 2: Browser → Storage direct PUT via XHR (gives us upload progress)
      try {
        await new Promise<void>((resolve, reject) => {
          const xhr = new XMLHttpRequest();
          xhr.open("PUT", prep.uploadUrl, true);
          xhr.setRequestHeader(
            "Content-Type",
            file.type || "application/octet-stream",
          );
          xhr.upload.onprogress = (e) => {
            if (e.lengthComputable) {
              onProgress({
                percent: Math.round((e.loaded / e.total) * 100),
                bytesUploaded: e.loaded,
                bytesTotal: e.total,
              });
            }
          };
          xhr.onload = () =>
            xhr.status >= 200 && xhr.status < 300
              ? resolve()
              : reject(
                  new Error(
                    `Upload failed: ${xhr.status} ${xhr.statusText || ""}`.trim(),
                  ),
                );
          xhr.onerror = () => reject(new Error("Upload failed — check your connection."));
          xhr.ontimeout = () => reject(new Error("Upload session expired — try again."));
          xhr.send(file);
        });
      } catch (err) {
        const reason = err instanceof Error ? err.message : "Upload failed";
        return { ok: false, reason };
      }

      // Step 3: Server Action registers the asset (sets floors.active_asset_id)
      const finalize = await registerFloorAssetAction({
        walkthroughId: prep.walkthroughId,
        floorId: prep.floorId,
        assetId: prep.assetId,
      });
      if (!finalize.ok) {
        return {
          ok: false,
          reason: `Couldn't open the walkthrough — your file uploaded, try again. (${finalize.reason})`,
        };
      }

      return {
        ok: true,
        walkthroughId: prep.walkthroughId,
        floorId: prep.floorId,
      };
    }
    ```

    The `SUPPORTED_EXTENSIONS` literal-tuple and the `ext === "svg"` early return cover D-09 (explicit SVG copy) without falling through to the generic "unsupported" message.

    **Step 2 — Write `apps/web/src/components/upload/dropzone.tsx`.**

    `'use client'` component. Renders the dashed dropzone region per UI-SPEC §Dropzone. Receives:

    ```typescript
    type DropzoneProps = {
      variant: "home" | "in-walkthrough";
      onFilePicked: (file: File) => void;
      disabled?: boolean;
    };
    ```

    States (use a small `useState` enum: `'idle' | 'dragging-over' | 'file-selected'`; `'pre-validation-rejected'` is rendered via the parent's banner, not internal to dropzone):

    - **idle**: dashed border, `border-2 border-dashed border-[var(--border-2)] bg-[#11141a]`, dropzone primary "Drop a file here, or click to browse", secondary "PDF (multi-page floors), image, or aerial shot", file-types hint ".pdf · .jpg · .png · .heic" (use `{' · '}` JSX expression — Pitfall 8 dodge).
    - **dragging-over**: same as hover via Tailwind hover state — `border-[var(--accent)] bg-[var(--accent-bg-hover)]`. Track via `useState('dragging-over')` toggled by `onDragEnter` / `onDragLeave` (with the Drawboard-style `dragOverCounter` to avoid leave-on-child-element flicker).
    - **file-selected**: dropzone retains idle border, render a card BELOW the zone showing `{size} · will be named "{derivedName}"` plus a `×` button to clear (UI-SPEC copy). Card chrome: `bg-[var(--accent-bg-hover)] border-[#1e3a5f]`.

    Implementation skeleton:
    ```tsx
    "use client";

    import { useRef, useState } from "react";
    import { deriveWalkthroughName } from "@walkthrough/shared";

    function formatBytes(n: number): string {
      if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
      return `${(n / 1024 / 1024).toFixed(1)} MB`;
    }

    type DropzoneProps = {
      variant: "home" | "in-walkthrough";
      onFilePicked: (file: File) => void;
      disabled?: boolean;
    };

    export function Dropzone({ variant, onFilePicked, disabled }: DropzoneProps) {
      const inputRef = useRef<HTMLInputElement>(null);
      const [dragDepth, setDragDepth] = useState(0);
      const [selected, setSelected] = useState<File | null>(null);
      const isDragging = dragDepth > 0;

      function handleFile(file: File) {
        setSelected(file);
        onFilePicked(file);
      }

      return (
        <div
          data-testid="dropzone"
          data-variant={variant}
          data-state={isDragging ? "dragging-over" : selected ? "file-selected" : "idle"}
          onDragEnter={(e) => {
            e.preventDefault();
            setDragDepth((d) => d + 1);
          }}
          onDragOver={(e) => {
            e.preventDefault(); // CRITICAL — without this, drop never fires (RESEARCH.md "Don't Hand-Roll" trap)
          }}
          onDragLeave={(e) => {
            e.preventDefault();
            setDragDepth((d) => Math.max(0, d - 1));
          }}
          onDrop={(e) => {
            e.preventDefault();
            setDragDepth(0);
            const file = e.dataTransfer.files?.[0];
            if (file) handleFile(file);
          }}
          onClick={() => inputRef.current?.click()}
          className={`
            relative cursor-pointer rounded-lg border-2 border-dashed
            px-4 py-8 text-center transition-colors
            ${isDragging
              ? "border-[var(--accent)] bg-[var(--accent-bg-hover)]"
              : "border-[var(--border-2)] bg-[#11141a] hover:border-[var(--accent)] hover:bg-[var(--accent-bg-hover)]"}
            ${disabled ? "pointer-events-none opacity-50" : ""}
          `}
        >
          <input
            ref={inputRef}
            type="file"
            className="sr-only"
            accept="application/pdf,image/png,image/jpeg,image/heic,image/heif,.pdf,.png,.jpg,.jpeg,.heic"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) handleFile(file);
            }}
          />
          <div className="text-[36px]">⬆</div>
          <p className="mt-3 text-[13px] font-semibold text-[var(--text-primary)]">
            Drop a file here, or click to browse
          </p>
          <p className="mt-1 text-[12px] text-[var(--text-muted)]">
            PDF (multi-page floors), image, or aerial shot
          </p>
          <p className="mt-2 text-[12px] text-[var(--text-muted)]">
            .pdf{' · '}.jpg{' · '}.png{' · '}.heic
          </p>
          {selected ? (
            <div className="mt-4 rounded-lg border border-[#1e3a5f] bg-[var(--accent-bg-hover)] px-4 py-3 text-left text-[13px] text-[var(--text-primary)]">
              <button
                type="button"
                aria-label="Remove file"
                onClick={(e) => {
                  e.stopPropagation();
                  setSelected(null);
                  if (inputRef.current) inputRef.current.value = "";
                }}
                className="float-right text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                ×
              </button>
              <p className="font-semibold">{selected.name}</p>
              <p className="text-[12px] text-[var(--text-muted)]">
                {formatBytes(selected.size)}{' · '}will be named &ldquo;{deriveWalkthroughName({ fileName: selected.name })}&rdquo;
              </p>
            </div>
          ) : null}
        </div>
      );
    }
    ```

    The `data-state` attribute MUST be present so Plan 05 acceptance grep can verify all 3 internal states ship.

    **Step 3 — Write `apps/web/src/components/upload/progress-bar.tsx`.**

    Pure presentational. `'use client'` not strictly required (no state/effects), but mark it client because parent uses it inside event-driven flows.

    ```tsx
    type Props = { percent: number };

    export function ProgressBar({ percent }: Props) {
      const clamped = Math.max(0, Math.min(100, percent));
      return (
        <div
          data-testid="upload-progress-bar"
          data-percent={clamped}
          className="h-1.5 w-full rounded-full bg-[var(--bg-elev-1)] overflow-hidden"
          role="progressbar"
          aria-valuenow={clamped}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <div
            className="h-full rounded-full bg-[var(--accent)] transition-[width]"
            style={{ width: `${clamped}%` }}
          />
        </div>
      );
    }
    ```

    **Step 4 — Write `apps/web/src/components/upload/upload-banner.tsx`.**

    `'use client'`. Receives `{ message: string; onRetry?: () => void }`. Renders the inline error banner per UI-SPEC §Upload error banner — `bg-[var(--destructive-bg)] border-[var(--destructive)]` chrome.

    ```tsx
    "use client";

    type Props = { message: string; onRetry?: () => void };

    export function UploadBanner({ message, onRetry }: Props) {
      return (
        <div
          data-testid="upload-error-banner"
          className="mt-3 flex items-center justify-between gap-3 rounded-md border bg-[var(--destructive-bg)] border-[var(--destructive)] px-4 py-3 text-[13px] text-[var(--text-primary)]"
          role="alert"
        >
          <span>{message}</span>
          {onRetry ? (
            <button
              type="button"
              onClick={onRetry}
              className="rounded-md border border-[var(--destructive)] px-3 py-1 text-[12px] font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-elev-1)]"
            >
              Retry
            </button>
          ) : null}
        </div>
      );
    }
    ```

    **Step 5 — Write `apps/web/src/components/upload/upload-progress-overlay.tsx`.**

    `'use client'`. Full-viewport modal-style overlay shown while upload is in flight (UI-SPEC §"Upload progress overlay"). Receives:

    ```typescript
    type OverlayProps = {
      derivedName: string;
      percent: number;
      phase: "uploading" | "opening";
    };
    ```

    - When `phase === "uploading"`: title `Uploading "{derivedName}"`, sub-line `Preserving original. You can rename later.`, progress bar at `percent`, percent label `{N}%`.
    - When `phase === "opening"`: title `Opening walkthrough…`, sub-line `Loading floor plan in viewer.`, progress bar at 100%.

    Backdrop: `bg-[rgba(15,17,21,0.9)] backdrop-blur-md`. Card: `360px` wide, centered, `bg-[var(--bg-chrome)] border-[var(--border-1)] rounded-lg p-6`.

    Use `<div>` — NOT a native `<dialog>` — because closing this overlay is internal state (the parent unmounts it), not a user dismissal. Native `<dialog>` is reserved for the share modal in Plan 04.

    ```tsx
    "use client";

    import { ProgressBar } from "./progress-bar";

    type OverlayProps = {
      derivedName: string;
      percent: number;
      phase: "uploading" | "opening";
    };

    export function UploadProgressOverlay({ derivedName, percent, phase }: OverlayProps) {
      const title = phase === "uploading"
        ? `Uploading "${derivedName}"`
        : `Opening walkthrough…`;
      const subline = phase === "uploading"
        ? "Preserving original. You can rename later."
        : "Loading floor plan in viewer.";
      const displayPercent = phase === "opening" ? 100 : percent;

      return (
        <div
          data-testid="upload-progress-overlay"
          data-phase={phase}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[rgba(15,17,21,0.9)] backdrop-blur-md"
          role="dialog"
          aria-modal="true"
          aria-label={title}
        >
          <div className="w-[360px] rounded-lg border border-[var(--border-1)] bg-[var(--bg-chrome)] p-6 text-[var(--text-primary)]">
            <div className="text-[36px] text-center">📄</div>
            <h3 className="mt-3 text-[15px] font-semibold text-center">{title}</h3>
            <p className="mt-1 text-[12px] text-[var(--text-muted)] text-center">{subline}</p>
            <div className="mt-4">
              <ProgressBar percent={displayPercent} />
              <p className="mt-2 text-right text-[12px] text-[var(--text-muted)]">{Math.round(displayPercent)}%</p>
            </div>
          </div>
        </div>
      );
    }
    ```

    The `📄` glyph stands in for the file icon — UI-SPEC notes Phase 2 uses Unicode glyphs inline.
  </action>
  <verify>
    <automated>node -e "const fs = require('fs'); const files = ['apps/web/src/lib/upload-flow.ts','apps/web/src/components/upload/dropzone.tsx','apps/web/src/components/upload/progress-bar.tsx','apps/web/src/components/upload/upload-banner.tsx','apps/web/src/components/upload/upload-progress-overlay.tsx']; for (const f of files) { if (!fs.existsSync(f)) { console.error('Missing:', f); process.exit(1); } } const flow = fs.readFileSync('apps/web/src/lib/upload-flow.ts','utf8'); if (!/uploadAndCreateWalkthrough/.test(flow) || !/createSignedUploadUrlAction/.test(flow) || !/registerFloorAssetAction/.test(flow) || !/xhr.upload.onprogress/.test(flow) || !/SVG isn't supported yet/.test(flow) || !/100 MB max/.test(flow)) { console.error('upload-flow.ts missing required strings'); process.exit(1); } const dz = fs.readFileSync('apps/web/src/components/upload/dropzone.tsx','utf8'); if (!/data-testid=\"dropzone\"/.test(dz) || !/onDragOver/.test(dz) || !/preventDefault/.test(dz)) { console.error('dropzone.tsx missing required attrs/handlers'); process.exit(1); } const pb = fs.readFileSync('apps/web/src/components/upload/progress-bar.tsx','utf8'); if (!/data-testid=\"upload-progress-bar\"/.test(pb) || !/role=\"progressbar\"/.test(pb)) { console.error('progress-bar.tsx missing required attrs'); process.exit(1); } const ub = fs.readFileSync('apps/web/src/components/upload/upload-banner.tsx','utf8'); if (!/data-testid=\"upload-error-banner\"/.test(ub) || !/role=\"alert\"/.test(ub)) { console.error('upload-banner.tsx missing required attrs'); process.exit(1); } const ov = fs.readFileSync('apps/web/src/components/upload/upload-progress-overlay.tsx','utf8'); if (!/data-testid=\"upload-progress-overlay\"/.test(ov) || !/Preserving original/.test(ov) || !/Opening walkthrough/.test(ov)) { console.error('overlay missing required content'); process.exit(1); } console.log('OK upload UI components'); " && npm --workspace=@walkthrough/web run typecheck</automated>
  </verify>
  <done>
    - `apps/web/src/lib/upload-flow.ts` exports `uploadAndCreateWalkthrough`, calls both new Server Actions, uses `xhr.upload.onprogress` for real-percentage progress, validates SVG + 100MB pre-stream with exact UI-SPEC copy.
    - `apps/web/src/components/upload/dropzone.tsx` has `data-testid="dropzone"`, calls `e.preventDefault()` in `onDragOver`, tracks drag depth, renders the 3 internal states with `data-state="..."`.
    - `apps/web/src/components/upload/progress-bar.tsx` exposes `role="progressbar"` with proper aria-value attributes.
    - `apps/web/src/components/upload/upload-banner.tsx` renders `role="alert"`, accepts optional `onRetry`, uses `bg-[var(--destructive-bg)]`.
    - `apps/web/src/components/upload/upload-progress-overlay.tsx` toggles between "Uploading X" and "Opening walkthrough…" phases, uses fixed-position backdrop.
    - `npm --workspace=@walkthrough/web run typecheck` exits 0.
  </done>
</task>

<task type="auto">
  <name>Task 3: Write home-tab-content.tsx + rewire apps/web/src/app/page.tsx</name>
  <files>apps/web/src/components/upload/home-tab-content.tsx, apps/web/src/app/page.tsx</files>
  <read_first>
    - apps/web/src/app/page.tsx (full file — 139 lines; understand the current authed branch lines 50-138 that this task lifts into a Client Component)
    - apps/web/src/lib/walkthroughs.ts lines 79-93 (`getWalkthroughs` export — feeds the list)
    - apps/web/src/lib/auth.ts (`getCurrentUser` returns `null` for unauthed)
    - apps/web/src/components/upload/dropzone.tsx (just written by Task 2 — confirm prop signature)
    - apps/web/src/components/upload/upload-banner.tsx (just written)
    - apps/web/src/components/upload/upload-progress-overlay.tsx (just written)
    - apps/web/src/lib/upload-flow.ts (just written — the `uploadAndCreateWalkthrough` orchestrator)
    - .planning/phases/02-web-viewer-shell-format-support/02-UI-SPEC.md §"Home tab — empty state" + §"Home tab — populated state" + §"Page composition (Home tab)" ASCII diagram + §"Upload card" copy table
    - .planning/phases/02-web-viewer-shell-format-support/02-CONTEXT.md D-04 (no Done button), D-06 (upload in two places), D-07 (newly-created walkthroughs always open with first floor in place — happens automatically since the walkthrough is only "complete" after registerFloorAssetAction sets active_asset_id), D-15 (no empty walkthrough tab state)
    - docs/mockups/home-screen.html (visual canon — extract layout proportions for the 1fr 380px grid)
  </read_first>
  <action>
    **Step 1 — Write `apps/web/src/components/upload/home-tab-content.tsx`.**

    `'use client'`. Top-level component for the authed Home tab. Composition:
    - Two-column grid `1fr 380px` per UI-SPEC layout diagram + mockup home-screen.html.
    - Left column: H1 "Your walkthroughs" + sub-line + walkthroughs list (or empty-state placeholder).
    - Right column: Upload card with heading "Start a new walkthrough", description (Home variant copy), `<Dropzone variant="home">`, primary CTA button "Open walkthrough", "What happens next" reassure section.
    - Uses `useState` to track upload phase: `'idle' | 'in-flight' | 'opening' | 'error'`.
    - On `<Dropzone>` `onFilePicked`, sets `selected` file. The "Open walkthrough" button triggers `uploadAndCreateWalkthrough`.
    - During upload renders `<UploadProgressOverlay>` over the page.
    - On success: dispatches `window.dispatchEvent(new CustomEvent('walkthrough.open', { detail: { walkthroughId, name } }))` so Plan 03's tab shell picks it up. Also as a fallback (in case the tab shell hasn't mounted yet — i.e., during the brief overlap when Plan 02 ships before Plan 03 is integrated): if no listener consumed the event within 1.5s, navigate via `window.location.href = '/walkthroughs/' + walkthroughId`. (Detection: dispatch a CustomEvent that bubbles from window; have a listener-presence flag — see implementation below.)
    - Walkthrough list cards are `<button>` (per PATTERNS.md "since navigation is tab-driven (D-04 — no URL navigation as primary path)"). Card click also dispatches `walkthrough.open`.

    Implementation:

    ```tsx
    "use client";

    import { useState, useTransition } from "react";
    import { deriveWalkthroughName } from "@walkthrough/shared";
    import { Dropzone } from "./dropzone";
    import { UploadBanner } from "./upload-banner";
    import { UploadProgressOverlay } from "./upload-progress-overlay";
    import { uploadAndCreateWalkthrough } from "@/lib/upload-flow";

    type Walkthrough = {
      id: string;
      name: string;
      address: string | null;
      status: string;
      updated_at: string;
    };

    export function HomeTabContent({
      user,
      walkthroughs,
    }: {
      user: { id: string; email: string | null };
      walkthroughs: Walkthrough[];
    }) {
      const [selected, setSelected] = useState<File | null>(null);
      const [phase, setPhase] = useState<"idle" | "in-flight" | "opening" | "error">("idle");
      const [percent, setPercent] = useState(0);
      const [errorMessage, setErrorMessage] = useState<string | null>(null);
      const [, startTransition] = useTransition();

      function openWalkthroughTab(id: string, name: string) {
        // Plan 03 wires <TabShell> to listen for this event.
        // Fallback: if the tab shell hasn't taken ownership yet, navigate directly.
        const dispatched = window.dispatchEvent(
          new CustomEvent("walkthrough.open", { detail: { walkthroughId: id, name } }),
        );
        // CustomEvent always returns true unless preventDefault was called by a listener.
        // We use a separate signal: <TabShell> sets window.__walkthroughTabShellMounted = true.
        const shellMounted = (window as { __walkthroughTabShellMounted?: boolean }).__walkthroughTabShellMounted;
        if (!shellMounted) {
          window.location.href = `/walkthroughs/${id}`;
        }
      }

      async function handleUpload() {
        if (!selected) return;
        setPhase("in-flight");
        setPercent(0);
        setErrorMessage(null);

        const result = await uploadAndCreateWalkthrough({
          file: selected,
          onProgress: (p) => setPercent(p.percent),
        });

        if (!result.ok) {
          setPhase("error");
          setErrorMessage(result.reason);
          return;
        }

        setPhase("opening");
        // Brief "Opening walkthrough…" pause before the tab opens (UI-SPEC: ~600ms)
        setTimeout(() => {
          openWalkthroughTab(result.walkthroughId, deriveWalkthroughName({ fileName: selected.name }));
          setPhase("idle");
          setSelected(null);
        }, 600);
      }

      const isEmpty = walkthroughs.length === 0;
      const heading = "Your walkthroughs";
      const subline = isEmpty
        ? "Drop a floor plan to start your first one."
        : "Open one to keep working, or start a new one on the right.";

      return (
        <div data-testid="home-tab-content" className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
          <main className="mx-auto grid w-full max-w-[1200px] gap-6 px-8 py-8 lg:grid-cols-[1fr_380px]">
            <section className="min-w-0">
              <h1 className="text-[22px] font-semibold leading-tight">{heading}</h1>
              <p className="mt-1 text-[13px] text-[var(--text-muted)]">{subline}</p>

              <div className="mt-6 grid gap-3">
                {isEmpty ? (
                  <div className="rounded-lg border border-dashed border-[var(--border-2)] bg-[var(--bg-chrome)] p-8 text-[12px] text-[var(--text-muted)]">
                    Nothing here yet — upload a file on the right.
                  </div>
                ) : (
                  walkthroughs.map((w) => (
                    <button
                      key={w.id}
                      type="button"
                      onClick={() => openWalkthroughTab(w.id, w.name)}
                      data-walkthrough-card={w.id}
                      className="text-left rounded-lg border border-[var(--border-1)] bg-[var(--bg-chrome)] p-4 transition hover:border-[var(--accent)]"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <h2 className="text-[15px] font-semibold truncate">{w.name}</h2>
                          <p className="mt-1 text-[13px] text-[var(--text-muted)] truncate">
                            {w.address || "No address"}
                          </p>
                        </div>
                        <span className="rounded-full bg-[var(--accent-bg)] px-3 py-1 text-[12px] font-medium text-[#8ab4ff]">
                          Synced
                        </span>
                      </div>
                      <p className="mt-3 text-[12px] text-[var(--text-muted)]">
                        Updated {new Date(w.updated_at).toLocaleString()}
                      </p>
                    </button>
                  ))
                )}
              </div>
            </section>

            <aside className="min-w-0 rounded-lg border border-[var(--border-1)] bg-[var(--bg-chrome)] p-6">
              <h2 className="text-[15px] font-semibold">Start a new walkthrough</h2>
              <p className="mt-2 text-[13px] text-[var(--text-muted)]">
                Just upload your floor plan. We&rsquo;ll name it from the file and you can add details later.
              </p>

              <div className="mt-4">
                <Dropzone
                  variant="home"
                  onFilePicked={(f) => setSelected(f)}
                  disabled={phase === "in-flight" || phase === "opening"}
                />
              </div>

              {errorMessage ? (
                <UploadBanner
                  message={errorMessage}
                  onRetry={() => {
                    setErrorMessage(null);
                    setPhase("idle");
                    if (selected) {
                      startTransition(() => {
                        void handleUpload();
                      });
                    }
                  }}
                />
              ) : null}

              <button
                type="button"
                disabled={!selected || phase === "in-flight" || phase === "opening"}
                onClick={() => void handleUpload()}
                className="mt-4 w-full rounded-md bg-[var(--accent)] px-4 py-2 text-[15px] font-semibold text-white disabled:opacity-50"
              >
                Open walkthrough
              </button>

              <hr className="my-5 border-[var(--border-1)]" />

              <h3 className="text-[12px] uppercase tracking-[0.5px] text-[var(--text-muted)]">
                What happens next
              </h3>
              <ul className="mt-2 space-y-1 text-[13px] text-[var(--text-muted)]">
                <li>{'• '}Walkthrough is named from your file</li>
                <li>{'• '}Open it like a PDF and start placing pins</li>
                <li>{'• '}Rename or add an address anytime</li>
              </ul>
            </aside>
          </main>

          {(phase === "in-flight" || phase === "opening") && selected ? (
            <UploadProgressOverlay
              derivedName={deriveWalkthroughName({ fileName: selected.name })}
              percent={percent}
              phase={phase === "opening" ? "opening" : "uploading"}
            />
          ) : null}
        </div>
      );
    }
    ```

    Note: every separator is `{' · '}` JSX expression to dodge Pitfall 8 encoding artifact. Every copy string is verbatim from UI-SPEC (use HTML entities `&rdquo;` `&ldquo;` for fancy quotes).

    **Step 2 — Rewrite `apps/web/src/app/page.tsx` to delegate to HomeTabContent.**

    The unauthed branch (lines 15-46 in the legacy file) keeps its current shape — a static landing page. The authed branch is replaced by `<HomeTabContent>`.

    ```tsx
    import Link from "next/link";
    import { HomeTabContent } from "@/components/upload/home-tab-content";
    import { getCurrentUser } from "@/lib/auth";
    import { getWalkthroughs } from "@/lib/walkthroughs";

    export default async function Home() {
      const user = await getCurrentUser();

      if (!user) {
        return (
          <main className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
            <div className="mx-auto grid min-h-screen w-full max-w-6xl items-center gap-8 px-5 py-10 md:grid-cols-[1.1fr_0.9fr]">
              <section>
                <p className="text-[13px] font-semibold text-[var(--accent)]">Walkthrough</p>
                <h1 className="mt-4 max-w-3xl text-4xl font-semibold tracking-normal">
                  Capture site visits as spatial records, not scattered files.
                </h1>
                <p className="mt-5 max-w-2xl text-base leading-7 text-[var(--text-muted)]">
                  Prepare floor plans on desktop, record the field session on mobile,
                  and review the synced nodes, notes, audio ranges, and media after
                  the walkthrough.
                </p>
              </section>
              <section className="rounded-lg border border-[var(--border-1)] bg-[var(--bg-chrome)] p-6">
                <h2 className="text-[15px] font-semibold">Start with your account</h2>
                <p className="mt-2 text-[13px] leading-6 text-[var(--text-muted)]">
                  Phase 1 uses Supabase email/password auth so web and native share
                  the same owner and read-only invite model.
                </p>
                <Link
                  href="/auth"
                  className="mt-6 inline-flex rounded-md bg-[var(--accent)] px-4 py-2 text-[13px] font-semibold text-white"
                >
                  Sign in or create account
                </Link>
              </section>
            </div>
          </main>
        );
      }

      const walkthroughs = await getWalkthroughs();

      return (
        <HomeTabContent
          user={{ id: user.id, email: user.email ?? null }}
          walkthroughs={walkthroughs}
        />
      );
    }
    ```

    Notes:
    - The unauthed branch is recolored to dark theme (UI-SPEC: dark-only Phase 2). Light-theme `bg-[#f7f8fa]`, `bg-white`, `text-[#14171f]` are gone.
    - Removed the `searchParams` prop and the `?error=` / `?created=` banner display — the new upload pipeline never `redirect(?error=)` (Pitfall 1 fix). Errors surface via `<UploadBanner>` inside `<HomeTabContent>`.
    - Removed `<AppHeader>` — Plan 03's tab shell takes ownership of user-menu chrome.
    - Removed the inline `<form action={createWalkthroughAction}>` block (legacy aside) — Dropzone + upload-flow replaces it. The `createWalkthroughAction` Server Action remains exported (used as a defensive fallback / no `<form>` calls it from the new UI).
  </action>
  <verify>
    <automated>node -e "const fs = require('fs'); const htc = fs.readFileSync('apps/web/src/components/upload/home-tab-content.tsx','utf8'); if (!/data-testid=\"home-tab-content\"/.test(htc) || !/uploadAndCreateWalkthrough/.test(htc) || !/walkthrough.open/.test(htc) || !/Your walkthroughs/.test(htc) || !/Start a new walkthrough/.test(htc) || !/What happens next/.test(htc) || !/Open walkthrough/.test(htc) || !/data-walkthrough-card/.test(htc)) { console.error('home-tab-content.tsx missing required strings/attrs'); process.exit(1); } const page = fs.readFileSync('apps/web/src/app/page.tsx','utf8'); if (!/HomeTabContent/.test(page) || !/getCurrentUser/.test(page) || !/getWalkthroughs/.test(page) || /AppHeader/.test(page)) { console.error('page.tsx missing HomeTabContent or still imports AppHeader'); process.exit(1); } if (/searchParams/.test(page)) { console.error('page.tsx still uses searchParams (legacy ?error= pattern)'); process.exit(1); } console.log('OK home-tab + page rewrite'); " && npm --workspace=@walkthrough/web run typecheck && npm --workspace=@walkthrough/web run lint</automated>
  </verify>
  <done>
    - `apps/web/src/components/upload/home-tab-content.tsx` has `data-testid="home-tab-content"`, dispatches `walkthrough.open`, has the empty-state + populated-state copy verbatim from UI-SPEC, renders Dropzone + UploadBanner + UploadProgressOverlay correctly.
    - `apps/web/src/app/page.tsx` no longer imports `AppHeader`, no longer uses `searchParams`, delegates authed branch to `<HomeTabContent>`, dark-theme palette throughout.
    - `npm --workspace=@walkthrough/web run typecheck` exits 0.
    - `npm --workspace=@walkthrough/web run lint` exits 0.
  </done>
</task>

</tasks>

<threat_model>
## Trust Boundaries

| Boundary | Description |
|----------|-------------|
| Browser → createSignedUploadUrlAction | Untrusted client supplies fileName / fileSize / fileType. The action MUST re-derive format server-side and validate size — client-supplied fileType is for UX only, NOT for routing decisions. |
| Browser → Supabase Storage (signed PUT) | Once the signed URL is issued, the browser PUTs raw bytes. The signed URL is scoped to a single object path and short TTL. Supabase Storage RLS owner-prefix policy (walkthrough_assets_owner_insert) enforces that the path begins with `<auth.uid()>/`. |
| Browser → registerFloorAssetAction | Receives `{ walkthroughId, floorId, assetId }`. The action verifies owner_id on the update. |
| createSignedUploadUrlAction → Postgres | DDL-free; INSERTs only. Owner is set from the authenticated session, not the client input. |
| Existing form actions (createWalkthroughAction, addFloorPlanAction) → uploadFloorPlan helper | Now wrapped in try/catch + final redirect; mid-flow errors surface as a single redirect at the end of the action with a typed reason string. |

## STRIDE Threat Register

| Threat ID | Category | Component | Disposition | Mitigation Plan |
|-----------|----------|-----------|-------------|-----------------|
| T-02-02-01 | S (Spoofing) | createSignedUploadUrlAction `input.fileType` | mitigate | Client-supplied `fileType` is NOT used for routing decisions. Action re-derives format from `floorAssetFormatForFile({ name, type } as File)` which checks BOTH the MIME type AND the filename extension. Format determines storage path + DB enum value. |
| T-02-02-02 | T (Tampering) | Browser PUT to signed upload URL | mitigate | Supabase Storage signed-upload-URL is single-use and pre-bound to a specific storage path with `<auth.uid()>/` prefix. Even if the URL leaks, an attacker can only PUT to that one path; can't overwrite an existing object (the action does NOT use `upsert: true`). |
| T-02-02-03 | R (Repudiation) | Upload audit trail | accept | Phase 2 has no audit log. `floor_assets.created_at` records when the row was inserted. CONC-02/03 RLS rewrite in Phase 6 will add per-policy logs if needed. |
| T-02-02-04 | I (Information disclosure) | Server Action error messages | mitigate | The `{ ok: false, reason }` shape returns DB-error messages verbatim (e.g. CHECK constraint violation text). Phase 2 accepts this for "demo without embarrassment" — the user is the only operator. Phase 6 hardens to redact internal error text before returning. Tracking: ADD to `.continue-here.md` post-phase. |
| T-02-02-05 | D (Denial of service) | 100MB upload accepted via signed URL | accept | 100MB cap matches Supabase Storage bucket `file_size_limit = 1073741824` (1GB) per migration line 556 — well under the bucket cap. Per-user concurrency is not throttled; an internal-use milestone (PROJECT.md "demo without embarrassment") accepts this. |
| T-02-02-06 | E (Elevation of privilege) | registerFloorAssetAction's UPDATE | mitigate | The UPDATE clause includes `.eq("owner_id", user.id)` — Supabase RLS additionally enforces owner-only via `floors_owner_all` policy (migration line 458). Defense in depth: even if RLS were misconfigured, the `.eq` clause would block cross-owner updates. |
| T-02-02-07 | S (Spoofing) | uploaded SVG with `Content-Type: image/png` (MIME spoof / file-confusion) | mitigate | **Belt-and-suspenders client + server magic-byte sniffing.** Client (`apps/web/src/lib/upload-flow.ts`): reads `file.slice(0, 64).arrayBuffer()`, decodes UTF-8 lossy, rejects on regex `/^\s*(<\?xml[^>]*\?>\s*)?(<!DOCTYPE\s+svg[^>]*>\s*)?<svg\b/i` BEFORE calling `createSignedUploadUrlAction`. Server (`apps/web/src/app/actions.ts` `registerFloorAssetAction`): after the storage object exists but before inserting `floor_assets`, downloads the first 64 bytes via `storage.from('walkthrough-assets').download(path)` (or Range-limited fetch), applies the same regex; on match, deletes the storage object and returns `{ ok: false, reason: "unsupported_format", message: "Upload rejected: SVG content detected." }`. T-02-02-07 mitigation upgraded from "accept residual risk" to "client + server magic-byte sniffing"; residual risk now limited to attacker who tampers with the storage object between PUT and registerFloorAssetAction read (race window <1s, RLS-scoped to attacker's own folder). |
| T-02-02-08 | E (Elevation of privilege) | XHR PUT to signed URL — CSRF | mitigate | Server Actions in Next 16 have built-in CSRF protection via Origin header check (`node_modules/next/dist/docs/01-app/03-api-reference/01-directives/use-server.md`). The signed-upload-URL PUT is a separate browser→Storage call — Supabase Storage requires the signed URL parameters which include an HMAC signature; cross-origin attackers cannot synthesize a valid URL. |
| T-02-02-09 | T (Tampering) | dispatched `walkthrough.open` CustomEvent | accept | The event is intra-window (single browser tab). No cross-frame / postMessage exposure. A malicious browser extension could synthesize the event but already has full DOM access. |
| T-02-02-10 | I (Information disclosure) | NEXT_PUBLIC_APP_URL exposure | accept | Public env var by definition. Phase 2 generateReadOnlyShareLinkAction returns the canonical `https://<host>/walkthroughs/<id>` URL — leak risk is low because the URL has no embedded secret; access is gated by the deep-link route's RLS check (existing `walkthroughs_shared_select` policy). |
</threat_model>

<verification>
1. `npm --workspace=@walkthrough/web run typecheck` exits 0.
2. `npm --workspace=@walkthrough/web run lint` exits 0.
3. `grep -n "createSignedUploadUrlAction\\|registerFloorAssetAction\\|generateReadOnlyShareLinkAction" apps/web/src/app/actions.ts` finds all three new exports.
4. `grep -n "redirect(" apps/web/src/app/actions.ts | wc -l` ≤ 7 (existing helpers + final-end-of-action redirects only — NEVER mid-flow between Storage and DB writes; the legacy file had 8 mid-flow redirects).
5. `grep -n "active_asset_id" apps/web/src/app/actions.ts` finds the unconditional update in `registerFloorAssetAction` AND the post-upload update in the legacy `uploadFloorPlan` helper that's now unconditional (not gated on `format !== "pdf"`).
6. `grep -n "data-testid=\"dropzone\"\\|data-testid=\"upload-progress-bar\"\\|data-testid=\"upload-error-banner\"\\|data-testid=\"upload-progress-overlay\"\\|data-testid=\"home-tab-content\"" apps/web/src/components/upload/*.tsx` finds all 5 testid markers.
7. Manual smoke (deferred to Plan 05's acceptance task): start dev server → drop a real PDF → see real-percentage progress → walkthrough card appears in list with `Synced` pill on next refresh.
</verification>

<success_criteria>
- Upload pipeline is structurally redesigned: bytes go directly browser→Storage via signed URL + XHR; metadata goes via two new Server Actions that use `{ ok, reason }` discriminated unions and never `redirect()` mid-flow.
- Three new Server Actions are exported and typecheck-clean: `createSignedUploadUrlAction`, `registerFloorAssetAction`, `generateReadOnlyShareLinkAction`.
- The legacy `uploadFloorPlan` helper no longer calls `redirect()` mid-flow — it `throw`s and the form-driven actions catch + redirect at the end. The line-206 PDF special-case is removed (active_asset_id is set unconditionally now).
- Five new client UI files exist with required `data-testid` markers: `upload-flow.ts`, `dropzone.tsx`, `progress-bar.tsx`, `upload-banner.tsx`, `upload-progress-overlay.tsx`, `home-tab-content.tsx`.
- `apps/web/src/app/page.tsx` is rewired: authed branch delegates to `<HomeTabContent>`; unauthed branch keeps the landing copy but is recolored to dark theme; no `searchParams.error` banner pattern remains; no `<AppHeader>` import.
- All UI copy is verbatim from UI-SPEC (Dropzone primary "Drop a file here, or click to browse", file-types ".pdf · .jpg · .png · .heic", upload CTA "Open walkthrough", reassure heading "What happens next", error copy "SVG isn't supported yet — try PDF, PNG, JPG, or HEIC", "File too large — 100 MB max.", etc.).
- `npm --workspace=@walkthrough/web run typecheck` and `npm --workspace=@walkthrough/web run lint` both exit 0.
</success_criteria>

<output>
After completion, create `.planning/phases/02-web-viewer-shell-format-support/02-02-SUMMARY.md` recording:
- Diff of `actions.ts` redirect-call count before/after (was 8, should be ≤4 — only end-of-happy-path redirects in form-driven actions remain).
- The three new Server Action signatures.
- The five new UI component files + their testid markers.
- A note on whether the `walkthrough.open` CustomEvent fallback (`window.location.href = ...`) was triggered during dev smoke (which would mean Plan 03's tab shell wasn't yet integrated — flag for Plan 04 acceptance).
- Any issues with the `createSignedUploadUrl` API on the linked Supabase project (e.g., URL format differences from documentation).
</output>
</content>
</invoke>