import type { DocumentScope } from "./pdfDocument";
import { paintStroke, type ToolPaint } from "./toolPaint";
import type { PaperSize } from "./pageMeasure";
import { createMarkupPointerGuard } from "./stylus-palm-guard";
import { Button } from "@/components/ui";
import { batchBounds, marksInGesture, selectionOutline, type BatchGesture } from "./markBatch";
import type { PlanPassThrough, SelectionActions } from "./MarkAdjustment";
import { screenToSource } from "./adjustMarkGeometry";
import { LONG_PRESS_MS, SELECTION_BLUE } from "./selectionStyle";
import { PlanMarks } from "./PlanMarks";
import { finishEraserPath, markPoint, makeStroke, MAX_MARK_POINTS, type DrawTool, type EraserRadius, type MarkPoint, type PlanMark } from "./marks";
import { memo, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type Ref } from "react";
import {
  Image,
  PanResponder,
  PixelRatio,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type LayoutChangeEvent,
  type PointerEvent,
} from "react-native";
import {
  GestureDetector, GestureStateManager, PointerType, type GestureTouchEvent, useManualGesture,
  usePanGesture, useSimultaneousGestures,
} from "react-native-gesture-handler";
import Animated, { cancelAnimation, defineAnimation, type AnimationObject, useAnimatedProps, useAnimatedReaction, useAnimatedStyle, useDerivedValue, useSharedValue } from "react-native-reanimated";
import { scheduleOnRN, scheduleOnUI } from "react-native-worklets";
import type { LocalNode, LocalNodeType } from "@/storage/localDatabase";
import { turnPoint, turnedFrame, unturnTravel, type PlanSheet } from "@/lib/planLayout";
import { planImageUri } from "@/lib/planImage";
import { fonts } from "@/theme";
import { makeStyles, useTheme } from "@/appearance";
import { DEFAULT_NODE_RING, nodeTypeColor, nodeTypeLook } from "./CategoryChips";
import { NodePin } from "../templates/NodePin";
import { useIconUrls } from "../templates/useIconUrls";
import type { NodeLook } from "@/lib/templateAppearance";
import { boundPlan, dropSpot, fitsSideways, markerDetail, MAX_PLAN_ZOOM, nodeHitSlop, NODE, tagShift, zoomAt, type ZoomTarget } from "./planGeometry";

import { PlanPaper, type PaperGuide } from "./PlanPaper";
import { startZoomGlide, zoomGlideFrame, type ZoomGlide, type ZoomView } from "./zoomGlide";
import { elasticPlan, planFrame, planRelease, railStep, startRail } from "./planPan";
import { beginPinch, keepTouches, pinchFingers, pinchView, touchPair, updateTouches, type PinchAnchor, type Touch } from "./pinchGesture";
import {
  anchorPage, columnFit, columnLayout, columnMetrics, columnMinScale, keepAnchor, pageAtPoint, pageInView, pageLandingY, pageView, planPageGlide,
  type ColumnLayout, type ColumnView,
} from "./pageColumn";
import { ColumnAdjustment, ColumnPictures, ColumnRaster, ColumnWatch, withPageGlide } from "./PlanColumnParts";
import type { ThinPicture } from "./PlanRaster";
import { keptThinPictures, thinPageOrder, thinPageRequests } from "./thinPages";
import { DARK_PAGE_FILL, type ThinLinesLevel } from "./pageLook";

// One UI-thread clock drives both axes and zoom, so cancelling an
// animation catches the exact transform used by the raster and marks.
type Motion = ReturnType<typeof planRelease>;
type ReleaseAnimation = AnimationObject<Motion["start"]> & { startTime: number };
function withPlanRelease(motion: Motion): Motion["start"] {
  "worklet";
  return defineAnimation<ReleaseAnimation>(motion.target, () => {
    "worklet";
    return {
      isHigherOrder: true,
      current: motion.start,
      startTime: 0,
      onStart(animation: ReleaseAnimation, _value, timestamp) {
        animation.startTime = timestamp;
      },
      onFrame(animation: ReleaseAnimation, timestamp) {
        if (animation.reduceMotion) {
          animation.current = motion.target;
          return true;
        }
        const frame = planFrame(motion, timestamp - animation.startTime);
        animation.current = frame.view;
        return frame.done;
      },
    };
  }) as unknown as Motion["start"];
}

const DRAG_SLOP = 8;

// Survey's zoom glide (utils/zoomGlide.js): 220ms ease out in log scale, and
// a tap during a glide carries on at the speed shown (zoomGlide.ts).
type GlideAnimation = AnimationObject<ZoomView> & { startTime: number; glide: ZoomGlide | null; velocity: number };
function withZoomGlide(target: ZoomView): ZoomView {
  "worklet";
  return defineAnimation<GlideAnimation>(target, () => {
    "worklet";
    return {
      isHigherOrder: true,
      current: target,
      startTime: 0,
      glide: null,
      velocity: 0,
      onStart(animation: GlideAnimation, value, timestamp, previous) {
        const running = previous as Partial<GlideAnimation> | null | undefined;
        animation.glide = startZoomGlide(value as ZoomView, target, running?.glide ? running.velocity ?? 0 : 0);
        animation.startTime = timestamp;
        animation.current = value as ZoomView;
      },
      onFrame(animation: GlideAnimation, timestamp) {
        if (animation.reduceMotion || !animation.glide) {
          animation.current = target;
          return true;
        }
        const frame = zoomGlideFrame(animation.glide, timestamp - animation.startTime);
        animation.current = frame.view;
        animation.velocity = frame.velocity;
        return frame.done;
      },
    };
  }) as unknown as ZoomView;
}
type InkContact = Pick<PointerEvent["nativeEvent"],
  "offsetX" | "offsetY" | "pointerId" | "pointerType" | "button" | "width" | "height">;

export type PlanZoomControls = {
  percent: () => number; apply: (target: ZoomTarget) => void;
  /** The percent `target` lands on (the View card shows it while the glide runs). */
  percentOf?: (target: ZoomTarget) => number;
  /** The fit the view shows now (Survey's fitInUse), preferring `preferred`. */
  fit: (preferred: Exclude<ZoomTarget, number> | null) => Exclude<ZoomTarget, number> | null;
  /** The fit the view shows once `target` is applied (a zoom step can land on one). */
  fitAfter?: (target: ZoomTarget, preferred: Exclude<ZoomTarget, number> | null) => Exclude<ZoomTarget, number> | null;
  /** How far out the view may zoom, as a percent (the column: its whole tallest page). */
  minPercent?: () => number;
};

/**
 * Survey's phone pages: every page of the floor in one column that scrolls
 * Down (pageColumn.ts). `pageIndex` is the page in use: its marks, Nodes,
 * drawing and selection are live; the other pages near the view show their
 * picture, marks and Nodes, and a touch on one makes it the page in use first.
 */
export type PlanColumn = {
  /** Every page of the floor, in order. */
  pages: readonly PlanSheet[];
  /** The PDF editor's fresh picture of a page, by page. */
  previews?: Readonly<Record<number, string>>;
  /** A page's marks as drawn (none while marks are hidden). */
  marksFor: (pageIndex: number) => readonly PlanMark[];
  nodesFor: (pageIndex: number) => readonly LocalNode[];
  /** The page with the largest share on screen changed (the header's count). */
  onCurrentPage: (pageIndex: number) => void;
  /** A touch began on another page: make it the page in use. False when it can't be now. */
  onActivatePage: (pageIndex: number) => boolean;
  /**
   * Glide to this page (arrows, the page field, Pages); a new `key` asks again.
   * `reveal` (Undo and Redo): only when none of the page is on screen.
   */
  jump: { pageIndex: number; key: number; reveal?: boolean } | null;
};
type ColumnImage = { key: string; uri: string | null; width: number; height: number; failed?: boolean };
type PendingTap = { pageIndex: number; x: number; y: number; long: boolean };

