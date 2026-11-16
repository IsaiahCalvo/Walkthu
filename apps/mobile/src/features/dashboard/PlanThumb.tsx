import { useEffect, useState } from "react";
import { Image, StyleSheet, View } from "react-native";
import { planImageUri } from "@/lib/planImage";
import { colors } from "@/theme";

const HEIGHT = 60;

/**
 * The plan's first page, edge to edge: the box takes the page's own shape, so
 * there is no border of empty paper around it.
 */
export function PlanThumb({ floorId }: { floorId: string | null }) {
  const [uri, setUri] = useState<string | null>(null);
  const [aspect, setAspect] = useState(4 / 3);

  useEffect(() => {
    let live = true;
    if (!floorId) return;
    void planImageUri(floorId).then((next) => {
      if (!live || !next) return;
      setUri(next);
      Image.getSize(next, (w, h) => live && h > 0 && setAspect(w / h), () => {});
    });
    return () => {
      live = false;
    };
  }, [floorId]);

  const width = Math.round(Math.min(Math.max(HEIGHT * aspect, 44), 96));
  return (
    <View style={[styles.box, { width }, !uri && styles.empty]}>
      {uri ? <Image source={{ uri }} style={StyleSheet.absoluteFill} resizeMode="cover" /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    height: HEIGHT,
    backgroundColor: colors.pageWhite,
    overflow: "hidden",
    borderRadius: 1,
  },
  empty: { backgroundColor: colors.paperRaised },
});
