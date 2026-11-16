import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
} from "react-native";
import type { LocalNode, LocalNodeType } from "@/storage/localDatabase";
import { planImageUri } from "@/lib/planImage";
import { fonts } from "@/theme";
import { makeStyles, useTheme } from "@/appearance";
import { nodeTypeColor } from "./CategoryChips";
import { fitPage } from "./planGeometry";

const NODE = 22;

/**
 * One page of the plan with the walkthrough's nodes on it. Pinch to zoom
 * (iOS). A tap on the page reports where it landed, as a share of the page's
 * width and height, so a node lands exactly under the finger.
 */
export function PlanView({
  floorId,
  pageIndex,
  nodes,
  nodeTypes,
  selectedNodeId,
  onTapPage,
  onTapNode,
}: {
  floorId: string | null;
  pageIndex: number;
  nodes: readonly LocalNode[];
  nodeTypes: readonly LocalNodeType[];
  selectedNodeId: string | null;
  onTapPage: (xPct: number, yPct: number) => void;
  onTapNode: (node: LocalNode) => void;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  const [uri, setUri] = useState<string | null>(null);
  const [aspect, setAspect] = useState<number | null>(null);
  const [loading, setLoading] = useState(Boolean(floorId));
  const [box, setBox] = useState({ width: 0, height: 0 });

  useEffect(() => {
    let live = true;
    if (!floorId) return;
    setLoading(true);
    setUri(null);
    void planImageUri(floorId, pageIndex).then((next) => {
      if (!live) return;
      setUri(next);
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
          style={StyleSheet.absoluteFill}
          contentContainerStyle={styles.zoomContent}
          maximumZoomScale={5}
          minimumZoomScale={1}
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
            {nodes.map((node) => {
              const selected = node.id === selectedNodeId;
              const ring = nodeTypeColor(nodeTypes, node.node_type_id) ?? colors.accent;
              return (
                <Pressable
                  key={node.id}
                  accessibilityRole="button"
                  accessibilityLabel={`Node ${node.title}`}
                  hitSlop={10}
                  onPress={() => onTapNode(node)}
                  style={[
                    styles.nodeWrap,
                    { left: (node.x / 100) * page.width - 50, top: (node.y / 100) * page.height - NODE / 2 },
                  ]}
                >
                  <View
                    style={[
                      styles.node,
                      { borderColor: ring },
                      selected && styles.nodeSelected,
                    ]}
                  />
                  <Text style={[styles.tag, selected && styles.tagSelected]} numberOfLines={1}>
                    {node.title}
                  </Text>
                </Pressable>
              );
            })}
          </Pressable>
        </ScrollView>
      )}
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  canvas: { flex: 1, backgroundColor: colors.paperDeep, alignItems: "center", justifyContent: "center", overflow: "hidden" },
  zoomContent: { flexGrow: 1, alignItems: "center", justifyContent: "center" },
  page: { backgroundColor: colors.pageWhite },
  message: { maxWidth: 280, textAlign: "center", fontFamily: fonts.regular, fontSize: 14, lineHeight: 20, color: colors.inkMuted },
  nodeWrap: { position: "absolute", width: 100, alignItems: "center" },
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
