// The plan screen on Survey's page engine (KAL-953 step 2, Nightly flag
// "phone-plan-engine"): the floor's pages, pinch, pan, zoom, Nodes and marks
// run in a WebView on the app-bundled phone plan page (apps/web
// phone-plan.html), the same engine and layers the web viewer uses. Native
// keeps everything else (capture, recording, the Node sheet, Home, the
// offline store), and saves for the page over the bridge
// (phonePlanRouter.ts). When the page can't run here (no pack, another
// bridge version, no PDF on the phone and no signal, a lost page process)
// `onFallback` hands the screen back to the native PlanView.
import { useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref } from "react";
import { ActivityIndicator, Platform, View } from "react-native";
import { WebView } from "react-native-webview";
import {
  encodeBridgeMessage,
  type BridgeMark,
  type BridgeNode,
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
import { bridgeNodeOf, bridgeNodeTypeOf, floorMarks, mergeSavedMarks } from "./phonePlanData";
import { createCrashGate, routePhonePlanMessage } from "./phonePlanRouter";

/** The page says ready within this, or the native plan screen takes over. */
const READY_TIMEOUT_MS = 15_000;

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
  readOnly: boolean;
  darkPages: boolean;
  selectedNodeId: string | null;
  /** Glide to this page; a new key asks again. */
  jump: { pageIndex: number; key: number } | null;
  /** Bring this Node into view; a new key asks again. */
  focus: { nodeId: string; key: number } | null;
  /** Undo / Redo from native's own buttons; a new key asks again. */
  history: { direction: "undo" | "redo"; key: number } | null;
  onTapNode: (nodeId: string) => void;
  onPlaceNode: (point: { pageIndex: number; xPct: number; yPct: number; nodeTypeId: string | null }) => Promise<LocalNode>;
  onMoveNode: (nodeId: string, xPct: number, yPct: number) => Promise<LocalNode>;
  onDeleteNode: (nodeId: string) => Promise<void>;
  onMutateMarks: (mutation: WebToNativePayloads["marks.mutate"]) => Promise<
    { ok: true; mutationId: string; annotations: unknown[]; marks: PlanMark[] } | { ok: false; reason: string }
  >;
  onCurrentPage?: (pageIndex: number) => void;
  onHistoryState?: (state: { canUndo: boolean; canRedo: boolean }) => void;
  onHaptic?: (kind: WebToNativePayloads["haptic"]["kind"]) => void;
  onFallback: (reason: EngineFallbackReason, detail?: string) => void;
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
  const [bundle, setBundle] = useState<PhonePlanBundle | null>(null);
  const [source, setSource] = useState<Source | null>(null);
  const [ready, setReady] = useState(false);
  const [painted, setPainted] = useState(false);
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
  // Marks the page saved this visit, by id (null: deleted), over native's list.
  const saved = useRef(new Map<string, BridgeMark | null>());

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
    () => props.nodeTypes.map((type) => bridgeNodeTypeOf(type, props.iconUrls)),
    [props.iconUrls, props.nodeTypes],
  );
  const marks = useMemo(
    () => mergeSavedMarks(floorMarks(props.marks, walkthroughId, floorId, props.marksHidden), props.marksHidden ? new Map() : saved.current),
    [floorId, props.marks, props.marksHidden, walkthroughId],
  );

  // Open the floor once the page is ready and its file is known.
  const opened = useRef<string | null>(null);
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
      tool: current.readOnly ? "pan" : current.tool,
      nodeTypeId: current.nodeTypeId,
      pageKey: `${floorId}:${current.pageIndex}`,
      readOnly: current.readOnly,
      darkPages: current.darkPages,
      penOnly: current.penOnly,
    };
    post("walk.open", open);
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
    if (isOpen) post("tool.set", { tool: props.readOnly ? "pan" : props.tool, nodeTypeId: props.nodeTypeId, penOnly: props.penOnly });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.tool, props.nodeTypeId, props.penOnly, props.readOnly]);
  useEffect(() => {
    if (isOpen) post("nodes.select", { nodeId: props.selectedNodeId });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.selectedNodeId]);
  useEffect(() => {
    if (isOpen) post("look.set", { darkPages: props.darkPages });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.darkPages]);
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
    mutateMarks: async (mutation: WebToNativePayloads["marks.mutate"]) => {
      const result = await calls.current.onMutateMarks(mutation);
      if (!result.ok) throw new Error(result.reason);
      for (const mark of result.marks) {
        saved.current.set(mark.id, mark.deleted_at ? null : {
          id: mark.id,
          floorId: mark.floor_id,
          pageIndex: mark.page_index,
          kind: mark.kind ?? "pen",
          stroke: mark.stroke,
          revision: mark.version,
          updatedAt: mark.updated_at ?? "",
        });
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
    <View style={[styles.fill, { backgroundColor: colors.paperDeep }]}>
      {bundle ? (
        <WebView<object>
          key={reloadKey}
          ref={web}
          source={{ uri: bundle.entry }}
          originWhitelist={["file://*"]}
          // The page reads its own files and the floor's PDF under documents.
          allowFileAccess
          allowFileAccessFromFileURLs
          allowUniversalAccessFromFileURLs
          allowingReadAccessToURL={bundle.documents}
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
        <View pointerEvents="none" style={styles.cover}>
          <ActivityIndicator color={colors.inkMuted} />
        </View>
      ) : null}
    </View>
  );
}

// Plain style objects: nothing of React Native runs while this module loads.
const styles = {
  fill: { flex: 1 },
  cover: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, alignItems: "center", justifyContent: "center" },
} as const;
