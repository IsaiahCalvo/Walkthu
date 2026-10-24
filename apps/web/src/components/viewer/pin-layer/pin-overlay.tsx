"use client";
import {pageViewFromElement,pageViewSize,type PageViewTransform} from "@/lib/page-view-transform";
import {
  memo,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  useTransition,
  type Dispatch,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { Pin } from "./pin";
import {usePanPinClickAway} from "./use-pan-pin-click-away";
import {useSelectionSettings} from "../survey/selection-mode-store";
import {resolveLassoSelection} from "./lasso-selection";
import {getLassoModeFromTrail,getLassoGestureIntent,getLassoPointerSamples,shouldSampleLassoPoint,simplifyLassoPoints,cycleLassoMode,normalizeLassoPolygon,normalizeLassoTrail,type LassoPoint,type LassoMode} from "../survey/utils/lassoGeometry";
import {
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
  screenBoundsToLocalBounds,
  screenPointToLocalPoint,
  type MarqueeDirection,
  type MarqueeRect,
  type MarqueeSelectable,
} from "./marquee-selection";
import { createNodeAction } from "@/app/actions/node-actions";
import { dispatchWalkthroughEvent } from "@/lib/walkthrough-events";
import type {
  MarqueeSelectionMode,
  OptimisticPosition,
  PinLayerAction,
} from "./pin-state";
import type { ToolId } from "../viewer-toolbar";
import { useViewerActiveState } from "../viewer-active-state";
import type { NodeRecord, NodeTypeRecord } from "@/lib/walkthroughs";

export type PinOverlayProps = {
  walkthroughId: string;
  floorId: string;
  pageIndex: number;
  nodes: readonly NodeRecord[];       // already filtered to (floorId, pageIndex) by parent
  allNodeCount?: number;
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
  startX: number;
  startY: number;
  endX: number;
  endY: number;
  pointerId: number | null;
  screenStartX: number;
  screenEndX: number;
  input: "pointer" | "mouse";
  active: boolean;
  selectionMode: MarqueeSelectionMode;
  lassoPoints?:LassoPoint[];
  lassoMode?:LassoMode;
  modeOverride?:LassoMode|null;
  inverseScale:number;
  preserveSelectionOnClick?: boolean;
};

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
    interiorSelectable: annotationEl.dataset.annotationInterior === "true",
    points,
    strokeWidth: Number.isFinite(strokeWidth) ? Math.max(0, strokeWidth) : 0,
  };
}

function geometryScale({
  overlayRect,
  localWidth,
  localHeight,
  view,
}: {
  overlayRect: DOMRect;
  localWidth: number;
  localHeight: number;
  view?:PageViewTransform;
}) {
  return {
    x: overlayRect.width > 0 && localWidth > 0 ? overlayRect.width / pageViewSize(localWidth,localHeight,view).width : 1,
    y: overlayRect.height > 0 && localHeight > 0 ? overlayRect.height / pageViewSize(localWidth,localHeight,view).height : 1,
  };
}

