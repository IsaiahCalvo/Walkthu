# Annotation And Anchor Model

Linear: KAL-131  
Status: Proposed spec, docs-only audit  
Scope: unified terminology and anchor model for annotations, pins, page regions, notes, transcripts, time ranges, and future TTS output.

## Product Decisions

1. A pin is the primary user-created place marker. It is still stored as a `nodes` row and is addressed by `nodeId`.
2. An annotation is user-visible markup or imported document markup. It must have a durable anchor, but it does not need to be a pin.
3. A note is content. It may be anchored to a pin, a page, a page region, transcript text, or a whole walkthrough. The current node note and walkthrough note cases are just two special cases.
4. A transcript cue is time-backed text. It can be selected by text range, by cue id, or by recording time range.
5. TTS content should be treated as generated media with source anchors. A TTS segment points back to the source note, transcript range, or page region that was spoken.
6. The user-facing model should say "Sheet" for floor-asset pages in the rail, but the engineering model should say `pageIndex` and keep it zero-based.
7. Imported PDF annotations should remain read-only/transient until the user explicitly saves or converts them. Once saved, they become app-owned annotations with a canonical page-region anchor and optional PDF-native metadata.

Open product calls:

- Whether replacing a floor asset should preserve old page-region anchors by page number only, or require an explicit remap flow.
- Whether imported PDF annotation edits should write back into the source PDF, or only create app-owned overlay annotations.
- Whether TTS v1 needs editable segment boundaries, or can derive them from source text chunks.

## Current System References

Pins:

- `packages/shared/src/coords.ts:1` defines canonical `pageIndex/xPct/yPct` as fractions in `[0..1]`, rounded to 4 decimals.
- `apps/web/src/components/viewer/pin-layer/pin-coords.ts:9` defines `CanonicalCoord`, and `tapToCanonical` converts `clientX/clientY` into `{ floorId, pageIndex, xPct, yPct }`.
- `apps/web/src/components/viewer/pin-layer/pin-coords.ts:54` renders pins as percent-of-page CSS `left/top`.
- `apps/web/src/components/viewer/pin-layer/pin-overlay.tsx:108` places nodes from a click, clamps them inside the page wrapper, and calls `createNodeAction`.
- `apps/web/src/components/viewer/pin-layer/pin.tsx:131` handles drag, converts pointer deltas through the page wrapper, and persists with `updateNodeAction`.
- `apps/web/src/app/actions/node-actions.ts:26` and `apps/web/src/app/actions/node-actions.ts:107` validate and persist `pageIndex/xPct/yPct`.
- `supabase/migrations/20260428101257_phase3_node_coord_shape_and_audio_kind.sql:12` added `page_index/x_pct/y_pct` to `public.nodes`.

Canvas strokes:

- `supabase/migrations/20260430213000_canvas_annotations.sql:22` defines `public.annotations` for `pen` and `highlighter` rows.
- `apps/web/src/app/actions/annotation-actions.ts:13` defines `AnnotationStroke` as `{ points: [{ xPct, yPct }], color, opacity, widthPx }`.
- `apps/web/src/components/viewer/stroke-layer/stroke-layer.tsx:242` converts pointer events into page-percent stroke points.
- `apps/web/src/components/viewer/stroke-layer/stroke-layer-model.ts:126` rounds stroke points before persistence.
- `apps/web/src/lib/walkthrough-read-model/details-annotations.ts:21` loads annotations by walkthrough and maps them by page.
- `apps/web/src/lib/walkthrough-read-model/details-mappers.ts:258` groups annotations by `${floorId ?? "all"}:${pageIndex}`.

Imported PDF annotations and search regions:

- `apps/web/src/components/viewer/pdf-imported-annotations.ts:25` defines transient `PdfImportedAnnotation` with `left/top/width/height` viewport pixels plus `originalRect`.
- `apps/web/src/components/viewer/pdf-imported-annotations.ts:115` maps PDF annotation rects through `convertToViewportRectangle`.
- `apps/web/src/components/viewer/pdf-imported-annotation-overlay.tsx:23` lets imported annotations be selected, moved, resized, and rotated in local overlay pixel space.
- `apps/web/src/components/viewer/pdf-base-scale-page.tsx:140` uses `${floorId}:${pageIndex}` as the page key for PDF pages.
- `apps/web/src/components/viewer/floor-rail-model.ts:46` defines search results with page rectangles and bounds.
- `apps/web/src/components/viewer/floor-rail-pdf.ts:83` builds search rectangles from PDF text item transforms.
- `apps/web/src/components/viewer/pdf-search-highlight-overlay.tsx:3` renders search highlights from page-local rectangles.

