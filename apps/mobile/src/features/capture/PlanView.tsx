import { createMarkupPointerGuard } from "./stylus-palm-guard";
import { Button } from "@/components/ui";
import { PlanMarks } from "./PlanMarks";
import { markPoint, makeStroke, type DrawTool, type MarkPoint, type PlanMark } from "./marks";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Image,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
  type PointerEvent,
} from "react-native";
import { GestureDetector, usePanGesture, usePinchGesture, useSimultaneousGestures, useTapGesture } from "react-native-gesture-handler";
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import type { LocalNode, LocalNodeType } from "@/storage/localDatabase";
import { planImageUri } from "@/lib/planImage";
import { fonts } from "@/theme";
import { makeStyles, useTheme } from "@/appearance";
import { DEFAULT_NODE_RING, nodeTypeColor } from "./CategoryChips";
import { boundPlan, dropSpot, fitPage, tagShift, zoomAt } from "./planGeometry";

const NODE = 22;

export function PlanView({
  marks = [], drawTool, onDraw, onUpload, uploading,
  floorId,
  pageIndex,
  nodes,
  nodeTypes,
  selectedNodeId,
  onTapPage,
  placingPins = false,
  revision = 0,
  onTapNode,
  onMoveNode,
  focus = null,
}: {
  marks?: PlanMark[];
  drawTool?: DrawTool;
  onDraw?: (points: MarkPoint[], width: number, height: number) => void;
  onUpload?: () => void;
  uploading?: boolean;
  floorId: string | null;
  pageIndex: number;
  nodes: readonly LocalNode[];
  nodeTypes: readonly LocalNodeType[];
  selectedNodeId: string | null;
  revision?: number;
  placingPins?: boolean;
  onTapPage: (xPct: number, yPct: number) => void;
  onTapNode: (node: LocalNode) => void;
  onMoveNode: (node: LocalNode, xPct: number, yPct: number) => void;
  /** A Node picked from the list: zoom in so it shows above the sheet. A new `key` asks again. */
  focus?: { nodeId: string; key: number } | null;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  const [uri, setUri] = useState<string | null>(null);
  // Which page the picture in `uri` is, so a jump to another page waits for its picture.
  const [uriPage, setUriPage] = useState<number | null>(null);
  const [aspect, setAspect] = useState<number | null>(null);
  const [loading, setLoading] = useState(Boolean(floorId));
  const [box, setBox] = useState({ width: 0, height: 0 });
  const transform = useSharedValue({ scale: 1, x: 0, y: 0 });
  const pinchStart = useSharedValue({ scale: 1, x: 0, y: 0, focalX: 0, focalY: 0 });
  const panStart = useSharedValue({ x: 0, y: 0 });
  const twoFingerStart = useSharedValue({ x: 0, y: 0 });
  const drawPath = useRef<MarkPoint[]>([]);
  const [pointerGuard] = useState(() => createMarkupPointerGuard());
  const [preview, setPreview] = useState<MarkPoint[]>([]);
  const pinching = useSharedValue(false);
  const penDrawing = useSharedValue(false);
  const [dragging, setDragging] = useState(false);
  const focusedKey = useRef<number | null>(null);
  const viewBeforeFocus = useRef<{ scale: number; x: number; y: number } | null>(null);

  useEffect(() => {
    let live = true;
    setDragging(false);
    setPreview([]);
    if (!floorId) return;
    setLoading(true);
    setUri(null);
    void planImageUri(floorId, pageIndex).then((next) => {
      if (!live) return;
      setUri(next);
      setUriPage(pageIndex);
      if (!next) {
        setLoading(false);
        return;
      }
      Image.getSize(
        next,
        (w, h) => {
          if (!live) return;
          setAspect(h > 0 ? w / h : 4 / 3);
          setLoading(false);
        },
        () => live && setLoading(false),
      );
    });
    return () => {
      live = false;
    };
  }, [floorId, pageIndex, revision]);

  const onLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    setBox({ width, height });
  };

  const page = uri && aspect && box.width > 0 ? fitPage(box, aspect, 12) : null;
  const focusNode = focus ? nodes.find((node) => node.id === focus.nodeId) ?? null : null;
  useEffect(() => {
    transform.value = { scale: 1, x: (box.width - (page?.width ?? 0)) / 2, y: (box.height - (page?.height ?? 0)) / 2 };
    focusedKey.current = null;
    viewBeforeFocus.current = null;
  }, [floorId, pageIndex, box.width, box.height, page?.width, page?.height, transform]);

  useEffect(() => {
    if (!focus) {
      if (viewBeforeFocus.current) transform.value = withTiming(viewBeforeFocus.current);
      viewBeforeFocus.current = null;
      focusedKey.current = null;
      return;
    }
    if (!focusNode || !page || loading || uriPage !== pageIndex || focusedKey.current === focus.key) return;
    focusedKey.current = focus.key;
    viewBeforeFocus.current ??= transform.value;
    const scale = Math.max(transform.value.scale, 2);
    transform.value = withTiming({
      scale,
      x: box.width / 2 - page.width * (focusNode.x / 100) * scale,
      y: box.height * 0.28 - page.height * (focusNode.y / 100) * scale,
    });
  }, [focus, focusNode, page, box, loading, uriPage, pageIndex, transform]);

  const pageSize = { width: page?.width ?? 0, height: page?.height ?? 0 };
  const centered = { x: (box.width - (page?.width ?? 0)) / 2, y: (box.height - (page?.height ?? 0)) / 2 };
  const animatedPage = useAnimatedStyle(() => ({
    transformOrigin: "top left",
    transform: [{ translateX: transform.value.x }, { translateY: transform.value.y }, { scale: transform.value.scale }],
  }));

  const cancelMarkupForNavigation = useCallback(() => {
    if (!pointerGuard.cancelForNavigation()) return;
    drawPath.current = [];
    setPreview([]);
  }, [pointerGuard]);

  const pinch = usePinchGesture({
    enabled: Boolean(page),
    cancelsTouchesInView: !drawTool,
    onActivate: (event) => {
      if (penDrawing.value) return;
      if (drawTool) scheduleOnRN(cancelMarkupForNavigation);
      pinching.value = true;
      pinchStart.value = { ...transform.value, focalX: event.focalX, focalY: event.focalY };
    },
    onUpdate: (event) => {
      if (!pinching.value || penDrawing.value) return;
      const start = pinchStart.value;
      const next = zoomAt(start, { x: start.focalX, y: start.focalY }, start.scale * event.scale);
      transform.value = boundPlan({
        ...next,
        x: next.x + event.focalX - start.focalX,
        y: next.y + event.focalY - start.focalY,
      }, pageSize, box);
    },
    onFinalize: () => { pinching.value = false; },
  });

  const pan = usePanGesture({
    enabled: Boolean(page) && !dragging && !drawTool,
    maxPointers: 1,
    minDistance: 8,
    onActivate: () => {
      panStart.value = transform.value;
    },
    onUpdate: (event) => {
      if (pinching.value || event.numberOfPointers !== 1) return;
      transform.value = boundPlan({
        scale: transform.value.scale,
        x: panStart.value.x + event.translationX,
        y: panStart.value.y + event.translationY,
      }, pageSize, box);
    },
  });

  const twoFingerPan = usePanGesture({
    enabled: Boolean(page),
    cancelsTouchesInView: !drawTool,
    minPointers: 2,
    maxPointers: 2,
    averageTouches: true,
    onActivate: (event) => {
      if (drawTool && !penDrawing.value) scheduleOnRN(cancelMarkupForNavigation);
      twoFingerStart.value = { x: event.translationX, y: event.translationY };
    },
    onUpdate: (event) => {
      const previous = twoFingerStart.value;
      twoFingerStart.value = { x: event.translationX, y: event.translationY };
      if (pinching.value || penDrawing.value || event.numberOfPointers !== 2) return;
      const current = transform.value;
      transform.value = boundPlan({
        ...current,
        x: current.x + event.translationX - previous.x,
        y: current.y + event.translationY - previous.y,
      }, pageSize, box);
    },
  });

  const doubleTap = useTapGesture({
    enabled: Boolean(page) && !dragging && !placingPins && !drawTool,
    numberOfTaps: 2,
    onActivate: (event) => {
      const current = transform.value;
      const next = current.scale > 1 ? { ...centered, scale: 1 } : zoomAt(current, event, 2);
      transform.value = withTiming(boundPlan(next, pageSize, box));
    },
  });
  useEffect(() => {
    pointerGuard.reset();
    penDrawing.set(false);
    drawPath.current = [];
    setPreview([]);
  }, [pointerGuard, penDrawing, floorId, pageIndex, drawTool, loading]);

  function pointOnPlan(event: PointerEvent, requireInside = false) {
    const { offsetX, offsetY } = event.nativeEvent;
    const current = transform.get();
    const x = (offsetX - current.x) / (pageSize.width * current.scale);
    const y = (offsetY - current.y) / (pageSize.height * current.scale);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
    if (requireInside && (x < 0 || y < 0 || x > 1 || y > 1)) return null;
    return markPoint(x, y);
  }

  function startMarkup(event: PointerEvent) {
    const contact = event.nativeEvent;
    if (contact.button > 0) return;
    const result = pointerGuard.down(contact);
    if (result === "ignore") return;
    if (contact.pointerType === "pen") penDrawing.set(true);
    const point = result === "cancel" ? null : pointOnPlan(event, true);
    drawPath.current = point ? [point] : [];
    setPreview([]);
  }

  function moveMarkup(event: PointerEvent) {
    const path = drawPath.current;
    if (!pointerGuard.owns(event.nativeEvent.pointerId) || !path.length || path.length >= 2000) return;
    const point = pointOnPlan(event);
    if (!point) return;
    if (drawTool === "pen" || drawTool === "eraser") {
      drawPath.current = [...path, point];
    } else {
      drawPath.current = [path[0]!, point];
    }
    if (drawTool !== "eraser") setPreview(drawPath.current);
  }

  function finishMarkup(event: PointerEvent, cancelled = false) {
    const { pointerId, pointerType } = event.nativeEvent;
    const result = pointerGuard.end(pointerId, cancelled);
    if (result === "ignore") return;
    if (pointerType === "pen") penDrawing.set(false);
    const path = drawPath.current;
    drawPath.current = [];
    setPreview([]);
    if (result === "commit" && path.length) {
      const scale = transform.get().scale;
      onDraw?.(path, pageSize.width * scale, pageSize.height * scale);
    }
  }

  const gestures = useSimultaneousGestures(pinch, pan, twoFingerPan, doubleTap);
  const strokes = marks.map((mark) => mark.stroke);
  if (drawTool && drawTool !== "eraser" && preview.length > 1) strokes.push(makeStroke(drawTool, preview));

  return (
    <View style={styles.canvas} onLayout={onLayout}>
      {!floorId ? (
        <Button label={uploading ? "Uploading…" : "Upload Floor Plan (PDF or Image)"} kind="primary"
          disabled={uploading || !onUpload} onPress={() => onUpload?.()} />
      ) : loading ? (
        <ActivityIndicator color={colors.inkMuted} />
      ) : !page ? (
        <Text style={styles.message}>
          {pageIndex > 0
            ? `No picture of page ${pageIndex + 1} on this device yet. Open the walkthrough on the web once, then come back with signal.`
            : "No plan picture on this device yet. Open this walkthrough once with signal to bring it down."}
        </Text>
      ) : (
        <GestureDetector gesture={gestures}>
          <View style={StyleSheet.absoluteFill} collapsable={false}>
            <Animated.View style={[styles.positionedPage, animatedPage]}>
              <Pressable
                disabled={Boolean(drawTool)}
                onPress={(event) => {
                  const { locationX, locationY } = event.nativeEvent;
                  onTapPage(
                    Math.min(Math.max(locationX / page.width, 0), 1),
                    Math.min(Math.max(locationY / page.height, 0), 1),
                  );
                }}
                style={[styles.page, { width: page.width, height: page.height }]}
              >
                <Image source={{ uri: uri! }} style={StyleSheet.absoluteFill} resizeMode="stretch" />
                <PlanMarks strokes={strokes} width={page.width} height={page.height} />
                <View pointerEvents={drawTool ? "none" : "box-none"} style={StyleSheet.absoluteFill}>
                {nodes.map((node) => (
                  <NodeMarker
                    key={node.id}
                    node={node}
                    page={page}
                    ring={nodeTypeColor(nodeTypes, node.node_type_id) ?? DEFAULT_NODE_RING}
                    selected={node.id === selectedNodeId}
                    zoom={transform}
                    onDragging={setDragging}
                    onTap={() => onTapNode(node)}
                    onMove={(xPct, yPct) => onMoveNode(node, xPct, yPct)}
                  />
                ))}
                </View>
              </Pressable>
            </Animated.View>
            {drawTool ? (
              <View
                collapsable={false}
                style={StyleSheet.absoluteFill}
                onPointerDown={startMarkup}
                onPointerMove={moveMarkup}
                onPointerUp={finishMarkup}
                onPointerCancel={(event) => finishMarkup(event, true)}
                onPointerLeave={(event) => finishMarkup(event, false)}
              />
            ) : null}
          </View>
        </GestureDetector>
      )}
    </View>
  );
}

