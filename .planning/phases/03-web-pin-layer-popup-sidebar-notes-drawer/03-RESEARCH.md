# Phase 3: Web Pin Layer, Popup, Sidebar & Notes Drawer — Research

**Researched:** 2026-04-27
**Domain:** Web client interactivity layer on top of a locked virtual-canvas viewer (Next 16.2.4 + React 19.2.4 + Tailwind v4 + Supabase). Pin overlay, popup positioning (Floating UI), drag mechanics (pointer events), draft persistence (localStorage), rich-text editing (TipTap), media + audio capture (MediaRecorder, getUserMedia, file picker), slide-deck carousel, modal layer, and the global notes drawer.
**Confidence:** HIGH for all stack choices, architectural patterns, and the locked Phase 2 carry-forward. MEDIUM for the data-model gap around `nodes.x/y` vs the canonical `pageIndex/xPct/yPct` shape — this is the single biggest unknown the planner must address.

## Summary

Phase 3 is a layering job, not a new build. The Phase 2 viewer (`walkthrough-viewer.tsx` 1027 lines) is locked: virtual-canvas zoom layer, `usePanDrag(ref, enabled, onPan)`, per-page rasterize ladder, `data-page-key="${floorId}:${pageIndex}"` on every page wrapper, signed-URL upload pipeline. Phase 3 adds an absolutely-positioned **pin overlay inside the zoom layer** (so pins inherit the same transform as the page), wires a Floating-UI portal layer for popups/tooltips at document body, mounts a slide-from-right `<aside>` for the per-pin sidebar and the global notes drawer (mutex per D-35), and adds two native `<dialog>` modals (audio attach + smart-delete confirm) that follow the existing `share-modal.tsx` precedent. Coordinates round-trip through the locked `coords.ts` `toCanonical/fromCanonical` math via percent-of-page semantics — the overlay never reads the zoom transform directly.

Two new dependencies are authorized: **TipTap 3.22.4** (rich text, `immediatelyRender: false` mandatory for SSR) and **`@floating-ui/react` 0.27.19** (popup auto-flip / shift / arrow / portal). Both are React-19-compatible per upstream peer-dep declarations. Everything else reuses Phase 2 patterns: Server Actions in `apps/web/src/app/actions.ts`, signed-URL uploads from `upload-flow.ts`, `share-modal.tsx` for the audio modal scaffold, `inline-title.tsx` for the popup title, `saved-indicator.tsx` for save feedback, and the `walkthrough.renamed`-style `CustomEvent` broadcast pattern for cross-component save signals.

**Primary recommendation:** Build a new `apps/web/src/components/viewer/pin-layer/` module (overlay + pin + popup + sidebar + drawer + carousel + tiptap-editor + audio-modal + confirm-dialog), wire it into `walkthrough-viewer.tsx` via a single `<PinLayer>` component placed *inside* the zoom layer (not outside, so pins inherit the transform), and persist the locked Phase 2 file boundaries. Surface the `nodes.x/y` schema gap to the user as a planning-blocker decision: either extend the Phase 3 scope with a coord-shape migration, or wrap the legacy `x/y` columns at the data-layer boundary (read x→xPct, y→yPct as a conversion in `walkthroughs.ts`) until Phase 6.

## User Constraints (from CONTEXT.md)

### Locked Decisions

The 49 decisions D-01 through D-49 from `03-CONTEXT.md` are locked and copied here verbatim by reference (the document is too long to inline). The most load-bearing for planning are:

- **D-01 / D-02 / D-03 / D-04:** Pin interaction model. Single-click = select, double-click = open popup. Pin lands on `mouseup` (not `mousedown`). Newly-placed pin auto-opens its popup with title input focused on the auto-name "Node N". Single-click on an open-popup pin closes the popup (toggle).
- **D-05:** Walkthrough-wide pin auto-numbering: `count(nodes where walkthroughId = …) + 1`. Researcher recommendation locked in UI-SPEC: server-side `select count + insert` in a transaction (avoids schema migration).
- **D-08:** Pin interaction lives in **select / pan / place-node** tools. Eraser deletes (D-13). Pen / highlighter / notes / photo / video ignore pins.
- **D-09:** Two visual states only — idle (current PIN-02 baseline) and selected/popup-open (same look + blue glow halo). Overrides PIN-02's "active pins fill with blue".
- **D-11:** Remove the place-node banner at `walkthrough-viewer.tsx:907`. Crosshair cursor is the only mode signal.
- **D-12:** Pin drag continues; label + open popup track pointer; `mouseup` commits via `updateNodeAction`. Optimistic UI.
- **D-13 / D-14 / D-15:** Eraser tool single-click → smart-delete. Keyboard Delete/Backspace on selected pin → same. Smart-delete = silent if pin has no content; confirm dialog if pin has any content.
- **D-16 / D-17:** Shift+double-click = multi-popup. Single-pin selection only — no multi-select shipped in Phase 3.
- **D-18 / D-19 / D-20 / D-21:** Sidebar coexists with popups. ⤢ expand keeps other popups open. ⇲ collapse re-opens popup at pin. Sidebar × close does NOT auto-reopen popup.
- **D-22:** Popup drag constrained to ~200px radius around pin (UI-SPEC default; range D-22 suggests 160–250).
- **D-23:** Empty-canvas click closes all popups, NOT sidebar/drawer; clears selection halo.
- **D-24 / D-25 / D-26 / D-27 / D-28 / D-29:** Popup body has three persistent buttons (Add media / Add audio / Add notes). Buttons stay visible after content is added except Notes (transforms into editor). Audio modal has 3 paths: record live / upload mp3 / link-master (greyed in Phase 3). Multi-media + multi-audio per pin in slide-deck carousel.
- **D-30 / D-31 / D-32:** Per-pin notes use TipTap. Editable in BOTH popup (compact toolbar) and sidebar (full toolbar). Stored as one `notes` row per pin (nodeId set, floorId null), TipTap JSON in `text` column.
- **D-33 / D-34 / D-35:** Global notes drawer = walkthrough-wide single `notes` row (walkthroughId set, nodeId null, floorId null). Same TipTap editor. Mutex with per-pin sidebar.
- **D-36 / D-37 / D-38:** Drafts in `localStorage` keyed by `walkthrough:{walkthroughId}:node:{nodeId}:{field}` and `walkthrough:{walkthroughId}:notes`. Cleared on successful auto-save. Survive accidental close, browser reload, tab close.
- **D-39:** Hover tooltip on pin after 300ms delay; suppressed when popup open.
- **D-40:** Rename rail heading "Floors" → "Sheets" in `floor-rail.tsx`. UI label only — `floors` table and `Floor` type unchanged.
- **D-41:** Add TipTap (`@tiptap/react`, `@tiptap/starter-kit`, `@tiptap/extension-text-align`).
- **D-42:** Add `@floating-ui/react` if missing. Researcher confirmed: NOT in `package.json` — must be added.
- **D-43 / D-44 / D-45:** Re-use Phase 2 patterns. Pin coordinates derive from `data-page-key` attribute. `usePanDrag` gated by `activeTool !== "place-node"`.
- **D-46:** Sweep typecheck error at `walkthrough-viewer.tsx:1004`.
- **D-47:** New Server Actions: `createNodeAction`, `updateNodeAction`, `deleteNodeAction`, `upsertNodeNotesAction`, `upsertWalkthroughNotesAction`, `attachMediaAction`, `attachAudioAction`, `deleteMediaAction`, `deleteAudioAction`.
- **D-48:** Optimistic UI everywhere. Match Phase 2's auto-save pattern (saved-indicator).
- **D-49:** Storage paths: `walkthroughs/{walkthroughId}/nodes/{nodeId}/media/{mediaAssetId}.{ext}` and `…/audio/{audioId}.{ext}`. Originals preserved.

### Phase Requirements

| ID | Description | Research Support |
|----|-------------|------------------|
| PIN-01 | Place-node tap drops pin at exact tap coords | `coords.ts.toCanonical` + `data-page-key` lookup; pin commits on `mouseup` (D-03). Section: Pin coordinate system |
| PIN-02 | Pin = blue ring + white fill + label below | UI-SPEC chrome contract; **D-09 overrides "active fills blue"** — pins use halo, not fill. Section: Pin chrome |
| PIN-03 | Pins draggable; label + popup track | Pointer Events with `setPointerCapture`; popup re-anchors via Floating UI virtual element each frame; popup snaps back if outside ~200px radius (D-22). Section: Pin drag mechanics |
| PIN-04 | Click pin opens popup | **D-01 overrides** — single-click = select, double-click = open popup. Section: Pin interaction model |
| PIN-05 | Single-popup default; clicking another closes | Standard double-click handler closes other popups before opening new one (unless shift held — D-16). Section: Multi-popup state |
| PIN-06 | Shift+click → multi-popup | **D-16 modifies** to shift+double-click. Section: Multi-popup state |
| PIN-07 | Empty-canvas click closes popups | **D-23** — closes popups only, NOT sidebar/drawer. Hit-testing via event source check. Section: Empty-canvas click |
| PIN-08 | Click open pin closes its popup | **D-02** — single-click on open-popup pin = toggle close. Section: Pin interaction model |
| PIN-09 | Hover tooltip with title + media count | 300ms delay timer; suppressed when popup open or pin dragging (D-39). Section: Hover tooltip |
| POP-01 | Popup title editable, auto-saves on blur | Reuse `inline-title.tsx` pattern; debounce + Server Action via `updateNodeAction`. Section: Popup body model |
| POP-02 | Conditional sections (media/audio/notes) | **D-24 / D-25 / D-29 modify** — Add buttons stay persistent; only the carousel/editor body is conditional. Section: Popup body model |
| POP-03 | ⤢ expand to sidebar | Sidebar = portal at body z=50. Floating UI shifts coexisting popups left to avoid 380px sidebar. Section: Sidebar architecture |
| POP-04 | ⇲ collapse to popup at pin | Sidebar slides out, popup re-renders at the original anchor via Floating UI. Section: Sidebar architecture |
| POP-05 | Sidebar × close does NOT auto-reopen popup | Plain unmount, no popup-restore side-effect. Section: Sidebar architecture |
| POP-06 | Popup draggable from header | Pointer drag on popup header; clamp to ~200px radius from pin anchor (D-22). Section: Popup drag |
| POP-07 | Popup auto-flip / shift at edges | `flip()` + `shift()` middleware in Floating UI. Section: Popup positioning |
| POP-08 | Popup edits draft-persist on accidental close | localStorage keyed by walkthrough+node+field; cleared on successful save (D-36/37/38). Section: Draft persistence |
| NOTE-01 | Notes tool opens global drawer | Toolbar wires `notes` button click → drawer toggle; mutex closes any open sidebar (D-35). Section: Notes drawer |
| NOTE-02 | Drawer supports plain typing, saves to walkthrough | **D-34 overrides** to TipTap rich text. One `notes` row per walkthrough (walkthroughId set, nodeId/floorId null). Section: Notes drawer |

### Claude's Discretion