export function PlanView({
  zoomControls,
  paper = "Plain",
  marks = [], drawTool, eraserRadius = 10, paint, paperSize, corners = [], onDraw, onUpload, uploading, adjustment, batch,
  floorId,
  pageIndex,
  sheet, detailScope,
  nodes,
  nodeTypes,
  selectedNodeId,
  onTapPage,
  pickMark,
  onSelectMark,
  onLongPressMark,
  panOnly = false,
  penOnly = false,
  placingPins = false,
  revision = 0,
  onTapNode,
  onMoveNode,
  focus = null,
  column,
  darkPages = false,
  thinLines = "off",
}: {
  /** Survey's Dark pages: the page pictures light on dark; marks, Nodes and the paper round the pages keep their colours. */
  darkPages?: boolean;
  /** Survey's Thin PDF lines, drawn by the PDF host (PDF pages only). */
  thinLines?: ThinLinesLevel;
  paper?: PaperGuide;
  zoomControls?: Ref<PlanZoomControls | null>;
  marks?: PlanMark[];
  batch?: BatchGesture;
  adjustment?: {
    mark: PlanMark;
    onChange?: (changed: boolean) => void;
    save: (stroke: PlanMark["stroke"]) => Promise<void>;
    close: () => void;
    /** Selected but not adjustable here: the quick bar only. */
    readOnly?: boolean;
    /** The angle grip and field are on (the mark menu's Rotate). */
    rotating?: boolean;
    endRotation?: () => void;
    actions?: SelectionActions;
    /** A sheet is open over the selection: the quick bar steps aside. */
    barHidden?: boolean;
  };
  drawTool?: DrawTool;
  eraserRadius?: EraserRadius;
  paint?: ToolPaint;
  corners?: MarkPoint[];
  paperSize?: PaperSize;
  /** `pageIndex`: the page drawn on (in a column, the page the touch began on). */
  onDraw?: (points: MarkPoint[], width: number, height: number, zoom: number, pageIndex: number) => void;
  onUpload?: () => void;
  uploading?: boolean;
  floorId: string | null;
  pageIndex: number;
  sheet?: PlanSheet;
  detailScope?: DocumentScope;
  nodes: readonly LocalNode[];
  nodeTypes: readonly LocalNodeType[];
  selectedNodeId: string | null;
  revision?: number;
  panOnly?: boolean;
  /** "Annotate with: Stylus only": only a pen draws, and one finger pans as in Pan. */
  penOnly?: boolean;
  placingPins?: boolean;
  onTapPage: (xPct: number, yPct: number) => void;
  pickMark?: (point: MarkPoint, width: number, height: number, zoom: number) => PlanMark | null;
  onSelectMark?: (mark: PlanMark) => void;
  /** Survey's L1: a 380ms hold on a mark in Pan or Select opens its menu. */
  onLongPressMark?: (mark: PlanMark) => void;
  onTapNode: (node: LocalNode) => void;
  onMoveNode: (node: LocalNode, xPct: number, yPct: number) => void;
  /** A Node picked from the list: zoom in so it shows above the sheet. A new `key` asks again. */
  focus?: { nodeId: string; key: number } | null;
  /**
   * Every page of the floor in one column that scrolls (Survey's phone
   * pages); a floor of one page is a column of one.
   */
  column: PlanColumn;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  const rotation = sheet?.rotation ?? 0;
  const [retry, setRetry] = useState(0);
  const retryPages = useCallback(() => setRetry(previous => previous + 1), []);
  const [box, setBox] = useState({ width: 0, height: 0 });

  // The page column (Survey's phone pages). Each page's picture is found and
  // measured one at a time, the pages near the view first; only those near the
  // view are drawn (`range`, from ColumnWatch).
  const screen = useWindowDimensions();
  const columnPages = column.pages;
  const columnPreviews = column.previews;
  const columnCalls = useRef(column);
  columnCalls.current = column;
  const [images, setImages] = useState<Readonly<Record<number, ColumnImage>>>({});
  const imagesRef = useRef(images);
  imagesRef.current = images;
  const [range, setRange] = useState<{ first: number; last: number } | null>(null);
  const loadingImages = useRef(new Set<string>());
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => {
    if (!floorId) return;
    let live = true;
    const near: number[] = [];
    if (range) for (let index = Math.max(0, range.first); index <= range.last; index++) near.push(index);
    const order = [...near, ...columnPages.map((_, index) => index).filter(index => !near.includes(index))];
    void (async () => {
      for (const index of order) {
        if (!live || !alive.current) return;
        const entry = columnPages[index];
        if (!entry) continue;
        const preview = columnPreviews?.[entry.pageIndex];
        const key = JSON.stringify([floorId, entry.pageIndex, entry.sourcePageIndex ?? entry.pageIndex, Boolean(entry.blank),
          entry.aspect ?? null, preview ?? null, revision, retry]);
        if (imagesRef.current[entry.pageIndex]?.key === key || loadingImages.current.has(key)) continue;
        let next: ColumnImage;
        if (entry.blank && entry.aspect) {
          next = { key, uri: null, width: entry.aspect, height: 1 };
        } else {
          loadingImages.current.add(key);
          try {
            const found = preview ?? await planImageUri(floorId, entry.sourcePageIndex ?? entry.pageIndex);
            const size = found ? await new Promise<{ width: number; height: number } | null>(resolve =>
              Image.getSize(found, (width, height) => resolve(width > 0 && height > 0 ? { width, height } : null), () => resolve(null))) : null;
            next = found && size ? { key, uri: found, ...size } : { key, uri: null, width: 0, height: 0, failed: true };
          } catch {
            next = { key, uri: null, width: 0, height: 0, failed: true };
          } finally {
            loadingImages.current.delete(key);
          }
        }
        if (!alive.current) return;
        // A refresh that fails (a fresh PDF preview that won't read) keeps the
        // picture the page had while the PDF editor upgrades it.
        const had = imagesRef.current[entry.pageIndex];
        const settled = next.failed && had?.uri ? { ...had, key } : next;
        imagesRef.current = { ...imagesRef.current, [entry.pageIndex]: settled };
        setImages(current => current[entry.pageIndex]?.key === settled.key ? current : { ...current, [entry.pageIndex]: settled });
      }
    })();
    return () => { live = false; };
  }, [columnPages, columnPreviews, floorId, range?.first, range?.last, revision, retry]);
  // Each page's shape as shown (after its turn); a page not measured yet
  // takes the first known shape, so the column has its full length at once.
  const shapes = columnPages.map(entry => {
    const image = images[entry.pageIndex];
    const own = image && image.width > 0 && image.height > 0 ? image.width / image.height : entry.blank ? entry.aspect : undefined;
    if (!own) return null;
    return entry.rotation === 90 || entry.rotation === 270 ? 1 / own : own;
  });
  const fallbackShape = shapes.find(shape => shape) ?? 1.5;
  const shapeKey = JSON.stringify([box.width, fallbackShape, shapes]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const metrics = columnMetrics(screen);
  const layout: ColumnLayout = useMemo(() => columnLayout(box.width, shapes, fallbackShape, metrics), [shapeKey, metrics]);
  const activeIndex = Math.max(0, columnPages.findIndex(entry => entry.pageIndex === pageIndex));
  const columnReady = layout.tops.length > 0 && box.width > 0 && box.height > 0;
  const minScale = columnMinScale(layout, box);
  // The page counted on screen and a page move under way are kept by page
  // index, not place in the column, so a page hidden or added by a sync never
  // moves them to another page. `currentShared` and `hold.index` are the
  // places the UI thread reads, kept in step when the pages change.
  const pageOrder = useMemo(() => columnPages.map(entry => entry.pageIndex), [columnPages]);
  const pageKey = pageOrder.join(",");
  const currentPage = useRef(pageIndex);
  const currentShared = useSharedValue(activeIndex);
  const hold = useSharedValue<{ index: number; page: number; y: number } | null>(null);
  const tags = useRef(new Map<string, { width: number; height: number }>()).current;
  // A Category's whole Node look on the plan (fill, text colour, glyph or
  // icon), as the web and the Templates screen draw it, not only its ring.
  const iconUrls = useIconUrls(nodeTypes.map(nodeType => nodeType.icon_storage_path));
  const looks = useMemo(() => new Map(nodeTypes.map(nodeType => [nodeType.id, nodeTypeLook(nodeType,
    nodeType.icon_storage_path ? iconUrls[nodeType.icon_storage_path] ?? null : null)])), [nodeTypes, iconUrls]);
  const transform = useSharedValue({ scale: 1, x: 0, y: 0 });
  const pinchStart = useSharedValue({ scale: 1, x: 0, y: 0 });
  const eraser = useSharedValue<{ x: number; y: number } | null>(null);
  const eraserStyle = useAnimatedStyle(() => ({
    opacity: eraser.value ? 1 : 0,
    transform: [{ translateX: (eraser.value?.x ?? 0) - eraserRadius }, { translateY: (eraser.value?.y ?? 0) - eraserRadius }],
  }));
  const panTravel = useSharedValue({ x: 0, y: 0 });
  const rail = useSharedValue(startRail());
  // Survey's phone pinch (pinchGesture.ts): the fingers down, the pinch
  // they make, and the selection box's handed-on pinch.
  const touchesDown = useSharedValue<Touch[]>([]);
  const pinchAnchor = useSharedValue<PinchAnchor | null>(null);
  const passPinch = useSharedValue<PinchAnchor | null>(null);
  const drawPath = useRef<MarkPoint[]>([]);
  const traceZoom = useRef(1);
  const [pointerGuard] = useState(() => createMarkupPointerGuard());
  const [preview, setPreview] = useState<MarkPoint[]>([]);
  const pinching = useSharedValue(false);
  // A pinch is live (the plan's own or one the selection box hands on):
  // the page pictures draw no new detail till it ends (Survey: no raster
  // while a touch pinch is live; the tile re-sharpens once, on release).
  const pinchLive = useSharedValue(false);
  const claimed = useSharedValue(false);
  // While a pinch is live, or its settle is still bringing the zoom back
  // inside the limits (Survey waits for ELASTIC_SETTLED_EVENT), the page's
  // detail is held: a request mid-gesture cost the JS thread frames and drew
  // for a view about to change.
  const rasterHold = useDerivedValue(() => {
    const scale = transform.value.scale;
    return pinchLive.value || scale < minScale || scale > MAX_PLAN_ZOOM;
  }, [minScale]);
  const caughtEdge = useSharedValue(false);
  const penDrawing = useSharedValue(false);
  const [dragging, setDragging] = useState(false);
  const focusedKey = useRef<number | null>(null);
  const viewBeforeFocus = useRef<{ scale: number; x: number; y: number } | null>(null);

  const onLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    setBox({ width, height });
  };

  // The page in use, at its size in the column (scale 1).
  const page = columnReady ? { width: layout.pageWidth, height: layout.heights[activeIndex] ?? 0 } : null;
  const frame = turnedFrame(page?.width ?? 0, page?.height ?? 0, rotation);
  // What the pan, pinch and their settle move: the whole column.
  // The pages' own width and Survey's 14px side margin, which stays 14px on
  // screen at every zoom (planLimits).
  const navSize = { width: layout.width, height: layout.height, pageWidth: layout.pageWidth, pad: metrics.padX };
  // The page in use as shown now: its place in the column.
  const activeView = (view = transform.get()): ColumnView => pageView(layout, activeIndex, view);
  const columnZoom = (target: ZoomTarget): ColumnView => {
    const now = transform.get();
    if (typeof target === "number") {
      if (!Number.isFinite(target)) return now;
      return boundPlan(zoomAt(now, { x: box.width / 2, y: box.height / 2 }, target / 100, minScale), navSize, box);
    }
    const current = pageOrder.indexOf(currentPage.current);
    return columnFit(target, layout, current < 0 ? activeIndex : current, box, minScale, MAX_PLAN_ZOOM);
  };
  // Which Fit choice a view of the column is (Survey's fitInUse), preferring `preferred`.
  const columnFitAt = (view: ColumnView, preferred: Exclude<ZoomTarget, number> | null) => {
    const order: Exclude<ZoomTarget, number>[] = preferred ? [preferred, "page", "width", "height"] : ["page", "width", "height"];
    return order.find(target => {
      const fit = columnZoom(target);
      return Math.abs(fit.scale - view.scale) < 0.005 && Math.abs(fit.x - view.x) < 1 && Math.abs(fit.y - view.y) < 1;
    }) ?? null;
  };
  useImperativeHandle<PlanZoomControls | null, PlanZoomControls | null>(zoomControls, () => columnReady ? {
    percent: () => Math.round(transform.get().scale * 100),
    apply: (target: ZoomTarget) => {
      hold.value = null;
      transform.value = withZoomGlide(columnZoom(target));
    },
    percentOf: (target: ZoomTarget) => Math.round(columnZoom(target).scale * 100),
    fit: preferred => columnFitAt(transform.get(), preferred),
    fitAfter: (target, preferred) => columnFitAt(columnZoom(target), preferred),
    minPercent: () => Math.round(minScale * 100),
  } : null, [page, box, pageIndex, transform, columnReady, layout, minScale]);
  const focusNode = focus ? nodes.find((node) => node.id === focus.nodeId) ?? null : null;
  // The column: open on the page in use, whole when it fits (Survey opens on
  // the whole first page); then, as page shapes arrive or the view resizes,
  // keep the page you are looking at where it is.
  const previousColumn = useRef<{ layout: ColumnLayout; box: typeof box; pages: readonly number[] } | null>(null);
  const doneJump = useRef<number | null>(null);
  // Where the last page move lands, so a Node focused as it glides goes back there, not to the page left.
  const jumpLanding = useRef<{ page: number; view: ColumnView } | null>(null);
  // Before the frame is drawn, so the view never shows a frame off its page.
  useLayoutEffect(() => {
    if (!columnReady) return;
    const previous = previousColumn.current;
    previousColumn.current = { layout, box, pages: pageOrder };
    if (!previous) {
      const scale = Math.min(1, columnFit("page", layout, activeIndex, box, minScale).scale);
      const start = { scale, x: (box.width - layout.width * scale) / 2, y: 0 };
      transform.value = { ...start, y: pageLandingY(layout, activeIndex, start, box.height) };
      currentPage.current = pageIndex;
      currentShared.value = activeIndex;
      doneJump.current = column.jump?.key ?? null;
      return;
    }
    if (previous.layout === layout && previous.box.width === box.width && previous.box.height === box.height
      && previous.pages.join(",") === pageKey) return;
    const anchor = anchorPage(previous.pages, pageOrder, currentPage.current);
    const anchored = anchor ? keepAnchor(previous.layout, layout, transform.get(), anchor.before, box, anchor.after) : transform.get();
    // Sideways, within Survey's margins (planLimits), which stay 14px at any zoom.
    const kept = { ...anchored, x: boundPlan(anchored, navSize, box).x };
    transform.value = kept;
    if (anchor) {
      currentPage.current = anchor.page;
      currentShared.value = anchor.after;
    }
    // A page move under way carries on to where its page lands now.
    const held = hold.value;
    const heldIndex = held ? pageOrder.indexOf(held.page) : -1;
    if (held && heldIndex < 0) hold.value = null;
    else if (held) {
      const to = pageLandingY(layout, heldIndex, kept, box.height);
      hold.value = { index: heldIndex, page: held.page, y: to };
      transform.value = withPageGlide(null, to);
    }
  }, [columnReady, layout, box.width, box.height, pageKey]); // eslint-disable-line react-hooks/exhaustive-deps
  // Arrows, the page field and Pages: Survey's 250ms glide down the column;
  // the count holds on the page asked for while it glides.
  const jump = column.jump;
  useEffect(() => {
    if (!columnReady || !jump || doneJump.current === jump.key) return;
    doneJump.current = jump.key;
    const index = columnPages.findIndex(entry => entry.pageIndex === jump.pageIndex);
    if (index < 0) return;
    const now = transform.get();
    if (jump.reveal && pageInView(layout, index, now, box.height)) return;
    const to = pageLandingY(layout, index, now, box.height);
    currentPage.current = jump.pageIndex;
    currentShared.value = index;
    const glide = planPageGlide(now.y, to, box.height);
    jumpLanding.current = { page: jump.pageIndex, view: { ...now, y: to } };
    if (!glide) return;
    hold.value = { index, page: jump.pageIndex, y: to };
    transform.value = withPageGlide(glide.jumped ? glide.start : null, to);
  }, [columnReady, jump?.key]); // eslint-disable-line react-hooks/exhaustive-deps
  const reportCurrent = useCallback((index: number) => {
    const entry = columnPages[index];
    if (!entry) return;
    currentPage.current = entry.pageIndex;
    columnCalls.current?.onCurrentPage(entry.pageIndex);
  }, [columnPages]);
  const reportRange = useCallback((first: number, last: number) => {
    setRange(current => first < 0 ? null : current?.first === first && current.last === last ? current : { first, last });
  }, []);

  useEffect(() => {
    if (!focus) {
      if (viewBeforeFocus.current) transform.value = withZoomGlide(viewBeforeFocus.current);
      viewBeforeFocus.current = null;
      focusedKey.current = null;
      return;
    }
    if (!focusNode || !page || focusedKey.current === focus.key) return;
    focusedKey.current = focus.key;
    viewBeforeFocus.current ??= hold.value && jumpLanding.current?.page === pageIndex
      ? jumpLanding.current.view : transform.value;
    hold.value = null;
    const scale = Math.max(transform.value.scale, 2);
    const focusPoint = turnPoint(focusNode.x / 100, focusNode.y / 100, rotation);
    // The page sits at its own place in the column: the Node's spot in the column.
    const left = layout.left, top = layout.tops[activeIndex] ?? 0;
    transform.value = withZoomGlide({
      scale,
      x: box.width / 2 - (left + page.width * focusPoint.x) * scale,
      y: box.height * 0.28 - (top + page.height * focusPoint.y) * scale,
    });
  }, [focus, focusNode, page, box, pageIndex, rotation, transform, layout, activeIndex]); // eslint-disable-line react-hooks/exhaustive-deps

  const pageSize = { width: page?.width ?? 0, height: page?.height ?? 0 };
  const animatedPage = useAnimatedStyle(() => ({
    transformOrigin: "top left",
    transform: [{ translateX: transform.value.x }, { translateY: transform.value.y }, { scale: transform.value.scale }],
  }));

  const navigated = useSharedValue(false);
  const multiTouch = useSharedValue(false);
  const lastPan = useSharedValue(-1);
  const batchDragged = useRef(false);
  const tracing = Boolean(drawTool || batch);
  const cancelMarkupForNavigation = useCallback(() => {
    if (!pointerGuard.cancelForNavigation()) return;
    eraser.set(null);
    drawPath.current = [];
    setPreview([]);
  }, [pointerGuard, eraser]);

  const release = (vx = 0, vy = 0) => {
    "worklet";
    const motion = planRelease(transform.value, navSize, box, vx, vy,
      performance.now() - lastPan.value, pinchStart.value, minScale, MAX_PLAN_ZOOM);
    lastPan.value = -1;
    caughtEdge.value = false;
    transform.value = withPlanRelease(motion);
  };

  // The same pan, pinch and settle as the plan's gestures, for touches the
  // selection box hands on (MarkAdjustment's PlanPassThrough).
  const panStep = (dx: number, dy: number) => {
    "worklet";
    cancelAnimation(transform);
    lastPan.value = performance.now();
    const current = elasticPlan(transform.value, navSize, box, true);
    transform.value = elasticPlan({ ...current, x: current.x + dx, y: current.y + dy }, navSize, box);
  };
  // `scale` is the two fingers' spread (twoTouchFrame). The first step of a
  // handed-on pinch starts it from the view shown, as the plan's own does.
  const pinchStep = (from: { x: number; y: number; scale: number }, to: { x: number; y: number; scale: number }) => {
    "worklet";
    cancelAnimation(transform);
    lastPan.value = -1;
    const fingers = (at: { x: number; y: number; scale: number }): [Touch, Touch] =>
      [{ id: 0, x: at.x - at.scale / 2, y: at.y }, { id: 1, x: at.x + at.scale / 2, y: at.y }];
    if (!passPinch.value) {
      const [a, b] = fingers(from);
      passPinch.value = beginPinch(transform.value, a, b, navSize, box, minScale, MAX_PLAN_ZOOM);
    }
    const [a, b] = fingers(to);
    const anchor = passPinch.value;
    if (!anchor) return;
    pinchLive.value = true;
    transform.value = pinchView(anchor, a, b, navSize, box, minScale, MAX_PLAN_ZOOM);
    pinchStart.value = { scale: to.scale, x: to.x, y: to.y };
  };
  const settleStep = () => {
    "worklet";
    passPinch.value = null;
    pinchLive.value = false;
    release();
  };
  // Nodes redraw only when their own props change (review 2, item 5): the
  // screen's callbacks reach them through stable functions.
  const nodeCalls = useRef({ onTapNode, onMoveNode });
  nodeCalls.current = { onTapNode, onMoveNode };
  const tapNode = useCallback((node: LocalNode) => nodeCalls.current.onTapNode(node), []);
  const moveNode = useCallback((node: LocalNode, xPct: number, yPct: number) => nodeCalls.current.onMoveNode(node, xPct, yPct), []);
  const nodeTagLayout = useCallback((nodeId: string, layout: { width: number; height: number }) => { tags.set(nodeId, layout); }, [tags]);

  // How finely Nodes are drawn (markerDetail): changes at 1.5x and 3x only.
  const [markerScale, setMarkerScale] = useState(1);
  useAnimatedReaction(() => markerDetail(transform.value.scale), (next, previous) => {
    if (next !== previous) scheduleOnRN(setMarkerScale, next);
  });

  // Survey's phone touch contract (PdfjsViewerContainer.jsx onTouchStart /
  // onTouchMove / onTouchEnd): two fingers always pan and pinch the plan,
  // whatever tool is armed, and never draw. The pinch starts the moment the
  // second finger lands (no recognizer slop to swallow the first spread or
  // jump at activation) and runs on the UI thread from raw touches, so every
  // frame is one shared-value write. Panning with two fingers is the pinch's
  // midpoint moving; letting go has no fling (Survey commits a pinch with no
  // momentum). Past a limit or an edge it settles with Survey's springs.
  // With one finger left the plan stays put until every finger is up
  // (Survey's 'pinch-release'); a second finger back down pinches again.
  const startPinchFrom = (down: readonly Touch[], handlerTag: number) => {
    "worklet";
    const pair = pinchFingers(down, null);
    if (!pair) return;
    const [a, b] = pair;
    const view = transform.value;
    pinchAnchor.value = beginPinch(view, a, b, navSize, box, minScale, MAX_PLAN_ZOOM);
    const mid = touchPair(a, b);
    pinchStart.value = { scale: mid.distance, x: mid.x, y: mid.y };
    if (!pinching.value) {
      pinching.value = true;
      pinchLive.value = true;
      lastPan.value = -1;
      // Claim the touches, so a Node or the page under them is not pressed.
      if (!claimed.value) {
        claimed.value = true;
        GestureStateManager.activate(handlerTag);
      }
    }
  };
  const endPinch = () => {
    "worklet";
    if (!pinching.value) return;
    pinching.value = false;
    pinchLive.value = false;
    pinchAnchor.value = null;
    release();
  };
  const letGo = (handlerTag: number) => {
    "worklet";
    if (!claimed.value) return;
    claimed.value = false;
    GestureStateManager.deactivate(handlerTag);
  };
  const navTouch = useManualGesture({
    enabled: Boolean(page),
    cancelsTouchesInView: !tracing,
    onTouchesDown: event => {
      cancelAnimation(transform);
      // A touch stops a page glide where it is, and the count follows the view again.
      hold.value = null;
      passPinch.value = null;
      const down = updateTouches(keepTouches(touchesDown.value, event.allTouches), event.changedTouches, false);
      touchesDown.value = down;
      const view = transform.value;
      const rest = boundPlan(view, navSize, box);
      caughtEdge.value = view.scale < minScale || view.scale > MAX_PLAN_ZOOM || view.x !== rest.x || view.y !== rest.y;
      multiTouch.value = down.length > 1;
      navigated.value = multiTouch.value || caughtEdge.value;
      if (down.length < 2) return;
      if (tracing && !penDrawing.value) scheduleOnRN(cancelMarkupForNavigation);
      // A pinch under way keeps its two fingers: a third is not part of it.
      // Fingers resting while the pen writes neither pan nor pinch (Survey's
      // 'ignore'); a pinch already under way when the pen lands goes on.
      if (!pinching.value && !penDrawing.value) startPinchFrom(down, event.handlerTag);
    },
    onTouchesMove: event => {
      const down = updateTouches(keepTouches(touchesDown.value, event.allTouches), event.changedTouches, false);
      touchesDown.value = down;
      const anchor = pinchAnchor.value;
      if (!pinching.value || !anchor) return;
      const pair = pinchFingers(down, anchor.ids);
      if (!pair || pair[0].id !== anchor.ids[0] || pair[1].id !== anchor.ids[1]) return;
      const [a, b] = pair;
      transform.value = pinchView(anchor, a, b, navSize, box, minScale, MAX_PLAN_ZOOM);
      const mid = touchPair(a, b);
      pinchStart.value = { scale: mid.distance, x: mid.x, y: mid.y };
    },
    onTouchesUp: event => {
      const down = updateTouches(keepTouches(touchesDown.value, event.allTouches), event.changedTouches, true);
      touchesDown.value = down;
      const anchor = pinchAnchor.value;
      const held = anchor !== null && down.some(touch => touch.id === anchor.ids[0]) && down.some(touch => touch.id === anchor.ids[1]);
      if (pinching.value && !held) {
        // One of the pinch's fingers lifted. Two still down: go on with them
        // from what is shown. Fewer: the pinch ends and settles.
        if (down.length >= 2) startPinchFrom(down, event.handlerTag);
        else endPinch();
      }
      if (down.length) return;
      letGo(event.handlerTag);
      // A touch that caught the plan mid-settle and lifted without a pan
      // (the pan settles its own): spring home from where it was caught.
      if (caughtEdge.value) release();
    },
    onTouchesCancel: event => {
      touchesDown.value = [];
      endPinch();
      letGo(event.handlerTag);
    },
    onFinalize: () => {
      touchesDown.value = [];
      claimed.value = false;
      if (pinching.value) endPinch();
      else if (caughtEdge.value) release();
    },
  });

  const pan = usePanGesture({
    enabled: Boolean(page) && !dragging && (!tracing || (penOnly && !batch)),
    maxPointers: 1,
    minDistance: DRAG_SLOP,
    onActivate: () => {
      navigated.value = true;
      lastPan.value = performance.now();
      caughtEdge.value = false;
      panTravel.value = { x: 0, y: 0 };
      rail.value = startRail();
    },
    onUpdate: (event) => {
      if (multiTouch.value || pinching.value || event.numberOfPointers !== 1) return;
      lastPan.value = performance.now();
      const dx = event.translationX - panTravel.value.x, dy = event.translationY - panTravel.value.y;
      panTravel.value = { x: event.translationX, y: event.translationY };
      const current = elasticPlan(transform.value, navSize, box, true);
      if (!fitsSideways(current.scale, navSize, box)) rail.value = railStep(rail.value, dx, dy, lastPan.value);
      transform.value = elasticPlan({
        scale: current.scale,
        x: current.x + (rail.value.axis === "vertical" ? 0 : dx),
        y: current.y + (rail.value.axis === "horizontal" ? 0 : dy),
      }, navSize, box);
    },
    onDeactivate: event => {
      if (pinching.value || multiTouch.value) return;
      if (event.canceled) {
        release();
        return;
      }
      release(rail.value.axis === "vertical" ? 0 : event.velocityX,
        rail.value.axis === "horizontal" ? 0 : event.velocityY);
    },
  });

  useEffect(() => {
    pointerGuard.reset();
    eraser.set(null);
    penDrawing.set(false);
    drawPath.current = [];
    setPreview([]);
    // In the column a touch that makes another page the one in use keeps its
    // stroke: only a new floor, tool or selection gesture starts over.
  }, [pointerGuard, penDrawing, eraser, floorId, drawTool, batch?.tool, batch?.removing, batch?.busy]);

  // The column page the stroke in hand is on (it began there).
  const inkIndex = useRef(activeIndex);
  function inkPage() {
    const index = inkIndex.current;
    const entry = columnPages[index];
    const width = layout.pageWidth;
    const height = layout.heights[index] ?? 0;
    const turn = entry?.rotation ?? 0;
    return { index, pageIndex: entry?.pageIndex ?? pageIndex, width, height, rotation: turn,
      frame: turnedFrame(width, height, turn), view: pageView(layout, index, transform.get()) };
  }

  function pointOnPlan(contact: InkContact, requireInside = false) {
    const { offsetX, offsetY } = contact;
    const on = inkPage();
    const current = on.view;
    const x = (offsetX - current.x) / (on.width * current.scale);
    const y = (offsetY - current.y) / (on.height * current.scale);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
    if (requireInside && (x < 0 || y < 0 || x > 1 || y > 1)) return null;
    const source = turnPoint(x, y, 360 - on.rotation);
    return markPoint(source.x, source.y);
  }

  // A stroke that begins on another page of the column makes that page the
  // one in use, and draws there. Null: no page under the touch (or it can't
  // be the one in use now), so the touch draws nothing.
  function inkStart(contact: InkContact) {
    const hit = pageAtPoint(layout, transform.get(), { x: contact.offsetX, y: contact.offsetY });
    if (!hit) return false;
    const entry = columnPages[hit.index];
    if (!entry) return false;
    if (hit.index !== activeIndex && !columnCalls.current?.onActivatePage(entry.pageIndex)) return false;
    inkIndex.current = hit.index;
    return true;
  }

  function startMarkup(contact: InkContact) {
    if (contact.button > 0 || batch?.busy) return;
    if (penOnly && !batch && contact.pointerType !== "pen") return;
    const result = pointerGuard.down(contact);
    if (result === "ignore") return;
    if (contact.pointerType === "pen") penDrawing.set(true);
    const point = result === "cancel" || !inkStart(contact) ? null : pointOnPlan(contact, true);
    eraser.set(point && drawTool === "eraser" ? { x: contact.offsetX, y: contact.offsetY } : null);
    batchDragged.current = false;
    if (batch) traceZoom.current = transform.get().scale;
    drawPath.current = point ? [point] : [];
    setPreview([]);
  }

  function moveMarkup(contact: InkContact) {
    const path = drawPath.current;
    if (!pointerGuard.owns(contact.pointerId) || !path.length || path.length >= MAX_MARK_POINTS) return;
    const point = pointOnPlan(contact);
    if (!point) return;
    if (batch) {
      const start = path[0]!;
      if (Math.hypot((point.xPct - start.xPct) * frame.width, (point.yPct - start.yPct) * frame.height) * traceZoom.current > DRAG_SLOP) {
        batchDragged.current = true;
      }
      if (batch.tool === "Tap") return;
    }
    if (drawTool === "pen" || drawTool === "highlighter" || drawTool === "eraser" || batch?.tool === "Lasso") {
      drawPath.current = [...path, point];
    } else {
      drawPath.current = [path[0]!, point];
    }
    if (drawTool !== "eraser") setPreview(drawPath.current);
    else eraser.set({ x: contact.offsetX, y: contact.offsetY });
  }

  function finishMarkup(contact: InkContact, phase: "up" | "leave" | "cancel") {
    const { pointerId, pointerType } = contact;
    const result = pointerGuard.end(pointerId, phase === "cancel");
    if (result === "ignore") return;
    eraser.set(null);
    if (pointerType === "pen") penDrawing.set(false);
    const path = drawPath.current;
    drawPath.current = [];
    setPreview([]);
    if (result === "commit" && path.length) {
      const scale = transform.get().scale;
      const up = phase === "up" ? pointOnPlan(contact, true) : null;
      if (batch) {
        // A touch that began on another page made it the page in use, but
        // this render still holds the old page's marks: never hit-test them.
        if (inkIndex.current !== activeIndex) return;
        if (batch.busy || !up || path.length >= MAX_MARK_POINTS) return;
        const start = path[0]!;
        const width = frame.width * scale, height = frame.height * scale;
        const tap = !batchDragged.current && Math.hypot((up.xPct - start.xPct) * width, (up.yPct - start.yPct) * height) <= DRAG_SLOP;
        if (!tap && batch.tool === "Tap") return;
        if (tap && batch.tool !== "Tap" && !batch.removing && !batch.selected.length && pickMark && onSelectMark) {
          // The selection overlay owns this touch. Honor the node target
          // above the marks just as a direct tap on the plan would.
          let nearest: LocalNode | undefined;
          let limit = (NODE / 2 + nodeHitSlop(scale)) * scale;
          for (const node of nodes) {
            const distance = Math.hypot((start.xPct - node.x / 100) * width, (start.yPct - node.y / 100) * height);
            if (distance <= limit) {
              nearest = node;
              limit = distance;
            }
          }
          if (!nearest) {
            for (const node of nodes) {
              const tag = tags.get(node.id);
              if (!tag) continue;
              const center = node.x / 100 * frame.width;
              const dx = start.xPct * frame.width - center - tagShift(center, tag.width, frame.width);
              const dy = (start.yPct - node.y / 100) * frame.height - NODE / 2 - 3;
              if (Math.abs(dx) <= tag.width / 2 && dy >= 0 && dy <= tag.height) return onTapNode(node);
            }
          }
          if (nearest) return onTapNode(nearest);
          const hit = pickMark(start, width, height, scale);
          if (hit) onSelectMark(hit);
          else onTapPage(start.xPct, start.yPct);
          return;
        }
        const candidates = batch.removing ? batch.selected : marks;
        batch.choose(marksInGesture(candidates, tap ? "Tap" : batch.tool, finishEraserPath(path, up), width, height, scale));
        return;
      }
      const points = drawTool === "eraser" || drawTool === "highlighter"
        ? finishEraserPath(path, up)
        : up && (drawTool === "rectangle" || drawTool === "ellipse" || drawTool === "cloud" || drawTool === "line" || drawTool === "arrow") ? [path[0]!, up] : path;
      const on = inkPage();
      onDraw?.(points, on.frame.width * scale, on.frame.height * scale, scale, on.pageIndex);
    }
  }

  // Stock React Native builds do not dispatch W3C pointers. Gesture Handler
  // still supplies page-local contacts and pen identity on those builds.
  // Prefer the richer pointer stream (including palm size) where available,
  // even if the first touch arrived just before its pointer-down event.
  const pointersAvailable = useRef(false);
  function pointerDown(event: PointerEvent) {
    if (!pointersAvailable.current) {
      pointersAvailable.current = true;
      pointerGuard.reset();
      drawPath.current = [];
      penDrawing.set(false);
    }
    startMarkup(event.nativeEvent);
  }
  function contacts(event: GestureTouchEvent, receive: (contact: InkContact) => void) {
    if (pointersAvailable.current || !tracing) return;
    const pointerType = event.pointerType === PointerType.STYLUS ? "pen"
      : event.pointerType === PointerType.MOUSE ? "mouse" : "touch";
    for (const touch of event.changedTouches) {
      receive({ offsetX: touch.x, offsetY: touch.y, pointerId: touch.id, pointerType,
        width: 0, height: 0, button: 0 });
    }
  }
  const ink = useManualGesture({
    enabled: tracing && Boolean(page),
    runOnJS: true,
    cancelsTouchesInView: false,
    onTouchesDown: event => contacts(event, startMarkup),
    onTouchesMove: event => contacts(event, moveMarkup),
    onTouchesUp: event => contacts(event, contact => finishMarkup(contact, "up")),
    onTouchesCancel: event => contacts(event, contact => finishMarkup(contact, "cancel")),
  });
  const gestures = useSimultaneousGestures(navTouch, pan, ink);
  const [, refreshHandles] = useState(0);
  const [edit, setEdit] = useState<{ original: PlanMark; stroke: PlanMark["stroke"] } | null>(null);
  const adjusting = adjustment?.mark;
  useEffect(() => { setEdit(null); }, [adjusting]);
  const draft = adjusting && edit?.original === adjusting ? edit.stroke : adjusting?.stroke;
  // A selected mark keeps the plan live: a tap elsewhere picks another mark or
  // clears it. Only an unsaved drag or angle holds the plan still.
  const held = Boolean(adjusting && !adjustment?.readOnly && draft !== adjusting.stroke);
  const canPick = Boolean(onSelectMark && pickMark && !tracing && !placingPins && !dragging && !held);
  const strokes = marks.map((mark) => adjusting?.id === mark.id && draft ? draft : mark.stroke);
  const highlight = useAnimatedStyle(() => ({ borderWidth: 1.5 / transform.value.scale }));
  const selectionBounds = useMemo(() => batch?.selected.map(mark => ({
    id: mark.id, bounds: batchBounds(mark, frame.width, frame.height),
  })), [batch?.selected, frame.width, frame.height]);
  if (batch && preview.length > 1) {
    const outline = selectionOutline(batch.tool, preview);
    if (outline.length) strokes.push({ ...makeStroke("pen", outline), lineStyle: "dashed", stackOrder: Infinity,
      color: batch.removing ? "#dc2626" : SELECTION_BLUE, widthPx: 1.6 / traceZoom.current });
  }
  if (drawTool === "polygon" || drawTool === "polyline") {
    const path = preview.length ? [...corners, preview[preview.length - 1]!] : corners;
    if (path.length > 1) strokes.push(paintStroke(makeStroke(drawTool, path), paint));
    // A single vertex has no segment yet. Keep a dot on every corner.
    for (const corner of corners) {
      strokes.push({ ...makeStroke("pen", [corner, corner]), widthPx: 6, stackOrder: Infinity });
    }
  } else if (drawTool && drawTool !== "eraser" && preview.length > 1) {
    strokes.push(paintStroke(makeStroke(drawTool, preview, "", frame.width), paint));
  }

  // A tap at a point of the source page (fractions): pick the mark there,
  // else the page's own tap (place a Node, or clear the selection).
  function tapSource(x: number, y: number) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    const point = markPoint(x, y);
    if (canPick && pickMark && onSelectMark &&
        x >= 0 && x <= 1 && y >= 0 && y <= 1) {
      const zoom = transform.get().scale;
      const hit = pickMark(point, frame.width * zoom, frame.height * zoom, zoom);
      if (hit) {
        onSelectMark(hit);
        return;
      }
    }
    onTapPage(point.xPct, point.yPct);
  }

  // The selection box sits beside the plan's gesture detector, so what is
  // not for the selected mark is handed back here: a hit test against the
  // mark, a tap, a pan and a pinch, run with the plan's own math.
  const passThrough: PlanPassThrough = {
    hits: (x, y) => {
      if (!pickMark || !adjusting) return true;
      const t = activeView();
      const at = screenToSource(x, y, t, pageSize, rotation);
      if (!(at.x >= 0 && at.x <= 1 && at.y >= 0 && at.y <= 1)) return false;
      return pickMark(markPoint(at.x, at.y), frame.width * t.scale, frame.height * t.scale, t.scale)?.id === adjusting.id;
    },
    tapAt: (x, y) => {
      if (tracing || held || dragging) return;
      const at = screenToSource(x, y, activeView(), pageSize, rotation);
      tapSource(at.x, at.y);
    },
    pan: (dx, dy) => scheduleOnUI(panStep, dx, dy),
    pinch: (from, to) => scheduleOnUI(pinchStep, from, to),
    settle: () => scheduleOnUI(settleStep),
  };

  // A press and hold on the page in use: the mark there opens its menu.
  function longPressSource(x: number, y: number) {
    if (!onLongPressMark || !pickMark) return;
    if (!(x >= 0 && x <= 1 && y >= 0 && y <= 1)) return;
    const zoom = transform.get();
    const hit = pickMark(markPoint(x, y), frame.width * zoom.scale, frame.height * zoom.scale, zoom.scale);
    if (hit) onLongPressMark(hit);
  }

  // A tap or hold on another page of the column makes it the page in use,
  // then lands there once its marks and Nodes are the live ones.
  const [pendingTap, setPendingTap] = useState<PendingTap | null>(null);
  useEffect(() => {
    if (!pendingTap || pendingTap.pageIndex !== pageIndex) return;
    setPendingTap(null);
    if (tracing || held || dragging) return;
    if (pendingTap.long) longPressSource(pendingTap.x, pendingTap.y);
    else tapSource(pendingTap.x, pendingTap.y);
  }, [pendingTap, pageIndex]); // eslint-disable-line react-hooks/exhaustive-deps
  const otherPageCalls = useRef({ tap: (_page: number, _x: number, _y: number, _long: boolean) => {} });
  otherPageCalls.current.tap = (target, x, y, long) => {
    if (navigated.get() || tracing || held || dragging) return;
    if (!columnCalls.current?.onActivatePage(target)) return;
    setPendingTap({ pageIndex: target, x, y, long });
  };
  const tapOtherPage = useCallback((target: number, x: number, y: number) => otherPageCalls.current.tap(target, x, y, false), []);
  const holdOtherPage = useCallback((target: number, x: number, y: number) => otherPageCalls.current.tap(target, x, y, true), []);
  // A Node on another page: that page becomes the one in use, then the Node opens.
  const tapOtherNode = useCallback((node: LocalNode) => {
    if (columnCalls.current?.onActivatePage(node.page_index)) nodeCalls.current.onTapNode(node);
  }, []);

  const activeImage = images[pageIndex];
  const activeContent = (
    <Pressable
      disabled={Boolean(tracing)}
      delayLongPress={LONG_PRESS_MS}
      onLongPress={(event) => {
        if (navigated.get() || tracing || dragging || held) return;
        const { locationX, locationY } = event.nativeEvent;
        longPressSource(locationX / frame.width, locationY / frame.height);
      }}
      onPress={(event) => {
        if (navigated.get() || tracing || held || dragging) return;
        // This responder is inside the transformed frame, so the
        // location is already in the unrotated source page.
        const { locationX, locationY } = event.nativeEvent;
        tapSource(locationX / frame.width, locationY / frame.height);
      }}
      style={[!activeImage?.uri && (darkPages ? styles.darkPage : styles.page), frame]}
    >
      <PlanPaper paper={paper} width={frame.width} height={frame.height} />
      <PlanMarks paperSize={paperSize} strokes={strokes} width={frame.width} height={frame.height}
        onMeasured={draft ? stroke => { if (stroke === draft) refreshHandles(n => n + 1); } : undefined} />
      {activeImage?.failed ? <PageNote number={activeIndex + 1} count={columnPages.length} onRetry={retryPages} /> : null}
      {selectionBounds?.map(({ id, bounds }) => (
        <Animated.View key={id} pointerEvents="none"
          style={[{ position: "absolute", ...bounds, borderColor: SELECTION_BLUE, backgroundColor: SELECTION_BLUE + "20" }, highlight]} />
      ))}
      <View pointerEvents={tracing || held ? "none" : "box-none"} style={StyleSheet.absoluteFill}>
      {nodes.map((node) => (
        <PlanNode
          key={node.id}
          node={node}
          onTagLayout={nodeTagLayout}
          pageWidth={frame.width}
          pageHeight={frame.height}
          rotation={rotation}
          ring={nodeTypeColor(nodeTypes, node.node_type_id) ?? DEFAULT_NODE_RING}
          look={node.node_type_id ? looks.get(node.node_type_id) ?? null : null}
          panOnly={panOnly}
          selected={node.id === selectedNodeId}
          zoom={transform}
          detail={markerScale}
          onDragging={setDragging}
          onTapNode={tapNode}
          onMoveNode={moveNode}
        />
      ))}
      </View>
    </Pressable>
  );
  const overlays = (
    <>
      {drawTool === "eraser" && <Animated.View pointerEvents="none" style={[{
        position: "absolute", top: 0, left: 0, width: eraserRadius * 2, height: eraserRadius * 2,
        borderRadius: eraserRadius, borderWidth: Math.min(1.5, eraserRadius), borderColor: "#1e293b", backgroundColor: "#ffffff99",
      }, eraserStyle]} />}
      {tracing ? (
        <View
          collapsable={false}
          style={StyleSheet.absoluteFill}
          onPointerDown={pointerDown}
          onPointerMove={(event) => moveMarkup(event.nativeEvent)}
          onPointerUp={(event) => finishMarkup(event.nativeEvent, "up")}
          onPointerCancel={(event) => finishMarkup(event.nativeEvent, "cancel")}
          onPointerLeave={(event) => finishMarkup(event.nativeEvent, "leave")}
        />
      ) : null}
    </>
  );
  // The pages drawn: those near the view (ColumnWatch), and the one in use.
  const shown: number[] = [];
  if (columnReady) {
    const first = range ? Math.max(0, range.first) : activeIndex;
    const last = range ? Math.min(columnPages.length - 1, range.last) : activeIndex;
    for (let index = first; index <= last; index++) shown.push(index);
    if (!shown.includes(activeIndex)) shown.push(activeIndex);
  }
  // Thin PDF lines on the page in use and the page either side (thinPages.ts):
  // the in-use page's PDF host draws them whole when the view needs nothing,
  // and they are kept here, so a page keeps its thick lines as it stops or
  // starts being the one in use.
  const thinOrder = thinPageOrder(activeIndex, shown).map(index => columnPages[index]!.pageIndex);
  const thinOrderKey = thinOrder.join(",");
  const [thick, setThick] = useState<Readonly<Record<number, ThinPicture>>>({});
  const thickScope = JSON.stringify([detailScope?.userId, detailScope?.walkthroughId, detailScope?.floorId, detailScope?.assetId]);
  const [thickFor, setThickFor] = useState(thickScope);
  if (thickFor !== thickScope) { setThickFor(thickScope); setThick({}); }
  useEffect(() => {
    if (thinLines === "off") setThick(current => Object.keys(current).length ? {} : current);
  }, [thinLines]);
  useEffect(() => {
    const keep = thinOrderKey ? thinOrderKey.split(",").map(Number) : [];
    setThick(current => keptThinPictures(current, keep));
  }, [thinOrderKey]);
  const takeThick = useCallback((picture: ThinPicture) => {
    setThick(current => ({ ...current, [picture.pageIndex]: picture }));
  }, []);
  const thinPages = useMemo(() => thinPageRequests({ active: activeIndex, shown, pages: columnPages, images,
    pageWidth: layout.pageWidth, heights: layout.heights, density: thinLines === "off" ? 1 : PixelRatio.get(), level: thinLines, have: thick }),
  // `shown` is a new array each render; its pages near the one in use are `thinOrderKey`.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [activeIndex, thinOrderKey, columnPages, images, layout.pageWidth, layout.heights, thinLines, thick]);

  return (
    <View style={styles.canvas} onLayout={onLayout}>
      {!floorId ? (
        <Button label={uploading ? "Uploading…" : "Upload floor plan"} kind="primary"
          disabled={uploading || !onUpload} onPress={() => onUpload?.()} />
      ) : columnReady ? (
        <GestureDetector gesture={gestures}>
          <View style={StyleSheet.absoluteFill} collapsable={false}>
            <ColumnWatch transform={transform} layout={layout} boxHeight={box.height} current={currentShared} hold={hold}
              onCurrent={reportCurrent} onRange={reportRange} />
            <ColumnPictures dark={darkPages}>
            {shown.map(index => {
              const entry = columnPages[index]!;
              const image = images[entry.pageIndex];
              if (!image?.uri) return null;
              const turn = entry.rotation ?? 0;
              const own = thick[entry.pageIndex];
              return <ColumnRaster key={entry.pageIndex} uri={image.uri} source={{ width: image.width, height: image.height }}
                frame={turnedFrame(layout.pageWidth, layout.heights[index] ?? 0, turn)} box={box}
                pageIndex={entry.pageIndex} sourceIndex={entry.sourcePageIndex ?? entry.pageIndex} rotation={turn}
                scope={index === activeIndex ? detailScope : undefined} lite={index !== activeIndex}
                dark={darkPages} thinLines={thinLines}
                thick={own && own.stamp === image.key ? own : undefined}
                thinPages={index === activeIndex ? thinPages : undefined} onThinPage={detailScope ? takeThick : undefined}
                transform={transform} layout={layout} index={index} hold={rasterHold} />;
            })}
            </ColumnPictures>
            <Animated.View style={[styles.positionedPage, { width: layout.width, height: layout.height }, animatedPage]}>
              {shown.map(index => {
                const entry = columnPages[index]!;
                return <View key={entry.pageIndex} style={{ position: "absolute", left: layout.left, top: layout.tops[index],
                  width: layout.pageWidth, height: layout.heights[index] }}>
                  {index === activeIndex ? activeContent : <ColumnPassivePage entry={entry} number={index + 1}
                    width={layout.pageWidth} height={layout.heights[index] ?? 0} image={images[entry.pageIndex]}
                    paper={paper} paperSize={paperSize} marks={column.marksFor(entry.pageIndex)} nodes={column.nodesFor(entry.pageIndex)}
                    nodeTypes={nodeTypes} looks={looks} panOnly={panOnly} tracing={tracing} markerScale={markerScale} zoom={transform}
                    dark={darkPages}
                    onTap={tapOtherPage} onLongPress={holdOtherPage} onTapNode={tapOtherNode} onMoveNode={moveNode}
                    onDragging={setDragging} onTagLayout={nodeTagLayout} onRetry={retryPages} />}
                </View>;
              })}
            </Animated.View>
            {overlays}
          </View>
        </GestureDetector>
      ) : null}
      {adjustment && adjusting && draft && page && columnReady ? (
        <ColumnAdjustment key={adjusting.id + ":" + adjusting.version} stroke={draft}
          changed={draft !== adjusting.stroke} page={pageSize} box={box} transform={transform} layout={layout} index={activeIndex}
          view={{ width: frame.width, height: frame.height, rotation }}
          readOnly={adjustment.readOnly} rotating={adjustment.rotating} endRotation={adjustment.endRotation} actions={adjustment.actions}
          barHidden={adjustment.barHidden}
          preview={stroke => {
            adjustment.onChange?.(stroke !== adjusting.stroke);
            setEdit({ original: adjusting, stroke });
          }}
          close={adjustment.close} save={stroke => adjustment.save(stroke)} plan={passThrough} />
      ) : null}
    </View>
  );
}

