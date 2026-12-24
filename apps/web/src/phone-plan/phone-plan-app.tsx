"use client";

// The phone app's plan screen on Survey's page engine (KAL-953 step 2,
// Nightly "phone-plan-engine"). This page is bundled into the phone app and
// runs offline in a WebView; native opens one floor of one walk at a time
// (walk.open) and keeps everything else: capture, recording, the Node
// sheet, Home and the offline store. The page shows the floor's pages with
// Survey's own engine (pages, pinch, pan, zoom, sharpness) and Walkthru's
// own Node and mark layers on the engine's page boxes, exactly as the web
// viewer does under "survey-page-engine".

import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import {
  PHONE_PLAN_BRIDGE_VERSION,
  bridgeToolFor,
  isBridgeTool,
  type BridgeFit,
  type BridgeMark,
  type BridgeNode,
  type BridgeNodeType,
  type BridgeTool,
  type NativeToWebMessage,
  type WalkOpenPayload,
} from "@walkthrough/shared";
import type { SurveyEngineHandle, SurveyEngineZoomChange } from "@/vendor/survey-viewer";
import { EngineViewer } from "@/components/viewer/survey-engine/engine-viewer";
import { ENGINE_PT_PER_CSS_PX, engineScaleToWalkthruScale } from "@/components/viewer/survey-engine/coords";
import {
  createSheetDocument,
  type PdfDocLike,
  type SheetDocument,
  type SheetImage,
} from "@/components/viewer/survey-engine/sheet-document";
import { StrokeLayer } from "@/components/viewer/stroke-layer/stroke-layer";
import { onAnnotationHistoryState, requestAnnotationHistory } from "@/components/viewer/stroke-layer/undo-command-bus";
import { ViewerActiveStateProvider } from "@/components/viewer/viewer-active-state";
import { ViewerHistoryProvider } from "@/components/viewer/viewer-history";
import { ViewerModeProvider, type ViewerMode } from "@/components/viewer/viewer-mode";
import { PageOrderDisplayProvider } from "@/components/viewer/page-order-display";
import { SelectionModeProvider, useSelectionMode } from "@/components/viewer/selection/selection-mode";
import { NodeSelectionToolbarProvider } from "@/components/viewer/pin-layer/node-selection-toolbar-context";
import { pinJumpCenter, tapToCanonical } from "@/components/viewer/pin-layer/pin-coords";
import { OPEN_COMMENTS_EVENT, type OpenCommentsRequest } from "@/components/viewer/comments/comments-store";
import { MEASURE_SET_SCALE_EVENT } from "@/components/viewer/stroke-layer/measure-tool";
import { PAPER_NONE } from "@/components/viewer/paper-overlays";
import { addWalkthroughEventListener, dispatchWalkthroughEvent } from "@/lib/walkthrough-events";
import { requestPropertiesApply } from "@/components/viewer/properties-panel/properties-panel-store";
import { requestAddMark } from "@/components/viewer/stroke-layer/add-mark-request";
import type { AnnotationStroke } from "@/app/actions/annotation-actions";
import type { PhonePlanBridge } from "./bridge";
import {
  annotationsByPage,
  nodeRecord,
  nodeTypeRecord,
  phoneAddedPages,
  phoneFloorRecord,
  phonePageCounts,
  phonePageInfos,
  phoneSheetSpecs,
} from "./phone-plan-model";
import { PhonePinLayer } from "./phone-pin-layer";
import { useGroundTapClears } from "@/components/viewer/selection/use-ground-tap-clears";
import { isLocalPdf, startPhonePdfWorker, type PhonePdfWorker } from "./pdf-worker";
import {
  applyPhonePlanLook,
  applyPhonePlanPenOnly,
  applyPhonePlanStyles,
  markCenter,
  openingPageKey,
  pageToolOf,
  tapSizeAtFit,
} from "./phone-plan-tools";
import { failureWords } from "@/vendor/survey-home/failureWords.js";

export type PhonePlanEngine = {
  pdfjs: {
    getDocument: (params: Record<string, unknown>) => {
      promise: Promise<PdfDocLike & { destroy?: () => Promise<void> }>;
      destroy: () => unknown;
    };
    GlobalWorkerOptions: { workerSrc: string };
    PDFWorker?: new (params?: Record<string, unknown>) => { destroy: () => void };
    version?: string;
  };
  assetOptions: (pdfjs: PhonePlanEngine["pdfjs"]) => Record<string, unknown>;
  /** Decodes a photo floor (tests pass their own). */
  loadImage?: (url: string) => Promise<SheetImage>;
};

