import { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Image,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
  type ScrollViewInstance,
} from "react-native";
import type { LocalNode, LocalNodeType } from "@/storage/localDatabase";
import { planImageUri } from "@/lib/planImage";
import { fonts } from "@/theme";
import { makeStyles, useTheme } from "@/appearance";
import { DEFAULT_NODE_RING, nodeTypeColor } from "./CategoryChips";
import { dropSpot, fitPage, focusRect } from "./planGeometry";

const NODE = 22;

/**
 * One page of the plan with the walkthrough's nodes on it. Pinch to zoom
 * (iOS). A tap on the page reports where it landed, as a share of the page's
 * width and height, so a node lands exactly under the finger. A node is
 * dragged by pressing on it and moving; a press without a move opens it.
 */
export function PlanView({
  floorId,
  pageIndex,
  nodes,
  nodeTypes,
  selectedNodeId,
  onTapPage,
  onTapNode,
  onMoveNode,
  focus = null,
}: {
  floorId: string | null;
  pageIndex: number;
  nodes: readonly LocalNode[];
  nodeTypes: readonly LocalNodeType[];
  selectedNodeId: string | null;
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
  // The ScrollView's pinch zoom: a finger moving 10 points on screen moves
  // 10 / zoom points across the page.
  const zoom = useRef(1);
  const [dragging, setDragging] = useState(false);
  const scroller = useRef<ScrollViewInstance>(null);
  const focusedKey = useRef<number | null>(null);
  const scrollState = useRef({ x: 0, y: 0, maxY: 0 });
  // The view before a found Node was zoomed to, so closing its sheet puts the
  // plan back where the user left it instead of leaving it zoomed past the page.
  const viewBeforeFocus = useRef<{ zoom: number; x: number; y: number } | null>(null);

  useEffect(() => {
    let live = true;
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
  }, [floorId, pageIndex]);

  const onLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    setBox({ width, height });
  };

  const page = uri && aspect && box.width > 0 ? fitPage(box, aspect, 12) : null;
  const focusNode = focus ? nodes.find((node) => node.id === focus.nodeId) ?? null : null;
  // Room below the page while a found Node is in focus, so one near the
  // bottom edge can still scroll up clear of the sheet.
  const focusInset = focus && page ? Math.round(box.height * 0.45) : 0;

  useEffect(() => {
    if (!focus || !focusNode || !page || loading || uriPage !== pageIndex || focusedKey.current === focus.key) return;
    focusedKey.current = focus.key;
    if (!viewBeforeFocus.current) viewBeforeFocus.current = { zoom: zoom.current, ...scrollState.current };
    const rect = focusRect({ x: focusNode.x, y: focusNode.y }, page, box, Math.max(zoom.current, 2));
    // zoomToRect is iOS only; elsewhere the plan stays as it is.
    if (Platform.OS === "ios") scroller.current?.scrollResponderZoomTo({ ...rect, animated: true });
  }, [focus, focusNode, page, box, loading, uriPage, pageIndex]);

  // When the sheet closes the room below goes; bring the plan back inside its edges.
  const hadInset = useRef(false);
  useEffect(() => {
    if (focusInset > 0) {
      hadInset.current = true;
      return;
    }
    if (!hadInset.current) return;
    hadInset.current = false;
    const before = viewBeforeFocus.current;
    viewBeforeFocus.current = null;
    if (before && Platform.OS === "ios" && box.width > 0) {
      // zoomToRect takes unzoomed content points; offsets are zoomed ones.
      const scale = Math.max(before.zoom, 1);
      scroller.current?.scrollResponderZoomTo({
        x: before.x / scale,
        y: before.y / scale,
        width: box.width / scale,
        height: box.height / scale,
        animated: true,
      });
      return;
    }
    const { x, y, maxY } = scrollState.current;
    if (y > maxY) scroller.current?.scrollTo({ x, y: maxY, animated: true });
  }, [focusInset, box]);

  return (
    <View style={styles.canvas} onLayout={onLayout}>
      {!floorId ? (
        <Text style={styles.message}>This walkthrough has no plan yet. Add one on the web, then pull down on the list.</Text>
      ) : loading ? (
        <ActivityIndicator color={colors.inkMuted} />
      ) : !page ? (
        <Text style={styles.message}>
          {pageIndex > 0
            ? `No picture of page ${pageIndex + 1} on this phone yet. Open the walkthrough on the web once, then come back with signal.`
            : "No plan picture on this phone yet. Open this walkthrough once with signal to bring it down."}
        </Text>
      ) : (
        <ScrollView
          ref={scroller}
          style={StyleSheet.absoluteFill}
          contentInset={{ bottom: focusInset }}
          contentContainerStyle={styles.zoomContent}
          maximumZoomScale={5}
          minimumZoomScale={1}
          scrollEnabled={!dragging}
          pinchGestureEnabled={!dragging}
          scrollEventThrottle={16}
          onScroll={(event) => {
            const { zoomScale, contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
            zoom.current = zoomScale || 1;
            scrollState.current = {
              x: contentOffset.x,
              y: contentOffset.y,
              maxY: Math.max(contentSize.height - layoutMeasurement.height, 0),
            };
          }}
          bouncesZoom
          centerContent
          showsHorizontalScrollIndicator={false}
          showsVerticalScrollIndicator={false}
        >
          <Pressable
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
            {nodes.map((node) => (
              <NodeMarker
                key={node.id}
                node={node}
                page={page}
                ring={nodeTypeColor(nodeTypes, node.node_type_id) ?? DEFAULT_NODE_RING}
                selected={node.id === selectedNodeId}
                zoom={zoom}
                onDragging={setDragging}
                onTap={() => onTapNode(node)}
                onMove={(xPct, yPct) => onMoveNode(node, xPct, yPct)}
              />
            ))}
          </Pressable>
        </ScrollView>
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
  zoom: { current: number };
  onDragging: (dragging: boolean) => void;
  onTap: () => void;
  onMove: (xPct: number, yPct: number) => void;
}) {
  const styles = useStyles();
  const [offset, setOffset] = useState<{ dx: number; dy: number } | null>(null);
  const latest = useRef({ node, page, onTap, onMove, onDragging });
  latest.current = { node, page, onTap, onMove, onDragging };
  // After a drop, hold the node where the finger left it until the saved
  // spot comes back, so it does not flash at its old place in between.
  useEffect(() => {
    setOffset(null);
  }, [node.x, node.y]);
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (holdTimer.current) clearTimeout(holdTimer.current);
  }, []);

  const responder = useMemo(() => {
    const toPage = (dx: number, dy: number) => {
      const scale = zoom.current || 1;
      return { dx: dx / scale, dy: dy / scale };
    };
    const end = () => {
      setOffset(null);
      latest.current.onDragging(false);
    };
    return PanResponder.create({
      // Claim the touch at once so the plan does not start to pan under it.
      onStartShouldSetPanResponder: () => true,
      onPanResponderGrant: () => latest.current.onDragging(true),
      onPanResponderMove: (_event, gesture) => {
        if (Math.hypot(gesture.dx, gesture.dy) < DRAG_SLOP) return;
        setOffset(toPage(gesture.dx, gesture.dy));
      },
      onPanResponderRelease: (_event, gesture) => {
        const { node: current, page: size, onTap: tap, onMove: move } = latest.current;
        latest.current.onDragging(false);
        if (Math.hypot(gesture.dx, gesture.dy) < DRAG_SLOP) {
          setOffset(null);
          tap();
          return;
        }
        if (holdTimer.current) clearTimeout(holdTimer.current);
        holdTimer.current = setTimeout(() => setOffset(null), 1500);
        const spot = dropSpot(current, size, gesture, zoom.current);
        move(spot.xPct, spot.yPct);
      },
      onPanResponderTerminate: end,
      onPanResponderTerminationRequest: () => false,
    });
  }, [zoom]);

  const left = (node.x / 100) * page.width - 50 + (offset?.dx ?? 0);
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
        <Text style={[styles.tag, selected && styles.tagSelected]} numberOfLines={1}>
          {node.title}
        </Text>
      </View>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  canvas: { flex: 1, backgroundColor: colors.paperDeep, alignItems: "center", justifyContent: "center", overflow: "hidden" },
  zoomContent: { flexGrow: 1, alignItems: "center", justifyContent: "center" },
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
