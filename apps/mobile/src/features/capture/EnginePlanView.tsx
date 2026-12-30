// The plan screen on Survey's page engine (KAL-953 step 2, Nightly flag
// "phone-plan-engine"): the floor's pages, pinch, pan, zoom, Nodes and marks
// run in a WebView on the app-bundled phone plan page (apps/web
// phone-plan.html), the same engine and layers the web viewer uses. Native
// keeps everything else (capture, recording, the Node sheet, Home, the
// offline store), and saves for the page over the bridge
// (phonePlanRouter.ts). When the page can't run here (no pack, another
// bridge version, no PDF on the phone and no signal, a lost page process)
// `onFallback` hands the screen back to the native PlanView.
import { useEffect, useImperativeHandle, useMemo, useRef, useState, type ComponentRef, type ReactNode, type Ref } from "react";
import { ActivityIndicator, Keyboard, Platform, View, type KeyboardEvent } from "react-native";
import { WebView } from "react-native-webview";
import {
  bridgeToolFor,
  encodeBridgeMessage,
  type BridgeNode,
  type BridgeStyles,
  type BridgeThinLines,
  type BridgeTool,
  type NativeToWebPayloads,
  type NativeToWebType,
  type WalkOpenPayload,
  type WebToNativePayloads,
} from "@walkthrough/shared";
import { useTheme } from "@/appearance";
import type { PhonePlanBundle } from "@/lib/phonePlanBundle";
import type { planSource } from "@/lib/planSource";
import { enginePages } from "@/lib/enginePages";
import { mobileReleaseChannel } from "@/lib/releaseChannel";
import type { PlanSheet } from "@/lib/planLayout";
import type { LocalNode, LocalNodeType } from "@/storage/localDatabase";
import type { PlanMark } from "./marks";
import type { PlanZoomControls } from "./PlanView";
import { bridgeMarkOf, bridgeNodeOf, bridgeNodeTypeOf, floorMarks, mergeSavedMarks, type SavedMark } from "./phonePlanData";
import { createCrashGate, routePhonePlanMessage } from "./phonePlanRouter";

/** The page says ready within this, or the native plan screen takes over. */
const READY_TIMEOUT_MS = 15_000;
/** Once the floor is sent, the page paints within this, or the native plan screen takes over. */
export const PAINT_TIMEOUT_MS = 15_000;

/** A finished mark native built for the page to save as its own (Counter's number); each new key is sent once. */
export type EngineMarkAdd = { key: number; floorId: string; pageIndex: number; kind: "pen" | "highlighter"; stroke: unknown };
/** How many of the newest adds the screen keeps for the view (each is sent once, by key). */
export const ENGINE_ADDS_KEPT = 20;

export type EngineFallbackReason = "no-pack" | "bridge-version" | "no-source" | "too-large" | "crashed" | "timeout";

