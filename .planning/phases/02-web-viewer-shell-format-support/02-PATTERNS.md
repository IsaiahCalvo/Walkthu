# Phase 2: Web Viewer Shell + Format Support — Pattern Map

**Mapped:** 2026-04-25
**Files analyzed:** 25 new + 8 modified
**Analogs found:** 24 / 25 (1 file has no analog — see "No Analog Found")

This map points the planner at concrete, line-numbered patterns in the existing codebase that each new file should copy. **Read this in tandem with `02-RESEARCH.md`** — research is the canonical reference for `react-pdf`/HEIC/upload-flow specifics; this doc is the canonical reference for "what does our codebase already do that we should mirror."

The legacy `apps/web/src/app/walkthroughs/[id]/page.tsx` is being replaced; treat it as reference-only (per CONTEXT.md `<canonical_refs>`). The legacy `apps/web/src/app/actions.ts` `uploadFloorPlan` is the **anti-pattern** the new upload flow restructures away from (see `02-RESEARCH.md` §Q5/Pitfall 1).

---

## File Classification

### Files to be created

| New File | Role | Data Flow | Closest Analog | Match Quality |
|----------|------|-----------|----------------|---------------|
| `apps/web/src/components/tab-shell/tab-shell.tsx` | component (client shell) | event-driven (UI state) | `apps/web/src/components/app-header.tsx` | role-match (component shell wrapping children) |
| `apps/web/src/components/tab-shell/tab-strip.tsx` | component (client) | event-driven | `apps/web/src/components/app-header.tsx` | role-match |
| `apps/web/src/components/tab-shell/tab-pill.tsx` | component (presentational) | request-response | none in repo | no analog (pattern from `02-UI-SPEC.md` Tab pill states + mockup `.toolbar button`) |
| `apps/web/src/components/tab-shell/tab-state.ts` | utility (client hook) | event-driven (localStorage) | none in repo | no analog (pattern from `02-RESEARCH.md` §Pattern 1 sketch) |
| `apps/web/src/components/tab-shell/restore-prompt.tsx` | component (modal) | event-driven | none in repo | no analog (pattern from `02-UI-SPEC.md` Restore prompt copy) |
| `apps/web/src/components/tab-shell/avatar-menu.tsx` | component (client) | event-driven | `apps/web/src/components/app-header.tsx` | exact (lifts user menu + sign-out from existing AppHeader) |
| `apps/web/src/components/viewer/walkthrough-viewer.tsx` | component (top-level client viewer) | request-response (fetch on mount) | `apps/web/src/app/walkthroughs/[id]/page.tsx` | role-match (composes detail page; rewritten for dark theme + tab shell) |
| `apps/web/src/components/viewer/viewer-top-bar.tsx` | component (client) | event-driven (title rename) | `apps/web/src/app/walkthroughs/[id]/page.tsx` lines 47-64 (header/title block) | role-match |
| `apps/web/src/components/viewer/inline-title.tsx` | component (client; useTransition + ServerAction) | request-response | `apps/web/src/app/walkthroughs/[id]/page.tsx` lines 142-165 (rename form via Server Action) | role-match (replaces form-with-Save-button with onBlur auto-save) |
| `apps/web/src/components/viewer/saved-indicator.tsx` | component (client) | event-driven (setInterval tick) | none in repo | no analog (pattern from `02-RESEARCH.md` §Code Examples Operation 3) |
| `apps/web/src/components/viewer/floor-rail.tsx` | component (presentational) | request-response | `apps/web/src/app/walkthroughs/[id]/page.tsx` lines 73-109 (per-floor article list) | role-match |
| `apps/web/src/components/viewer/viewer-toolbar.tsx` | component (client) | event-driven (button toggle) | none in repo | no analog (pattern from `02-UI-SPEC.md` Toolbar table + mockup `.toolbar`) |
| `apps/web/src/components/viewer/zoom-controls.tsx` | component (client) | event-driven | none in repo | no analog (pattern from `02-UI-SPEC.md` Zoom controls) |
| `apps/web/src/components/viewer/pdf-renderer.tsx` | component (client, `'use client'`) | streaming/file-I/O (PDF render) | `apps/web/src/app/walkthroughs/[id]/page.tsx` lines 264-281 (legacy iframe PDF preview — being replaced) | partial-match (replaces iframe with `react-pdf`) |
| `apps/web/src/components/viewer/image-renderer.tsx` | component | request-response | `apps/web/src/app/walkthroughs/[id]/page.tsx` lines 283-293 (`<Image fill unoptimized>`) | exact |
| `apps/web/src/components/viewer/heic-renderer.tsx` | component (client, dynamic-import inside useEffect) | streaming (decode pipeline) | `apps/web/src/app/walkthroughs/[id]/page.tsx` lines 283-293 (image fallback) | partial-match (image renderer + lazy decode) |
| `apps/web/src/components/viewer/share-modal.tsx` | component (client; native `<dialog>`) | request-response (Server Action) | `apps/web/src/app/walkthroughs/[id]/page.tsx` lines 202-227 (existing invite form) | role-match (lifts invite form into `<dialog>`) |
| `apps/web/src/components/upload/dropzone.tsx` | component (client; drag-drop + file picker) | event-driven (drag events) | `apps/web/src/app/page.tsx` lines 110-135 (existing upload aside form) | role-match (replaces `<input type=file>` form with custom drag-drop) |
| `apps/web/src/components/upload/progress-bar.tsx` | component (presentational) | event-driven | none in repo | no analog (pattern from mockup `.progress-bar` + `02-RESEARCH.md` Operation 1 XHR onprogress) |
| `apps/web/src/components/upload/upload-banner.tsx` | component (presentational) | request-response (display server reason) | `apps/web/src/app/walkthroughs/[id]/page.tsx` lines 66-70 (inline `?error=` banner) | role-match (banner pattern; new copy per UI-SPEC) |
| `apps/web/src/components/upload/home-tab-content.tsx` | component (client; orchestrates Home view) | request-response | `apps/web/src/app/page.tsx` (whole file — authed branch) | exact (lifts authed-Home into a Client Component for tab-shell) |
| `apps/web/src/lib/upload-flow.ts` | utility (client orchestrator) | streaming/request-response (XHR + Server Actions) | `apps/web/src/app/actions.ts` lines 147-213 (`uploadFloorPlan` — anti-pattern reference) | role-match-but-restructured |
| `apps/web/scripts/copy-pdf-worker.mjs` | utility (build script) | file-I/O | none in repo | no analog (pattern from `02-RESEARCH.md` §Pattern 2 worker copy) |
| `supabase/migrations/<ts>_extend_floor_assets_format_heic.sql` | migration | DDL | `supabase/migrations/20260425162708_fix_phase1_advisor_warnings.sql` | role-match (drop+recreate constraint pattern) |
| `apps/web/next.config.ts` | config | n/a | none in repo (deleted in working tree per CONTEXT.md `<code_context>`) | no analog (recreate per `02-RESEARCH.md` File-to-component map) |
| `apps/web/src/app/globals.css` | config (stylesheet) | n/a | none in repo (deleted in working tree) | no analog (recreate per `02-RESEARCH.md` §Q10) |

