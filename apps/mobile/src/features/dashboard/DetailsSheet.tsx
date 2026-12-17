// The phone's document details (KAL-907 round 5): Survey's details sheet
// (DocumentsLedger documents-mobile-detail-*), opened from Details in a
// row's menu. A card 12px in from the screen's edges at the bottom: the
// name, project · size · pages, the plan's first page, the facts (Last
// edited, Created, Last opened, Labels), then Open file with Share and
// Download beside it. It comes in on the dialog motion (150ms, fading up
// from 0.98) and leaves on it (120ms); a tap on the dim, ✕ or Android's back
// closes it.
import { useEffect, useRef, useState } from "react";
import { Animated, Easing, Image, Modal, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { fonts, radii } from "@/theme";
import { makeStyles, useTheme } from "@/appearance";
import { useReduceMotion } from "@/lib/motion";
import { planImageUri } from "@/lib/planImage";
import { HomeIcon } from "@/components/homeIcons";
import { DETAILS, LABEL_CHIP } from "@/phoneLayout";
import { formatEdited } from "./walkthroughList";
import { fmtSize, relativeTime, type HomeRow } from "./homeLibrary";
import { countLabel } from "@/phoneLayout";

const EASE_OUT = Easing.bezier(0.33, 1, 0.68, 1);
const EASE_IN = Easing.bezier(0.32, 0, 0.67, 0);
/** Survey's --overlay-scrim in the suite look. */
const SCRIM = "rgba(10,10,11,0.6)";

export function detailsMeta(row: HomeRow): string {
  return [row.project?.name, fmtSize(row.sizeBytes), row.pages != null ? countLabel(row.pages, "page") : null]
    .filter(Boolean).join(" · ");
}

function Picture({ floorId }: { floorId: string | null }) {
  const [uri, setUri] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    setUri(null);
    if (floorId) void planImageUri(floorId).then((next) => { if (live) setUri(next ?? null); }).catch(() => {});
    return () => { live = false; };
  }, [floorId]);
  return uri ? <Image source={{ uri }} style={StyleSheet.absoluteFill} resizeMode="contain" accessibilityIgnoresInvertColors /> : null;
}