export type EnginePlanViewProps = {
  userId: string;
  walkthroughId: string;
  floorId: string;
  assetId: string;
  /** The floor is a photo (null while not known: wait). */
  photo: boolean | null;
  /** The floor's pages in order (planLayout.ts displayPages). */
  sheets: readonly PlanSheet[];
  /** The page in use, opened first. */
  pageIndex: number;
  nodes: readonly LocalNode[];
  nodeTypes: readonly LocalNodeType[];
  iconUrls: Readonly<Record<string, string>>;
  /** Every mark of the walkthrough native has read (usePlanMarks `all`). */
  marks: readonly PlanMark[];
  marksHidden: boolean;
  tool: BridgeTool;
  nodeTypeId: string | null;
  penOnly: boolean;
  /** Marks are view only (not the walkthrough's owner, or archived); Nodes still place and move. */
  readOnly: boolean;
  darkPages: boolean;
  /** The View card's Thin PDF lines and Paper (a web paper id, bridgePaperOf). */
  thinLines: BridgeThinLines;
  paper: string;
  /** KAL-962: points the pinned tools bar covers at the plan's foot (BridgeLook.footInset). */
  footInset?: number;
  /** Native's palette and eraser (bridgeStylesOf). */
  styles: BridgeStyles;
  selectedNodeId: string | null;
  /** Glide to this page; a new key asks again. */
  jump: { pageIndex: number; key: number } | null;
  /** Bring this Node into view; a new key asks again. */
  focus: { nodeId: string; key: number } | null;
  /** Undo / Redo from native's own buttons; a new key asks again. */
  history: { direction: "undo" | "redo"; key: number } | null;
  /** Pick this mark and bring it into view (native's Annotations list); a new key asks again. */
  focusMark?: { annotationId: string; key: number } | null;
  /** Measure's Page scale: ask for the known distance on the page in view; a new key asks again. */
  measureScale?: { key: number } | null;
  /** The picked mark's new look from native's strip, saved by the page; a new key asks again. */
  restyle?: { annotationId: string; stroke: unknown; key: number } | null;
  /** Marks native built (Counter's numbers) for the page to save as its own; each new key is sent once. */
  adds?: readonly EngineMarkAdd[];
  /** More's "Select multiple marks": the page's Select with its lasso; a new key asks again. */
  selectMultiple?: { key: number } | null;
  onTapNode: (nodeId: string) => void;
  onPlaceNode: (point: { pageIndex: number; xPct: number; yPct: number; nodeTypeId: string | null }) => Promise<LocalNode>;
  onMoveNode: (nodeId: string, xPct: number, yPct: number) => Promise<LocalNode>;
  /** False when the person kept the Node at the question. */
  onDeleteNode: (nodeId: string) => Promise<boolean>;
  /** Bring back a Node the page's eraser deleted (Undo). */
  onRestoreNode?: (nodeId: string) => Promise<LocalNode>;
  /** A mark's Comment: native's comments sheet. */
  onCommentMark?: (target: { annotationId: string; floorId?: string; pageIndex?: number }) => void;
  /** The marks picked on the page. */
  onMarksSelected?: (annotationIds: string[]) => void;
  /** A tap on a page while Counter is the tool (page.tap, checked). */
  onCountTap?: (tap: { floorId: string; pageIndex: number; xPct: number; yPct: number; widthPx: number; heightPx: number }) => void;
  onMutateMarks: (mutation: WebToNativePayloads["marks.mutate"]) => Promise<
    { ok: true; mutationId: string; annotations: unknown[]; marks: PlanMark[] } | { ok: false; reason: string }
  >;
  onCurrentPage?: (pageIndex: number) => void;
  onHistoryState?: (state: { canUndo: boolean; canRedo: boolean }) => void;
  onHaptic?: (kind: WebToNativePayloads["haptic"]["kind"]) => void;
  onFallback: (reason: EngineFallbackReason, detail?: string) => void;
  /** The plan as the phone already has it (its page pictures, Nodes and marks), shown until the page has drawn. */
  standIn?: ReactNode;
  /** The View card's zoom and fit, answered by the engine. */
  zoomControls?: Ref<PlanZoomControls | null>;
};

type Source = Awaited<ReturnType<typeof planSource>>;

function receiveScript(raw: string) {
  return `window.__walkthruPhonePlan&&window.__walkthruPhonePlan.receive(${JSON.stringify(raw)});true;`;
}