### Files to be modified

| Modified File | Role | Data Flow | What Changes |
|---------------|------|-----------|--------------|
| `apps/web/src/app/layout.tsx` | layout (RSC) | request-response | Wrap authed children in `<TabShellWrapper user={user}>{children}</TabShellWrapper>` per `02-RESEARCH.md` §Q9; add dark-theme body classes (`bg-[#0f1115] text-[#e8eaed]`) |
| `apps/web/src/app/page.tsx` | route (RSC) | request-response | Authed branch becomes Home-tab content; Server Component fetches walkthroughs and hands to `<HomeTabContent>` Client Component |
| `apps/web/src/app/walkthroughs/[id]/page.tsx` | route (RSC) | request-response | Rewrite as a thin RSC: fetches via `getWalkthroughDetails` and renders `<WalkthroughViewer initialData={...} />` (dynamic-imported, `ssr: false`) |
| `apps/web/src/app/actions.ts` | server actions | request-response | Add `createSignedUploadUrlAction`, `registerFloorAssetAction`, `generateReadOnlyShareLinkAction`. Refactor `uploadFloorPlan` to remove `redirect()` between Storage and DB writes (CONC-01 root-cause fix). Keep `inviteViewerAction`, `updateWalkthroughDetailsAction` |
| `apps/web/src/lib/walkthroughs.ts` | data layer | CRUD | Extend `getWalkthroughDetails()` to derive `pageEntries` per floor (or punt page-N derivation client-side per `02-RESEARCH.md` §Q8). Update `NodeRecord` type to use `pageIndex`/`xPct`/`yPct` from Phase 1 D-02 (legacy `x`/`y` fields no longer exist on the entity) |
| `apps/web/src/lib/floor-assets.ts` | utility | request-response | Add `'heic'` branch to `floorAssetFormatForFile`; add runtime `default: throw RangeError(...)` arm per Phase 1 anti-pattern |
| `packages/shared/src/types.ts` | types | n/a | Extend `FloorAssetFormat` literal union to include `'heic'` (line 31) |
| `apps/web/package.json` | config | n/a | Add `react-pdf@10`, `heic-decode@2`; add `postinstall` script that runs `copy-pdf-worker.mjs` |

---

## Pattern Assignments

### `apps/web/src/components/tab-shell/tab-shell.tsx` (component, event-driven)

**Analog:** `apps/web/src/components/app-header.tsx` (role-match: top-of-app shell that wraps user-aware chrome). Tab-shell-specific state logic is greenfield; copy the auth-shape + layout structure.

**Imports + module shape pattern** (`apps/web/src/components/app-header.tsx:1-5`):
```tsx
import Link from "next/link";
import { signOutAction } from "@/app/auth/actions";
import type { CurrentUser } from "@/lib/auth";

export function AppHeader({ user }: { user: CurrentUser }) {
```

**Apply:**
- File starts with `'use client'` directive (vs. AppHeader which is RSC) — `<TabShell>` owns React state.
- Receives `user: CurrentUser` from a thin RSC wrapper (`tab-shell-wrapper.tsx`) so it stays client-only.
- Sign-out lives in the avatar menu; reuse `signOutAction` import from `@/app/auth/actions`.
- New imports: `useTabState` from `./tab-state`, `<TabStrip>` from `./tab-strip`, `<RestorePrompt>` from `./restore-prompt`, `<AvatarMenu>` from `./avatar-menu`.

