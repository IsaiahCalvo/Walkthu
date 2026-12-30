"use client";
import {
  memo,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useTransition,
  type Dispatch,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { isMarkOnItsWay } from "../stroke-layer/stroke-outbox";
import { usePickPresence } from "../selection/pick-presence";
import { useSelectionMode } from "../selection/selection-mode";
import { registerAreaSelect } from "../selection/area-select-press";
import { idsOnPageOf } from "../selection/one-page-pick";
import { GROUND_TAP_SLOP_PX } from "../selection/use-ground-tap-clears";
import { nodeBesideTap } from "./nodes-here";
import { pageMarkAt } from "../blank-page-double-tap";
import { usePhoneLayout } from "@/lib/phone-layout";
import { PDF_FORM_NOTICE } from "../pdf-imported-annotations";
import { StackedToast } from "@/components/toast-stack";
import { TOAST } from "@/components/toast-look";
import { resolveLassoPolygon, resolveLassoSelection } from "./lasso-selection";
import {
  getLassoModeFromTrail, getLassoGestureIntent, getLassoPointerSamples,
  normalizeLassoTrail, shouldSampleLassoPoint, simplifyLassoPoints,
  type LassoMode, type LassoPoint,
} from "@/vendor/survey-selection/lassoGeometry";
import { unturnedScreenSize } from "../page-view-rotation";
import { usePageNear } from "../page-near";
import { Pin } from "./pin";
import {
  canonicalToDisplayFraction,
  clampCanonicalCoordinate,
  pageRotation,
  tapToCanonical,
} from "./pin-coords";
import { nextDefaultNodeTitleFromCount } from "./node-default-title";
import { PIN_OVERLAY_CLASS, PIN_OVERLAY_PLACE_CURSOR_CLASS } from "./pin-layer-styles";
import {
  MARQUEE_MIN_DRAG_PX,
  getMarqueeDirection,
  getMarqueeRect,
  polylineBounds,
  resolvePointHit,
  resolveMarqueeHits,
  localScale,
  overlayScreenRect,
  screenBoundsToLocalBounds,
  type ScreenRect,
  screenPointToLocalPoint,
  type MarqueeDirection,
  type MarqueeRect,
  type MarqueeSelectable,
} from "./marquee-selection";
import { holdAreaSelect } from "@/vendor/survey-viewer/src/utils/areaSelectHold.js";
import { createNodeAction } from "@/app/actions/node-actions";
import { nodeCreateCommand } from "./node-history";
import { useTrackNodeStep } from "./use-node-history";
import { useNodePickMove } from "./use-node-pick-move";
import { dispatchWalkthroughEvent } from "@/lib/walkthrough-events";
import type {
  MarqueeSelectionMode,
  OptimisticPosition,
  PinLayerAction,
} from "./pin-state";
import type { ToolId } from "../viewer-toolbar";
import { useViewerActiveState } from "../viewer-active-state";
import type { NodeRecord, NodeTypeRecord } from "@/lib/walkthroughs";
import { isUnreachable, mayArrive, orUnreachable } from "@/lib/server-reach";
import { isDeviceWalkthrough } from "@/lib/device-walkthrough/registry";
import { BUSY } from "@/lib/one-sender";
import { createNodeInTurn } from "./send-in-turn";
import { liveTakeAt } from "../live-take-clock";
import { dropPendingNode, keepPendingNode, nodeDropFields, removePendingNodeRecord, sendPendingNode } from "./node-outbox";
import { confirmPlacedNode } from "./confirm-placed-node";
import { nodeDrawKey } from "./saved-node-ids";
import { shouldGuardPlacedNodeTap, swallowTapClickOnPlacedNode } from "./placed-node-tap-click";
import type { PageLocationFields } from "./page-location-fields";
import { isCtrlLassoPress } from "../selection/move-modifier";

export type PinOverlayProps = {
  walkthroughId: string;
  floorId: string;
  pageIndex: number;
  nodes: readonly NodeRecord[];       // already filtered to (floorId, pageIndex) by parent
  allNodeCount?: number;
  /** The name a Node placed now gets; see nextDefaultNodeTitle. */
  nextNodeTitle?: string;
  overlayState: PinOverlayInteractionState;
  dispatch: Dispatch<PinLayerAction>;
  selectedNodeTypeId?: string | null;
  nodeTypeById?: ReadonlyMap<string, NodeTypeRecord>;
  /** Callback for pin DOM element mount/unmount — passed through to each <Pin>. */
  onPinMount: (pinId: string, el: HTMLElement | null) => void;
  /** Called when activeTool === "eraser" and user clicks a pin. Routes to smart-delete in PinLayer. */
  onEraserClick?: (pinId: string) => void;
  /** Phase 5 Plan 02 — pin-click playback-seek hook (jumps playhead to the pin's range start). */
  onPlaybackSeek?: (pinId: string) => void;
  /** Canvas zoom passed to <Pin> for counter-scale (keeps pins sharp at any zoom). */
  zoom?: number;
  /**
   * This page's Building, Wing and Floor. A Node placed here shows them at
   * once, before its save comes back with the copy the database made (#362).
   */
  pageLocation?: PageLocationFields | null;
};

export type PinOverlayInteractionState = {
  activeTool: ToolId;
  dragPinId: string | null;
  openPopupIds: ReadonlySet<string>;
  optimisticPositions: ReadonlyMap<string, OptimisticPosition>;
  playbackHighlightedNodeId: string | null;
  selectedPinIds: ReadonlySet<string>;
};

const PIN_TOOLS: ReadonlySet<ToolId> = new Set(["select", "pan", "place-node"] as ToolId[]);

type MarqueeDragState = {
  screenStartX: number;
  screenEndX: number;
  inverseScale: number;
  lasso?: { points: LassoPoint[]; mode: LassoMode | null };
  startX: number;
  startY: number;
  endX: number;
  endY: number;
  pointerId: number | null;
  pointerType: string;
  input: "pointer" | "mouse";
  active: boolean;
  selectionMode: MarqueeSelectionMode;
  /** Space turned the box over: this wins over the way it was drawn. */
  directionOverride?: MarqueeDirection;
  keepOnClick?: boolean;
};

/**
 * Survey's colours (SVGAnnotationLayer.jsx), for the box and the lasso alike:
 * blue and solid takes whole marks, green and dashed takes any mark touched.
 */
const AREA_SELECT_LOOK: Record<LassoMode, { fill: string; stroke: string; dash?: string }> = {
  window: { fill: "rgba(0, 100, 255, 0.15)", stroke: "rgba(0, 100, 255, 0.8)" },
  crossing: { fill: "rgba(0, 200, 100, 0.15)", stroke: "rgba(0, 200, 100, 0.8)", dash: "5,5" },
  fence: { fill: "none", stroke: "rgba(245, 174, 38, 1)", dash: "3,4" },
};

function marqueeDragDirection(drag: MarqueeDragState): MarqueeDirection {
  return drag.directionOverride ?? getMarqueeDirection({ startX: drag.screenStartX, endX: drag.screenEndX });
}

type MarqueeGeometry = NonNullable<MarqueeSelectable["geometry"]>;

function clampUnit(n: number) {
  if (n < 0) return 0;
  if (n > 1) return 1;
  return n;
}

function selectionModeFromModifiers({
  shiftKey,
  altKey,
}: {
  shiftKey: boolean;
  altKey: boolean;
}): MarqueeSelectionMode {
  if (altKey) return "subtract";
  if (shiftKey) return "add";
  return "replace";
}

function selectionModeDetail(selectionMode: MarqueeSelectionMode) {
  return selectionMode === "replace" ? {} : { selectionMode };
}

function deferStateSync(callback: () => void) {
  let cancelled = false;
  queueMicrotask(() => {
    if (!cancelled) callback();
  });
  return () => {
    cancelled = true;
  };
}

function annotationGeometryFromElement(
  annotationEl: SVGGraphicsElement,
  localWidth: number,
  localHeight: number,
): NonNullable<MarqueeSelectable["geometry"]> | null {
  const rawPoints = annotationEl.dataset.annotationPoints;
  if (!rawPoints) return null;
  const points = rawPoints
    .trim()
    .split(/\s+/)
    .map((pair) => {
      const [rawX, rawY] = pair.split(",");
      const xPct = Number(rawX);
      const yPct = Number(rawY);
      if (!Number.isFinite(xPct) || !Number.isFinite(yPct)) return null;
      return {
        x: clampUnit(xPct) * localWidth,
        y: clampUnit(yPct) * localHeight,
      };
    })
    .filter((point): point is { x: number; y: number } => point !== null);
  if (points.length === 0) return null;
  const strokeWidth = Number(annotationEl.dataset.annotationStrokeWidth);
  return {
    kind: "polyline",
    points,
    strokeWidth: Number.isFinite(strokeWidth) ? Math.max(0, strokeWidth) : 0,
  };
}

function importedAnnotationGeometriesFromElement({
  annotationEl,
  overlayRect,
  localWidth,
  localHeight,
}: {
  annotationEl: HTMLElement | SVGElement;
  overlayRect: ScreenRect;
  localWidth: number;
  localHeight: number;
}): MarqueeGeometry[] {
  const rawPaths = annotationEl.dataset.pdfImportedAnnotationPoints;
  if (!rawPaths) return [];

  const rect = annotationEl.getBoundingClientRect();
  const localBounds = screenBoundsToLocalBounds({
    bounds: {
      left: rect.left,
      top: rect.top,
      right: rect.right,
      bottom: rect.bottom,
    },
    overlayRect,
    localWidth,
    localHeight,
  });
  const localBoxWidth = Math.max(0, localBounds.right - localBounds.left);
  const localBoxHeight = Math.max(0, localBounds.bottom - localBounds.top);
  if (localBoxWidth <= 0 || localBoxHeight <= 0) return [];

  const strokeWidth = Number(annotationEl.dataset.pdfImportedAnnotationStrokeWidth);
  const scale = localScale({ overlayRect, localWidth, localHeight });
  const averageScale = (scale.x + scale.y) / 2 || 1;
  const localStrokeWidth = Number.isFinite(strokeWidth)
    ? Math.max(strokeWidth, 8) / averageScale
    : 0;

  // The annotation SVG rotates around its centre. Its bounding rect alone loses
  // that angle, so project the points through the SVG transform when available.
  const svg = annotationEl instanceof SVGSVGElement ? annotationEl : null;
  const matrix = svg?.getScreenCTM?.();
  const viewBox = svg?.viewBox?.baseVal;
  const geometries: MarqueeGeometry[] = [];
  for (const path of rawPaths.split(";")) {
    const points: Array<{ x: number; y: number }> = [];
    for (const pair of path.trim().split(/\s+/)) {
      const [rawX, rawY] = pair.split(",");
      const xPct = Number(rawX);
      const yPct = Number(rawY);
      if (!Number.isFinite(xPct) || !Number.isFinite(yPct)) continue;
      if (matrix && viewBox?.width && viewBox.height) {
        const x = viewBox.x + clampUnit(xPct) * viewBox.width;
        const y = viewBox.y + clampUnit(yPct) * viewBox.height;
        points.push(screenPointToLocalPoint({
          clientX: matrix.a * x + matrix.c * y + matrix.e,
          clientY: matrix.b * x + matrix.d * y + matrix.f,
          overlayRect, localWidth, localHeight,
        }));
        continue;
      }
      points.push({
        x: localBounds.left + clampUnit(xPct) * localBoxWidth,
        y: localBounds.top + clampUnit(yPct) * localBoxHeight,
      });
    }
    if (points.length === 0) continue;
    geometries.push({
      kind: "polyline",
      points,
      strokeWidth: localStrokeWidth,
    });
  }
  return geometries;
}

function PinOverlayComponent({
  walkthroughId,
  floorId,
  pageIndex,
  nodes,
  allNodeCount = nodes.length,
  nextNodeTitle = nextDefaultNodeTitleFromCount(allNodeCount),
  overlayState,
  dispatch,
  selectedNodeTypeId = null,
  nodeTypeById,
  onPinMount,
  onEraserClick,
  onPlaybackSeek,
  zoom = 1,
  pageLocation = null,
}: PinOverlayProps) {
  const selection = useSelectionMode();
  const phoneLayout = usePhoneLayout();
  const activeViewer = useViewerActiveState();
  const ownsActiveViewer =
    activeViewer.isActive && activeViewer.walkthroughId === walkthroughId;
  usePickPresence(overlayState.selectedPinIds, ownsActiveViewer);
  const [, startTransition] = useTransition();
  const trackNodeStep = useTrackNodeStep();
  const [marquee, setMarquee] = useState<{
    rect: MarqueeRect;
    direction: MarqueeDirection;
    lasso?: { points: LassoPoint[]; mode: LassoMode };
  } | null>(null);
  const marqueeDragRef = useRef<MarqueeDragState | null>(null);
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const { shown: movedNodes, pickDrag } = useNodePickMove({
    walkthroughId,
    floorId,
    pageIndex,
    nodes,
    selectedPinIds: overlayState.selectedPinIds,
    optimisticPositions: overlayState.optimisticPositions,
    overlayRef,
    dispatch,
  });
  const isPlaceMode = overlayState.activeTool === "place-node";
  const isEraserMode = overlayState.activeTool === "eraser";
  const dragEnabled = PIN_TOOLS.has(overlayState.activeTool);  // D-08
  const isMarqueeActive = ownsActiveViewer && marquee !== null;
  const isPanMode = overlayState.activeTool === "pan";
  const suppressNextOverlayClickRef = useRef(false);
  // Where a press on the bare page began: only a tap, not a drag, picks or drops.
  const groundPress = useRef<{ x: number; y: number; pointer: number } | null>(null);
  // A finger with the Node tool: where it went down, until it lifts or a second
  // one joins it.
  const placeTap = useRef<{ x: number; y: number; pointer: number } | null>(null);
  const pdfTap = useRef<{ target: Element; x: number; y: number; pointer: number } | null>(null);
  // The PDF form notice stays the shared toast time (3s, paused under the
  // mouse; toast-stack.tsx).
  const [formNotice, setFormNotice] = useState(0);

  // Pins sit above PDF.js. Pass through only a deliberate tap on the same
  // native control, never a drag, a second finger, or a mark placement.
  function pdfControlAt(e: ReactPointerEvent<HTMLDivElement>) {
    if (e.target !== e.currentTarget || e.shiftKey || e.altKey || e.ctrlKey || e.metaKey ||
        !(isPanMode || (overlayState.activeTool === "select" && selection.mode === "rectangle"))) return;
    const page = e.currentTarget.closest("[data-page-frame]");
    if (!page) return;
    return document.elementsFromPoint?.(e.clientX, e.clientY).find(el =>
      page.contains(el) && el.matches(".annotationLayer .linkAnnotation a, .annotationLayer :is(input, textarea, select):disabled"));
  }
  const disarmPlacedNodeTapRef = useRef<(() => void) | null>(null);

  // While a box or lasso is drawn Space is its own; the page view would pan.
  useEffect(() => {
    if (!isMarqueeActive) return;
    const token = {};
    holdAreaSelect(token, true);
    return () => holdAreaSelect(token, false);
  }, [isMarqueeActive]);

  useEffect(() => () => disarmPlacedNodeTapRef.current?.(), []);

  useEffect(() => {
    if (ownsActiveViewer) return;
    marqueeDragRef.current = null;
    suppressNextOverlayClickRef.current = false;
    if (!marquee) return;
    return deferStateSync(() => setMarquee(null));
  }, [marquee, ownsActiveViewer]);

  useEffect(() => {
    const cancel = () => {
      if (!marqueeDragRef.current) return;
      marqueeDragRef.current = null;
      suppressNextOverlayClickRef.current = true;
      setMarquee(null);
    };
    const key = (event: KeyboardEvent) => {
      const drag = marqueeDragRef.current;
      if (!drag || !ownsActiveViewer) return;
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopImmediatePropagation();
        cancel();
      } else if (event.code === "Space" || event.key === " ") {
        // Survey: Space turns the box or the lasso from "whole marks" to
        // "anything touched" and back, whichever way it was drawn.
        event.preventDefault();
        event.stopImmediatePropagation();
        if (event.repeat) return;
        if (drag.lasso) {
          const mode = drag.lasso.mode === "crossing" ? "window" : "crossing";
          drag.lasso.mode = mode;
          const points = drag.lasso.points;
          setMarquee(previous => previous ? { ...previous, lasso: { points, mode } } : null);
        } else {
          const direction = marqueeDragDirection(drag) === "window" ? "crossing" : "window";
          drag.directionOverride = direction;
          setMarquee(previous => previous ? { ...previous, direction } : null);
        }
      }
    };
    window.addEventListener("keydown", key, true);
    return () => { window.removeEventListener("keydown", key, true); cancel(); };
  }, [selection.mode, overlayState.activeTool, ownsActiveViewer]);

  // Text select: the drag goes through to the page's words. Nodes still open.
  const { textSelect } = selection;
  const lassoArmed = overlayState.activeTool === "select" && selection.mode === "lasso";

  // Cursor class for the overlay div — pointer-events must be auto when pins are clickable.
  const cursorClass = isPlaceMode
    ? PIN_OVERLAY_PLACE_CURSOR_CLASS                   // cursor-crosshair pointer-events-auto
    : isEraserMode
      ? "cursor-pointer pointer-events-auto"           // D-13: eraser clicks pins
      : textSelect
        ? "pointer-events-none [&>[data-pin-id]]:pointer-events-auto"
      : overlayState.activeTool === "select"
        ? "cursor-default pointer-events-auto"
      : "pointer-events-none";                         // other tools: pass through

  function createClientId(): string {
    return createTempNodeId().slice("optimistic-".length);
  }

  function createTempNodeId(): string {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      return `optimistic-${crypto.randomUUID()}`;
    }
    return `optimistic-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  }

  function placeNodeAt(clientX: number, clientY: number): boolean {
    const coord = tapToCanonical(clientX, clientY);
    if (!coord) return false;
    if (coord.floorId !== floorId || coord.pageIndex !== pageIndex) return false;

    const wrapper = document.querySelector<HTMLElement>(
      `[data-page-key="${CSS.escape(`${floorId}:${pageIndex}`)}"]`,
    );
    if (wrapper && wrapper.offsetWidth > 0 && wrapper.offsetHeight > 0) {
      const halfXFrac = 11 / wrapper.offsetWidth;
      const halfYFrac = 11 / wrapper.offsetHeight;
      const clamped = clampCanonicalCoordinate({
        coord,
        pageRect: { width: wrapper.offsetWidth, height: wrapper.offsetHeight },
        rotation: pageRotation(wrapper),
        halfXFrac,
        halfYFrac,
      });
      coord.xPct = clamped.xPct;
      coord.yPct = clamped.yPct;
    }

    const tempId = createTempNodeId();
    const take = liveTakeAt(walkthroughId);
    const drop = {
      placedAt: new Date().toISOString(),
      ...(take ? { recordingId: take.recordingId, recordingOffsetMs: take.offsetMs } : {}),
    };
    const selectedNodeType = selectedNodeTypeId
      ? nodeTypeById?.get(selectedNodeTypeId)
      : undefined;
    console.log("[node-dock] place", {
      tempId,
      selectedNodeTypeId,
      hasNodeTypeRecord: Boolean(selectedNodeType),
      color: selectedNodeType?.color ?? null,
      fillColor: selectedNodeType?.fill_color ?? null,
      iconStoragePath: selectedNodeType?.icon_storage_path ?? null,
      hasIconSignedUrl: Boolean(selectedNodeType?.iconSignedUrl),
    });
    dispatch({
      type: "OPTIMISTIC_NODE_ADDED",
      node: {
        id: tempId,
        floor_id: coord.floorId,
        title: nextNodeTitle,
        nodeTypeId: selectedNodeTypeId,
        pageIndex: coord.pageIndex,
        xPct: coord.xPct,
        yPct: coord.yPct,
        updated_at: drop.placedAt,
        created_during_recording_id: take?.recordingId ?? null,
        droppedAtMs: take?.offsetMs ?? null,
        building: pageLocation?.building ?? null,
        wing: pageLocation?.wing ?? null,
        floorLabel: pageLocation?.floorLabel ?? null,
      },
    });
    dispatch({ type: "PIN_CREATED_OPEN_POPUP", nodeId: tempId });
    dispatchWalkthroughEvent("walkthrough.node.placed", {
      walkthroughId,
      nodeId: tempId,
    });

    const clientId = createClientId();
    const input = {
      walkthroughId,
      floorId: coord.floorId,
      pageIndex: coord.pageIndex,
      xPct: coord.xPct,
      yPct: coord.yPct,
      nodeTypeId: selectedNodeTypeId,
      clientId,
    };
    // Persist immediately before the server action starts (#375): when many
    // Nodes are placed quickly and the page reloads while creates are still
    // in flight, localStorage keeps every unsaved Node and flushes them
    // idempotently via clientId on reload.
    const persistedLocally =
      !isDeviceWalkthrough(walkthroughId) &&
      keepPendingNode({
        tempId,
        ...input,
        nodeTypeId: selectedNodeTypeId ?? null,
        title: nextNodeTitle,
        ...drop,
        ...(mayArrive() ? { maybeSent: true } : {}),
      });
    startTransition(() => trackNodeStep(async () => {
      const result = await sendPendingNode(clientId, () =>
        orUnreachable(createNodeInTurn(walkthroughId, () => createNodeAction({ ...input, ...nodeDropFields(drop) }))),
      );
      // The retry sends it already, and confirms it. Undo still has to know
      // it, by its stand-in id (KAL-1048).
      if (result === BUSY) return persistedLocally ? nodeCreateCommand(walkthroughId, tempId) : null;
      if (result.ok) {
        if (persistedLocally) removePendingNodeRecord(walkthroughId, tempId);
        confirmPlacedNode({ dispatch, walkthroughId, tempId, node: result.node });
        return nodeCreateCommand(walkthroughId, result.node.id);
      }
      // Offline (KAL-687): keep the Node on the plan and send it when the
      // connection is back (pin-layer's usePendingNodes). A file kept only on
      // this device has no server to send it to.
      if (
        isUnreachable(result) &&
        !isDeviceWalkthrough(walkthroughId) &&
        (persistedLocally ||
          keepPendingNode({
            tempId,
            ...input,
            nodeTypeId: selectedNodeTypeId ?? null,
            title: nextNodeTitle,
            ...drop,
          }))
      ) {
        return nodeCreateCommand(walkthroughId, tempId);
      }
      dropPendingNode(walkthroughId, tempId);
      dispatch({ type: "OPTIMISTIC_NODE_REMOVED", nodeId: tempId });
      dispatchWalkthroughEvent("walkthrough.node.createFailed", {
        walkthroughId,
        nodeId: tempId,
      });
      return null;
    }));
    return true;
  }

  function overlayLocalSize(overlay: HTMLElement, overlayRect: ScreenRect) {
    if (overlay.offsetWidth > 0 && overlay.offsetHeight > 0) {
      return { width: overlay.offsetWidth, height: overlay.offsetHeight };
    }
    const unturned = unturnedScreenSize(overlayRect, overlayRect.rotation ?? 0);
    return {
      width: overlay.offsetWidth || unturned.width,
      height: overlay.offsetHeight || unturned.height,
    };
  }

  function buildNodeSelectables(overlay: HTMLElement): MarqueeSelectable[] {
    const overlayRect = overlayScreenRect(overlay);
    const { width: localWidth, height: localHeight } = overlayLocalSize(overlay, overlayRect);
    const wrapper = overlay.closest<HTMLElement>("[data-page-key]");
    const rotation = wrapper ? pageRotation(wrapper) : 0;
    return nodes.map((node) => {
      const pinEl = overlay.querySelector<HTMLElement>(
        `[data-pin-id="${CSS.escape(node.id)}"]`,
      );
      if (pinEl) {
        const pinRect = pinEl.getBoundingClientRect();
        if (pinRect.width > 0 || pinRect.height > 0) {
          return {
            id: node.id,
            bounds: screenBoundsToLocalBounds({
              bounds: {
                left: pinRect.left,
                top: pinRect.top,
                right: pinRect.right,
                bottom: pinRect.bottom,
              },
              overlayRect,
              localWidth,
              localHeight,
            }),
          };
        }
      }

      const optimistic = overlayState.optimisticPositions.get(node.id);
      const displayed = canonicalToDisplayFraction(
        { xPct: optimistic?.xPct ?? node.xPct, yPct: optimistic?.yPct ?? node.yPct },
        rotation,
      );
      const radius = 11;
      const centerX = displayed.xPct * localWidth;
      const centerY = displayed.yPct * localHeight;
      return {
        id: node.id,
        bounds: {
          left: centerX - radius,
          top: centerY - radius,
          right: centerX + radius,
          bottom: centerY + radius,
        },
      };
    });
  }

  function buildAnnotationSelectables(overlay: HTMLElement): MarqueeSelectable[] {
    const pageWrapper = overlay.parentElement;
    if (!pageWrapper) return [];
    const overlayRect = overlayScreenRect(overlay);
    const localWidth = overlay.offsetWidth;
    const localHeight = overlay.offsetHeight;
    return Array.from(pageWrapper.querySelectorAll<SVGGraphicsElement>("[data-annotation-id]"))
      .map((annotationEl) => {
        const id = annotationEl.dataset.annotationId;
        if (!id || isMarkOnItsWay(id)) return null;
        const geometry = annotationGeometryFromElement(annotationEl, localWidth, localHeight);
        if (geometry) {
          const bounds = polylineBounds(geometry.points, geometry.strokeWidth);
          if (bounds) return { id, bounds, geometry } satisfies MarqueeSelectable;
        }
        const rect = annotationEl.getBoundingClientRect();
        if (rect.width <= 0 && rect.height <= 0) return null;
        return {
          id,
          bounds: screenBoundsToLocalBounds({
            bounds: {
              left: rect.left,
              top: rect.top,
              right: rect.right,
              bottom: rect.bottom,
            },
            overlayRect,
            localWidth,
            localHeight,
          }),
        } satisfies MarqueeSelectable;
      })
      .filter((item): item is MarqueeSelectable => item !== null);
  }

  function buildImportedPdfAnnotationSelectables(overlay: HTMLElement): MarqueeSelectable[] {
    const pageWrapper = overlay.parentElement;
    if (!pageWrapper) return [];
    const overlayRect = overlayScreenRect(overlay);
    const localWidth = overlay.offsetWidth;
    const localHeight = overlay.offsetHeight;
    const items: MarqueeSelectable[] = [];
    for (const annotationEl of Array.from(
      pageWrapper.querySelectorAll<HTMLElement | SVGElement>(
        "[data-pdf-imported-annotation-id]",
      ),
    )) {
      const id = annotationEl.dataset.pdfImportedAnnotationId;
      if (!id) continue;
      const rect = annotationEl.getBoundingClientRect();
      if (rect.width <= 0 && rect.height <= 0) continue;
      const geometries = importedAnnotationGeometriesFromElement({
        annotationEl,
        overlayRect,
        localWidth,
        localHeight,
      });
      if (geometries.length > 0) {
        for (const geometry of geometries) {
          const bounds = polylineBounds(geometry.points, geometry.strokeWidth);
          if (bounds) items.push({ id, bounds, geometry });
        }
        continue;
      }
      items.push({
        id,
        bounds: screenBoundsToLocalBounds({
          bounds: {
            left: rect.left,
            top: rect.top,
            right: rect.right,
            bottom: rect.bottom,
          },
          overlayRect,
          localWidth,
          localHeight,
        }),
      });
    }
    return items;
  }

  function importedPdfAnnotationHitAtPoint({
    overlay,
    clientX,
    clientY,
  }: {
    overlay: HTMLElement;
    clientX: number;
    clientY: number;
  }): string | null {
    const point = screenPointToLocalPoint({
      clientX,
      clientY,
      overlayRect: overlayScreenRect(overlay),
      localWidth: overlay.offsetWidth,
      localHeight: overlay.offsetHeight,
    });
    return resolvePointHit({
      point,
      items: buildImportedPdfAnnotationSelectables(overlay),
    });
  }

  function selectionModeForImportedPdfAnnotationClick({
    overlay,
    annotationId,
    shiftKey,
    altKey,
  }: {
    overlay: HTMLElement;
    annotationId: string;
    shiftKey: boolean;
    altKey: boolean;
  }): MarqueeSelectionMode {
    if (altKey) return "subtract";
    if (!shiftKey) return "replace";
    const annotationEl = overlay.parentElement?.querySelector<HTMLElement | SVGElement>(
      `[data-pdf-imported-annotation-id="${CSS.escape(annotationId)}"]`,
    );
    return annotationEl?.dataset.pdfImportedAnnotationSelected === "true"
      ? "subtract"
      : "add";
  }

  function selectImportedPdfAnnotationFromOverlayClick({
    annotationId,
    selectionMode,
  }: {
    annotationId: string;
    selectionMode: MarqueeSelectionMode;
  }) {
    dispatch({
      type: "MARQUEE_SELECTION_REPLACED",
      pinIds: [],
      annotationIds: [],
      ...selectionModeDetail(selectionMode),
    });
    dispatchWalkthroughEvent("walkthrough.pdfAnnotations.selection.changed", {
      walkthroughId,
      annotationIds: [annotationId],
      pageKey: `${floorId}:${pageIndex}`,
      ...selectionModeDetail(selectionMode),
    });
    dispatch({ type: "POPUPS_ALL_CLOSED" });
  }

  function maybeSelectImportedPdfAnnotationFromOverlayClick(
    e:
      | ReactPointerEvent<HTMLDivElement>
      | ReactMouseEvent<HTMLDivElement, MouseEvent>,
  ) {
    if (overlayState.activeTool !== "select") return false;
    if ((e.target as Element).closest("[data-pin-id]")) return false;
    const annotationId = importedPdfAnnotationHitAtPoint({
      overlay: e.currentTarget,
      clientX: e.clientX,
      clientY: e.clientY,
    });
    if (!annotationId) return false;

    const selectionMode = selectionModeForImportedPdfAnnotationClick({
      overlay: e.currentTarget,
      annotationId,
      shiftKey: e.shiftKey,
      altKey: e.altKey,
    });
    e.preventDefault();
    e.stopPropagation();
    suppressNextOverlayClickRef.current = true;
    selectImportedPdfAnnotationFromOverlayClick({ annotationId, selectionMode });
    return true;
  }

  function commitMarqueeSelection(overlay: HTMLElement, drag: MarqueeDragState) {
    const marqueeRect = getMarqueeRect(drag);
    const direction = marqueeDragDirection(drag);
    const mode = drag.lasso?.mode ?? "window";
    const trail = drag.lasso && simplifyLassoPoints(
      [...drag.lasso.points, { x: drag.endX, y: drag.endY }], 1.5 * drag.inverseScale,
    );
    const lassoGeometry = trail
      ? (mode === "fence" ? normalizeLassoTrail(trail) : resolveLassoPolygon(trail))
      : null;
    if (trail && !lassoGeometry) return;
    const hits = (items: MarqueeSelectable[]) => lassoGeometry
      ? resolveLassoSelection(items, lassoGeometry, mode)
      : resolveMarqueeHits({ marqueeRect, direction, items });
    const pinIds = hits(buildNodeSelectables(overlay));
    const annotationIds = hits(buildAnnotationSelectables(overlay));
    const importedPdfAnnotationIds = Array.from(new Set(hits(buildImportedPdfAnnotationSelectables(overlay))));
    const onPage = drag.selectionMode === "add" ? idsOnPageOf(overlay) : null;
    dispatch({
      type: "MARQUEE_SELECTION_REPLACED",
      pinIds,
      annotationIds,
      ...selectionModeDetail(drag.selectionMode),
      ...(onPage ? { onPage } : {}),
    });
    dispatchWalkthroughEvent("walkthrough.pdfAnnotations.selection.changed", {
      walkthroughId,
      annotationIds: importedPdfAnnotationIds,
      pageKey: `${floorId}:${pageIndex}`,
      ...selectionModeDetail(drag.selectionMode),
    });
    dispatch({ type: "POPUPS_ALL_CLOSED" });
  }

  function shouldStartMarquee(target: EventTarget | null) {
    if (overlayState.activeTool !== "select" || selection.mode === "text") return false;
    return !(
      target instanceof Element &&
      target.closest("[data-pin-id], [data-pdf-imported-annotation-id]")
    );
  }

  function startMarqueeDrag({
    overlay,
    clientX,
    clientY,
    pointerId,
    input,
    selectionMode,
    pointerType = "mouse",
    ctrlLasso = false,
    keepOnClick = false,
  }: {
    overlay: HTMLElement;
    clientX: number;
    clientY: number;
    pointerId: number | null;
    input: MarqueeDragState["input"];
    pointerType?: string;
    selectionMode: MarqueeSelectionMode;
    /** Survey's ctrl-lasso (Drawboard): Cmd/Ctrl + drag draws a lasso this once. */
    ctrlLasso?: boolean;
    /** The press picked a mark: a release without a drag keeps that pick. */
    keepOnClick?: boolean;
  }) {
    const overlayRect = overlayScreenRect(overlay);
    const { width: localWidth, height: localHeight } = overlayLocalSize(overlay, overlayRect);
    const start = screenPointToLocalPoint({
      clientX,
      clientY,
      overlayRect,
      localWidth,
      localHeight,
    });
    const scale = localScale({
      overlayRect,
      localWidth,
      localHeight,
    });
    const intent = getLassoGestureIntent({
      pointerType, shiftKey: selectionMode === "add", altKey: selectionMode === "subtract",
    }, selection.operation, selection.lassoMode);
    const lassoDrag = selection.mode === "lasso" || ctrlLasso;
    marqueeDragRef.current = {
      screenStartX: clientX, screenEndX: clientX, inverseScale: 1 / scale.x,
      lasso: lassoDrag ? { points: [start], mode: intent.modeOverride } : undefined,
      startX: start.x,
      startY: start.y,
      endX: start.x,
      endY: start.y,
      pointerId,
      pointerType,
      input,
      keepOnClick,
      active: false,
      selectionMode: lassoDrag ? (intent.altHeld ? "subtract" : intent.shiftHeld ? "add" : "replace") : selectionMode,
    };
  }

  function updateMarqueeDrag({
    overlay,
    clientX,
    clientY,
  }: {
    overlay: HTMLElement;
    clientX: number;
    clientY: number;
  }) {
    const drag = marqueeDragRef.current;
    if (!drag) return;
    const overlayRect = overlayScreenRect(overlay);
    const { width: localWidth, height: localHeight } = overlayLocalSize(overlay, overlayRect);
    const end = screenPointToLocalPoint({
      clientX,
      clientY,
      overlayRect,
      localWidth,
      localHeight,
    });
    const next = {
      ...drag,
      screenEndX: clientX,
      endX: Math.max(0, Math.min(localWidth, end.x)),
      endY: Math.max(0, Math.min(localHeight, end.y)),
      active:
        drag.active ||
        Math.abs(end.x - drag.startX) >= MARQUEE_MIN_DRAG_PX * drag.inverseScale ||
        Math.abs(end.y - drag.startY) >= MARQUEE_MIN_DRAG_PX * drag.inverseScale,
    };
    if (next.lasso) {
      const lasso = next.lasso;
      const point = { x: next.endX, y: next.endY };
      if (shouldSampleLassoPoint(lasso.points.at(-1), point, drag.inverseScale)) lasso.points.push(point);
      lasso.mode ??= getLassoModeFromTrail([{ x: drag.screenStartX, y: 0 }, { x: clientX, y: 0 }]);
    }
    marqueeDragRef.current = next;
    if (next.active) {
      setMarquee({
        rect: getMarqueeRect(next),
        direction: marqueeDragDirection(next),
        lasso: next.lasso ? { points: next.lasso.points, mode: next.lasso.mode ?? "window" } : undefined,
      });
    }
  }

  function finishMarqueeDrag(overlay: HTMLElement): MarqueeDragState | null {
    const activeMarquee = marqueeDragRef.current;
    if (!activeMarquee) return null;
    marqueeDragRef.current = null;
    setMarquee(null);
    if (activeMarquee.active) {
      commitMarqueeSelection(overlay, activeMarquee);
    }
    return activeMarquee;
  }

  function cancelMarqueePointer(overlay: HTMLDivElement, pointerId: number) {
    const drag = marqueeDragRef.current;
    if (drag?.input !== "pointer" || drag.pointerId !== pointerId) return;
    marqueeDragRef.current = null;
    suppressNextOverlayClickRef.current = true;
    setMarquee(null);
    if (overlay.hasPointerCapture?.(pointerId)) overlay.releasePointerCapture(pointerId);
  }

  const cancelMarqueeRef = useRef(cancelMarqueePointer);
  useEffect(() => {
    cancelMarqueeRef.current = cancelMarqueePointer;
  });

  const pressedElsewhere = useRef(false);
  useEffect(() => {
    if (!ownsActiveViewer) return;
    const onPress = (event: PointerEvent) => {
      // The second finger of a zoom may land on another page, or beside them all.
      if (event.pointerType === "touch" && !event.isPrimary) {
        placeTap.current = null;
        const drag = marqueeDragRef.current;
        if (overlayRef.current && drag?.pointerType === "touch" && drag.pointerId !== null) {
          cancelMarqueeRef.current(overlayRef.current, drag.pointerId);
        }
      }
      // Asked now: a button that opens a card may be drawn anew before the lift.
      const page = overlayRef.current?.closest("[data-page-key]");
      // So is a dot of the pick: Alt-click takes a corner away, and the lift lands on the page.
      pressedElsewhere.current = !!page && event.target instanceof Element &&
        (!page.contains(event.target) || !!event.target.closest("[data-poly-vertex]"));
    };
    window.addEventListener("pointerdown", onPress, true);
    return () => window.removeEventListener("pointerdown", onPress, true);
  }, [ownsActiveViewer]);

  function placeNodeAtPress(clientX: number, clientY: number, pointerType: string) {
    disarmPlacedNodeTapRef.current?.();
    disarmPlacedNodeTapRef.current = null;
    if (placeNodeAt(clientX, clientY) && shouldGuardPlacedNodeTap(pointerType)) {
      disarmPlacedNodeTapRef.current = swallowTapClickOnPlacedNode({ clientX, clientY });
    }
  }

  function onPointerUp(e: React.PointerEvent<HTMLDivElement>) {
    const place = placeTap.current;
    placeTap.current = null;
    if (place?.pointer === e.pointerId && isPlaceMode && ownsActiveViewer) {
      placeNodeAtPress(place.x, place.y, e.pointerType);
      return;
    }
    const tap = pdfTap.current;
    pdfTap.current = null;
    const press = groundPress.current;
    groundPress.current = null;
    if (!ownsActiveViewer) return;
    if (e.button !== 0 || (e.pointerType === "touch" && !e.isPrimary)) return;
    if (suppressNextOverlayClickRef.current) {
      suppressNextOverlayClickRef.current = false;
      return;
    }
    const activeMarquee = marqueeDragRef.current;
    if (activeMarquee?.input === "pointer" && activeMarquee.pointerId === e.pointerId) {
      updateMarqueeDrag({
        overlay: e.currentTarget,
        clientX: e.clientX,
        clientY: e.clientY,
      });
      const finished = finishMarqueeDrag(e.currentTarget);
      try {
        e.currentTarget.releasePointerCapture(activeMarquee.pointerId);
      } catch {
        // Pointer capture is optional in older browser/test environments.
      }
      if (finished?.active) {
        return;
      }
      if (finished && (finished.keepOnClick || finished.selectionMode !== "replace")) {
        return;
      }
    }
    // A press that began on something else (the bar over a pick, a card) and let
    // go here is no click on the page: the pick stays, as in Survey.
    if (pressedElsewhere.current) {
      pressedElsewhere.current = false;
      return;
    }
    if (overlayState.dragPinId !== null) return;      // dragging a pin — drag handler owns the up event

    // D-07: if landing on existing pin while place-node is active, open that pin's popup.
    const pinHit = (e.target as Element).closest("[data-pin-id]");
    if (pinHit) {
      return;                         // pin onClick will handle it
    }

    // D-13: eraser tool empty-canvas clicks do nothing.
    if (overlayState.activeTool === "eraser") return;

    if (isPlaceMode) return;

    if (tap && tap.pointer === e.pointerId &&
        Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < MARQUEE_MIN_DRAG_PX &&
        pdfControlAt(e) === tap.target) {
      if (tap.target instanceof HTMLAnchorElement) tap.target.click();
      else setFormNotice(n => n + 1);
      return;
    }

    // Under Pan the mark layer picks on the lift, before this runs. A drag that
    // moved the page keeps the pick, as in Survey, and so does a tap on a mark.
    const page = e.currentTarget.closest<HTMLElement>("[data-page-key]");
    const tapped = press?.pointer === e.pointerId && Math.hypot(e.clientX - press.x, e.clientY - press.y) < GROUND_TAP_SLOP_PX;
    const onMark = tapped && Boolean(pageMarkAt(page, e.clientX, e.clientY, e.pointerType));
    if (isPanMode && (!tapped || onMark)) return;
    const beside = tapped && !onMark && nodeBesideTap(page, { x: e.clientX, y: e.clientY }, e.pointerType);
    if (beside) {
      beside.click();
      return;
    }

    // D-23 partial: empty-canvas click clears any selection and closes all popups.
    if (!isPlaceMode) {
      dispatch({ type: "PIN_DESELECTED" });
      dispatchWalkthroughEvent("walkthrough.pdfAnnotations.selection.changed", {
        walkthroughId,
        annotationIds: [],
        pageKey: `${floorId}:${pageIndex}`,
      });
      dispatch({ type: "POPUPS_ALL_CLOSED" });
      return;
    }
  }

  // On a phone a finger drag in Select draws the box or the loop, as in Survey
  // and Drawboard (Pan is its own tool there). On a desk screen a finger in
  // Rectangle Select still pans the page.
  const selectByFinger =
    ownsActiveViewer && overlayState.activeTool === "select" && !isPlaceMode &&
    (selection.mode === "lasso" || (phoneLayout && selection.mode === "rectangle"));

  // The mark layer hands over a press on a mark that was not picked
  // (selection/area-select-press.ts): the drag from there is a box or a lasso.
  const areaSelectRef = useRef<Parameters<typeof registerAreaSelect>[1] | null>(null);
  useLayoutEffect(() => {
    areaSelectRef.current = {
      begin: (press) => {
        const overlay = overlayRef.current;
        if (!overlay || !ownsActiveViewer || !shouldStartMarquee(null)) return false;
        if (press.pointerType === "touch" && !selectByFinger) return false;
        suppressNextOverlayClickRef.current = false;
        startMarqueeDrag({
          overlay,
          clientX: press.clientX,
          clientY: press.clientY,
          pointerId: press.pointerId,
          input: "pointer",
          pointerType: press.pointerType,
          selectionMode: "replace",
          keepOnClick: true,
        });
        try {
          overlay.setPointerCapture(press.pointerId);
        } catch {
          // Pointer capture is optional in older browser/test environments.
        }
        return true;
      },
      cancel: () => {
        const drag = marqueeDragRef.current;
        if (overlayRef.current && drag?.pointerId != null) cancelMarqueePointer(overlayRef.current, drag.pointerId);
      },
    };
  });
  useEffect(() => {
    const page = overlayRef.current?.parentElement;
    if (!page) return;
    return registerAreaSelect(page, {
      begin: (press) => areaSelectRef.current?.begin(press) ?? false,
      cancel: () => areaSelectRef.current?.cancel(),
    });
  }, []);

  return (
    <div
      ref={overlayRef}
      data-testid="pin-overlay"
      // A finger drawing a box or a lasso must not also pan the page under it,
      // or the loop shrinks to a line and picks nothing. Two fingers still zoom.
      data-no-pan={selectByFinger ? "" : undefined}
      className={`${PIN_OVERLAY_CLASS} ${cursorClass}`.trim()}
      style={{
        pointerEvents: ownsActiveViewer && !textSelect ? "auto" : "none",
        cursor: isMarqueeActive || lassoArmed
          ? "crosshair"
          : isPlaceMode
            ? "crosshair"
            : isEraserMode
              ? "pointer"
              : isPanMode
                ? "grab"
                : "default",
      }}
      onPointerUp={onPointerUp}
      onPointerDown={(e) => {
        pdfTap.current = null;
        if (!ownsActiveViewer) return;
        if (e.button !== 0) return;
        if (e.isPrimary) groundPress.current = { x: e.clientX, y: e.clientY, pointer: e.pointerId };
        if (selectByFinger && e.pointerType === "touch" && !e.isPrimary) return;
        suppressNextOverlayClickRef.current = false;
        if (maybeSelectImportedPdfAnnotationFromOverlayClick(e)) return;
        const target = e.isPrimary && pdfControlAt(e);
        if (target) pdfTap.current = { target, x: e.clientX, y: e.clientY, pointer: e.pointerId };
        if (isPlaceMode) {
          if ((e.target as Element).closest("[data-pin-id]")) return;
          e.preventDefault();
          e.stopPropagation();
          // A finger places on the lift, as in Survey: it may be the first of
          // two that zoom.
          if (e.pointerType === "touch") {
            placeTap.current = e.isPrimary ? { x: e.clientX, y: e.clientY, pointer: e.pointerId } : null;
            return;
          }
          placeNodeAtPress(e.clientX, e.clientY, e.pointerType);
          return;
        }
        if (e.pointerType === "touch" && !selectByFinger) {
          return;
        }
        if (!shouldStartMarquee(e.target)) return;

        e.preventDefault();
        startMarqueeDrag({
          overlay: e.currentTarget,
          clientX: e.clientX,
          clientY: e.clientY,
          pointerId: e.pointerId,
          input: "pointer",
          pointerType: e.pointerType,
          selectionMode: selectionModeFromModifiers(e),
          ctrlLasso: isCtrlLassoPress(e, selection.mode),
        });
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // Pointer capture is optional in older browser/test environments.
        }
      }}
      onPointerMove={(e) => {
        const tap = pdfTap.current;
        if (tap && (e.pointerId !== tap.pointer || Math.hypot(e.clientX - tap.x, e.clientY - tap.y) >= MARQUEE_MIN_DRAG_PX)) {
          pdfTap.current = null;
        }
        if (!ownsActiveViewer) return;
        const drag = marqueeDragRef.current;
        if (!drag || drag.input !== "pointer" || drag.pointerId !== e.pointerId) return;
        e.preventDefault();
        for (const sample of getLassoPointerSamples(e)) updateMarqueeDrag({
          overlay: e.currentTarget,
          clientX: sample.clientX,
          clientY: sample.clientY,
        });
      }}
      onPointerCancel={(e) => {
        pdfTap.current = null;
        placeTap.current = null;
        cancelMarqueePointer(e.currentTarget, e.pointerId);
      }}
      onLostPointerCapture={(e) => cancelMarqueePointer(e.currentTarget, e.pointerId)}
      onMouseDown={(e) => {
        if (!ownsActiveViewer) return;
        if (e.button !== 0 || marqueeDragRef.current || isPlaceMode) return;
        if (suppressNextOverlayClickRef.current) return;
        if (maybeSelectImportedPdfAnnotationFromOverlayClick(e)) return;
        if (!shouldStartMarquee(e.target)) return;
        e.preventDefault();
        startMarqueeDrag({
          overlay: e.currentTarget,
          clientX: e.clientX,
          clientY: e.clientY,
          pointerId: null,
          input: "mouse",
          selectionMode: selectionModeFromModifiers(e),
          ctrlLasso: isCtrlLassoPress(e, selection.mode),
        });
      }}
      onMouseMove={(e) => {
        if (!ownsActiveViewer) return;
        const drag = marqueeDragRef.current;
        if (!drag || drag.input !== "mouse" || (e.buttons & 1) !== 1) return;
        updateMarqueeDrag({
          overlay: e.currentTarget,
          clientX: e.clientX,
          clientY: e.clientY,
        });
      }}
      onMouseUp={(e) => {
        if (!ownsActiveViewer) return;
        if (e.button !== 0) return;
        if (suppressNextOverlayClickRef.current) {
          suppressNextOverlayClickRef.current = false;
          return;
        }
        const activeMarquee = marqueeDragRef.current;
        if (activeMarquee?.input !== "mouse") return;
        updateMarqueeDrag({
          overlay: e.currentTarget,
          clientX: e.clientX,
          clientY: e.clientY,
        });
        finishMarqueeDrag(e.currentTarget);
      }}
    >
      <StackedToast show={formNotice > 0 && ownsActiveViewer} kind="info" clockKey={formNotice} onDone={() => setFormNotice(0)}>
        <div role="status" className={TOAST}>{PDF_FORM_NOTICE}</div>
      </StackedToast>
      {nodes.map((n) => {
        // Plan 03-09: prefer optimistic drag-end position over the stale prop coords.
        // updateNodeAction no longer revalidates the route, so initialData.nodes only
        // refreshes on full reload; until then this map keeps the new coords visible.
        const optimistic = movedNodes?.get(n.id) ?? overlayState.optimisticPositions.get(n.id);
        return (
          <Pin
            key={nodeDrawKey(n.id)}
            pinId={n.id}
            title={n.title}
            xPct={optimistic?.xPct ?? n.xPct}
            yPct={optimistic?.yPct ?? n.yPct}
            pageIndex={n.pageIndex}
            floorId={n.floor_id}
            isSelected={overlayState.selectedPinIds.has(n.id)}
            isPopupOpen={overlayState.openPopupIds.has(n.id)}
            isDragging={overlayState.dragPinId === n.id}
            isPlaybackHighlighted={overlayState.playbackHighlightedNodeId === n.id}
            onPlaybackSeek={onPlaybackSeek}
            dragEnabled={dragEnabled}
            activeTool={overlayState.activeTool}
            nodeType={n.nodeTypeId ? nodeTypeById?.get(n.nodeTypeId) : undefined}
            dispatch={dispatch}
            onPinMount={onPinMount}
            onEraserClick={onEraserClick}
            cursorOverride={isMarqueeActive ? "crosshair" : isPanMode ? "grab" : undefined}
            zoom={zoom}
            pickDrag={pickDrag}
          />
        );
      })}
      {marquee?.lasso ? (
        <svg data-testid="lasso-selection" data-lasso-mode={marquee.lasso.mode}
          className="pointer-events-none absolute inset-0 z-[9999] h-full w-full">
          <path
            d={marquee.lasso.points.map(({ x, y }, index) => `${index ? "L" : "M"}${x} ${y}`).join(" ") + (marquee.lasso.mode === "fence" ? "" : " Z")}
            fill={AREA_SELECT_LOOK[marquee.lasso.mode].fill}
            fillRule="evenodd"
            stroke={AREA_SELECT_LOOK[marquee.lasso.mode].stroke}
            strokeDasharray={AREA_SELECT_LOOK[marquee.lasso.mode].dash}
            strokeWidth="1" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke"
          />
        </svg>
      ) : marquee ? (
        <div
          data-testid="marquee-selection"
          className="pointer-events-none absolute z-[9999]"
          style={{
            left: marquee.rect.left,
            top: marquee.rect.top,
            width: marquee.rect.width,
            height: marquee.rect.height,
            background: AREA_SELECT_LOOK[marquee.direction].fill,
          }}
        >
          <svg
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
          >
            <rect
              x="0"
              y="0"
              width="100%"
              height="100%"
              fill="none"
              stroke={AREA_SELECT_LOOK[marquee.direction].stroke}
              strokeWidth="1"
              vectorEffect="non-scaling-stroke"
              strokeDasharray={AREA_SELECT_LOOK[marquee.direction].dash}
            />
          </svg>
        </div>
      ) : null}
    </div>
  );
}

function samePageNodes(
  previous: readonly NodeRecord[],
  next: readonly NodeRecord[],
): boolean {
  if (previous === next) return true;
  if (previous.length !== next.length) return false;
  for (let index = 0; index < previous.length; index++) {
    if (previous[index] !== next[index]) return false;
  }
  return true;
}

function pageContainsNodeId(nodes: readonly NodeRecord[], nodeId: string | null): boolean {
  if (!nodeId) return false;
  return nodes.some((node) => node.id === nodeId);
}

function samePageSetMembership({
  nodes,
  previous,
  next,
}: {
  nodes: readonly NodeRecord[];
  previous: ReadonlySet<string>;
  next: ReadonlySet<string>;
}): boolean {
  if (previous === next) return true;
  for (const node of nodes) {
    if (previous.has(node.id) !== next.has(node.id)) return false;
  }
  return true;
}

function samePageOptimisticPositions({
  nodes,
  previous,
  next,
}: {
  nodes: readonly NodeRecord[];
  previous: ReadonlyMap<string, OptimisticPosition>;
  next: ReadonlyMap<string, OptimisticPosition>;
}): boolean {
  if (previous === next) return true;
  for (const node of nodes) {
    const previousPosition = previous.get(node.id);
    const nextPosition = next.get(node.id);
    if (previousPosition === nextPosition) continue;
    if (
      previousPosition?.xPct !== nextPosition?.xPct ||
      previousPosition?.yPct !== nextPosition?.yPct
    ) {
      return false;
    }
  }
  return true;
}

export function arePinOverlayPropsEqual(
  previous: Readonly<PinOverlayProps>,
  next: Readonly<PinOverlayProps>,
): boolean {
  if (
    previous.walkthroughId !== next.walkthroughId ||
    previous.floorId !== next.floorId ||
    previous.pageIndex !== next.pageIndex ||
    previous.allNodeCount !== next.allNodeCount ||
    previous.nextNodeTitle !== next.nextNodeTitle ||
    previous.dispatch !== next.dispatch ||
    previous.selectedNodeTypeId !== next.selectedNodeTypeId ||
    previous.nodeTypeById !== next.nodeTypeById ||
    previous.onPinMount !== next.onPinMount ||
    previous.onEraserClick !== next.onEraserClick ||
    previous.onPlaybackSeek !== next.onPlaybackSeek ||
    previous.zoom !== next.zoom ||
    previous.pageLocation !== next.pageLocation ||
    !samePageNodes(previous.nodes, next.nodes)
  ) {
    return false;
  }

  const previousState = previous.overlayState;
  const nextState = next.overlayState;
  if (
    previousState.activeTool !== nextState.activeTool ||
    previousState.dragPinId !== nextState.dragPinId
  ) {
    return false;
  }

  if (
    previousState.playbackHighlightedNodeId !== nextState.playbackHighlightedNodeId &&
    (pageContainsNodeId(previous.nodes, previousState.playbackHighlightedNodeId) ||
      pageContainsNodeId(next.nodes, nextState.playbackHighlightedNodeId))
  ) {
    return false;
  }

  return (
    samePageSetMembership({
      nodes: previous.nodes,
      previous: previousState.openPopupIds,
      next: nextState.openPopupIds,
    }) &&
    samePageSetMembership({
      nodes: previous.nodes,
      previous: previousState.selectedPinIds,
      next: nextState.selectedPinIds,
    }) &&
    samePageOptimisticPositions({
      nodes: previous.nodes,
      previous: previousState.optimisticPositions,
      next: nextState.optimisticPositions,
    })
  );
}

const PinOverlayHeld = memo(PinOverlayComponent, arePinOverlayPropsEqual);

/**
 * A change of tool restyles every Node. On a page out of sight that waits
 * until the page is near: with 1,500 Nodes it held the key press up.
 */
export const PinOverlay = memo(function PinOverlay({ overlayState, ...props }: PinOverlayProps) {
  const near = usePageNear();
  const [tool, setTool] = useState(overlayState.activeTool);
  if (near && tool !== overlayState.activeTool) setTool(overlayState.activeTool);
  const shown = near || tool === overlayState.activeTool ? overlayState : { ...overlayState, activeTool: tool };
  return <PinOverlayHeld {...props} overlayState={shown} />;
}, arePinOverlayPropsEqual);
