import { useEffect, useState } from "react";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import type { LocalNode, LocalNodeType } from "@/storage/localDatabase";
import { turnedFrame, type PlanSheet } from "@/lib/planLayout";
import { planImageUri } from "@/lib/planImage";
import { fonts } from "@/theme";
import { makeStyles } from "@/appearance";
import { DEFAULT_NODE_RING, nodeTypeColor } from "./CategoryChips";

import type { ZoomTarget } from "./planGeometry";

const DOT = 7;

/**
 * One page in the Pages sheet, as Survey's phone page card: a panel card with
 * the page's picture in its own shape, its Nodes as dots, and the page number
 * in a round badge at the top right. The page on screen gets a 2px accent
 * ring round its picture.
 */
export function PageCard({
  floorId,
  pageIndex,
  pageNumber = pageIndex + 1,
  sheet,
  editedPreview,
  width,
  nodes,
  nodeTypes,
  current,
  onPress,
}: {
  floorId: string;
  pageIndex: number;
  pageNumber?: number;
  sheet?: PlanSheet;
  editedPreview?: string;
  width: number;
  nodes: readonly LocalNode[];
  nodeTypes: readonly LocalNodeType[];
  current: boolean;
  onPress: () => void;
}) {
  const styles = useStyles();
  const [uri, setUri] = useState<string | null>(null);
  const [aspect, setAspect] = useState(4 / 3);
  // Only a failed load says "No picture yet"; while loading, the page's own
  // paper box shows in its shape (Survey: show the frame at once).
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let live = true;
    setUri(null);
    setFailed(false);
    setAspect(sheet?.aspect ?? 4 / 3);
    if (sheet?.blank && sheet.aspect) return;
    void (editedPreview ? Promise.resolve(editedPreview) : planImageUri(floorId, pageIndex)).then((next) => {
      if (!live) return;
      if (!next) return setFailed(true);
      setUri(next);
      Image.getSize(next, (w, h) => live && w > 0 && h > 0 && setAspect(w / h), () => { if (live) { setUri(null); setFailed(true); } });
    }).catch(() => { if (live) setFailed(true); });
    return () => {
      live = false;
    };
  }, [floorId, pageIndex, sheet?.blank, sheet?.aspect, editedPreview]);

  const maxWidth = width - 2 * CARD_PAD - 2;
  const ratio = sheet?.rotation === 90 || sheet?.rotation === 270 ? 1 / aspect : aspect;
  const pictureHeight = Math.round(Math.min(maxWidth / ratio, maxWidth * 1.4));
  const pictureWidth = Math.min(maxWidth, pictureHeight * ratio);
  const frame = turnedFrame(pictureWidth, pictureHeight, sheet?.rotation);
  const visible = uri || sheet?.blank;
  const count = nodes.length;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: current }}
      accessibilityLabel={`Page ${pageNumber}, ${count} node${count === 1 ? "" : "s"}`}
      onPress={onPress}
      style={({ pressed }) => [styles.card, { width }, pressed && styles.pressed]}
    >
      <View style={[styles.pictureBox, { width: pictureWidth, height: pictureHeight }]}>
        <View style={[styles.picture, { width: pictureWidth, height: pictureHeight }, !visible && failed && styles.empty]}>
          <View style={[{ position: "absolute" }, frame]}>
          {uri && !sheet?.blank ? (
            <Image source={{ uri }} style={StyleSheet.absoluteFill} resizeMode="stretch" />
          ) : null}
          {visible
            ? nodes.map((node) => (
                <View
                  key={node.id}
                  style={[
                    styles.dot,
                    {
                      left: (node.x / 100) * frame.width - DOT / 2,
                      top: (node.y / 100) * frame.height - DOT / 2,
                      backgroundColor: nodeTypeColor(nodeTypes, node.node_type_id) ?? DEFAULT_NODE_RING,
                    },
                  ]}
                />
              ))
            : null}
          </View>
          {!visible && failed && <Text style={styles.noPicture}>No picture yet</Text>}
        </View>
        {current && <View pointerEvents="none" style={styles.currentRing} />}
        <View pointerEvents="none" style={styles.badge}>
          <Text style={styles.badgeText}>{pageNumber}</Text>
        </View>
      </View>
    </Pressable>
  );
}

const CARD_PAD = 8;
const BADGE = 20;

// Survey's .mobile-page-card: 8 padding, panel fill, 1px line, 8 corners; the
// number badge is a 20px raised-2 disc 6 in from the top right.
const useStyles = makeStyles((colors) => ({
  card: { padding: CARD_PAD, borderRadius: 8, borderWidth: 1, borderColor: colors.rule, backgroundColor: colors.paper },
  pressed: { backgroundColor: colors.pressed },
  pictureBox: { alignSelf: "center" },
  picture: { backgroundColor: colors.pageWhite, overflow: "hidden", borderRadius: 2, alignItems: "center", justifyContent: "center" },
  currentRing: { position: "absolute", top: -3, left: -3, right: -3, bottom: -3, borderWidth: 2, borderColor: colors.accent, borderRadius: 4 },
  empty: { backgroundColor: colors.paperRaised },
  noPicture: { fontFamily: fonts.regular, fontSize: 12, color: colors.inkMuted },
  dot: { position: "absolute", width: DOT, height: DOT, borderRadius: DOT / 2, borderWidth: 1, borderColor: "#ffffff" },
  badge: { position: "absolute", top: 6, right: 6, minWidth: BADGE, height: BADGE, paddingHorizontal: 5, borderRadius: BADGE / 2,
    backgroundColor: colors.paperRaised2, alignItems: "center", justifyContent: "center" },
  badgeText: { fontFamily: fonts.semibold, fontSize: 10, color: colors.ink, fontVariant: ["tabular-nums"] },
}));