Selection:

- `apps/web/src/components/viewer/pin-layer/pin-state.ts:43` stores selected pin ids and selected annotation ids separately.
- `apps/web/src/components/viewer/pin-layer/pin-overlay.tsx:269` marquee-selects pins and stroke annotations on the same page.
- `apps/web/src/components/viewer/pin-layer/use-pin-layer-selection-events.ts:56` implements select-all across pins and available canvas annotations.
- `apps/web/src/components/viewer/stroke-layer/use-stroke-annotation-state.ts:85` dispatches `walkthrough.annotations.selection.changed`.
- `apps/web/src/components/viewer/pdf-imported-annotation-overlay-components.tsx:158` dispatches `walkthrough.pdfAnnotations.selection.changed` for imported PDF annotations.

Notes, audio, transcripts:

- `supabase/migrations/20260425153252_phase1_capture_schema.sql:141` defines notes with nullable `floor_id` and `node_id`.
- `supabase/migrations/20260425153252_phase1_capture_schema.sql:157` defines `note_links.selection` as JSONB, currently the closest existing general selection store.
- `apps/web/src/app/actions/node-actions.ts:237` upserts node notes.
- `apps/web/src/app/actions/node-actions.ts:311` upserts walkthrough notes.
- `apps/web/src/components/viewer/pin-layer/use-popup-notes.ts:30` autosaves per-pin notes.
- `apps/web/src/components/viewer/pin-layer/use-global-workspace-notes.ts:29` autosaves walkthrough-wide notes.
- `supabase/migrations/20260425153252_phase1_capture_schema.sql:206` defines `audio_ranges` for recording time ranges linked to nodes or media.
- `apps/web/src/app/actions/audio-actions.ts:488` attaches a node audio range with `recordingId/nodeId/startMs/endMs`.
- `supabase/migrations/20260503223000_transcript_cues.sql:1` defines `transcript_cues` with `start_ms/end_ms/text`.
- `packages/shared/src/transcript-cues.ts:1` defines the shared `TranscriptCue` shape.
- `apps/web/src/components/viewer/pin-layer/global-workspace-transcript.tsx:6` renders timed transcript cues and highlights by current audio time.

Viewer/page ownership:

- `apps/web/src/components/viewer/walkthrough-viewer-canvas-layer.tsx:105` mounts `PinLayer` and `StrokeLayer` over the same page wrappers.
- `apps/web/src/components/viewer/walkthrough-viewer.tsx:251` tracks `activePageKey`.
- `apps/web/src/components/viewer/use-active-page-observer.ts:61` observes `[data-page-key]` elements.
- `apps/web/src/components/viewer/pdf-base-scale-page.tsx:267` sets `data-page-key`, `data-page-index`, and page dimensions on the page shell.

## Canonical Terminology

| Term | Canonical meaning | Current equivalent |
| --- | --- | --- |
| Walkthrough | Top-level document/workspace | `public.walkthroughs` |
| Floor | Logical sheet set inside a walkthrough | `public.floors` |
| Floor asset | Source file or raster for a floor | `public.floor_assets` |
| Page | A zero-based page within a floor asset | `pageIndex`, `data-page-key` |
| Page key | Stable runtime key for a page | `${floorId}:${pageIndex}` |
| Pin | Durable point marker | `public.nodes` |
| Page point | A normalized point on a page | `{ floorId, pageIndex, xPct, yPct }` |
| Page region | One or more normalized rectangles or paths on a page | search rectangles, imported annotation boxes, stroke bounds |
| Annotation | App-owned visual markup anchored to document content | `public.annotations`, future imported PDF conversions |
| Note | Editable rich text content | `public.notes` |
| Transcript text | Text range inside a transcript | `public.transcripts`, `public.transcript_cues` |
| Time range | Recording-backed time span | `public.audio_ranges`, transcript cue times |
| Source anchor | Anchor that generated derived content | future TTS, summaries, action items |
| Fallback anchor | Less precise anchor used if the primary anchor cannot resolve | pin fallback for transcript/time ranges, page fallback for regions |

## Entity Ownership