const NO_ORDER: never[] = [];
const NO_HIDDEN: ReadonlySet<string> = new Set();
/** A Node picked from native's list reads at the web's 150% at least (engine 200%). */
const FOCUS_MIN_SCALE = 2;
/** A touch that moves less than this and lifts within TAP_MS is a tap (Counter). */
const TAP_SLOP_PX = 10;
const TAP_MS = 500;

export function loadImageElement(url: string): Promise<SheetImage> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.decoding = "async";
    image.onload = () => resolve({ source: image, width: image.naturalWidth, height: image.naturalHeight });
    image.onerror = () => reject(new Error("The plan picture could not be read."));
    image.src = url;
  });
}

type FloorSource = { floorId: string; doc: PdfDocLike | null; image: SheetImage | null; failed: string | null };

function fitOf(mode: SurveyEngineZoomChange["fitMode"]): BridgeFit | null {
  if (mode === "fit") return "page";
  if (mode === "fitw") return "width";
  return null;
}

/** The page box of a page key, as the engine viewer puts it. */
function boxOf(pageKey: string): HTMLElement | null {
  const key = typeof CSS !== "undefined" && CSS.escape ? CSS.escape(pageKey) : pageKey;
  return document.querySelector<HTMLElement>(`[data-survey-engine-page][data-page-key="${key}"]`);
}

/**
 * Native's "Select multiple marks": the Select tool's lasso, so a finger drag
 * picks (the web pans otherwise). For this pick only: the device keeps its own
 * Select mode, which comes back with native's next tool.
 */
function LassoWhenAsked({ ask, toolSet }: { ask: number; toolSet: number }) {
  const { chooseForNow } = useSelectionMode();
  useEffect(() => {
    if (ask) chooseForNow("lasso");
  }, [ask, chooseForNow]);
  useEffect(() => {
    if (toolSet) chooseForNow(null);
  }, [toolSet, chooseForNow]);
  return null;
}