/** Finger travel, in screen points, before a press on a node counts as a drag. */
const DRAG_SLOP = 6;

function NodeMarker({
  node,
  page,
  ring,
  selected,
  zoom,
  onDragging,
  onTap,
  onMove,
}: {
  node: LocalNode;
  page: { width: number; height: number };
  ring: string;
  selected: boolean;
  zoom: { value: { scale: number } };
  onDragging: (dragging: boolean) => void;
  onTap: () => void;
  onMove: (xPct: number, yPct: number) => void;
}) {
  const styles = useStyles();
  const [offset, setOffset] = useState<{ dx: number; dy: number } | null>(null);
  const [tagWidth, setTagWidth] = useState(0);
  const latest = useRef({ node, page, onTap, onMove, onDragging });
  latest.current = { node, page, onTap, onMove, onDragging };
  // After a drop, hold the node where the finger left it until the saved
  // spot comes back, so it does not flash at its old place in between.
  useEffect(() => {
    setOffset(null);
  }, [node.x, node.y]);
  const dragActive = useRef(false);
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (holdTimer.current) clearTimeout(holdTimer.current);
    if (dragActive.current) latest.current.onDragging(false);
  }, []);

  const responder = useMemo(() => {
    const toPage = (dx: number, dy: number) => {
      const scale = zoom.value.scale || 1;
      return { dx: dx / scale, dy: dy / scale };
    };
    const end = () => {
      setOffset(null);
      dragActive.current = false;
      latest.current.onDragging(false);
    };
    return PanResponder.create({
      // Claim the touch at once so the plan does not start to pan under it.
      onStartShouldSetPanResponder: () => true,
      onPanResponderGrant: () => {
        dragActive.current = true;
        latest.current.onDragging(true);
      },
      onPanResponderMove: (_event, gesture) => {
        if (Math.hypot(gesture.dx, gesture.dy) < DRAG_SLOP) return;
        setOffset(toPage(gesture.dx, gesture.dy));
      },
      onPanResponderRelease: (_event, gesture) => {
        const { node: current, page: size, onTap: tap, onMove: move } = latest.current;
        dragActive.current = false;
        latest.current.onDragging(false);
        if (Math.hypot(gesture.dx, gesture.dy) < DRAG_SLOP) {
          setOffset(null);
          tap();
          return;
        }
        if (holdTimer.current) clearTimeout(holdTimer.current);
        holdTimer.current = setTimeout(() => setOffset(null), 1500);
        const spot = dropSpot(current, size, gesture, zoom.value.scale);
        move(spot.xPct, spot.yPct);
      },
      onPanResponderTerminate: end,
      onPanResponderTerminationRequest: () => false,
    });
  }, [zoom]);

  const centre = (node.x / 100) * page.width + (offset?.dx ?? 0);
  const left = centre - 50;
  // A Node near the page's side keeps its whole name on the page (#888).
  const shift = tagShift(centre, tagWidth, page.width);
  const top = (node.y / 100) * page.height - NODE / 2 + (offset?.dy ?? 0);
  return (
    // The outer box only centres the tag under the dot; the grip is the dot
    // and its tag, so a pan that starts beside a node still pans the plan.
    <View pointerEvents="box-none" style={[styles.nodeWrap, { left, top }, (selected || offset) && styles.nodeOnTop]}>
      <View
        accessible
        accessibilityRole="button"
        accessibilityLabel={`Node ${node.title}`}
        accessibilityHint="Drag to move it."
        onAccessibilityTap={onTap}
        hitSlop={10}
        style={styles.nodeGrip}
        {...responder.panHandlers}
      >
        <View style={[styles.node, { borderColor: ring }, selected && styles.nodeSelected]} />
        <Text
          style={[styles.tag, selected && styles.tagSelected, shift !== 0 && { transform: [{ translateX: shift }] }]}
          numberOfLines={1}
          onLayout={(event) => setTagWidth(event.nativeEvent.layout.width)}
        >
          {node.title}
        </Text>
      </View>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  canvas: { flex: 1, backgroundColor: colors.paperDeep, alignItems: "center", justifyContent: "center", overflow: "hidden" },
  positionedPage: { position: "absolute", top: 0, left: 0 },
  page: { backgroundColor: colors.pageWhite },
  message: { maxWidth: 280, textAlign: "center", fontFamily: fonts.regular, fontSize: 14, lineHeight: 20, color: colors.inkMuted },
  nodeWrap: { position: "absolute", width: 100, alignItems: "center" },
  nodeGrip: { alignItems: "center" },
  // The chosen or held node draws over its neighbours.
  nodeOnTop: { zIndex: 2, elevation: 2 },
  node: {
    width: NODE,
    height: NODE,
    borderRadius: NODE / 2,
    borderWidth: 3,
    backgroundColor: "#ffffff",
  },
  nodeSelected: {
    borderWidth: 4,
    shadowColor: colors.accent,
    shadowOpacity: 0.9,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 0 },
    elevation: 4,
  },
  tag: {
    marginTop: 3,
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
  tagSelected: { backgroundColor: colors.accent, color: colors.onAccent },
}));
