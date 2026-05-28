"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  memo,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type CSSProperties,
} from "react";
import type { PinLayerAction } from "./pin-layer/pin-state";
import type { AudioRecordingRecord, WalkthroughDetails } from "@/lib/walkthroughs";
import type { AccountPlan } from "@/lib/account-plan";
import type { UserPreferences } from "@/lib/user-preferences";
import { addFloorPlanAction } from "@/app/actions";
import { ViewerTopBar } from "./viewer-top-bar";
import { FloorRail } from "./floor-rail";
import { NodeDock } from "./node-dock";
import { ViewerToolbar, type ToolId } from "./viewer-toolbar";
import { ZoomControls, type ZoomMode } from "./zoom-controls";
import { AssetCanvas } from "./asset-canvas";
import type { PdfRendererHandle } from "./pdf-renderer";
import { usePanDrag } from "./use-pan-drag";
import {
  getViewerToolHotkey,
  isSpacePanHotkey,
  shouldIgnoreViewerHotkeyTarget,
} from "./viewer-hotkeys";
import { PinLayer } from "./pin-layer";
import { StrokeLayer } from "./stroke-layer/stroke-layer";
import { deriveSheetEntries, type RailSearchResult } from "./floor-rail-model";
import { ViewerModeProvider, type ViewerMode } from "./viewer-mode";
import { recordViewerPerfEvent } from "./viewer-perf-telemetry";

type Props = {
  initialData: WalkthroughDetails;
  isActive?: boolean;
  accountPlan?: AccountPlan;
  transcriptionMode?: UserPreferences["transcriptionMode"];
  nodeToolbarVisibleCount?: number;
  /**
   * SHARE-01 — viewer rendering mode. Defaults to "edit" so existing call
   * sites (the owner /walkthroughs/[id] page) don't have to opt in. The
   * /shared/<token> public route passes "readonly" along with share-link
   * metadata so the top bar can render the lock banner with expiry text.
   */
  mode?: ViewerMode;
  shareCreatedAt?: string | null;
  shareExpiresAt?: string | null;
};

type ViewerTransform = { tx: number; ty: number; scale: number };

type ViewerSessionSnapshot = {
  activeTool?: ToolId;
  zoomMode?: ZoomMode;
  activePageKey?: string | null;
  transform?: ViewerTransform;
  updatedAt?: number;
};

const VIEWER_SESSION_STORAGE_PREFIX = "walkthrough.viewerSession.v1:";

const MIN_SCALE = 0.25;
// Plan 02-26 — raised 4 → 5 so the user can zoom up to 500% (was 400%).
// All wheel-zoom, button-zoom, and rasterize-cap clamp through this.
// `zoom-controls.tsx` displays `Math.round(scale * 100) + "%"` with no
// upper cap — at scale=5 it naturally shows "500%".
// Plan 02-29 — dropped 15 → 7. At DPR=2 + PDF_DPI_FACTOR=4/3 + Chrome's
// 16384-px canvas limit, US Letter rasterizes crisp up to ~7.1×; past that
// the bitmap CSS-upscales = visible blur. Capping at 7 means the ceiling is
// the fidelity-edge, not a crash-edge.
// Plan 02-30 — raised 7 → 14 (1400%) by introducing ADAPTIVE DPR in
// pdf-renderer.tsx. Below pageBaseScale = 7 we keep DPR=2 (HiDPI
// oversampling, bitmap ≤ 11424 px on US-Letter); at/above 7 we drop
// DPR to 1, so the bitmap pixel count at 14× is identical to the 7×
// DPR=2 ceiling (≈ 11424 px, sub-16384 ✓). The bitmap budget gets
// re-spent: Plan 02-29 spent it on raw resolution at every zoom; Plan
// 02-30 spends it on zoom RANGE. Crispness extends from 7× to 14×;
// Drawboard tops out at 1250% so 1400% gives ≈ 1.5× their headroom.
// Direct typed zoom now supports the requested 1400% ceiling.
const MAX_SCALE = 14;
const MAX_SETTLED_RASTER_SCALE = MAX_SCALE;
// Plan 02-25 — split sensitivity by gesture. Mouse-wheel notches send
// `deltaY ≈ 100` per click; trackpad pinch fires many small events with
// `|deltaY| ∈ [5, 35]`. Plan 02-18's single `0.001` constant was tuned
// for the wheel-notch path — applied to pinch deltas it produces 0.5%–
// 3.4% per-event factors, which feels like molasses to the user. The
// pinch constant is 10× the mouse constant so a typical pinch
// trajectory maps to roughly the same total zoom multiplier as a
// mouse-wheel session moving the same distance.
const WHEEL_ZOOM_SENSITIVITY_MOUSE = 0.00145;
const WHEEL_ZOOM_SENSITIVITY_PINCH = 0.0125;
// |deltaY| < 50 → pinch. |deltaY| ≥ 50 → mouse-wheel. Per-event (not
// per-session) so a user alternating between trackpad and mouse routes
// each event correctly.
const PINCH_DELTA_THRESHOLD = 50;

// Plan 02-23 — fixed scale passed to the AssetCanvas / PdfRenderer chain.
// The OUTER zoom layer transform is the single source of truth for user-
// visible scale; the inner per-page Plan 02-15 BASE_SCALE rasterize stays
// at the natural rendered size. So pageWrappers receive `scale = 1` —
// they render at their natural width/height, the outer transform scales
// the whole layer uniformly.
const PAGE_LAYOUT_SCALE = 1;

// Plan 02-24 — debounce after the user stops zooming before we bump the
// per-page rasterization fidelity.
// Plan 02-25 — dropped 300 → 150 ms after the user reported the wait
// felt noticeably slow. The debounce only adds latency to "user has
// stopped" detection; the rasterize cost itself is dominated by PDF.js
// (which we can't speed up directly). 150 ms is still longer than
// typical input bursts so we shouldn't fire a rasterize mid-zoom.
// Plan 02-26 — settle now updates ONLY the pages currently visible in
// the viewport ± 1 neighbour, instead of every page in every floor. The
// renderer (pdf-renderer.tsx) owns per-page state and exposes
// `commitSettle(targetScale)` via an `onReady` registration callback;
// the viewer's settle effect calls into the registered handles.
// Keep fidelity catch-up out of the active wheel-zoom window so the
// compositor-scaled old bitmap stays visible until the gesture has settled.
const RASTERIZE_SETTLE_MS = 180;

// Thin PDF linework can look broken at fit-page / zoomed-out sizes because
// the browser is shrinking a rasterized canvas into fewer screen pixels.
// Keep this modest: it only bumps visible PDF pages at <= 100% zoom, so the
// viewer gets better floor-plan readability without making every page heavy.
const LOW_ZOOM_DETAIL_RASTER_SCALE = 2.2;
const WHEEL_PAN_SPEED = 1.35;
const WHEEL_SHIFT_PAN_SPEED = 1.6;
const WHEEL_DELTA_LINE_PX = 40;
const VIEWER_INTERACTION_EVENT = "walkthrough:viewer-interaction";
const PAN_FRAME_MONITOR_IDLE_MS = 250;
const ENABLE_VIEWER_DEBUG_LOGS = false;
let viewerInteractionRafId: number | null = null;

const viewerEditorialStyle = {
  color: "var(--text-primary)",
} satisfies CSSProperties;

function clamp(value: number, min: number, max: number): number {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isToolId(value: unknown): value is ToolId {
  return (
    value === "select" ||
    value === "pan" ||
    value === "place-node" ||
    value === "pen" ||
    value === "highlighter" ||
    value === "eraser"
  );
}

function isZoomMode(value: unknown): value is ZoomMode {
  return (
    value === "fit-page" ||
    value === "fit-width" ||
    value === "fit-height" ||
    value === "custom"
  );
}

function readViewerSession(walkthroughId: string): ViewerSessionSnapshot | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(
      `${VIEWER_SESSION_STORAGE_PREFIX}${walkthroughId}`,
    );
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (!isRecord(parsed)) return null;
    const snapshot: ViewerSessionSnapshot = {};
    if (isToolId(parsed.activeTool)) snapshot.activeTool = parsed.activeTool;
    if (isZoomMode(parsed.zoomMode)) snapshot.zoomMode = parsed.zoomMode;
    if (typeof parsed.activePageKey === "string" || parsed.activePageKey === null) {
      snapshot.activePageKey = parsed.activePageKey;
    }
    if (isRecord(parsed.transform)) {
      const { tx, ty, scale } = parsed.transform;
      if (isFiniteNumber(tx) && isFiniteNumber(ty) && isFiniteNumber(scale)) {
        snapshot.transform = {
          tx,
          ty,
          scale: clamp(scale, MIN_SCALE, MAX_SCALE),
        };
      }
    }
    if (isFiniteNumber(parsed.updatedAt)) snapshot.updatedAt = parsed.updatedAt;
    return Object.keys(snapshot).length ? snapshot : null;
  } catch {
    return null;
  }
}

function writeViewerSession(
  walkthroughId: string,
  snapshot: ViewerSessionSnapshot,
) {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(
      `${VIEWER_SESSION_STORAGE_PREFIX}${walkthroughId}`,
      JSON.stringify({ ...snapshot, updatedAt: Date.now() }),
    );
  } catch {
    // Session cache is an optimization; private mode / quota should not break viewing.
  }
}