- Slide-deck carousel arrow style — UI-SPEC default: chevrons + `current/total` counter beneath. Lock unless override.
- Multi-file picker copy / max-files-at-once — UI-SPEC default: 10 files.
- Max upload size for media — UI-SPEC default: 100 MB (matches Phase 2).
- TipTap toolbar density — UI-SPEC locked: 3 buttons in popup (Bold/Italic/Bullet); 9 buttons in sidebar/drawer.
- Auto-save debounce — UI-SPEC default: 750ms.
- Confirm-dialog UI library — UI-SPEC locked: custom `<dialog>` matching `share-modal.tsx`.
- "Unsaved draft" indicator — UI-SPEC locked: `unsaved draft restored` text under title input, fades after 3s.
- Drag-radius constant for D-22 — UI-SPEC default: 200px.
- Carousel deletion UX — UI-SPEC default: hover-`×` glyph at thumb top-right.
- TipTap storage format — UI-SPEC locked: TipTap JSON.
- Walkthrough-wide pin counter implementation — UI-SPEC default: server-side `select count + insert` in a transaction (avoids migration; planner may swap to a `walkthroughs.next_node_number` column if races become real, but that needs a schema waiver per the DO NOT CHANGE list).

### Deferred Ideas (OUT OF SCOPE)