type PlanNodeProps = Omit<Parameters<typeof NodeMarker>[0], "page" | "onTap" | "onMove" | "onTagLayout"> & {
  pageWidth: number;
  pageHeight: number;
  onTagLayout: (nodeId: string, layout: { width: number; height: number }) => void;
  onTapNode: (node: LocalNode) => void;
  onMoveNode: (node: LocalNode, xPct: number, yPct: number) => void;
};

/** One Node on the plan, redrawn only when its own props change. */
const PlanNode = memo(function PlanNode({ pageWidth, pageHeight, onTagLayout, onTapNode, onMoveNode, ...props }: PlanNodeProps) {
  const { node } = props;
  const page = useMemo(() => ({ width: pageWidth, height: pageHeight }), [pageWidth, pageHeight]);
  return <NodeMarker {...props} page={page}
    onTagLayout={layout => onTagLayout(node.id, layout)}
    onTap={() => onTapNode(node)}
    onMove={(xPct, yPct) => onMoveNode(node, xPct, yPct)} />;
});

const NO_STROKES: PlanMark["stroke"][] = [];

/** A page whose picture is not on this device yet, with a retry. */
function PageNote({ number, count = 2, onRetry }: { number: number; count?: number; onRetry: () => void }) {
  const styles = useStyles();
  return <View style={styles.pageNote}>
    <Text style={styles.message}>{count > 1
      ? `No picture of page ${number} on this device yet. Open the walkthrough on the web once, then come back with signal.`
      : "No plan picture on this device yet. Open this walkthrough once with signal to bring it down."}</Text>
    <Button label="Retry page" onPress={onRetry} />
  </View>;
}

