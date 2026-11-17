import { useEffect, useState } from "react";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import type { LocalNode, LocalNodeType } from "@/storage/localDatabase";
import { planImageUri } from "@/lib/planImage";
import { fonts } from "@/theme";
import { makeStyles, useTheme } from "@/appearance";
import { DEFAULT_NODE_RING, nodeTypeColor } from "./CategoryChips";

const DOT = 7;

/**
 * One page in the Pages sheet: the page's picture edge to edge, in its own
 * shape, with its Nodes as dots, then its number and Node count. The page on
 * screen takes the selected fill.
 */
export function PageCard({
  floorId,
  pageIndex,
  width,
  nodes,
  nodeTypes,
  current,
  onPress,
}: {
  floorId: string;
  pageIndex: number;
  width: number;
  nodes: readonly LocalNode[];
  nodeTypes: readonly LocalNodeType[];
  current: boolean;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  const [uri, setUri] = useState<string | null>(null);
  const [aspect, setAspect] = useState(4 / 3);

  useEffect(() => {
    let live = true;
    void planImageUri(floorId, pageIndex).then((next) => {
      if (!live || !next) return;
      setUri(next);
      Image.getSize(next, (w, h) => live && h > 0 && setAspect(w / h), () => {});
    });
    return () => {
      live = false;
    };
  }, [floorId, pageIndex]);

  const pictureWidth = width - 12;
  const pictureHeight = Math.round(Math.min(pictureWidth / aspect, pictureWidth * 1.4));
  const count = nodes.length;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: current }}
      accessibilityLabel={`Page ${pageIndex + 1}, ${count} node${count === 1 ? "" : "s"}`}
      onPress={onPress}
      style={({ pressed }) => [styles.card, { width }, current && styles.current, pressed && styles.pressed]}
    >
      <View style={[styles.picture, { width: pictureWidth, height: pictureHeight }, !uri && styles.empty]}>
        {uri ? (
          <Image source={{ uri }} style={StyleSheet.absoluteFill} resizeMode="stretch" />
        ) : (
          <Text style={styles.noPicture}>No picture yet</Text>
        )}
        {uri
          ? nodes.map((node) => (
              <View
                key={node.id}
                style={[
                  styles.dot,
                  {
                    left: (node.x / 100) * pictureWidth - DOT / 2,
                    top: (node.y / 100) * pictureHeight - DOT / 2,
                    backgroundColor: nodeTypeColor(nodeTypes, node.node_type_id) ?? DEFAULT_NODE_RING,
                  },
                ]}
              />
            ))
          : null}
      </View>
      <View style={styles.labelRow}>
        <Text style={[styles.pageNumber, current && styles.pageNumberCurrent]}>Page {pageIndex + 1}</Text>
        <Text style={styles.count}>
          {count} node{count === 1 ? "" : "s"}
        </Text>
      </View>
    </Pressable>
  );
}

const useStyles = makeStyles((colors) => ({
  card: { padding: 6, gap: 6, borderRadius: 4 },
  current: { backgroundColor: colors.accentTint },
  pressed: { backgroundColor: colors.pressed },
  picture: { backgroundColor: colors.pageWhite, overflow: "hidden", borderRadius: 1, alignItems: "center", justifyContent: "center" },
  empty: { backgroundColor: colors.paperRaised },
  noPicture: { fontFamily: fonts.regular, fontSize: 12, color: colors.inkMuted },
  dot: { position: "absolute", width: DOT, height: DOT, borderRadius: DOT / 2, borderWidth: 1, borderColor: "#ffffff" },
  labelRow: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: 6 },
  pageNumber: { fontFamily: fonts.medium, fontSize: 13, color: colors.ink },
  pageNumberCurrent: { color: colors.accent },
  count: { fontFamily: fonts.mono, fontSize: 11.5, color: colors.inkMuted },
}));