function rasterTargetForDisplayScale(displayScale: number): number {
  if (displayScale <= 1) {
    return Math.max(displayScale, LOW_ZOOM_DETAIL_RASTER_SCALE);
  }
  return Math.min(displayScale, MAX_SETTLED_RASTER_SCALE);
}

function normalizeWheelDelta(delta: number, deltaMode: number, pageSize: number): number {
  if (deltaMode === WheelEvent.DOM_DELTA_LINE) return delta * WHEEL_DELTA_LINE_PX;
  if (deltaMode === WheelEvent.DOM_DELTA_PAGE) return delta * pageSize;
  return delta;
}

function roundMetric(value: number): number {
  return Math.round(value * 100) / 100;
}

function notifyViewerInteraction() {
  if (viewerInteractionRafId !== null) return;
  viewerInteractionRafId = window.requestAnimationFrame(() => {
    viewerInteractionRafId = null;
    window.dispatchEvent(new Event(VIEWER_INTERACTION_EVENT));
  });
}

// Plan 02-25 — pan bounds. Centralized clamp applied by every transform
// mutator (wheel zoom, wheel pan, mouse pan-drag, button zoom, jump-to-
// page, initial center). Without this, `tx, ty` were unbounded and the
// user could pan content fully off-screen.
//
// Geometry (per axis, X shown — Y symmetric). The zoom layer's transform
// is `translate(tx, ty) scale(s)` with `transform-origin: 0 0`. Its
// scaled content occupies the viewport-local rectangle
//   x ∈ [tx, tx + naturalW * s]
//
// Rule:
//   - If `contentW <= viewportW`: center → `tx = (viewportW - contentW) / 2`.
//     User cannot pan along this axis (every state-update re-centers).
//   - Else: clamp `tx ∈ [viewportW - contentW, 0]`. Right edge of content
//     touches right edge of viewport at the lower bound; left edge of
//     content touches left edge of viewport at the upper bound.
//
// `layerNaturalW/H = 0` means the layer hasn't measured yet (mount race
// before ResizeObserver fires) — pass-through so the initial-centering
// effect can land a real value first.
function clampTransform(
  raw: { tx: number; ty: number; scale: number },
  viewportW: number,
  viewportH: number,
  layerNaturalW: number,
  layerNaturalH: number,
): { tx: number; ty: number; scale: number } {
  if (
    layerNaturalW <= 0 ||
    layerNaturalH <= 0 ||
    viewportW <= 0 ||
    viewportH <= 0
  ) {
    return raw;
  }
  const contentW = layerNaturalW * raw.scale;
  const contentH = layerNaturalH * raw.scale;
  const tx =
    contentW <= viewportW
      ? (viewportW - contentW) / 2
      : Math.min(0, Math.max(viewportW - contentW, raw.tx));
  const ty =
    contentH <= viewportH
      ? (viewportH - contentH) / 2
      : Math.min(0, Math.max(viewportH - contentH, raw.ty));
  return { tx, ty, scale: raw.scale };
}

function deriveFormatLabel(details: WalkthroughDetails): string {
  const formats = new Set<string>();
  for (const floor of details.floors) {
    for (const asset of floor.floor_assets) {
      formats.add(asset.format);
    }
  }
  if (formats.size === 0) return "";
  if (formats.size === 1) {
    const only = [...formats][0]?.toUpperCase() ?? "";
    return only === "JPEG" ? "JPG" : only;
  }
  return "Mixed";
}