| Entity | Current owner | Current anchor | Recommended canonical owner |
| --- | --- | --- | --- |
| Walkthrough note | `notes.walkthrough_id`, `node_id = null`, `floor_id = null` | Whole walkthrough | `document` anchor |
| Pin | `nodes` | `floor_id`, `page_index`, `x_pct`, `y_pct` | `pin` entity plus `page_point` fallback |
| Per-pin note | `notes.node_id` | Pin id only | `pin` anchor, with optional `note_text` subanchors for selections |
| Stroke annotation | `annotations` | `floor_id`, `page_index`, `stroke.points[]` | `page_region` anchor with path geometry |
| Imported PDF annotation | transient React state | PDF viewport pixels plus `originalRect` | `page_region` anchor plus `pdf_source_rect` metadata when saved |
| Search highlight | transient rail state | PDF viewport rectangles | transient `page_region` anchor, not persisted |
| Media asset | `media_assets.node_id` or null | Pin or walkthrough/global media | `pin` anchor for node media, `document` anchor for global media |
| Audio range | `audio_ranges.recording_id`, `node_id`, `start_ms/end_ms` | Time range, optionally pin-linked | `time_range` anchor plus `pin` fallback when `node_id` exists |
| Transcript cue | `transcript_cues.transcript_id`, `start_ms/end_ms`, `cue_index` | Time-backed text | `transcript_text` anchor plus `time_range` fallback |
| Meeting insight/action item | `transcript_insights.transcript_id`, `action_items.transcript_id` | Transcript-derived | `source_anchor` to transcript range or document if summary-wide |
| TTS segment | not implemented | none | generated media with `source_anchor` and `time_range` in generated audio |

## Anchor Envelope

Use one shared envelope everywhere anchors cross a module boundary:

```ts
type AnchorRef =
  | DocumentAnchor
  | PageAnchor
  | PagePointAnchor
  | PageRegionAnchor
  | PinAnchor
  | NoteTextAnchor
  | TranscriptTextAnchor
  | TimeRangeAnchor
  | TtsSegmentAnchor;

type AnchorBase = {
  version: 1;
  walkthroughId: string;
  label?: string;
  fallback?: AnchorRef;
};
```

Specific anchor shapes:

```ts
type DocumentAnchor = AnchorBase & {
  kind: "document";
};

type PageAnchor = AnchorBase & {
  kind: "page";
  floorId: string;
  pageIndex: number;
};

type PagePointAnchor = AnchorBase & {
  kind: "page_point";
  floorId: string;
  pageIndex: number;
  xPct: number;
  yPct: number;
};

type PageRegionAnchor = AnchorBase & {
  kind: "page_region";
  floorId: string;
  pageIndex: number;
  rects?: Array<{ xPct: number; yPct: number; wPct: number; hPct: number }>;
  paths?: Array<Array<{ xPct: number; yPct: number }>>;
  pdfSource?: {
    rects?: number[][];
    pageRotation?: 0 | 90 | 180 | 270;
    viewportScale?: number;
    subtype?: string;
    sourceAnnotationId?: string;
  };
};

type PinAnchor = AnchorBase & {
  kind: "pin";
  nodeId: string;
  fallback: PagePointAnchor;
};

type NoteTextAnchor = AnchorBase & {
  kind: "note_text";
  noteId: string;
  blockId?: string;
  startOffset?: number;
  endOffset?: number;
  fallback?: PinAnchor | DocumentAnchor | PageRegionAnchor;
};

type TranscriptTextAnchor = AnchorBase & {
  kind: "transcript_text";
  transcriptId: string;
  cueId?: string;
  cueIndex?: number;
  startOffset?: number;
  endOffset?: number;
  fallback?: TimeRangeAnchor;
};

type TimeRangeAnchor = AnchorBase & {
  kind: "time_range";
  recordingId: string;
  startMs: number;
  endMs?: number | null;
  fallback?: PinAnchor | TranscriptTextAnchor;
};

type TtsSegmentAnchor = AnchorBase & {
  kind: "tts_segment";
  ttsRunId: string;
  segmentIndex: number;
  generatedAudio: TimeRangeAnchor;
  source: NoteTextAnchor | TranscriptTextAnchor | PageRegionAnchor | DocumentAnchor;
};
```

Rules:

- `version` is required so JSONB anchors can evolve.
- `walkthroughId` is always present for RLS/debugging without joining.
- Use ids for durable ownership and normalized coordinates for spatial fallback.
- A fallback must be less precise, not a second competing source of truth.
- Do not store viewport pixels as the only durable location.

