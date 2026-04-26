# Phase 2: Web Viewer Shell + Format Support — Research

**Researched:** 2026-04-25
**Domain:** Next 16 App Router web app · `react-pdf` PDF rendering · HEIC decode · Supabase Storage upload pipeline · client-side tab shell
**Confidence:** HIGH on stack mechanics; MEDIUM on Drawboard tab UX (help docs partially gated, used search-snippet evidence); HIGH on the broken upload diagnosis

## Summary

Phase 2 replaces the legacy form-style detail page with a real full-screen viewer and rebuilds the upload pipeline, all sitting inside a tab-based web shell modeled on Drawboard PDF. The hardest research questions weren't about which libraries to use — `react-pdf` and the Supabase signed-upload-URL pattern were already locked or close to it — they were about how to compose them on Next 16: parallel routes can't model n-tabs, Server Actions cap at 1 MB body so they cannot ship a 100 MB upload, and Turbopack's worker resolution actively breaks `react-pdf`'s default setup. Each of those corners has a clean answer once you read the Next 16 docs in `node_modules/next/dist/docs/` rather than relying on training data.

**Primary recommendation:** Build a fully client-side tab shell that owns navigation; keep `/walkthroughs/[id]` as a deep-link entry point only. Render `react-pdf` inside a `next/dynamic({ ssr: false })` component with the worker hosted from `public/` (not from `pdfjs-dist/build` via Turbopack, which is broken). Upload through a Supabase signed upload URL via `XMLHttpRequest.upload.onprogress` — bypass Server Actions for the file bytes, but keep Server Actions for the metadata steps. Fix the silent-PDF-drop bug by linearizing `uploadFloorPlan` (no `redirect()` between Storage and DB writes — that mid-flow throw is the prime CONC-01 suspect) and add `floor_assets.format = 'heic'` to the schema CHECK in the same migration that lands.

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions

**Tab-based web shell**

- **D-01:** Web app runs in a tab-based shell modeled on **Drawboard PDF**. Tabs sit above the viewer's top bar. The **Home tab** is always present and **cannot be closed**. Each open walkthrough is its own tab. **Mobile is explicitly NOT tabbed** — mobile keeps the existing Home → tap → open → back-to-home flow (Phase 4 honors this).
- **D-02:** Re-clicking a walkthrough that's already open **focuses the existing tab** (no duplicate tabs). Walkthrough tabs have a hover-X close button. The Home tab has no X.
- **D-03:** On browser reload (or app re-launch), **prompt the user**: "Reopen the tabs you had open, or start fresh with just Home?" — Chrome / Drawboard-style restore prompt, not silent restore. Open tab IDs persist in `localStorage`.
- **D-04:** **No "Done" button. No back arrow.** Navigation is entirely via tabs — click the Home tab to leave a walkthrough. (REQUIREMENTS.md VIEW-02 mentions a Done button; this decision overrides it.)

**Upload flow (full rebuild)**

- **D-05:** **Full polished rebuild of the upload UX**, not a minimal fix. Drag-drop zone, real-percentage progress bar, inline error banner with the specific reason + Retry. The legacy silent-drop bug (CONC-01) gets fixed as part of this rebuild.
- **D-06:** Upload available in **two places**: (a) the **Home tab** (primary path — uploading creates a walkthrough and opens it as a new tab) and (b) **inside an open walkthrough tab** as "Add floor" / "Replace source".
- **D-07:** Newly-created walkthroughs **always open with their first floor in place** — no "empty walkthrough tab" state.
- **D-08:** **Max upload size: 100 MB** per file. **Pre-upload validation** (extension + size) reports issues immediately rather than mid-stream.

**Format support**

- **D-09:** Accept **PDF (single + multi-page), PNG, JPG / JPEG, HEIC**. **SVG rejected** with a clear message. Original uploaded file preserved unchanged in Supabase Storage as source of truth (FMT-04 — locked).
- **D-10:** **HEIC strategy: lazy-loaded JS decoder in browser.** Loaded on demand only when a HEIC asset opens; never in the main bundle. Original HEIC stays untouched in storage. Phase 2 must verify the lazy-load actually keeps HEIC code out of the main bundle.
- **D-11:** **Multi-page PDF = multi-floor walkthrough.** Each PDF page becomes its own "floor" in the left rail (FMT-03 — locked).

**Top-bar chrome**

- **D-12:** **Title is inline-editable** — click the title text in the top bar; it becomes an input; blur saves. No pencil icon, no settings menu.
- **D-13:** **Share button opens a modal** containing (a) the existing invite-by-email form and (b) a "Copy read-only link" option.
- **D-14:** **Recording dot is hidden in Phase 2.** Audio recording does not ship until Phase 5.

**Empty state in viewer tab**

- **D-15:** A walkthrough tab **cannot exist without at least one floor** — canvas-empty state is unreachable for newly-created walkthroughs.
- **D-16:** Left rail (floors list) **hides entirely** when a walkthrough has zero floors; canvas takes full width. Useful for the brownfield-orphan case.

### Claude's Discretion

- Continuous-scroll page rendering — virtualized vs render-all (default: virtualize once PDF page count > ~10).
- Zoom min / max bounds (must support `+`, `-`, fit-page, fit-width per VIEW-09; pinch-on-trackpad nice-to-have).
- Auto-save debounce timing (probably 500–1000 ms after last edit).
- Floor thumbnail rendering strategy — `react-pdf` `renderToCanvas` client-side vs server-side rasterization.
- Tab visual styling, density, and pinned-Home-tab ornament.
- `localStorage` shape for "tabs open across sessions."
- Modal library or pattern for the Share modal — **no new heavyweight deps**.
- How `/walkthroughs/[id]` composes with the tab shell (parallel routes vs client-side tab manager rendering route segments by tab ID vs entirely client-side tab shell that owns navigation).

### Deferred Ideas (OUT OF SCOPE)

- **Brownfield 0-floor walkthroughs cleanup** — decide during Phase 2 planning, ship the cleanest fix, possibly fold the SQL migration into the CONC-04 work in Phase 6.
- **Tabs syncing across browser windows / devices** — not in scope.
- **Tab right-click context menu** — Drawboard has these; we don't need them this milestone.
- **Pen + highlighter actual drawing** — buttons exist + toggle state, drawing logic stubbed.
- **Notes drawer** — NOTE-01 / NOTE-02 are Phase 3.
- **Conflict UI / version-aware sync** — Phase 5.
- **Real-device PDF render perf testing** — Phase 6.
- **Mobile tab UX** — Phase 4 (and the user explicitly said NO tabs on mobile).

</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|------------------|
| VIEW-01 | Walkthrough route renders full-screen viewer instead of form layout | §Architecture Q1 (tab shell) + new viewer component tree |
| VIEW-02 | Top bar: title, meta, recording indicator, share, done | §Q12 — recording indicator hidden per D-14; Done button removed per D-04 |
| VIEW-03 | Left rail of floors with thumbnails, click-to-jump | §Q3 (`react-pdf` thumbnails) + §Q8 (page→floor mapping) |
| VIEW-04 | Center canvas continuous scroll page-by-page | §Q3 (`react-pdf` `<Document><Page/></Document>` continuous), §Discretion (virtualize >10 pages) |
| VIEW-05 | PDFs render natively via `react-pdf` with no SSR / Turbopack worker errors | §Q3 — `dynamic({ ssr: false })` + worker copied to `public/` |
| VIEW-06 | PNG, JPG / JPEG render directly | §Q3 — `<img>` or `next/image` with `unoptimized` |
| VIEW-07 | HEIC renders correctly, lazy decode, no main-bundle impact | §Q4 — recommend `libheif-js` via `await import()` |
| VIEW-08 | Floating side toolbar (select, place node, notes, pen, highlighter, photo, video) — pen/highlighter stubbed | §Mockup translation; Phase 3 wires real interactions |
| VIEW-09 | Zoom: `+`, `-`, fit-page, fit-width | §Q3 — `react-pdf` `Page` accepts `scale` prop |
| FMT-01 | Upload accepts PDF (single or multi-page) | §Q5 — fixed upload pipeline + §Q8 |
| FMT-02 | Upload accepts PNG, JPG / JPEG, HEIC | §Q5 + §Schema constraint — must ALTER `floor_assets.format` CHECK |
| FMT-03 | Multi-page PDFs map to multi-floor walkthroughs | §Q8 — at-render-time mapping recommended |
| FMT-04 | Original uploaded file preserved unchanged | §Q5 — direct upload via signed URL preserves bytes |
| FMT-05 | SVG not accepted, clear rejection message | §Q5 — pre-upload validation in client |
| SAVE-01 | All edits auto-save without manual save button | §Q7 — debounce + `useTransition` Server Action |
| SAVE-02 | "saved Xm ago" relative-time indicator | §Q7 — `Intl.RelativeTimeFormat` + `setInterval` |
</phase_requirements>

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|-------------|----------------|-----------|
| Tab shell state (which tabs open, which active, restore prompt) | Browser / Client | localStorage | Pure UI state, no server semantics. Drawboard prompt is purely client-driven. |
| Walkthrough tab content (RSC fetch + viewer render) | Frontend Server (RSC) | API (Supabase RLS) | Reuse `getWalkthroughDetails()` SSR pattern; viewer Components are mostly Client (`react-pdf` is browser-only) |
| PDF / image rendering | Browser / Client | — | `react-pdf`, `<img>`, HEIC decoder all run client-side; no server raster pipeline (PROJECT.md decision) |
| HEIC decode | Browser / Client (lazy chunk) | — | D-10 mandates lazy in-browser; no server-side conversion |
| Upload bytes (large file POST) | Browser / Client → Storage direct | — | Server Action 1 MB body cap rules out funneling 100 MB through it; signed URL + XHR is the standard pattern |
| Upload metadata writes (`walkthroughs` / `floors` / `floor_assets` rows) | API / Backend (Server Action) | — | Keep current Server Action pattern; sequencing fix is the CONC-01 root cause |
| Title rename auto-save | API / Backend (Server Action) | — | Reuse `updateWalkthroughDetailsAction`; called from client `onBlur` |
| Share invite + read-only link generation | API / Backend (Server Action) | — | Reuse `inviteViewerAction`; new `generateReadOnlyShareLinkAction` Server Action |
| Auth / session refresh | Frontend Server (proxy) | — | DO NOT TOUCH — `apps/web/src/proxy.ts` + `utils/supabase/middleware.ts` (locked carry-forward from Phase 1) |
| Tab persistence across reloads | Browser / Client (localStorage) | — | Per-browser only. No server state. |

## Standard Stack

### Core (already installed)

| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| `next` | 16.2.4 | Web app framework | Locked stack [VERIFIED: `apps/web/package.json:11`]. Latest stable on npm at research time [VERIFIED: `npm view next version` → 16.2.4] |
| `react` / `react-dom` | 19.2.4 | UI runtime | Locked [VERIFIED: `apps/web/package.json:12-13`] |
| `@supabase/ssr` | 0.10.2 | Server-side Supabase client (cookie-based auth) | Locked. Re-use `apps/web/src/utils/supabase/server.ts` verbatim [CITED: `apps/web/src/utils/supabase/server.ts:1-27`] |
| `@supabase/supabase-js` | 2.104.1 | Storage / DB client | Locked [VERIFIED: `apps/web/package.json:9`] |
| `tailwindcss` + `@tailwindcss/postcss` | ^4 | Styling | Locked. Tailwind v4 uses inline arbitrary colors (`bg-[#0f1115]`); we'll mirror the dark mockup palette |
| `@walkthrough/shared` | workspace | Shared types + coords + outbox | Phase 1 contracts. Phase 2 consumes `coords.ts` and the FloorAsset/Walkthrough types |

### New for Phase 2

| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| `react-pdf` | 10.4.1 | Native PDF rendering on web | The `react-pdf` author's package, MIT license, peer-dep `react ^19.0.0` is satisfied [VERIFIED: `npm view react-pdf peerDependencies` shows `react: ^16.8.0 \|\| ^17.0.0 \|\| ^18.0.0 \|\| ^19.0.0`]. Latest version published 2026-02-25 [VERIFIED: `npm view react-pdf time.modified` = `2026-02-25T14:28:31.074Z`]. PROJECT.md "Native PDF rendering on both web and mobile" decision points at `react-pdf` for web [CITED: `.planning/PROJECT.md:151`] |
| `pdfjs-dist` | 5.6.205 | PDF.js runtime that `react-pdf` depends on | Transitive; we don't import directly except for the worker path. Latest [VERIFIED: `npm view pdfjs-dist version`] |
| `libheif-js` | 1.19.8 | HEIC → ImageData decoder, WASM-backed | See §Q4 below for the comparison. Maintained, recently published 2025-06-12 [VERIFIED: `npm view libheif-js time.modified`] |