export function EnginePlanView(props: EnginePlanViewProps) {
  const { colors } = useTheme();
  const web = useRef<WebView<object>>(null);
  const frame = useRef<ComponentRef<typeof View>>(null);
  // Points the keyboard covers at the plan's foot (BridgeLook.keyboardInset),
  // so a text box typed low on the page lifts above it.
  const [keyboardInset, setKeyboardInset] = useState(0);
  const [bundle, setBundle] = useState<PhonePlanBundle | null>(null);
  const [source, setSource] = useState<Source | null>(null);
  const [ready, setReady] = useState(false);
  const [painted, setPainted] = useState(false);
  // Counts each walk.open sent; the first-paint limit runs from each.
  const [openCount, setOpenCount] = useState(0);
  const [pageIcons, setPageIcons] = useState<Readonly<Record<string, string>>>({});
  const [crashGate] = useState(() => createCrashGate());
  const [reloadKey, setReloadKey] = useState(0);
  const calls = useRef(props);
  calls.current = props;
  const fellBack = useRef(false);
  const fallBack = (reason: EngineFallbackReason, detail?: string) => {
    if (fellBack.current) return;
    fellBack.current = true;
    calls.current.onFallback(reason, detail);
  };
  // Marks the page saved this visit, by id, over native's list until it
  // reads them back (CaptureScreen reloads it after each save).
  const saved = useRef(new Map<string, SavedMark>());

  const { userId, walkthroughId, floorId, assetId, photo } = props;

  // The View card asks the engine through the same handle PlanView gives it.
  const view = useRef<{ percent: number; fit: "page" | "width" | null }>({ percent: 100, fit: "page" });
  useImperativeHandle(props.zoomControls, () => ({
    percent: () => Math.round(view.current.percent),
    fit: () => view.current.fit,
    apply: (target) => {
      if (typeof target === "number") {
        post("view.zoom", { percent: target });
        view.current = { percent: target, fit: null };
      } else {
        const fit = target === "width" ? "width" : "page";
        post("view.fit", { fit });
        view.current = { ...view.current, fit };
      }
    },
  }));

  useEffect(() => {
    let live = true;
    // Loaded only when the engine's plan screen is used, with expo-file-system.
    void import("@/lib/phonePlanBundle").then(({ phonePlanBundle }) => phonePlanBundle()).then((found) => {
      if (!live) return;
      if (found) setBundle(found);
      else fallBack("no-pack");
    });
    return () => {
      live = false;
    };
    // fallBack reads refs only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (photo === null) return;
    let live = true;
    setSource(null);
    saved.current = new Map();
    void import("@/lib/planSource").then(({ planSource }) => planSource({ userId, walkthroughId, floorId, assetId, photo })).then((found) => {
      if (!live) return;
      if (found.kind === "none") fallBack(found.reason === "too-large" ? "too-large" : "no-source", found.reason);
      else setSource(found);
    });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, walkthroughId, floorId, assetId, photo]);

  // A floor whose kind (PDF or photo) never becomes known has nothing to open.
  useEffect(() => {
    if (photo !== null) return;
    const timer = setTimeout(() => fallBack("no-source", "This floor's plan isn't on the phone yet."), READY_TIMEOUT_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [photo]);

  // The page says ready in time, or native takes the screen back.
  useEffect(() => {
    if (!bundle || ready) return;
    const timer = setTimeout(() => fallBack("timeout"), READY_TIMEOUT_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bundle, ready, reloadKey]);

  // Once the floor is sent, the page paints in time (a PDF streamed on a weak
  // signal, a pdf.js that never starts), or native takes the screen back.
  useEffect(() => {
    if (!openCount || painted) return;
    const timer = setTimeout(() => fallBack("timeout", "The plan didn't draw in time."), PAINT_TIMEOUT_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openCount, painted]);

  // Category icons the page may load (copies under its root).
  const iconKey = JSON.stringify(props.iconUrls);
  useEffect(() => {
    if (!bundle) return;
    let live = true;
    void import("@/lib/phonePlanIcons")
      .then(({ iconsForPage }) => iconsForPage(JSON.parse(iconKey) as Record<string, string>, bundle.root))
      .then((icons) => {
        if (live) setPageIcons((was) => (JSON.stringify(was) === JSON.stringify(icons) ? was : icons));
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [bundle, iconKey]);

  const post = <T extends NativeToWebType>(type: T, payload: NativeToWebPayloads[T]) => {
    web.current?.injectJavaScript(receiveScript(encodeBridgeMessage(type, payload)));
  };

  const pages = useMemo(
    () => (photo === null ? [] : enginePages(floorId, props.sheets, photo)),
    [floorId, photo, props.sheets],
  );
  const nodes = useMemo(
    () => props.nodes.filter((node) => !node.deleted_at && (!node.floor_id || node.floor_id === floorId)).map((node) => bridgeNodeOf(node, floorId)),
    [floorId, props.nodes],
  );
  const nodeTypes = useMemo(
    () => props.nodeTypes.map((type) => bridgeNodeTypeOf(type, pageIcons)),
    [pageIcons, props.nodeTypes],
  );
  const marks = useMemo(
    () => mergeSavedMarks(floorMarks(props.marks, walkthroughId, floorId, props.marksHidden), props.marksHidden ? new Map() : saved.current),
    [floorId, props.marks, props.marksHidden, walkthroughId],
  );

  // Open the floor once the page is ready and its file is known.
  const opened = useRef<string | null>(null);
  const sentAdd = useRef(0);
  useEffect(() => {
    if (!ready || !source || source.kind === "none" || !pages.length) return;
    const identity = `${reloadKey}|${floorId}|${assetId}|${source.url}|${pages.map((p) => `${p.key}@${p.turn ?? 0}`).join(",")}`;
    if (opened.current === identity) return;
    opened.current = identity;
    const current = calls.current;
    const open: WalkOpenPayload = {
      walkthroughId,
      floorId,
      pages,
      source: source.kind === "pdf" ? { pdfUrl: source.url, assetId } : { imageUrl: source.url, assetId },
      nodes,
      nodeTypes,
      marks,
      tool: bridgeToolFor(current.tool, current.readOnly),
      nodeTypeId: current.nodeTypeId,
      pageKey: `${floorId}:${current.pageIndex}`,
      readOnly: current.readOnly,
      darkPages: current.darkPages,
      penOnly: current.penOnly,
      thinLines: current.thinLines,
      paper: current.paper,
      footInset: current.footInset,
      styles: current.styles,
    };
    post("walk.open", open);
    // Adds made for an earlier opening were sent then (or belong to it).
    sentAdd.current = Math.max(sentAdd.current, props.adds?.at(-1)?.key ?? 0);
    setOpenCount((count) => count + 1);
    // The rest follow from here as they change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, source, pages, floorId, assetId, walkthroughId, reloadKey]);

  const isOpen = ready && opened.current !== null;
  useEffect(() => {
    if (isOpen) post("nodes.set", { floorId, nodes });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nodes]);
  useEffect(() => {
    if (isOpen) post("nodeTypes.set", { nodeTypes });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nodeTypes]);
  useEffect(() => {
    if (isOpen) post("marks.set", { floorId, marks });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [marks]);
  useEffect(() => {
    if (isOpen) post("tool.set", { tool: bridgeToolFor(props.tool, props.readOnly), nodeTypeId: props.nodeTypeId, penOnly: props.penOnly });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.tool, props.nodeTypeId, props.penOnly, props.readOnly]);
  useEffect(() => {
    if (isOpen) post("nodes.select", { nodeId: props.selectedNodeId });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.selectedNodeId]);
  useEffect(() => {
    const shown = (event: KeyboardEvent) => {
      const keyboardTop = event.endCoordinates.screenY;
      const view = frame.current as unknown as {
        measureInWindow?: (done: (x: number, y: number, width: number, height: number) => void) => void;
      } | null;
      view?.measureInWindow?.((_x, y, _width, height) => {
        setKeyboardInset(Math.max(0, Math.round(y + height - keyboardTop)));
      });
    };
    const hidden = () => setKeyboardInset(0);
    const ios = Platform.OS === "ios";
    const subscriptions = [
      Keyboard.addListener(ios ? "keyboardWillShow" : "keyboardDidShow", shown),
      Keyboard.addListener(ios ? "keyboardWillChangeFrame" : "keyboardDidChangeFrame", shown),
      Keyboard.addListener(ios ? "keyboardWillHide" : "keyboardDidHide", hidden),
    ];
    return () => subscriptions.forEach((subscription) => subscription.remove());
  }, []);
  const sentKeyboardInset = useRef(0);
  useEffect(() => {
    // Only a change is sent: the page starts with no keyboard.
    if (!isOpen || keyboardInset === sentKeyboardInset.current) return;
    sentKeyboardInset.current = keyboardInset;
    const current = calls.current;
    post("look.set", {
      darkPages: current.darkPages,
      thinLines: current.thinLines,
      paper: current.paper,
      footInset: current.footInset,
      keyboardInset,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keyboardInset]);
  useEffect(() => {
    if (isOpen) post("look.set", { darkPages: props.darkPages, thinLines: props.thinLines, paper: props.paper, footInset: props.footInset });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.darkPages, props.thinLines, props.paper, props.footInset]);
  const stylesKey = JSON.stringify(props.styles);
  useEffect(() => {
    if (isOpen) post("style.set", calls.current.styles);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stylesKey]);
  useEffect(() => {
    if (isOpen && props.focusMark) post("view.focusMark", { annotationId: props.focusMark.annotationId });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.focusMark?.key]);
  useEffect(() => {
    if (isOpen && props.restyle) post("marks.restyle", { annotationId: props.restyle.annotationId, stroke: props.restyle.stroke });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.restyle?.key]);
  const lastAddKey = props.adds?.at(-1)?.key ?? 0;
  useEffect(() => {
    if (!isOpen) return;
    for (const add of props.adds ?? []) {
      if (add.key <= sentAdd.current) continue;
      sentAdd.current = add.key;
      post("marks.add", { floorId: add.floorId, pageIndex: add.pageIndex, kind: add.kind, stroke: add.stroke });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lastAddKey, isOpen]);
  useEffect(() => {
    if (isOpen && props.selectMultiple) post("select.multiple", {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.selectMultiple?.key]);
  useEffect(() => {
    if (isOpen && props.measureScale) post("measure.setScale", {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.measureScale?.key]);
  useEffect(() => {
    if (isOpen && props.jump) post("view.page", { pageKey: `${floorId}:${props.jump.pageIndex}` });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.jump?.key]);
  useEffect(() => {
    if (isOpen && props.focus) post("view.focusNode", { nodeId: props.focus.nodeId });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.focus?.key]);
  useEffect(() => {
    if (isOpen && props.history) post(props.history.direction === "undo" ? "history.undo" : "history.redo", {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.history?.key]);

  const handlers = {
    ready: (_payload: WebToNativePayloads["ready"], supported: boolean) => {
      if (!supported) {
        fallBack("bridge-version");
        return;
      }
      setReady(true);
    },
    firstPaint: () => setPainted(true),
    opened: () => setPainted((was) => was),
    view: ({ pageKey, percent, fit }: WebToNativePayloads["view.changed"]) => {
      if (Number.isFinite(percent) && percent > 0) view.current = { percent, fit };
      const index = pageKey ? Number(pageKey.slice(pageKey.lastIndexOf(":") + 1)) : NaN;
      if (Number.isSafeInteger(index)) calls.current.onCurrentPage?.(index);
      setPainted(true);
    },
    tapNode: (nodeId: string) => calls.current.onTapNode(nodeId),
    placeNode: async (point: { floorId: string; pageIndex: number; xPct: number; yPct: number; nodeTypeId: string | null }): Promise<BridgeNode> => {
      if (point.floorId !== calls.current.floorId) throw new Error("This page isn't open.");
      const node = await calls.current.onPlaceNode(point);
      return bridgeNodeOf(node, point.floorId);
    },
    moveNode: async (move: { nodeId: string; xPct: number; yPct: number }): Promise<BridgeNode> => {
      const node = await calls.current.onMoveNode(move.nodeId, move.xPct, move.yPct);
      return bridgeNodeOf(node, calls.current.floorId);
    },
    deleteNode: (nodeId: string) => calls.current.onDeleteNode(nodeId),
    restoreNode: async (nodeId: string): Promise<BridgeNode> => {
      const restore = calls.current.onRestoreNode;
      if (!restore) throw new Error("Undo for a deleted Node isn't on the phone yet.");
      return bridgeNodeOf(await restore(nodeId), calls.current.floorId);
    },
    comment: (target: { annotationId: string; floorId?: string; pageIndex?: number }) => calls.current.onCommentMark?.(target),
    marksSelected: (annotationIds: string[]) => calls.current.onMarksSelected?.(annotationIds),
    pageTap: (tap: { floorId: string; pageIndex: number; xPct: number; yPct: number; widthPx: number; heightPx: number }) => {
      if (tap.floorId === calls.current.floorId) calls.current.onCountTap?.(tap);
    },
    mutateMarks: async (mutation: WebToNativePayloads["marks.mutate"]) => {
      const result = await calls.current.onMutateMarks(mutation);
      if (!result.ok) throw new Error(result.reason);
      for (const mark of result.marks) {
        saved.current.set(mark.id, { mark: mark.deleted_at ? null : bridgeMarkOf(mark), revision: mark.version });
      }
      return { mutationId: result.mutationId, annotations: result.annotations };
    },
    history: (state: WebToNativePayloads["history.state"]) => calls.current.onHistoryState?.(state),
    haptic: (kind: WebToNativePayloads["haptic"]["kind"]) => calls.current.onHaptic?.(kind),
    error: ({ fatal, message }: WebToNativePayloads["error"]) => {
      if (fatal) fallBack("no-source", message);
    },
  };

  const lostProcess = () => {
    setReady(false);
    setPainted(false);
    opened.current = null;
    if (crashGate.crashed()) {
      fallBack("crashed");
      return;
    }
    // The page reloads and opens the floor again.
    setReloadKey((key) => key + 1);
  };

  const channel = mobileReleaseChannel();
  return (
    <View ref={frame} style={[styles.fill, { backgroundColor: colors.paperDeep }]}>
      {bundle ? (
        <WebView<object>
          key={reloadKey}
          ref={web}
          source={{ uri: bundle.entry }}
          originWhitelist={["file://*"]}
          // The page reads its own files and the floor's PDF, all under its
          // root (iOS reads nothing else). File pages may read files (pdf.js's
          // worker source, the PDF), but no file page may reach other
          // origins as if it were theirs; the page's CSP limits the rest.
          allowFileAccess
          allowFileAccessFromFileURLs
          allowingReadAccessToURL={bundle.root}
          setSupportMultipleWindows={false}
          // Navigation never leaves the page.
          onShouldStartLoadWithRequest={(request) => request.url.startsWith(bundle.folder)}
          injectedJavaScriptBeforeContentLoaded={`window.__WALKTHRU_RELEASE_CHANNEL__=${JSON.stringify(channel)};true;`}
          onMessage={({ nativeEvent }) => {
            // Only the bundled page speaks for the plan.
            if (!nativeEvent.url?.startsWith(bundle.folder)) return;
            void routePhonePlanMessage(nativeEvent.data, handlers).then((reply) => {
              if (reply) web.current?.injectJavaScript(receiveScript(reply));
            });
          }}
          onContentProcessDidTerminate={lostProcess}
          onRenderProcessGone={lostProcess}
          scrollEnabled={false}
          bounces={false}
          overScrollMode="never"
          setBuiltInZoomControls={false}
          textZoom={100}
          javaScriptEnabled
          // The web's text tools focus their box from script after the tap
          // lands (a save, a layout pass); iOS would keep the keyboard down.
          keyboardDisplayRequiresUserAction={false}
          // The engine's own pinch; the WebView's page zoom stays off.
          scalesPageToFit={false}
          automaticallyAdjustContentInsets={false}
          contentInsetAdjustmentBehavior="never"
          style={{ flex: 1, backgroundColor: "transparent" }}
          containerStyle={{ flex: 1 }}
          {...(Platform.OS === "android" ? { androidLayerType: "hardware" as const } : {})}
        />
      ) : null}
      {!painted ? (
        <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
          style={props.standIn ? styles.standIn : styles.cover}>
          {props.standIn ?? <ActivityIndicator color={colors.inkMuted} />}
        </View>
      ) : null}
    </View>
  );
}

// Plain style objects: nothing of React Native runs while this module loads.
const styles = {
  fill: { flex: 1 },
  standIn: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
  cover: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, alignItems: "center", justifyContent: "center" },
} as const;
