# Phase 3: Web Pin Layer, Popup, Sidebar & Notes Drawer - Context

**Gathered:** 2026-04-27
**Status:** Ready for planning

<domain>
## Phase Boundary

Make the locked Phase 2 viewer interactive on the web. Tap-to-place pins on the active sheet (using the locked `coords.ts` math + the `data-page-key` overlay contract from Phase 2), drag pins, **single-click = select / double-click = open popup**, popup with editable title + persistent **Add media / Add audio / Add notes** buttons, expand-to-sidebar for the deeper view, draft-persist on accidental close, walkthrough-wide global notes drawer (mutually exclusive with the per-pin sidebar), and a pin-delete flow via the eraser tool or keyboard with smart-delete-warn (silent if pin is empty, confirm if pin has any content).

**Scope expansion vs the original ROADMAP wording for Phase 3.** During discussion the user expanded Phase 3 from "pin interaction + popup + sidebar + notes drawer" to also include:

1. **Web-side media upload** — Add media button takes a photo/video via OS-native picker (or webcam) and uploads to Supabase Storage; multiple media per pin in a slide-deck carousel.
2. **Web-side audio capture** — Add audio modal with three paths: record live (browser MediaRecorder), upload mp3, link to walkthrough master audio segment by timestamp. The third path is visible-but-greyed in Phase 3 and lights up after Phase 5 ships master audio.
3. **TipTap rich-text editing** for both per-pin notes and the global notes drawer (alignment, lists, bold, italics). Justifies a single new dependency under the "no new heavyweight deps" rule because rich text is unavoidable and TipTap is tree-shakable.
4. **Slide-deck carousel** across multiple media items and multiple audio items per pin (Next/Prev navigation; the "Add" buttons stay visible above the carousel so the user can keep adding).
5. **Left rail rename** — "Floors" → "Sheets" (because a multi-page PDF can be one floor split across pages or many floors; let the user decide what each page is).
6. **Walkthrough-wide pin numbering** — pins auto-number "Node 1", "Node 2"… continuously across all sheets in the walkthrough (not per-sheet).
7. **Removing the existing place-node banner** at `apps/web/src/components/viewer/walkthrough-viewer.tsx` line ~907.