/**
 * A page of the column that is not the one in use: its paper, marks and
 * Nodes as drawn. A tap or hold makes it the page in use and lands there; a
 * Node opens or is dragged as on the page in use.
 */
const ColumnPassivePage = memo(function ColumnPassivePage({
  entry, number, width, height, image, paper, paperSize, marks, nodes, nodeTypes, looks, panOnly, tracing, markerScale, zoom,
  dark, onTap, onLongPress, onTapNode, onMoveNode, onDragging, onTagLayout, onRetry,
}: {
  entry: PlanSheet; number: number; width: number; height: number; image: ColumnImage | undefined;
  dark: boolean;
  paper: PaperGuide; paperSize?: PaperSize; marks: readonly PlanMark[]; nodes: readonly LocalNode[];
  nodeTypes: readonly LocalNodeType[]; looks: ReadonlyMap<string, NodeLook>;
  panOnly: boolean; tracing: boolean; markerScale: number; zoom: { value: { scale: number } };
  onTap: (pageIndex: number, x: number, y: number) => void;
  onLongPress: (pageIndex: number, x: number, y: number) => void;
  onTapNode: (node: LocalNode) => void;
  onMoveNode: (node: LocalNode, xPct: number, yPct: number) => void;
  onDragging: (dragging: boolean) => void;
  onTagLayout: (nodeId: string, layout: { width: number; height: number }) => void;
  onRetry: () => void;
}) {
  const styles = useStyles();
  const turn = entry.rotation ?? 0;
  const frame = turnedFrame(width, height, turn);
  const strokes = useMemo(() => marks.length ? marks.map(mark => mark.stroke) : NO_STROKES, [marks]);
  return (
    <Pressable
      disabled={tracing}
      delayLongPress={LONG_PRESS_MS}
      onLongPress={event => onLongPress(entry.pageIndex, event.nativeEvent.locationX / frame.width, event.nativeEvent.locationY / frame.height)}
      onPress={event => onTap(entry.pageIndex, event.nativeEvent.locationX / frame.width, event.nativeEvent.locationY / frame.height)}
      style={[!image?.uri && (dark ? styles.darkPage : styles.page), frame]}
    >
      <PlanPaper paper={paper} width={frame.width} height={frame.height} />
      <PlanMarks paperSize={paperSize} strokes={strokes} width={frame.width} height={frame.height} />
      {image?.failed ? <PageNote number={number} onRetry={onRetry} /> : null}
      <View pointerEvents={tracing ? "none" : "box-none"} style={StyleSheet.absoluteFill}>
        {nodes.map(node => (
          <PlanNode
            key={node.id}
            node={node}
            onTagLayout={onTagLayout}
            pageWidth={frame.width}
            pageHeight={frame.height}
            rotation={turn}
            ring={nodeTypeColor(nodeTypes, node.node_type_id) ?? DEFAULT_NODE_RING}
            look={node.node_type_id ? looks.get(node.node_type_id) ?? null : null}
            panOnly={panOnly}
            selected={false}
            zoom={zoom}
            detail={markerScale}
            onDragging={onDragging}
            onTapNode={onTapNode}
            onMoveNode={onMoveNode}
          />
        ))}
      </View>
    </Pressable>
  );
});

