// Survey's phone menus (KAL-907 round 5): an anchored card under (or over)
// the button that opened it, never a sheet from the bottom. It slides 8px in
// from the side it opens on over 100ms, ease out, and fades away over 80ms,
// ease in (Survey tokens --motion-menu, --motion-menu-exit,
// --motion-menu-shift). A press anywhere outside closes it, as does
// Android's back. Reduce motion: it comes and goes at once.
import { useEffect, useRef, useState, type ComponentRef, type ReactNode, type RefObject } from "react";
import {
  Animated,
  Easing,
  Keyboard,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { fonts, radii } from "@/theme";
import { makeStyles, useTheme } from "@/appearance";
import { useReduceMotion } from "@/lib/motion";
import { MENU, MENU_MOTION, TOUCH_TARGET } from "@/phoneLayout";
import { HomeIcon } from "./homeIcons";
import type { MenuRow } from "@/features/dashboard/rowMenu";

export type Anchor = { x: number; y: number; width: number; height: number };

/** Where a view sits on the screen, for a menu to hang from it. */
export function measureAnchor(ref: RefObject<ComponentRef<typeof View> | null>): Promise<Anchor | null> {
  return new Promise((resolve) => {
    const node = ref.current as unknown as { measureInWindow?: (cb: (x: number, y: number, w: number, h: number) => void) => void } | null;
    if (!node?.measureInWindow) return resolve(null);
    node.measureInWindow((x, y, width, height) => resolve({ x, y, width, height }));
  });
}

const EASE_OUT = Easing.bezier(0.33, 1, 0.68, 1);
const EASE_IN = Easing.bezier(0.32, 0, 0.67, 0);

/**
 * Where a menu of `size` goes for `anchor` on a `screen`: under the anchor
 * (gap below it), its right or left edge on the anchor's, kept `margin`
 * inside the screen; flipped above when it would run off the bottom.
 */
export function placeMenu({
  anchor,
  size,
  screen,
  align,
  gap,
  margin = 8,
  safeTop = 0,
  safeBottom = 0,
}: {
  anchor: Anchor;
  size: { width: number; height: number };
  screen: { width: number; height: number };
  align: "left" | "right";
  gap: number;
  margin?: number;
  safeTop?: number;
  safeBottom?: number;
}): { left: number; top: number; up: boolean } {
  const wanted = align === "right" ? anchor.x + anchor.width - size.width : anchor.x;
  const left = Math.max(margin, Math.min(wanted, screen.width - size.width - margin));
  const below = anchor.y + anchor.height + gap;
  const bottomLimit = screen.height - margin - safeBottom;
  if (below + size.height <= bottomLimit) return { left, top: below, up: false };
  const above = anchor.y - gap - size.height;
  if (above >= margin + safeTop) return { left, top: above, up: true };
  // Taller than either side: it keeps below and scrolls inside.
  return { left, top: Math.max(margin + safeTop, Math.min(below, bottomLimit - size.height)), up: false };
}

export function Popover({
  visible,
  anchor,
  onClose,
  onBack,
  onExited,
  align = "right",
  gap = MENU.gap,
  width,
  minWidth,
  label,
  kind = "menu",
  cardStyle,
  children,
}: {
  visible: boolean;
  anchor: Anchor | null;
  onClose: () => void;
  /** Android's back, when it should do less than close (step out of a question first). */
  onBack?: () => void;
  /** Once a menu that was shown has faded all the way away. */
  onExited?: () => void;
  align?: "left" | "right";
  gap?: number;
  width?: number;
  minWidth?: number;
  label: string;
  /** "section" is the ☰ title menu: Survey's 140ms fade and 4px slide, both ways. */
  kind?: "menu" | "section";
  cardStyle?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const styles = useStyles();
  const screen = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const reduce = useReduceMotion();
  const motion = MENU_MOTION[kind];
  const [held, setHeld] = useState(visible);
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const shown = useRef({ anchor, children });
  if (visible) shown.current = { anchor, children };
  if (visible && !held) setHeld(true);
  const progress = useRef(new Animated.Value(0)).current;
  const exitedRef = useRef(onExited);
  exitedRef.current = onExited;
  // A field inside (Labels) brings the keyboard up: the card keeps above it.
  const [keyboard, setKeyboard] = useState(0);
  useEffect(() => {
    if (!held) return;
    const show = Keyboard.addListener(Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow",
      (event) => setKeyboard(Math.max(0, screen.height - event.endCoordinates.screenY)));
    const hide = Keyboard.addListener(Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide", () => setKeyboard(0));
    return () => { show.remove(); hide.remove(); };
  }, [held, screen.height]);

  // With nothing measured to hang from, the menu sits under the header, in the middle.
  const anchorNow = shown.current.anchor
    ?? (size ? { x: (screen.width - size.width) / 2, y: insets.top + 56, width: size.width, height: 0 } : null);
  const place = anchorNow && size
    ? placeMenu({ anchor: anchorNow, size, screen: { width: screen.width, height: screen.height - keyboard }, align, gap,
      safeTop: insets.top, safeBottom: keyboard ? 0 : insets.bottom })
    : null;
  const ready = Boolean(place);

  useEffect(() => {
    if (!visible || !ready) return;
    progress.setValue(0);
    Animated.timing(progress, { toValue: 1, duration: reduce ? 0 : motion.inMs, easing: EASE_OUT, useNativeDriver: true }).start();
    // reduce is read when the menu opens, not watched.
  }, [visible, ready, progress]);

  useEffect(() => {
    if (visible || !held) return;
    Animated.timing(progress, { toValue: 0, duration: reduce ? 0 : motion.outMs, easing: EASE_IN, useNativeDriver: true }).start(({ finished }) => {
      if (!finished) return;
      setHeld(false);
      setSize(null);
      exitedRef.current?.();
    });
  }, [visible, held, progress]);

  if (!held) return null;
  const shift = place?.up ? motion.shift : -motion.shift;
  const slides = kind === "section" || visible;
  const maxHeight = Math.max(TOUCH_TARGET * 2, screen.height - keyboard - insets.top - (keyboard ? 0 : insets.bottom) - 16);
  return (
    <Modal visible transparent statusBarTranslucent animationType="none" onRequestClose={onBack ?? onClose}>
      <Pressable style={StyleSheet.absoluteFill} accessibilityLabel="Close menu" onPress={onClose} disabled={!visible} />
      <Animated.View
        accessibilityViewIsModal
        accessibilityLabel={label}
        pointerEvents={visible ? "auto" : "none"}
        onLayout={(event) => {
          const { width: w, height: h } = event.nativeEvent.layout;
          if (!size || Math.abs(size.width - w) > 0.5 || Math.abs(size.height - h) > 0.5) setSize({ width: w, height: h });
        }}
        style={[
          styles.card,
          width !== undefined && { width },
          minWidth !== undefined && { minWidth },
          { maxHeight },
          place ? { left: place.left, top: place.top } : styles.measuring,
          cardStyle,
          {
            opacity: ready ? progress : 0,
            transform: [{ translateY: slides ? progress.interpolate({ inputRange: [0, 1], outputRange: [shift, 0] }) : 0 }],
          },
        ]}
      >
        <ScrollView bounces={false} overScrollMode="never" keyboardShouldPersistTaps="handled">
          {shown.current.children}
        </ScrollView>
      </Animated.View>
    </Modal>
  );
}

/**
 * Survey's action-menu rows (MenuRows.jsx, .hub-menu__item on a phone): 44
 * tall, 13px words, a 16px icon in text-3 before each (an empty slot keeps
 * a row with none in line), Delete in red last behind a line. A row with a
 * reason doesn't run: it says why.
 */
export function MenuRows({ rows, onPick, onExplain }: {
  rows: readonly MenuRow[];
  /** Called with the row's own run; the caller closes the menu first. */
  onPick: (run: () => void) => void;
  onExplain?: (reason: string) => void;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  const anyIcon = rows.some((row) => !("separator" in row) && row.icon);
  return (
    <View accessibilityRole="menu">
      {rows.map((row) => {
        if ("separator" in row) return <View key={row.key} style={styles.separator} />;
        const off = Boolean(row.disabled || row.reason);
        const ink = row.danger && !off ? colors.dangerText : off ? colors.inkQuiet : colors.ink;
        return (
          <Pressable
            key={row.key}
            accessibilityRole="menuitem"
            accessibilityLabel={row.label}
            accessibilityState={{ disabled: off }}
            accessibilityHint={row.reason ?? undefined}
            disabled={Boolean(row.disabled) && !row.reason}
            onPress={() => {
              if (row.reason) return onExplain?.(row.reason);
              onPick(row.run);
            }}
            style={({ pressed }) => [styles.row, pressed && !off && styles.pressed]}
          >
            {row.icon ? <HomeIcon name={row.icon} size={MENU.icon} color={row.danger && !off ? colors.dangerText : off ? colors.inkQuiet : colors.inkMuted} />
              : anyIcon ? <View style={styles.iconGap} /> : null}
            <Text style={[styles.text, { color: ink }]} numberOfLines={1}>{row.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  // Survey's .hub-menu: panel fill, a line round it, 8px corners, 4px inset.
  card: {
    position: "absolute",
    padding: MENU.padding,
    borderRadius: radii.card,
    borderWidth: 1,
    borderColor: colors.rule,
    backgroundColor: colors.paper,
    shadowColor: "#000",
    shadowOpacity: 0.5,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 12 },
    elevation: 12,
    overflow: "hidden",
  },
  measuring: { left: -9999, top: 0 },
  row: {
    minHeight: MENU.row,
    flexDirection: "row",
    alignItems: "center",
    gap: MENU.rowGap,
    paddingHorizontal: MENU.rowPadX,
    borderRadius: radii.chip,
  },
  iconGap: { width: MENU.icon },
  text: { flexShrink: 1, fontFamily: fonts.regular, fontSize: MENU.font, lineHeight: 16, color: colors.ink },
  separator: { height: 1, marginVertical: 4, backgroundColor: colors.rule },
  pressed: { backgroundColor: colors.pressed },
}));