export function DetailsSheet({
  row,
  onClose,
  onOpen,
  onShare,
  onDownload,
  onLabels,
}: {
  /** The document shown; null closes the sheet. */
  row: HomeRow | null;
  onClose: () => void;
  onOpen: (row: HomeRow) => void;
  onShare: (row: HomeRow) => void;
  onDownload: (row: HomeRow) => void;
  onLabels: (row: HomeRow) => void;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const screen = useWindowDimensions();
  const reduce = useReduceMotion();
  const progress = useRef(new Animated.Value(0)).current;
  const [held, setHeld] = useState<HomeRow | null>(row);
  const after = useRef<(() => void) | null>(null);
  if (row && held !== row) setHeld(row);
  const visible = Boolean(row);

  useEffect(() => {
    if (visible) {
      progress.setValue(0);
      Animated.timing(progress, { toValue: 1, duration: reduce ? 0 : DETAILS.inMs, easing: EASE_OUT, useNativeDriver: true }).start();
      return;
    }
    if (!held) return;
    Animated.timing(progress, { toValue: 0, duration: reduce ? 0 : DETAILS.outMs, easing: EASE_IN, useNativeDriver: true }).start(({ finished }) => {
      if (!finished) return;
      setHeld(null);
      const run = after.current;
      after.current = null;
      run?.();
    });
    // reduce is read as the sheet opens or closes, not watched.
  }, [visible, progress]);

  if (!held) return null;
  const shown = held;
  const leave = (then?: () => void) => {
    after.current = then ?? null;
    onClose();
  };
  const pictureHeight = Math.max(DETAILS.pictureMin, Math.min(screen.height * DETAILS.pictureShare, DETAILS.pictureMax));
  const meta = detailsMeta(shown);
  return (
    <Modal visible transparent statusBarTranslucent animationType="none" onRequestClose={() => leave()}>
      <Animated.View style={[StyleSheet.absoluteFill, styles.scrim, { opacity: progress }]} />
      <Pressable style={StyleSheet.absoluteFill} accessibilityLabel="Close details" onPress={() => leave()} disabled={!visible} />
      <View pointerEvents="box-none" style={[styles.place, { paddingBottom: DETAILS.inset + insets.bottom, paddingTop: insets.top + DETAILS.inset }]}>
        <Animated.View
          accessibilityViewIsModal
          accessibilityLabel={`${shown.doc.name} details`}
          pointerEvents={visible ? "auto" : "none"}
          style={[
            styles.card,
            { maxHeight: Math.min(screen.height * DETAILS.maxHeightShare, DETAILS.maxHeight) },
            { opacity: progress, transform: [{ scale: progress.interpolate({ inputRange: [0, 1], outputRange: [DETAILS.scale, 1] }) }] },
          ]}
        >
          <ScrollView bounces={false} overScrollMode="never" contentContainerStyle={styles.body}>
            <View style={styles.head}>
              <View style={styles.headText}>
                <Text style={styles.factLabel}>Document details</Text>
                <Text style={styles.name} numberOfLines={1} ellipsizeMode="middle">{shown.doc.name}</Text>
              </View>
              <Pressable accessibilityRole="button" accessibilityLabel="Close details" hitSlop={8} onPress={() => leave()}
                style={({ pressed }) => [styles.close, pressed && styles.pressed]}>
                <HomeIcon name="close" size={13} color={colors.inkSoft} />
              </Pressable>
            </View>
            {meta ? <Text style={styles.meta}>{meta}</Text> : null}
            <View style={[styles.picture, { height: pictureHeight }]}>
              <Picture floorId={shown.doc.default_floor_id} />
            </View>
            <View style={styles.facts}>
              <Fact label="Last edited" value={formatEdited(shown.doc.updated_at) || "—"} />
              <Fact label="Created" value={shown.createdMs ? formatEdited(new Date(shown.createdMs).toISOString()) : "—"} />
              <Fact label="Last opened" value={shown.openedMs ? relativeTime(shown.openedMs) : "Not opened yet"} />
              <View style={styles.fact}>
                <Text style={styles.factLabel}>Labels</Text>
                <Pressable accessibilityRole="button" accessibilityLabel={shown.labels.length ? `Labels: ${shown.labels.join(", ")}. Edit labels` : "Add label"}
                  hitSlop={8} onPress={() => leave(() => onLabels(shown))} style={({ pressed }) => [styles.labelCell, pressed && styles.pressed]}>
                  {shown.labels.length ? (
                    <>
                      {shown.labels.slice(0, 2).map((label) => <Text key={label} style={styles.chip} numberOfLines={1}>{label}</Text>)}
                      {shown.labels.length > 2 ? <Text style={[styles.chip, styles.chipMore]}>+{shown.labels.length - 2}</Text> : null}
                    </>
                  ) : <Text style={styles.addLabel}>Add label</Text>}
                </Pressable>
              </View>
            </View>
            <View style={styles.actions}>
              <Pressable accessibilityRole="button" accessibilityLabel="Open file" hitSlop={{ top: 8, bottom: 8 }}
                onPress={() => leave(() => onOpen(shown))}
                style={({ pressed }) => [styles.open, pressed && styles.openPressed]}>
                <Text style={styles.openText}>Open file</Text>
              </Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel="Share" hitSlop={8}
                onPress={() => leave(() => onShare(shown))}
                style={({ pressed }) => [styles.square, pressed && styles.pressed]}>
                <HomeIcon name="share" size={DETAILS.actionGlyph} color={colors.ink} />
              </Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel="Download" hitSlop={8}
                onPress={() => leave(() => onDownload(shown))}
                style={({ pressed }) => [styles.square, pressed && styles.pressed]}>
                <HomeIcon name="download" size={DETAILS.actionGlyph} color={colors.ink} />
              </Pressable>
            </View>
          </ScrollView>
        </Animated.View>
      </View>
    </Modal>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  const styles = useStyles();
  return (
    <View style={styles.fact}>
      <Text style={styles.factLabel}>{label}</Text>
      <Text style={styles.factValue} numberOfLines={1}>{value}</Text>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  scrim: { backgroundColor: SCRIM },
  place: { flex: 1, justifyContent: "flex-end", paddingHorizontal: DETAILS.inset },
  card: {
    width: "100%",
    maxWidth: 640,
    alignSelf: "center",
    borderRadius: DETAILS.radius,
    borderWidth: 1,
    borderColor: colors.rule,
    backgroundColor: colors.paper,
    shadowColor: "#000",
    shadowOpacity: 0.52,
    shadowRadius: 27,
    shadowOffset: { width: 0, height: 18 },
    elevation: 18,
    overflow: "hidden",
  },
  body: { padding: DETAILS.pad },
  head: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  headText: { flex: 1, minWidth: 0, gap: 3 },
  name: { fontFamily: fonts.bold, fontSize: DETAILS.name, color: colors.ink },
  close: { width: 28, height: 28, alignItems: "center", justifyContent: "center", borderRadius: radii.control },
  meta: { marginTop: 5, fontFamily: fonts.regular, fontSize: DETAILS.meta, color: colors.inkMuted },
  picture: {
    marginTop: 12,
    overflow: "hidden",
    borderRadius: DETAILS.pictureRadius,
    borderWidth: 1,
    borderColor: colors.rule,
    backgroundColor: colors.paperDeep,
  },
  facts: { flexDirection: "row", flexWrap: "wrap", rowGap: 12, columnGap: 12, marginTop: 12 },
  fact: { width: "47%", flexGrow: 1, minWidth: 0, gap: 5 },
  factLabel: { fontFamily: fonts.semibold, fontSize: DETAILS.factLabel, color: colors.inkMuted },
  factValue: { fontFamily: fonts.bold, fontSize: DETAILS.factValue, color: colors.ink },
  labelCell: { flexDirection: "row", alignItems: "center", gap: 4, minHeight: 26, marginLeft: -6, paddingHorizontal: 6, borderRadius: radii.chip, overflow: "hidden" },
  chip: {
    height: LABEL_CHIP.height,
    lineHeight: LABEL_CHIP.height - 2,
    paddingHorizontal: LABEL_CHIP.padX,
    borderRadius: LABEL_CHIP.radius,
    borderWidth: 1,
    borderColor: colors.rule,
    backgroundColor: colors.paperRaised2,
    overflow: "hidden",
    maxWidth: 110,
    fontFamily: fonts.medium,
    fontSize: LABEL_CHIP.font,
    color: colors.inkSoft,
  },
  chipMore: { color: colors.inkMuted },
  addLabel: { fontFamily: fonts.medium, fontSize: 11, color: colors.inkMuted },
  actions: { flexDirection: "row", gap: 8, marginTop: 14 },
  open: {
    flex: 1,
    height: 28,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii.control,
    backgroundColor: colors.accent,
  },
  openPressed: { backgroundColor: colors.accentPressed },
  openText: { fontFamily: fonts.semibold, fontSize: 11, color: colors.onAccent },
  square: {
    height: 28,
    paddingHorizontal: 9,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii.control,
    borderWidth: 1,
    borderColor: colors.edge,
  },
  pressed: { backgroundColor: colors.pressed },
}));