**Layout pattern (replacement for `<header>...<main>` flow):**
- Render: `<TabStrip />` (36px) above `{children}`. Active tab content is `children` (the route's RSC).
- Drop the AppHeader's `min-h-14`/`max-w-7xl` chrome — the tab strip and dark-canvas layout per `02-UI-SPEC.md` ASCII diagram replace it.

**Why role-match not exact:** AppHeader is purely a stateless RSC; `<TabShell>` is a stateful client shell with localStorage sync. Same *position* in the tree (top, wraps children), different *responsibilities*.

---

### `apps/web/src/components/tab-shell/tab-state.ts` (utility, event-driven)

**Analog:** none in repo.

**Pattern source:** `02-RESEARCH.md` §Pattern 1 (lines 285-351 of that file) — full reference implementation already drafted. Copy verbatim with adjustments:
- Use `STORAGE_KEY = 'walkthrough.openTabIds.v1'` per Pitfall 9 versioning rule.
- All `TabId` `kind` switches must include `default: throw new RangeError(...)` per Phase 1 advisory anti-pattern (CONTEXT.md line 96-97).

**Test reference (existing convention):** `packages/shared/src/storage.test.ts` shows the project's Vitest style for pure utility tests. Phase 2 doesn't *require* tests for `apps/web` (no test infra exists per CONVENTIONS.md), but if the planner adds one, mirror that style.

---

### `apps/web/src/components/tab-shell/avatar-menu.tsx` (component, event-driven)

**Analog (exact):** `apps/web/src/components/app-header.tsx` lines 12-19.

**Auth + sign-out pattern (lines 12-19):**
```tsx
<div className="flex items-center gap-3 text-sm">
  <span className="hidden text-[#667085] sm:inline">{user.email}</span>
  <form action={signOutAction}>
    <button className="rounded-md border border-[#cbd3df] px-3 py-1.5 text-sm font-medium text-[#344054]">
      Sign out
    </button>
  </form>
</div>
```

**Apply:**
- Lift the `<form action={signOutAction}>` pattern verbatim — Server Action via `<form>` is the project's idiom (no Supabase JS client signOut in the browser).
- Recolor for dark theme per `02-UI-SPEC.md` Color table (`text-[var(--text-muted)]`, `bg-[var(--bg-elev-1)]`).
- Add a dropdown disclosure (avatar circle showing first letter of email; click → menu with email + Sign out). The mockup uses `.user-menu` styling in `walkthrough-screen.html` — hand-rolled per "no new heavyweight deps."

---

### `apps/web/src/components/viewer/walkthrough-viewer.tsx` (component, request-response)

**Analog:** `apps/web/src/app/walkthroughs/[id]/page.tsx` (the legacy file being replaced). Treat as reference for **what data shape the viewer needs**, not for layout.

**Data shape pattern (lines 18-37):**
```tsx
const user = await requireUser();
const { id } = await params;
const walkthrough = await getWalkthroughDetails(id);

if (!walkthrough) {
  notFound();
}

const counts = {
  floors: walkthrough.floors.length,
  nodes: walkthrough.nodes.length,
  media: walkthrough.mediaAssets.length,
  notes: walkthrough.notes.length,
  audio: walkthrough.audioRecordings.length,
};
```

**Apply:**
- `<WalkthroughViewer>` itself is a Client Component (`'use client'`) because it owns toolbar/zoom/scroll state. The data fetch stays in the thin RSC wrapper at `apps/web/src/app/walkthroughs/[id]/page.tsx`, which passes `initialData` as a prop.
- Counts pattern: `walkthrough.floors.length` and `walkthrough.nodes.length` reused for the top-bar meta line ("PDF · 3 floors · 5 nodes · saved 2 min ago" per `02-UI-SPEC.md` Top bar copy).
- Per-floor active-asset selection (lines 75-78 of the legacy file) is reused unchanged:
  ```tsx
  const activeAsset =
    floor.floor_assets.find((asset) => asset.id === floor.active_asset_id) ??
    floor.floor_assets.find((asset) => asset.signedUrl) ??
    floor.floor_assets[0];
  ```

**Anti-pattern from same file (DO NOT copy):**
- The light-theme palette (`bg-[#f7f8fa]`, `bg-white`) — `02-UI-SPEC.md` mandates dark only.
- The `node.x`/`node.y` references on line 121, 308-309 — Phase 1 D-02 swapped these to `pageIndex`/`xPct`/`yPct`. Callsites must update (or punt to Phase 3 with `// TODO Phase 3` comment per ≤5-punts policy from CONTEXT.md `<code_context>`).
- The `· ` middot encoding artifact on line 52 (per `02-RESEARCH.md` Pitfall 8) — use `{' · '}` JSX expression instead.

---

### `apps/web/src/components/viewer/inline-title.tsx` (component, request-response via Server Action)

**Analog:** `apps/web/src/app/walkthroughs/[id]/page.tsx` lines 142-165 (existing `<form action={updateWalkthroughDetailsAction}>` rename block).

**Server-action call pattern (lines 142-165):**
```tsx
<form action={updateWalkthroughDetailsAction} className="mt-4 grid gap-4">
  <input type="hidden" name="walkthroughId" value={walkthrough.id} />
  <label className="grid gap-2 text-sm font-medium">
    Name
    <input
      name="name"
      required
      defaultValue={walkthrough.name}
      className="rounded-md border border-[#cbd3df] px-3 py-2 text-sm"
    />
  </label>
  ...
  <button>Save details</button>
</form>
```

**Apply (transform):** Drop the `<form>` + Save button — Phase 2 has no save button (D-12, SAVE-01). Use `useTransition` + programmatic FormData submission instead, per `02-RESEARCH.md` §Code Examples Operation 2 (lines 858-916). Reproduce that example's structure:
1. Local `useState` for `name`, `editing`.
2. `useTransition` for pending state.
3. `onBlur` and `onKeyDown` Enter both call `commit()`; Escape reverts.
4. Build a `FormData` and pass to `updateWalkthroughDetailsAction(fd)` directly — the Server Action's signature is `(formData: FormData)` per `apps/web/src/app/actions.ts:61`.

**`updateWalkthroughDetailsAction` contract (`apps/web/src/app/actions.ts:61-85`):**
```ts
export async function updateWalkthroughDetailsAction(formData: FormData) {
  const user = await requireUser();
  const supabase = await createClient();
  const walkthroughId = String(formData.get("walkthroughId") ?? "");
  const name = String(formData.get("name") ?? "").trim();
  const address = String(formData.get("address") ?? "").trim() || null;
  ...
  const { error } = await supabase
    .from("walkthroughs")
    .update({ name, address })
    .eq("id", walkthroughId)
    .eq("owner_id", user.id);
  ...
  redirect(`/walkthroughs/${walkthroughId}`);
}
```

**Caveat for inline-title:** the action currently `redirect()`s on success. For an inline-edit save, this is undesirable (we don't want a navigation roundtrip). Options for the planner:
1. Add a sibling action `renameWalkthroughAction` that returns `{ ok: boolean, reason?: string }` without redirect.
2. Wrap the existing call in `startTransition` and ignore the redirect (the existing tab stays on the same URL, so the redirect is a no-op visually).

**Recommend option 1** — matches the new "Server Actions return result objects" pattern from `02-RESEARCH.md` §Q5.

---

### `apps/web/src/components/viewer/saved-indicator.tsx` (component, event-driven)

**Analog:** none in repo.

**Pattern source:** `02-RESEARCH.md` §Code Examples Operation 3 (lines 921-942) — full reference implementation drafted. Copy verbatim. Key invariants:
- 30s `setInterval` (NOT 1 Hz — see `02-RESEARCH.md` §Q7 "Stale timer" note at line 1089).
- `Intl.RelativeTimeFormat('en', { numeric: 'auto' })` — built-in browser API.
- Threshold ladder per `02-UI-SPEC.md` "Top bar walkthrough viewer" copy table:
  - <5s → "saved just now"
  - <60s → "saved Ns ago" (or roll up to "just now" per UI-SPEC: "collapse <60s to 'just now'")
  - <60min → "saved {N} min ago"
  - <24hr → "saved {N} hr ago"
  - ≥1 day → "saved {N} day{s} ago"

---

### `apps/web/src/components/viewer/floor-rail.tsx` (component, presentational)

**Analog:** `apps/web/src/app/walkthroughs/[id]/page.tsx` lines 73-109 (the per-floor card map).

**Iteration pattern (lines 73-86):**
```tsx
{walkthrough.floors.map((floor) => {
  const activeAsset =
    floor.floor_assets.find((asset) => asset.id === floor.active_asset_id) ??
    floor.floor_assets.find((asset) => asset.signedUrl) ??
    floor.floor_assets[0];

  return (
    <article key={floor.id}>
      ...
      <h2 className="font-semibold">{floor.name}</h2>
      <p className="text-xs text-[#667085]">
        Level {floor.level_index} · {floor.floor_assets.length} asset(s)
      </p>
```

**Apply:**
- Iterate `floors.flatMap(f => f.pageEntries)` per `02-RESEARCH.md` §Q8 (page-N derivation).
- Each entry renders a `<button>` (not `<article>`) with `floor-thumb` (32×40px), name, and node-count.
- Active state styling: `bg-[var(--accent-bg)]` per `02-UI-SPEC.md` Color §"Accent reserved for" #3.
- Hide rail entirely when `floors.length === 0` per D-16 (`{floors.length > 0 && <aside>...</aside>}`).
- Copy: "Page {N}" for PDF page entries (per UI-SPEC Floor rail copy), filename-minus-extension for image entries.
- The `· ` separator: use `{' · '}` to dodge encoding artifact (Pitfall 8).

---

### `apps/web/src/components/viewer/pdf-renderer.tsx` (component, streaming)

**Analog (partial):** `apps/web/src/app/walkthroughs/[id]/page.tsx` lines 264-281 (legacy iframe-based PDF preview being replaced).

**Legacy pattern (DO NOT copy — it's the very thing being replaced):**
```tsx
if (asset.format === "pdf") {
  return (
    <div className="h-[70vh] min-h-[520px] bg-white">
      <iframe
        src={`${asset.signedUrl}#toolbar=1&navpanes=0&view=FitH`}
        title={asset.original_filename}
        className="h-full w-full border-0"
      />
      ...
    </div>
  );
}
```

**Replacement pattern source:** `02-RESEARCH.md` §Pattern 2 (lines 359-446) — full `react-pdf` reference implementation already drafted.

**Critical invariants from research:**
1. `pdfjs.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs'` set at top of **same file** that mounts `<Document>` (Pitfall 2).
2. The component is dynamic-imported with `ssr: false` from `walkthrough-viewer.tsx` (Pitfall 4).
3. Worker file lives in `apps/web/public/pdf.worker.min.mjs`, copied by `apps/web/scripts/copy-pdf-worker.mjs` postinstall (Pitfall 3 — Turbopack incompat).
4. `<Page renderTextLayer={false} renderAnnotationLayer={false}>` to keep bundle weight down.

**Signed URL pattern (data source):** the existing `signedAssetUrl` helper (`apps/web/src/lib/walkthroughs.ts:179-186`) already attaches `signedUrl` to each `floor_assets` row in `getWalkthroughDetails()` — pass `activeAsset.signedUrl` straight through. 24-hour expiry per CONTEXT.md `<code_context>`.

---

### `apps/web/src/components/viewer/image-renderer.tsx` (component, request-response)

**Analog (exact):** `apps/web/src/app/walkthroughs/[id]/page.tsx` lines 283-293.

**Image render pattern (lines 283-293):**
```tsx
return (
  <Image
    src={asset.signedUrl}
    alt={`${floorName} floor plan`}
    fill
    sizes="(max-width: 768px) 100vw, 720px"
    className="object-contain"
    unoptimized
  />
);
```

**Apply:**
- Copy `unoptimized` flag verbatim — Supabase signed URLs are not in `next.config.ts` `images.remotePatterns`, and `unoptimized` is the project's existing answer.
- Switch from `fill` + `sizes` to natural-page-sized rendering inside the canvas wrap (the canvas owns layout per UI-SPEC ASCII diagram).
- For PNG / JPEG: `next/image` is fine. For HEIC: hand off to `<HeicRenderer>` (separate component, dynamic decode).
- Switch on `format`: `png` | `jpeg` (legacy added `webp`) → `<img>` direct path; `heic` → `<HeicRenderer>`. Include `default: throw new RangeError(...)` per Phase 1 anti-pattern.

---

### `apps/web/src/components/viewer/heic-renderer.tsx` (component, streaming/decode)

**Analog:** none in repo.

**Pattern source:** `02-RESEARCH.md` §Pattern 3 (lines 459-505) — full `heic-decode` reference implementation drafted.

**Critical invariants from research:**
1. `await import('heic-decode')` **inside `useEffect`**, not as static import — this is the only form Turbopack/Webpack respects for code-splitting (Pitfall 5).
2. Decode pipeline: fetch signed URL → arrayBuffer → `decode({ buffer })` → `OffscreenCanvas` → `convertToBlob({ type: 'image/png' })` → `URL.createObjectURL`.
3. Cleanup: `URL.revokeObjectURL` in the `useEffect` return; `cancelled` flag for race-on-unmount.
4. Verify with `find apps/web/.next/static/chunks -name '*.js' -size +200k -exec sh -c 'grep -l "libheif\\|heic" $1' _ {} \;` — `heic*.js` must NOT appear in entry chunk per acceptance criterion (CONTEXT.md AC #5).

---

### `apps/web/src/components/viewer/share-modal.tsx` (component, request-response)

**Analog:** `apps/web/src/app/walkthroughs/[id]/page.tsx` lines 202-227 (existing read-only sharing block).

**Existing invite-by-email pattern (lines 204-218):**
```tsx
<form action={inviteViewerAction} className="mt-4 grid gap-4">
  <input type="hidden" name="walkthroughId" value={walkthrough.id} />
  <label className="grid gap-2 text-sm font-medium">
    Viewer email
    <input
      name="inviteeEmail"
      type="email"
      required
      className="rounded-md border border-[#cbd3df] px-3 py-2 text-sm"
    />
  </label>
  <button className="rounded-md bg-[#2563eb] px-4 py-2 text-sm font-semibold text-white">
    Invite
  </button>
</form>
```

**Apply:**
- Lift the `<form action={inviteViewerAction}>` block verbatim into the modal's "Invite by email" section.
- Recolor per UI-SPEC dark palette (`bg-[var(--accent)]` for primary CTA).
- Section 2 ("Read-only link") calls a new Server Action `generateReadOnlyShareLinkAction` then `navigator.clipboard.writeText(link)` per UI-SPEC copy "Link copied to clipboard."
- Native `<dialog>` element + `useRef` + `dialogRef.current?.showModal()` per `02-RESEARCH.md` "Don't Hand-Roll" table line — no new dep.
- Retain `inviteViewerAction` import from `@/app/actions` — its current shape (`(formData: FormData) => redirect(...)`) is fine inside a `<form>`.

---

### `apps/web/src/components/upload/dropzone.tsx` (component, event-driven)

**Analog:** `apps/web/src/app/page.tsx` lines 110-135 (existing `<form action={createWalkthroughAction}>` upload aside).

**Existing upload form pattern (lines 110-135):**
```tsx
<aside className="min-w-0 rounded-lg border border-[#d8dde8] bg-white p-5">
  <h2 className="text-lg font-semibold">Start from a file</h2>
  ...
  <form action={createWalkthroughAction} className="mt-5 grid gap-4">
    <label className="grid min-w-0 gap-2 text-sm font-medium">
      Drawing or image
      <input
        name="floorPlan"
        type="file"
        required
        accept="application/pdf,image/png,image/jpeg,image/webp"
        className="w-full min-w-0 rounded-md border border-[#cbd3df] bg-white px-3 py-2 text-sm"
      />
    </label>
    ...
    <button className="rounded-md bg-[#2563eb] px-4 py-2 text-sm font-semibold text-white">
      Open
    </button>
  </form>
</aside>
```

**Apply (transform):**
- Drop `<form action={createWalkthroughAction}>` entirely — the new flow uses a client orchestrator (`upload-flow.ts`) that calls Server Actions itself. The form pattern stays only as documentation that "the user picks a file."
- Replace `<input type="file">` with a hidden `<input type="file" ref={inputRef}>` plus a custom drag-drop region styled per `docs/mockups/home-screen.html` `.dropzone` (lines 61-71 of that mockup).
- Update `accept` attribute: `application/pdf,image/png,image/jpeg,image/heic,.pdf,.png,.jpg,.jpeg,.heic` (drop `webp`, add `heic`).
- States from `02-UI-SPEC.md` Dropzone table: idle / hover / dragging-over / file-selected / pre-validation-rejected.
- On file selected → call `uploadAndCreateWalkthrough({ file, onProgress })` from `@/lib/upload-flow` (per `02-RESEARCH.md` §Code Examples Operation 1).
- Pre-upload validation per CONTEXT.md AC #3, #11: SVG / >100MB rejected before any network request, with copy from `02-UI-SPEC.md` Upload error banner.
- Drag-drop trap to avoid: forgetting `event.preventDefault()` in `onDragOver` (called out in `02-RESEARCH.md` "Don't Hand-Roll" table).

---

### `apps/web/src/components/upload/upload-banner.tsx` (component, presentational)

**Analog:** `apps/web/src/app/walkthroughs/[id]/page.tsx` lines 66-70 + `apps/web/src/app/page.tsx` lines 71-75.

**Existing inline-error banner pattern:**
```tsx
{error ? (
  <p className="mt-4 rounded-md border border-[#f0b8b8] bg-[#fff5f5] px-4 py-3 text-sm text-[#8a1f1f]">
    {error}
  </p>
) : null}
```

**Apply (transform):**
- Banner shape (rounded-md border, padded, single-line text) carries over.
- Recolor: `bg-[var(--destructive-bg)] border-[var(--destructive)]` per UI-SPEC §Color §Borders.
- Drop the `searchParams.error` URL pattern entirely — the new banner reads from a React state prop populated by `upload-flow.ts` results (`{ ok: false, reason: string }`). No more `redirect(...?error=...)` (per `02-RESEARCH.md` §Q5 fix).
- Add a Retry button on mid-upload failures per UI-SPEC Upload error banner table.

---

### `apps/web/src/components/upload/home-tab-content.tsx` (component, request-response)

**Analog (exact):** `apps/web/src/app/page.tsx` lines 50-138 (the authed branch).

**Lift pattern:**
- Move the entire authed branch (lines 50-138) into a Client Component named `<HomeTabContent>`.
- Server Component (`apps/web/src/app/page.tsx`) keeps the unauthed branch (lines 15-46) and passes `walkthroughs` as a prop:
  ```tsx
  // apps/web/src/app/page.tsx (modified)
  export default async function Home(...) {
    const user = await getCurrentUser();
    if (!user) return <UnauthedLanding />;
    const walkthroughs = await getWalkthroughs();
    return <HomeTabContent user={user} walkthroughs={walkthroughs} />;
  }
  ```
- Inside `<HomeTabContent>`: walkthroughs list + `<Dropzone variant="home">`. On dropzone success → call `tabState.openWalkthrough(walkthroughId, name)` from the client tab manager.
- Recolor card list to dark theme (`bg-[var(--bg-chrome)]`, `border-[var(--border-1)]`, `text-[var(--text-muted)]` for meta).
- The walkthrough card `<Link>` becomes a `<button onClick={() => tabState.openWalkthrough(...)}>` since navigation is tab-driven (D-04 — no URL navigation as primary path). Deep-link to `/walkthroughs/<id>` still works for share-recipients.

---

### `apps/web/src/lib/upload-flow.ts` (utility, streaming + request-response)

**Analog (anti-pattern reference):** `apps/web/src/app/actions.ts` lines 147-213 (the legacy `uploadFloorPlan`). Treat as the **shape we are restructuring away from**, not as a template to copy.

**Anti-pattern to NOT copy (`actions.ts:147-213`):**
```ts
async function uploadFloorPlan(input: UploadFloorPlanInput) {
  ...
  const { error: uploadError } = await supabase.storage
    .from("walkthrough-assets")
    .upload(storagePath, input.file, {...});

  if (uploadError) {
    redirect(`/walkthroughs/${input.walkthroughId}?error=...`);  // <-- BUG: redirect() throws
  }

  const { error: floorError } = await supabase.from("floors").insert({...});
  if (floorError) {
    redirect(`/walkthroughs/${input.walkthroughId}?error=...`);  // <-- orphan storage object
  }
  ...
}
```

**Replacement pattern source:** `02-RESEARCH.md` §Code Examples Operation 1 (lines 644-715) — full `uploadAndCreateWalkthrough` reference drafted.

**Critical structural changes from the legacy:**
1. Bytes go via `XMLHttpRequest` from the browser direct to a Supabase signed upload URL — never through a Server Action (Pitfall §Server Action 1 MB cap).
2. Server Actions are sequenced strictly with try/catch; on any failure they return `{ ok: false, reason }` — never `redirect()` mid-flow.
3. DB writes happen **before** the signed upload URL is generated, so a CHECK / RLS rejection cannot leave an orphan storage object.
4. Pre-upload validation in client (`file.size`, extension allowlist) — fast-fail before any network.

---

### `apps/web/src/lib/floor-assets.ts` (utility, request-response — modify)

**Analog (in-place):** the file itself, lines 13-25 (`floorAssetFormatForFile`).

**Existing pattern (`apps/web/src/lib/floor-assets.ts:13-25`):**
```ts
export function floorAssetFormatForFile(file: File): FloorAssetFormat {
  const mime = file.type.toLowerCase();
  const name = file.name.toLowerCase();

  if (mime === "application/pdf" || name.endsWith(".pdf")) return "pdf";
  if (mime === "image/png" || name.endsWith(".png")) return "png";
  if (mime === "image/jpeg" || name.endsWith(".jpg") || name.endsWith(".jpeg")) {
    return "jpeg";
  }
  if (mime === "image/webp" || name.endsWith(".webp")) return "webp";

  throw new Error("Supported floor plan formats are PDF, PNG, JPEG, and WebP.");
}
```

**Apply (modify):**
- Add `if (mime === "image/heic" || name.endsWith(".heic")) return "heic";` branch.
- Rewrite the throw to a `RangeError` with a structured reason matching UI-SPEC error copy: e.g. `throw new RangeError("Unsupported format — try PDF, PNG, JPG, or HEIC.")`.
- Keep `webp` branch (legacy data may still reference it; types include it).
- Do **not** convert this to a `switch` — the existing chained `if` pattern works. If switching to a literal-union switch elsewhere (e.g. in the renderer's `format` discrimination), include `default: throw new RangeError(...)` per Phase 1 anti-pattern (CONTEXT.md line 96-97).

**Type extension dependency:** `packages/shared/src/types.ts:31` must add `'heic'` to `FloorAssetFormat` first, otherwise this won't typecheck.

---

### `apps/web/src/app/actions.ts` (server actions — modify)

**Analog (in-place):** the file itself, multiple sections.

**Pattern 1: requireUser + createClient bootstrap (every action, lines 14-16, 61-63, etc.):**
```ts
"use server";

export async function someAction(formData: FormData) {
  const user = await requireUser();
  const supabase = await createClient();
  ...
}
```

**Apply:** new Server Actions (`createSignedUploadUrlAction`, `registerFloorAssetAction`, `generateReadOnlyShareLinkAction`) start with this exact bootstrap.

**Pattern 2: revalidatePath + redirect on success (existing, lines 82-84):**
```ts
revalidatePath("/");
revalidatePath(`/walkthroughs/${walkthroughId}`);
redirect(`/walkthroughs/${walkthroughId}`);
```

**Apply (split):**
- For form-driven actions (the existing `inviteViewerAction`, `updateWalkthroughDetailsAction`): keep the `redirect()` pattern unchanged — they're called via `<form action={...}>` and need to navigate.
- For client-orchestrator-driven actions (`createSignedUploadUrlAction`, `registerFloorAssetAction`): return `{ ok: true, ... }` / `{ ok: false, reason }` — **never `redirect()`** between two DB mutations (Pitfall 1).

**Pattern source for the new actions:** `02-RESEARCH.md` §Code Examples Operation 1 (lines 718-853) — full reference drafted with `randomUUID`, `deriveWalkthroughName`, sequenced inserts, best-effort cleanup on failure, and `createSignedUploadUrl` from Supabase Storage.

**Defense-in-depth pattern (lines 17-21 of legacy `createWalkthroughAction`):**
```ts
const floorPlan = formData.get("floorPlan");
if (!(floorPlan instanceof File) || floorPlan.size === 0) {
  redirect("/?error=Choose%20a%20PDF%20or%20image%20to%20start");
}
```

**Apply:** new `createSignedUploadUrlAction` validates `fileSize > 0`, `fileSize <= 100*1024*1024`, and re-derives format server-side (don't trust client-supplied `fileType`).

---

### `apps/web/src/lib/walkthroughs.ts` (data layer — modify)

**Analog (in-place):** the file itself, lines 95-177 (`getWalkthroughDetails`).

**Parallel-fetch pattern (lines 111-154):**
```ts
const [
  { data: floors },
  { data: shares },
  { data: nodes },
  { data: mediaAssets },
  { data: notes },
  { data: audioRecordings },
] = await Promise.all([
  supabase.from("floors").select(...).order("level_index"),
  supabase.from("walkthrough_shares").select(...),
  supabase.from("nodes").select("id,floor_id,title,x,y,updated_at")...,  // <-- fields to update
  ...
]);
```

**Apply (modify):**
- Update the `nodes` selector field list: `x,y` → `page_index,x_pct,y_pct` (Phase 1 D-02 schema). The `NodeRecord` type (lines 47-54) needs same update.
- Reuse the `Promise.all` parallelism shape exactly.
- Per `02-RESEARCH.md` §Q8 recommendation: leave page→floor derivation client-side (PDF page count comes from `react-pdf onLoadSuccess`, server doesn't know it). So **don't** add a `pageEntries` field server-side; instead, the `<FloorRail>` component computes it from `pdf.numPages`.

**Signed-URL pattern (lines 156-186) stays unchanged:**
```ts
const floorsWithUrls = await Promise.all(
  ((floors as FloorRecord[] | null) ?? []).map(async (floor) => ({
    ...floor,
    floor_assets: await Promise.all(
      (floor.floor_assets ?? []).map(async (asset) => ({
        ...asset,
        signedUrl: await signedAssetUrl(asset),
      })),
    ),
  })),
);
```

**Apply:** copy verbatim. The 24-hour expiry (`60 * 60 * 24`) is locked per CONTEXT.md `<code_context>`.

---

### `supabase/migrations/<ts>_extend_floor_assets_format_heic.sql` (migration, DDL)

**Analog (role-match):** `supabase/migrations/20260425162708_fix_phase1_advisor_warnings.sql`.

**Drop+recreate constraint pattern (`fix_phase1_advisor_warnings.sql:5-6`):**
```sql
drop policy if exists walkthroughs_shared_select on public.walkthroughs;
create policy walkthroughs_shared_select on public.walkthroughs
  for select to authenticated
  using (...)
```

**Apply (translated for CHECK constraint):**
```sql
alter table public.floor_assets drop constraint if exists floor_assets_format_check;
alter table public.floor_assets
  add constraint floor_assets_format_check
  check (format in ('pdf','png','jpeg','webp','heic'));
```

**Filename:** match the `YYYYMMDDHHMMSS_short_description.sql` convention from existing migrations (`20260425153252_phase1_capture_schema.sql`, `20260425162708_fix_phase1_advisor_warnings.sql`).

**Caveat:** CONTEXT.md `## DO NOT CHANGE` lists `supabase/migrations/`. `02-RESEARCH.md` §Runtime State Inventory explicitly flags this single CHECK-constraint extension as needing a user waiver. Planner must surface this to the user before the migration lands.

---

### `apps/web/scripts/copy-pdf-worker.mjs` (utility, file-I/O)

**Analog:** none in repo (no existing build scripts).

**Pattern source:** `02-RESEARCH.md` §Pattern 2 (lines 437-446) — full reference drafted:
```js
import fs from 'node:fs'
import path from 'node:path'
const src = path.resolve('node_modules/pdfjs-dist/build/pdf.worker.min.mjs')
const dst = path.resolve('public/pdf.worker.min.mjs')
fs.copyFileSync(src, dst)
console.log('[pdf-worker] copied to', dst)
```

**Hook-up:** add `"postinstall": "node ./scripts/copy-pdf-worker.mjs"` to `apps/web/package.json` scripts.

**Decision (per `02-RESEARCH.md` §Runtime State Inventory):** keep `apps/web/public/pdf.worker.min.mjs` in git so first-clone works without `npm install`.

---

### `apps/web/next.config.ts` (config — recreate)

**Analog:** none in repo (file is deleted in working tree per CONTEXT.md `<code_context>` line 127).

**Pattern source:** `02-RESEARCH.md` File-to-component map (line 228):
```ts
// apps/web/next.config.ts
import type { NextConfig } from 'next';
const config: NextConfig = {
  transpilePackages: ['@walkthrough/shared'],
  experimental: {
    serverActions: {
      bodySizeLimit: '2mb',  // defensive headroom for metadata posts
    },
  },
};
export default config;
```

**Image config (if `next/image` is used for non-Supabase URLs):** not needed — all asset URLs are Supabase signed URLs and will use `unoptimized` per the existing `<Image unoptimized>` pattern (legacy detail page line 292).

---

### `apps/web/src/app/globals.css` (config — recreate)

**Analog:** none in repo (deleted in working tree per `02-RESEARCH.md` §Q10).

**Pattern source:** `02-RESEARCH.md` §Q10 (lines 1156-1186) — full file drafted:
```css
@import 'tailwindcss';

:root {
  --bg-canvas: #0f1115;
  --bg-chrome: #14171f;
  --bg-canvas-deep: #0a0c10;
  --bg-tab-active: #1a1d24;
  --bg-elev-1: #1e222b;
  --bg-elev-2: #232a36;
  --border-1: #232730;
  --border-2: #2a2f3a;
  --text-primary: #e8eaed;
  --text-secondary: #cbd1d9;
  --text-muted: #9aa0a6;
  --accent: #3b82f6;
  --accent-bg: #1e2a44;
  --accent-bg-hover: #11203a;
}

body { color-scheme: dark; }
```

**Apply:** copy verbatim. All token values mirror the mockup palette validated by `02-UI-SPEC.md` §Color.

---

### `apps/web/src/app/layout.tsx` (layout — modify)

**Analog (in-place):** the file itself.

**Existing structure (`apps/web/src/app/layout.tsx:20-36`):**
```tsx
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`} suppressHydrationWarning>
      <body className="min-h-full flex flex-col" suppressHydrationWarning>
        {children}
      </body>
    </html>
  );
}
```

**Apply (modify):** make the function `async`, fetch `getCurrentUser()`, conditionally wrap children in `<TabShellWrapper>`. Pattern source: `02-RESEARCH.md` §Q9 (lines 1130-1148):
```tsx
import { getCurrentUser } from '@/lib/auth';
import { TabShellWrapper } from '@/components/tab-shell/tab-shell-wrapper';

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`} suppressHydrationWarning>
      <body suppressHydrationWarning className="bg-[#0f1115] text-[#e8eaed] min-h-screen">
        {user ? <TabShellWrapper user={user}>{children}</TabShellWrapper> : children}
      </body>
    </html>
  );
}
```

**Keep:** `Geist`/`Geist_Mono` font setup (lines 1-13), `metadata` export (lines 15-18), `suppressHydrationWarning` (locked carry-forward).

---

## Shared Patterns

### Authentication

**Source:** `apps/web/src/lib/auth.ts:25-33` (`requireUser`).

**Apply to:** every Server Action in `apps/web/src/app/actions.ts` (existing + new), and `apps/web/src/app/walkthroughs/[id]/page.tsx` RSC.

```ts
import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";

export async function requireUser(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/auth");
  }
  return user;
}
```

**Convention:** every Server Action's first line is `const user = await requireUser();`. Every authed RSC page does the same. Unauthed branches use `getCurrentUser()` (returns `null`) and render a marketing/landing path.

---

### Supabase server client

**Source:** `apps/web/src/utils/supabase/server.ts:1-27`.

**Apply to:** every RSC and Server Action.

```ts
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

export const createClient = async () => {
  const cookieStore = await cookies();
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    { cookies: { getAll() {...}, setAll(...) {...} } },
  );
};
```

**Apply:** `import { createClient } from "@/utils/supabase/server";` then `const supabase = await createClient();`. Never call `createServerClient` directly. The browser equivalent (`apps/web/src/utils/supabase/client.ts`) is for Client Components needing direct Supabase calls (e.g. browser-side signed URL refresh — Phase 2 doesn't need this).

---

### Error result shape (new pattern for Phase 2)

**Source:** `02-RESEARCH.md` §Code Examples Operation 1 (lines 731-733) — drafted result type:
```ts
type CreateSignedResult =
  | { ok: true; walkthroughId: string; floorId: string; assetId: string; uploadUrl: string }
  | { ok: false; reason: string };
```

**Apply to:** every new Server Action that's called from a client orchestrator (`createSignedUploadUrlAction`, `registerFloorAssetAction`, `generateReadOnlyShareLinkAction`, possibly a new `renameWalkthroughAction`).

**Why:** legacy actions use `redirect(...?error=...)` which (a) caused CONC-01 silent-drop bug (Pitfall 1) and (b) breaks for client-orchestrated flows where we need to surface the reason inline. The discriminated union lets the client `if (!result.ok) showBanner(result.reason)`.

**Co-exists with:** the existing form-driven actions (`inviteViewerAction`, `updateWalkthroughDetailsAction`, `createWalkthroughAction`) keep their `redirect()` shape for backward compatibility; only client-orchestrated actions adopt the new shape.

---

### Field naming (camelCase TS / snake_case DB)

**Source:** `apps/web/src/lib/walkthroughs.ts:1-77` shows the convention end-to-end:
- Supabase select strings use snake_case (`level_index`, `floor_id`, `active_asset_id`, `original_filename`).
- TypeScript types preserve snake_case in `*Record` types when they mirror DB rows directly (e.g. `FloorRecord` line 21-27 has `level_index: number`, `active_asset_id: string | null`).
- Helper-derived fields are camelCase (`signedUrl?: string | null` at line 37).

**Apply:** Phase 2 new types in `walkthroughs.ts` follow this pattern. The `pageEntries` derived field (if it lands server-side) is camelCase.

**Caveat:** `packages/shared/src/types.ts` uses **camelCase throughout** (`levelIndex`, `floorId`, `walkthroughId`) because it's the canonical entity contract that mobile uses too. The web data layer's `*Record` types intentionally mirror DB shape (snake_case) for ease of `select(...)` round-tripping. Don't conflate.

---

### Phase 1 anti-pattern: literal-union switch needs runtime default

**Source:** CONTEXT.md `<canonical_refs>` lines 96-97; `02-RESEARCH.md` §Anti-Patterns line 516.

**Apply to:**
- `apps/web/src/lib/floor-assets.ts` `floorAssetFormatForFile` — convert to switch OR keep `if`-chain but ensure final throw is `RangeError`.
- Any `format === "pdf"` switch in `image-renderer.tsx` / `pdf-renderer.tsx` discrimination.
- `tab.kind === 'home'` switches in `tab-state.ts`, `tab-shell.tsx`, `tab-strip.tsx`.

**Pattern:**
```ts
switch (asset.format) {
  case 'pdf': return <PdfRenderer ... />;
  case 'png':
  case 'jpeg':
  case 'webp': return <ImageRenderer ... />;
  case 'heic': return <HeicRenderer ... />;
  default:
    throw new RangeError(`Unsupported floor asset format: ${asset.format}`);
}
```

---

### Phase 1 locked contract: coordinate types

**Source:** `packages/shared/src/coords.ts:1-50` (and snapshots in `packages/shared/src/__snapshots__/coords.test.ts.snap`).

**Apply to:** any node coordinate read/write in the new viewer. Phase 2 only **renders** existing nodes (Phase 3 places new ones), so the planner mostly cares about:
- `NodeRecord` type in `walkthroughs.ts` must change `x,y` to `pageIndex,xPct,yPct`.
- Pin overlays (`<NodeOverlay>` from legacy line 296-320) need rewriting to consume `xPct` / `yPct` (fractions in [0..1], NOT 0..100) and `pageIndex`.

**DO NOT modify:** `packages/shared/src/coords.ts`, `packages/shared/src/outbox.ts`, `packages/shared/src/__snapshots__/coords.test.ts.snap` (CONTEXT.md `## DO NOT CHANGE`).

---

### Encoding / typography defensive measures

**Source:** `02-RESEARCH.md` Pitfall 8 (line 624-630).

**Apply to:** every new `.tsx` file that emits `·` separators (top bar meta, floor rail meta, walkthrough card meta).

**Pattern:** use `{' · '}` JSX expression OR `&middot;` HTML entity, never a literal `·` character. Save files as UTF-8 without BOM. This dodges the `Â·` artifact regression observed in legacy `walkthroughs/[id]/page.tsx:52`.

---

### Storage path derivation

**Source:** `apps/web/src/lib/floor-assets.ts:27-36` + `packages/shared/src/storage.ts:40-53` (`walkthroughStoragePath`).

**Apply to:** `createSignedUploadUrlAction` in `actions.ts`. The path must place `ownerId` first per Supabase RLS policy `walkthrough_assets_owner_insert` (`supabase/migrations/20260425153252_phase1_capture_schema.sql:579-584`).

```ts
const storagePath = storagePathForFloorUpload({
  ownerId: user.id,
  walkthroughId,
  assetId,
  kind: 'source',
  file: { name: input.fileName, type: input.fileType } as File,
});
```

**Locked invariant:** never hand-roll the storage path. Always go through `walkthroughStoragePath` (shared package) so RLS continues to work and the version segment (`v1`) is consistent.

---

## No Analog Found

Files with no close existing match in this codebase. Planner should rely on `02-RESEARCH.md` patterns + `02-UI-SPEC.md` for these.

| File | Role | Data Flow | Reason |
|------|------|-----------|--------|
| `apps/web/src/components/tab-shell/tab-pill.tsx` | component | event-driven | No existing tab-pill UI exists. Use `02-UI-SPEC.md` §Tab pill states + mockup `.toolbar button` chrome (40×40) re-styled to 200×36 pill. |
| `apps/web/src/components/tab-shell/tab-state.ts` | utility (hook) | event-driven | No existing localStorage-backed React hook. `02-RESEARCH.md` §Pattern 1 has a full implementation drafted. |
| `apps/web/src/components/tab-shell/restore-prompt.tsx` | component (modal) | event-driven | No existing modal. `02-UI-SPEC.md` Restore prompt copy + `<dialog>` element pattern from `02-RESEARCH.md` "Don't Hand-Roll" table. |
| `apps/web/src/components/viewer/saved-indicator.tsx` | component | event-driven | No existing relative-time indicator. `02-RESEARCH.md` §Code Examples Operation 3 has a full implementation. |
| `apps/web/src/components/viewer/viewer-toolbar.tsx` | component | event-driven | No existing floating toolbar. Mockup `.toolbar` (lines 52-75 of `walkthrough-screen.html`) + `02-UI-SPEC.md` Toolbar table. |
| `apps/web/src/components/viewer/zoom-controls.tsx` | component | event-driven | No existing zoom UI. Mockup `.zoom` + `02-UI-SPEC.md` Zoom controls. |
| `apps/web/src/components/viewer/heic-renderer.tsx` | component | streaming | No existing HEIC decode. `02-RESEARCH.md` §Pattern 3 + Pitfall 5. |
| `apps/web/src/components/upload/progress-bar.tsx` | component | event-driven | No existing real-progress UI. Mockup `.progress-bar` (lines 108-110 of `home-screen.html`) + XHR onprogress in `02-RESEARCH.md` §Code Examples Operation 1. |
| `apps/web/scripts/copy-pdf-worker.mjs` | build script | file-I/O | No existing build scripts in `apps/web/scripts/` (directory itself is new). `02-RESEARCH.md` §Pattern 2 has the full script. |
| `apps/web/next.config.ts` | config | n/a | File deleted in working tree; no analog to compare against. `02-RESEARCH.md` File-to-component map line 228 has the recreated file shape. |
| `apps/web/src/app/globals.css` | config | n/a | File deleted in working tree. `02-RESEARCH.md` §Q10 has the recreated file. |

---

## Metadata

**Analog search scope:**
- `apps/web/src/app/**/*.{ts,tsx}` (routes, Server Actions)
- `apps/web/src/components/**/*.{ts,tsx}` (only `app-header.tsx` exists)
- `apps/web/src/lib/**/*.ts` (data layer + auth + floor-assets)
- `apps/web/src/utils/**/*.ts` (Supabase clients)
- `packages/shared/src/**/*.ts` (types, coords, naming, storage, outbox)
- `supabase/migrations/*.sql` (DDL patterns)
- `docs/mockups/*.html` (visual references for hand-rolled components)

**Files scanned:** 24 TypeScript/TSX, 3 SQL, 3 HTML mockups.

**Cross-references not loaded into context but cited:**
- `node_modules/next/dist/docs/01-app/02-guides/lazy-loading.md` (cited by RESEARCH.md §Pattern 2/3, Pitfalls 4-5)
- `node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/parallel-routes.md` (cited by RESEARCH.md §Q1)
- `node_modules/next/dist/docs/01-app/03-api-reference/05-config/01-next-config-js/serverActions.md` (cited by RESEARCH.md §Q6, Pitfall 1)
- `node_modules/next/dist/docs/01-app/01-getting-started/07-mutating-data.md` (cited by RESEARCH.md Pitfall 1)

**Pattern extraction date:** 2026-04-25

---

*Phase: 02-web-viewer-shell-format-support*