export const WalkthroughViewer = memo(function WalkthroughViewer({
  initialData,
  isActive = true,
  accountPlan = "free",
  transcriptionMode = "auto",
  nodeToolbarVisibleCount = 6,
  mode = "edit",
  shareCreatedAt = null,
  shareExpiresAt = null,
}: Props) {
  const initialViewerSessionRef = useRef<ViewerSessionSnapshot | null | undefined>(
    undefined,
  );
  if (initialViewerSessionRef.current === undefined) {
    initialViewerSessionRef.current = readViewerSession(initialData.id);
  }
  const initialViewerSession = initialViewerSessionRef.current;
  const [name, setName] = useState(initialData.name);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const [titleError, setTitleError] = useState<string | null>(null);
  const [activeTool, setActiveTool] = useState<ToolId>(
    () => initialViewerSession?.activeTool ?? "select",
  );
  const [selectedTemplateId, setSelectedTemplateId] = useState<string | null>(
    initialData.templates[0]?.id ?? null,
  );
  // Default state is `null` — meaning "Default node" is the active dock tile.
  // The user explicitly picks a template category to override; we never auto-
  // switch them off Default (was a bug — the auto-pick effect re-selected the
  // first category on every render, making Default unselectable).
  const [selectedNodeTypeId, setSelectedNodeTypeId] = useState<string | null>(null);
  const [activeRecordingId, setActiveRecordingId] = useState<string | null>(
    initialData.activeRecording?.id ?? null,
  );
  const [activeRecordingPausedAt, setActiveRecordingPausedAt] = useState<string | null>(
    initialData.activeRecording?.paused_at ?? null,
  );
  // Recordings completed by RecordingToggle since the viewer mounted. Merged
  // with `initialData.audioRecordings` when feeding GlobalWorkspacePanel so a
  // freshly-stopped session appears in the right-rail Audio tab without
  // needing a route refresh (the TabShell lift means the viewer never
  // re-mounts on tab switch, so the server-fetched initial list is frozen).
  const [completedRecordingsThisSession, setCompletedRecordingsThisSession] =
    useState<AudioRecordingRecord[]>([]);
  // Recordings the user has soft-deleted via the global Audio panel. The
  // server-fetched `initialData.audioRecordings` is read-only, so we filter
  // by id when we hand it down to GlobalWorkspacePanel + PlaybackTimeline.
  const [deletedRecordingIds, setDeletedRecordingIds] = useState<Set<string>>(
    () => new Set(),
  );
  const mergedAudioRecordings = useMemo(() => {
    const merged = [
      ...initialData.audioRecordings,
      ...completedRecordingsThisSession,
    ];
    if (deletedRecordingIds.size === 0) return merged;
    return merged.filter((rec) => !deletedRecordingIds.has(rec.id));
  }, [
    initialData.audioRecordings,
    completedRecordingsThisSession,
    deletedRecordingIds,
  ]);
  const latestCompletedRecording = useMemo(() => {
    // Most recent ended_at wins. The server's initial latestCompletedRecording
    // could be older than what the user just finished this session, AND the
    // user could have deleted whichever was previously latest.
    const initialLatest = initialData.latestCompletedRecording;
    const candidates: AudioRecordingRecord[] = [
      ...(initialLatest && !deletedRecordingIds.has(initialLatest.id)
        ? [initialLatest]
        : []),
      ...completedRecordingsThisSession.filter(
        (rec) => !deletedRecordingIds.has(rec.id),
      ),
    ];
    return candidates.reduce((latest, rec) => {
      if (!latest || (rec.ended_at && rec.ended_at > (latest.ended_at ?? ""))) {
        return rec;
      }
      return latest;
    }, null as AudioRecordingRecord | null);
  }, [
    initialData.latestCompletedRecording,
    completedRecordingsThisSession,
    deletedRecordingIds,
  ]);
  const activeToolRef = useRef<ToolId>(activeTool);
  const spacePanRestoreToolRef = useRef<ToolId | null>(null);
  const notesRailRootId = `viewer-notes-rail-root-${initialData.id}`;
  const pinSidebarRootId = `viewer-pin-sidebar-root-${initialData.id}`;

  // Plan 07 — ref that PinLayer populates with its dispatch function.
  // walkthrough-viewer uses it to dispatch DRAWER_TOGGLED when the notes toolbar button is clicked.
  const pinLayerDispatchRef = useRef<Dispatch<PinLayerAction> | null>(null);

  // Phase 5 Plan 02 — ref that <PlaybackTimeline> populates with a seek-by-
  // node-id callback. PinLayer reads this via PIN_PLAYBACK_SEEK requests so
  // the user can click a pin during playback to jump the playhead to that
  // pin's audio_ranges start. Null until the timeline mounts (e.g. when no
  // recording exists yet).
  const playbackSeekRef = useRef<((nodeId: string) => void) | null>(null);

  // Plan 02-23 — virtual canvas. The viewer is a fixed-overflow viewport
  // (no native scroll, no scrollbars) that hosts a single zoom layer. All
  // pan AND zoom are encoded as one CSS transform on that layer:
  //   transform: translate(tx, ty) scale(scale)
  //
  // State is just `{ tx, ty, scale }`. There is no committedScale /
  // displayScale split, no scroll geometry to clamp against, no settle /
  // commit / re-rasterize cycle. Wheel zoom updates all three atomically
  // via the cursor-anchor formula. Pan-drag updates tx/ty by the mouse
  // delta. Plan 02-19's transform-only zoom remains; what changes is
  // that the OUTER container is now non-scrolling, so there is no
  // browser-clamp pathology for the cursor-anchor newTx to bump into.
  //
  // Why this fixes the user's reported settle jump completely: the jump
  // was the gap between (predicted reachable post-commit scrollLeft) and
  // (actual browser-clamped post-commit scrollLeft). Plans 02-21 / 02-22
  // tried to make the prediction tighter; the user reported the jump
  // persisted. Here there is no scroll, no clamp, no commit — the
  // transform IS the source of truth and can take any value. The doc
  // point under the cursor stays mathematically pinned through the
  // entire zoom trajectory.
  //
  // Origin chain for wheel:
  //   - Plan 02-10: `{ passive: false }` listener inside useEffect for
  //     SSR safety.
  //   - Plan 02-18: rAF coalesce + exponential delta.
  //   - Plan 02-19: setTranslate + setScale per cursor-anchor formula.
  //   - Plan 02-23 (this plan): collapse committedScale/displayScale
  //     into one `scale`; eliminate native scroll entirely.
  //
  // Origin chain for pan:
  //   - Plan 02-10: usePanDrag mutated el.scrollLeft / scrollTop.
  //   - Plan 02-23: usePanDrag now drives a `(dx, dy)` callback the
  //     consumer applies to its transform-translate state.
  const [transform, setTransform] = useState<{
    tx: number;
    ty: number;
    scale: number;
  }>(() => initialViewerSession?.transform ?? { tx: 0, ty: 0, scale: 1 });

  // Mirror for the rAF wheel handler so it reads fresh state without
  // stale-closure drift. Updated in the SAME setState batch.
  const transformRef = useRef(transform);
  const panFrameMonitorRef = useRef<{
    rafId: number | null;
    idleTimer: number | null;
    lastAt: number;
    worstFrameMs: number;
  }>({
    rafId: null,
    idleTimer: null,
    lastAt: 0,
    worstFrameMs: 0,
  });
  const zoomPerfRef = useRef({
    lastAt: 0,
    lastScale: transform.scale,
  });
  const scrollPerfRef = useRef({
    lastAt: 0,
  });

  // Plan 02-24 — committed PDF rasterization fidelity. Drawboard pattern.
  // Each PDF page rasterizes its bitmap at `naturalW × naturalH ×
  // baseScale` pixels; the inner wrapper in pdf-renderer.tsx applies
  // `transform: scale(1 / baseScale)` to bring the bitmap back to a
  // natural-size CSS box. The OUTER zoom layer's transform: scale(s)
  // then handles all user-visible zoom.
  //
  // We RATCHET UP only — once a page's bitmap is rasterized at high B,
  // going back to low display zoom keeps the high-fidelity bitmap (CSS
  // downscale is sharp by definition). Avoids re-rasterizing on every
  // zoom-out for no UX win.
  //
  // Plan 02-26 — `baseScale` is now PER-PAGE, owned by the renderer
  // (pdf-renderer.tsx). The viewer no longer holds a single number; it
  // registers each renderer's imperative handle on mount via the
  // `onReady` callback and on settle calls `commitSettle(targetScale)`
  // on every registered handle. The renderer decides which page indices
  // to update (visible ± 1 neighbour). Bitmap memory cap follows from
  // MAX_SCALE — at B=5 a US Letter page (with DPR cap = 2) is
  // 612 × 792 × 5 × 2 = 6120 × 7920 ≈ 194 MB worst case, but only the
  // visible window pays this cost; off-screen pages stay at their prior
  // (lower) base scale.
  const pdfRendererHandlesRef = useRef<Map<string, PdfRendererHandle>>(
    new Map(),
  );
  const handleRendererReady = useCallback(
    (floorId: string, handle: PdfRendererHandle | null) => {
      const map = pdfRendererHandlesRef.current;
      if (handle) {
        map.set(floorId, handle);
        handle.commitSettle(
          Math.min(
            rasterTargetForDisplayScale(transformRef.current.scale),
            MAX_SCALE,
          ),
        );
      } else {
        map.delete(floorId);
      }
    },
    [],
  );

  const [zoomMode, setZoomMode] = useState<ZoomMode>(
    () => initialViewerSession?.zoomMode ?? "fit-page",
  );
  const [pdfPageCounts, setPdfPageCounts] = useState<Record<string, number>>(
    {},
  );
  // Tracks the visible sheet for rail selection and bookmark defaults.
  const [activePageKey, setActivePageKey] = useState<string | null>(
    () => initialViewerSession?.activePageKey ?? null,
  );
  const [searchResults, setSearchResults] = useState<RailSearchResult[]>([]);
  const [activeSearchResultId, setActiveSearchResultId] = useState<string | null>(null);
  const searchResultsByPage = useMemo(() => {
    const grouped: Record<string, RailSearchResult[]> = {};
    for (const result of searchResults) {
      (grouped[result.sheetKey] ??= []).push(result);
    }
    return grouped;
  }, [searchResults]);
  const sheetEntries = useMemo(
    () => deriveSheetEntries(initialData.floors, initialData.nodes, pdfPageCounts),
    [initialData.floors, initialData.nodes, pdfPageCounts],
  );
  const activeSheetEntry =
    sheetEntries.find((entry) => entry.key === activePageKey) ?? sheetEntries[0] ?? null;

  // Plan 02-06 FIX 3 + Plan 02-07 FIX 3: hidden file input feeds the empty-
  // state Add-floor button. We submit a real <form action={addFloorPlanAction}>;
  // React 19 sets encType="multipart/form-data" automatically when `action` is
  // a function, so we DO NOT specify it manually (doing so produces a console
  // warning: "Cannot specify a encType ... React provides those automatically").
  // Picking a file synchronously submits the form and Next 16 handles the
  // server-driven revalidation + redirect back to the same page.
  const emptyStateFormRef = useRef<HTMLFormElement>(null);
  const emptyStateFileRef = useRef<HTMLInputElement>(null);

  // Plan 02-23 — viewport (fixed overflow, no scroll) and zoom layer
  // (single transform target). Pan-drag attaches to the viewport;
  // wheel-zoom attaches to the viewport.
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const zoomLayerRef = useRef<HTMLDivElement | null>(null);
  const transformSyncTimerRef = useRef<number | null>(null);

  // Initial-centering bookkeeping. Centers the zoom layer horizontally
  // inside the viewport once the layer measures non-zero width (e.g.,
  // after the first PDF page mounts). Tracks via ResizeObserver so a
  // layer width change (e.g., second floor lands and is wider) re-runs
  // centering. Once the user manipulates the transform (pan, wheel,
  // button), centering becomes "sticky" — we set a flag so we don't
  // fight user input.
  const userMovedRef = useRef(Boolean(initialViewerSession?.transform));

  const applyLiveTransform = useCallback((next: ViewerTransform) => {
    transformRef.current = next;
    userMovedRef.current = true;
    const layer = zoomLayerRef.current;
    if (layer) {
      layer.style.transform = `translate(${next.tx}px, ${next.ty}px) scale(${next.scale})`;
    }
    if (transformSyncTimerRef.current !== null) {
      window.clearTimeout(transformSyncTimerRef.current);
    }
    transformSyncTimerRef.current = window.setTimeout(() => {
      transformSyncTimerRef.current = null;
      setTransform((prev) =>
        prev.tx === next.tx && prev.ty === next.ty && prev.scale === next.scale
          ? prev
          : next,
      );
    }, 800);
  }, []);

  useEffect(() => {
    return () => {
      if (transformSyncTimerRef.current !== null) {
        window.clearTimeout(transformSyncTimerRef.current);
      }
    };
  }, []);

  // Plan 02-25 — natural (pre-transform) size of the zoom layer's
  // content. Read inside transform mutators so `clampTransform` knows
  // the content extent. Updated by the existing initial-centering
  // useLayoutEffect's ResizeObserver. Stored in a ref (not state) to
  // avoid extra re-renders on size change. The OUTER zoom layer's
  // transform doesn't affect `offsetWidth/Height` (CSSOM measures the
  // pre-transform box) so `layer.offsetWidth/Height` is exactly the
  // natural content size we need.
  const layerNaturalRef = useRef<{ w: number; h: number }>({ w: 0, h: 0 });
  const viewportSizeRef = useRef<{ w: number; h: number }>({ w: 0, h: 0 });

  const formatLabel = deriveFormatLabel(initialData);
  const floorCount = initialData.floors.length;
  const nodeCount = initialData.nodes.length;
  const isEmpty = floorCount === 0;
  const activeRecordingForUi =
    activeRecordingId === null
      ? null
      : {
          ...(initialData.activeRecording ?? {
            id: activeRecordingId,
            duration_ms: null,
            storage_path: null,
            started_at: "",
            ended_at: null,
            paused_duration_ms: 0,
          }),
          paused_at: activeRecordingPausedAt,
        };

  // If the active template selection is invalid (e.g. template was deleted),
  // fall back to the first available template. We DO NOT auto-pick a
  // category — `selectedNodeTypeId === null` means "Default node" is active,
  // which is a legitimate user choice surfaced by the dock's Default tile.
  useEffect(() => {
    if (initialData.templates.length === 0) return;
    const stillValid = initialData.templates.some((t) => t.id === selectedTemplateId);
    if (stillValid) return;
    setSelectedTemplateId(initialData.templates[0]?.id ?? null);
    setSelectedNodeTypeId(null);
  }, [initialData.templates, selectedTemplateId]);

  // If the active category was deleted server-side, fall back to Default.
  useEffect(() => {
    if (!selectedNodeTypeId) return;
    const found =
      initialData.templates.some((t) =>
        t.nodeTypes.some((nt) => nt.id === selectedNodeTypeId),
      ) || initialData.nodeTypes.some((nt) => nt.id === selectedNodeTypeId);
    if (!found) setSelectedNodeTypeId(null);
  }, [initialData.nodeTypes, initialData.templates, selectedNodeTypeId]);

  useEffect(() => {
    activeToolRef.current = activeTool;
  }, [activeTool]);

  const stopPanFrameMonitor = useCallback(() => {
    const monitor = panFrameMonitorRef.current;
    if (monitor.rafId !== null) {
      cancelAnimationFrame(monitor.rafId);
      monitor.rafId = null;
    }
    if (monitor.idleTimer !== null) {
      window.clearTimeout(monitor.idleTimer);
      monitor.idleTimer = null;
    }
    if (ENABLE_VIEWER_DEBUG_LOGS) {
      console.log("[pan:fps]", {
        worstFrameMs: Math.round(monitor.worstFrameMs * 10) / 10,
        inputBlockedOrDelayed: monitor.worstFrameMs > 80,
        scale: transformRef.current.scale,
      });
    }
    monitor.lastAt = 0;
    monitor.worstFrameMs = 0;
  }, []);

  const startPanFrameMonitor = useCallback(() => {
    const monitor = panFrameMonitorRef.current;
    if (monitor.idleTimer !== null) window.clearTimeout(monitor.idleTimer);
    monitor.idleTimer = window.setTimeout(
      stopPanFrameMonitor,
      PAN_FRAME_MONITOR_IDLE_MS,
    );
    if (monitor.rafId !== null) return;
    monitor.lastAt = performance.now();
    const tick = (now: number) => {
      monitor.worstFrameMs = Math.max(monitor.worstFrameMs, now - monitor.lastAt);
      monitor.lastAt = now;
      monitor.rafId = requestAnimationFrame(tick);
    };
    monitor.rafId = requestAnimationFrame(tick);
  }, [stopPanFrameMonitor]);

  useEffect(() => {
    return () => stopPanFrameMonitor();
  }, [stopPanFrameMonitor]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      writeViewerSession(initialData.id, {
        activeTool,
        zoomMode,
        activePageKey,
        transform,
      });
    }, 100);
    return () => window.clearTimeout(timer);
  }, [activeTool, activePageKey, initialData.id, transform, zoomMode]);

  const handleTitleSaved = useCallback((newName: string, ts: number) => {
    setName(newName);
    setSavedAt(ts);
    setTitleError(null);
  }, []);

  const handleTitleError = useCallback((reason: string) => {
    setTitleError(reason);
  }, []);

  const handlePagesLoaded = useCallback(
    (floorId: string, pageCount: number) => {
      setPdfPageCounts((prev) =>
        prev[floorId] === pageCount
          ? prev
          : { ...prev, [floorId]: pageCount },
      );
    },
    [],
  );

  // Plan 02-23 — jumping to a page no longer scrolls a native container.
  // Instead, compute the page's offset within the zoom layer and set the
  // transform's `(tx, ty)` to position that offset at the viewport's
  // top-left (with a small top inset). User can then pan/zoom from
  // there. Falls back to a no-op if the target node isn't mounted.
  const preparePdfPage = useCallback((floorId: string, pageIndex: number) => {
    const target = Math.min(
      rasterTargetForDisplayScale(transformRef.current.scale),
      MAX_SCALE,
    );
    pdfRendererHandlesRef.current.get(floorId)?.preparePage(pageIndex, target);
  }, []);

  const handleJump = useCallback((floorId: string, pageIndex: number) => {
    const layer = zoomLayerRef.current;
    const viewport = viewportRef.current;
    if (!layer || !viewport) return;

    setActivePageKey(`${floorId}:${pageIndex}`);
    preparePdfPage(floorId, pageIndex);
    const target =
      (document.querySelector(
        `[data-page-key="${floorId}:${pageIndex}"]`,
      ) as HTMLElement | null) ??
      (document.querySelector(
        `[data-testid="asset-canvas"][data-floor-id="${floorId}"]`,
      ) as HTMLElement | null);
    if (!target) return;

    // Offset of target within the zoom layer's coordinate space (pre-
    // transform). Walk offsetParent chain up to the layer.
    let offsetTop = 0;
    let offsetLeft = 0;
    let node: HTMLElement | null = target;
    while (node && node !== layer) {
      offsetTop += node.offsetTop;
      offsetLeft += node.offsetLeft;
      node = node.offsetParent as HTMLElement | null;
    }

    setTransform((prev) => {
      // Place the target at viewport's top-left with a small inset.
      // viewport coord = offsetX * scale + tx ⇒ tx = inset - offsetX * scale.
      const TOP_INSET = 24;
      const LEFT_INSET = 0; // horizontal centering preserved by below.
      const newTx =
        viewport.clientWidth / 2 - (offsetLeft + target.offsetWidth / 2) * prev.scale;
      const newTy = TOP_INSET - offsetTop * prev.scale;
      // Plan 02-25 — clamp jump-to-page result.
      const raw = { tx: newTx + LEFT_INSET, ty: newTy, scale: prev.scale };
      const vw = viewport.clientWidth;
      const vh = viewport.clientHeight;
      const lw = layerNaturalRef.current.w;
      const lh = layerNaturalRef.current.h;
      const next = clampTransform(raw, vw, vh, lw, lh);
      transformRef.current = next;
      userMovedRef.current = true;
      return next;
    });
    notifyViewerInteraction();
  }, [preparePdfPage]);

  const handleJumpToSearchResult = useCallback(
    (result: RailSearchResult) => {
      setActiveSearchResultId(result.id);
      setActivePageKey(result.sheetKey);
      preparePdfPage(result.floorId, result.pageIndex);
      if (!result.bounds) {
        handleJump(result.floorId, result.pageIndex);
        return;
      }

      const layer = zoomLayerRef.current;
      const viewport = viewportRef.current;
      const target = document.querySelector(
        `[data-page-key="${result.sheetKey}"]`,
      ) as HTMLElement | null;
      if (!layer || !viewport || !target) {
        handleJump(result.floorId, result.pageIndex);
        return;
      }

      let offsetTop = 0;
      let offsetLeft = 0;
      let node: HTMLElement | null = target;
      while (node && node !== layer) {
        offsetTop += node.offsetTop;
        offsetLeft += node.offsetLeft;
        node = node.offsetParent as HTMLElement | null;
      }

      const prev = transformRef.current;
        const nextScale = clamp(Math.max(prev.scale, 1.5), MIN_SCALE, MAX_SCALE);
        const matchCenterX = offsetLeft + result.bounds!.centerX;
        const matchCenterY = offsetTop + result.bounds!.centerY;
        const raw = {
          tx: viewport.clientWidth / 2 - matchCenterX * nextScale,
          ty: viewport.clientHeight / 2 - matchCenterY * nextScale,
          scale: nextScale,
        };
        const next = clampTransform(
          raw,
          viewport.clientWidth,
          viewport.clientHeight,
          layerNaturalRef.current.w,
          layerNaturalRef.current.h,
        );
      applyLiveTransform(next);
      setZoomMode("custom");
    },
    [applyLiveTransform, handleJump, preparePdfPage],
  );

  const handlePageNumberChange = useCallback(
    (pageNumber: number) => {
      const entry = sheetEntries.find((item) => item.sheetNumber === pageNumber);
      if (entry) handleJump(entry.floorId, entry.pageIndex);
    },
    [handleJump, sheetEntries],
  );

  useEffect(() => {
    const viewport = viewportRef.current;
    const layer = zoomLayerRef.current;
    if (!viewport || !layer || isEmpty) return;

    const visible = new Map<string, { ratio: number; top: number }>();
    const chooseActive = () => {
      let bestKey: string | null = null;
      let bestRatio = 0;
      let bestTop = Infinity;
      for (const [key, value] of visible) {
        if (
          value.ratio > bestRatio ||
          (value.ratio === bestRatio && value.top < bestTop)
        ) {
          bestKey = key;
          bestRatio = value.ratio;
          bestTop = value.top;
        }
      }
      if (bestKey) setActivePageKey(bestKey);
    };

    const observer = new IntersectionObserver(
      (observed) => {
        for (const entry of observed) {
          const key = entry.target.getAttribute("data-page-key");
          if (!key) continue;
          if (entry.isIntersecting) {
            visible.set(key, {
              ratio: entry.intersectionRatio,
              top: entry.boundingClientRect.top,
            });
          } else {
            visible.delete(key);
          }
        }
        chooseActive();
      },
      {
        root: viewport,
        threshold: [0, 0.1, 0.25, 0.5, 0.75, 1],
      },
    );

    const nodes = layer.querySelectorAll<HTMLElement>("[data-page-key]");
    nodes.forEach((node) => observer.observe(node));
    return () => observer.disconnect();
  }, [isEmpty, pdfPageCounts, initialData.floors]);

  // Plan 02-23 — center the zoom layer horizontally inside the viewport
  // on first mount AND whenever the layer's natural size changes
  // (e.g., a PDF finishes loading and the layer width grows). Stops
  // re-centering once the user moves the transform.
  // Plan 02-25 — also track viewport size + layer natural size in refs
  // for `clampTransform`. ResizeObserver fires for both targets.
  useLayoutEffect(() => {
    const viewport = viewportRef.current;
    const layer = zoomLayerRef.current;
    if (!viewport || !layer) return;

    const measure = () => {
      const layerW = layer.offsetWidth;
      const layerH = layer.offsetHeight;
      const viewportW = viewport.clientWidth;
      const viewportH = viewport.clientHeight;
      layerNaturalRef.current = { w: layerW, h: layerH };
      viewportSizeRef.current = { w: viewportW, h: viewportH };
      return { layerW, layerH, viewportW, viewportH };
    };

    const recenter = () => {
      const { layerW, layerH, viewportW, viewportH } = measure();
      if (userMovedRef.current) return;
      if (layerW === 0 || viewportW === 0) return;
      // Plan 02-25 — funnel through clampTransform. When layerW <=
      // viewportW the helper centers; otherwise the user-moved branch
      // is what matters and we stay at tx=0 with top inset (which
      // clampTransform will then enforce).
      const TOP_INSET = 24;
      const raw = {
        tx: Math.max(0, (viewportW - layerW) / 2),
        ty: TOP_INSET,
        scale: 1,
      };
      const next = clampTransform(raw, viewportW, viewportH, layerW, layerH);
      transformRef.current = next;
      setTransform(next);
    };
    recenter();

    // ResizeObserver fires when the layer's bounding box changes (PDF
    // pages mount and land their natural size, image loads, etc.) OR
    // when the viewport itself resizes (window resize, sidebar toggle).
    const ro = new ResizeObserver(recenter);
    ro.observe(layer);
    ro.observe(viewport);
    return () => ro.disconnect();
  }, []);

  // Plan 02-23 — telemetry: log every transform state change in dev so
  // we can audit pan/zoom behavior without instrumenting each call site.
  useEffect(() => {
    if (!ENABLE_VIEWER_DEBUG_LOGS) return;
    console.log("[zoom:state]", {
      tx: transform.tx,
      ty: transform.ty,
      scale: transform.scale,
    });
  }, [transform]);

  // Plan 02-24 / 02-26 — settle re-rasterize. After the user stops
  // zooming for `RASTERIZE_SETTLE_MS`, fire `commitSettle(targetScale)`
  // on every registered PdfRenderer handle. Each renderer holds its
  // own per-page `pageBaseScales` map and updates ONLY the page indices
  // that are currently visible in the viewport ± 1 neighbour (Plan
  // 02-26). Off-screen pages keep their prior base scale; the next
  // settle after the user scrolls bumps them.
  //
  // Cancels if the user zooms again within the window — only one
  // commitSettle per settle.
  //
  // We trigger on every `transform.scale` change but the renderer is
  // idempotent: pages whose current base scale already meets/exceeds
  // `targetScale` are no-ops (Plan 02-26 ratchet-up logic). So zooming
  // OUT also fires here but produces no rasterize work.
  useEffect(() => {
    if (!isActive) return;
    const target = Math.min(
      rasterTargetForDisplayScale(transform.scale),
      MAX_SCALE,
    );
    const timer = setTimeout(() => {
      const handles = pdfRendererHandlesRef.current;
      for (const handle of handles.values()) {
        handle.commitSettle(target);
      }
    }, RASTERIZE_SETTLE_MS);
    return () => clearTimeout(timer);
  }, [isActive, transform.scale]);

  // Plan 02-23 — button zoom path (+, −, fit). Anchors at viewport
  // center — same UX as Plans 02-19/20/22. Cursor-anchor formula
  // applied to viewport center: doc point at viewport-center stays at
  // viewport-center across the scale change.
  const applyZoomButton = useCallback(
    (computeNext: (oldScale: number) => number) => {
      const viewport = viewportRef.current;
      if (!viewport) return;
      const cw = viewport.clientWidth;
      const ch = viewport.clientHeight;
      const cx = cw / 2;
      const cy = ch / 2;

      const prev = transformRef.current;
      const newScale = clamp(
        computeNext(prev.scale),
        MIN_SCALE,
        MAX_SCALE,
      );
      if (newScale === prev.scale) return;
        // Cursor-anchor at viewport center. Doc-coord under center =
        // (cx - tx) / scale; new tx places that doc-coord back under
        // center at newScale: newTx = cx - docX * newScale.
        const docX = (cx - prev.tx) / prev.scale;
        const docY = (cy - prev.ty) / prev.scale;
        // Plan 02-25 — clamp button-zoom result. When zooming OUT
        // through the viewport size threshold the helper centers the
        // content; when zooming IN at a content edge it pushes the
        // result back to the in-bounds region.
        const raw = {
          tx: cx - docX * newScale,
          ty: cy - docY * newScale,
          scale: newScale,
        };
        const lw = layerNaturalRef.current.w;
        const lh = layerNaturalRef.current.h;
        const next = clampTransform(raw, cw, ch, lw, lh);
        if (
          ENABLE_VIEWER_DEBUG_LOGS &&
          (next.tx !== raw.tx || next.ty !== raw.ty)
        ) {
          console.log("[pan:clamp]", {
            source: "zoom-button",
            rawTx: raw.tx,
            rawTy: raw.ty,
            clampedTx: next.tx,
            clampedTy: next.ty,
            contentW: lw * newScale,
            contentH: lh * newScale,
            viewportW: cw,
            viewportH: ch,
          });
      }
      notifyViewerInteraction();
      applyLiveTransform(next);
      const now = performance.now();
      const elapsedMs = Math.max(1, now - (zoomPerfRef.current.lastAt || now));
      const previousSampleScale = zoomPerfRef.current.lastScale;
      zoomPerfRef.current = { lastAt: now, lastScale: newScale };
      recordViewerPerfEvent("zoom", {
        source: "button-or-typed",
        percentZoom: Math.round(newScale * 100),
        scale: roundMetric(newScale),
        previousScale: roundMetric(prev.scale),
        deltaPercent: roundMetric((newScale - prev.scale) * 100),
        zoomSpeedPercentPerSecond: roundMetric(
          ((newScale - previousSampleScale) * 100) / (elapsedMs / 1000),
        ),
      });
    },
    [applyLiveTransform],
  );

  const onZoomIn = useCallback(() => {
    applyZoomButton((s) => s * 1.2);
    setZoomMode("custom");
  }, [applyZoomButton]);
  const onZoomOut = useCallback(() => {
    applyZoomButton((s) => s / 1.2);
    setZoomMode("custom");
  }, [applyZoomButton]);
  const onZoomPercentChange = useCallback(
    (percent: number) => {
      applyZoomButton(() => percent / 100);
      setZoomMode("custom");
    },
    [applyZoomButton],
  );
  const onFitPage = useCallback(() => {
    applyZoomButton(() => 1);
    setZoomMode("fit-page");
  }, [applyZoomButton]);
  const onFitWidth = useCallback(() => {
    applyZoomButton(() => 1.5);
    setZoomMode("fit-width");
  }, [applyZoomButton]);
  const onFitHeight = useCallback(() => {
    applyZoomButton(() => 1);
    setZoomMode("fit-height");
  }, [applyZoomButton]);

  useEffect(() => {
    const restoreSpacePanTool = () => {
      const restoreTool = spacePanRestoreToolRef.current;
      if (!restoreTool) return;
      spacePanRestoreToolRef.current = null;
      activeToolRef.current = restoreTool;
      setActiveTool(restoreTool);
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (shouldIgnoreViewerHotkeyTarget(event.target)) return;

      if (isSpacePanHotkey(event.key, event.code)) {
        event.preventDefault();
        if (event.repeat) return;
        if (spacePanRestoreToolRef.current || activeToolRef.current === "pan") {
          return;
        }
        spacePanRestoreToolRef.current = activeToolRef.current;
        activeToolRef.current = "pan";
        setActiveTool("pan");
        return;
      }

      if (event.altKey || event.ctrlKey || event.metaKey) return;

      const nextTool = getViewerToolHotkey(event.key);
      if (!nextTool) return;
      event.preventDefault();
      spacePanRestoreToolRef.current = null;
      activeToolRef.current = nextTool;
      setActiveTool(nextTool);
    };

    const onKeyUp = (event: KeyboardEvent) => {
      if (!isSpacePanHotkey(event.key, event.code)) return;
      event.preventDefault();
      restoreSpacePanTool();
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", restoreSpacePanTool);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", restoreSpacePanTool);
    };
  }, []);

  // Plan 02-23 — wheel zoom (ctrl/meta) with cursor anchor on the virtual
  // canvas. No clamp, no prediction, no settle. Doc point under cursor
  // stays pinned through the scale change.
  // Plan 02-24 — wheel-without-modifier now PANS the virtual canvas
  // (vertical default, shift = horizontal, trackpad deltaX for two-
  // finger horizontal). Plan 02-23 made the viewport `overflow:hidden`
  // (no native scroll), so without this branch the wheel was a no-op.
  // Pan and zoom each have their own rAF coalesce accumulator so a
  // mid-stream modifier flip routes cleanly.
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;

    // Zoom accumulator (ctrl/meta + wheel).
    // Plan 02-25 — multiplicative coalesce. Each wheel event computes
    // its own factor `exp(-deltaY * sensitivity)` where sensitivity
    // depends on the gesture (pinch vs wheel — see PINCH_DELTA_THRESHOLD).
    // Per-event factors multiply into `pendingFactor`; the rAF flush
    // applies it once: `newScale = clamp(prev.scale * pendingFactor)`.
    // Plan 02-18 used a single sum-of-deltas `pendingDeltaY` here, but
    // that requires a single sensitivity at flush time which can't
    // express per-event mode switching.
    let pendingFactor = 1;
    let pendingClientX = 0;
    let pendingClientY = 0;
    let pendingEventAt = 0;
    let zoomRafId: number | null = null;
    let applyLogCounter = 0;
    let zoomFrameRafId: number | null = null;
    let zoomFrameLastAt = 0;
    let zoomWorstFrameMs = 0;
    let zoomIdleTimer: number | null = null;

    // Plan 02-24 — pan accumulator (wheel without ctrl/meta).
    let pendingPanDx = 0;
    let pendingPanDy = 0;
    let panRafId: number | null = null;

    const stopZoomFrameMonitor = () => {
      if (zoomFrameRafId !== null) {
        cancelAnimationFrame(zoomFrameRafId);
        zoomFrameRafId = null;
      }
      if (ENABLE_VIEWER_DEBUG_LOGS) {
        console.log("[zoom:fps]", {
          worstFrameMs: Math.round(zoomWorstFrameMs * 10) / 10,
          inputBlockedOrDelayed: zoomWorstFrameMs > 80,
          scale: transformRef.current.scale,
        });
      }
      zoomFrameLastAt = 0;
      zoomWorstFrameMs = 0;
    };

    const startZoomFrameMonitor = () => {
      if (zoomIdleTimer !== null) window.clearTimeout(zoomIdleTimer);
      zoomIdleTimer = window.setTimeout(stopZoomFrameMonitor, 650);
      if (zoomFrameRafId !== null) return;
      zoomFrameLastAt = performance.now();
      const tick = (now: number) => {
        zoomWorstFrameMs = Math.max(zoomWorstFrameMs, now - zoomFrameLastAt);
        zoomFrameLastAt = now;
        zoomFrameRafId = requestAnimationFrame(tick);
      };
      zoomFrameRafId = requestAnimationFrame(tick);
    };

    const applyPending = () => {
      zoomRafId = null;
      if (pendingFactor === 1) return;
      const factor = pendingFactor;
      pendingFactor = 1;
      const cx = pendingClientX;
      const cy = pendingClientY;
      const inputDelayMs = pendingEventAt
        ? Math.round((performance.now() - pendingEventAt) * 10) / 10
        : 0;

      const viewport = viewportRef.current;
      if (!viewport) return;
      const rect = viewport.getBoundingClientRect();
      // Cursor in viewport-local pixel coords (origin = viewport top-
      // left, scale = 1, NOT post-transform — that's the whole point;
      // there's no scroll to add in).
      const localX = cx - rect.left;
      const localY = cy - rect.top;

      const prev = transformRef.current;
      const newScale = clamp(prev.scale * factor, MIN_SCALE, MAX_SCALE);
      if (newScale !== prev.scale) {
        // Doc-coord under the cursor BEFORE zoom (in pre-transform
        // pixel coords): docX = (localX - tx) / scale.
        const docX = (localX - prev.tx) / prev.scale;
        const docY = (localY - prev.ty) / prev.scale;
        // After zoom, place the same doc-coord back under the cursor:
        // localX = docX * newScale + newTx ⇒ newTx = localX - docX * newScale.
        const newTx = localX - docX * newScale;
        const newTy = localY - docY * newScale;
        // Plan 02-25 — clamp to pan bounds. The cursor-anchor formula
        // can produce (newTx, newTy) outside [viewportW - contentW, 0]
        // when the user zooms in/out near a content edge; without clamp
        // the user could push content off-screen by zooming.
        const raw = { tx: newTx, ty: newTy, scale: newScale };
        const vw = viewportSizeRef.current.w;
        const vh = viewportSizeRef.current.h;
        const lw = layerNaturalRef.current.w;
        const lh = layerNaturalRef.current.h;
        const next = clampTransform(raw, vw, vh, lw, lh);
        if (
          ENABLE_VIEWER_DEBUG_LOGS &&
          (next.tx !== raw.tx || next.ty !== raw.ty)
        ) {
          console.log("[pan:clamp]", {
            source: "wheel-zoom",
            rawTx: raw.tx,
            rawTy: raw.ty,
            clampedTx: next.tx,
            clampedTy: next.ty,
            contentW: lw * newScale,
            contentH: lh * newScale,
            viewportW: vw,
            viewportH: vh,
          });
        }
        applyLiveTransform(next);
        const now = performance.now();
        const previousSampleAt = zoomPerfRef.current.lastAt || now;
        const elapsedMs = Math.max(1, now - previousSampleAt);
        const previousSampleScale = zoomPerfRef.current.lastScale;
        const zoomSpeedPercentPerSecond =
          ((newScale - previousSampleScale) * 100) / (elapsedMs / 1000);
        zoomPerfRef.current = { lastAt: now, lastScale: newScale };
        recordViewerPerfEvent("zoom", {
          source: "wheel",
          gesture: Math.abs(factor - 1) < 0.05 ? "pinch-or-small-wheel" : "wheel",
          percentZoom: Math.round(newScale * 100),
          scale: roundMetric(newScale),
          previousScale: roundMetric(prev.scale),
          deltaPercent: roundMetric((newScale - prev.scale) * 100),
          zoomSpeedPercentPerSecond: roundMetric(zoomSpeedPercentPerSecond),
          inputDelayMs,
          worstFrameMs: roundMetric(zoomWorstFrameMs),
          inputBlockedOrDelayed: inputDelayMs > 80 || zoomWorstFrameMs > 80,
        });

        if (
          ENABLE_VIEWER_DEBUG_LOGS &&
          applyLogCounter++ % 10 === 0
        ) {
          // Plan 02-25 — log clamped (final) tx/ty rather than raw so
          // dev tools show what the DOM transform actually receives.
          console.log("[zoom:apply]", {
            newScale,
            tx: next.tx,
            ty: next.ty,
            cursorClientX: cx,
            cursorClientY: cy,
            cursorLocalX: localX,
            cursorLocalY: localY,
            inputDelayMs,
            inputBlockedOrDelayed: inputDelayMs > 80,
          });
        }

      }
      setZoomMode("custom");
    };

    // Plan 02-24 — flush the pan accumulator once per frame. Pan is
    // cheap (transform write only, no rasterize) so we don't need the
    // exponential / cursor-anchor math — just add the deltas to (tx,
    // ty). `userMovedRef` flips so initial centering doesn't fight us.
    const applyPanPending = () => {
      panRafId = null;
      if (pendingPanDx === 0 && pendingPanDy === 0) return;
      const dx = pendingPanDx;
      const dy = pendingPanDy;
      pendingPanDx = 0;
      pendingPanDy = 0;
      const prev = transformRef.current;
        // Plan 02-25 — clamp the additive result so wheel-pan can't
        // push content past the viewport edges.
      const raw = {
        tx: prev.tx + dx,
        ty: prev.ty + dy,
        scale: prev.scale,
      };
        const vw = viewportSizeRef.current.w;
        const vh = viewportSizeRef.current.h;
        const lw = layerNaturalRef.current.w;
        const lh = layerNaturalRef.current.h;
        const next = clampTransform(raw, vw, vh, lw, lh);
        if (
          ENABLE_VIEWER_DEBUG_LOGS &&
          (next.tx !== raw.tx || next.ty !== raw.ty)
        ) {
          console.log("[pan:clamp]", {
            source: "wheel-pan",
            rawTx: raw.tx,
            rawTy: raw.ty,
            clampedTx: next.tx,
            clampedTy: next.ty,
            contentW: lw * raw.scale,
            contentH: lh * raw.scale,
            viewportW: vw,
            viewportH: vh,
          });
        }
      applyLiveTransform(next);
      const now = performance.now();
      const elapsedMs = Math.max(1, now - (scrollPerfRef.current.lastAt || now));
      scrollPerfRef.current.lastAt = now;
      const distancePx = Math.hypot(dx, dy);
      recordViewerPerfEvent("scroll", {
        source: "wheel-pan",
        percentZoom: Math.round(next.scale * 100),
        scale: roundMetric(next.scale),
        dx: roundMetric(dx),
        dy: roundMetric(dy),
        distancePx: roundMetric(distancePx),
        scrollSpeedPxPerSecond: roundMetric(distancePx / (elapsedMs / 1000)),
        worstFrameMs: roundMetric(panFrameMonitorRef.current.worstFrameMs),
        inputBlockedOrDelayed: panFrameMonitorRef.current.worstFrameMs > 80,
      });
    };

    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        notifyViewerInteraction();
        // Plan 02-25 — per-event sensitivity routing. Trackpad pinch
        // events fire with small `|deltaY|` (typically 5–35); mouse
        // wheel notches fire with large `|deltaY|` (typically 100). We
        // pick sensitivity per event so an alternating mouse/trackpad
        // session routes correctly without any session-level state.
        const isPinch = Math.abs(e.deltaY) < PINCH_DELTA_THRESHOLD;
        const sensitivity = isPinch
          ? WHEEL_ZOOM_SENSITIVITY_PINCH
          : WHEEL_ZOOM_SENSITIVITY_MOUSE;
        const eventFactor = Math.exp(-e.deltaY * sensitivity);
        if (ENABLE_VIEWER_DEBUG_LOGS) {
          console.log("[zoom:wheel]", {
            mode: "zoom",
            gesture: isPinch ? "pinch" : "wheel",
            deltaY: e.deltaY,
            sensitivity,
            eventFactor,
            ctrlKey: e.ctrlKey,
            scale: transformRef.current.scale,
            tx: transformRef.current.tx,
            ty: transformRef.current.ty,
          });
        }
        startZoomFrameMonitor();
        pendingFactor *= eventFactor;
        pendingClientX = e.clientX;
        pendingClientY = e.clientY;
        pendingEventAt = performance.now();
        if (zoomRafId === null) {
          zoomRafId = requestAnimationFrame(applyPending);
        }
        return;
      }

      // Plan 02-24 — pan branch. e.preventDefault() is required because
      // the viewport is `overflow: hidden` (Plan 02-23) — there's no
      // native scroll to fall back to, and not preventing default lets
      // the browser try to scroll the *page* outside the viewer.
      e.preventDefault();
      notifyViewerInteraction();
      const wheelDeltaX = normalizeWheelDelta(
        e.deltaX,
        e.deltaMode,
        el.clientWidth,
      );
      const wheelDeltaY = normalizeWheelDelta(
        e.deltaY,
        e.deltaMode,
        el.clientHeight,
      );
      // Sign convention: a positive deltaY (wheel scrolled down) should
      // move content UP under the viewport, i.e. ty DECREASES. Same for
      // horizontal: positive deltaX (scrolled right) should shift
      // content LEFT under the viewport, i.e. tx DECREASES.
      startPanFrameMonitor();
      if (e.shiftKey) {
        // Shift+wheel → horizontal pan (route deltaY to x-axis).
        pendingPanDx -= wheelDeltaY * WHEEL_SHIFT_PAN_SPEED;
      } else {
        pendingPanDy -= wheelDeltaY * WHEEL_PAN_SPEED;
        // Trackpad horizontal swipe arrives as deltaX even without
        // shift. Apply uniformly.
        if (e.deltaX !== 0) pendingPanDx -= wheelDeltaX * WHEEL_PAN_SPEED;
      }
      if (ENABLE_VIEWER_DEBUG_LOGS) {
        console.log("[zoom:wheel]", {
          mode: "pan",
          deltaX: e.deltaX,
          deltaY: e.deltaY,
          shiftKey: e.shiftKey,
        });
      }
      if (panRafId === null) {
        panRafId = requestAnimationFrame(applyPanPending);
      }
    };

    el.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      el.removeEventListener("wheel", onWheel);
      if (zoomRafId !== null) cancelAnimationFrame(zoomRafId);
      if (panRafId !== null) cancelAnimationFrame(panRafId);
      if (zoomIdleTimer !== null) window.clearTimeout(zoomIdleTimer);
      if (zoomFrameRafId !== null) cancelAnimationFrame(zoomFrameRafId);
    };
  }, [applyLiveTransform, startPanFrameMonitor]);

  // Plan 02-23 — pan-drag. The hook calls onPan(dx, dy) per mousemove
  // tick with the cursor delta; we apply it 1:1 to (tx, ty). Disabled
  // from Phase 3 onwards when activeTool === "place-node".
  // Plan 02-25 — clamp on every tick so the user can't drag content
  // past the viewport edges.
  const onPan = useCallback((dx: number, dy: number) => {
    notifyViewerInteraction();
    startPanFrameMonitor();
    const prev = transformRef.current;
    const raw = { tx: prev.tx + dx, ty: prev.ty + dy, scale: prev.scale };
      const vw = viewportSizeRef.current.w;
      const vh = viewportSizeRef.current.h;
      const lw = layerNaturalRef.current.w;
      const lh = layerNaturalRef.current.h;
      const next = clampTransform(raw, vw, vh, lw, lh);
      if (
        ENABLE_VIEWER_DEBUG_LOGS &&
        (next.tx !== raw.tx || next.ty !== raw.ty)
      ) {
        console.log("[pan:clamp]", {
          source: "drag",
          rawTx: raw.tx,
          rawTy: raw.ty,
          clampedTx: next.tx,
          clampedTy: next.ty,
          contentW: lw * raw.scale,
          contentH: lh * raw.scale,
          viewportW: vw,
          viewportH: vh,
        });
      }
    applyLiveTransform(next);
    const now = performance.now();
    const elapsedMs = Math.max(1, now - (scrollPerfRef.current.lastAt || now));
    scrollPerfRef.current.lastAt = now;
    const distancePx = Math.hypot(dx, dy);
    recordViewerPerfEvent("scroll", {
      source: "drag-pan",
      percentZoom: Math.round(next.scale * 100),
      scale: roundMetric(next.scale),
      dx: roundMetric(dx),
      dy: roundMetric(dy),
      distancePx: roundMetric(distancePx),
      scrollSpeedPxPerSecond: roundMetric(distancePx / (elapsedMs / 1000)),
      worstFrameMs: roundMetric(panFrameMonitorRef.current.worstFrameMs),
      inputBlockedOrDelayed: panFrameMonitorRef.current.worstFrameMs > 80,
    });
  }, [applyLiveTransform, startPanFrameMonitor]);

  usePanDrag(viewportRef, activeTool === "pan", onPan);

  return (
    <ViewerModeProvider value={{ mode, shareCreatedAt, shareExpiresAt }}>
    <div
      data-testid="walkthrough-viewer"
      data-mode={mode}
      className="viewer-editorial flex h-full min-h-0 flex-col bg-[var(--bg-canvas)]"
      style={viewerEditorialStyle}
    >
      <ViewerTopBar
        walkthroughId={initialData.id}
        title={name}
        formatLabel={formatLabel}
        floorCount={floorCount}
        nodeCount={nodeCount}
        savedAt={savedAt}
        activeRecordingId={activeRecordingId}
        activeRecordingPausedAt={activeRecordingPausedAt}
        onActiveRecordingChange={setActiveRecordingId}
        onActiveRecordingPausedChange={(paused) => {
          setActiveRecordingPausedAt(paused ? new Date().toISOString() : null);
        }}
        onRecordingCompleted={(record) => {
          setCompletedRecordingsThisSession((prev) => {
            // De-dup by id in case the toggle ever fires twice for one
            // recording (defensive — current code path emits exactly once
            // per Stop click, but we don't want a double-render to insert
            // a duplicate Audio panel entry either).
            if (prev.some((r) => r.id === record.id)) return prev;
            return [...prev, record];
          });
          window.dispatchEvent(
            new CustomEvent("walkthrough.recording.completed", {
              detail: {
                walkthroughId: initialData.id,
                recordingId: record.id,
                durationMs: record.duration_ms,
              },
            }),
          );
        }}
        onTitleSaved={handleTitleSaved}
        onTitleError={handleTitleError}
      />
      {titleError ? (
        <div
          className="border-b border-[var(--destructive)] bg-[var(--destructive-bg)] px-4 py-2 text-[12px] text-[var(--text-primary)]"
          role="alert"
        >
          couldn&rsquo;t save{" · "}
          {titleError}
        </div>
      ) : null}

      <div data-popup-portal className="relative flex flex-1 min-h-0 overflow-hidden">
        <FloorRail
          walkthroughId={initialData.id}
          floors={initialData.floors}
          nodes={initialData.nodes}
          pdfPageCounts={pdfPageCounts}
          activePageKey={activePageKey}
          searchResults={searchResults}
          activeSearchResultId={activeSearchResultId}
          onSearchResultsChange={setSearchResults}
          onActiveSearchResultChange={setActiveSearchResultId}
          onJump={handleJump}
          onJumpToSearchResult={handleJumpToSearchResult}
        />

        {/* Plan 02-11 FIX 1 — Two-layer canvas region. Outer wrapper is
            non-scrolling and acts as the positioned ancestor for the chrome
            overlays (toolbar + zoom controls). Plan 02-23 — inner is now
            the virtual-canvas viewport (overflow: hidden, NO scroll). The
            zoom layer's transform is the only thing that moves. */}
        <div className="relative flex-1 min-w-0 min-h-0 overflow-hidden">
          <div
            ref={viewportRef}
            data-testid="viewer-viewport"
            className={`absolute inset-y-0 left-0 right-[calc(max(var(--notes-rail-width,0px),var(--pin-sidebar-width,0px))+1rem)] overflow-hidden transition-[right] duration-200 ease-out ${
              activeTool === "pan" ? "cursor-grab active:cursor-grabbing" : "cursor-default"
            }`}
          >
            {/* Phase 3 D-11: place-node banner removed. Crosshair cursor is the only mode signal. */}

            {isEmpty ? (
              <div
                data-testid="viewer-empty-state"
                className="flex h-full min-h-[60vh] items-center justify-center px-6"
              >
                <div className="w-[420px] max-w-full rounded-lg border border-[var(--border-1)] bg-[var(--bg-chrome)] p-8 text-center">
                  <div className="text-[40px]">🗺️</div>
                  <h2 className="mt-3 text-[18px] font-semibold text-[var(--text-primary)]">
                    This walkthrough is empty
                  </h2>
                  <p className="mt-2 text-[13px] text-[var(--text-muted)]">
                    Add a floor plan to get started, or delete this walkthrough
                    from Home.
                  </p>
                  <form
                    ref={emptyStateFormRef}
                    action={addFloorPlanAction}
                    className="mt-6"
                  >
                    <input
                      type="hidden"
                      name="walkthroughId"
                      value={initialData.id}
                    />
                    <input type="hidden" name="floorName" value="Floor 1" />
                    <input type="hidden" name="levelIndex" value="0" />
                    <input
                      ref={emptyStateFileRef}
                      type="file"
                      name="floorPlan"
                      className="sr-only"
                      accept="application/pdf,image/png,image/jpeg,image/heic,image/heif,.pdf,.png,.jpg,.jpeg,.heic"
                      onChange={() => {
                        emptyStateFormRef.current?.requestSubmit();
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => emptyStateFileRef.current?.click()}
                      className="rounded-md bg-[var(--accent)] px-4 py-2 text-[14px] font-semibold text-white hover:opacity-90"
                    >
                      Add floor
                    </button>
                  </form>
                </div>
              </div>
            ) : (
              // Plan 02-23 — single transform target for pan + zoom.
              // Position absolute so it doesn't share layout with
              // anything else inside the viewport. The transform is the
              // ONLY thing that moves; pages inside are at their natural
              // layout.
              //
              // willChange: transform forces this onto its own GPU
              // compositor layer so wheel-zoom and pan-drag are both
              // GPU-only operations (no layout, no paint).
              <div
                ref={zoomLayerRef}
                style={{
                  position: "absolute",
                  top: 0,
                  left: 0,
                  transform: `translate(${transform.tx}px, ${transform.ty}px) scale(${transform.scale})`,
                  transformOrigin: "0 0",
                  willChange: "transform",
                }}
              >
                <div className="flex flex-col items-center gap-6">
                  {initialData.floors.map((floor) => {
                    const activeAsset =
                      floor.floor_assets.find(
                        (a) => a.id === floor.active_asset_id,
                      ) ??
                      floor.floor_assets.find((a) => a.signedUrl) ??
                      floor.floor_assets[0];
                    if (!activeAsset) return null;
                    return (
                      <AssetCanvas
                        key={floor.id}
                        floorId={floor.id}
                        asset={activeAsset}
                        isActive={isActive}
                        scale={PAGE_LAYOUT_SCALE}
                        activeTool={activeTool}
                        onPagesLoaded={handlePagesLoaded}
                        viewportRef={viewportRef}
                        onRendererReady={handleRendererReady}
                        searchResultsByPage={searchResultsByPage}
                        activeSearchResultId={activeSearchResultId}
                      />
                    );
                  })}
                </div>
                {/* Phase 3 Plan 04 — PinLayer portals overlays into each
                    [data-page-key] wrapper so pins inherit the zoom transform
                    (RESEARCH.md Pitfall 2 + Pattern 1 "cleaner alternative"). */}
                <PinLayer
                  walkthroughId={initialData.id}
                  floors={initialData.floors}
                  nodes={initialData.nodes}
                  nodeTypes={initialData.nodeTypes}
                  selectedNodeTypeId={selectedNodeTypeId}
                  pageCount={pdfPageCounts}
                  activeTool={activeTool}
                  accountPlan={accountPlan}
                  transcriptionMode={transcriptionMode}
                  nodeMedia={initialData.nodeMedia}
                  nodeAudio={initialData.nodeAudio}
                  globalMedia={initialData.globalMedia}
                  nodeNotes={initialData.nodeNotes}
                  walkthroughNotes={initialData.walkthroughNotes}
                  dispatchRef={pinLayerDispatchRef}
                  zoom={transform.scale}
                  playbackSeekRef={playbackSeekRef}
                  activeRecording={activeRecordingForUi}
                  hasActiveRecording={activeRecordingId !== null}
                  audioRecordings={mergedAudioRecordings}
                  latestCompletedRecording={latestCompletedRecording}
                  audioRanges={initialData.audioRanges}
                  transcripts={initialData.transcripts}
                  transcriptCues={initialData.transcriptCues}
                  transcriptInsights={initialData.transcriptInsights}
                  actionItems={initialData.actionItems}
                  annotationsByPage={initialData.annotationsByPage}
                  notesRailRootId={notesRailRootId}
                  pinSidebarRootId={pinSidebarRootId}
                  railControls={
                    isEmpty ? null : (
                      <ZoomControls
                        scale={transform.scale}
                        zoomMode={zoomMode}
                        activePageNumber={activeSheetEntry?.sheetNumber ?? 1}
                        pageCount={sheetEntries.length}
                        onZoomIn={onZoomIn}
                        onZoomOut={onZoomOut}
                        onZoomPercentChange={onZoomPercentChange}
                        onPageNumberChange={handlePageNumberChange}
                        onFitPage={onFitPage}
                        onFitWidth={onFitWidth}
                        onFitHeight={onFitHeight}
                        placement="rail"
                        railOpen={false}
                      />
                    )
                  }
                  onDeleteRecording={(recordingId) => {
                    setDeletedRecordingIds((prev) => {
                      if (prev.has(recordingId)) return prev;
                      const next = new Set(prev);
                      next.add(recordingId);
                      return next;
                    });
                    // If the user deleted their currently-active recording
                    // (rare — server would normally block but defensive),
                    // clear the toggle's active id too so the UI stays
                    // coherent.
                    if (recordingId === activeRecordingId) {
                      setActiveRecordingId(null);
                      setActiveRecordingPausedAt(null);
                    }
                  }}
                />
                {/* VIEW-08 — pen + highlighter strokes drawn directly on
                    the floor-plan canvas. Mounts portal-style into each
                    [data-page-key] wrapper, same as PinLayer. */}
                <StrokeLayer
                  walkthroughId={initialData.id}
                  floors={initialData.floors}
                  pageCount={pdfPageCounts}
                  activeTool={activeTool}
                  annotationsByPage={initialData.annotationsByPage}
                />
              </div>
            )}
          </div>

          {/* Chrome overlays — siblings of the inner viewport, NOT
              children of it. They pin to the outer wrapper's corners
              and stay put while the canvas pans/zooms underneath. */}
          <ViewerToolbar
            activeTool={activeTool}
            onToolChange={setActiveTool}
          />
          {activeTool === "place-node" ? (
            <NodeDock
              templates={initialData.templates}
              fallbackNodeTypes={initialData.nodeTypes}
              selectedTemplateId={selectedTemplateId}
              selectedNodeTypeId={selectedNodeTypeId}
              onTemplateChange={setSelectedTemplateId}
              onNodeTypeChange={setSelectedNodeTypeId}
              visibleTileLimit={nodeToolbarVisibleCount}
            />
          ) : null}
          <div
            id={notesRailRootId}
            className="pointer-events-none absolute inset-y-0 right-0 z-30 w-[calc(var(--notes-rail-width,0px)+1rem)] overflow-hidden bg-[var(--bg-canvas)]"
          />
          {/* 03.5-09 polish: portal target for the per-pin sidebar. Sibling
              of viewer-notes-rail-root so PinSidebar inherits the same
              vertical bounds (canvas viewport, NOT the full page including
              top header bar). z-40 sits above the notes rail strip; the
              two are mutex (D-35) so they never overlap simultaneously. */}
          <div
            id={pinSidebarRootId}
            className="pointer-events-none absolute inset-y-0 right-0 z-40"
          />
          {/* Phase 5 Plan 02 — master-audio playback bar. Bottom-of-canvas
              placement so it doesn't compete with the top bar's title /
              Start/Stop / Share / Done cluster. Renders nothing if there's
              no recording at all. The timeline writes
              PLAYBACK_HIGHLIGHTING_NODE / CLEARED through the pin layer
              dispatch ref; clicking a pin during playback can call
              `playbackSeekRef.current?.(nodeId)` to jump to that pin's
              range start. */}
          {/* Bottom playback timeline removed — global Audio panel in the
              right rail owns playback now. PinLayer can still call
              playbackSeekRef.current?.(nodeId), but with no timeline mounted
              the ref stays null and pin clicks during playback are no-ops. */}
        </div>
      </div>
    </div>
    </ViewerModeProvider>
  );
});

WalkthroughViewer.displayName = "WalkthroughViewer";