export function PhonePlanApp({
  bridge,
  engine,
  build = "dev",
}: {
  bridge: PhonePlanBridge;
  engine: PhonePlanEngine;
  build?: string;
}) {
  const [open, setOpen] = useState<WalkOpenPayload | null>(null);
  const [nodes, setNodes] = useState<BridgeNode[]>([]);
  const [nodeTypes, setNodeTypes] = useState<BridgeNodeType[]>([]);
  const [marks, setMarks] = useState<BridgeMark[]>([]);
  const [tool, setTool] = useState<BridgeTool>("select");
  const [nodeTypeId, setNodeTypeId] = useState<string | null>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [source, setSource] = useState<FloorSource | null>(null);
  const [engineScale, setEngineScale] = useState(1);
  const [activePageKey, setActivePageKey] = useState<string | null>(null);
  const [lassoAsk, setLassoAsk] = useState(0);
  const [toolSets, setToolSets] = useState(0);
  const engineRef = useRef<SurveyEngineHandle | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const sheetRef = useRef<SheetDocument | null>(null);
  const workerRef = useRef<PhonePdfWorker | Promise<PhonePdfWorker> | null>(null);
  const painted = useRef<Set<string>>(new Set());
  const pageRef = useRef<string | null>(null);

  const handle = useCallback(
    (message: NativeToWebMessage) => {
      switch (message.type) {
        case "walk.open": {
          const payload = message.payload;
          painted.current = new Set();
          setOpen(payload);
          setNodes(payload.nodes);
          setNodeTypes(payload.nodeTypes);
          setMarks(payload.marks);
          // A tool this page doesn't know (added after it was built) leaves its own.
          if (isBridgeTool(payload.tool)) setTool(payload.tool);
          setNodeTypeId(payload.nodeTypeId);
          applyPhonePlanLook({
            darkPages: Boolean(payload.darkPages),
            thinLines: payload.thinLines ?? "off",
            paper: payload.paper ?? PAPER_NONE,
            footInset: payload.footInset ?? 0,
          });
          if (payload.styles) applyPhonePlanStyles(payload.styles);
          applyPhonePlanPenOnly(Boolean(payload.penOnly));
          pageRef.current = payload.pageKey ?? null;
          // The page in view from the start, so Page scale asks on it before
          // the first view.changed.
          setActivePageKey(openingPageKey(payload));
          return;
        }
        case "walk.close":
          setOpen(null);
          return;
        case "nodes.set":
          setNodes(message.payload.nodes);
          return;
        case "nodes.select":
          setSelectedNodeId(message.payload.nodeId);
          return;
        case "nodeTypes.set":
          setNodeTypes(message.payload.nodeTypes);
          return;
        case "marks.set":
          setMarks(message.payload.marks);
          return;
        case "tool.set":
          if (!isBridgeTool(message.payload.tool)) return;
          setTool(message.payload.tool);
          setToolSets((count) => count + 1);
          if (message.payload.nodeTypeId !== undefined) setNodeTypeId(message.payload.nodeTypeId);
          applyPhonePlanPenOnly(message.payload.penOnly);
          return;
        case "look.set":
          applyPhonePlanLook(message.payload);
          return;
        case "style.set":
          applyPhonePlanStyles(message.payload);
          return;
        case "select.multiple":
          setTool("select");
          setLassoAsk((ask) => ask + 1);
          return;
        case "marks.restyle": {
          // Only the look, onto the mark as the page has it now; saved by the
          // web's own mark save, as one Undo step.
          const walkthroughId = openRef.current?.walkthroughId;
          const { annotationId, stroke } = message.payload;
          if (walkthroughId && typeof annotationId === "string" && stroke && typeof stroke === "object") {
            requestPropertiesApply({ walkthroughId, changes: [{ annotationId, stroke, paintOnly: true }] });
          }
          return;
        }
        case "marks.add": {
          // Native's Counter number: a new mark of the page's own (its save, its Undo).
          const walkthroughId = openRef.current?.walkthroughId;
          const { floorId, pageIndex, kind, stroke } = message.payload;
          if (
            walkthroughId &&
            typeof floorId === "string" &&
            Number.isInteger(pageIndex) &&
            (kind === "pen" || kind === "highlighter") &&
            stroke &&
            typeof stroke === "object"
          ) {
            requestAddMark({ walkthroughId, floorId, pageIndex, kind, stroke: stroke as AnnotationStroke });
          }
          return;
        }
        case "view.focusMark":
          focusMark(message.payload.annotationId);
          return;
        case "measure.setScale":
          // The web's Measure menu "Page scale…": the page in use asks for the
          // known distance; its Draw a line arms Length.
          window.dispatchEvent(
            new CustomEvent(MEASURE_SET_SCALE_EVENT, { detail: { armLength: () => setTool("measure-length") } }),
          );
          return;
        case "view.fit": {
          const zoom = engineRef.current?.magnificationModule;
          if (message.payload.fit === "width") zoom?.fitToWidth();
          else zoom?.fitToPage();
          return;
        }
        case "view.zoom":
          if (Number.isFinite(message.payload.percent) && message.payload.percent > 0) {
            engineRef.current?.magnificationModule.zoomTo(message.payload.percent, { animate: true });
          }
          return;
        case "view.page": {
          const n = sheetRef.current?.pageNumberOf(message.payload.pageKey) ?? 0;
          if (n) engineRef.current?.goToPage(n, { smooth: true });
          else pageRef.current = message.payload.pageKey;
          return;
        }
        case "view.focusNode":
          focusNode(message.payload.nodeId);
          return;
        case "history.undo":
        case "history.redo":
          if (open) requestAnnotationHistory(open.walkthroughId, message.type === "history.undo" ? "undo" : "redo");
          return;
      }
    },
    // focusNode and focusMark read only refs and state setters (the lists
    // through nodesRef and marksRef), so the handler needn't change with them.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [open],
  );

  const nodesRef = useRef(nodes);
  const marksRef = useRef(marks);
  const openRef = useRef(open);
  useEffect(() => {
    nodesRef.current = nodes;
    marksRef.current = marks;
    openRef.current = open;
  }, [marks, nodes, open]);
  /** Glide to a place on a page; true when the page is laid out. */
  function focusPoint(floorId: string, pageIndex: number, point: { xPct: number; yPct: number }, minScale: number) {
    const engine = engineRef.current;
    if (!engine) return false;
    const key = `${floorId}:${pageIndex}`;
    const n = sheetRef.current?.pageNumberOf(key) ?? 0;
    const box = boxOf(key);
    if (!n || !box) return false;
    const center = pinJumpCenter(box, point);
    const x = (box.offsetLeft + center.centerX) * ENGINE_PT_PER_CSS_PX;
    const y = (box.offsetTop + center.centerY) * ENGINE_PT_PER_CSS_PX;
    const current = engine.getZoomValue() / 100;
    engine.focusPageRect(n, { x: x - 4, y: y - 4, width: 8, height: 8 }, {
      animate: true,
      scale: Math.max(current, minScale),
    });
    return true;
  }
  function focusNode(nodeId: string) {
    const node = nodesRef.current.find((candidate) => candidate.id === nodeId);
    if (node) focusPoint(node.floorId, node.pageIndex, node, FOCUS_MIN_SCALE);
  }
  // Native's Annotations list (Survey's): the mark's page glides into view
  // at the zoom in use, and the mark is picked, as the web's list does.
  function focusMark(annotationId: string) {
    const mark = marksRef.current.find((candidate) => candidate.id === annotationId);
    const walkthroughId = openRef.current?.walkthroughId;
    if (!mark || !walkthroughId) return;
    const center = markCenter(mark.stroke);
    if (center) focusPoint(mark.floorId, mark.pageIndex, center, 0);
    else {
      const n = sheetRef.current?.pageNumberOf(`${mark.floorId}:${mark.pageIndex}`) ?? 0;
      if (n) engineRef.current?.goToPage(n, { smooth: true });
    }
    setTool("select");
    // After the Select tool is in, so its change of tool doesn't clear the pick.
    setTimeout(() =>
      dispatchWalkthroughEvent("walkthrough.annotations.selection.changed", { walkthroughId, annotationIds: [mark.id] }),
    );
  }

  useEffect(() => bridge.subscribe(handle), [bridge, handle]);

  // Native waits for this before it sends anything.
  useEffect(() => {
    bridge.send("ready", { bridgeVersion: PHONE_PLAN_BRIDGE_VERSION, engine: "survey", build });
  }, [bridge, build]);

  // A mark's Comment (the web's quick bar and menu) opens native's comments sheet.
  useEffect(() => {
    const onComments = (event: Event) => {
      const request = (event as CustomEvent<OpenCommentsRequest>).detail;
      if (!request?.annotationId || request.walkthroughId !== openRef.current?.walkthroughId) return;
      bridge.send("mark.comment", {
        annotationId: request.annotationId,
        floorId: request.floorId,
        pageIndex: request.pageIndex,
      });
    };
    window.addEventListener(OPEN_COMMENTS_EVENT, onComments);
    return () => window.removeEventListener(OPEN_COMMENTS_EVENT, onComments);
  }, [bridge]);

  // The marks picked on the page: native's strip shows a lone picked mark's look.
  const walkthroughKey = open?.walkthroughId ?? null;
  useEffect(() => {
    if (!walkthroughKey) return;
    let last = "";
    return addWalkthroughEventListener("walkthrough.annotations.selection.changed", (event) => {
      const detail = event.detail;
      if (!detail || detail.walkthroughId !== walkthroughKey) return;
      const annotationIds = (detail.annotationIds ?? []).filter((id) => !id.startsWith("optimistic-"));
      const key = annotationIds.join(",");
      if (key === last) return;
      last = key;
      bridge.send("marks.selected", { annotationIds });
    });
  }, [bridge, walkthroughKey]);

  // A mark's menu opened by a held finger or pen: native's light tap, as its
  // own plan gives on a long press.
  useEffect(() => {
    if (typeof MutationObserver === "undefined") return;
    const touchMenu = "[data-canvas-menu][data-touch-menu]";
    const observer = new MutationObserver((records) => {
      for (const record of records) {
        for (const added of record.addedNodes) {
          if (!(added instanceof Element)) continue;
          if (added.matches(touchMenu) || added.querySelector(touchMenu)) {
            bridge.send("haptic", { kind: "light" });
            return;
          }
        }
      }
    });
    observer.observe(document.body, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [bridge]);

  // The floor's file: its PDF with the engine's pdf.js, or its photo.
  const floorId = open?.floorId ?? null;
  const pdfUrl = open?.source.pdfUrl ?? null;
  const imageUrl = open?.source.imageUrl ?? null;
  const photo = Boolean(open?.pages.some((page) => page.kind === "image"));
  useEffect(() => {
    if (!floorId) {
      setSource(null);
      return;
    }
    let cancelled = false;
    let destroy: (() => void) | null = null;
    setSource(null);
    const fail = (message: string) => {
      if (cancelled) return;
      setSource({ floorId, doc: null, image: null, failed: message });
      bridge.send("error", { message, fatal: true });
    };
    if (photo) {
      if (!imageUrl) {
        fail("This floor's picture isn't on the phone yet.");
        return;
      }
      (engine.loadImage ?? loadImageElement)(imageUrl).then(
        (image) => {
          if (!cancelled) setSource({ floorId, doc: null, image, failed: null });
        },
        (error: unknown) => fail(failureWords("Couldn’t open the plan picture", error)),
      );
      return () => {
        cancelled = true;
      };
    }
    if (!pdfUrl) {
      fail("This floor's PDF isn't on the phone yet.");
      return;
    }
    workerRef.current ??= startPhonePdfWorker(engine.pdfjs);
    void Promise.resolve(workerRef.current).then((worker) => {
      if (cancelled) return;
      // By the PDF's own address: the page always runs from a file, but a
      // signed link (no copy on the phone yet) streams in ranges.
      const fromFile = isLocalPdf(pdfUrl);
      const task = engine.pdfjs.getDocument({
        url: pdfUrl,
        // A file on the phone is read whole; a link online streams in ranges.
        disableRange: fromFile,
        disableStream: fromFile,
        disableAutoFetch: true,
        rangeChunkSize: 512 * 1024,
        isEvalSupported: false,
        ...engine.assetOptions(engine.pdfjs),
        ...(worker ? { worker } : {}),
      });
      destroy = () => void task.destroy();
      task.promise.then(
        (doc) => {
          if (cancelled) {
            void doc.destroy?.();
            return;
          }
          setSource({ floorId, doc, image: null, failed: null });
        },
        (error: unknown) => fail(failureWords("Couldn’t open the plan’s PDF", error)),
      );
    });
    return () => {
      cancelled = true;
      destroy?.();
    };
  }, [bridge, engine, floorId, imageUrl, pdfUrl, photo]);

  useEffect(
    () => () => {
      void Promise.resolve(workerRef.current).then((worker) => worker?.destroy());
      workerRef.current = null;
    },
    [],
  );

  const pages = useMemo(() => open?.pages ?? [], [open]);
  const specs = useMemo(
    () => (source && source.floorId === floorId ? phoneSheetSpecs(pages, source.doc?.numPages ?? null) : null),
    [floorId, pages, source],
  );
  const sheet = useMemo(() => {
    if (!specs || !source || source.failed || !floorId) return null;
    const floorDocs = new Map<string, PdfDocLike>();
    if (source.doc) floorDocs.set(floorId, source.doc);
    const floorImages = new Map<string, SheetImage>();
    if (source.image) floorImages.set(floorId, source.image);
    return createSheetDocument({
      pages: specs,
      floorDocs,
      floorImages,
      fingerprint: `${floorId}|${open?.source.assetId ?? ""}|${specs.map((s) => `${s.key}@${s.turn ?? 0}`).join("|")}`,
    });
  }, [floorId, open?.source.assetId, source, specs]);
  useEffect(() => {
    sheetRef.current = sheet;
    if (sheet && floorId) bridge.send("walk.opened", { floorId, pageCount: sheet.numPages });
  }, [bridge, floorId, sheet]);

  const assetId = open?.source.assetId ?? null;
  const pageInfos = useMemo(() => phonePageInfos(specs ?? [], pages, assetId), [assetId, pages, specs]);
  const floors = useMemo(() => (open ? [phoneFloorRecord(open)] : []), [open]);
  const pageCount = useMemo(() => phonePageCounts(pages), [pages]);
  const addedPages = useMemo(() => phoneAddedPages(pages, assetId), [assetId, pages]);
  const walkthroughId = open?.walkthroughId ?? "";
  const byPage = useMemo(() => annotationsByPage(walkthroughId, marks), [marks, walkthroughId]);
  const nodeRecords = useMemo(() => nodes.filter((n) => n.floorId === floorId).map(nodeRecord), [floorId, nodes]);
  const nodeTypeRecords = useMemo(() => nodeTypes.map(nodeTypeRecord), [nodeTypes]);
  const pinPages = useMemo(
    () => (specs ?? []).map((spec) => ({ floorId: spec.floorId, pageIndex: pageInfos.get(spec.key)?.pageIndex ?? 0 })),
    [pageInfos, specs],
  );
  const visibleKeys = useMemo(() => (specs ?? []).map((spec) => spec.key), [specs]);
  // View-only marks (readOnly): mark tools are Pan; Nodes still place and move.
  const pageTool = bridgeToolFor(tool, open?.readOnly);
  const activeTool = pageToolOf(pageTool);
  const counting = pageTool === "counter";

  // Counter: the page pans, and a tap on a page goes to native to number.
  // A second finger (a pinch, however short) is never a tap: its touch drops
  // the tap the first finger started, and a new one starts only with a new
  // first finger.
  const tapStart = useRef<{ id: number; x: number; y: number; at: number } | null>(null);
  const onPointerDownCapture = useCallback(
    (event: ReactPointerEvent) => {
      tapStart.current = counting && event.isPrimary
        ? { id: event.pointerId, x: event.clientX, y: event.clientY, at: Date.now() }
        : null;
    },
    [counting],
  );
  const onPointerCancelCapture = useCallback(() => {
    tapStart.current = null;
  }, []);
  useEffect(() => {
    if (!counting) return;
    // The engine's pinch may keep a second finger's pointer from reaching
    // the viewport; its touches still say how many fingers are down.
    const onTouch = (event: TouchEvent) => {
      if (event.touches.length > 1) tapStart.current = null;
    };
    window.addEventListener("touchstart", onTouch, { capture: true, passive: true });
    return () => window.removeEventListener("touchstart", onTouch, { capture: true });
  }, [counting]);
  const onPointerUpCapture = useCallback(
    (event: ReactPointerEvent) => {
      const start = tapStart.current;
      tapStart.current = null;
      if (!counting || !start || start.id !== event.pointerId) return;
      if (Date.now() - start.at > TAP_MS) return;
      if (Math.hypot(event.clientX - start.x, event.clientY - start.y) > TAP_SLOP_PX) return;
      const point = tapToCanonical(event.clientX, event.clientY);
      const box = point ? boxOf(`${point.floorId}:${point.pageIndex}`) : null;
      const size = box ? tapSizeAtFit(box, viewportRef.current) : null;
      if (!point || !size) return;
      bridge.send("page.tap", { ...point, ...size });
    },
    [bridge, counting],
  );

  // A tap on the dark ground round the pages drops the pick (Survey, Drawboard).
  useGroundTapClears({
    viewportRef,
    walkthroughId,
    enabled: Boolean(sheet) && (activeTool === "select" || activeTool === "pan"),
  });

  // Undo and Redo for native's buttons.
  useEffect(() => {
    if (!walkthroughId) return;
    return onAnnotationHistoryState(walkthroughId, ({ canUndo, canRedo }) =>
      bridge.send("history.state", { canUndo, canRedo }),
    );
  }, [bridge, walkthroughId]);

  const sendView = useCallback(
    (fit: BridgeFit | null) => {
      const engine = engineRef.current;
      const n = engine?.getCurrentPage() ?? 0;
      const pageKey = (n && sheetRef.current?.pageKeyAt(n)) || null;
      setActivePageKey(pageKey);
      bridge.send("view.changed", {
        pageKey,
        percent: Math.round((engine?.getZoomValue() ?? 100) * 10) / 10,
        fit,
      });
    },
    [bridge],
  );
  const fitRef = useRef<BridgeFit | null>("page");
  const handleLoaded = useCallback(() => {
    const wanted = pageRef.current;
    const n = wanted ? (sheetRef.current?.pageNumberOf(wanted) ?? 0) : 0;
    if (n > 1) engineRef.current?.goToPage(n);
    pageRef.current = null;
    sendView(fitRef.current);
  }, [sendView]);
  const handlePageChanged = useCallback(() => sendView(fitRef.current), [sendView]);
  const handleZoomChanged = useCallback(
    (scale: number, mode: SurveyEngineZoomChange["fitMode"]) => {
      setEngineScale(scale);
      fitRef.current = fitOf(mode);
      sendView(fitRef.current);
    },
    [sendView],
  );
  const handleRendered = useCallback(
    (pageNumber: number) => {
      const key = sheetRef.current?.pageKeyAt(pageNumber);
      if (!key || painted.current.has(key)) return;
      painted.current.add(key);
      bridge.send("page.firstPaint", { pageKey: key });
    },
    [bridge],
  );

  // Always "edit": the web's read-only mode would also stop Nodes moving,
  // which native allows whoever owns the walkthrough. readOnly only takes the
  // mark tools away (activeTool), and native refuses a mark save it doesn't allow.
  const viewerMode = useMemo(
    () => ({
      mode: "edit" as ViewerMode,
      shareCreatedAt: null,
      shareExpiresAt: null,
      deviceFile: false,
      invite: false,
      editInvite: false,
    }),
    [],
  );
  const onSelectTool = useCallback(() => setTool("select"), []);

  if (!open) return <div data-phone-plan-state="waiting" className="phone-plan-empty" />;
  if (source?.failed) {
    return (
      <div data-phone-plan-state="failed" className="phone-plan-empty">
        {source.failed}
      </div>
    );
  }
  const zoom = engineScaleToWalkthruScale(engineScale);
  return (
    <ViewerActiveStateProvider value={{ walkthroughId, isActive: true }}>
      <ViewerHistoryProvider walkthroughId={walkthroughId}>
        <PageOrderDisplayProvider
          enabled={false}
          visibleKeys={visibleKeys}
          hiddenKeys={NO_HIDDEN}
          order={NO_ORDER}
          addedPages={addedPages}
        >
          <ViewerModeProvider value={viewerMode}>
            <SelectionModeProvider activeTool={activeTool} isActive onSelectTool={onSelectTool}>
              <LassoWhenAsked ask={lassoAsk} toolSet={toolSets} />
              <NodeSelectionToolbarProvider visibleTileLimit={8}>
                <div
                  ref={viewportRef}
                  data-testid="viewer-viewport"
                  // KAL-959: lifted over the keyboard while a box is typed in, when the plan can't scroll.
                  data-keyboard-room=""
                  data-phone-plan-state={sheet ? "open" : "opening"}
                  data-mobile-pdf-surface=""
                  data-interaction-mode={counting ? "counter" : activeTool === "pan" ? "Pan" : activeTool}
                  // The page in view: the measure scale prompt asks on it.
                  data-active-page-key={activePageKey ?? undefined}
                  onPointerDownCapture={onPointerDownCapture}
                  onPointerUpCapture={onPointerUpCapture}
                  onPointerCancelCapture={onPointerCancelCapture}
                  className="viewer-editorial viewer-surfaces phone-plan-viewport"
                  style={{ touchAction: "none" }}
                >
                  <EngineViewer
                    viewerId={`walkthru-phone-plan-${walkthroughId}`}
                    document={sheet}
                    pages={pageInfos}
                    tabActive
                    activeTool={activeTool}
                    pdfLinks={false}
                    textSelect={false}
                    selectionOwner={null}
                    engineRef={engineRef}
                    searchResultsByPage={{}}
                    activeSearchResultId={null}
                    onDocumentLoaded={handleLoaded}
                    onPageChanged={handlePageChanged}
                    onZoomChanged={handleZoomChanged}
                    onPageRendered={handleRendered}
                  />
                  {sheet ? (
                    <>
                      <PhonePinLayer
                        walkthroughId={walkthroughId}
                        pages={pinPages}
                        nodes={nodeRecords}
                        nodeTypes={nodeTypeRecords}
                        selectedNodeTypeId={nodeTypeId}
                        selectedNodeId={selectedNodeId}
                        activeTool={activeTool}
                        zoom={zoom}
                        bridge={bridge}
                      />
                      <StrokeLayer
                        viewportRef={viewportRef}
                        walkthroughId={walkthroughId}
                        floors={floors}
                        pageCount={pageCount}
                        activeTool={activeTool}
                        annotationsByPage={byPage}
                      />
                    </>
                  ) : null}
                </div>
              </NodeSelectionToolbarProvider>
            </SelectionModeProvider>
          </ViewerModeProvider>
        </PageOrderDisplayProvider>
      </ViewerHistoryProvider>
    </ViewerActiveStateProvider>
  );
}