## Coordinate Rules

Canonical page coordinates:

- `pageIndex` is zero-based.
- `xPct`, `yPct`, `wPct`, and `hPct` are fractions in `[0, 1]`, not percentages from `0..100`.
- Values should be rounded to 4 decimals at persistence boundaries.
- Coordinates are measured against the visible page content box identified by `[data-page-key]`, before the outer viewer transform.
- The page key format is `${floorId}:${pageIndex}`. The `"all"` fallback used by old annotation grouping should not be used for new page-owned anchors.

Client conversion:

- Pointer to page point: use the page wrapper `getBoundingClientRect()` because it includes the active CSS transform. Then divide local `x/y` by rect `width/height`.
- Rendering page points: use CSS percent `left/top`.
- Rendering paths: multiply normalized points by the current page wrapper width/height.
- Marquee and selection bounds may use local pixels during the gesture, but persisted anchors must be normalized.

PDF-specific conversion:

- PDF.js rectangles are currently mapped into viewport pixels with `PDF_DPI_FACTOR` and later multiplied by `userScale`.
- Persisted PDF regions should store both normalized page-region coordinates and optional PDF-native `pdfSource.rects`.
- `originalRect` from imported PDF annotations should be metadata, not the app's only anchor.
- If page rotation becomes visible in persisted anchors, use the shared `toCanonical/fromCanonical` contract from `packages/shared/src/coords.ts`.

Time/text conversion:

- `startMs` and `endMs` are integer milliseconds.
- A closed time range uses `endMs > startMs`. An open live range may use `endMs: null`.
- Transcript text anchors should prefer `cueId` plus optional character offsets. If a cue id is missing, `cueIndex` is allowed as a fallback.
- TTS generated audio uses its own generated-audio `time_range`; it does not reuse source recording time unless reading from an existing recording.

## Selection And Interaction Rules

Tool ownership:

- `select` owns selection, marquee, move/resize handles, and Escape-to-clear.
- `place-node` owns empty page clicks and creates pins.
- `pen` and `highlighter` own stroke creation.
- `eraser` owns delete gestures on pins and stroke annotations.
- `pan` owns viewport drag and should not create or mutate anchors.

Selection model:

```ts
type SelectionRef =
  | { kind: "pin"; id: string; anchor: PinAnchor }
  | { kind: "annotation"; id: string; anchor: PageRegionAnchor }
  | { kind: "pdf_import"; id: string; anchor: PageRegionAnchor }
  | { kind: "note_text"; id: string; anchor: NoteTextAnchor }
  | { kind: "transcript_text"; id: string; anchor: TranscriptTextAnchor };
```

Expected behavior:

- Single click on a pin selects it. Double click opens the pin popup.
- Empty page click in `select` clears selection and closes popups.
- Escape clears the active selection set.
- Marquee selection can select pins and page annotations together.
- Left-to-right marquee means full containment. Right-to-left means crossing overlap. This matches current `marquee-selection.ts`.
- Imported PDF annotations should join the same selection event model after persistence. Until then, keep their ids namespaced as `pdf_import:<pageKey>:<sourceId>`.
- `Cmd/Ctrl+A` in the viewer should select all selectable anchors currently available to the viewer, not just pins.

Recommended event cleanup:

- Replace separate `walkthrough.annotations.selection.changed` and `walkthrough.pdfAnnotations.selection.changed` events with one `walkthrough.selection.changed` event.
- Event detail should be `{ selection: SelectionRef[] }`.
- Keep compatibility listeners for the old events while StrokeLayer and imported PDF overlays are migrated.

## Persistence Recommendations

Do not immediately collapse all domain tables. Keep the fast, product-specific tables and add a common anchor contract beside them.

Recommended shared code:

- Add `packages/shared/src/anchors.ts`.
- Export `AnchorRef`, validators, clamping helpers, and bounding-box helpers.
- Add tests for page point, page region, transcript text, time range, and fallback validation.

Recommended database approach:

1. Add a reusable `anchor jsonb` column to new cross-domain tables and future annotation rows.
2. Add an optional `public.content_anchors` table only for multi-entity links that cannot fit existing tables.
3. Keep `nodes.page_index/x_pct/y_pct` as canonical pin columns for query speed.
4. Keep `annotations.stroke` for stroke drawing, but add an anchor or derived bounds so non-stroke tooling can treat strokes as page regions.
5. Treat `note_links.selection` as legacy selection JSON. New note links should use the shared anchor envelope.

