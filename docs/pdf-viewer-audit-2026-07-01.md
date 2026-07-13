# PDF Viewer Audit — Survey vs Walkthru

_Original audit: 2026-07-01. KAL-331 port disposition: 2026-07-13._

The original comparative audit used Survey-BetaSafeS2 as design input. It is
historical evidence, not a current instruction to replace Walkthru's viewer.
KAL-329 subsequently shipped the instant shell, progressive first canvas, and
stable mixed-page geometry that every raster change below must preserve.

## KAL-331 stranded-commit disposition

| `cb382fc` area | Disposition on current `master` |
| --- | --- |
| Base-scale overlay `<img>` paths | Ported as direct canvas hosts; data attributes and page geometry stay unchanged. |
| Base-scale page hook call | Ported only the obsolete `initialBaseScale` removal; KAL-329 base-canvas and near-viewport gates stay authoritative. |
| Tile lifecycle helpers | Ported from object-URL revocation to post-detach canvas release. |
| Raster canvas host | Ported with pre-paint canvas adoption. |
| Full-page sharp cap | Ported at 2.5×; the viewport tile owns deeper zoom. |
| Shared render queue | Ported with bounded concurrency of three. |
| High-fidelity tile hook | Ported direct compositing, 150 ms interaction idle, stale cancellation, and deterministic release; target-only raster metadata cannot restart queued detail work. |
| Renderer registry | Adapted to the current identity/generation snapshot API; live-transform settle does not bypass stale-handle protection. |
| Sharp-page hook | Ported direct compositing and render-window eviction; offscreen pages do not retain full-page canvases. |
| Transform-session change | Ported as an invariant comment only; the 800 ms React/session sync remains intact. |
| Old object-URL tests | Rejected as superseded; equivalent canvas ownership tests replace them. |
| Old registry harness | Rejected as incompatible with KAL-329 registration identities; live-settle coverage uses the current API. |
| Audit text | Preserved below as historical rationale; current implementation/status is recorded in this section. |

## Headline findings from the original audit

1. Neither app used EmbedPDF in production. Survey's production renderer was
   an owned pdf.js pipeline; Walkthru's was react-pdf/pdf.js. The recommendation
   was to port focused techniques, not switch engines.
2. Survey's perceived speed came from latency engineering: last-input settle,
   direct double-buffered canvases, bounded caching, and a viewport-sized detail
   tile. At audit time Walkthru waited for an 800 ms React transform sync plus a
   180 ms settle, PNG-encoded sharp rasters, and serialized them on one queue.
3. Walkthru had the stronger data foundation: normalized coordinates, typed
   modules, per-stroke rows, and optimistic/tombstone behavior. That data model
   should remain while interaction techniques are ported selectively.
4. Survey's oversized viewer and annotation components were not liftable.
   Framework-independent math and lifecycle ideas were the useful source.

## Rendering and zoom recommendation

The viewer already had the right live-gesture architecture: compositor-only
CSS transforms, cursor anchoring, monotonic base scales, and viewport render
windows. The audit recommended fixing the latency tail:

- Settle raster fidelity 110–180 ms after the last zoom/pan input from the live
  transform ref. Do not shorten delayed React state used by persistence and
  navigation.
- Remove `canvas.toBlob → objectURL → <img>` from sharp-page and tile swaps.
- Keep a bounded full-page backdrop and use a viewport-sized detail tile for
  deep zoom.
- Allow two to four pdf.js raster tasks concurrently, with generation-based
  cancellation.
- Release retained raster memory deterministically as pages leave the render
  window.
- Preserve bitmap/DPR clamps, `[data-page-key]`, overlay alignment, and fidelity
  telemetry.

KAL-331 implements these items without editing KAL-329's page-geometry,
renderer-document, tab-shell, or close ownership lanes.

## Other historical gaps (outside KAL-331)

The audit also identified possible future work. None is part of this raster
port:

- Pan/marquee: Escape cancellation, true-shape containment, group movement,
  and additional pointer modes.
- Draw/highlight/erase: smoothing, geometry-aware partial erase, drag erase,
  and style controls while retaining per-stroke persistence.
- Shapes/PDF fidelity: shape tools, genuine PDF annotation write-back, export,
  and correct `/Rotate` compensation.
- Undo/redo: an author-filtered inverse-action engine over existing mutation
  boundaries rather than whole-document snapshots.
- Bookmarks: projected-depth drag/drop, hover expansion, and richer editing.
- Text search: more precise glyph geometry plus result/rectangle budgets.
- Selection transforms: visible live repaint, persistence, group transforms,
  rotation, and suppression of baked raster ghosts.
- Text selection, web export/print, and realtime collaboration remained broader
  product gaps.

## Historical sequencing recommendation

1. Rendering/zoom latency and raster ownership — KAL-331 lane.
2. Selection handles and rotation with visible, persisted edits.
3. Draw/highlight/erase upgrades.
4. Undo/redo.
5. Bookmark interactions.
6. Search-highlight precision.
7. Shapes and real PDF export.

Each lane should keep a disjoint write set and ship with its own tests and QA.