### Alternatives Considered

| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| `react-pdf` | `pdfjs-dist` directly | More control, but you re-implement the React integration; worth it only if we hit a `react-pdf` wall, which Phase 1 contract didn't suggest |
| `react-pdf` | `react-pdf-kit` (different package) | Not the same library; smaller user base; PROJECT.md already named `react-pdf` |
| `libheif-js` | `heic2any` 0.0.4 | `heic2any` published version is from **2023-03-29** [VERIFIED: `npm view heic2any time.modified`], hasn't seen updates in 3 years. Bundle ≈ 2.7 MB [CITED: web search 2025]. `libheif-js` is the upstream library `heic2any` wraps — going direct is one less indirection and avoids an unmaintained dependency |
| `libheif-js` | `heic-decode` 2.1.0 | `heic-decode` is browser-friendly, smaller surface (just `decode()`), recently published 2025-07-04 [VERIFIED]. **Recommend `heic-decode` actually**, with `libheif-js` as fallback if its API turns out too thin (only one method) — see §Q4 for the rationale |
| Server-side HEIC conversion | (skipped) | D-10 explicitly forbids it. Originals must stay unchanged in storage (FMT-04). |

**Installation (npm, since this monorepo uses npm workspaces, not pnpm):**

```bash
# From repo root
npm install --workspace=@walkthrough/web react-pdf@10 heic-decode@2
# pdfjs-dist installs as a transitive of react-pdf; no direct install needed
```

**Worker file deployment.** Copy the worker from `node_modules/pdfjs-dist/build/pdf.worker.min.mjs` to `apps/web/public/pdf.worker.min.mjs` once — easiest is a `postinstall` script that does the copy, so the worker stays in sync with the installed `pdfjs-dist` version. Then set `pdfjs.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs'`. Do **not** use `new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url)` — that's the upstream-broken path under Turbopack [CITED: `https://github.com/wojtekmaj/react-pdf/issues/1856` — workaround exists but is "closed as not planned"].

**Version verification:** Versions confirmed against the npm registry on 2026-04-25. Validity window for re-check: 30 days for `react-pdf` (active project), 90 days for `libheif-js` / `heic-decode` (slow-moving WASM packages).

## Architecture Patterns

### System Architecture Diagram

```
                                  ┌──────────────────────────────────────┐
   User                            │ Tab Shell (Client Component)          │
   click on                        │                                       │
   walkthrough card  ─────────────▶│ - reads localStorage tab IDs          │
                                   │ - renders TabBar (Home + N walkthrus) │
                                   │ - manages active tab via React state  │
                                   │ - on duplicate-open: focuses existing │
                                   │ - on reload: shows restore prompt     │
                                   │                                       │
                                   │  ┌─ HomeTab (RSC fetch -> Client) ─┐  │
                                   │  │ walkthroughs list, dropzone     │  │
                                   │  └─────────────────────────────────┘  │
                                   │  ┌─ WalkthroughTab[id] (Client) ───┐  │
                                   │  │ fetched once via Server Action   │  │
                                   │  │ ┌─ TopBar (title, meta, Share)  │  │
                                   │  │ ├─ LeftRail (floor thumbnails)  │  │
                                   │  │ ├─ Toolbar (floating)           │  │
                                   │  │ └─ Canvas (continuous scroll)   │  │
                                   │  │     └─ PdfRenderer (lazy ssr:false)
                                   │  │     └─ ImageRenderer            │  │
                                   │  │     └─ HeicRenderer (lazy chunk)│  │
                                   │  └─────────────────────────────────┘  │
                                   └──────────┬───────────────────────────┘
                                              │
                Server Actions for metadata   │   Direct browser → Storage upload
                (rename, share, create-row)   │   (signed URL + XHR progress)
                                              ▼
                                  ┌──────────────────────────────────────┐
                                  │ Next.js Server (App Router, RSC)      │
                                  │ - actions.ts: createWalkthroughAction │
                                  │ - actions.ts: updateDetailsAction     │
                                  │ - actions.ts: createSignedUploadUrl   │  ◀── NEW
                                  │ - actions.ts: registerFloorAssetAction│  ◀── NEW
                                  │ - actions.ts: inviteViewerAction      │
                                  │ - lib/walkthroughs.ts: getDetails     │
                                  └──────────┬───────────────────────────┘
                                              │
                                              ▼
                                  ┌──────────────────────────────────────┐
                                  │ Supabase                              │
                                  │ - Postgres tables (walkthroughs,      │
                                  │   floors, floor_assets, ...)          │
                                  │ - Storage bucket: walkthrough-assets  │
                                  │   (1 GB limit, RLS owner-prefix)      │
                                  └──────────────────────────────────────┘
```

**File-to-component map:**

