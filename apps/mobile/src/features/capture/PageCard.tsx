import { useEffect, useState } from "react";
import { Image, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import type { LocalNode, LocalNodeType } from "@/storage/localDatabase";
import { turnedFrame, type PlanSheet } from "@/lib/planLayout";
import { planImageUri } from "@/lib/planImage";
import { Button } from "@/components/ui";
import { fonts } from "@/theme";
import { makeStyles, useTheme } from "@/appearance";
import { DEFAULT_NODE_RING, nodeTypeColor } from "./CategoryChips";

import type { ZoomTarget } from "./planGeometry";

const DOT = 7;

export function ZoomMenu({ percent, apply }: { percent: number; apply: (target: ZoomTarget) => void }) {
  const [value, setValue] = useState(String(percent));
  const { colors, theme } = useTheme();
  const styles = useStyles();
  const target = /^\d+$/.test(value.trim()) ? Number(value) : 0;
  const valid = target >= 100 && target <= 500;
  function go() { if (valid) apply(target); }
  return (
    <View style={styles.zoom}>
      <View style={styles.fitRow}>
        <Button label="Fit page" onPress={() => apply("page")} />
        <Button label="Fit width" onPress={() => apply("width")} />
        <Button label="Fit height" onPress={() => apply("height")} />
      </View>
      <View style={styles.jumpRow}>
        <TextInput accessibilityLabel="Zoom percent" keyboardType="number-pad" keyboardAppearance={theme}
          selectTextOnFocus value={value} placeholder="100–500" placeholderTextColor={colors.inkMuted}
          onChangeText={setValue} onSubmitEditing={go} returnKeyType="go" style={styles.jumpField} />
        <Text style={styles.pageNumber}>%</Text>
        <Button label="Set zoom" disabled={!valid} onPress={go} />
      </View>
      {!valid ? <Text accessibilityLiveRegion="polite" style={styles.noPicture}>Enter 100–500% of the fitted page.</Text> : null}
    </View>
  );
}

export function PageJump({ count, onGo }: { count: number; onGo: (index: number) => void }) {
  const [value, setValue] = useState("");
  const { colors, theme } = useTheme();
  const styles = useStyles();
  const page = /^\d+$/.test(value.trim()) ? Number(value) : 0;
  const valid = page > 0 && page <= count;
  function go() { if (valid) onGo(page - 1); }
  return (
    <View>
      <View style={styles.jumpRow}>
        <TextInput accessibilityLabel="Page number" keyboardType="number-pad" keyboardAppearance={theme}
          placeholder={`Page 1–${count}`} placeholderTextColor={colors.inkMuted} value={value}
          onChangeText={setValue} onSubmitEditing={go} returnKeyType="go" style={styles.jumpField} />
        <Button label="Go to page" disabled={!valid} onPress={go} />
      </View>
      {!!value && !valid && <Text accessibilityLiveRegion="polite" style={styles.noPicture}>
        Enter a page from 1 to {count}.
      </Text>}
    </View>
  );
}

/**
 * One page in the Pages sheet: the page's picture edge to edge, in its own
 * shape, with its Nodes as dots, then its number and Node count. The page on
 * screen takes the selected fill.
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
  const { colors } = useTheme();
  const styles = useStyles();
  const [uri, setUri] = useState<string | null>(null);
  const [aspect, setAspect] = useState(4 / 3);

  useEffect(() => {
    let live = true;
    setUri(null);
    setAspect(sheet?.aspect ?? 4 / 3);
    if (sheet?.blank && sheet.aspect) return;
    void (editedPreview ? Promise.resolve(editedPreview) : planImageUri(floorId, pageIndex)).then((next) => {
      if (!live || !next) return;
      setUri(next);
      Image.getSize(next, (w, h) => live && w > 0 && h > 0 && setAspect(w / h), () => { if (live) setUri(null); });
    });
    return () => {
      live = false;
    };
  }, [floorId, pageIndex, sheet?.blank, sheet?.aspect, editedPreview]);

  const maxWidth = width - 12;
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
      style={({ pressed }) => [styles.card, { width }, current && styles.current, pressed && styles.pressed]}
    >
      <View style={[styles.picture, { width: pictureWidth, height: pictureHeight }, !visible && styles.empty]}>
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
        {!visible && <Text style={styles.noPicture}>No picture yet</Text>}
      </View>
      <View style={styles.labelRow}>
        <Text style={[styles.pageNumber, current && styles.pageNumberCurrent]}>Page {pageNumber}</Text>
        <Text style={styles.count}>
          {count} node{count === 1 ? "" : "s"}
        </Text>
      </View>
    </Pressable>
  );
}

const useStyles = makeStyles((colors) => ({
  zoom: { gap: 8 },
  fitRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  jumpRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  jumpField: { flex: 1, minHeight: 44, borderWidth: 1, borderColor: colors.rule, borderRadius: 6,
    paddingHorizontal: 10, color: colors.ink, fontFamily: fonts.regular, fontSize: 15 },
  card: { padding: 6, gap: 6, borderRadius: 4 },
  current: { backgroundColor: colors.accentTint },
  pressed: { backgroundColor: colors.pressed },
  picture: { alignSelf: "center", backgroundColor: colors.pageWhite, overflow: "hidden", borderRadius: 1, alignItems: "center", justifyContent: "center" },
  empty: { backgroundColor: colors.paperRaised },
  noPicture: { fontFamily: fonts.regular, fontSize: 12, color: colors.inkMuted },
  dot: { position: "absolute", width: DOT, height: DOT, borderRadius: DOT / 2, borderWidth: 1, borderColor: "#ffffff" },
  labelRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "baseline", justifyContent: "space-between", gap: 6 },
  pageNumber: { fontFamily: fonts.medium, fontSize: 13, color: colors.ink },
  pageNumberCurrent: { color: colors.accent },
  count: { fontFamily: fonts.mono, fontSize: 11.5, color: colors.inkMuted },
}));