Mobile pin parity remains Phase 4. The master-audio-recording lifecycle remains Phase 5. Real offline sync of node mutations and media uploads remains Phase 5 — Phase 3 web mutations go through direct Server Actions (matching Phase 2's pattern).

</domain>

<decisions>
## Implementation Decisions

### Pin interaction model (overrides PIN-04 / PIN-08 wording)

- **D-01:** **Single-click = select; double-click = open popup.** Overrides REQUIREMENTS.md PIN-04 ("Clicking a pin opens its popup"). Selection is a discoverable state for delete; opening the popup is a deliberate gesture.
- **D-02:** **Single-click on a pin whose popup is already open closes that popup** (toggle behavior — preserves the spirit of PIN-08 under the new model).
- **D-03:** **Pins land on `mouseup`, not `mousedown`.** A new pin commits when the user releases the mouse button on an empty page area.
- **D-04:** **A newly-placed pin auto-opens its popup** with the title input focused and pre-filled with the auto-name (`Node N`). User typing immediately overwrites the auto-name; if the user dismisses without typing, the auto-name persists.
- **D-05:** **Pin auto-name = "Node N", walkthrough-wide continuous numbering** — N counts every existing node in the walkthrough (across all sheets), not per-sheet. New pin = `count(nodes where walkthroughId = …) + 1`. Implementation must avoid races; planner picks (e.g., a Postgres `nextval`-style counter on the walkthrough row, or a server-side `select count + insert` in a transaction).
- **D-06:** **Pin label below the circle = the pin title.** Default = "Node N". User edits the title in the popup header → label updates live.
- **D-07:** **Click on existing pin while place-node tool is active → opens that pin's popup** (place-node only fires on empty canvas). Avoids accidental overlap.
- **D-08:** **Pin interaction (single-click select + double-click open) works in three tools: select, pan, and place-node.** Eraser deletes on click (D-13). Pen / highlighter / notes / photo / video tools ignore pins entirely.

### Pin visual states

- **D-09:** **Two visual states only**: (a) **idle** — current PIN-02 baseline (blue ring, white fill), (b) **selected/popup-open** — same look + a **blue glow halo**. The popup's presence is the only visual differentiator between "selected" and "popup-open". Overrides PIN-02's "active pins fill with blue" — there is no fill change.

### Pin placement UX

- **D-10:** **Crosshair cursor only while place-node is active.** No ghost pin under the cursor.
- **D-11:** **Remove the existing place-node banner** at `apps/web/src/components/viewer/walkthrough-viewer.tsx` line ~907 (`data-testid="place-node-banner"`). User explicitly does not want the banner.

### Pin drag

- **D-12:** **Pin drag continues to work** under PIN-03 — pin's label and any open popup track the cursor without lag. Drag commits via `updateNodeAction` Server Action on `mouseup`. Optimistic UI: pin moves locally during drag, server confirms on release.

### Pin delete

- **D-13:** **Eraser tool (already in toolbar — `viewer-toolbar.tsx` line 56)**: while active, single-click on any pin runs smart-delete. Empty-canvas clicks do nothing.
- **D-14:** **Keyboard delete**: with a pin selected (any pin-interaction tool active), pressing **Delete** or **Backspace** runs smart-delete on that pin.
- **D-15:** **Smart-delete behavior**:
  - If the pin has **no associated content** (no media / audio / notes), delete silently and the pin disappears.
  - If the pin has **any associated content**, show a confirm dialog: *"Deleting this pin will delete any and all content linked to it."* On confirm, cascade-delete the node + its `note_blocks` rows + its `media_assets` rows + any `audio_ranges` referencing it.

### Multi-popup + shift modifier

- **D-16:** **Shift+double-click opens multi-popup** — opens a popup for the clicked pin without closing other open popups. Default (non-shift) double-click closes other popups first.
- **D-17:** **Multi-select via shift+single-click is NOT shipped in Phase 3.** Selection stays single-pin only. Multi-pin batch operations (multi-delete) deferred.

### Popup ↔ sidebar coexistence

- **D-18:** **⤢ expand-to-sidebar keeps other popups open.** Expanding a popup opens the right sidebar for that pin and **does not** close other multi-popups. Sidebar = focused workspace; other popups stay as quick-glance views.
- **D-19:** **Sidebar and popups coexist freely.** The sidebar can show Pin A while popups for Pin B / Pin C are open. Floating UI middleware auto-flips popups to avoid the 380px sidebar at the right edge.
- **D-20:** **⇲ collapse-to-popup re-opens the popup at the pin location** (POP-04 verbatim). Other multi-popups (if any) are unaffected.
- **D-21:** **Sidebar's own × (close) button does NOT auto-reopen the popup** (POP-05 verbatim).

### Popup drag (POP-06)

- **D-22:** **Popup drag is constrained to a small radius around the pin** so the tail/arrow stays visually attached. Planner picks the radius (suggest ~160–250px). Avoids the cost of re-rendering an SVG connector during pan/zoom.

### Empty-canvas click (PIN-07)

- **D-23:** **Empty-canvas click closes all open popups but does NOT close the sidebar or the notes drawer.** The sidebar and drawer are deliberate workspaces — only their own × or ⇲ closes them. Empty-canvas click also clears any pin selection (blue glow goes away).

### Popup body model

- **D-24:** **Popup body has three persistent buttons stacked under the title header**: **Add media**, **Add audio**, **Add notes**. All three sit at the same width as the popup header. They **stay visible even after content is added** so the user can keep adding more.
- **D-25:** **Add notes is the exception** — on first click, the button transforms into the TipTap editor and stays as the editor on subsequent popup opens (no need to click "Add notes" again once notes exist). Empty notes (user clears all text) returns the popup to showing the "Add notes" button on next open.
- **D-26:** **Add media** opens the OS-native file picker (or webcam capture on web). Multiple selections supported. Each media item creates a `media_assets` row + Supabase Storage object. Media items render below the Add media button as a **slide-deck carousel** with Next/Prev navigation.
- **D-27:** **Add audio** opens a modal with three paths:
  - Record live (browser `MediaRecorder` → upload to Storage → `media_assets` or new audio table TBD by planner)
  - Upload mp3 file (file picker → upload to Storage)
  - **Link to walkthrough master audio segment** by timestamp — *visible but greyed/disabled in Phase 3 with copy "Available after Phase 5"*. Lights up once Phase 5 ships master audio.
- **D-28:** **Multiple audio items per pin in a slide-deck carousel**, same pattern as media. Add audio button stays visible above the carousel.
- **D-29:** **Empty media/audio sections render nothing** (per POP-02). Only the persistent Add buttons render.

### Per-pin notes editor

- **D-30:** **Per-pin notes use TipTap rich text** — bold, italic, lists, alignment. Same component is reused in the popup (compact toolbar) and in the expanded sidebar (full toolbar).
- **D-31:** **Notes editable in BOTH popup and sidebar** — same data, two views. Editing in either reflects in the other; auto-save fires from whichever has focus.
- **D-32:** **Per-pin notes are stored as `note_blocks` rows** with `nodeId` set, `floorId = null`. Single rich-text blob per pin (one `NoteBlock` row), serialized HTML or TipTap JSON in the `text` column. Planner picks JSON vs HTML — TipTap recommends storing JSON.

### Global notes drawer (NOTE-01 / NOTE-02)

- **D-33:** **Walkthrough-wide single notes blob.** One global notes record per walkthrough — `note_blocks` row with `walkthroughId` set, `nodeId = null`, `floorId = null`. Open the drawer anywhere in the walkthrough; same text appears.
- **D-34:** **Drawer uses TipTap rich text** (same component as per-pin notes). Overrides NOTE-02's "plain typing" wording for consistency.
- **D-35:** **Drawer is mutually exclusive with the per-pin sidebar.** Both slide from the right edge; only one can be open at a time. Toolbar's notes button toggles the drawer; opening the drawer auto-closes any open per-pin sidebar (and vice versa). Multi-popups are unaffected.

### Draft persistence (POP-08)

- **D-36:** **Drafts live in `localStorage`**, keyed by `walkthrough:{walkthroughId}:node:{nodeId}:{field}` (and `walkthrough:{walkthroughId}:notes` for the drawer). All editable fields draft-persist: title, per-pin notes, drawer notes. (Media/audio attach in-progress: planner's call — likely no draft for binary uploads since they go straight to Storage with progress UI.)
- **D-37:** **Draft is cleared on successful auto-save.** When the relevant Server Action returns success, the matching `localStorage` key is deleted.
- **D-38:** **Drafts survive accidental close, browser reload, and tab close.** Reopening the popup/sidebar/drawer for the same node/walkthrough rehydrates from `localStorage` if present, with a subtle "unsaved draft" indicator (planner picks copy + visual).

### Hover preview (PIN-09)

- **D-39:** **Hover tooltip on pin** — shows title + media count after ~300 ms hover delay. Suppressed when the pin's popup is already open. Web only (no hover on touch).

### Left rail rename (Phase 2 cleanup folded in)

- **D-40:** **Rename left rail heading "Floors" → "Sheets"** in `apps/web/src/components/viewer/floor-rail.tsx`. UI label only; underlying `floors` table and `Floor` type stay as-is. Rationale: a multi-page PDF can be one floor split across views or many floors — let the user decide.

### Tech / dependencies

- **D-41:** **Add TipTap** (`@tiptap/react`, `@tiptap/starter-kit`, plus extensions for alignment / lists). Tree-shakable; expected bundle impact ~30–60 KB. Justifies the "no new heavyweight deps" exception because rich text is core to Phase 3 UX. Researcher must verify current TipTap React 19 / Next 16 compatibility per AGENTS.md mandate.
- **D-42:** **Floating UI** (`@floating-ui/react`) for popup positioning (auto-flip, shift, arrow). Already implied by POP-07 — confirm it isn't already in `package.json` and add if missing.
- **D-43:** **Re-use Phase 2 patterns:** Server Actions in `apps/web/src/app/actions.ts` for node CRUD; signed-URL upload pattern from `02-PLAN-02-upload-pipeline-rebuild` (reuse `upload-flow.ts`) for media + audio uploads; `inline-title.tsx` editing pattern for popup title; `share-modal.tsx` modal pattern for the audio attach modal.
- **D-44:** **Pin-overlay coordinates derive from the page wrapper's `data-page-key="${floorId}:${pageIndex}"` data attribute and `coords.ts` math** — not from independent transform reads. (Phase 2 lesson #6.)
- **D-45:** **`usePanDrag(viewportRef, enabled, onPan)` continues to gate canvas pan** — Phase 3 must NOT re-implement zoom or pan. Wire `enabled={activeTool !== "place-node"}` per Phase 2 lesson #5; pin overlay click handlers `stopPropagation` so pin interactions never trigger canvas pan.
- **D-46:** **Sweep the pre-existing typecheck error** at `apps/web/src/components/viewer/walkthrough-viewer.tsx:1004` (`<ZoomControls onZoomPercentChange>`) when next touching the file.

### Server Actions / data layer

- **D-47:** New Server Actions in `apps/web/src/app/actions.ts`:
  - `createNodeAction({ walkthroughId, floorId, pageIndex, xPct, yPct })` — returns the created node with auto-name "Node N".
  - `updateNodeAction({ nodeId, title?, pageIndex?, xPct?, yPct? })` — partial update.
  - `deleteNodeAction({ nodeId })` — cascades to note_blocks + media_assets + audio_ranges.
  - `upsertNodeNotesAction({ nodeId, text, inputKind: "typed" })` — writes to `note_blocks`.
  - `upsertWalkthroughNotesAction({ walkthroughId, text })` — writes to `note_blocks` (walkthrough-level).
  - `attachMediaAction({ nodeId, mediaAssetId })` — links a `media_assets` row to a node (after Storage upload completes).
  - `attachAudioAction({ nodeId, kind: "live"|"upload"|"master-segment", … })` — kind-specific payload.
  - `deleteMediaAction({ mediaAssetId })` — single-item carousel delete.
  - `deleteAudioAction({ audioId })`.
- **D-48:** **Optimistic UI everywhere applicable.** Drag updates render locally first; popup title save renders locally first; notes saves render locally first; Server Action confirms in the background. Match Phase 2's auto-save UX (`saved-indicator.tsx`).

### Storage paths

- **D-49:** Media + audio uploads use the existing signed-URL pattern from Phase 2. Storage path convention: `walkthroughs/{walkthroughId}/nodes/{nodeId}/media/{mediaAssetId}.{ext}` and `…/audio/{audioId}.{ext}`. Original files preserved unchanged (PROJECT.md constraint).

### Claude's Discretion

- Slide-deck carousel arrow style (chevrons / dots / both / swipe).
- Multi-file picker copy / max-files-at-once.
- Max upload size for media (suggest match Phase 2's 100 MB cap).
- TipTap toolbar density and which extensions to pull in beyond bold/italic/lists/alignment.
- Auto-save debounce timing for notes (suggest match Phase 2's ~500–1000 ms).
- Confirm-dialog UI library (browser `confirm()` vs custom modal — likely custom to match `share-modal.tsx` style).
- Visual treatment of the "unsaved draft" indicator on popup re-open.
- Drag-radius constant for D-22 (suggest ~160–250 px).
- Carousel deletion UX (× on hover-thumbnail vs three-dot menu).
- Whether `note_blocks.text` stores TipTap JSON or serialized HTML.
- Walkthrough-wide pin counter implementation (Postgres counter column on walkthrough vs server-side count on insert in a transaction).

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Phase scope & locked decisions
- `.planning/PROJECT.md` — Milestone scope, key decisions, "no new heavyweight deps" constraint (TipTap is the carve-out per D-41).
- `.planning/REQUIREMENTS.md` §PIN-01..09, §POP-01..08, §NOTE-01..02 — Acceptance criteria for Phase 3's 19 mapped requirements. **Note:** D-01 / D-04 / D-09 override the literal wording of PIN-04 / PIN-02 (single-click→select, double-click→open; glow not fill).
- `.planning/ROADMAP.md` Phase 3 — Goal + five success criteria. The scope expansion in this CONTEXT (web media/audio/rich-text/Sheets rename) goes beyond the original ROADMAP wording — confirmed by the user during discussion.
- `.planning/phases/01-foundations-spikes/01-CONTEXT.md` — Locked Phase 1 decisions, especially D-01 (coordinate shape `{ pageIndex, xPct, yPct }`).
- `.planning/phases/02-web-viewer-shell-format-support/02-CONTEXT.md` — Locked Phase 2 decisions (tab shell, viewer architecture, upload pipeline).
- `.planning/phases/02-web-viewer-shell-format-support/02-RECONCILIATION.md` — Phase 2 lessons. Especially:
  - Lesson #5: `usePanDrag(ref, enabled, onPan)` with `enabled={activeTool !== "place-node"}` — Phase 3 wires this.
  - Lesson #6: pin overlay coordinates derive from `data-page-key="${floorId}:${pageIndex}"` — load-bearing.
  - Lesson #8: fit-page = 1.0 / fit-width = 1.5 (approximate). Phase 3 should swap in `canvas.clientWidth / page.naturalWidth` math when pin overlays need exact viewport coordinates.
  - Lesson #9: pre-existing typecheck error at `walkthrough-viewer.tsx:1004` (`<ZoomControls onZoomPercentChange>`) — Phase 3 sweeps it.

### Visual / UX targets
- `docs/mockups/node-panel-comparison.html` — **THE Phase 3 visual canon.** Popup vs sidebar layout, pin chrome, popup tail, popup sections, sidebar header.
- `docs/mockups/walkthrough-screen.html` — Phase 2 viewer canon (still applies — Phase 3 layers on top).

### Stack / framework guidance (NOT optional)
- `AGENTS.md` — **MANDATORY:** "This is NOT the Next.js you know. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code." Applies to all Phase 3 web code, especially Server Actions, async client components, React 19 + TipTap interaction, and any new route segments.
- `.planning/codebase/STACK.md` §"Frameworks" — Next 16.2.4, React 19.2.4, `@supabase/ssr` 0.10.2, Tailwind 4 (`@tailwindcss/postcss`).
- `.planning/codebase/STRUCTURE.md` — Where new code lands. Pin-related components in `apps/web/src/components/viewer/` (matches Phase 2). Server Actions in `apps/web/src/app/actions.ts`. Walkthrough data layer extensions in `apps/web/src/lib/walkthroughs.ts`.
- `.planning/codebase/CONVENTIONS.md` — kebab-case files, PascalCase components, `@/` path alias.
- `.planning/codebase/CONCERNS.md` — Pre-existing high-severity items already addressed in Phases 1–2.

### Locked contracts (consumed by Phase 3)
- `packages/shared/src/coords.ts` — Locked coordinate math `{ pageIndex, xPct, yPct }` (fractions 0–1, rotation-aware). Phase 3 pin tap → coords math goes through these helpers — no direct px math.
- `packages/shared/src/types.ts` — `Node`, `NoteBlock`, `MediaAsset`, `AudioRange` types. Note: `NoteBlock` already supports per-walkthrough (`nodeId=null, floorId=null`), per-floor (`floorId` set), and per-pin (`nodeId` set) scopes — Phase 3 uses per-walkthrough + per-pin only.
- `packages/shared/src/outbox.ts` — Locked typed-outbox discriminated union. Phase 3 web mutations stay direct Server Actions for now (per Phase 1 D-07); offline outbox wiring is Phase 5.

### Existing viewer code (read for context, modify selectively)
- `apps/web/src/components/viewer/walkthrough-viewer.tsx` — The locked Phase 2 viewer. **Modify**: remove the `data-testid="place-node-banner"` block at line ~907 (D-11), wire pin overlay above page rendering, sweep the typecheck error at line 1004 (D-46). **Do NOT** re-implement zoom or pan.
- `apps/web/src/components/viewer/viewer-toolbar.tsx` — Eraser tool already present at line 56 — Phase 3 wires its onClick behavior. **Do NOT** add or remove tools.
- `apps/web/src/components/viewer/floor-rail.tsx` — **Modify**: rename heading "Floors" → "Sheets" (D-40). Rest unchanged.
- `apps/web/src/components/viewer/use-pan-drag.ts` — Locked. Phase 3 wires `enabled={activeTool !== "place-node"}`.
- `apps/web/src/components/viewer/inline-title.tsx` — Pattern for the popup title editing (study and adapt).
- `apps/web/src/components/viewer/share-modal.tsx`, `share-modal-behavior.ts`, `share-modal-styles.ts` — Pattern for the new audio-attach modal.
- `apps/web/src/components/viewer/saved-indicator.tsx` — Pattern for "saved Xm ago" feedback (Phase 3 saves tie into the same indicator).
- `apps/web/src/components/viewer/pdf-renderer.tsx`, `image-renderer.tsx`, `heic-renderer.tsx`, `asset-canvas.tsx`, `zoom-controls.tsx`, `viewer-hotkeys.ts` — **Read-only.** Phase 3 must not modify these. The pin overlay attaches to wrappers via `data-page-key` only.

### Existing upload pipeline (re-use for media + audio)
- `apps/web/src/app/actions.ts` — `uploadFloorPlan`, `createWalkthroughAction`, `addFloorPlanAction`, `inviteViewerAction`, `updateWalkthroughDetailsAction`. Phase 3 adds node + media + audio Server Actions here.
- `apps/web/src/components/upload/` (or wherever Phase 2 placed `upload-flow.ts`, `dropzone.tsx`, `upload-error-banner.tsx`) — Re-use the signed-URL upload pattern for media/audio. Researcher must locate the exact paths since Phase 2's structure was iterated.
- `apps/web/src/lib/walkthroughs.ts` — `getWalkthroughDetails()`, `signedAssetUrl()`. Extend for nodes + per-node media/audio + walkthrough notes.

### TipTap (new dependency — researcher must verify Next 16 / React 19 compatibility)
- TipTap React docs (researcher fetch latest via Context7 or web search).
- Required extensions: `@tiptap/starter-kit` (paragraph, bold, italic, bullet list, ordered list, undo/redo) + alignment extension (`@tiptap/extension-text-align`).

### Brownfield context (not blockers, but planner needs awareness)
- Brownfield 0-floor walkthrough cleanup → Phase 6 (alongside CONC-04). Behavior on click is graceful (`notFound()`) — Phase 3 inherits this without action.
- Real-device PDF render perf gate → Phase 6.

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable assets

- `apps/web/src/components/viewer/inline-title.tsx` — Inline edit pattern. Popup title and walkthrough-level title both follow this shape.
- `apps/web/src/components/viewer/share-modal.tsx` (+ behavior + styles) — Modal scaffolding. Audio-attach modal is a sibling.
- `apps/web/src/components/viewer/saved-indicator.tsx` — "Saved Xm ago" feedback. Phase 3 mutations feed the same indicator.
- `apps/web/src/components/viewer/use-pan-drag.ts` — Wraps the canvas pan drag. Phase 3 hooks the `enabled` flag and adds pin click handlers that `stopPropagation` so canvas pan doesn't fight pin selection.
- `apps/web/src/lib/walkthroughs.ts` — Existing data fetcher. Extend the parallel-queries shape for nodes + per-node media/audio + walkthrough notes.
- `apps/web/src/lib/floor-assets.ts` — Format detection & storage path helpers. Reuse for media uploads.
- `packages/shared/src/types.ts` — `Node`, `NoteBlock`, `MediaAsset`, `AudioRange` types already shaped correctly. Phase 3 only adds Server Actions; type changes are minimal.
- Phase 2's signed-URL upload pipeline — re-use for media + audio uploads. Avoid the legacy CONC-01 silent-drop trap by sticking with the rebuilt path.

### Established patterns

- **Server Actions for mutations** in `apps/web/src/app/actions.ts` — Phase 3 follows this exclusively for now (offline outbox wiring is Phase 5).
- **Supabase server client via `@supabase/ssr`** in `apps/web/src/utils/supabase/server.ts` — Used in RSCs and Server Actions. Do **NOT** introduce a separate Supabase client.
- **Tailwind 4 inline arbitrary colors** — match the dark palette already locked: `#0f1115`, `#14171f`, `#3b82f6` (selection blue from mockup), white pin fill on idle.
- **Field naming** — camelCase in TypeScript, snake_case in DB.
- **Pin overlay anchoring** — must read `data-page-key="${floorId}:${pageIndex}"` on the page wrapper element and derive overlay coordinates via `coords.ts`. Phase 2 lesson #6 — load-bearing.
- **Auto-save** — no Save buttons. Mutations debounce (~500–1000 ms suggested) and fire Server Actions. The `saved-indicator.tsx` updates from a `walkthrough.renamed` / equivalent CustomEvent broadcast pattern.

### Integration points

- **Pin overlay** — new `PinOverlay` component renders absolutely positioned over each page wrapper, reads `data-page-key`, places `Pin` components at `(xPct, yPct)` per `coords.ts.fromCanonical(...)`. Click handlers `stopPropagation` so canvas pan doesn't fight pin interaction.
- **Popup** — Floating UI for positioning; auto-flip + shift; tail/arrow attached. Lives in a portal at the document body so it isn't clipped by overflow.
- **Sidebar** — slides in from the right edge (380px). State machine is mutually exclusive with the global notes drawer (D-35).
- **Notes drawer** — slides in from the right edge. Toolbar `notes` button toggles. Mutually exclusive with sidebar.
- **Audio-attach modal** — appears in the document portal layer (above popup/sidebar). Three options: record / upload / link-master. Master-link is greyed in Phase 3.
- **Toolbar** — eraser tool (already at `viewer-toolbar.tsx:56`) gets its onClick wired in Phase 3. Activating eraser changes cursor on canvas + pin overlay handles delete on pin click.
- **Server Actions** — added to `apps/web/src/app/actions.ts`. Listed in D-47.

</code_context>

<specifics>
## Specific Ideas

- **"I want the HTML mock to be the actual app"** — Phase 3 is the moment per-pin popup, sidebar, and drawer match `docs/mockups/node-panel-comparison.html` pixel-for-pixel.
- **Single-click vs double-click is a deliberate UX choice** — the user wants pin selection to be a discoverable state for delete, not a popup-on-every-touch. Single-click = light interaction, double-click = commit to working with this pin.
- **The eraser is already in the toolbar** — `viewer-toolbar.tsx:56`. Phase 3 just wires it to the smart-delete logic.
- **The place-node banner in the viewer is unwanted** — remove it. The crosshair cursor alone communicates the mode.
- **"Pages" vs "Floors"** — user picked **"Sheets"** for the rail heading. Underlying `floors` table stays as-is — UI label only.
- **Walkthrough-wide pin numbering** — the user can't assume each PDF page is a separate floor; sometimes a single floor is broken across pages. Numbers continue 1, 2, 3… across the entire walkthrough.
- **TipTap is the rich-text choice** — small, modern, ProseMirror-backed. The user explicitly wants alignment, lists, bold, italics in the notes.
- **Add buttons stay forever** — even after media/audio is added, the Add buttons remain so the user can keep adding. Notes is the exception: once added, the editor stays open as the notes section.
- **Audio modal has three paths in Phase 3** — record live, upload mp3, link to master segment (greyed until Phase 5).

</specifics>

<deferred>
## Deferred Ideas

- **Mobile pin parity** — Phase 4. Phase 3 web only.
- **Master audio recording lifecycle** — Phase 5 (AUD-01..06). The audio-attach modal's third option lights up after Phase 5.
- **Real offline outbox wiring for node/media/audio mutations** — Phase 5. Phase 3 web mutations are direct Server Actions.
- **Multi-pin batch operations (multi-select via shift+single-click, multi-delete)** — D-17 explicitly drops this from Phase 3. Could be v2 if desired.
- **Brownfield 0-floor walkthrough cleanup** — Phase 6 alongside CONC-04 (already deferred).
- **Real-device PDF render perf gate** — Phase 6.
- **Pen / highlighter actual drawing** — v2 (DRAW-01..03).
- **Stylus / freehand notes** — v2 (STYL-01..02).
- **Tab right-click context menu** — Phase 2 deferred, still deferred.
- **Periodic background sync + exponential-backoff retries** — v2.
- **Public share links / expiry / access logs** — v2.
- **Media drag-reorder within the slide-deck carousel** — Claude's discretion / planner call; defer to v2 if it adds complexity.

</deferred>

## Acceptance Criteria

- **Given** the place-node tool is active, **when** the user releases the mouse on an empty page area (mouseup), **then** a new pin appears at the exact tap coordinates (within ±2 px on a non-zoomed canvas), the popup auto-opens with title input focused and pre-filled with "Node N" (walkthrough-wide N), and the Add media / Add audio / Add notes buttons are visible.
- **Given** any of the select / pan / place-node tools are active and a pin exists, **when** the user single-clicks the pin, **then** the pin gains a blue glow halo (selected state) and no popup opens.
- **Given** any of the select / pan / place-node tools are active and a pin exists, **when** the user double-clicks the pin, **then** the popup opens anchored next to the pin via Floating UI (auto-flips at edges).
- **Given** the eraser tool is active and a pin has no media / audio / notes content, **when** the user clicks the pin, **then** the pin deletes silently (no confirm) and disappears from the canvas immediately.
- **Given** the eraser tool is active and a pin has any associated content, **when** the user clicks the pin, **then** a confirm dialog appears with the copy *"Deleting this pin will delete any and all content linked to it."* and only on confirm does the node + its note_blocks + media_assets + audio_ranges cascade-delete.
- **Given** a pin is selected (single-clicked) and any pin-interaction tool is active, **when** the user presses Delete or Backspace, **then** the same smart-delete behavior runs (silent if empty; confirm if has content).
- **Given** a pin is being dragged, **when** the user moves the pointer, **then** the pin's position, label, and any open popup track the cursor continuously without lag, and on mouseup the new `(xPct, yPct, pageIndex)` persists via `updateNodeAction`.
- **Given** a popup for Pin A is open, **when** the user shift+double-clicks Pin B, **then** Pin B's popup also opens (multi-popup) and Pin A's popup remains open.
- **Given** the per-pin sidebar is open showing Pin A, **when** the user double-clicks Pin B, **then** Pin B's popup opens via Floating UI (auto-shifted to avoid the 380px sidebar) and Pin A's sidebar stays open.
- **Given** a popup is open and the per-pin sidebar is open and the global notes drawer is closed, **when** the user clicks empty canvas (not on a pin/popup/toolbar/sidebar/drawer), **then** all open popups close, the sidebar stays open, the drawer stays closed, and any selected-pin glow clears.
- **Given** the per-pin sidebar is open showing Pin A, **when** the user clicks the toolbar's notes tool, **then** the sidebar slides closed and the global notes drawer slides in (mutual exclusion).
- **Given** a popup is open with no notes content, **when** the user clicks Add notes, **then** the button transforms into a TipTap rich-text editor (bold / italic / lists / alignment), focused, and a `note_blocks` row with `nodeId` set is created on first commit.
- **Given** a popup with at least one media item, **when** the user clicks Add media and selects another file, **then** the popup shows a slide-deck carousel with Next/Prev and the Add media button stays visible above the carousel.
- **Given** a popup is open, **when** the user clicks Add audio, **then** a modal opens with three options (record live / upload mp3 / link to walkthrough master audio segment), where the third option is rendered but disabled with copy *"Available after Phase 5"* and the user can still pick option 1 or 2.
- **Given** the user clicks the toolbar's notes tool, **when** the global notes drawer slides in from the right, **then** it shows the walkthrough's single global notes (one `note_blocks` row with `walkthroughId` set, `nodeId = null`, `floorId = null`) editable via the same TipTap component as per-pin notes.
- **Given** the user has typed in a popup's title or notes editor and the auto-save Server Action has not yet returned success, **when** the user accidentally closes the popup (e.g. clicks empty canvas), **then** on reopening the popup for that node the typed-but-unsaved content is restored from `localStorage`, and on the next successful auto-save the `localStorage` draft key is deleted.
- **Given** the viewer is open with a multi-page PDF, **when** the user looks at the left rail, **then** the heading reads "Sheets" (not "Floors") and the body still lists each PDF page / image as a row with thumbnail and pin count.
- **Given** a walkthrough already has K nodes across all sheets, **when** the user places a new pin on any sheet, **then** the new pin's auto-name is `"Node ${K+1}"` and `K+1` reflects walkthrough-wide numbering (continuous across sheets).
- **Given** a pin is selected (no popup open) and any pin-interaction tool is active, **when** the user clicks empty canvas, **then** the pin's blue glow disappears (deselect) and no popup opens.
- **Given** the existing place-node banner at `walkthrough-viewer.tsx` line ~907, **when** Phase 3 ships, **then** the banner element is removed from the DOM (no `data-testid="place-node-banner"` element rendered in any tool mode).
- **Given** the pre-existing typecheck error at `walkthrough-viewer.tsx:1004` (`<ZoomControls onZoomPercentChange>`), **when** Phase 3 ships, **then** `pnpm tsc --noEmit` returns clean for `apps/web/`.

## DO NOT CHANGE

- `packages/shared/src/coords.ts`, `packages/shared/src/outbox.ts`, `packages/shared/src/__snapshots__/coords.test.ts.snap` — Locked Phase 1 contracts.
- `apps/web/src/utils/supabase/middleware.ts`, `apps/web/src/proxy.ts` — Next 16 session-refresh path.
- `apps/mobile/**` — Mobile pin parity is Phase 4.
- `apps/web/src/components/viewer/pdf-renderer.tsx`, `image-renderer.tsx`, `heic-renderer.tsx`, `asset-canvas.tsx`, `zoom-controls.tsx`, `use-pan-drag.ts`, `viewer-hotkeys.ts` — Phase 2 viewer locked. Pin overlay attaches via `data-page-key` only — no edits to these files.
- `supabase/migrations/` — Phase 3 should not need new schema migrations (`nodes`, `note_blocks`, `media_assets`, `audio_ranges` already exist). If the planner determines a column is needed (e.g., `walkthroughs.next_node_number` for the walkthrough-wide counter), this list becomes a waiver point — flag and confirm with user before adding.
- `.planning/phases/01-foundations-spikes/**`, `.planning/phases/02-web-viewer-shell-format-support/**` — Closeout artifacts. Read-only inputs.

## Waivers

- **2026-04-27 — TipTap dependency waiver (D-41).** PROJECT.md says "no new heavyweight dependencies without a clear reason." User approved adding TipTap (`@tiptap/react`, `@tiptap/starter-kit`, alignment extension) for per-pin and global notes rich-text editing. Justification: rich text is core to the Phase 3 UX the user described, and TipTap is the lightest credible option (~30–60 KB tree-shaken). Limited to Phase 3 — no other deps authorized this phase.
- **2026-04-27 — Phase 3 scope expansion.** Phase 3 grows beyond the original ROADMAP wording to include web-side photo/video upload, web-side audio recording + mp3 upload (record-live + upload-mp3 paths only; master-link path is greyed), TipTap rich text in popup + sidebar + drawer, slide-deck carousel for multi-media/multi-audio per pin, "Floors" → "Sheets" rail rename, and walkthrough-wide pin numbering. Confirmed by user during discuss-phase. Phase 4 (mobile parity) and Phase 5 (master audio + offline sync) scopes are unchanged.
- **2026-04-27 — Floating UI dependency.** If `@floating-ui/react` is not already in `package.json`, Phase 3 adds it. POP-07 implied this dep already; researcher confirms current state and adds if missing.

---

*Phase: 03-web-pin-layer-popup-sidebar-notes-drawer*
*Context gathered: 2026-04-27*