function importedAnnotationGeometriesFromElement({
  annotationEl,
  overlayRect,
  localWidth,
  localHeight,
  view,
}: {
  annotationEl: HTMLElement | SVGElement;
  overlayRect: DOMRect;
  localWidth: number;
  localHeight: number;
  view?:PageViewTransform;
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
    view,
  });
  const localBoxWidth = Math.max(0, localBounds.right - localBounds.left);
  const localBoxHeight = Math.max(0, localBounds.bottom - localBounds.top);
  if (localBoxWidth <= 0 || localBoxHeight <= 0) return [];

  const strokeWidth = Number(annotationEl.dataset.pdfImportedAnnotationStrokeWidth);
  const scale = geometryScale({ overlayRect, localWidth, localHeight,view });
  const averageScale = (scale.x + scale.y) / 2 || 1;
  const localStrokeWidth = Number.isFinite(strokeWidth)
    ? Math.max(strokeWidth, 8) / averageScale
    : 0;

  const geometries: MarqueeGeometry[] = [];
  for (const path of rawPaths.split(";")) {
    const points: Array<{ x: number; y: number }> = [];
    for (const pair of path.trim().split(/\s+/)) {
      const [rawX, rawY] = pair.split(",");
      const xPct = Number(rawX);
      const yPct = Number(rawY);
      if (!Number.isFinite(xPct) || !Number.isFinite(yPct)) continue;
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
  overlayState,
  dispatch,
  selectedNodeTypeId = null,
  nodeTypeById,
  onPinMount,
  onEraserClick,
  onPlaybackSeek,
  zoom = 1,
}: PinOverlayProps) {
  const activeViewer = useViewerActiveState();
  const selectionSettings=useSelectionSettings();
  const ownsActiveViewer =
    activeViewer.isActive && activeViewer.walkthroughId === walkthroughId;
  const [, startTransition] = useTransition();
  const [marquee, setMarquee] = useState<{
    rect: MarqueeRect;
    direction: MarqueeDirection;
  } | null>(null);
  const marqueeDragRef = useRef<MarqueeDragState | null>(null);
  const overlayElementRef=useRef<HTMLDivElement>(null);
  const [lasso,setLasso]=useState<{points:LassoPoint[];mode:LassoMode}|null>(null);
  const isPlaceMode = overlayState.activeTool === "place-node";
  const isEraserMode = overlayState.activeTool === "eraser";
  const dragEnabled = PIN_TOOLS.has(overlayState.activeTool);  // D-08
  const isMarqueeActive = ownsActiveViewer && marquee !== null;
  const isPanMode = overlayState.activeTool === "pan";
  usePanPinClickAway(overlayElementRef, ownsActiveViewer && isPanMode, () => {
    if (overlayState.dragPinId !== null) return;
    dispatch({type:"PIN_DESELECTED"});
    dispatchWalkthroughEvent("walkthrough.pdfAnnotations.selection.changed", {walkthroughId,annotationIds:[],pageKey:`${floorId}:${pageIndex}`});
    dispatch({type:"POPUPS_ALL_CLOSED"});
  });
  const suppressNextOverlayClickRef = useRef(false);

  useEffect(()=>{
    const cancel=()=>{marqueeDragRef.current=null;setMarquee(null);setLasso(null);};
    cancel();
  },[selectionSettings.mode,overlayState.activeTool]);
  useEffect(()=>{
    const key=(event:KeyboardEvent)=>{
      const drag=marqueeDragRef.current;
      if(!drag)return;
      if(event.key==="Escape"){
        event.preventDefault();event.stopPropagation();
        marqueeDragRef.current=null;setMarquee(null);setLasso(null);suppressNextOverlayClickRef.current=true;
      }else if((event.code==="Space"||event.key===" ")&&drag.lassoPoints){
        event.preventDefault();event.stopPropagation();
        drag.modeOverride=cycleLassoMode(drag.modeOverride||drag.lassoMode||"window");
        setLasso({points:drag.lassoPoints,mode:drag.modeOverride});
      }
    };
    document.addEventListener("keydown",key,true);
    return()=>document.removeEventListener("keydown",key,true);
  },[]);

  useEffect(() => {
    if (ownsActiveViewer) return;
    marqueeDragRef.current = null;
    suppressNextOverlayClickRef.current = false;
    if (!marquee && !lasso) return;
    return deferStateSync(() => {setMarquee(null);setLasso(null);});
  }, [marquee, lasso, ownsActiveViewer]);

  // Cursor class for the overlay div — pointer-events must be auto when pins are clickable.
  const cursorClass = isPlaceMode
    ? PIN_OVERLAY_PLACE_CURSOR_CLASS                   // cursor-crosshair pointer-events-auto
    : isEraserMode
      ? "cursor-pointer pointer-events-auto"           // D-13: eraser clicks pins
      : overlayState.activeTool === "select"
        ? "cursor-default pointer-events-auto"
      : "pointer-events-none";                         // other tools: pass through

  function createTempNodeId(): string {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      return `optimistic-${crypto.randomUUID()}`;
    }
    return `optimistic-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  }

  function placeNodeAt(clientX: number, clientY: number) {
    const coord = tapToCanonical(clientX, clientY);
    if (!coord) return;
    if (coord.floorId !== floorId || coord.pageIndex !== pageIndex) return;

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
        title: nextDefaultNodeTitleFromCount(allNodeCount),
        nodeTypeId: selectedNodeTypeId,
        pageIndex: coord.pageIndex,
        xPct: coord.xPct,
        yPct: coord.yPct,
        updated_at: new Date().toISOString(),
        created_during_recording_id: null,
      },
    });
    dispatch({ type: "PIN_CREATED_OPEN_POPUP", nodeId: tempId });
    dispatchWalkthroughEvent("walkthrough.node.placed", {
      walkthroughId,
      nodeId: tempId,
    });

    startTransition(async () => {
      const result = await createNodeAction({
        walkthroughId,
        floorId: coord.floorId,
        pageIndex: coord.pageIndex,
        xPct: coord.xPct,
        yPct: coord.yPct,
        nodeTypeId: selectedNodeTypeId,
      });
      if (result.ok) {
        dispatch({
          type: "OPTIMISTIC_NODE_CONFIRMED",
          tempId,
          node: {
            id: result.node.id,
            floor_id: result.node.floorId,
            title: result.node.title,
            nodeTypeId: result.node.nodeTypeId,
            pageIndex: result.node.pageIndex,
            xPct: result.node.xPct,
            yPct: result.node.yPct,
            updated_at: result.node.updatedAt,
            created_during_recording_id: result.node.createdDuringRecordingId,
          },
        });
        dispatchWalkthroughEvent("walkthrough.node.created", {
          walkthroughId,
          nodeId: result.node.id,
          counted: true,
        });
      } else {
        dispatch({ type: "OPTIMISTIC_NODE_REMOVED", nodeId: tempId });
        dispatchWalkthroughEvent("walkthrough.node.createFailed", {
          walkthroughId,
          nodeId: tempId,
        });
      }
    });
  }

  function buildNodeSelectables(overlay: HTMLElement): MarqueeSelectable[] {
    const overlayRect = overlay.getBoundingClientRect();
    const localWidth = overlay.offsetWidth;
    const localHeight = overlay.offsetHeight;
    const view=pageViewFromElement(overlay.parentElement??overlay);
    return nodes.map((node) => {
      const pinEl = overlay.querySelector<HTMLElement>(
        `[data-pin-id="${CSS.escape(node.id)}"]`,
      );
      if (pinEl) {
        const pinRect = pinEl.getBoundingClientRect();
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
          view,
          }),
        };
      }

      const radius = zoom > 1 ? 11 / Math.sqrt(zoom) : 11;
      const centerX = node.xPct * localWidth;
      const centerY = node.yPct * localHeight;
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
    const overlayRect = overlay.getBoundingClientRect();
    const localWidth = overlay.offsetWidth;
    const localHeight = overlay.offsetHeight;
    const view=pageViewFromElement(overlay.parentElement??overlay);
    return Array.from(pageWrapper.querySelectorAll<SVGGraphicsElement>("[data-annotation-id]"))
      .map((annotationEl) => {
        const id = annotationEl.dataset.annotationId;
        if (!id || id.startsWith("optimistic-")) return null;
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
          view,
          }),
        } satisfies MarqueeSelectable;
      })
      .filter((item): item is MarqueeSelectable => item !== null);
  }

  function buildImportedPdfAnnotationSelectables(overlay: HTMLElement): MarqueeSelectable[] {
    const pageWrapper = overlay.parentElement;
    if (!pageWrapper) return [];
    const overlayRect = overlay.getBoundingClientRect();
    const localWidth = overlay.offsetWidth;
    const localHeight = overlay.offsetHeight;
    const view=pageViewFromElement(overlay.parentElement??overlay);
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
      view,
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
        view,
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
      overlayRect: overlay.getBoundingClientRect(),
      localWidth: overlay.offsetWidth,
      localHeight: overlay.offsetHeight,
      view:pageViewFromElement(overlay.parentElement??overlay),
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
    if(drag.lassoPoints){
      const mode=drag.modeOverride||drag.lassoMode||"window";
      if(!(mode==="fence"?normalizeLassoTrail(drag.lassoPoints):normalizeLassoPolygon(drag.lassoPoints)))return;
    }
    const marqueeRect = getMarqueeRect(drag);
    const direction = getMarqueeDirection({startX:drag.screenStartX,endX:drag.screenEndX});
    const resolve=(items:MarqueeSelectable[])=>drag.lassoPoints
      ? resolveLassoSelection(items,drag.lassoPoints,drag.modeOverride||drag.lassoMode||"window")
      : resolveMarqueeHits({marqueeRect,direction,items});
    const pinIds = resolve(buildNodeSelectables(overlay));
    const annotationIds = resolve(buildAnnotationSelectables(overlay));
    const importedPdfAnnotationIds=resolve(buildImportedPdfAnnotationSelectables(overlay));
    dispatch({
      type: "MARQUEE_SELECTION_REPLACED",
      pinIds,
      annotationIds,
      ...selectionModeDetail(drag.selectionMode),
    });
    dispatchWalkthroughEvent("walkthrough.pdfAnnotations.selection.changed", {
      walkthroughId,
      annotationIds: importedPdfAnnotationIds,
      pageKey: `${floorId}:${pageIndex}`,
      ...selectionModeDetail(drag.selectionMode),
    });
    dispatch({ type: "POPUPS_ALL_CLOSED" });
  }

  const beginAreaFromAnnotation=useEffectEvent((event:Event)=>{
    if(!ownsActiveViewer || !["select","text-select"].includes(overlayState.activeTool))return;
    const overlay=overlayElementRef.current;
    if(!overlay)return;
    const detail=(event as CustomEvent<{clientX:number;clientY:number;pointerId:number;pointerType:string;shiftKey:boolean;altKey:boolean}>).detail;
    startMarqueeDrag({overlay,...detail,input:"pointer",selectionMode:selectionModeFromModifiers(detail)});
    if(marqueeDragRef.current)marqueeDragRef.current.preserveSelectionOnClick=true;
    try{overlay.setPointerCapture(detail.pointerId);}catch{/* Capture is optional in synthetic event environments. */}
  });
  useEffect(()=>{
    const wrapper=overlayElementRef.current?.parentElement;
    wrapper?.addEventListener("walkthrough:selection-area-start",beginAreaFromAnnotation);
    return()=>wrapper?.removeEventListener("walkthrough:selection-area-start",beginAreaFromAnnotation);
  },[]);

  function shouldStartMarquee(target: EventTarget | null) {
    if (overlayState.activeTool !== "select") return false;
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
    pointerType,
  }: {
    overlay: HTMLElement;
    clientX: number;
    clientY: number;
    pointerId: number | null;
    input: MarqueeDragState["input"];
    selectionMode: MarqueeSelectionMode;
    pointerType?:string;
  }) {
    const start = screenPointToLocalPoint({
      clientX,
      clientY,
      overlayRect: overlay.getBoundingClientRect(),
      localWidth: overlay.offsetWidth,
      localHeight: overlay.offsetHeight,
      view:pageViewFromElement(overlay.parentElement??overlay),
    });
    const rect=overlay.getBoundingClientRect();
    const view=pageViewSize(overlay.offsetWidth,overlay.offsetHeight,pageViewFromElement(overlay.parentElement??overlay));
    const intent=getLassoGestureIntent({pointerType,shiftKey:selectionMode==="add",altKey:selectionMode==="subtract"},selectionSettings.operation,selectionSettings.lassoMode);
    marqueeDragRef.current = {
      startX: start.x,
      screenStartX:clientX,screenEndX:clientX,
      startY: start.y,
      endX: start.x,
      endY: start.y,
      pointerId,
      input,
      active: false,
      selectionMode:selectionSettings.mode==="lasso"?(intent.altHeld?"subtract":intent.shiftHeld?"add":"replace"):selectionMode,
      inverseScale:view.width/(rect.width||view.width),
      ...(selectionSettings.mode==="lasso"?{lassoPoints:[start],modeOverride:intent.modeOverride}:{}),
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
    const end = screenPointToLocalPoint({
      clientX,
      clientY,
      overlayRect: overlay.getBoundingClientRect(),
      localWidth: overlay.offsetWidth,
      localHeight: overlay.offsetHeight,
      view:pageViewFromElement(overlay.parentElement??overlay),
    });
    const next = {
      ...drag,
      screenEndX:clientX,
      endX: Math.max(0, Math.min(overlay.offsetWidth, end.x)),
      endY: Math.max(0, Math.min(overlay.offsetHeight, end.y)),
      active:
        drag.active ||
        Math.abs(end.x - drag.startX) >= MARQUEE_MIN_DRAG_PX * drag.inverseScale ||
        Math.abs(end.y - drag.startY) >= MARQUEE_MIN_DRAG_PX * drag.inverseScale,
    };
    if(drag.lassoPoints){
      const points=shouldSampleLassoPoint(drag.lassoPoints.at(-1),end,drag.inverseScale)?[...drag.lassoPoints,end]:drag.lassoPoints;
      next.lassoPoints=points;
      next.lassoMode=drag.lassoMode||getLassoModeFromTrail([{x:drag.screenStartX,y:0},{x:clientX,y:0}])||undefined;
    }
    marqueeDragRef.current = next;
    if (next.active && next.lassoPoints) {
      setLasso({points:next.lassoPoints,mode:next.modeOverride||next.lassoMode||"window"});
    } else if (next.active) {
      setMarquee({
        rect: getMarqueeRect(next),
        direction: getMarqueeDirection({startX:next.screenStartX,endX:next.screenEndX}),
      });
    }
  }

  function finishMarqueeDrag(overlay: HTMLElement): MarqueeDragState | null {
    const activeMarquee = marqueeDragRef.current;
    if (!activeMarquee) return null;
    marqueeDragRef.current = null;
    setMarquee(null);
    setLasso(null);
    if (activeMarquee.active) {
      if(activeMarquee.lassoPoints)activeMarquee.lassoPoints=simplifyLassoPoints([...activeMarquee.lassoPoints,{x:activeMarquee.endX,y:activeMarquee.endY}],1.5*activeMarquee.inverseScale);
      commitMarqueeSelection(overlay, activeMarquee);
    }
    return activeMarquee;
  }

  function onPointerUp(e: React.PointerEvent<HTMLDivElement>) {
    if (!ownsActiveViewer) return;
    if (e.button !== 0) return;
    if (suppressNextOverlayClickRef.current) {
      suppressNextOverlayClickRef.current = false;
      return;
    }
    const activeMarquee = marqueeDragRef.current;
    if (activeMarquee?.input === "pointer" && activeMarquee.pointerId === e.pointerId) {
      updateMarqueeDrag({overlay:e.currentTarget,clientX:e.clientX,clientY:e.clientY});
      finishMarqueeDrag(e.currentTarget);
      try {
        e.currentTarget.releasePointerCapture(activeMarquee.pointerId);
      } catch {
        // Pointer capture is optional in older browser/test environments.
      }
      if (activeMarquee.active) {
        return;
      }
      if (activeMarquee.preserveSelectionOnClick || activeMarquee.selectionMode !== "replace") {
        return;
      }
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

  return (
    <div
      ref={overlayElementRef}
      data-testid="pin-overlay"
      className={`${PIN_OVERLAY_CLASS} ${cursorClass}`.trim()}
      style={{
        pointerEvents: ownsActiveViewer && !isPanMode && (PIN_TOOLS.has(overlayState.activeTool)||isEraserMode) ? "auto" : "none",
        cursor: isMarqueeActive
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
        if (!ownsActiveViewer) return;
        if (e.button !== 0) return;
        if (maybeSelectImportedPdfAnnotationFromOverlayClick(e)) return;
        if (isPlaceMode) {
          if ((e.target as Element).closest("[data-pin-id]")) return;
          e.preventDefault();
          e.stopPropagation();
          placeNodeAt(e.clientX, e.clientY);
          return;
        }
        if (!shouldStartMarquee(e.target)) return;

        startMarqueeDrag({
          overlay: e.currentTarget,
          clientX: e.clientX,
          clientY: e.clientY,
          pointerId: e.pointerId,
          input: "pointer",
          pointerType:e.pointerType,
          selectionMode: selectionModeFromModifiers(e),
        });
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // Pointer capture is optional in older browser/test environments.
        }
      }}
      onPointerMove={(e) => {
        if (!ownsActiveViewer) return;
        const drag = marqueeDragRef.current;
        if (!drag || drag.input !== "pointer" || drag.pointerId !== e.pointerId) return;
        for(const sample of getLassoPointerSamples(e))updateMarqueeDrag({
          overlay: e.currentTarget,
          clientX: sample.clientX,
          clientY: sample.clientY,
        });
      }}
      onMouseDown={(e) => {
        if (!ownsActiveViewer) return;
        if (e.button !== 0 || marqueeDragRef.current || isPlaceMode) return;
        if (suppressNextOverlayClickRef.current) return;
        if (maybeSelectImportedPdfAnnotationFromOverlayClick(e)) return;
        if (!shouldStartMarquee(e.target)) return;
        startMarqueeDrag({
          overlay: e.currentTarget,
          clientX: e.clientX,
          clientY: e.clientY,
          pointerId: null,
          input: "mouse",
          selectionMode: selectionModeFromModifiers(e),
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
        updateMarqueeDrag({overlay:e.currentTarget,clientX:e.clientX,clientY:e.clientY});
      finishMarqueeDrag(e.currentTarget);
      }}
    >
      {nodes.map((n) => {
        // Plan 03-09: prefer optimistic drag-end position over the stale prop coords.
        // updateNodeAction no longer revalidates the route, so initialData.nodes only
        // refreshes on full reload; until then this map keeps the new coords visible.
        const optimistic = overlayState.optimisticPositions.get(n.id);
        return (
          <Pin
            key={n.id}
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
          />
        );
      })}
      {marquee ? (
        <div
          data-testid="marquee-selection"
          className="pointer-events-none absolute z-[9999]"
          style={{
            left: marquee.rect.left,
            top: marquee.rect.top,
            width: marquee.rect.width,
            height: marquee.rect.height,
            background:
              marquee.direction === "window"
                ? "rgba(0, 100, 255, 0.15)"
                : "rgba(0, 200, 100, 0.15)",
            border:
              marquee.direction === "window"
                ? "1px solid rgba(0, 100, 255, 0.8)"
                : "1px dashed rgba(0, 200, 100, 0.8)",
          }}
        />
      ) : null}
      {lasso?<svg data-testid="lasso-selection" data-lasso-mode={lasso.mode} className="pointer-events-none absolute inset-0 z-[9999] h-full w-full" style={{overflow:"visible"}}>
        <path d={lasso.points.map((point,index)=>`${index?"L":"M"}${point.x} ${point.y}`).join(" ")+(lasso.mode==="fence"?"":" Z")} fill={lasso.mode==="fence"?"none":"rgba(0,100,255,.12)"} stroke="var(--accent)" strokeWidth="1" vectorEffect="non-scaling-stroke" strokeDasharray={lasso.mode==="window"?undefined:"5 4"}/>
      </svg>:null}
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
    previous.dispatch !== next.dispatch ||
    previous.selectedNodeTypeId !== next.selectedNodeTypeId ||
    previous.nodeTypeById !== next.nodeTypeById ||
    previous.onPinMount !== next.onPinMount ||
    previous.onEraserClick !== next.onEraserClick ||
    previous.onPlaybackSeek !== next.onPlaybackSeek ||
    previous.zoom !== next.zoom ||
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

export const PinOverlay = memo(PinOverlayComponent, arePinOverlayPropsEqual);