Possible `content_anchors` shape:

```sql
create table public.content_anchors (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  walkthrough_id uuid not null references public.walkthroughs(id) on delete cascade,
  entity_table text not null,
  entity_id uuid not null,
  anchor_kind text not null,
  anchor jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
```

Indexes:

- `(walkthrough_id, anchor_kind) where deleted_at is null`
- `(entity_table, entity_id) where deleted_at is null`
- `(walkthrough_id, ((anchor->>'floorId')), ((anchor->>'pageIndex'))) where anchor_kind in ('page', 'page_point', 'page_region') and deleted_at is null`

Migration plan:

1. Backfill pin anchors from `nodes.floor_id/page_index/x_pct/y_pct`.
2. Backfill stroke page-region anchors by computing a bounding rect from `annotations.stroke.points`, while keeping exact paths in `stroke`.
3. Convert imported PDF annotation persistence to app-owned annotations with `anchor.kind = "page_region"` and `pdfSource`.
4. Move `note_links.selection` payloads to the shared anchor envelope. Keep reading old selection JSON until all old rows are migrated.
5. Backfill `audio_ranges` into `time_range` anchors. Use `pin` fallback when `node_id` exists.
6. Backfill `transcript_cues` into `transcript_text` anchors. Use `time_range` fallback.
7. Add future `tts_runs` and `tts_segments` tables only when TTS ships; each segment stores a `TtsSegmentAnchor`.

## Compatibility Plan

Phase 1: shared adapters only

- Add pure helpers that convert current rows to `AnchorRef` without changing persistence.
- Keep current read-model exports unchanged.
- Add tests around adapter output for pins, strokes, cues, and audio ranges.

Phase 2: write optional anchors

- Update server actions to accept legacy fields and optional `anchor`.
- Persist both old columns and new anchor JSON for new rows.
- Use generated anchors in logs and client events, but keep old events alive.

Phase 3: selection unification

- Add a selection controller that owns `SelectionRef[]`.
- Bridge current pin reducer, stroke selection, and imported PDF selection into the controller.
- Keep reducer fields `selectedPinIds` and `selectedAnnotationIds` as derived or compatibility state until callers are migrated.

Phase 4: imported PDF conversion

- Add a "convert imported annotation" action.
- Store normalized page-region coordinates and PDF-native source metadata.
- Do not write back to the PDF file in this phase.

Phase 5: notes and transcript links

- Replace ad hoc note selection payloads with `AnchorRef`.
- Let notes attach to page regions and transcript ranges, not only pins and walkthroughs.

Phase 6: cleanup

- Remove `"all"` page-key writes for new annotations.
- Drop legacy `x/y` reads after all renderers use `xPct/yPct`.
- Remove compatibility events after all consumers read `walkthrough.selection.changed`.

## Follow-Up Implementation Slices

1. Shared anchor type package
   - Owns `packages/shared/src/anchors.ts` and tests.
   - No database changes.

2. Read-model anchor adapters
   - Owns `apps/web/src/lib/walkthrough-read-model/*`.
   - Adds derived anchors to internal view models, but keeps public shapes stable.

3. Selection event bridge
   - Owns one pin-layer selection module and one stroke-layer selection module.
   - Adds `walkthrough.selection.changed` without removing old events.

4. Annotation bounds adapter
   - Owns stroke-layer model helpers.
   - Computes page-region bounds for existing strokes.

5. Imported PDF persistence design
   - Owns PDF imported annotation modules and annotation server action design.
   - Converts transient viewport-pixel state to normalized anchors.

6. Database migration
   - Owns `supabase/migrations/*`.
   - Adds optional anchor storage and backfill SQL.
   - Should not combine with UI refactors.

7. Notes anchor links
   - Owns notes actions and note-link read/write paths.
   - Lets notes target page regions and transcript text.

8. Transcript and TTS source anchors
   - Owns transcript actions, transcript cue helpers, and future TTS tables.
   - Adds source-anchor tracking for generated speech.

## Risks And Blockers

- Runtime code is changing in parallel. This spec references the current dirty working tree, including untracked split modules.
- The current imported PDF annotation overlay edits transient state only. Persistence semantics need a product decision.
- Page anchors currently assume stable floor asset page order. Asset replacement and page insertion require a remap policy.
- TTS is not implemented in the inspected codebase, so TTS anchors are a forward-looking model.