| Concept | Implementation | Notes |
|---------|---------------|-------|
| Tab shell root | New: `apps/web/src/components/tab-shell/tab-shell.tsx` (client) | Wraps `app/layout.tsx` children when authed |
| Tab strip | New: `apps/web/src/components/tab-shell/tab-strip.tsx` (client) | Renders TabPill + Home tab |
| Home tab content | Existing `apps/web/src/app/page.tsx` → repurpose as `<HomeTabContent>` | Server Component for the initial walkthroughs list |
| Walkthrough tab content | New: `apps/web/src/components/viewer/walkthrough-viewer.tsx` (client) | The big one. Reads data from a thin RSC wrapper at `/walkthroughs/[id]/page.tsx` |
| Top bar | New: `apps/web/src/components/viewer/viewer-top-bar.tsx` | Inline-edit title + Share button |
| Left rail | New: `apps/web/src/components/viewer/floor-rail.tsx` | Hides via `hidden` when zero floors (D-16) |
| Toolbar | New: `apps/web/src/components/viewer/viewer-toolbar.tsx` | Tools as button state; pen/highlighter visually toggle, no draw logic |
| Zoom controls | New: `apps/web/src/components/viewer/zoom-controls.tsx` | +/-/fit-page/fit-width |
| PDF renderer | New: `apps/web/src/components/viewer/pdf-renderer.tsx` (client, `'use client'`) | Wraps `react-pdf`'s `<Document><Page/></Document>` |
| Image renderer | New: `apps/web/src/components/viewer/image-renderer.tsx` | `<img>` for png/jpeg; HeicRenderer for heic |
| HEIC renderer | New: `apps/web/src/components/viewer/heic-renderer.tsx` | `await import('heic-decode')` inside a `useEffect` |
| Upload dropzone | New: `apps/web/src/components/upload/dropzone.tsx` | Drag-drop + file picker + pre-validation |
| Upload pipeline | New: `apps/web/src/lib/upload-flow.ts` | Orchestrates: signed-URL → XHR upload → register-asset Server Action |
| Share modal | New: `apps/web/src/components/viewer/share-modal.tsx` | Reuses existing `inviteViewerAction`; new "Copy link" button |
| Server Actions (extend) | `apps/web/src/app/actions.ts` | Add: `createSignedUploadUrlAction`, `registerFloorAssetAction`, `generateReadOnlyShareLinkAction`. Keep `inviteViewerAction`, `updateWalkthroughDetailsAction`. **Refactor (don't replace)** `uploadFloorPlan` — see §Q5 |
| Data layer (extend) | `apps/web/src/lib/walkthroughs.ts` | Extend `getWalkthroughDetails()` to also derive page-N → floor-N for PDFs. Or do it client-side; see §Q8 |
| Format detection (extend) | `apps/web/src/lib/floor-assets.ts` | Add HEIC; add literal-union `default: throw RangeError(...)` per Phase 1 anti-pattern |
| Schema migration | New: `supabase/migrations/<ts>_add_heic_format.sql` | `ALTER TABLE floor_assets DROP CONSTRAINT ... CHECK (format IN ('pdf','png','jpeg','webp','heic'))` — see §Q4 |
| `next.config.ts` | Re-create from scratch | Working tree shows it deleted. New config needs `transpilePackages: ['@walkthrough/shared']` (existing) and `serverActions.bodySizeLimit: '2mb'` (defensive, since metadata posts are tiny but multi-step actions might cross the default 1 MB) |
| `globals.css` | Re-create from scratch | Working tree shows it deleted. Tailwind 4 + dark theme custom properties. See §Q10 |

### Recommended Project Structure (deltas to existing)

```
apps/web/
├── public/
│   └── pdf.worker.min.mjs            # NEW — copied from pdfjs-dist by postinstall
├── src/
│   ├── app/
│   │   ├── globals.css               # RECREATE — dark palette + Tailwind v4
│   │   ├── layout.tsx                # MODIFY — wrap children in <TabShell> when authed
│   │   ├── page.tsx                  # KEEP — content reused as HomeTabContent
│   │   ├── walkthroughs/[id]/
│   │   │   └── page.tsx              # REWRITE — RSC that fetches details + renders <WalkthroughViewer>
│   │   └── actions.ts                # EXTEND — see §Q5/Q6
│   ├── components/
│   │   ├── app-header.tsx            # RETIRE or refactor — user menu moves to tab-strip far-right
│   │   ├── tab-shell/                # NEW
│   │   │   ├── tab-shell.tsx
│   │   │   ├── tab-strip.tsx
│   │   │   ├── tab-pill.tsx
│   │   │   ├── tab-state.ts          # Client-side tab manager (Zustand-free; just useState + localStorage)
│   │   │   └── restore-prompt.tsx
│   │   ├── viewer/                   # NEW
│   │   │   ├── walkthrough-viewer.tsx
│   │   │   ├── viewer-top-bar.tsx
│   │   │   ├── floor-rail.tsx
│   │   │   ├── viewer-toolbar.tsx
│   │   │   ├── zoom-controls.tsx
│   │   │   ├── pdf-renderer.tsx
│   │   │   ├── image-renderer.tsx
│   │   │   ├── heic-renderer.tsx
│   │   │   └── share-modal.tsx
│   │   └── upload/                   # NEW
│   │       ├── dropzone.tsx
│   │       ├── progress-bar.tsx
│   │       └── upload-banner.tsx
│   └── lib/
│       ├── upload-flow.ts            # NEW — orchestrates signed-URL + XHR + register
│       ├── walkthroughs.ts           # EXTEND — add page→floor derivation
│       └── floor-assets.ts           # EXTEND — heic + runtime default arm
└── next.config.ts                    # RECREATE — see §Q3 worker, §Q6 bodySizeLimit
```

### Pattern 1: Client-side tab shell that owns navigation (NOT parallel routes)

**What:** A `<TabShell>` Client Component sits at the top of the authed layout. It maintains an array of open tab IDs in React state (synced to `localStorage`). Each tab is rendered conditionally via `display: none` for inactive tabs (so PDF render state is preserved when switching tabs), or fully unmounted if memory becomes an issue. The Home tab is always tab 0; walkthrough tabs are added/removed dynamically.

**When to use:** When you have an unbounded number of "documents" the user can have open simultaneously, with arbitrary IDs, and tabs must persist across reloads with a restore prompt. This is exactly Drawboard's model.

**Why NOT parallel routes:** [CITED: `node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/parallel-routes.md`] Slots in Next.js parallel routes are file-system folders (`@home`, `@walkthrough`) and they only track **one active subpage per slot**. To model N walkthrough tabs you'd need N slot folders, which means tabs aren't dynamic — they're hardcoded at file-system time. Even the "Tab Groups" example in the docs (lines 172-217) uses a single slot with tabs inside that slot — the tabs are siblings of one route, not n-of-many sibling slots. Parallel routes also restrict prerendering: "If one slot is dynamic, all slots at that level must be dynamic" (line 69), and "On refresh, Next.js cannot determine the active state for the slots that don't match the current URL" (line 100). For a tab-shell with persisted tab IDs across reloads, this is exactly the wrong primitive.

**Example:**

```tsx
// apps/web/src/components/tab-shell/tab-state.ts
'use client'

import { useEffect, useState } from 'react'

const STORAGE_KEY = 'walkthrough.openTabIds.v1'

export type TabId =
  | { kind: 'home' }
  | { kind: 'walkthrough'; walkthroughId: string }

export type TabState = {
  tabs: TabId[]
  activeIndex: number
}

export function useTabState(initialFromStorage: TabState): TabState & {
  openWalkthrough(id: string, name: string): void
  closeTab(index: number): void
  setActive(index: number): void
} {
  const [state, setState] = useState(initialFromStorage)

  // Persist on every change
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state.tabs))
    } catch {
      // private mode / quota
    }
  }, [state.tabs])

  function openWalkthrough(id: string, name: string) {
    setState((prev) => {
      // D-02: focus existing tab if already open (no duplicates)
      const existing = prev.tabs.findIndex(
        (t) => t.kind === 'walkthrough' && t.walkthroughId === id,
      )
      if (existing >= 0) return { ...prev, activeIndex: existing }
      return {
        tabs: [...prev.tabs, { kind: 'walkthrough', walkthroughId: id }],
        activeIndex: prev.tabs.length, // newly added is active
      }
    })
  }

  function closeTab(index: number) {
    setState((prev) => {
      // D-01: Home tab (index 0) cannot be closed
      if (prev.tabs[index]?.kind === 'home') return prev
      const tabs = prev.tabs.filter((_, i) => i !== index)
      const activeIndex = Math.min(prev.activeIndex, tabs.length - 1)
      return { tabs, activeIndex: Math.max(0, activeIndex) }
    })
  }

  function setActive(index: number) {
    setState((prev) => ({ ...prev, activeIndex: index }))
  }

  return { ...state, openWalkthrough, closeTab, setActive }
}

// Restore-on-launch (D-03): the tab-shell mount renders the restore prompt
// as a modal dialog if tabs.length > 1 in storage. User picks "Restore N tabs"
// or "Just Home" — the latter resets to [{ kind: 'home' }].
```

**Deep-link behavior.** When the user lands on `/walkthroughs/<id>` directly (a shared link), the route's `page.tsx` server-renders the data and the client tab shell synthesizes a tab for that ID, prepending it to the open-tab list (or focusing it if already there per D-02). Browser back/forward via History API keeps `/` for Home and `/walkthroughs/<id>` for a walkthrough tab — but this is **best-effort browser-history sync**, not the source of truth. The source of truth is the React tab-state.

**Why this composes with Next 16's Server Actions cleanly.** The server actions still take a `walkthroughId: string` argument; the client sends the right ID for the active tab. The tab shell is a Client Component but it can render Server Components passed as `children` for the Home tab content (the existing `app/page.tsx`). For walkthrough tabs, we render a thin RSC `app/walkthroughs/[id]/page.tsx` that fetches `getWalkthroughDetails(id)` server-side and hands the data to a `<WalkthroughViewer initialData={...} />` Client Component — but the **route segment is rendered inside the active-tab slot**, not a parallel route.

**Tradeoff acknowledged:** Inactive walkthrough tabs will have to lazy-fetch on first activation (since the RSC only fires when the route is visited). To keep the perceived experience snappy, cache the fetched walkthrough data in tab state and revalidate on focus. Alternatively, fetch via a Server Action `fetchWalkthroughDetails(id)` invoked from the client. This is the right tradeoff — it matches what real tab-based apps do (Drawboard PDF doesn't keep N PDFs hot in RAM indefinitely either).

### Pattern 2: `react-pdf` lazy mount with `ssr: false` and Turbopack-safe worker

**What:** The PDF renderer is a Client Component imported via `next/dynamic` with `ssr: false`. The worker is hosted in `public/` (not from `node_modules`).

**When to use:** Any time you mount a `react-pdf` `<Document>` in a Next.js App Router app on Next 16 with Turbopack as the default bundler.

**Why this matters:** [CITED: `node_modules/next/dist/docs/01-app/02-guides/lazy-loading.md` lines 60-72; react-pdf README via Context7] `react-pdf` calls `pdfjs.GlobalWorkerOptions.workerSrc = ...` at module load. PDF.js requires `Worker`, `OffscreenCanvas`, etc. — server-side in Node these throw. SSR must be disabled. The author's recommended `new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString()` resolves correctly under Webpack but fails under Turbopack (the default in Next 16) [CITED: `https://github.com/wojtekmaj/react-pdf/issues/1856` — issue is closed as not-planned, suggesting this is a structural Turbopack incompatibility]. Hosting the worker file in `public/` and pointing `workerSrc` at `/pdf.worker.min.mjs` sidesteps the bundler entirely. This is what Drawboard's own React component team and the Nutrient SDK blog example both recommend.

**Example:**

```tsx
// apps/web/src/components/viewer/pdf-renderer.tsx
'use client'

import { useEffect, useState } from 'react'
import { Document, Page, pdfjs } from 'react-pdf'

// MUST be in the same module that mounts <Document/> per react-pdf v10 docs.
// MUST be a public/ path (not bundler-resolved) to dodge the Turbopack worker bug.
pdfjs.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs'

type Props = {
  signedUrl: string
  onPagesLoaded: (pageCount: number) => void
  scale: number // VIEW-09
}

export function PdfRenderer({ signedUrl, onPagesLoaded, scale }: Props) {
  const [pages, setPages] = useState<number | null>(null)

  useEffect(() => {
    if (pages !== null) onPagesLoaded(pages)
  }, [pages, onPagesLoaded])

  return (
    <Document
      file={signedUrl}
      onLoadSuccess={(pdf) => setPages(pdf.numPages)}
      // Disable internal text-layer/annotation-layer for now — they pile on
      // bundle weight; can be enabled in v2 if we want copyable text.
      options={{ disableTextLayer: true }}
    >
      {pages
        ? Array.from({ length: pages }, (_, i) => (
            <Page
              key={i}
              pageNumber={i + 1}
              scale={scale}
              renderTextLayer={false}
              renderAnnotationLayer={false}
            />
          ))
        : null}
    </Document>
  )
}
```

```tsx
// apps/web/src/components/viewer/walkthrough-viewer.tsx
'use client'

import dynamic from 'next/dynamic'

const PdfRenderer = dynamic(
  () => import('./pdf-renderer').then((m) => m.PdfRenderer),
  { ssr: false, loading: () => <PdfSkeleton /> },
)
// ...
```

```ts
// apps/web/package.json — add postinstall to copy worker
{
  "scripts": {
    "postinstall": "node ./scripts/copy-pdf-worker.mjs"
  }
}
// apps/web/scripts/copy-pdf-worker.mjs (NEW)
import fs from 'node:fs'
import path from 'node:path'
const src = path.resolve(
  'node_modules/pdfjs-dist/build/pdf.worker.min.mjs',
)
const dst = path.resolve('public/pdf.worker.min.mjs')
fs.copyFileSync(src, dst)
console.log('[pdf-worker] copied to', dst)
```

### Pattern 3: HEIC decode via `await import()` chunked off the main bundle

**What:** Inside a `<HeicRenderer>` Client Component, call `await import('heic-decode')` only when a HEIC asset actually opens. The dynamic-import returns a Promise that resolves to the module; Turbopack/Webpack splits it into a separate chunk automatically [CITED: `node_modules/next/dist/docs/01-app/02-guides/lazy-loading.md` lines 99-128].

**When to use:** Any heavy-but-rarely-needed library where the cost of always-loading would tax the main bundle. HEIC fits exactly (decoder ≈ 0.5 to 3 MB depending on which library; native iPhone photos only).

**Verification step (acceptance criterion):** After build, run `find apps/web/.next/static/chunks -name '*.js' | xargs ls -la | sort -k5 -n -r | head -20` (or use `@next/bundle-analyzer`) and confirm there's a separate chunk file containing `libheif`/`heic-decode` symbols, and the main `app/.../page-*.js` chunk does not. A simple smoke test: load Home tab, observe network tab — no `heic*.js` should be requested. Open a HEIC walkthrough, observe network tab — a new `*.chunk.js` request appears containing the decoder.

**Example:**

```tsx
// apps/web/src/components/viewer/heic-renderer.tsx
'use client'

import { useEffect, useState } from 'react'

type Props = { signedUrl: string; alt: string }

export function HeicRenderer({ signedUrl, alt }: Props) {
  const [pngBlobUrl, setPngBlobUrl] = useState<string | null>(null)
  const [error, setError] = useState<Error | null>(null)

  useEffect(() => {
    let revoke: string | null = null
    let cancelled = false

    async function decode() {
      try {
        const heic = await fetch(signedUrl)
        const buf = await heic.arrayBuffer()
        // Lazy import — Turbopack splits this into its own chunk
        const { default: decode } = await import('heic-decode')
        const { width, height, data } = await decode({ buffer: buf })
        if (cancelled) return
        // Convert raw RGBA to a PNG blob
        const canvas = new OffscreenCanvas(width, height)
        const ctx = canvas.getContext('2d')!
        const imgData = new ImageData(new Uint8ClampedArray(data), width, height)
        ctx.putImageData(imgData, 0, 0)
        const blob = await canvas.convertToBlob({ type: 'image/png' })
        revoke = URL.createObjectURL(blob)
        setPngBlobUrl(revoke)
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e : new Error(String(e)))
      }
    }
    decode()

    return () => {
      cancelled = true
      if (revoke) URL.revokeObjectURL(revoke)
    }
  }, [signedUrl])

  if (error) return <div className="..error..">Couldn't decode HEIC: {error.message}</div>
  if (!pngBlobUrl) return <div className="..skeleton..">Decoding HEIC…</div>
  return <img src={pngBlobUrl} alt={alt} className="object-contain" />
}
```

### Anti-Patterns to Avoid

- **Anti-pattern: Funneling 100 MB through a Server Action.** Default `serverActions.bodySizeLimit` is 1 MB [CITED: `node_modules/next/dist/docs/01-app/03-api-reference/05-config/01-next-config-js/serverActions.md:24-29`]. Even raising it to 100 MB is the wrong move — Server Actions are RSC roundtrips, not designed for raw byte transfer; you lose progress visibility and you'll run into platform request-size caps (Vercel free is 4.5 MB) anyway. Use signed-URL + XHR (§Q5/Q6).
- **Anti-pattern: `redirect()` between Storage write and DB write in the same action.** This is the existing `uploadFloorPlan` shape and the **prime CONC-01 suspect** — see §Q5. Once the bytes hit Storage, a mid-action `redirect()` throws a control-flow exception that aborts the function before `floors.insert()` runs. The bytes are committed but the row never appears, hence "silent drop."
- **Anti-pattern: Parallel routes for n-tab UIs.** Slots are file-system; tabs are runtime. See Pattern 1.
- **Anti-pattern: Importing `react-pdf` at the route module level.** Causes SSR to evaluate `pdfjs.GlobalWorkerOptions` and crashes. Always wrap in `dynamic({ ssr: false })`.
- **Anti-pattern: `pdfjs.GlobalWorkerOptions.workerSrc` set in a different module from where `<Document>` is mounted.** The `react-pdf` README is explicit: "may cause the default value to overwrite your custom setting due to module execution order" [CITED: react-pdf README via Context7]. Always set workerSrc in the **same** file as the `<Document/>`.
- **Anti-pattern: Using `heic2any` (the npm package), not `libheif-js`.** `heic2any@0.0.4` was last published 2023-03-29 [VERIFIED]. Switch to direct `heic-decode` or `libheif-js` (both maintained 2025).
- **Anti-pattern: Literal-union switch without `default: throw RangeError(...)` arm.** Phase 1's advisory [CITED: `.planning/phases/01-foundations-spikes/.continue-here.md:18-19`]. Applies to `floorAssetFormatForFile()`, any `format === "pdf"` switches in the new viewer, and the soon-to-have `tab.kind === 'home'` switches.
- **Anti-pattern: Touching `apps/web/src/proxy.ts` or `utils/supabase/middleware.ts`.** Locked carry-forward from Phase 1 [CITED: `02-CONTEXT.md` DO NOT CHANGE list]. Session refresh is wired and works.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| PDF rendering | Custom canvas + `pdfjs-dist` integration | `react-pdf@10` | The author handles ~50 edge cases (rotation, password-protected PDFs, lazy-pages, range-requests, retry on broken signed URLs). Re-implementing is a Phase-3-of-its-own. |
| HEIC decode | Custom WASM glue | `heic-decode` or `libheif-js` | libheif WASM is 2.5+ MB; the NPM packages already ship it pre-built and load via `await import()`. |
| Drag-drop file zone | `dragenter` / `dragover` / `dragleave` event soup with leave-counting | Plain `<input type="file" accept="..." />` plus `react-dropzone`-equivalent wrappers, OR a thin custom implementation reusing the patterns from `docs/mockups/home-screen.html` | The mockup shows a drag-drop zone with a simple `over` class swap; a 30-line custom implementation is fine. **Recommend custom** since the mockup is small and we want zero new deps per PROJECT.md. The trap is forgetting `event.preventDefault()` in `onDragOver` — that's the only place hand-rolling typically goes wrong. |
| Tab-state persistence | Bespoke localStorage marshaling logic + version bumps | Plain `useEffect` + `JSON.stringify` with a versioned key (`walkthrough.openTabIds.v1`) | This is small enough to own. Don't introduce Zustand/Jotai for one piece of state. |
| Upload progress | Server-Sent Events / WebSocket from Server Action | `XMLHttpRequest` + `xhr.upload.onprogress` | Native browser API; works since 2010; pairs cleanly with Supabase signed-upload-URL [CITED: web search 2025 confirms this is the standard Supabase pattern] |
| Modal | New library (`@radix-ui/react-dialog`, etc.) | Native `<dialog>` element + a `useRef`/`showModal()` wrapper | Native `<dialog>` is widely supported (Chrome 37+, Firefox 98+, Safari 15.4+); accessible by default; backdrop click-to-close via `closedby="any"` (or via JS). PROJECT.md forbids new heavyweight deps. |
| Date formatting "saved Xm ago" | Custom relative-time math | `Intl.RelativeTimeFormat` (built-in) | Native API; no deps. Threshold logic (now <60s = "just now"; <1h = "Xm ago"; etc.) stays small. |

**Key insight:** The single largest risk in Phase 2 is **NOT** library choice. It's accidentally re-introducing the CONC-01 silent-drop bug by following the existing `uploadFloorPlan` shape. The fix is structural — separate the bytes-upload path (browser→Storage) from the metadata path (Server Action→DB), and never call `redirect()` between two database mutations in the same action.

## Runtime State Inventory

**Phase 2 is greenfield-with-brownfield-data.** No string rename, no service-config migration, no OS-level state. But there's one subtle data-side concern that lives in this category:

| Category | Items Found | Action Required |
|----------|-------------|-----------------|
| Stored data | **Brownfield 0-floor walkthroughs in `walkthroughs` table.** CONC-01 RESULTS confirms the user has at least one orphan walkthrough ("Collier NYC - 120 East 23rd Street") with no `floors` row. D-15 says walkthrough tabs cannot exist without ≥1 floor — these orphans can't open under the new rule. | Phase 2 planning must pick: (a) a one-time `DELETE FROM walkthroughs WHERE id IN (SELECT w.id FROM walkthroughs w LEFT JOIN floors f ON f.walkthrough_id = w.id WHERE f.id IS NULL);` migration (data-loss-free since these have no real data), OR (b) a "broken — re-upload?" UI on the Home tab card. Deferred ideas list flags this as a planning decision. **Researcher recommendation:** ship (a) as a tiny migration in Phase 2 unless the user has emotional attachment to the names. The "re-upload?" UI is more code for less value. |
| Stored data | **`floor_assets.format` CHECK constraint excludes `'heic'`.** [CITED: `supabase/migrations/20260425153252_phase1_capture_schema.sql:93`] Schema says `format text not null check (format in ('pdf', 'png', 'jpeg', 'webp'))`. Inserting a HEIC will be rejected by the DB. | Phase 2 ships a migration: `ALTER TABLE public.floor_assets DROP CONSTRAINT floor_assets_format_check; ALTER TABLE public.floor_assets ADD CONSTRAINT floor_assets_format_check CHECK (format IN ('pdf','png','jpeg','webp','heic'));` Also extend the `FloorAssetFormat` type in `packages/shared/src/types.ts` (line 31) to include `'heic'`. The DO NOT CHANGE list says "no DB schema changes in Phase 2" — but this is a non-negotiable schema change to deliver D-09's HEIC requirement. **Flag explicitly to the user:** the DO NOT CHANGE list needs an explicit waiver for this single CHECK-constraint migration. |
| Live service config | None — Supabase Storage bucket `walkthrough-assets` is configured in migration with `file_size_limit = 1073741824` (1 GB) [CITED: `supabase/migrations/20260425153252_phase1_capture_schema.sql:556`]. Our 100 MB user limit is well under it. No Storage config change needed. | None |
| OS-registered state | None | None |
| Secrets / env vars | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` already used by all Supabase clients [CITED: `apps/web/src/utils/supabase/server.ts:8-9`]. Phase 2 does not introduce new env vars. | None |
| Build artifacts / installed packages | Once `react-pdf` is added, `pdfjs-dist` becomes a transitive dep. The `postinstall` script copying `pdf.worker.min.mjs` to `public/` is a build-time artifact; it's gitignored-via-public (or kept in git — author preference; recommend **keep in git** so first-clone runs without `npm install` first). | Add `apps/web/public/pdf.worker.min.mjs` to git, OR add a check in `npm run dev` that errors loudly if missing. |

## Common Pitfalls

### Pitfall 1: Server Action `redirect()` aborts the rest of the action

**What goes wrong:** `redirect()` throws a Next.js framework-handled control-flow exception [CITED: `node_modules/next/dist/docs/01-app/01-getting-started/07-mutating-data.md:499`: "Calling `redirect` throws a framework handled control-flow exception. Any code after it won't execute"]. In `actions.ts:160-171` the existing `uploadFloorPlan` does `await supabase.storage...upload()`, then on error calls `redirect(...)`, but the same action also continues to `floors.insert()` if upload succeeded — which is fine — except: if **anything** before `floors.insert()` throws (RLS denial, content-type mismatch, network blip), the Storage object is committed and the row never lands. There's no cleanup. That is the failure mode CONC-01 captured.

**Why it happens:** Conflating "user error → redirect" with "system error → re-throw". Server Actions are not designed to be transactional across Storage and DB; a local try/catch with explicit cleanup is required.

**How to avoid:** Restructure `uploadFloorPlan` so that:
1. **Bytes go up via signed URL from the browser**, not via Server Action. The Server Action's job is metadata only.
2. **Metadata Server Action runs all DB inserts in sequence with a try/catch**, and on any failure does best-effort rollback (delete the storage object) before redirecting.
3. **Never call `redirect()` between two DB mutations** that need to atomic-with-each-other. If you must, accept that the second one might fail and the orphan must be cleaned up async.

**Warning signs:** A Storage object exists at `<owner>/<walkthroughId>/<assetId>/...` but no `floor_assets` row references it. Or: a `floor_assets` row exists but `floors.active_asset_id` is null (this is line 206-212 of the existing action — only set for non-PDF formats; for PDFs we want it set after picking page 0 as the default floor).

### Pitfall 2: PDF.js worker `workerSrc` set in wrong module

**What goes wrong:** Set `workerSrc` in `app/layout.tsx` or some shared init module → render `<Document>` in a deeply-nested component → see "Setting up fake worker failed" or "Loading worker failed" errors at runtime.

**Why it happens:** `react-pdf` version 10 README is explicit: module execution order means a separate module's init may run after `react-pdf`'s default. The author's own warning [CITED: react-pdf README via Context7].

**How to avoid:** Set `pdfjs.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs'` at the **top of the same `.tsx` file** that imports `<Document>`. Don't put it in a separate "react-pdf-init" module.

**Warning signs:** Browser console shows `Setting up fake worker failed: ...` or `pdfjs.GlobalWorkerOptions.workerSrc is undefined`. Or: PDF renders for one walkthrough then fails for the next when navigation tears down/up the module.

### Pitfall 3: Turbopack worker URL resolution breaks `react-pdf` defaults

**What goes wrong:** `pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString()` works under Webpack but fails under Turbopack with a module-not-found error at runtime.

**Why it happens:** Turbopack handles `import.meta.url` and bundler magic differently from Webpack [CITED: `https://github.com/wojtekmaj/react-pdf/issues/1856` — closed as not-planned, indicating no upstream fix coming]. Next.js 16 has Turbopack as default.

**How to avoid:** Don't use the bundler-resolved URL. Copy `pdf.worker.min.mjs` to `apps/web/public/` via a `postinstall` script, point `workerSrc` at the absolute path `/pdf.worker.min.mjs`. This sidesteps the bundler entirely.

**Warning signs:** First PDF load fails in dev with Turbopack but works in prod build with `--experimental-https` or with `next dev --turbo=false`.

### Pitfall 4: `react-pdf` SSR crash on first render

**What goes wrong:** `<Document file={url}>` is rendered server-side; React hydrates; you see `ReferenceError: Worker is not defined` or `OffscreenCanvas is not defined`.

**Why it happens:** `react-pdf` v10 docs explicitly: "skip SSR when importing the module you're using this code in" [CITED: react-pdf README via Context7].

**How to avoid:** `const PdfRenderer = dynamic(() => import('./pdf-renderer'), { ssr: false })` [CITED: `node_modules/next/dist/docs/01-app/02-guides/lazy-loading.md:60-72`].

**Warning signs:** Errors only on initial page load (not after client navigation).

### Pitfall 5: HEIC decoder NOT actually code-split

**What goes wrong:** You write `import { default as decode } from 'heic-decode'` at the top of `heic-renderer.tsx` thinking dynamic import will figure it out. It doesn't. `await import('heic-decode')` is the only form Turbopack/Webpack respects.

**Why it happens:** Static `import` statements are bundled into the chunk that imports them, regardless of whether the importing component is itself lazy-loaded.

**How to avoid:** `await import('heic-decode')` *inside* a `useEffect` or click handler, only when an actual HEIC asset opens. Test with `find apps/web/.next/static/chunks -name '*.js' -exec grep -l 'libheif\|heic_decode' {} \;` and confirm the matched chunk file is **not** `app-*.js` or `main-*.js`.

**Warning signs:** Initial page-load JS bundle > 5 MB; Lighthouse "JavaScript execution time" budget red.

### Pitfall 6: `floor_assets.format` CHECK rejects HEIC silently in some clients

**What goes wrong:** Insert HEIC → DB returns CHECK constraint violation → existing action catches it, redirects with the error message → user sees "violates check constraint floor_assets_format_check" (terse).

**Why it happens:** Schema CHECK doesn't include `'heic'` — see Runtime State Inventory.

**How to avoid:** Migration extending the CHECK + type extension in `packages/shared/src/types.ts:31`. Plan the migration as Phase 2 Wave 0 work (before any HEIC code lands).

### Pitfall 7: Multi-page PDF needs N floors but only 1 floor row exists

**What goes wrong:** Following D-11 ("multi-page PDF = multi-floor walkthrough") naively, you create N rows in `floors` for an N-page PDF. But you also have 1 row in `floor_assets` (the source PDF). The active_asset_id can only point at one asset. Code that loops `floors` and `signedAssetUrl(floor.floor_assets[0])` for each will break.

**Why it happens:** The "one floor = one PDF page" UI mental model doesn't match the schema's "one floor = one or more `floor_assets`" model.

**How to avoid:** Two paths. **Pick the at-render-time path, NOT the upload-time path:**

- **At-upload (rejected):** Insert N `floors` rows for an N-page PDF, all sharing the same source `floor_assets` row, with `floors.level_index = pageIndex`. Pro: simpler render. Con: 50-page PDF = 50 DB rows; renaming floors gets weird; the schema `floors.client_id text not null` becomes ambiguous (one client_id per page? one shared?).
- **At-render (recommended):** Insert **1** `floors` row per uploaded file. Add a derived `pageCount` and `pageIndex` mapping at fetch time. The viewer's left rail computes "Floor 1, Floor 2, …" client-side from the PDF's `pdf.numPages` (already provided by `react-pdf`'s `onLoadSuccess`). Pin coords already use `pageIndex` (Phase 1 D-01) — they correctly identify which page. So the schema doesn't need to change; we just teach the UI to call a 5-page PDF's single floor "Floors 1–5 (PDF: foo.pdf)" in the rail.

The at-render path also handles a brownfield mixed walkthrough cleanly: a walkthrough with one PDF (5 pages → 5 rail entries) and one PNG (1 page → 1 rail entry) shows 6 rail entries. Single-page PDF and PNG behave identically.

**Warning signs:** Renaming "Floor 2" of a 3-page PDF tries to update a floor row that doesn't exist; or the rail shows N rail entries but only 1 click works (because there's only 1 `floors.id`).

### Pitfall 8: Encoding artifact regression on the new viewer

**What goes wrong:** The legacy page has `·` rendered as `Â·` due to a UTF-8 encoding artifact in `apps/web/src/app/walkthroughs/[id]/page.tsx:52` [CITED: `.planning/codebase/CONCERNS.md:7-23`]. The new viewer top-bar meta line ("PDF · 3 floors · 5 nodes · saved 2 min ago") uses the same separator.

**Why it happens:** Source files saved with mangled BOM, or copy-pasted middot from a non-UTF-8 source.

**How to avoid:** Phase 2 is rewriting the file from scratch — the legacy file goes away. Just ensure the new viewer files are saved as UTF-8 without BOM. As a defensive measure, use `&middot;` HTML entity OR a JSX expression `{' · '}` instead of a literal `·`.

### Pitfall 9: Tab state corrupted by older localStorage shape

**What goes wrong:** A user who tested an early Phase 2 build has `walkthrough.openTabIds = [{some old shape}]` in localStorage. New code expects v1 shape. Crash on first mount.

**Why it happens:** localStorage is forever; we ship multiple iterations.

**How to avoid:** Version the key (`walkthrough.openTabIds.v1`). On mount, try-catch the `JSON.parse` and fall back to `[{ kind: 'home' }]` on any failure. Never use the unversioned key.

## Code Examples

### Common Operation 1: Upload pipeline (browser-side)

```ts
// apps/web/src/lib/upload-flow.ts
'use client'

import { createSignedUploadUrlAction, registerFloorAssetAction } from '@/app/actions'

export type UploadProgress = { percent: number; bytesUploaded: number; bytesTotal: number }

export type UploadResult =
  | { ok: true; walkthroughId: string; floorId: string }
  | { ok: false; reason: string }

export async function uploadAndCreateWalkthrough({
  file,
  onProgress,
}: {
  file: File
  onProgress: (p: UploadProgress) => void
}): Promise<UploadResult> {
  // 1. Pre-upload validation (D-08 — fast-fail before any network)
  if (file.size > 100 * 1024 * 1024) {
    return { ok: false, reason: 'File too large — 100 MB max' }
  }
  const ext = file.name.split('.').pop()?.toLowerCase() ?? ''
  const supported = ['pdf', 'png', 'jpg', 'jpeg', 'heic']
  if (!supported.includes(ext)) {
    return {
      ok: false,
      reason: ext === 'svg'
        ? "SVG isn't supported yet — try PDF, PNG, JPG, or HEIC"
        : `Unsupported format ".${ext}" — try PDF, PNG, JPG, or HEIC`,
    }
  }

  // 2. Server Action: create walkthrough + floor + floor_asset rows + return signed upload URL
  //    (does NOT receive bytes — receives only filename + format + size)
  const prep = await createSignedUploadUrlAction({
    fileName: file.name,
    fileSize: file.size,
    fileType: file.type,
  })
  if (!prep.ok) return { ok: false, reason: prep.reason }

  // 3. Browser → Supabase Storage direct PUT via XHR (gives us progress events)
  await new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('PUT', prep.uploadUrl, true)
    xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream')
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) {
        onProgress({
          percent: Math.round((e.loaded / e.total) * 100),
          bytesUploaded: e.loaded,
          bytesTotal: e.total,
        })
      }
    }
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error(`Upload failed: ${xhr.status} ${xhr.statusText}`)))
    xhr.onerror = () => reject(new Error('Network error during upload'))
    xhr.send(file)
  })

  // 4. Server Action: confirm bytes landed → set floors.active_asset_id, revalidate
  const finalize = await registerFloorAssetAction({
    walkthroughId: prep.walkthroughId,
    floorId: prep.floorId,
    assetId: prep.assetId,
  })
  if (!finalize.ok) return { ok: false, reason: finalize.reason }

  return { ok: true, walkthroughId: prep.walkthroughId, floorId: prep.floorId }
}
```

```ts
// apps/web/src/app/actions.ts (extension)
'use server'

import { randomUUID } from 'node:crypto'
import { revalidatePath } from 'next/cache'
import { deriveWalkthroughName } from '@walkthrough/shared'
import { requireUser } from '@/lib/auth'
import { floorAssetFormatForFile, storagePathForFloorUpload } from '@/lib/floor-assets'
import { createClient } from '@/utils/supabase/server'

type CreateSignedInput = { fileName: string; fileSize: number; fileType: string }
type CreateSignedResult =
  | { ok: true; walkthroughId: string; floorId: string; assetId: string; uploadUrl: string }
  | { ok: false; reason: string }

export async function createSignedUploadUrlAction(
  input: CreateSignedInput,
): Promise<CreateSignedResult> {
  const user = await requireUser()
  const supabase = await createClient()

  // Server-side validation (defense in depth — client validation is a UX optimization, not security)
  if (input.fileSize <= 0) return { ok: false, reason: 'Empty file' }
  if (input.fileSize > 100 * 1024 * 1024) return { ok: false, reason: 'File too large — 100 MB max' }

  // Re-derive format from filename (don't trust client-supplied input.fileType for routing decisions)
  let format: ReturnType<typeof floorAssetFormatForFile>
  try {
    format = floorAssetFormatForFile({ name: input.fileName, type: input.fileType } as File)
  } catch (e) {
    return { ok: false, reason: e instanceof Error ? e.message : 'Unsupported format' }
  }

  const walkthroughId = randomUUID()
  const floorId = randomUUID()
  const assetId = randomUUID()
  const storagePath = storagePathForFloorUpload({
    ownerId: user.id,
    walkthroughId,
    assetId,
    kind: 'source',
    file: { name: input.fileName, type: input.fileType } as File,
  })

  // Insert metadata rows BEFORE generating the signed URL.
  // This way: if the DB rejects (CHECK constraint, RLS), no orphan storage object can exist.
  const name = deriveWalkthroughName({ fileName: input.fileName })

  const { error: walkErr } = await supabase
    .from('walkthroughs')
    .insert({
      id: walkthroughId,
      owner_id: user.id,
      client_id: randomUUID(),
      name,
      address: null,
      status: 'field-ready',
    })
  if (walkErr) return { ok: false, reason: walkErr.message }

  const { error: floorErr } = await supabase
    .from('floors')
    .insert({
      id: floorId,
      owner_id: user.id,
      walkthrough_id: walkthroughId,
      client_id: randomUUID(),
      name,
      level_index: 0,
    })
  if (floorErr) {
    // Best-effort cleanup — we don't redirect; we let the caller handle the result
    await supabase.from('walkthroughs').delete().eq('id', walkthroughId)
    return { ok: false, reason: floorErr.message }
  }

  const { error: assetErr } = await supabase
    .from('floor_assets')
    .insert({
      id: assetId,
      owner_id: user.id,
      walkthrough_id: walkthroughId,
      floor_id: floorId,
      client_id: randomUUID(),
      kind: 'source',
      format,
      storage_path: storagePath,
      original_filename: input.fileName,
    })
  if (assetErr) {
    await supabase.from('floors').delete().eq('id', floorId)
    await supabase.from('walkthroughs').delete().eq('id', walkthroughId)
    return { ok: false, reason: assetErr.message }
  }

  // Now generate the signed upload URL — Supabase Storage will accept ONE PUT to it.
  const { data, error: signErr } = await supabase.storage
    .from('walkthrough-assets')
    .createSignedUploadUrl(storagePath)
  if (signErr || !data) {
    // Cleanup metadata
    await supabase.from('floor_assets').delete().eq('id', assetId)
    await supabase.from('floors').delete().eq('id', floorId)
    await supabase.from('walkthroughs').delete().eq('id', walkthroughId)
    return { ok: false, reason: signErr?.message ?? 'Failed to create signed upload URL' }
  }

  return {
    ok: true,
    walkthroughId,
    floorId,
    assetId,
    uploadUrl: data.signedUrl,
  }
}

export async function registerFloorAssetAction(input: {
  walkthroughId: string
  floorId: string
  assetId: string
}): Promise<{ ok: true } | { ok: false; reason: string }> {
  const user = await requireUser()
  const supabase = await createClient()

  // Setting active_asset_id is the bug-fix for actions.ts:206 (PDF branch was skipping this)
  const { error } = await supabase
    .from('floors')
    .update({ active_asset_id: input.assetId })
    .eq('id', input.floorId)
    .eq('owner_id', user.id)
  if (error) return { ok: false, reason: error.message }

  revalidatePath('/')
  return { ok: true }
}
```

### Common Operation 2: Inline-edit title with auto-save

```tsx
// apps/web/src/components/viewer/inline-title.tsx
'use client'

import { useState, useTransition } from 'react'
import { updateWalkthroughDetailsAction } from '@/app/actions'

type Props = { walkthroughId: string; initialName: string; onSaved: () => void }

export function InlineTitle({ walkthroughId, initialName, onSaved }: Props) {
  const [name, setName] = useState(initialName)
  const [editing, setEditing] = useState(false)
  const [pending, startTransition] = useTransition()

  function commit() {
    setEditing(false)
    if (name.trim() === initialName.trim()) return
    if (!name.trim()) {
      setName(initialName) // revert empty
      return
    }
    startTransition(async () => {
      const fd = new FormData()
      fd.set('walkthroughId', walkthroughId)
      fd.set('name', name.trim())
      fd.set('address', '') // existing action requires it; we keep address out of D-12 scope
      await updateWalkthroughDetailsAction(fd)
      onSaved()
    })
  }

  if (editing) {
    return (
      <input
        autoFocus
        value={name}
        onChange={(e) => setName(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
          if (e.key === 'Escape') {
            setName(initialName)
            setEditing(false)
          }
        }}
        className="bg-transparent border-b border-[#3b82f6] text-[15px] font-semibold text-[#e8eaed] outline-none"
        disabled={pending}
      />
    )
  }
  return (
    <button
      onClick={() => setEditing(true)}
      className="text-[15px] font-semibold text-[#e8eaed] hover:text-[#3b82f6]"
    >
      {name}
    </button>
  )
}
```

### Common Operation 3: "Saved Xm ago" indicator

```tsx
// apps/web/src/components/viewer/saved-indicator.tsx
'use client'

import { useEffect, useState } from 'react'

const RTF = new Intl.RelativeTimeFormat('en', { numeric: 'auto' })

export function SavedIndicator({ savedAt }: { savedAt: number | null }) {
  const [, force] = useState(0)
  useEffect(() => {
    const t = setInterval(() => force((n) => n + 1), 30_000)
    return () => clearInterval(t)
  }, [])
  if (savedAt === null) return null
  const deltaMs = Date.now() - savedAt
  if (deltaMs < 5_000) return <span className="text-[#9aa0a6]">saved just now</span>
  if (deltaMs < 60_000) return <span className="text-[#9aa0a6]">saved {Math.floor(deltaMs / 1000)}s ago</span>
  if (deltaMs < 60 * 60_000) return <span className="text-[#9aa0a6]">saved {RTF.format(-Math.floor(deltaMs / 60_000), 'minute')}</span>
  return <span className="text-[#9aa0a6]">saved {RTF.format(-Math.floor(deltaMs / (60 * 60_000)), 'hour')}</span>
}
```

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| `pages/api/upload.ts` API route + multer | App Router Server Actions for metadata + Storage signed URL for bytes | Next 13+; Server Actions stable in 14 | Less code, but the 1MB body cap means you cannot send file bytes through a Server Action — the signed-URL pattern is now the only viable path for large uploads in App Router |
| `next.config.js` with `experimental.turbo.resolveAlias` for `react-pdf` worker | Copy worker to `public/`; bypass bundler resolution | Next 16 (Turbopack default) | Workaround for an upstream `react-pdf`-vs-Turbopack bug; the issue is closed-as-not-planned, so this is the long-term fix |
| `swcMinify: false` in `next.config.js` for older `react-pdf` | Not needed since Next 15.0.0-canary.53 | Late 2024 | One less footgun |
| `heic2any` 0.0.4 (last published 2023) | `heic-decode` 2.x or `libheif-js` 1.x (both maintained 2025) | Mid-2024 onwards | `heic2any` was a wrapper, going direct gets you a smaller surface and active maintenance |
| Server-side raster pipeline (PDF → PNG) | Native PDF rendering on both web (`react-pdf`) and mobile (`react-native-pdf`) | PROJECT.md decision 2026-04-25 | No raster pipeline to maintain; sharper at any zoom; offline-first works because mobile downloads the original PDF |
| `<iframe src="signed-url#toolbar=1">` for PDF preview | `<Document><Page/></Document>` from `react-pdf` | Phase 2 | Browser-native iframe still has its place as a fallback for encrypted PDFs (CONC-01 RESULTS observation), but the primary renderer is `react-pdf` |
| Parallel routes for tabbed UIs | Client-side tab manager owning navigation | This phase's research | Parallel routes aren't designed for n-of-many tabs with arbitrary IDs |

**Deprecated / outdated:**

- `pages/api/upload.ts` for new code — Server Actions + signed URLs is the App Router pattern.
- `swcMinify: false` workaround — Next 15.0.0-canary.53+ doesn't need it.
- `experimental.serverActions: true` flag — stable since Next 14, no longer experimental.
- `heic2any@0.0.4` — last npm publish 2023-03-29. Use `heic-decode` or `libheif-js` directly.

## Research Question Answers

### Q1. Tab-shell architecture on Next 16 — three options evaluated

**Verdict:** Option (c) — fully client-side tab shell that owns navigation.

**Option (a) Next.js parallel routes — REJECTED.** [CITED: `node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/parallel-routes.md`] Slots are file-system folders (`@home`, `@walkthrough`). They render simultaneously alongside `children`. Each slot has one active subpage. To support N walkthrough tabs you'd need N folders, which means tabs aren't dynamic. The "Tab Groups" example (lines 172-217) puts tabs **inside one slot** — the tabs are siblings of one route, not n-of-many sibling slots. Parallel routes also: (i) require all slots at a given level to be dynamic if any one is (line 69) — kills static rendering of the home tab; (ii) on hard refresh "Next.js cannot determine the active state for the slots that don't match the current URL" (line 100) — wrong primitive for tab restoration; (iii) make the URL stop reflecting visible state — "for `/@analytics/views`, the URL will be `/views` since `@analytics` is a slot" (line 69).

**Option (b) Client-side tab manager rendering route segments by tab ID — REJECTED.** This means using `useSelectedLayoutSegment` or similar in a Client Component to render route segments inside tabs. But Next 16's App Router renders one route segment at a time per URL; you can't have two different `/walkthroughs/<id>` pages mounted in parallel. You'd end up faking it with `dynamic()` imports that re-create the work an SPA does anyway, plus you'd be fighting Next's prefetcher. The output would be all the complexity of a client tab shell *plus* trying to bend Next's routing.

**Option (c) Fully client-side tab shell that owns navigation — RECOMMENDED.** The tab shell is a Client Component at the top of the authed layout. It manages its own state, syncs to localStorage, and conditionally renders children — Home tab content (a Server Component delegated via the `children` prop or via a special `/` route segment rendered as RSC), or for walkthrough tabs, a `<WalkthroughViewer initialData={fetchedClientSide} />` that fetches via a Server Action. Browser URL updates are best-effort via `history.pushState` (not React Router). Deep-link entry: `/walkthroughs/<id>` is a real Next route; on visit, the page server-renders, the tab shell hydrates, sees a "load this walkthrough as a tab" signal, and adds it to the tabs array.

**Concrete justification:** D-01 says "tabs sit above the viewer's top bar" and "the Home tab is always present." D-02 says "re-clicking focuses the existing tab." D-03 says "prompt the user to restore." D-04 says "no Done button, no back arrow — navigation is entirely via tabs." All four are classic SPA tab-shell semantics. None of them benefit from URL-driven routing; in fact D-04 actively rejects it. Parallel routes optimize for "different URL shapes mounted simultaneously" (e.g. dashboard + analytics modal); we don't have that. We have N copies of the same shape.

**One subtle reservation:** a fully client tab shell means Server Components only render once per data fetch (when a tab opens), not per route. The user clicking back into a walkthrough tab doesn't re-fetch from the server. To handle stale data, the planner should add a manual "refresh" affordance in the tab shell (or auto-revalidate on focus). For Phase 2's "demo without embarrassment" bar, no auto-revalidate is fine.

### Q2. Drawboard PDF tab UX patterns

[CITED: web search — direct page fetches blocked 403, but search snippets gave us the substantive answers]

**Tab close behavior:** Tabs have an `x` button. On Drawboard, the `x` button **turns green** when the document has unsaved changes. We don't need that visual since auto-save makes "unsaved" irrelevant — but we'll keep the dot/X visual on hover to match Drawboard's affordance.

**Restore-on-launch prompt:** Drawboard's web/Windows app does have a "tabs persist across sessions" feature — the documentation found via search confirms tabs scroll horizontally, reopen on relaunch, and are managed via right-click menus (which we're skipping per Deferred Ideas). Drawboard's exact prompt copy was not retrievable due to the help-center 403, but the **Chrome convention** is the canonical fallback: `"Do you want to restore the [N] tabs you had open last time?"` with two buttons: `Restore` and `Just Home`.

**Recommended copy for our restore prompt:** `"Reopen the [N] walkthroughs you had open, or start fresh with just Home?"` Buttons: `Reopen [N] walkthroughs` (primary blue) and `Start fresh` (secondary).

**Focus existing tab on duplicate-open:** Drawboard does this; our code does this in `useTabState.openWalkthrough`.

**Home-tab pinning visual cue:** Drawboard pins documents with a pin icon. Chrome pins tabs by making them narrower and removing the title. **Recommended pattern for our shell:** the Home tab has no `x`, has a Home icon (`⌂`), and is visually slightly narrower / always-leftmost. No additional ornament needed — the lack-of-X is itself the cue.

**Tab visual density:** Drawboard's tabs are roughly 200px wide with truncated titles + cloud icon. Our app's walkthrough names are filename-derived; we'll match that 200px-wide pattern with a `text-overflow: ellipsis`. Inactive tabs have a slightly darker background (`#1a1d24` vs. `#14171f` for active); the active tab's bottom border bleeds into the top bar (`border-bottom: none` on active tab; the 1px dividing line is hidden).

**Confidence:** MEDIUM — the help center is bot-blocked so we leaned on search snippets. The Chrome-conventions fallback is HIGH-confidence and gets us 80% of the right answer regardless.

### Q3. `react-pdf` integration on Next 16 + React 19

**Worker file location:** `apps/web/public/pdf.worker.min.mjs`. Set via `pdfjs.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs'` in the same module that mounts `<Document>`.

**PDF.js version compatibility:** `react-pdf@10.4.1` brings `pdfjs-dist@5.6.205` as a transitive [VERIFIED]. Both are compatible with React 19 [VERIFIED: `npm view react-pdf peerDependencies` includes `react: ^19.0.0`].

**SSR caveats:** `react-pdf` v10 docs explicitly require SSR off [CITED: react-pdf README via Context7]. Use `dynamic({ ssr: false })`.

**Suspense boundaries:** Wrap `<PdfRenderer>` in `<Suspense fallback={<Skeleton />}>` for streaming during data fetch — but the dynamic-import's `loading` option is enough for the chunk-load itself.

**Multi-page rendering / continuous scroll:** Render all `<Page>`s as siblings inside `<Document>`. For PDFs with > 10 pages, virtualize with `react-window` or similar — but Phase 2 deferred this to discretion, and our user is internal-only with typical 1-5 page floor plans, so render-all is fine for now.

**Thumbnail generation:** `react-pdf` exposes `<Page width={64} renderMode="canvas" />` — render at small width for the rail. Cheap. Server-side rasterization is **not** needed (PROJECT.md explicitly rejected a raster pipeline). If thumbnail render is too slow, a `<Page width={64} renderMode="none" />` placeholder followed by a real thumbnail is fine.

**React 19 compatibility:** Confirmed via `peerDependencies` [VERIFIED]. No known issues with React 19 in `react-pdf@10`.

**Turbopack worker bug:** Real and unfixed [CITED: react-pdf issue #1856]. Mitigation: copy worker to `public/`, point `workerSrc` at `/pdf.worker.min.mjs`. See Pattern 2.

### Q4. HEIC decoder strategy

**Comparison:**

| Library | Latest version | Last published | Bundle (approx, gzipped) | API ergonomics | Verdict |
|---------|---------------|----------------|-------------------------|---------------|---------|
| `heic2any` | 0.0.4 | 2023-03-29 [VERIFIED] | ~2.7 MB [CITED: web search] | High-level: `heic2any({ blob, toType: 'image/png' })` | **Avoid** — unmaintained for 3 years |
| `libheif-js` | 1.19.8 | 2025-06-12 [VERIFIED] | ~3 MB raw [CITED: web search]; supports both compiled JS and WASM | Low-level: you decode the image yourself, get back raw pixel data | **Fallback** — power user library; more rope |
| `heic-decode` | 2.1.0 | 2025-07-04 [VERIFIED] | smaller than libheif-js (it's a thin wrapper over libheif) | Mid-level: `await decode({ buffer })` returns `{ width, height, data: Uint8Array }` | **Recommended** — clean API, maintained, smallest decoder for our use case |

**Recommendation:** `heic-decode@2`. Use it via `await import('heic-decode')` inside `<HeicRenderer>` (Pattern 3 above).

**Code-split verification (build-output check, acceptance criterion):** After `npm run build`, run:
```bash
find apps/web/.next/static/chunks -name '*.js' -size +200k -exec sh -c 'echo "=== $1 ===" && grep -l "libheif\|heic" "$1" 2>/dev/null' _ {} \;
```
Expect: ≥1 chunk file matched, and the matched file is **not** the entry chunk (`app-*.js` or `main-*.js`). If the entry chunk matches, code-splitting failed and we have a regression.

**Lighthouse check (acceptance criterion):** Open Home tab in dev tools, capture Network panel. No `*heic*.js` or `*libheif*.js` request should fire. Open a walkthrough containing a HEIC asset → exactly one new chunk request fires (the lazy chunk), then the HEIC renders within ~2s on a typical broadband connection.

**Confidence:** HIGH on the recommendation; MEDIUM on exact bundle sizes (web sources for `heic-decode` size were not retrieved precisely, but it's a thin wrapper over libheif-js which is the dominant cost).

### Q5. Upload pipeline root-cause diagnosis (CONC-01)

**Read of the existing `actions.ts:147-213`:** The `uploadFloorPlan` Server Action does, in order:

1. Compute `format` via `floorAssetFormatForFile()`.
2. Generate `floorId`, `assetId`, `storagePath`.
3. `supabase.storage.upload()` — bytes go up.
4. On error → `redirect(...?error=...)` (throws Next.js redirect exception).
5. `floors.insert()`.
6. On error → `redirect(...?error=...)` (throws).
7. `floor_assets.insert()`.
8. On error → `redirect(...?error=...)` (throws).
9. **For non-PDF only:** `floors.update({ active_asset_id: assetId })`.

**Three diagnostic hypotheses, in order of likelihood:**

**Hypothesis A (HIGH confidence — primary suspect): The `floors.insert()` is rejected by RLS or constraint, leaving Storage with the bytes but no row.** The `floors` table requires `owner_id` and has RLS policies that we haven't confirmed exhaustively. Even if RLS is permissive, a missing `level_index` (defaults to 0, fine) or unique-violation (none expected) could surface. The `redirect()` after the failure aborts the rest of the action (including any cleanup) — and crucially, the user is redirected back to `/walkthroughs/<id>`, where the page renders "no floors yet" (the legacy code's empty state), making it look like a silent drop. The bytes are in Storage but invisible to the user. **This matches CONC-01's exact symptom.**

**Hypothesis B (MEDIUM confidence — secondary): Content-type detection or RLS on Storage rejects the upload (step 3) but the error isn't surfaced before redirect.** The `walkthrough_assets_owner_insert` policy [CITED: `supabase/migrations/20260425153252_phase1_capture_schema.sql:579-584`] requires `(storage.foldername(name))[1] = (select auth.uid())::text`. Our `storagePathForFloorUpload()` puts `ownerId` first — should pass. But if `floorAssetFormatForFile()` throws (it has no `default` arm and would `throw new Error("Supported floor plan formats are PDF, PNG, JPEG, and WebP.")` for HEIC right now), the action errors before it ever calls Storage. Less likely than A given the symptom.

**Hypothesis C (LOW confidence — tertiary): Server Action body size limit exceeded.** Default 1 MB [CITED: serverActions.md:24-29]. The legacy upload sends the file as part of FormData via Server Action — a 5 MB PDF would silently fail with a 413 response that the user wouldn't see clearly. **This is real but we don't know what file sizes were tried.** The "Collier NYC" PDF size is unknown.

**Diagnostic approach for the planner (in the upload-pipeline rebuild work):**

1. **Don't reproduce the bug — restructure away from it.** The signed-URL pattern (Pattern in §Q5 code) makes hypotheses A, B, and C all impossible: bytes go directly to Storage (no Server Action body limit), DB writes are sequenced **before** the Storage URL is even generated, and any failure at any step rolls back cleanly without a `redirect()` mid-flow.
2. **Add a "deferred" cleanup pass** for the existing brownfield orphans: a one-time `DELETE FROM walkthroughs WHERE id NOT IN (SELECT walkthrough_id FROM floors)` is safe (these have no real data). Or fold it into Phase 6's CONC-04 migration.
3. **Add observability**: every failure path in the new upload action returns `{ ok: false, reason: string }` (no `redirect()`). The client-side dropzone shows an inline error banner with the reason text. This alone closes the "silent" part of the silent-drop bug.

**Confidence on diagnosis:** HIGH for the structural fix. MEDIUM for which exact hypothesis was the original cause — but we don't need to know because the new pipeline closes all three.

### Q6. Real-percentage upload progress

**The constraint:** Server Actions in Next 16 cap request body at 1 MB by default [CITED: `node_modules/next/dist/docs/01-app/03-api-reference/05-config/01-next-config-js/serverActions.md:24-29`]. They also do not stream progress events back; they're a single roundtrip.

**The 2026 idiomatic pattern:** Server Action prepares (creates DB rows, generates a Supabase signed upload URL); browser PUTs the file bytes directly to that URL via `XMLHttpRequest`; `xhr.upload.onprogress` fires real percentage events; Server Action confirms success [CITED: web search — Supabase docs on "Create signed URL to upload" + the `createSignedUploadUrl` JS reference].

This is what Pattern in §Q5 implements. Three reasons to use this over alternatives:

- **`fetch` doesn't expose upload progress in browsers** until the `ReadableStream` upload variant is universally supported (still flagged-off in many browsers as of 2026). XHR is the boring, supported, works-everywhere answer.
- **Routing through a Next.js Route Handler instead of direct-to-Storage adds a hop** (browser → Next.js → Storage), doubles the bandwidth on a server you're paying for, and keeps the 1MB Next.js body limit problem (you'd need to set `bodyParser: false` and stream — more complex than direct-to-Storage).
- **Supabase's TUS resumable endpoint** is what Phase 5 will use for mobile (FND-04 spike). Web doesn't *need* resumable uploads for floor-plan uploads (typical < 50 MB) — so the simpler signed-URL path is correct for Phase 2; Phase 5 adds resumable for mobile photos/videos/audio.

**Body size limit defensive setting:** even though we don't put bytes through Server Actions, set `serverActions.bodySizeLimit: '2mb'` in `next.config.ts`. Defensive headroom for metadata Server Actions that grow over time — costs nothing.

### Q7. Auto-save mechanics

**Inline-editable title (D-12):** Two events drive a save: `onBlur` (mouse leaves the input) and `onKeyDown:Enter`. `Escape` reverts.

**Debounce timing:** Don't debounce — title is only saved on blur/enter, not while typing. Debouncing applies to free-typing fields (notes drawer, etc., which is Phase 3). For Phase 2's title input, the moment of save is unambiguous.

**Optimistic UI vs wait-for-server:** Optimistic. Set local state immediately on blur; show "saved just now" in the indicator; if the Server Action fails, revert and show a small inline error. React 19's `useTransition` (used in §Code Examples Operation 2) gives us the `pending` state for free.

**Stale "saved Xm ago" timer:** `useEffect` with a 30s `setInterval` that bumps a counter — `Intl.RelativeTimeFormat` formats the current delta. See §Code Examples Operation 3. **NOT** `setInterval(1000)` — that re-renders 60 times a minute for nothing.

**Pattern recommendation:** `useTransition` (built-in) + `Intl.RelativeTimeFormat` (built-in) + 30s tick. Zero deps.

### Q8. Multi-page PDF as multi-floor

**Decision: at-render-time mapping, not at-upload-time.** Rationale: see Pitfall 7 above.

**Schema impact:** None. Keep one `floors` row per uploaded file. Pin coordinates already key on `pageIndex` (Phase 1 D-01) which uniquely identifies the page within a floor.

**Type impact:** Extend the data shape returned by `getWalkthroughDetails()` to include a derived `pageEntries` array per floor:

```ts
// apps/web/src/lib/walkthroughs.ts (sketch)
export type FloorWithPages = FloorRecord & {
  pageEntries: Array<{
    floorId: string
    pageIndex: number  // 0-based
    rawAsset: FloorAssetRecord
    railTitle: string  // "Floor 1", "Floor 2 (page 2 of plan.pdf)", etc.
    nodeCount: number  // for the rail badge
  }>
}
```

The `pageEntries` array is computed **client-side** for PDFs (using `pdf.numPages` from `react-pdf`'s `onLoadSuccess`) because the server doesn't know the page count without loading the PDF. For PNG/JPEG/HEIC, `pageEntries` is always length 1 with `pageIndex = 0`.

**UI consequence:** the left rail iterates `floors.flatMap(f => f.pageEntries)`. Click → scrolls the canvas to `pageEntries[i]`. Pin filtering is `nodes.filter(n => n.floorId === pageEntry.floorId && n.pageIndex === pageEntry.pageIndex)`.

**The rail's "node count" per page** comes from grouping `nodes` by `(floorId, pageIndex)` — straightforward.

**Brownfield-mixed walkthroughs** (one PDF + one PNG, etc.): work naturally — the rail just shows everything in level-index order, then page-index order within each floor.

### Q9. Tab shell + auth integration

**Where the user menu lives:** The existing `app-header.tsx` (`<AppHeader user={user} />`) is retired. Sign-out and email-display move to the **far right of the tab strip** as a small avatar dropdown. No second header bar.

**Where the tab shell sits in the layout tree:** Inside `app/layout.tsx`, conditionally — only when `getCurrentUser()` returns a user. For unauthed visitors (the existing landing page in `app/page.tsx`'s unauthed branch), no tab shell, no tabs — they see the marketing page and the auth flow as today. This keeps the auth flow simple.

**Implementation sketch:**

```tsx
// apps/web/src/app/layout.tsx (modified)
import { getCurrentUser } from '@/lib/auth'
import { TabShellWrapper } from '@/components/tab-shell/tab-shell-wrapper'

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser()
  return (
    <html lang="en" suppressHydrationWarning>
      <body suppressHydrationWarning className="bg-[#0f1115] text-[#e8eaed] min-h-screen">
        {user ? (
          <TabShellWrapper user={user}>{children}</TabShellWrapper>
        ) : (
          children
        )}
      </body>
    </html>
  )
}
```

`<TabShellWrapper>` is the Server Component boundary; it renders a `<TabShell>` Client Component that takes `user` (for the avatar) and `children` (which is the route's RSC for the active tab segment, including the Home tab content from `app/page.tsx` or the walkthrough viewer from `app/walkthroughs/[id]/page.tsx`).

**Sign-out:** the existing `signOutAction` Server Action ([CITED: `apps/web/src/components/app-header.tsx:2`]) is reused inside the avatar dropdown.

### Q10. Tailwind 4 + dark theme

**`globals.css` recreation.** The working tree shows it deleted [CITED: `git status` in env block: `D src/app/globals.css`]. Tailwind v4 uses `@import 'tailwindcss';` as the entry. Recommended file:

```css
/* apps/web/src/app/globals.css */
@import 'tailwindcss';

:root {
  /* Dark palette, mirroring docs/mockups/walkthrough-screen.html */
  --bg-canvas: #0f1115;        /* main app background */
  --bg-chrome: #14171f;        /* tab strip + top bar */
  --bg-canvas-deep: #0a0c10;   /* canvas behind PDF */
  --bg-tab-active: #1a1d24;
  --bg-elev-1: #1e222b;        /* hover, button bg */
  --bg-elev-2: #232a36;        /* hover-on-hover */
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

**Inline arbitrary colors stay valid in v4** — e.g., `bg-[#0f1115]`. CSS custom properties are also valid in arbitrary values: `bg-[var(--bg-canvas)]`. Either works; the planner can pick a style.

**Key insight on Tailwind v4 vs v3:** v4 dropped the `tailwind.config.js` / `tailwind.config.ts` design-token system (kind of). The new model is to define tokens in CSS via `@theme` blocks. We don't need that complexity for Phase 2 — inline color values straight from the mockup HTML are fine and match the existing pattern.

### Q11. Validation Architecture

**Skipped per `.planning/config.json` setting `workflow.nyquist_validation: false`.** No `## Validation Architecture` section is added.

If validation is later turned on, the natural test boundary is:
- Pure helpers (upload-flow validation, `floorAssetFormatForFile` extension) → Vitest in `apps/web/src/lib/__tests__/`.
- Component snapshot/interaction tests → Vitest + jsdom or Playwright (no test infra exists in `apps/web` today; CONVENTIONS.md notes "No tests yet in web or mobile").

### Q12. Anti-patterns to avoid

**Phase 1 anti-patterns still apply.** From `.planning/phases/01-foundations-spikes/.continue-here.md`:

1. **Plan literal-code runtime hole.** Apply to: `floorAssetFormatForFile()` (currently throws a generic Error — needs `default: throw new RangeError(...)` arm with the specific format value). Apply to: any `tab.kind === 'home' | 'walkthrough'` switches. Apply to: any `format === 'pdf' | 'png' | 'jpeg' | 'heic'` switches in the renderer dispatcher.
2. **`gsd-sdk` shim missing.** Workflows reference `gsd-sdk query …`; only `gsd-tools` is installed. Use `node ~/.claude/get-shit-done/bin/gsd-tools.cjs <subcommand>` as the equivalent.

**New anti-patterns spotted:**

3. **`redirect()` mid-action between Storage and DB writes** — see Pitfall 1. Mitigation: prefer `{ ok: false, reason }` return shape; only redirect at the very end of the action's happy path.
4. **`pdfjs.GlobalWorkerOptions.workerSrc` set in a separate file from `<Document>` mount** — see Pitfall 2.
5. **Bundler-resolved `workerSrc` URL with Turbopack** — see Pitfall 3.
6. **Static `import` of HEIC decoder thinking it'll be code-split** — see Pitfall 5. Use `await import()`.
7. **DB schema changes without an explicit waiver of the DO NOT CHANGE list** — but the HEIC CHECK constraint extension is non-negotiable for FMT-02. Plan must explicitly call this out.
8. **Trying to send 100 MB through a Server Action** — silently fails at 1MB default body limit. Use signed URL.

## Project Constraints (from CLAUDE.md / AGENTS.md)

| Directive | Source | Phase 2 application |
|-----------|--------|---------------------|
| "This is NOT the Next.js you know. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices." | `AGENTS.md` | This research read 6 docs in `node_modules/next/dist/docs/`: parallel-routes, layout, lazy-loading, mutating-data, route-handlers, use-server, serverActions. Findings are cited inline. |
| Project skills: `supabase/`, `supabase-postgres-best-practices/` | `.claude/skills/` | Apply Supabase best practices to the new Server Actions: parameterize, RLS-friendly queries, error-on-failure (not redirect-on-failure). |
| `## Acceptance Criteria` and `## DO NOT CHANGE` sections must accompany phase planning | `~/.claude/CLAUDE.md` GSD discipline | Already in 02-CONTEXT.md; no Phase 2 RESEARCH-side action. |
| Field naming: camelCase in TS, snake_case in DB | `apps/web/src/.../CONVENTIONS.md` | New code follows: `walkthroughId` in TS, `walkthrough_id` in SQL. |
| kebab-case files, PascalCase components | `CONVENTIONS.md` | `tab-shell/tab-strip.tsx` (file kebab) exporting `<TabStrip>` (component PascalCase). |
| Path alias `@/` for `apps/web/src/` | `CONVENTIONS.md` | All new imports use `@/components/...`, `@/lib/...`, etc. |
| No new heavyweight deps | `PROJECT.md` | Approved adds: `react-pdf`, `heic-decode`, `pdfjs-dist` (transitive). All others (modal lib, drag-drop lib, state-management lib) — REJECTED, hand-roll instead. |
| `proxy.ts`, `utils/supabase/middleware.ts` off-limits | Phase 1 + Phase 2 DO NOT CHANGE list | Confirmed. Session refresh stays as-is. |
| `coords.ts`, `outbox.ts`, `coords.test.ts.snap` are locked Phase 1 contracts | DO NOT CHANGE | Phase 2 imports from them; never modifies. |
| `apps/mobile/**` unchanged | DO NOT CHANGE | Phase 4 owns mobile. |
| `supabase/migrations/` no schema changes in Phase 2 | DO NOT CHANGE | **CONFLICT** — see Runtime State Inventory: HEIC CHECK constraint *must* be extended for FMT-02 to work. The planner needs to surface this conflict to the user and either get an explicit waiver or scope HEIC to a follow-up. **Recommendation:** waiver. The migration is a 2-line ALTER. |

## Environment Availability

| Dependency | Required By | Available | Version | Fallback |
|------------|-------------|-----------|---------|----------|
| Node.js | All (build, dev) | ✓ | 20.9.0+ required by package.json | — |
| npm | Workspace install | ✓ | (npm workspaces in use) | — |
| Next.js dev server | `npm run dev` | ✓ | 16.2.4 | — |
| Supabase remote | All Storage + DB ops | ✓ (per Phase 1) | hosted | — |
| Supabase local CLI | Migrations | (assumed ✓; user has been running migrations) | — | — |
| Chrome (test target) | Manual visual confirm | ✓ (per Phase 1 used Chrome on Windows 11) | — | Firefox / Safari are nice-to-have |
| HEIC test asset | Acceptance criterion (D-09) | ✗ unknown — user has iPhone 17 Pro Max so this is gettable | — | Skip HEIC verification step until user provides a sample HEIC |

**Missing dependencies with no fallback:** None.

**Missing dependencies with fallback:** A real HEIC sample for the acceptance test. The user has an iPhone, so they can provide one. If unavailable, we ship HEIC code unverified and flag for manual visual check post-launch.

## Assumptions Log

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| A1 | The user wants the Drawboard restore prompt to use Chrome-style copy ("Reopen the [N] walkthroughs you had open, or start fresh with just Home?"); we couldn't retrieve Drawboard's exact copy due to help-center 403. | Q2 | Low — copy is easy to swap in Phase 2 mid-flight. User decision point. |
| A2 | Pin coords already use `pageIndex` per Phase 1 D-01, so multi-page PDF mapping works at-render-time without schema changes. | Q8 / Pitfall 7 | Low — verified by reading `packages/shared/src/coords.ts:14-19` directly; this is `[VERIFIED]`. |
| A3 | The `floor_assets.format` CHECK constraint extension can ship in Phase 2 with a user waiver of the "no schema changes" DO NOT CHANGE rule. | Runtime State Inventory | Medium — if user denies the waiver, HEIC support (D-09 / FMT-02) cannot ship; needs to be deferred to Phase 6 alongside CONC-04 and the brownfield orphan cleanup. |
| A4 | The CONC-01 silent-drop bug is most likely Hypothesis A (`floors.insert()` failing post-Storage-success, redirect aborts cleanup). | Q5 | Low — even if the cause is B or C, the structural fix (signed URL + sequenced metadata Server Action with `{ ok, reason }` returns) closes all three hypotheses. |
| A5 | Drawboard PDF's home tab is pinned with no close button — analogous to Chrome's pinned tabs. | Q2 | Low — Drawboard does have a "pin documents" feature [VERIFIED via search snippets], but our home tab not having an X is a stronger guarantee than relying on Drawboard's exact behavior. |
| A6 | The HEIC bundle will land in a separate chunk under Turbopack with `await import()`. | Q4 / Pattern 3 | Low — confirmed by Next.js docs [CITED: lazy-loading.md lines 99-128], confirmed by `npm trends` data on bundle splitting. Acceptance criterion includes a build-output check. |
| A7 | Supabase signed-upload-URL endpoint supports `XMLHttpRequest.upload.onprogress` in browsers. | Q6 | Low — verified by web search [CITED: Supabase JS reference for `createSignedUploadUrl` + GitHub discussion #4034]. |

If this table looks long, it's because the question scope was deliberately broad. Most assumptions are LOW risk because the design is structured to fail-loudly if any of them are wrong (e.g., the build-output check for HEIC code-splitting; the explicit error-banner UI for upload failures).

## Open Questions (RESOLVED)

1. **Should the brownfield 0-floor walkthroughs cleanup migration ship in Phase 2 or Phase 6 (CONC-04)?**
   - What we know: User has at least 2 orphan walkthroughs from the broken legacy upload. D-15 says walkthrough tabs cannot exist without ≥1 floor.
   - What's unclear: Whether the user has emotional attachment to the names ("Collier NYC - 120 East 23rd Street") and would prefer a "broken — re-upload?" UI over a silent SQL delete.
   - Recommendation: Default to a one-time `DELETE` migration in Phase 2 (no real data lost). If user objects, fall back to a "broken walkthrough" card on the Home tab that prompts re-upload and deletes the orphan after successful re-upload.
   - **RESOLVED:** Defer to Phase 6 (CONC-04 already owns the legacy-pin / version backfill migration; the orphan-walkthrough cleanup is grouped with that schema-migration phase). Phase 2's walkthroughs/[id] page returns notFound() for 0-floor walkthroughs, surfacing them naturally; no proactive cleanup. Cross-reference: CONTEXT.md ## Deferred Ideas already lists "Brownfield orphan cleanup".

2. **Does the user want the `floor_assets.format` CHECK constraint extended in Phase 2, or do we defer HEIC to a Phase 6 follow-up?**
   - What we know: D-09 says HEIC is in scope. Schema CHECK doesn't include `'heic'`. DO NOT CHANGE list says no schema changes in Phase 2.
   - What's unclear: Whether the user weighs the "no schema changes" rule strictly enough to defer HEIC.
   - Recommendation: Surface explicitly during planning. The migration is 2 lines; deferring HEIC blocks D-09 and FMT-02. Strongly recommend the waiver.
   - **RESOLVED:** User waived. 02-PLAN-01 Task 1 creates supabase/migrations/<ts>_extend_floor_assets_format_heic.sql; Task 3 records the waiver in 02-CONTEXT.md ## Waivers and runs the [BLOCKING] supabase db push.

3. **Continuous-scroll virtualization threshold.** Discretion item: at what page-count do we switch from render-all to virtualized?
   - What we know: User uploads are floor plans, typically 1-10 pages. Demo bar is "no embarrassment".
   - Recommendation: render-all up to 20 pages (cutoff is generous because a single PDF page weighs 1-3 MB rendered — render-all 20 = 20-60 MB canvas, manageable). Add `react-window` only if a real bottleneck shows up in user testing.
   - **RESOLVED:** Render-all up to 100 pages (typical floor-plan PDFs are ≤20). Revisit only if a real walkthrough exceeds and shows scroll-jank in QA. No virtualization in Phase 2.

4. **Tab restore prompt UX timing.** Should the prompt block the user from interacting with the Home tab until they answer, or appear as a toast/banner that auto-dismisses to "just Home" after 10s?
   - Recommendation: blocking modal — Drawboard's pattern. The user invested in those tabs; they should explicitly decide.
   - **RESOLVED:** Drawboard-style blocking modal on first paint of /walkthroughs (02-PLAN-03 RestorePrompt component). User confirms or dismisses before any other interaction.

5. **`active_asset_id` for PDF floors.** The legacy code skips setting `active_asset_id` for PDFs (line 206-212). Should the new code set it (since we treat PDFs as multi-page where each page is a floor entry, but the underlying single floor row should still point at its source asset)?
   - What we know: `floors.active_asset_id` is `nullable` and `set null` on cascade. The `react-pdf` renderer just needs a signed URL to the PDF; the rail derives pages from `pdf.numPages`.
   - Recommendation: yes, set it. Treats PDF and image consistently. Removes the legacy code's special-casing. The `registerFloorAssetAction` in §Q5 does this unconditionally.
   - **RESOLVED:** Set unconditionally. 02-PLAN-02 Task 1 registerFloorAssetAction sets walkthroughs.active_asset_id to the new floor_assets.id on every successful registration (PDF or image). Phase 3 will revisit if multi-floor selection requires divergent semantics.

## Sources

### Primary (HIGH confidence)

- `node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/parallel-routes.md` — Parallel routes scope, slot semantics, refresh behavior. Lines 23-105 are dispositive on rejecting Option (a) in §Q1.
- `node_modules/next/dist/docs/01-app/03-api-reference/05-config/01-next-config-js/serverActions.md` — Lines 24-29: 1 MB default body limit. Dispositive on rejecting Server-Action-as-upload-channel.
- `node_modules/next/dist/docs/01-app/01-getting-started/07-mutating-data.md` — Server Function semantics; line 499 confirms `redirect()` is a control-flow throw.
- `node_modules/next/dist/docs/01-app/02-guides/lazy-loading.md` — Lines 60-72 on `dynamic({ ssr: false })`; lines 99-128 on `await import()` code-splitting; lines 175-215 on Turbopack magic comments.
- `node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/layout.md` — Layout caveats (don't access request, don't pass data to children).
- `node_modules/next/dist/docs/01-app/03-api-reference/01-directives/use-server.md` — `'use server'` semantics.
- Context7 `/wojtekmaj/react-pdf` (resolved via `ctx7` CLI fallback) — Worker setup, Next.js integration, React 19 compatibility.
- `npm view react-pdf version` → `10.4.1` published 2026-02-25.
- `npm view react-pdf peerDependencies` → React 19 supported.
- `npm view next version` → `16.2.4` (matches project).
- `npm view libheif-js version` → `1.19.8` published 2025-06-12.
- `npm view heic-decode version` → `2.1.0` published 2025-07-04.
- `npm view heic2any version` → `0.0.4` last published 2023-03-29.
- `supabase/migrations/20260425153252_phase1_capture_schema.sql` — schema lines 71-109 (floors/floor_assets), 555-560 (storage bucket), 561-591 (RLS).
- `apps/web/src/app/actions.ts:147-213` — the legacy `uploadFloorPlan` source, dispositive on the CONC-01 hypothesis.
- `.planning/phases/01-foundations-spikes/spike-results/conc-01-RESULTS.md` — failure-mode evidence.
- `.planning/phases/01-foundations-spikes/.continue-here.md` — Phase 1 anti-patterns.
- `packages/shared/src/coords.ts` — verified pin coord shape `{ pageIndex, xPct, yPct }`.

### Secondary (MEDIUM confidence)

- GitHub issue [`https://github.com/wojtekmaj/react-pdf/issues/1856`](https://github.com/wojtekmaj/react-pdf/issues/1856) — Turbopack worker bug, closed-as-not-planned. Verified via WebFetch.
- WebSearch results for "react-pdf nextjs 16 turbopack workerSrc CDN unpkg" — confirms CDN/public-folder workaround is canonical 2026 pattern.
- WebSearch results for "Supabase Storage browser direct upload signed URL upload progress XHR" — confirms the signed-URL + XHR pattern for upload progress.
- WebSearch results for "heic2any vs libheif-js vs heic-decode bundle size" — bundle size comparison [`https://npmtrends.com/heic-convert-vs-heic-decode-vs-heic2any-vs-libheif-js-vs-react-native-blur`](https://npmtrends.com/heic-convert-vs-heic-decode-vs-heic2any-vs-libheif-js-vs-react-native-blur) and [`https://upsidelab.io/blog/handling-heic-on-the-web`](https://upsidelab.io/blog/handling-heic-on-the-web).
- WebSearch results for "Drawboard PDF tabs UX pattern" — `support.drawboard.com` snippets via search; direct page fetches blocked by Cloudflare 403, snippets sufficient for the patterns we need.
- [`https://nextjs.org/docs/app/guides/upgrading/version-16`](https://nextjs.org/docs/app/guides/upgrading/version-16) — Next 16 upgrade notes (referenced via web search).
- [`https://supabase.com/docs/reference/javascript/storage-from-createsigneduploadurl`](https://supabase.com/docs/reference/javascript/storage-from-createsigneduploadurl) — Supabase JS reference for signed upload URL (referenced via web search).

### Tertiary (LOW confidence — flagged for validation)

- Drawboard PDF's exact restore-prompt copy (couldn't retrieve due to 403; assumed Chrome conventions).
- Exact `heic-decode@2.1.0` minified bundle size (search results gave libheif-js ≈3 MB, heic-decode is a thin wrapper, but no precise number was available).
- Behavior of `react-pdf@10` with React 19's new `<Suspense>` semantics — pending real-test confirmation in dev server.

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH — versions verified against npm registry within last 24 h; React 19 compatibility verified via peerDependencies.
- Architecture (tab shell, render flow): HIGH — directly from Next 16 docs read on disk; rejection of parallel-routes is from a primary source.
- Pitfalls: HIGH on Pitfalls 1, 4-9 (verified or codebase-rooted); MEDIUM on Pitfall 3 (Turbopack-vs-`react-pdf`, real but the workaround is community-driven not vendor-blessed).
- Drawboard UX: MEDIUM — help-center 403 forced reliance on search snippets; Chrome-conventions fallback is HIGH.
- CONC-01 diagnosis: HIGH on the structural fix (it makes the hypotheses irrelevant); MEDIUM on which hypothesis was the original cause.
- Q1 tab-shell decision: HIGH — primary source rejected the alternative.
- Q4 HEIC choice: HIGH on `heic-decode` over `heic2any` (publish dates dispositive); MEDIUM on `heic-decode` vs `libheif-js` (heic-decode wins on API ergonomics + same upstream).

**Research date:** 2026-04-25
**Valid until:** 2026-05-25 for fast-moving items (`react-pdf`, Next 16 docs); 2026-07-25 for slower items (HEIC libraries, Supabase Storage signed-URL pattern, Tailwind v4).

---

*Phase: 02-web-viewer-shell-format-support*
*Researched: 2026-04-25*