export function NodeMarker({
  node, onTagLayout,
  look = null,
  panOnly = false,
  page,
  rotation = 0,
  ring,
  selected,
  zoom,
  detail = 1,
  onDragging,
  onTap,
  onMove,
}: {
  node: LocalNode;
  /** markerDetail(zoom): the marker is laid out this many times larger and scaled back, so it stays sharp. */
  detail?: number;
  /** The node's Category look; a default node (none) keeps the plain ring. */
  look?: NodeLook | null;
  onTagLayout?: (size: { width: number; height: number }) => void;
  panOnly?: boolean;
  page: { width: number; height: number };
  ring: string;
  rotation?: number;
  selected: boolean;
  zoom: { value: { scale: number } };
  onDragging: (dragging: boolean) => void;
  onTap: () => void;
  onMove: (xPct: number, yPct: number) => void;
}) {
  const styles = useStyles();
  const [spot, setSpot] = useState<ReturnType<typeof dropSpot> | null>(null);
  const [tagWidth, setTagWidth] = useState(0);
  const latest = useRef({ node, page, rotation, onTap, onMove, onDragging, spot });
  latest.current = { node, page, rotation, onTap, onMove, onDragging, spot };
  // The marker and its name scale with the plan like web. Only the extra
  // finger padding stays in screen points so a nearby pan misses the node.
  const target = useAnimatedProps(() => ({ hitSlop: nodeHitSlop(zoom.value.scale) * detail }));
  const dragStart = useRef<{ x: number; y: number } | null>(null);
  // Keep the final absolute spot until the save comes back. Applying a
  // relative offset to the new saved coordinates would move the node twice.
  useEffect(() => {
    if (!dragStart.current) setSpot(null);
  }, [node.x, node.y]);
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (holdTimer.current) clearTimeout(holdTimer.current);
    if (dragStart.current && !panOnly) latest.current.onDragging(false);
  }, [panOnly]);

  const responder = useMemo(() => {
    const position = (travel: { dx: number; dy: number }) => {
      const { node: current, page: size } = latest.current;
      return dropSpot(dragStart.current ?? current, size, unturnTravel(travel.dx, travel.dy, latest.current.rotation), zoom.value.scale);
    };
    const end = () => {
      setSpot(null);
      dragStart.current = null;
      if (!panOnly) latest.current.onDragging(false);
    };
    return PanResponder.create({
      // Pan accepts a tap on a node but leaves all travel to the plan.
      onStartShouldSetPanResponder: () => true,
      onPanResponderGrant: () => {
        if (holdTimer.current) clearTimeout(holdTimer.current);
        const { node: current, spot: held } = latest.current;
        dragStart.current = held ? { x: held.xPct * 100, y: held.yPct * 100 } : current;
        if (!panOnly) latest.current.onDragging(true);
      },
      onPanResponderStart: (_event, gesture) => {
        if (gesture.numberActiveTouches > 1) end();
      },
      onPanResponderMove: (_event, gesture) => {
        if (!dragStart.current || Math.hypot(gesture.dx, gesture.dy) <= DRAG_SLOP) return;
        if (panOnly) return end();
        setSpot(position(gesture));
      },
      onPanResponderRelease: (_event, gesture) => {
        if (!dragStart.current) return;
        if (Math.hypot(gesture.dx, gesture.dy) <= DRAG_SLOP) {
          end();
          latest.current.onTap();
          return;
        }
        if (panOnly) return end();
        const landed = position(gesture);
        dragStart.current = null;
        latest.current.onDragging(false);
        setSpot(landed);
        holdTimer.current = setTimeout(() => setSpot(null), 1500);
        latest.current.onMove(landed.xPct, landed.yPct);
      },
      onPanResponderTerminate: end,
      onPanResponderTerminationRequest: () => panOnly || !dragStart.current,
    });
  }, [zoom, panOnly]);

  const centre = (spot?.xPct ?? node.x / 100) * page.width;
  const left = centre - 50;
  const top = (spot?.yPct ?? node.y / 100) * page.height - NODE / 2;
  // Shift the tag and its touch target together near the page's sides (#888).
  const shift = tagShift(centre, tagWidth, page.width);
  const k = detail;
  const size = NODE * k;
  const round = { width: size, height: size, borderRadius: size / 2 };
  return (
    // Only the dot and label take touches. A pan beside the dot should still
    // move the plan, even with a long label underneath it.
    <View pointerEvents="box-none" style={[styles.nodeWrap, { left, top }, (selected || spot) && styles.nodeOnTop]}>
      {/* Laid out `detail` times larger and scaled back from the top left, so
          the page's zoom enlarges a sharp drawing (markerDetail). */}
      <View pointerEvents="box-none" style={[styles.nodeDetail, { width: 100 * k, transform: [{ scale: 1 / k }] }]}>
      {/* The Category's pin draws under the touch target, which keeps the dot's size and drag. */}
      {look ? (
        <View pointerEvents="none" style={[styles.pin, round, { left: (50 - NODE / 2) * k }, selected && styles.pinSelected, selected && { shadowRadius: 6 * k }]}>
          {/* Android draws no shadow for a view with no fill, so its glow is a soft halo (review 2, item 18). */}
          {selected && Platform.OS === "android" ? <View style={[styles.pinHalo, { top: -6 * k, left: -6 * k,
            width: size + 12 * k, height: size + 12 * k, borderRadius: size / 2 + 6 * k }]} /> : null}
          <NodePin look={look} size={size} />
          {selected ? <View style={[styles.pinRing, { top: -3 * k, left: -3 * k, width: size + 6 * k, height: size + 6 * k,
            borderRadius: size / 2 + 3 * k, borderWidth: 2 * k }]} /> : null}
        </View>
      ) : null}
      <Animated.View
        accessible
        accessibilityRole="button"
        accessibilityLabel={`Node ${node.title}`}
        accessibilityHint={panOnly ? "Tap to open." : "Drag to move it."}
        onAccessibilityTap={onTap}
        animatedProps={target}
        style={look ? [styles.nodeTarget, round] : [styles.node, round, { borderColor: ring, borderWidth: 3 * k },
          selected && styles.nodeSelected, selected && { borderWidth: 4 * k, shadowRadius: 6 * k }]}
        {...responder.panHandlers}
      />
      <Animated.View
        pointerEvents="box-only"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        animatedProps={target}
        style={[styles.tagGrip, { left: shift * k, marginTop: 3 * k }]}
        onLayout={({ nativeEvent: { layout } }) => {
          const size = { x: layout.x / k, y: layout.y / k, width: layout.width / k, height: layout.height / k };
          setTagWidth(size.width);
          onTagLayout?.(size);
        }}
        {...responder.panHandlers}
      >
        <Text style={[styles.tag, selected && styles.tagSelected, k !== 1 && { maxWidth: 100 * k, paddingHorizontal: 4 * k,
          paddingVertical: k, borderRadius: 2 * k, fontSize: 10 * k }]} numberOfLines={1}>
          {node.title}
        </Text>
      </Animated.View>
      </View>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  canvas: { flex: 1, backgroundColor: colors.paperDeep, alignItems: "center", justifyContent: "center", overflow: "hidden" },
  positionedPage: { position: "absolute", top: 0, left: 0 },
  page: { backgroundColor: colors.pageWhite },
  // Dark pages: a page still loading is the dark paper its picture will be (web: globals.css).
  darkPage: { backgroundColor: DARK_PAGE_FILL },
  pageNote: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, alignItems: "center", justifyContent: "center", gap: 8, padding: 12 },
  message: { maxWidth: 280, textAlign: "center", fontFamily: fonts.regular, fontSize: 14, lineHeight: 20, color: colors.inkMuted },
  nodeWrap: { position: "absolute", width: 100, alignItems: "flex-start" },
  nodeDetail: { alignItems: "center", transformOrigin: [0, 0, 0] },
  tagGrip: { marginTop: 3 },
  // The chosen or held node draws over its neighbours.
  nodeOnTop: { zIndex: 2, elevation: 2 },
  node: {
    width: NODE,
    height: NODE,
    borderRadius: NODE / 2,
    borderWidth: 3,
    backgroundColor: "#ffffff",
  },
  // A Category pin's touch target: the dot's size, drawn by the pin under it.
  nodeTarget: { width: NODE, height: NODE, borderRadius: NODE / 2 },
  pin: { position: "absolute", top: 0, left: 50 - NODE / 2, width: NODE, height: NODE, borderRadius: NODE / 2 },
  // The chosen pin: a selection-blue ring just outside it, and its glow.
  pinRing: { position: "absolute", top: -3, left: -3, width: NODE + 6, height: NODE + 6, borderRadius: NODE / 2 + 3, borderWidth: 2, borderColor: "#4a90e2" },
  pinSelected: {
    shadowColor: "#4a90e2",
    shadowOpacity: 0.9,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 0 },
  },
  pinHalo: { position: "absolute", backgroundColor: "#4a90e24d" },
  // The suite's selection blue, never the app's accent (SUITE-RULES).
  nodeSelected: {
    borderWidth: 4,
    shadowColor: "#4a90e2",
    shadowOpacity: 0.9,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 0 },
    elevation: 4,
  },
  tag: {
    maxWidth: 100,
    paddingHorizontal: 4,
    paddingVertical: 1,
    borderRadius: 2,
    overflow: "hidden",
    backgroundColor: "#ffffffe6",
    color: "#1c1c1e",
    fontFamily: fonts.medium,
    fontSize: 10,
  },
  tagSelected: { backgroundColor: "#4a90e2", color: "#ffffff" },
}));
