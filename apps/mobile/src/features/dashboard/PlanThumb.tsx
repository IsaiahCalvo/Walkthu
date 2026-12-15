import { useEffect, useState } from "react";
import { Image, StyleSheet, View } from "react-native";
import { planImageUri } from "@/lib/planImage";
import { makeStyles } from "@/appearance";

// Survey's row thumbnail is 54px tall (LIST_PANEL.thumbHeight).
const HEIGHT = 54;

/**
 * The plan's first page, edge to edge: the box takes the page's own shape, so
 * there is no border of empty paper around it.
 */
export function PlanThumb({ floorId, expanded }: { floorId: string | null; expanded?: boolean }) {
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
      Image.getSize(next, (w, h) => live && h > 0 && setAspect(w / h), () => { if (live) setUri(null); });
    }).catch(() => { if (live) setUri(null); });
    return () => {
      live = false;
    };
  }, [floorId]);

  const width = Math.round(Math.min(Math.max(HEIGHT * aspect, 40), 72));
  return (
    <View style={[styles.box, expanded ? styles.large : { width }, !uri && styles.empty]}>
      {uri ? <Image source={{ uri }} style={StyleSheet.absoluteFill} resizeMode={expanded ? "contain" : "cover"} /> : null}
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  box: {
    height: HEIGHT,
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
