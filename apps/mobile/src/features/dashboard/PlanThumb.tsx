import { useEffect, useState } from "react";
import { Image, StyleSheet, View } from "react-native";
import { planImageUri } from "@/lib/planImage";
import { makeStyles } from "@/appearance";
import { LIST_PANEL } from "@/phoneLayout";

/**
 * The plan's first page, edge to edge: the box takes the page's own shape, so
 * there is no border of empty paper around it.
 */
export function PlanThumb({ floorId, expanded, height }: {
  floorId: string | null;
  expanded?: boolean;
  /** An expanded page's box height (the details sheet's picture, a tile). */
  height?: number;
}) {
  const styles = useStyles();
  const [uri, setUri] = useState<string | null>(null);
  const [aspect, setAspect] = useState(4 / 3);

  useEffect(() => {
    let live = true;
    setUri(null);
    setAspect(4 / 3);
    if (!floorId) return;
    void planImageUri(floorId).then((next) => {
      if (!live || !next) return;
      setUri(next);
      Image.getSize(next, (w, h) => live && w > 0 && h > 0 && setAspect(w / h), () => { if (live) setUri(null); });
    }).catch(() => { if (live) setUri(null); });
    return () => {
      live = false;
    };
  }, [floorId]);

  // Reserve the same space before and after the image loads. The page
  // keeps its own proportions inside that space, even on landscape plans.
  const width = Math.min(LIST_PANEL.thumbWidth, LIST_PANEL.thumbHeight * aspect);
  const page = (
    <View style={[styles.box, expanded ? [styles.large, height !== undefined && { height }] : { width, height: width / aspect }, !uri && styles.empty]}>
      {uri ? <Image source={{ uri }} style={StyleSheet.absoluteFill} resizeMode="contain" /> : null}
    </View>
  );
  return expanded ? page : <View style={styles.slot}>{page}</View>;
}

const useStyles = makeStyles((colors) => ({
  slot: {
    width: LIST_PANEL.thumbWidth,
    height: LIST_PANEL.thumbHeight,
    alignItems: "center",
    justifyContent: "center",
  },
  box: {
    backgroundColor: colors.pageWhite,
    overflow: "hidden",
    // Survey frames its thumbnails, so a white page still shows on a white row.
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.rule,
    borderRadius: 4,
  },
  large: { width: "100%", height: 128 },
  empty: { backgroundColor: colors.paperRaised },
}));
