# PDF Viewer Audit — Survey (Survey-BetaSafeS2) vs Walkthrough
_Date: 2026-07-01. Produced by a 15-agent comparative audit (map → 8 dimensions → adversarial critique → gap fill). Survey repo: `/Users/isaiahcalvo/Desktop/Survey-BetaSafeS2`._

## Headline findings

1. **Neither app runs embedpdf in production.** Both installed it; both rejected it. Survey's spike notes (`src/prototype/NOTES.md`) record why: worker engine needs COOP/COEP headers MSAL forbids, ~4.8GB heap at extreme zoom. Survey's production renderer is an **owned pdf.js pipeline** (`PdfjsViewerContainer.jsx`); Walkthrough's is **react-pdf/pdfjs** (`pdf-renderer.tsx`). **Do not switch engines — port techniques.**
2. **Survey's speed is latency engineering, not a faster engine.** Survey re-rasters 110ms after the last zoom tick (SETTLE_MS=110 + 160ms glide), paints double-buffered canvases directly, keeps a 256MB LRU raster cache, and uses a viewport-sized DetailTile above 2.5× base scale. Walkthrough waits **~980ms** (800ms transform React sync + 180ms registry settle), then PNG-encodes every sharp bitmap through `canvas.toBlob → objectURL → <img>` on a concurrency-1 queue. That delta is the entire perceived speed difference.
3. **Walkthrough has the better data foundation.** Per-stroke Supabase rows with optimistic add/tombstone, normalized percent coordinates, typed/tested modules. Survey persists whole-canvas Fabric JSON blobs per page. Strategy everywhere: **keep Walkthrough's data chassis, port Survey's interaction mechanics.**
4. **Survey's 34k-line `PDFViewer.jsx` and 9.6k-line `PageAnnotationLayer.jsx` are not liftable.** Port only the pure modules (they are genuinely framework-free and portable): `annotationLocalHistory.js`, `geometryEraser.js`, `marqueeSelection.js`, `svgTransformMath.js`, `svgBoundingBox.js`, `handleStyle.js`, `bookmarkReorderUtils.js`, `pdfAnnotationsPdfLib.js`, `pdfAnnotationImporter.js`, `undoRedoHotkeys.js`.

## Verdicts by dimension

| # | Dimension | Winner | Effort | Gist |
|---|-----------|--------|--------|------|
| 1 | Rendering/zoom speed | Survey | Medium | Port settle timing, direct canvas compositing, DetailTile, queue concurrency 2–4, LRU cache |
| 2 | Pan + marquee | Survey (narrowly) | Medium | Walkthrough's tested marquee core stays; add Escape-cancel, true-shape containment, group-move |
| 3 | Draw/highlight/erase | Survey | Medium | Keep SVG+per-stroke DB model; port geometry eraser (martinez), smoothing, drag-erase, color/width controls |
| 4 | Shapes + PDF fidelity | Survey | Medium | Walkthrough has ZERO shape tools and no PDF write-back; port pdf-lib writer/importer modules |
| 5 | Undo/redo | Survey | Medium | Walkthrough has NONE. Port only the inverse-action engine lane, not the four-stack interleave |
| 6 | Bookmarks sidebar | Survey | Medium | Rail shell already cloned; port @dnd-kit projection tree (depth preview, auto-expand, ghost) |
| 7 | Text search | Survey (precision only) | Medium | Panel ~90% ported already; gap is highlight geometry accuracy |
| 8 | Selection/transform handles | Survey | **Large** | Port SVG selection system + rotation pill; must solve raster-ghosting + persistence |

## Per-dimension notes

