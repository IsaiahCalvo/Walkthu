import { useEffect, useRef, useState, type ComponentRef, type ReactNode, type RefObject } from "react";
import { Animated, Easing, Modal, Pressable, Text, useWindowDimensions, View, type StyleProp, type ViewStyle } from "react-native";
import { SurveyIcon, type SurveyIconName } from "@/components/SurveyIcon";
import { makeStyles, useTheme } from "@/appearance";
import { useReduceMotion } from "@/lib/motion";
import { fonts } from "@/theme";

// The suite's menu motion (SUITE-RULES "Motion"): a menu or popover slides 8pt
// from the side it opens on, 100ms ease out in, 80ms ease in out, and is kept
// on screen until its exit ends. Reduce motion: no slide, no fade.
export const MENU_MOTION = { inMs: 100, outMs: 80, slide: 8 } as const;
const EASE_OUT = Easing.bezier(0.33, 1, 0.68, 1);
const EASE_IN = Easing.bezier(0.32, 0, 0.67, 0);

export type PopoverAnchor = { x: number; y: number; width: number; height: number };
export type PopoverPlacement = "below" | "right";

/** Measures a trigger in window points, for a popover anchored to it. */
export function measureAnchor(ref: RefObject<ComponentRef<typeof View> | null>, done: (anchor: PopoverAnchor) => void) {
  const node = ref.current;
  if (!node?.measureInWindow) return done({ x: 0, y: 100, width: 0, height: 0 });
  node.measureInWindow((x, y, width, height) => done({ x, y, width, height }));
}

/** Where a popover of `width` sits beside its trigger, kept 8pt inside the window. */
export function popoverFrame(anchor: PopoverAnchor, placement: PopoverPlacement, width: number,
  window: { width: number; height: number }, gap = 9) {
  if (placement === "right") {
    return { left: Math.min(anchor.x + anchor.width + 6, window.width - width - 8),
      bottom: Math.max(8, window.height - anchor.y - anchor.height), maxHeight: window.height - 80 };
  }
  const left = Math.max(8, Math.min(anchor.x + anchor.width / 2 - width / 2, window.width - width - 8));
  const top = anchor.y + anchor.height + gap;
  return { left, top, maxHeight: Math.max(120, window.height - top - 24) };
}

export function Popover({ anchor, placement = "below", width = 232, label, onClose, children, style }: {
  /** Null closes it (with its exit motion). */
  anchor: PopoverAnchor | null;
  placement?: PopoverPlacement;
  width?: number;
  label: string;
  onClose: () => void;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const styles = useStyles();
  const window = useWindowDimensions();
  const reduced = useReduceMotion();
  const [shown, setShown] = useState(anchor);
  const kept = useRef<{ anchor: PopoverAnchor; children: ReactNode } | null>(null);
  if (anchor) kept.current = { anchor, children };
  const [motion] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (anchor) setShown(anchor);
    const run = Animated.timing(motion, {
      toValue: anchor ? 1 : 0, useNativeDriver: true,
      duration: reduced ? 0 : anchor ? MENU_MOTION.inMs : MENU_MOTION.outMs, easing: anchor ? EASE_OUT : EASE_IN,
    });
    run.start(({ finished }) => { if (finished && !anchor) setShown(null); });
    return () => run.stop();
  }, [anchor, motion, reduced]);
  if (!shown || !kept.current) return null;
  const frame = popoverFrame(kept.current.anchor, placement, width, window);
  const slide = motion.interpolate({ inputRange: [0, 1], outputRange: [reduced ? 0 : -MENU_MOTION.slide, 0] });
  return <Modal visible transparent animationType="none" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}
    supportedOrientations={["portrait", "portrait-upside-down", "landscape"]}>
    <Pressable accessibilityRole="button" accessibilityLabel={"Close " + label} onPress={onClose} style={styles.fill} />
    <Animated.View accessibilityViewIsModal onAccessibilityEscape={onClose} accessibilityLabel={label}
      style={[styles.panel, { width, ...frame, opacity: reduced ? 1 : motion,
        transform: [placement === "right" ? { translateX: slide } : { translateY: slide }] }, style]}>
      {kept.current.children}
    </Animated.View>
  </Modal>;
}

/** One menu row: 44pt, a 16pt icon, 13/16 words, a trailing check when chosen (never a disabled look). */
export function MenuRow({ icon, label, checked, onPress, disabled, danger, detail }: {
  icon?: SurveyIconName | ReactNode; label: string; checked?: boolean; onPress: () => void;
  disabled?: boolean; danger?: boolean; detail?: string;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const ink = disabled ? colors.inkQuiet : danger ? colors.dangerText : colors.ink;
  return <Pressable accessibilityRole={checked === undefined ? "menuitem" : "radio"} accessibilityLabel={label}
    accessibilityState={{ checked, disabled }} disabled={disabled} onPress={onPress}
    style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}>
    {typeof icon === "string" ? <SurveyIcon name={icon as SurveyIconName} size={16} color={danger ? colors.danger : disabled ? colors.inkQuiet : colors.inkSoft} /> : icon ?? null}
    <Text numberOfLines={1} style={[styles.word, { color: ink }]}>{label}</Text>
    {detail ? <Text numberOfLines={1} style={styles.detail}>{detail}</Text> : null}
    {checked ? <SurveyIcon name="check" size={16} color={colors.ink} /> : null}
  </Pressable>;
}

export function MenuHeading({ children }: { children: string }) {
  const styles = useStyles();
  return <Text accessibilityRole="header" style={styles.heading}>{children}</Text>;
}

export function MenuRule() {
  const styles = useStyles();
  return <View style={styles.rule} />;
}

const useStyles = makeStyles(colors => ({
  fill: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0 },
  // The panel fill, a line border, 8pt corners and the popover shadow.
  panel: { position: "absolute", paddingVertical: 4, backgroundColor: colors.paper, borderRadius: 8,
    borderWidth: 1, borderColor: colors.rule, overflow: "hidden", elevation: 8, shadowColor: "#000",
    shadowOpacity: 0.36, shadowRadius: 12, shadowOffset: { width: 0, height: 6 } },
  row: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 10 },
  rowPressed: { backgroundColor: colors.pressed },
  word: { flex: 1, fontFamily: fonts.medium, fontSize: 13, lineHeight: 16 },
  detail: { fontFamily: fonts.medium, fontSize: 12, color: colors.inkMuted, fontVariant: ["tabular-nums"] },
  heading: { paddingHorizontal: 10, paddingTop: 6, paddingBottom: 2, fontFamily: fonts.semibold, fontSize: 11, color: colors.inkMuted },
  rule: { height: 1, marginVertical: 4, backgroundColor: colors.rule },
}));