- Mobile pin parity — Phase 4
- Master audio recording lifecycle — Phase 5 (audio modal's third option lights up after Phase 5)
- Real offline outbox wiring for node/media/audio mutations — Phase 5
- Multi-pin batch operations (shift+single-click multi-select, multi-delete) — D-17 explicitly drops; v2 if desired
- Brownfield 0-floor walkthrough cleanup — Phase 6 (alongside CONC-04)
- Real-device PDF render perf gate — Phase 6
- Pen / highlighter actual drawing — v2 (DRAW-01..03)
- Stylus / freehand notes — v2 (STYL-01..02)
- Tab right-click context menu — still deferred
- Periodic background sync — v2
- Public share links / expiry / access logs — v2
- Media drag-reorder within carousel — defer to v2

## Project Constraints (from CLAUDE.md / AGENTS.md)

- **NON-standard Next.js (`AGENTS.md`)**: "This is NOT the Next.js you know. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code." Phase 3 must read the local Next 16.2.4 docs before adding any new server-action / form / async-component patterns. Verified: `node_modules/next/dist/docs/01-app/01-getting-started/07-mutating-data.md` confirms current Next 16 idiom = `'use server'` directive on async functions, results returned via discriminated unions (already followed by `actions.ts` lines 213-391), `revalidatePath`/`revalidateTag` for cache, NEVER call `redirect()` mid-flow in client-orchestrator actions (CONC-01 lesson). [VERIFIED: local node_modules/next/dist/docs]
- **Project conventions (`.planning/codebase/CONVENTIONS.md`)**: kebab-case files, PascalCase components, camelCase functions, `*Action` suffix for Server Actions, `*Input` suffix for input types, `@/` path alias for `apps/web/src/*`, `@walkthrough/shared` for the shared package. DB columns are snake_case; TS fields are camelCase. [VERIFIED: codebase grep + read]
- **DO NOT CHANGE list (from CONTEXT.md)**: `coords.ts`, `outbox.ts`, the locked Phase 2 viewer files (`pdf-renderer.tsx`, `image-renderer.tsx`, `heic-renderer.tsx`, `asset-canvas.tsx`, `zoom-controls.tsx`, `use-pan-drag.ts`, `viewer-hotkeys.ts`), `middleware.ts`, `proxy.ts`, `apps/mobile/**`, `supabase/migrations/**` (unless waived). [CITED: 03-CONTEXT.md]
- **No new heavyweight deps without justification**: TipTap (D-41) and Floating UI (D-42) are the only authorized new dependencies for Phase 3. The waiver is recorded in `03-CONTEXT.md` `<waivers>`. [CITED: 03-CONTEXT.md]
- **Auto-save UX**: No Save buttons anywhere. Edits debounce ~750ms (UI-SPEC default) and broadcast to the existing `saved-indicator.tsx` via the `walkthrough.renamed` CustomEvent pattern (or a new pattern Phase 3 declares). [VERIFIED: inline-title.tsx pattern]

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|-------------|----------------|-----------|
| Pin tap → place node | Browser/Client (Pointer events on overlay inside zoom layer) | API (Server Action `createNodeAction` on `mouseup`) | Tap coordinates are inherently client-side (DOM-relative); persistence is server-side. |
| Pin drag → reposition | Browser/Client (pointer move + transform updates) | API (`updateNodeAction` on pointerup) | Optimistic UI: render moves locally per frame; server confirms once. |
| Popup positioning (auto-flip/shift) | Browser/Client (Floating UI `useFloating`) | — | Pure DOM geometry — server has no role. |
| Pin auto-name "Node N" | API (Server Action with `select count + insert` transaction) | Browser/Client (display) | Walkthrough-wide counter must be server-authoritative to avoid races (D-05). |
| Title / notes / drawer auto-save | Browser/Client (debounce + draft persist) | API (Server Actions; cache revalidate) | Standard mutation pattern — Phase 2 carry-forward. |
| Draft persistence | Browser/Client (localStorage; cleared on Server Action `ok: true`) | — | Survives reload/tab close — must be client-storage. |
| TipTap rendering | Browser/Client only (`'use client'`, `immediatelyRender: false`) | — | Server-side editor instantiation = SSR hydration mismatch. |
| Media upload | Browser/Client (signed-URL XHR with progress) | API (signed URL issuance + register) + Storage (Supabase) | Re-uses Phase 2's signed-URL pattern. |
| Audio recording | Browser/Client (MediaRecorder + MediaStream) | API + Storage | Live-record path is browser-only; resulting Blob uploads via the same signed-URL pipeline. |
| Smart-delete cascade | API (`deleteNodeAction` calls cascade-delete on nodes + dependent rows) | Browser/Client (confirm dialog UX) | DB does the cascade via FK; the action coordinates Storage cleanup. |
| Notes drawer / sidebar slide animation | Browser/Client (CSS transform transitions) | — | Pure visual — server has no role. |
| `localStorage` cleanup on save | Browser/Client (delete keys after Server Action returns ok) | — | Co-located with the Server Action callback. |

## Standard Stack

### Core (added in Phase 3)

| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| `@tiptap/react` | ^3.16 (latest 3.22.4) | React bindings for TipTap rich-text editor | Tree-shakable, ProseMirror-backed, ~30–60 KB gz. React 19 peer-supported. Industry-standard for rich-text in 2026. [VERIFIED: `npm view @tiptap/react peerDependencies` confirms `react: ^17 || ^18 || ^19`] |
| `@tiptap/starter-kit` | ^3.16 (latest 3.22.4) | Pre-bundled common extensions: Document, Paragraph, Text, Heading, Bold, Italic, Code, Link, Strike, Underline, BulletList, OrderedList, ListItem, Blockquote, CodeBlock, HardBreak, HorizontalRule, Dropcursor, Gapcursor, Undo/Redo, ListKeymap, TrailingNode | Single import covers 18+ extensions; matches D-30 needs except alignment. [VERIFIED: tiptap.dev StarterKit docs] |
| `@tiptap/extension-text-align` | ^3.16 (latest 3.22.4) | Left/center/right alignment | NOT in StarterKit per upstream docs. Required by D-30. [CITED: tiptap.dev/docs/editor/extensions/functionality/starterkit] |
| `@tiptap/extension-placeholder` | ^3.16 (latest 3.22.4) | Empty-state placeholder text | NOT in StarterKit per upstream docs. Required for UI-SPEC placeholder copy in popup/sidebar/drawer editors. [CITED: tiptap.dev StarterKit docs] |
| `@tiptap/pm` | ^3.16 (latest 3.22.4) | ProseMirror peer dependency for `@tiptap/react` | Required peer per upstream — must be installed alongside `@tiptap/react`. [VERIFIED: `npm view @tiptap/react peerDependencies`] |
| `@floating-ui/react` | ^0.27 (latest 0.27.19) | Popup positioning with auto-flip / shift / arrow / portal / virtual elements | React-19 compatible (`peer react >=17`). Industry-standard since Popper deprecated in favor of Floating UI in 2022. [VERIFIED: `npm view @floating-ui/react peerDependencies`] |

**Installation:**
```bash
cd apps/web
npm install @tiptap/react @tiptap/pm @tiptap/starter-kit @tiptap/extension-text-align @tiptap/extension-placeholder @floating-ui/react
```

(Run from `apps/web` because dependencies live there per the workspace structure — `package.json` confirms this is the only package.json that consumes Next/React.)

### Carry-forward (Phase 2 already in stack)

| Library | Version | Used By Phase 3 For |
|---------|---------|---------------------|
| Next.js | 16.2.4 | Server Actions, RSC entry point, App Router |
| React | 19.2.4 | Client Components, `useTransition`, `useOptimistic` (NEW — see below), `useState`, `useEffect`, portals via `createPortal` |
| `@supabase/ssr` | ^0.10.2 | Server-side Supabase client in actions.ts |
| `@supabase/supabase-js` | ^2.104.1 | Storage SDK for signed URLs + uploads |
| Tailwind v4 + `@tailwindcss/postcss` | ^4 | All Phase 3 styling (no new CSS framework) |
| `@walkthrough/shared` | workspace | `coords.ts`, `Node`, `NoteBlock`, `MediaAsset`, `AudioRange` types |

### Browser APIs (no library — built-in)

| API | Phase 3 Use |
|-----|-------------|
| **Pointer Events API** (`pointerdown` / `pointermove` / `pointerup` / `setPointerCapture`) | Pin tap-to-place, pin drag, popup drag. Strictly preferred over MouseEvent for cross-input (mouse/touch/stylus) parity. Web-only Phase 3 still benefits because Pointer Events normalizes cancel/leave behavior. [VERIFIED: MDN Pointer Events] |
| **`<dialog>` element + `showModal()`** | Audio attach modal, smart-delete confirm dialog. Phase 2 already uses this pattern in `share-modal.tsx`. |
| **`localStorage`** | D-36/37/38 draft persistence. Synchronous JSON-keyed reads/writes; quota ~5MB per origin. |
| **MediaRecorder + `getUserMedia({audio:true})`** | Audio modal "Record now" path (D-27). Recording goes to a `Blob` → uploads via signed-URL pipeline. [VERIFIED: MDN MediaRecorder] |
| **`<input type="file" accept="image/*,video/*" multiple>`** | Add media (D-26). Native OS picker; multi-select. Same pattern as Phase 2's dropzone but for per-pin scope. |
| **`createPortal`** (`react-dom`) | Render popup/sidebar/drawer at document body so they escape the zoom-layer transform and the page-wrapper overflow clip. Floating UI's `<FloatingPortal>` wraps this. |
| **Custom Events** (`window.dispatchEvent(new CustomEvent("walkthrough.…"))`) | Cross-component save-broadcast. Phase 2 precedent in `inline-title.tsx:55`. |

### Alternatives Considered

| Instead of | Could Use | Tradeoff (and why we rejected) |
|------------|-----------|--------------------------------|
| `@floating-ui/react` | popper.js | Popper is deprecated; Floating UI is its successor. No reason to consider it. |
| `@floating-ui/react` | Hand-rolled positioning math | Auto-flip + shift + arrow + scroll-anchor + portal is ~200 lines of subtle geometry. Not worth re-deriving. POP-07 essentially names Floating UI. |
| TipTap | Lexical (Meta) | ~2× the bundle and the user already chose TipTap (D-41). |
| TipTap | Plain `<textarea>` + Markdown | NOTE-02 said "plain typing"; D-34 overrides for D-30 consistency. |
| TipTap | Hand-rolled `contenteditable` + custom toolbar | Underestimating ProseMirror's normalize step has burned every contenteditable-from-scratch project. Don't hand-roll. |
| `react-dnd` for pin drag | Pointer Events directly | `react-dnd` adds ~30 KB and is overkill for single-element drag. Pointer Events + `setPointerCapture` is ~30 LOC and gives us full control over `transform` updates synchronized with the open popup. |
| `framer-motion` for slide animation | Plain CSS `transition: transform 0.25s ease` | UI-SPEC declares `transition: transform 0.25s ease` verbatim. No new dep needed. |
| Server-rendered counter via Postgres `nextval` (sequence) | Server-side `select count + insert` in a transaction | Sequence requires a new `walkthroughs.next_node_number` column → schema migration → DO NOT CHANGE waiver. The transaction approach is locked-in default per UI-SPEC; safe under the project's single-user-at-a-time assumption. |
| `react-hook-form` for popup title | `useState` + `useTransition` | Phase 2's `inline-title.tsx` pattern is locked. No reason to introduce a form library for one input per popup. |
| `zustand` / `jotai` for popup state | Plain prop drilling + a single `useReducer` in `<PinLayer>` | The state surface is small (open popups Set, open sidebar pinId, drawer-open boolean, selected pinId, active drag id). One reducer in `<PinLayer>` is fine. |

**Version verification (run during Wave 0 of execution):**
```bash
npm view @tiptap/react version          # confirmed 3.22.4 on 2026-04-27
npm view @tiptap/starter-kit version     # confirmed 3.22.4
npm view @tiptap/extension-text-align version  # confirmed 3.22.4
npm view @tiptap/extension-placeholder version # confirmed 3.22.4
npm view @tiptap/pm version              # confirmed 3.22.4
npm view @floating-ui/react version      # confirmed 0.27.19
```

## Architecture Patterns

### System Architecture Diagram

```
┌─────────────────────────────────────────────────────────────────────────┐
│                          WalkthroughViewer (Phase 2 — locked)           │
│                                                                         │
│  ┌─ ViewerTopBar ──────────────────────────────────────────────────┐  │
│  │  title │ saved-indicator │ share │ ... (no new chrome)            │  │
│  └────────────────────────────────────────────────────────────────────┘  │
│                                                                         │
│  ┌─ FloorRail ──┐ ┌─ Canvas viewport (overflow:hidden, no scroll) ──┐  │
│  │ "Sheets" hdr │ │                                                  │  │
│  │ • Page 1     │ │  ┌─ Zoom Layer (transform: translate + scale) ─┐ │  │
│  │ • Page 2     │ │  │                                              │ │  │
│  │ • Image 1    │ │  │  ┌─ AssetCanvas (per floor) ────────────┐    │ │  │
│  │              │ │  │  │  ┌─ pageWrapper data-page-key="…" ──┐│    │ │  │
│  │              │ │  │  │  │  PDF page or image bitmap          ││    │ │  │
│  │              │ │  │  │  │                                    ││    │ │  │
│  │              │ │  │  │  │  ╔═════════════════════════════╗  ││    │ │  │
│  │              │ │  │  │  │  ║   PinLayer (NEW Phase 3)    ║  ││    │ │  │
│  │              │ │  │  │  │  ║   absolute, inset:0,        ║  ││    │ │  │
│  │              │ │  │  │  │  ║   pointer-events: auto      ║  ││    │ │  │
│  │              │ │  │  │  │  ║                             ║  ││    │ │  │
│  │              │ │  │  │  │  ║   • <Pin> at xPct/yPct      ║  ││    │ │  │
│  │              │ │  │  │  │  ║   • pin label below         ║  ││    │ │  │
│  │              │ │  │  │  │  ║   • pointerdown handlers    ║  ││    │ │  │
│  │              │ │  │  │  │  ╚═════════════════════════════╝  ││    │ │  │
│  │              │ │  │  │  └────────────────────────────────────┘│    │ │  │
│  │              │ │  │  └──────────────────────────────────────────┘    │ │  │
│  │              │ │  └────────────────────────────────────────────────┘ │  │
│  │              │ │                                                      │  │
│  │              │ │  ╔═══ ViewerToolbar (left) ═══╗                     │  │
│  │              │ │  ║ select│pan│node│notes│…   ║                     │  │
│  │              │ │  ╚═════════════════════════════╝                     │  │
│  │              │ │  ╔═══ ZoomControls (top-right) ═══╗                  │  │
│  │              │ │  ╚═════════════════════════════════╝                  │  │
│  └──────────────┘ └────────────────────────────────────────────────────┘  │
└─────────────────────────────────────────────────────────────────────────┘

           ┌──── PORTAL LAYER (z-index 40) — at document body ─────┐
           │                                                        │
           │   ╔═══ <Popup> (per-pin, multi-instance) ═════════╗   │
           │   ║   Anchored to pin via Floating UI virtual el  ║   │
           │   ║   ⟶ flip() + shift() + arrow() middleware     ║   │
           │   ║   header (drag handle) + body (3 buttons +     ║   │
           │   ║     conditional carousel/editor sections)      ║   │
           │   ╚════════════════════════════════════════════════╝   │
           │                                                        │
           │   ┌─── <HoverTooltip> (z=35; pin proxim) ──────────┐  │
           │   └────────────────────────────────────────────────┘  │
           └────────────────────────────────────────────────────────┘

           ┌──── SLIDE-IN PANELS (z-index 50) — at document body ───┐
           │                                                         │
           │   ╔═══ <PinSidebar> (per-pin; only one) ═════════════╗  │
           │   ║  width 380px, slides from right (translateX)     ║  │
           │   ╚═══════════════════════════════════════════════════╝  │
           │                       ── OR ──                          │
           │   ╔═══ <NotesDrawer> (walkthrough-wide; only one) ═══╗  │
           │   ║  width 360px, slides from right (translateX)     ║  │
           │   ║  MUTUALLY EXCLUSIVE WITH SIDEBAR (D-35)          ║  │
           │   ╚═══════════════════════════════════════════════════╝  │
           └─────────────────────────────────────────────────────────┘

           ┌──── NATIVE <dialog> MODALS (z-index 60) ────────────────┐
           │                                                         │
           │   <AudioAttachModal>  (showModal() — top of stack)      │
           │   <SmartDeleteConfirmDialog>  (showModal())             │
           └─────────────────────────────────────────────────────────┘

           ┌──── REACT STATE (in <PinLayer>) ────────────────────────┐
           │   • selectedPinId: string | null                        │
           │   • openPopupIds: Set<string>                            │
           │   • sidebarPinId: string | null                          │
           │   • drawerOpen: boolean                                  │
           │   • activeTool: ToolId  (lifted from WalkthroughViewer)  │
           │   • pendingMutations: Map<nodeId, OptimisticPatch>       │
           │   • drafts: read from localStorage on open               │
           └─────────────────────────────────────────────────────────┘
```

**Critical:** `<PinLayer>` mounts **inside** the zoom-layer transform so pins inherit the same scale and translate as the underlying page. Pin coordinates are computed once (per render) from `(xPct, yPct)` via `coords.fromCanonical(...)` against the page's natural rect — they do not need to read the zoom transform. Popups and tooltips, conversely, render in a portal *outside* the zoom layer so they stay at constant screen size; Floating UI's virtual element tracks the pin's screen-space position via `getBoundingClientRect()` updated each frame during drag.

### Recommended Project Structure

```
apps/web/src/components/viewer/
├─ pin-layer/                                   # NEW Phase 3 module
│  ├─ pin-layer.tsx                              # top-level <PinLayer floors nodes>
│  ├─ pin-overlay.tsx                            # per-page-wrapper absolute overlay
│  ├─ pin.tsx                                    # one pin (circle + label + glow halo)
│  ├─ pin-drag.ts                                # Pointer Events drag hook
│  ├─ pin-coords.ts                              # adapter: PageRect lookup + coords math
│  ├─ pin-state.ts                               # useReducer for popup/sidebar/drawer state
│  ├─ pin-hover-tooltip.tsx                      # 300ms-delay tooltip
│  ├─ popup.tsx                                  # per-pin popup w/ Floating UI
│  ├─ popup-header.tsx                           # title + ⤢ + ×  (drag handle)
│  ├─ popup-drag.ts                              # drag clamp logic (radius 200)
│  ├─ pin-sidebar.tsx                            # 380px slide-in
│  ├─ notes-drawer.tsx                           # 360px slide-in (mutex with sidebar)
│  ├─ tiptap-editor.tsx                          # shared TipTap component (compact|full)
│  ├─ tiptap-toolbar.tsx                         # TipTap toolbar (compact|full variants)
│  ├─ media-carousel.tsx                         # slide-deck for media items
│  ├─ audio-carousel.tsx                         # slide-deck for audio items
│  ├─ audio-attach-modal.tsx                     # 3-option modal (record / upload / link-master greyed)
│  ├─ audio-recorder.ts                          # MediaRecorder wrapper
│  ├─ smart-delete-dialog.tsx                    # confirm dialog
│  ├─ pin-layer-styles.ts                        # arbitrary-Tailwind class fragments
│  ├─ pin-draft-persistence.ts                   # localStorage helpers (key, read, write, clear)
│  ├─ pin-layer.test.ts                          # vitest contract tests (key formats, state machine, copy)
│  └─ index.ts                                   # barrel export
└─ ... (Phase 2 files unchanged except per D-11/D-40/D-46 sweeps)
```

Why split this way: matches the Phase 2 convention of `share-modal.tsx` + `share-modal-behavior.ts` + `share-modal-styles.ts` (pure-fn behavior + styles separated from component). Each file < ~300 lines is the unwritten Phase 2 norm. The `pin-layer/` subdirectory keeps the 17 new files from polluting the flat `viewer/` directory.

### Pattern 1: Pin coordinate round-trip (load-bearing)

**What:** Convert between pin tap-px on a transformed canvas and canonical `{pageIndex, xPct, yPct}` storage, using `coords.ts.toCanonical / fromCanonical` and the page wrapper's `data-page-key` for page identity + `getBoundingClientRect()` for the page's screen rect.

**When to use:** Every pin tap (px → canonical) + every pin render (canonical → px) + every drag-tick (px → canonical for the optimistic ID, then canonical → px for the visual).

**Example (Place a new pin on click):**
```typescript
// pin-coords.ts — Source: composed from coords.ts + Phase 2 lesson #6 (data-page-key)
import { toCanonical, fromCanonical, type PageRotation } from "@walkthrough/shared";

/**
 * Resolve which page wrapper sits under (clientX, clientY) and convert the
 * tap to canonical {pageIndex, xPct, yPct}. Returns null if no page is hit
 * (e.g., user clicked on the empty canvas gap between pages).
 */
export function tapToCanonical(
  clientX: number,
  clientY: number,
  zoomLayer: HTMLElement,  // walkthrough-viewer.tsx zoomLayerRef
): { floorId: string; pageIndex: number; xPct: number; yPct: number } | null {
  // Walk DOM upward from the elementFromPoint hit to find the nearest
  // [data-page-key] ancestor. Phase 2 places this attribute on every page
  // wrapper (PDF: pdf-renderer.tsx:530; image/HEIC: asset-canvas.tsx:95).
  const hit = document.elementFromPoint(clientX, clientY);
  const wrapper = hit?.closest<HTMLElement>("[data-page-key]");
  if (!wrapper) return null;

  const pageKey = wrapper.dataset.pageKey!;             // "${floorId}:${pageIndex}"
  const [floorId, pageIdxStr] = pageKey.split(":");
  const pageIndex = Number(pageIdxStr);

  // Page rect in screen pixels — the zoom transform is already applied to
  // the wrapper, so getBoundingClientRect() returns post-transform coords.
  const rect = wrapper.getBoundingClientRect();

  // Convert (clientX, clientY) → page-local px (0..rect.width, 0..rect.height).
  const localX = clientX - rect.left;
  const localY = clientY - rect.top;

  // We need the page's NATURAL rect to feed coords.ts, but rect.width is
  // post-transform. Divide by the actual scale = rect.width / naturalW.
  // For PDFs, the wrapper's `style.width = outerWidth` (pdf-renderer.tsx:542)
  // — naturalW is captured at PDF load time. For images, it's the bitmap's
  // intrinsic size. We can read the wrapper's clientWidth / clientHeight
  // BEFORE transform (which equals layout-time natural width).
  // Cleanest path: store rotation + naturalRect in a per-floor map keyed by
  // floorId, populated by the renderer's onPagesLoaded callback. Planner
  // task: pin-coords.ts manages this map; PdfRenderer must expose
  // page-natural-rects via a new callback (added to its onReady contract).
  const natural = getPageNaturalRect(floorId, pageIndex); // { width, height, rotation }
  if (!natural) return null;

  const scaleX = rect.width / natural.width;
  const scaleY = rect.height / natural.height;
  const naturalPxX = localX / scaleX;
  const naturalPxY = localY / scaleY;

  const coord = toCanonical({
    pageIndex,
    pxX: naturalPxX,
    pxY: naturalPxY,
    pageRect: { width: natural.width, height: natural.height },
    rotation: natural.rotation,
  });

  return { floorId, pageIndex: coord.pageIndex, xPct: coord.xPct, yPct: coord.yPct };
}
```

**Reverse (render a pin on a page):**
```typescript
export function pinScreenPosition(
  pin: { pageIndex: number; xPct: number; yPct: number },
  pageWrapper: HTMLElement,                 // queried by floorId+pageIndex
  rotation: PageRotation,
): { left: number; top: number } {
  const rect = pageWrapper.getBoundingClientRect();
  const natural = getPageNaturalRect(/* … */);
  // Convert canonical → natural-px → page-local px → CSS left/top within wrapper.
  const naturalPx = fromCanonical({
    coord: pin,
    pageRect: { width: natural.width, height: natural.height },
    rotation,
  });
  const scaleX = rect.width / natural.width;
  const scaleY = rect.height / natural.height;
  return {
    left: naturalPx.pxX * scaleX,
    top: naturalPx.pxY * scaleY,
  };
}
```

**The cleaner alternative:** since the `<PinLayer>` lives **inside** the zoom-layer transform (which already applies the zoom + pan), we can express pin position purely in **page-local %** without doing any transform math: just `style={{ left: \`${xPct*100}%\`, top: \`${yPct*100}%\` }}` on each `<Pin>` absolutely positioned inside a `position: relative` `<PinOverlay>` that exactly overlays the page wrapper. The browser does the rest. The above `tapToCanonical` is still needed for tap-to-place (clientX/Y → xPct/yPct) but the render side becomes `style.left = xPct*100 + '%'`. This is the recommended path because it sidesteps the zoom math entirely.

### Pattern 2: Floating UI popup anchored to a pin

**What:** Render the popup in a portal at document body. Anchor to the pin via Floating UI's virtual-element pattern so it follows pin drag without re-rendering the whole popup.

**When to use:** Per-pin popup, hover preview tooltip, audio-modal positioning if needed.

**Example:**
```typescript
// popup.tsx — Source: floating-ui.com/docs/usefloating + floating-ui.com/docs/autoupdate
"use client";
import { useFloating, autoUpdate, flip, shift, arrow, offset, FloatingPortal, FloatingArrow } from "@floating-ui/react";
import { useRef } from "react";

type Props = {
  pinElement: HTMLElement | null;     // the pin DOM node — Floating UI's reference
  open: boolean;
  onClose: () => void;
  children: React.ReactNode;
};

export function Popup({ pinElement, open, children }: Props) {
  const arrowRef = useRef<SVGSVGElement>(null);
  const { refs, floatingStyles, context } = useFloating({
    open,
    whileElementsMounted: autoUpdate,                // re-position on scroll/resize/drag
    placement: "right-start",
    middleware: [
      offset(12),                                    // 12px gap from pin
      flip({ padding: 16 }),                         // flip if popup would overflow
      shift({ padding: 16 }),                        // slide along axis to stay onscreen
      arrow({ element: arrowRef }),
    ],
    elements: {
      reference: pinElement,                         // the pin DOM node
    },
  });

  if (!open) return null;
  return (
    <FloatingPortal>
      <div
        ref={refs.setFloating}
        style={floatingStyles}
        className="z-40 w-[280px] rounded-xl bg-[var(--surface-card)] shadow-[0_10px_40px_rgba(0,0,0,0.4)]"
      >
        {children}
        <FloatingArrow ref={arrowRef} context={context} fill="var(--surface-card)" />
      </div>
    </FloatingPortal>
  );
}
```

When the pin drags, `autoUpdate` automatically re-runs `useFloating`'s middleware on every frame using IntersectionObserver + ResizeObserver + scroll listeners. No manual position recompute needed.

### Pattern 3: Pin drag with Pointer Events

**What:** Use `pointerdown` + `setPointerCapture` + `pointermove` + `pointerup` for pin drag. Apply optimistic transform locally; commit `updateNodeAction` on `pointerup`.

**When to use:** Pin drag (D-12), popup drag (D-22 with radius clamp).

**Example:**
```typescript
// pin-drag.ts — Source: MDN Pointer Events + Phase 2 use-pan-drag.ts pattern
"use client";
import { useEffect, type RefObject } from "react";

type DragHandlers = {
  onDragStart: (pinId: string) => void;
  onDragMove: (pinId: string, dx: number, dy: number) => void;
  onDragEnd: (pinId: string, finalDx: number, finalDy: number) => Promise<void>;
};

export function usePinDrag(
  pinRef: RefObject<HTMLElement | null>,
  pinId: string,
  enabled: boolean,
  handlers: DragHandlers,
): void {
  useEffect(() => {
    if (!enabled) return;
    const el = pinRef.current;
    if (!el) return;

    let dragging = false;
    let startX = 0;
    let startY = 0;
    let lastDx = 0;
    let lastDy = 0;
    let pointerId: number | null = null;

    function onDown(e: PointerEvent) {
      // Left-button only (button === 0 for primary; isPrimary === true for first contact)
      if (e.button !== 0 || !e.isPrimary) return;
      e.stopPropagation();      // critical: prevents canvas pan from triggering
      pointerId = e.pointerId;
      el.setPointerCapture(pointerId);
      dragging = false;          // not yet — wait for move beyond threshold
      startX = e.clientX;
      startY = e.clientY;
      lastDx = 0;
      lastDy = 0;
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
      window.addEventListener("pointercancel", onUp);
    }

    function onMove(e: PointerEvent) {
      if (e.pointerId !== pointerId) return;
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      const dist2 = dx * dx + dy * dy;
      if (!dragging && dist2 > 9 /* 3px threshold to avoid mistaking a click as drag */) {
        dragging = true;
        handlers.onDragStart(pinId);
      }
      if (dragging) {
        lastDx = dx;
        lastDy = dy;
        handlers.onDragMove(pinId, dx, dy);
      }
    }

    function onUp(e: PointerEvent) {
      if (e.pointerId !== pointerId) return;
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      if (pointerId !== null) el.releasePointerCapture(pointerId);
      pointerId = null;
      if (dragging) {
        handlers.onDragEnd(pinId, lastDx, lastDy);
      }
      dragging = false;
    }

    el.addEventListener("pointerdown", onDown);
    return () => {
      el.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
  }, [pinRef, pinId, enabled, handlers]);
}
```

Key details:
- `setPointerCapture` ensures `pointermove` keeps firing even when the cursor leaves the pin element — critical for fast drags.
- `e.stopPropagation()` on `pointerdown` prevents `usePanDrag` (Phase 2 hook on the viewport) from also firing — the Phase 2 hook already skips `closest("button, input, ...")` but pin doesn't match those selectors. Adding `data-no-pan` to the pin element is an alternative belt-and-suspenders.
- 3px move threshold debounces the click-vs-drag confusion.

### Pattern 4: Single-click vs double-click resolver (D-01)

**What:** A pin needs to handle BOTH single-click (select) and double-click (open popup). Browsers fire `click` then a delayed `dblclick`. Naive code opens the popup AND selects on every double-click. Resolution: defer the single-click action by ~250ms with a `setTimeout`; cancel it if `dblclick` fires within that window.

**Example:**
```typescript
// pin.tsx — Pattern adapted from common single/double click resolvers in the React community.
const clickTimerRef = useRef<NodeJS.Timeout | null>(null);

function onClick() {
  // Schedule the single-click action; if dblclick fires it'll cancel.
  if (clickTimerRef.current) clearTimeout(clickTimerRef.current);
  clickTimerRef.current = setTimeout(() => {
    handleSelect(pinId);                  // D-01 single-click = select
    clickTimerRef.current = null;
  }, 250);                                // browser dblclick window ≈ 200–300ms
}

function onDoubleClick() {
  if (clickTimerRef.current) {
    clearTimeout(clickTimerRef.current);  // cancel pending single-click
    clickTimerRef.current = null;
  }
  handleOpenPopup(pinId, { multi: shiftHeld });  // D-01 double-click = open
}
```

Note: this introduces 250ms latency on every single-click. Acceptable for "select" because selection-glow is a quiet feedback. If the planner wants instantaneous select + skip-redundant-double-click, an alternative is "select on first click; open on click-while-already-selected" — but that contradicts D-02 (single-click on open-popup pin = toggle close). The 250ms timer is the right answer; document it.

### Pattern 5: TipTap `useEditor` with SSR safeguard

**What:** Mandatory `immediatelyRender: false` to dodge React 19 + Next 16 SSR hydration mismatch. Single editor wrapper component reused in popup (compact toolbar) and sidebar/drawer (full toolbar).

**Example:**
```typescript
// tiptap-editor.tsx — Source: TipTap Next.js install guide
"use client";
import { useEditor, EditorContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import TextAlign from "@tiptap/extension-text-align";
import Placeholder from "@tiptap/extension-placeholder";
import { useEffect } from "react";
import { TipTapToolbar } from "./tiptap-toolbar";

type Props = {
  content: string | null;                  // TipTap JSON string from notes.text
  placeholder: string;
  density: "compact" | "full";
  onChange: (json: string) => void;        // debounced upstream — fires on every editor update
  onFocus?: () => void;
};

export function TipTapEditor({ content, placeholder, density, onChange, onFocus }: Props) {
  const editor = useEditor({
    extensions: [
      StarterKit,                          // Bold, Italic, BulletList, OrderedList, Undo/Redo, etc.
      TextAlign.configure({ types: ["heading", "paragraph"] }),
      Placeholder.configure({ placeholder }),
    ],
    content: content ? JSON.parse(content) : "",
    immediatelyRender: false,              // CRITICAL: dodge SSR hydration mismatch
    onUpdate({ editor }) {
      onChange(JSON.stringify(editor.getJSON()));
    },
    onFocus: () => onFocus?.(),
    editorProps: {
      attributes: {
        class: "prose-sm focus:outline-none min-h-[80px]",   // compact; sidebar/drawer overrides via class prop
      },
    },
  });

  // Keep editor in sync if `content` prop changes externally (e.g. the same node's
  // notes were edited from the OTHER view — popup + sidebar both edit the same data per D-31).
  useEffect(() => {
    if (!editor) return;
    const incoming = content ? JSON.parse(content) : "";
    const current = JSON.stringify(editor.getJSON());
    if (current !== JSON.stringify(incoming)) {
      editor.commands.setContent(incoming);
    }
  }, [editor, content]);

  if (!editor) return null;     // editor is null until immediatelyRender side-effect mounts client-side

  return (
    <div>
      <TipTapToolbar editor={editor} density={density} />
      <EditorContent editor={editor} />
    </div>
  );
}
```

**Storage format decision:** UI-SPEC locked TipTap JSON. Stored in `notes.text` as a stringified JSON blob (the column is `text` per the migration on line 150). On read in `walkthroughs.ts`, return the raw string and let `<TipTapEditor>` `JSON.parse` it.

### Pattern 6: Optimistic UI for pin drag + auto-save

**What:** Render the move locally on each `pointermove` event; fire `updateNodeAction` once on `pointerup`. If the server rejects, snap back. Use React 19's `useOptimistic` for the title/notes auto-save feedback.

**Example (drag commit):**
```typescript
// pin-state.ts — Server Action commit on pointerup
const handleDragEnd = useCallback(async (pinId: string, dx: number, dy: number) => {
  const pin = nodes.find((n) => n.id === pinId)!;
  const wrapper = document.querySelector<HTMLElement>(`[data-page-key="${pin.floorId}:${pin.pageIndex}"]`)!;
  // Convert pin's current screen position (with dx/dy applied) → canonical
  const newCoord = tapToCanonical(
    pin.screenLeft + dx, pin.screenTop + dy, zoomLayerRef.current!,
  );
  if (!newCoord) return;                          // off-page; let optimistic snap-back happen
  const result = await updateNodeAction({ nodeId: pinId, ...newCoord });
  if (!result.ok) {
    // Snap back via state revert + indicator banner — Phase 2 pattern.
    setLocalNodes((prev) => prev.map((n) => n.id === pinId ? { ...n, /* revert */ } : n));
  }
}, [/* ... */]);
```

### Pattern 7: localStorage draft persistence

**What:** Per-field key `walkthrough:{walkthroughId}:node:{nodeId}:{field}` (D-36) and `walkthrough:{walkthroughId}:notes` for the drawer. Read on popup/sidebar/drawer open; clear on `Server Action ok: true`.

**Example:**
```typescript
// pin-draft-persistence.ts
type FieldKey = "title" | "notes";

export const draftKey = {
  node: (walkthroughId: string, nodeId: string, field: FieldKey) =>
    `walkthrough:${walkthroughId}:node:${nodeId}:${field}`,
  drawer: (walkthroughId: string) =>
    `walkthrough:${walkthroughId}:notes`,
};

export function readDraft(key: string): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(key);
}

export function writeDraft(key: string, value: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, value);
  } catch (e) {
    // Quota exceeded — silent log; user typing should never throw.
    if (process.env.NODE_ENV !== "production") {
      console.warn("[draft-persistence] localStorage write failed", e);
    }
  }
}

export function clearDraft(key: string): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(key);
}
```

Wire into the popup title editor:
```typescript
const titleKey = draftKey.node(walkthroughId, nodeId, "title");
useEffect(() => {
  const draft = readDraft(titleKey);
  if (draft && draft !== currentTitle) {
    setTitle(draft);
    setShowDraftIndicator(true);
    setTimeout(() => setShowDraftIndicator(false), 3000);
  }
}, [titleKey]);

function handleTitleChange(value: string) {
  setTitle(value);
  writeDraft(titleKey, value);
  debouncedSave(value);
}

async function commit() {
  const result = await updateNodeAction({ nodeId, title });
  if (result.ok) clearDraft(titleKey);
}
```

### Pattern 8: Native `<dialog>` modal (audio + confirm)

**What:** Reuse the Phase 2 `share-modal.tsx` pattern — `useRef<HTMLDialogElement>`, `dialog.showModal()` on open, `dialog.close()` on close, `onClose` handler, click-outside detection via `isClickOutsideDialog` (already in `share-modal-behavior.ts`).

**When:** Audio attach modal + smart-delete confirm dialog.

**Example:** See `share-modal.tsx` lines 22–135 for the canonical pattern. Confirm dialog adds `onCancel: e.preventDefault()` and disables backdrop-click to ensure destructive confirmation requires explicit action (UI-SPEC).

### Pattern 9: Cross-component save broadcast (CustomEvent)

**What:** When a Server Action returns `ok: true`, dispatch `walkthrough.saved` (or per-mutation events like `walkthrough.node.saved`). The top-bar `saved-indicator.tsx` listens; the tab pill listens for renames. No prop drilling.

**Example:** See `inline-title.tsx:55` for the precedent (`new CustomEvent("walkthrough.renamed", { detail: { walkthroughId, name } })`). Phase 3 adds:
- `walkthrough.node.created` { walkthroughId, nodeId }
- `walkthrough.node.updated` { walkthroughId, nodeId, fields }
- `walkthrough.node.deleted` { walkthroughId, nodeId }
- `walkthrough.notes.saved` { walkthroughId, scope: "node" | "walkthrough", id }

The `saved-indicator.tsx` already exposes `savedAt: number | null`; Phase 3 can either pass new savedAt down through `walkthrough-viewer.tsx` props (current pattern) or extend the indicator to listen for the broadcast events directly.

### Anti-Patterns to Avoid

- **Pin overlay outside the zoom layer.** Tempting because portals look "cleaner", but you'd then have to read the zoom-layer's transform every frame and replicate it manually on the overlay. The zoom layer is locked — we can't change it. Mount the overlay INSIDE the zoom layer per Pattern 1.
- **Reading the zoom transform to compute pin position.** The zoom-layer transform is the single source of truth for visible scale; pins must NOT read it. Use percent-of-page-natural for rendering, and `getBoundingClientRect()` (which already includes the transform) for tap-to-canonical math.
- **Hand-rolled `contenteditable`** for notes. Every project that tried this regretted it within 6 months — list normalization, paste handling, undo/redo, IME input. TipTap solves all of this.
- **Single useState per popup.** Don't model "popup A is open" as a boolean inside the popup component — it makes empty-canvas-click-closes-all-popups (D-23) and shift+double-click-multi-popup (D-16) complicated. State lives in `<PinLayer>` via `useReducer`.
- **Server-side pin counter via `select count`** without a transaction or unique constraint. Two concurrent placements race. The UI-SPEC default is locked at "select count + insert in a transaction". Confirm Supabase Postgres has `serializable` isolation available (default is `read committed`); if not, the planner should consider a unique partial index `(walkthrough_id, title)` plus retry-on-conflict.
- **Calling `redirect()` mid-Server-Action**. Phase 2 hit CONC-01 from this. New Server Actions must return `{ ok: true | false, ... }` discriminated unions and let the client handle navigation/feedback.
- **Auto-save spam**. Without debouncing, every keystroke fires a Server Action. UI-SPEC sets 750ms; honor that.
- **Re-rendering the popup on every drag tick**. Floating UI's `autoUpdate` re-positions via `style.transform` only — no React re-render of the popup tree. Don't re-set state on every pointermove inside the popup component itself.
- **Unbounded localStorage growth**. Drafts must be cleared on save; periodically (or on viewer mount) sweep stale keys for nodes that no longer exist (low priority — quota is 5MB; Phase 3 likely won't hit it).
- **TipTap `useEditor` without `immediatelyRender: false`**. SSR + React 19 = hydration mismatch error. ALWAYS set this option.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Popup auto-flip / shift / arrow / portal | Custom positioning math | `@floating-ui/react` | Edge cases: scroll containers, overflow:hidden ancestors, transformed parents, RTL, multi-step flip recursion, viewport resize. ~200 LOC of subtle geometry. |
| Rich-text editing | Custom contenteditable + own toolbar | `@tiptap/react` + `@tiptap/starter-kit` | List normalization, paste handling, undo/redo, IME, bold-but-not-list overlap, list-item splitting, Markdown round-trip. Months of work. |
| Pin tap → canonical coords | Custom px math | `coords.ts.toCanonical/fromCanonical` (already locked) | Phase 1's whole point is shared math between web + mobile. Don't re-derive. |
| Click-outside detection on `<dialog>` | Custom `mousedown` listener | `share-modal-behavior.ts.isClickOutsideDialog` (already in repo) | Phase 2's locked pattern; vitest tests already cover it. |
| Pin-drag pointer event normalization | Mouse + touch event branching | Pointer Events API + `setPointerCapture` | Web standard since ~2017; Pointer Events normalize across mouse/touch/stylus and handle capture cleanly. |
| Slide-deck carousel | Custom swipe + snap math | Plain CSS + index state — for THIS use-case (chevron-only, no swipe per UI-SPEC default) | The UI-SPEC defaults the carousel to chevrons-only (no swipe). Don't pull in `embla-carousel` / `keen-slider` for this scope; ~50 LOC suffices. |
| Audio recording | Custom WebRTC pipeline | `MediaRecorder` + `getUserMedia({audio:true})` | Web standard. `MediaRecorder.isTypeSupported()` for codec detection; default codecs (Chrome: webm/opus, Safari: mp4/aac) are sufficient. |
| HTML file picker | Custom drag-drop | `<input type="file" accept="image/*,video/*" multiple>` | OS-native picker is what D-26 specifies. The Phase 2 `dropzone.tsx` exists for the home-tab walkthrough-create flow; per-pin Add media is simpler and uses the bare `<input>` directly. |
| Auto-save indicator | Custom "saved Xm ago" timer | `saved-indicator.tsx` (already in repo) | Phase 2 pattern; reuse via the `walkthrough.saved`-style CustomEvent broadcast. |
| Modal / dialog scaffolding | Custom backdrop + focus trap | Native `<dialog>` + `showModal()` | Browser-native focus trap, ESC handling, top-of-stack rendering. Phase 2's `share-modal.tsx` already proves this works. |
| Single-popup vs multi-popup state | Custom mode flag | Simple `Set<pinId>` in a reducer | Set semantics: `add(id)` / `delete(id)` / `has(id)` are exactly what the state machine needs. |

**Key insight:** Phase 3 introduces TipTap and Floating UI — and only those two — because every other surface either has a Phase 2 precedent or is a thin wrapper around a Web Standard API. Resist scope creep on dependencies.

## Runtime State Inventory

| Category | Items Found | Action Required |
|----------|-------------|------------------|
| **Stored data** | `nodes` table currently has `x` / `y` columns (numeric(12,4)) — NOT yet `page_index` / `x_pct` / `y_pct`. Phase 1 D-01 swapped the SHARED TS type but explicitly deferred DB migration. Phase 2's `walkthroughs.ts:175` selects `id, floor_id, title, x, y, updated_at`. The DO NOT CHANGE list says `supabase/migrations/` is locked unless waived. **CONC-04 (Phase 6) is supposed to backfill `x = 50, y = 50` placeholders to zero.** | **PLANNER MUST DECIDE:** (a) extend Phase 3 with a coord-shape migration (`alter table nodes add column page_index integer not null default 0, add column x_pct numeric(7,4) ..., add column y_pct numeric(7,4) ...; ` then backfill x→x_pct, y→y_pct since legacy x/y were already 0..1 fractions per Phase 1's intent — confirm with user) — requires a DO NOT CHANGE waiver, OR (b) wrap legacy x/y at the data-layer boundary in `walkthroughs.ts` (read x→xPct, y→yPct; insert xPct→x, yPct→y; defer real schema migration to Phase 6). Path (b) is the lower-risk default given the locked DO NOT CHANGE list, but it leaves `pageIndex` always 0 (single-page-per-floor stays correct; multi-page PDF pins map to page 0 only). **D-05 walkthrough-wide numbering and per-page pin counts BOTH need `page_index` to work right.** This is the single most consequential planning decision in Phase 3. |
| **Stored data** | `notes` table has `text text` column — perfect for TipTap JSON. RLS policies in place. `node_id` and `floor_id` and `walkthrough_id` columns exist. ✓ | None — no schema change needed for notes. Per-pin notes: `node_id` set, `floor_id` null. Walkthrough-wide: `node_id` null, `floor_id` null. (D-32 / D-33). |
| **Stored data** | `media_assets` table has `node_id`, `kind` ("photo"|"video"), `storage_path`, `walkthrough_id`. ✓ | None — Phase 3's Add media flow inserts a row with `node_id` set. |
| **Stored data** | `audio_recordings` + `audio_ranges` tables exist with `node_id`-foreign-key on ranges. The unique partial index `audio_recordings_one_master_per_walkthrough_idx` (line 323) means **only one master recording per walkthrough**. For Phase 3's "record live" or "upload mp3" Add audio flow — these are NOT master recordings; they need a different storage location. **PLANNER MUST DECIDE:** create a new `node_audio` table for per-pin audio recordings, OR extend `media_assets` with an `audio` kind, OR re-use `audio_recordings` with a `node_id` column added. The cleanest path is to extend `media_assets.kind` literal union to include `audio` (one schema change but fits the existing per-node model). | Either schema waiver for a new `audio_kind` literal value OR a planner-led decision to map per-pin audio to a non-master `audio_recordings` shape (which conflicts with the partial index). Surface to user. |
| **Live service config** | None — Supabase config is in `supabase/config.toml` (no per-walkthrough live state on services). | None — verified by repo grep. |
| **OS-registered state** | None — pure web app, no scheduled tasks or registered services. | None. |
| **Secrets / env vars** | `NEXT_PUBLIC_APP_URL` (used by `generateReadOnlyShareLinkAction`); Supabase keys in `.env.local`. Phase 3 adds NO new env vars (uploads use existing signed-URL pipeline). | None. |
| **Build artifacts / installed packages** | `apps/web/node_modules/` will gain TipTap + Floating UI after `npm install`. The pre-existing `pdf-worker` postinstall script (Phase 2) keeps working. | Run `npm install` after `package.json` changes. |
| **localStorage** (Phase 2 pre-existing keys) | Phase 2 introduced `tab-state` keys for the tab-shell + restore prompt. Phase 3 adds: `walkthrough:{wId}:node:{nId}:title`, `walkthrough:{wId}:node:{nId}:notes`, `walkthrough:{wId}:notes` (drawer). | None — additive only. |

**Nothing found in OS-registered state / live service config / new env vars** — verified by grep across the repo.

## Common Pitfalls

### Pitfall 1: SSR hydration mismatch with TipTap
**What goes wrong:** TipTap renders the editor immediately on first render, including server-side. Server output ≠ client output → React 19 hydration error.
**Why it happens:** `useEditor()` defaults `immediatelyRender: true`.
**How to avoid:** Pass `immediatelyRender: false` to every `useEditor()` call. Encode in the `<TipTapEditor>` wrapper so contributors can't forget.
**Warning signs:** Console error "Hydration failed because the server rendered HTML didn't match the client." in the browser dev console on every page load that mounts a TipTap editor.

### Pitfall 2: Pins fall behind the page during fast zoom or pan
**What goes wrong:** Pin overlay reads position from the zoom-layer transform on a `requestAnimationFrame` callback that lags one frame behind the actual transform.
**Why it happens:** Reading `transform` and applying to a separate overlay layer = always one frame stale.
**How to avoid:** Mount `<PinLayer>` INSIDE the zoom-layer transform so pins inherit the transform automatically. Position pins as `left: ${xPct*100}%, top: ${yPct*100}%` inside a `position: relative` overlay that exactly overlays the page wrapper. The zoom layer applies one transform; pins go with it.
**Warning signs:** During fast wheel-zoom, pins visually trail the page by 1–2 frames.

### Pitfall 3: Pin click triggers canvas pan
**What goes wrong:** User clicks a pin to select; canvas pan starts because the `usePanDrag` mousedown handler fires.
**Why it happens:** Pointer event bubbles up to the viewport; `usePanDrag` only skips on `closest("button, input, ...")` — pin is none of those.
**How to avoid:** TWO defenses: (a) `e.stopPropagation()` in the pin's `pointerdown` handler. (b) Add `data-no-pan` attribute to the pin element. (c) Set `enabled={activeTool !== "place-node" && activeTool !== "eraser"}` on the existing `usePanDrag` so pan-drag doesn't fight place-node clicks (D-45). Defenses (a) and (b) cover the select / pan-tool cases where pan IS enabled but the user is clicking a pin not the canvas.
**Warning signs:** Selecting a pin scrolls the canvas slightly. User reports "the canvas slides when I tap pins."

### Pitfall 4: Single-click immediately closes a just-opened popup
**What goes wrong:** Double-click opens a popup. The click that "wins" the resolver is the second click — which is on the pin while a popup is open. D-02 says single-click on an open-popup pin closes the popup. The single-click-resolver setTimeout fires AFTER the dblclick handler and closes what we just opened.
**Why it happens:** The 250ms resolver doesn't know `dblclick` happened until the timer expires.
**How to avoid:** When `dblclick` fires, clearTimeout the pending single-click AND set a brief flag (`justDoubleClicked = true`) that suppresses the next single-click action. Reset the flag on the next render or after 300ms. Alternatively, use a state machine: track "click count for this pinId in the last 300ms"; act once on count=1 (after timeout) or count=2 (immediately).
**Warning signs:** Double-clicking a pin briefly opens then closes the popup.

### Pitfall 5: Floating UI virtual element doesn't update during pin drag
**What goes wrong:** The popup is anchored to the pin via `getBoundingClientRect()` of the pin DOM node. During drag we set `transform: translate(dx, dy)` on the pin to move it. `getBoundingClientRect()` does include transform, so it should be correct — but Floating UI's `autoUpdate` only listens to scroll/resize/IO events, not arbitrary transform changes.
**Why it happens:** No `MutationObserver` watches `style.transform`.
**How to avoid:** Pass an explicit `update()` call from the drag's `pointermove` callback. Or use Floating UI's `useFloating().update()` returned function and call it on each drag tick. The cost is one Floating UI middleware run per frame, which is well under 1ms.
**Warning signs:** During pin drag, the popup stays put while the pin moves.

### Pitfall 6: localStorage quota exceeded silently
**What goes wrong:** User opens 50 pins, types a paragraph in each, accidentally closes them all without saving. Drafts pile up. Past 5MB, `setItem` throws, and Chrome may also evict the entire origin's storage.
**Why it happens:** Phase 3 writes one draft per node-field; never sweeps abandoned drafts.
**How to avoid:** Wrap `setItem` in try/catch (already in the pattern). On `<PinLayer>` mount, sweep keys matching `walkthrough:{wId}:node:*` for nodes that no longer exist in `nodes`. Keep TipTap drafts under 100KB by serializing only the active document's JSON.
**Warning signs:** "QuotaExceededError" in the console; popup re-open shows old drafts that don't clear after save.

### Pitfall 7: Multi-popup memory leak
**What goes wrong:** Each open popup creates a Floating UI `autoUpdate` that attaches global scroll/resize listeners. Open 50 popups (shift+double-click stress test); 50 listeners. On unmount, `useEffect` cleanup runs — but if the popup component re-renders without cleanup (because parent state changed), listeners accumulate.
**Why it happens:** Default — easy to forget cleanup.
**How to avoid:** Floating UI's `useFloating({ whileElementsMounted: autoUpdate })` automatically cleans up when the floating element unmounts. We just need to ensure popups are KEYED by `pinId` and rendered in a `Set` map; React's reconciliation will mount/unmount cleanly.
**Warning signs:** Browser dev tools profiler shows growing listener count; scroll/zoom feels laggy after stress-testing.

### Pitfall 8: Drag handle on popup header conflicts with title input click
**What goes wrong:** UI-SPEC says popup header has `cursor: move` (drag handle) AND contains the editable title `<input>`. Clicking the input starts a drag. Selecting text inside the input fights the drag.
**Why it happens:** Pointerdown on input bubbles to header.
**How to avoid:** UI-SPEC already specifies the pattern: "mousedown on `<input>` / `.icon-btn` / `.close` aborts drag". Implement: in popup-drag.ts, check `e.target.closest("input, button")` and return early if matched (mirror Phase 2's `usePanDrag`'s skip-on-interactive logic).
**Warning signs:** Clicking the title input drags the popup; selecting text doesn't work.

### Pitfall 9: Empty-canvas click closes popup but ALSO triggers pin-place when place-node is active
**What goes wrong:** D-23 says empty-canvas click closes all popups. But D-03 says clicking empty page area in place-node mode places a new pin on `mouseup`. The two collide: click empty canvas while a popup is open AND place-node is active → did the user mean "close popups" or "place a pin"?
**Why it happens:** Two overlapping behaviors share the same click event.
**How to avoid:** Resolve in priority: (1) If any popup is open AND the click misses every pin, close the popups, but ALSO place a new pin if place-node is active. So both happen — that's actually correct UX (ROADMAP success criterion #1). The only edge case is "the place-node click happens to land near an open popup but on empty page area" — closes the old popup AND opens a new one for the new pin. Acceptable. Document this clearly in the plan.
**Warning signs:** User reports "my popup didn't close when I dropped a new pin" or vice versa.

### Pitfall 10: TipTap content sync between popup and sidebar
**What goes wrong:** D-31 says popup and sidebar both edit the same per-pin notes. User opens popup, types "AAA", expands to sidebar — sidebar shows the OLD content from the server, not "AAA".
**Why it happens:** Each TipTap editor instance has its own internal state; switching surfaces creates a new editor.
**How to avoid:** Hoist the notes content state to `<PinLayer>` (or a context). When the user types in popup, propagate the JSON up; when sidebar mounts, it reads the hoisted state, not the props. The `useEffect` in `<TipTapEditor>` (Pattern 5) syncs `editor.commands.setContent` when `content` prop changes externally.
**Warning signs:** "I typed in the popup, expanded, and my edits disappeared."

### Pitfall 11: Race in walkthrough-wide pin counter (D-05)
**What goes wrong:** Two clients (or one client with two open tabs) place a pin within the same millisecond. Both run `select count(*) from nodes where walkthrough_id = X` → both get N → both insert title="Node N+1". Two pins now share the same auto-name.
**Why it happens:** No atomic counter; `select count` + `insert` is two separate statements.
**How to avoid:** Wrap in a transaction with `serializable` isolation, OR use a unique partial index `(walkthrough_id, title)` and retry on conflict, OR add a `walkthroughs.next_node_number` integer column updated via `update walkthroughs set next_node_number = next_node_number + 1 where id = X returning next_node_number` (atomic; gives the new N). The third path requires schema waiver but is bullet-proof. PROJECT.md notes the milestone is single-user-at-a-time so the race window is tiny but not zero (one user with two tabs).
**Warning signs:** Two pins named "Node 5" appear after rapid placement.

## Code Examples

### Common Operation 1: Tap-to-place pin (Server Action commit)

```typescript
// pin-overlay.tsx
"use client";
import { tapToCanonical } from "./pin-coords";
import { createNodeAction } from "@/app/actions";
import { useTransition } from "react";

function PinOverlay({ floorId, walkthroughId, activeTool, zoomLayer }: Props) {
  const [pending, startTransition] = useTransition();

  function onPointerUp(e: React.PointerEvent<HTMLDivElement>) {
    if (activeTool !== "place-node") return;
    if (e.button !== 0) return;
    // Skip clicks landing on existing pins (D-07: open existing pin's popup instead).
    const pinHit = (e.target as Element).closest("[data-pin-id]");
    if (pinHit) {
      const pinId = pinHit.getAttribute("data-pin-id")!;
      // Open this pin's popup (delegate to <PinLayer> reducer)
      handleDoubleClickOnExistingPin(pinId);
      return;
    }
    const coord = tapToCanonical(e.clientX, e.clientY, zoomLayer);
    if (!coord) return;
    startTransition(async () => {
      const result = await createNodeAction({
        walkthroughId,
        floorId: coord.floorId,
        pageIndex: coord.pageIndex,
        xPct: coord.xPct,
        yPct: coord.yPct,
      });
      if (result.ok) {
        // D-04: auto-open the new pin's popup with title focused
        dispatch({ type: "PIN_CREATED_OPEN_POPUP", nodeId: result.node.id });
      }
    });
  }

  return (
    <div
      data-testid="pin-overlay"
      onPointerUp={onPointerUp}
      style={{ position: "absolute", inset: 0, /* see Pattern 1 */ }}
    >
      {/* per-pin children */}
    </div>
  );
}
```

### Common Operation 2: New Server Action `createNodeAction` (D-47)

```typescript
// apps/web/src/app/actions.ts (additions)
"use server";
import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/utils/supabase/server";

export type CreateNodeInput = {
  walkthroughId: string;
  floorId: string;
  pageIndex: number;            // (or x/y compatibility — see D-44 / Runtime State Inventory)
  xPct: number;
  yPct: number;
};
export type CreateNodeResult =
  | { ok: true; node: { id: string; title: string; pageIndex: number; xPct: number; yPct: number } }
  | { ok: false; reason: string };

export async function createNodeAction(input: CreateNodeInput): Promise<CreateNodeResult> {
  const user = await requireUser();
  const supabase = await createClient();

  // D-05 walkthrough-wide pin counter (locked default: select count + insert in transaction).
  // NB: Supabase's JS client does NOT support transactions natively. Two paths:
  // (a) Use an RPC stored procedure that does count + insert atomically.
  // (b) Use the `walkthroughs.next_node_number` column path (requires migration waiver).
  // For Phase 3 default we recommend (a) — define a Postgres function `create_node_with_auto_name`
  // that runs in one round-trip and is implicitly transactional.

  const { data, error } = await supabase
    .rpc("create_node_with_auto_name", {
      p_walkthrough_id: input.walkthroughId,
      p_floor_id: input.floorId,
      p_owner_id: user.id,
      p_client_id: randomUUID(),
      // Until coord-shape migration: write x_pct/y_pct directly OR write to legacy x/y.
      // See Runtime State Inventory — planner picks.
      p_x_pct: input.xPct,
      p_y_pct: input.yPct,
      p_page_index: input.pageIndex,
    });

  if (error || !data) {
    return { ok: false, reason: error?.message ?? "Create failed" };
  }

  revalidatePath(`/walkthroughs/${input.walkthroughId}`);
  return { ok: true, node: data };
}
```

If the planner picks the data-layer-wrap path (no migration), the RPC reads/writes legacy `x` / `y`; the action returns `{ pageIndex: 0, xPct: x, yPct: y }`. That works for single-page floors only.

### Common Operation 3: Audio MediaRecorder

```typescript
// audio-recorder.ts — Source: MDN MediaRecorder
"use client";
export async function startAudioRecording(): Promise<{
  stop: () => Promise<Blob>;
  cancel: () => void;
  getElapsedMs: () => number;
}> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const mimeType = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
    ? "audio/webm;codecs=opus"
    : MediaRecorder.isTypeSupported("audio/mp4")
      ? "audio/mp4"
      : ""; // browser default
  const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
  const chunks: Blob[] = [];
  recorder.addEventListener("dataavailable", (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  });

  const startedAt = performance.now();
  const stoppedPromise = new Promise<Blob>((resolve) => {
    recorder.addEventListener("stop", () => {
      stream.getTracks().forEach((t) => t.stop());
      resolve(new Blob(chunks, { type: recorder.mimeType }));
    });
  });

  recorder.start(1000);   // emit a chunk every 1s for incremental upload (future)

  return {
    stop: async () => {
      if (recorder.state !== "inactive") recorder.stop();
      return stoppedPromise;
    },
    cancel: () => {
      if (recorder.state !== "inactive") recorder.stop();
      stream.getTracks().forEach((t) => t.stop());
    },
    getElapsedMs: () => performance.now() - startedAt,
  };
}
```

Permission failures (`NotAllowedError`, `NotFoundError`) bubble up as exceptions for the modal to catch and surface UI-SPEC copy: "Microphone access blocked. Allow it in your browser settings to record here."

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| popper.js for positioning | `@floating-ui/react` | 2022 (Popper deprecated) | All new React popup work uses Floating UI; no reason to consider Popper. |
| MouseEvent for drag | Pointer Events API + `setPointerCapture` | 2017+ standard, 2023+ universal | Single code path for mouse + touch + stylus. |
| `react-dnd` for simple drag | Pointer Events directly | n/a | `react-dnd` is overkill for single-element pin drag. |
| Draft.js | TipTap / Lexical | 2022+ (Draft.js abandoned) | TipTap and Lexical are the two live options; we pick TipTap (D-41). |
| Storing rich text as HTML | Storing rich text as JSON (TipTap recommendation) | TipTap docs explicitly recommend JSON now | More flexible, easier to migrate, structurally typed. UI-SPEC locked at JSON. |
| `localStorage` polled for cross-tab updates | `BroadcastChannel` API for cross-tab | 2023+ | Phase 3 doesn't need cross-tab right now; if a future requirement adds it, switch then. |
| Uncontrolled `<input>` for inline edit | Controlled `<input>` + Server Action via `useTransition` | Phase 2 pattern | Already locked. |

**Deprecated / outdated:**
- popper.js — successor is Floating UI.
- `MouseEvent` for new drag interactions — use Pointer Events.
- `react-dnd` for trivial single-element drag — overkill.
- TipTap v2 — Phase 3 uses v3.22.4; v2 had a different extension API.
- Draft.js — abandoned by Meta; Lexical is the successor for the Meta stack.

## Assumptions Log

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| A1 | Supabase RPC functions can be called from `actions.ts` via `supabase.rpc("function_name", { args })`. | Code Example 2 | LOW — `@supabase/supabase-js` documents `.rpc()`; verified pattern across many Supabase projects. If RPC is preferred over a transaction wrapper, the planner needs to write a SQL migration creating the function — which collides with the DO NOT CHANGE list `supabase/migrations/`. Surface as schema waiver if planner chooses this path. |
| A2 | The walkthrough-wide pin numbering won't actually have race conditions in a single-user-tabbed-app scenario. | D-05 / Pitfall 11 | MEDIUM — PROJECT.md says single-user-at-a-time, so the chance of two simultaneous inserts is low (one user with two tabs). The default "select count + insert in transaction" works *if* the transaction is enforced. Supabase's JS client doesn't support multi-statement transactions; we must use an RPC or accept the tiny race window. |
| A3 | `nodes.x` and `nodes.y` legacy columns hold values already in [0,1] fraction range. | Runtime State Inventory | UNKNOWN — the migration says `x numeric(12, 4) not null, y numeric(12, 4) not null` with no range constraint, and the original mobile placeholder was `(50, 50)` per CONC-04, suggesting the legacy convention was 0..100 PERCENT. If existing rows have x=50 (percent), they're at the *center*, not at 50% of width — but interpreted as fractions they'd render at 5000% (off-screen). Phase 6 CONC-04 zeros these out, but Phase 3 ships before Phase 6. **Planner should query the existing data** (a single SQL `select min(x), max(x), min(y), max(y) from nodes;` from the connected Supabase project) to confirm the actual range before deciding the migration strategy. |
| A4 | TipTap JSON serialization across editor instances (popup ↔ sidebar) round-trips losslessly. | D-31 / Pitfall 10 | LOW — TipTap's official getJSON / setContent contract is documented and stable. |
| A5 | `useFloating({ whileElementsMounted: autoUpdate })` cleans up listeners on unmount automatically. | Pitfall 7 | LOW — Floating UI docs explicitly state `autoUpdate` returns a cleanup function and `useFloating` invokes it on unmount via the `whileElementsMounted` callback contract. [CITED: floating-ui.com/docs/autoupdate] |
| A6 | The locked Phase 2 viewer's zoom transform is applied to the entire `zoomLayerRef` div, so anything mounted inside it inherits the scale + translate. | Pattern 1 | LOW — verified by reading `walkthrough-viewer.tsx:970-1003`. |
| A7 | Empty-canvas click close-popups behavior won't conflict with the in-place opening of a pin's popup when an existing pin is clicked while place-node is active (D-07). | Pitfall 9 | LOW — handled by event-source check (closest `[data-pin-id]`) in the overlay's pointerup handler. |
| A8 | The `media_assets.kind` enum can be extended to add `"audio"` without affecting existing rows. | Runtime State Inventory | MEDIUM — the column's CHECK constraint is `kind in ('photo', 'video')`; extending requires `alter table … drop constraint … add constraint …` which is technically a schema migration → DO NOT CHANGE waiver. Planner should surface to user as part of the per-pin audio storage decision. |
| A9 | Browser MediaRecorder + getUserMedia are supported on all target browsers (Chrome / Firefox / Safari 14.1+). | Code Example 3 | LOW — caniuse confirms MediaRecorder availability ≥95% globally as of 2024, including Safari 14.1+ on iOS / macOS. [CITED: caniuse.com/mediarecorder] |
| A10 | TipTap's StarterKit does NOT include Placeholder or TextAlign extensions; both must be installed separately. | Standard Stack | HIGH-CONFIDENCE — verified directly via WebFetch on tiptap.dev/docs/editor/extensions/functionality/starterkit. |
| A11 | The 250ms single-click-vs-double-click resolver delay is acceptable UX. | Pattern 4 | LOW — standard browser dblclick window is 200–300ms; this is the universally-accepted pattern. If a future user reports the lag is too long, lower to 200ms. |

## Open Questions (RESOLVED)

1. **Schema migration for `nodes.x/y → page_index/x_pct/y_pct`.**
   - What we know: Phase 1 D-01 locked the canonical shape but explicitly deferred DB migration. Phase 6 CONC-04 will backfill. DO NOT CHANGE list locks `supabase/migrations/`.
   - What's unclear: Whether Phase 3's pin work can ship on top of legacy `x/y` (data-layer wrap path) or needs a migration waiver to add the new columns.
   - Recommendation: Surface to user during planning. The wrap path is simpler but locks `pageIndex = 0` for all new pins (single-page-floor only correct rendering); the migration path costs one schema change but matches the locked Phase 1 contract end-to-end and unblocks multi-page-PDF pin placement properly. Given that the user explicitly asked for multi-page PDF support and walkthrough-wide pin numbering across pages (D-05), **the migration path is recommended**.
   - **RESOLVED:** User picked "Add migration now" during the planning loop. Plan 03-01 ships the `phase3_node_coord_shape_and_audio_kind` migration adding `page_index`/`x_pct`/`y_pct` to `public.nodes` with a CASE-based backfill from legacy `x`/`y`, drops their NOT NULL (Phase 6 CONC-04 owns final cleanup), and creates the `create_node_with_auto_name` RPC for D-05 walkthrough-wide pin numbering. Schema waiver recorded in CONTEXT.md `<waivers>` 2026-04-27.

2. **Per-pin audio storage shape.**
   - What we know: `media_assets.kind` is `'photo' | 'video'`; `audio_recordings` has a unique-per-walkthrough partial index that conflicts with multi-audio-per-pin.
   - What's unclear: Where does per-pin "Add audio" data live?
   - Recommendation: Three options for the planner to surface to the user: (a) extend `media_assets.kind` to include `'audio'` (one-line check-constraint change; storage_path already exists; perfectly fits the per-node `media_assets` model); (b) drop the `one_master_per_walkthrough` partial index and let `audio_recordings` host per-pin recordings (changes a load-bearing Phase 1 invariant; not recommended); (c) create a new `node_audio` table (clean but adds complexity). Default recommendation: (a). Requires a schema waiver.
   - **RESOLVED:** User picked option (a) — extend `media_assets.kind` to include `'audio'`. Plan 03-01 drops the existing `media_assets_kind_check` constraint and re-adds it as `kind in ('photo', 'video', 'audio')` (idiom from `extend_floor_assets_format_heic.sql`). `packages/shared/src/types.ts:MediaKind` is extended in lockstep. `audio_recordings` invariants and `audio_ranges` semantics are NOT touched (Phase 5 owns master audio).

3. **Page-natural-rect lookup for tap-to-canonical math.**
   - What we know: PdfRenderer measures page natural width/height when react-pdf loads pages; image renderer can read `image.naturalWidth/Height`.
   - What's unclear: How does `<PinLayer>` learn each page's natural rect + rotation?
   - Recommendation: Extend the existing `onRendererReady` callback contract (asset-canvas.tsx:47) to expose a per-page rect map. The planner can read this and pass into pin-coords.ts via a context. Alternative: stuff `data-natural-w`, `data-natural-h`, `data-rotation` onto each page wrapper as data attributes — pin-coords.ts reads them on demand. The data-attribute path is cleaner (zero plumbing) but requires editing the locked PdfRenderer to add the attributes — flag as a small allowed mutation OR mount a small `<PageMeasurer>` component as a sibling that writes the attributes externally.
   - **RESOLVED:** Plan 03-04 `pin-coords.ts:tapToCanonical` uses `element.getBoundingClientRect()` on the page wrapper found via `closest("[data-page-key]")`. This sidesteps any edit to the LOCKED `pdf-renderer.tsx` / `asset-canvas.tsx` because `getBoundingClientRect` already includes the zoom transform — no per-page natural-rect map is needed at the tap-side. Render side uses pure percent-of-page (`left: ${xPct*100}%`) inside the page wrapper, which inherits the same transform. Phase 3 ships with image rotation = 0 (default).

4. **Image renderer rotation.**
   - What we know: `coords.ts` supports rotation 0/90/180/270; it's a first-class param.
   - What's unclear: Does the current Phase 2 viewer expose page rotation to consumers? PdfRenderer reads PDF.js rotation; image renderers don't.
   - Recommendation: For Phase 3, default rotation = 0 for images (they're presented as captured); pull rotation from PDF metadata for PDFs. PdfRenderer needs a small API addition to expose per-page rotation. Surface to user as a small allowed mutation to a "locked" Phase 2 file (`pdf-renderer.tsx`) — the alternative is to ignore rotation in Phase 3, which works as long as no real PDFs in the test corpus are rotated.
   - **RESOLVED:** Defer. Phase 3 ships with rotation = 0 for ALL renderers (images and PDFs). No edit to LOCKED `asset-canvas.tsx` or `pdf-renderer.tsx`. Rotation support is recorded in CONTEXT.md ## Deferred Ideas and will be picked up by a future enhancement phase if a real PDF in the test corpus is rotated.

5. **localStorage draft cleanup of stale node keys.**
   - What we know: Drafts pile up if user creates pins, never saves them, deletes the walkthrough.
   - What's unclear: Does Phase 3 need to actively sweep stale localStorage keys?
   - Recommendation: Low-priority cleanup; sweep on `<PinLayer>` mount keys matching `walkthrough:{wId}:node:*` for nodes not in the current `nodes` array. ~10 LOC. Not blocking — quota won't realistically hit in v1.
   - **RESOLVED:** Defer to a future polish phase. ~10 LOC, low priority — quota won't realistically hit in v1 single-user-internal-tool scope. No Phase 3 plan ships the sweep.

6. **Audio carousel + the `audio_ranges` table.**
   - What we know: `audio_ranges` ties an `audio_recordings` row to a `node_id` with start/end ms — designed for the Phase 5 master-audio segmenting flow.
   - What's unclear: Does the per-pin Add audio (record live or upload mp3) populate `audio_ranges` or just `media_assets`/new `node_audio`?
   - Recommendation: Per-pin audio (Phase 3) is "owned" audio attached directly to the pin — write to `media_assets` (with kind='audio') OR a new table; do NOT write `audio_ranges` rows for it. `audio_ranges` is specifically the Phase 5 master-segment-link feature, which lights up when D-27's third option becomes active.
   - **RESOLVED:** Phase 3 does NOT write `audio_ranges` rows. Per-pin audio (record-live + upload-mp3 paths in D-27) writes to `media_assets` with `kind = 'audio'` (per Q2's resolution). The `audio_ranges` table belongs to Phase 5 master segment-link — it lights up when D-27's third option (link to walkthrough master audio) becomes active.

## Environment Availability

| Dependency | Required By | Available | Version | Fallback |
|------------|------------|-----------|---------|----------|
| Node.js (npm) | All install + build | ✓ | (project standard; Phase 2 working) | — |
| `@tiptap/react` 3.22.4 | TipTap editor | ✗ (not installed) | — | None — must install |
| `@tiptap/pm` 3.22.4 | TipTap peer | ✗ | — | None — must install (peer of `@tiptap/react`) |
| `@tiptap/starter-kit` 3.22.4 | TipTap base extensions | ✗ | — | None — must install |
| `@tiptap/extension-text-align` 3.22.4 | Alignment buttons | ✗ | — | None — must install |
| `@tiptap/extension-placeholder` 3.22.4 | Empty-state placeholder | ✗ | — | None — must install |
| `@floating-ui/react` 0.27.19 | Popup positioning | ✗ | — | None — must install |
| Supabase project | Server Actions read/write | ✓ | (project standard) | — |
| `MediaRecorder` browser API | Audio "Record now" | ✓ in Chrome 47+ / Firefox 25+ / Safari 14.1+ | runtime check via `MediaRecorder.isTypeSupported()` | None — surface UI-SPEC error copy if unavailable |
| `getUserMedia` browser API | Mic permission | ✓ in all evergreen browsers | runtime check | Surface UI-SPEC error copy "Microphone access blocked." |

**Missing dependencies with no fallback:**
- TipTap + Floating UI must be installed via `npm install` in `apps/web/`.

**Missing dependencies with fallback:**
- None — all unavailable browser APIs surface UI-SPEC copy.

## Sources

### Primary (HIGH confidence)
- **Phase 3 CONTEXT.md** — `.planning/phases/03-web-pin-layer-popup-sidebar-notes-drawer/03-CONTEXT.md` — 49 locked decisions D-01..D-49.
- **Phase 3 UI-SPEC.md** — same dir / 03-UI-SPEC.md — visual + interaction contracts; researcher defaults locked.
- **Phase 2 RECONCILIATION.md** — `.planning/phases/02-web-viewer-shell-format-support/02-RECONCILIATION.md` — lessons #5/#6/#8/#9 directly inform Phase 3.
- **Phase 1 SUMMARY (coords)** — `.planning/phases/01-foundations-spikes/01-01-SUMMARY.md` + `packages/shared/src/coords.ts` — locked coordinate math.
- **Local Next 16.2.4 docs** — `node_modules/next/dist/docs/01-app/01-getting-started/07-mutating-data.md` — Server Actions current idiom.
- **Phase 2 viewer code** — `apps/web/src/components/viewer/{walkthrough-viewer,share-modal,share-modal-behavior,inline-title,saved-indicator,viewer-toolbar,use-pan-drag,asset-canvas,pdf-renderer,floor-rail,viewer-hotkeys}.tsx` — patterns to extend.
- **Existing schema** — `supabase/migrations/20260425153252_phase1_capture_schema.sql` — `nodes`, `notes`, `media_assets`, `audio_recordings`, `audio_ranges` tables.
- **Existing actions** — `apps/web/src/app/actions.ts` — discriminated-union pattern for new Server Actions.
- **Existing data layer** — `apps/web/src/lib/walkthroughs.ts` — `getWalkthroughDetails()` extension surface.

### Secondary (MEDIUM-HIGH confidence — official docs verified)
- [TipTap StarterKit Extensions](https://tiptap.dev/docs/editor/extensions/functionality/starterkit) — verified included extensions; Placeholder + TextAlign NOT included.
- [TipTap Next.js install guide](https://tiptap.dev/docs/editor/getting-started/install/nextjs) — `immediatelyRender: false` mandate for SSR.
- [TipTap output JSON vs HTML](https://tiptap.dev/docs/guides/output-json-html) — official JSON recommendation.
- [Floating UI useFloating](https://floating-ui.com/docs/usefloating) — middleware composition pattern.
- [Floating UI autoUpdate](https://floating-ui.com/docs/autoupdate) — listener cleanup contract.
- [Floating UI virtual elements](https://floating-ui.com/docs/virtual-elements) — anchor to non-DOM target during drag.
- [MDN MediaRecorder](https://developer.mozilla.org/en-US/docs/Web/API/MediaRecorder) — API surface + `isTypeSupported`.
- [caniuse MediaRecorder](https://caniuse.com/mediarecorder) — browser availability.
- npm metadata via `npm view` — package versions and peer-deps.

### Tertiary (LOW confidence — needs validation in Wave 0)
- A11 — 250ms click resolver felt OK; user feedback may push to 200ms.
- A3 — legacy `nodes.x/y` value range — query the live DB before settling on the migration path.

## Metadata

**Confidence breakdown:**
- Standard stack: **HIGH** — TipTap + Floating UI versions verified via npm; React 19 / Next 16 compatibility confirmed; all other deps are Phase 2 carry-forward.
- Architecture: **HIGH** — `<PinLayer>` mounts inside the locked zoom-layer transform, popups portal to body, sidebar/drawer slide from right with mutex. Every choice ties back to a locked decision or a Phase 2 lesson.
- Pitfalls: **HIGH** for SSR / Floating UI / Pointer Events / drag-handle conflicts (well-documented in their respective docs); **MEDIUM** for the click-vs-dblclick resolver and localStorage quota (depend on specific UX choices).
- Schema decisions: **MEDIUM** — the `nodes.x/y` legacy column gap is the largest unknown; the planner should run a single `select min(x), max(x)…` against the live DB to settle which migration path is right. The per-pin audio table choice is a planner-led decision requiring user input.

**Research date:** 2026-04-27
**Valid until:** 2026-05-27 (30 days; stable stack + locked Phase 2 substrate)

## RESEARCH COMPLETE

Sources:
- [TipTap StarterKit](https://tiptap.dev/docs/editor/extensions/functionality/starterkit)
- [TipTap Next.js install](https://tiptap.dev/docs/editor/getting-started/install/nextjs)
- [TipTap output JSON vs HTML](https://tiptap.dev/docs/guides/output-json-html)
- [Floating UI React](https://floating-ui.com/docs/react)
- [Floating UI useFloating](https://floating-ui.com/docs/usefloating)
- [Floating UI autoUpdate](https://floating-ui.com/docs/autoupdate)
- [MDN MediaRecorder](https://developer.mozilla.org/en-US/docs/Web/API/MediaRecorder)
- [caniuse MediaRecorder](https://caniuse.com/mediarecorder)