### 1. Rendering/zoom speed (FIRST TO SHIP)
Walkthrough already has the right live-gesture architecture (compositor-only CSS transform, cursor-anchored, monotonic base scales, IntersectionObserver windows). Fix the tail:
- Bypass `TRANSFORM_REACT_SYNC_DELAY_MS=800` (`use-viewer-transform-session.ts:40`) **for raster settle only** — schedule commitSettle ~110–180ms after the last zoom input from the transform ref. The 800ms React sync also feeds session persistence and page navigation; do not shorten those.
- Delete the `toBlob` PNG path (`use-pdf-sharp-page-bitmap.ts:31`, tiles) — composite canvases/ImageBitmaps directly.
- Replace 24MP full-page sharp bitmap with viewport-sized detail tile (Survey's DetailTile pattern).
- Render queue (`pdf-render-queue.ts`) concurrency 2–4 with generation cancels.
- Optional: byte-bounded LRU raster cache (Survey: 256MB) + `bitmap.close()`.
- **Preserve**: ADAPTIVE_DPR_THRESHOLD / MAX_BITMAP_PX / MAX_FULL_PAGE_SHARP_BITMAP_PIXELS clamps; `[data-page-key]` DOM contract; overlay alignment in `pdf-base-scale-overlays.tsx`; perf telemetry.

### 2. Pan + marquee
Walkthrough marquee math is pure/tested (`pin-layer/marquee-selection.ts`, same AutoCAD window/crossing semantics — it was ported from Survey Phase 19). Gaps: Escape-cancel mid-drag, true-shape window containment (bbox-only today), group-move on drag inside multi-selection union bbox, touch/middle-mouse pan. Survey's 3.5k-line RegionSelectionTool: **defer** unless a spaces/regions feature lands.

### 3. Draw / highlight / erase
Do NOT lift Fabric. Port into `stroke-layer/`:
- `geometryEraser.js` (529 lines, only dep martinez-polygon-clipping): true cookie-cutter partial erase → stroke becomes filled outline polygon. Convert to pixel space per page rect (percent space distorts eraser circles), re-normalize after.
- Drag-erase with radius cursor, partial/entire modes; smoothing (Catmull-Rom or perfect-freehand) in `stroke-path.ts`; toolbar color/width pickers.
- Schema: `AnnotationStroke` needs an outline-polygon variant; erase = atomic replace (1 row → N fragments) in one server action; batch to avoid write storms.
- Known Walkthrough gaps: eraser is click-whole-stroke only, no smoothing, hardcoded pen #000 2px / highlighter #fde047 0.4 12px, optimistic strokes unerasable until server id lands.

### 4. Shapes + real PDF annotations
Walkthrough: no rect/ellipse/line/arrow/callout anywhere; imported-annotation edits are ephemeral React state; **no pdf-lib, no write-back, no export**. Survey writes genuine PDF 1.7 annot dicts (Square/Circle/Line/Ink/FreeText/Polygon/PolyLine/Highlight) via `pdfAnnotationsPdfLib.js` with lossless re-import (`pdfAnnotationImporter.js`, 3.4k lines) and dedupe on edit (`removeMatchingNativePdfAnnotation`). Port those modules to a TS package; add Supabase shape records; explicit pct→page-point conversion (Y-flip!) at export. Note: Survey's production pipeline is `pdfAnnotationsPdfLib`, NOT the cleaner but zero-caller `pdfNativeExport` bake — use the latter's adapter architecture, the former's behavior. Survey writes no /AP appearance streams. **Bug to avoid**: Survey's export does no /Rotate compensation — baked annotations transpose on rotated pages.

### 5. Undo/redo
Walkthrough: nothing, anywhere (no Cmd+Z handler; erase is instantly destructive; plugin-history dep is dead weight). Port Survey's ONE good lane: `annotationLocalHistory.js` pure inverse-action engine (diff/invert/apply, owner-filtered, 100-cap) → TS, generalized to `annotation:*/node:*`. Wrap existing server-action choke points in a `commit()` recording inverses; replay through existing optimistic primitives. Port `undoRedoHotkeys.js` predicates verbatim. Server needs id-stable restore (accept client id or undelete). Batch commands for eraser sweeps/multi-delete. Do NOT port the legacy full-snapshot lane or the four-stack interleave.

### 6. Bookmarks sidebar (exact-copy request)
Walkthrough's rail shell already visually matches; the panel internals don't. Port `bookmarkReorderUtils.js` → TS; rewrite panel around @dnd-kit (versions already match): pointer-X→depth projection (24px steps, clamped between neighbor depths), 420ms auto-expand of hovered collapsed folders + auto-recollapse, drag-collapse with child-count badge, 240ms animations, clamping modifier, inline rename/page inputs, add-child, group modals. Keep `use-floor-rail-bookmarks.ts` as data layer (same flat parentId/order shape; one-write persistence is better than Survey's O(n)). Map hex → RAIL_* tokens. Watch: React 19 strict-mode double-effects vs Survey's setTimeout choreography; sheetNumber vs pageIds mapping.

### 7. Text search
Panel/UX ~90% there (multi-floor search is actually better than Survey). Gap: highlight rects use average glyph advance — misaligned mid-string. Port Survey's canvas measureText prefix-ratio tier + ascent/padding heuristics into `buildRectanglesForMatch` (`floor-rail-pdf.ts`; keep the 96/72 basis — Survey constants assume scale-1). Add Esc-clear, ref-bound listeners, memoized rows, rect budgets (Survey: 140 matches/900 rects per page). Skip the ink-scan tier (scrapes `<img>`s we don't have) and note pdfjs 5.x has TextLayer class, not renderTextLayer.

### 8. Selection/transform handles (BIGGEST JOB)
Survey's active system is **SVG, not Fabric**: `SVGSelectionOverlay.jsx` (dashed bbox, 4 shadowed corner circles, 4 edge pills, rotation handle w/ connector, zoom-invariant via clamped sqrt(inverseScale)), `RotationInputField.jsx` (the rotation pill: live degrees, typed input, hover-intent timers), `useSVGInteraction.js` (4.4k-line state machine: move/resize/rotate, group transforms around union center, shift 45°/15° snapping, aspect-lock).
Walkthrough's overlay has handles + tested math but is **visually dead**: annotation pixels are baked into the page raster, the overlay moves an invisible box, edits are unpersisted useState, resize ignores rotation.
Port: pure math modules → TS; overlay + pill as TSX; slim transform hook (move/resize/rotate/group branches only, drop callout/counter special cases). **Must solve**: (a) raster ghosting — selected annotations need live SVG repaint + suppression/mask of their baked raster copy; (b) persistence via server action; (c) inverseScale wiring across userScale × zoom-layer transform. Strokes (already live SVG) are the natural first target, imported PDF annots second.

## Cross-cutting gaps the critic found

- **Text select/copy**: Walkthrough disables the text layer entirely (`renderTextLayer={false}`); no text-select tool exists. Survey's `PdfjsTextLayer.jsx` pattern (transparent spans, tool-gated) is the port target.
- **No web export/print path**: Walkthrough has no pdf-lib, no download flow, no print CSS. Survey's export logic is portable (pdf-lib, renderer-side) but its save is Electron-gated; Survey already demonstrates browser-native Blob+anchor download and hidden-iframe blob print — copy those patterns.
- **Realtime**: Survey has live Yjs sync/presence/owner-scoped collab undo; Walkthrough hydrates once per page load, server-actions only. Not in scope now, but undo design must filter by author from day one so it doesn't preclude collab later.
- **Mobile coupling is moot** (correction): react-native-pdf is in apps/mobile's package.json but never imported; mobile renders no PDFs today. Stroke-schema changes don't break a mobile viewer that doesn't exist.
- **Rotated pages**: both viewers are rotation-safe on screen; the export port must add /Rotate compensation (Survey's doesn't — known defect).

## Agreed sequence

1. **Speed** — settle latency + decode path + concurrency + detail tile (medium) ← _in progress_
2. **Selection handles + rotation pill** — incl. visible edits + persistence (large)
3. **Draw/highlight/erase upgrades** — partial erase, smoothing, styles (medium)
4. **Undo/redo** — inverse-action engine over all annotation/node ops (medium)
5. **Bookmarks** — exact Survey panel port (medium)
6. **Search highlight precision** + Esc/perf polish (medium)
7. **Shapes + real PDF export** — pdf-lib package, shape tools, web download (medium-large)
8. Backlog: text select/copy tool, marquee gaps (Escape-cancel, group-move), print.

Each item ships alone; Isaiah tests before the next starts.
