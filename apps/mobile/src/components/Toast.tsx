// The in-app toast stack (SH-05), in Survey's look and motion
// (components/ToastHost.css, styles.css PHONE TOASTS): on a phone it hangs
// under the top bar with 16px gutters; a toast is the panel surface with a
// thin edge all the way round, 9/14 padding, 8px corners and 13/500 words.
// Trouble and caution carry a soft red or amber tint, and caution leads with
// its icon. It slides 8px down and fades in over 150ms, and goes up 4px and
// fades over 120ms. A tap, or a flick up, dismisses it.
//
// Show one from anywhere with `toast.show(...)` (components/toastStore.ts).
import { useContext, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { AccessibilityInfo, Animated, LayoutAnimation, PanResponder, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { TriangleAlert } from "lucide-react-native";
import { fonts, radii, shadowsFor } from "@/theme";
import { makeStyles, useTheme } from "@/appearance";
import { EASE_IN, EASE_OUT, MOTION_MS, TOAST_EXIT_SHIFT, TOAST_SHIFT, useReduceMotion } from "@/lib/motion";
import { ICON_STROKE } from "@/phoneLayout";
import { TOP_BAR_HEIGHT, TopBarContext } from "./screenTop";
import { toastStore, type ToastItem, type ToastStore } from "./toastStore";
import { firstAnnouncement, firstEntrance, useTopHost } from "./hostStack";
import { TOAST_GUTTER, toastPlace, useToastChrome, type ToastPlace } from "./toastChrome";

export { toast } from "./toastStore";

/** A flick up past this many points dismisses a toast. */
const TOAST_SWIPE_DY = 24;

/** Where the last host that showed put its stack, for a host told to "keep" it. */
let lastShown: ToastPlace = { top: 0, left: TOAST_GUTTER };

export function ToastHost({ top: asked, store = toastStore, screen = false }: {
  /**
   * Points below the safe area where the stack starts: the bottom of the
   * screen's top bar. "keep": where the host it takes over from put it.
   */
  top: number | "keep";
  store?: ToastStore;
  /** The screens' own host (App.tsx), the one a screen's chrome places (toastChrome.ts). */
  screen?: boolean;
}) {
  const [kept] = useState(() => lastShown);
  const insets = useSafeAreaInsets();
  const styles = useStyles();
  const reduced = useReduceMotion();
  const items = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  // Inside a native Modal a second host takes over (hostStack.ts).
  const showing = useTopHost("toast");
  // The ones below glide up when one goes, instead of jumping.
  const count = items.length;
  const last = useRef(count);
  if (count < last.current && !reduced) {
    LayoutAnimation.configureNext({ duration: MOTION_MS.state, update: { type: LayoutAnimation.Types.easeOut } });
  }
  last.current = count;
  // A screen's own top chrome (the viewer's header and tool strip, its rail)
  // places the screen's own host's stack while it shows (toastChrome.ts).
  const chrome = useToastChrome();
  const topBar = useContext(TopBarContext);
  const place = toastPlace(asked, chrome, screen, kept);
  if (showing && asked !== "keep") lastShown = place;
  if (!items.length || !showing) return null;
  return (
    <View
      pointerEvents="box-none"
      accessibilityLiveRegion="polite"
      style={[styles.host, {
        top: insets.top + (screen && topBar ? TOP_BAR_HEIGHT : 0) + place.top + 8,
        left: insets.left + place.left,
        right: insets.right + 16,
      }]}
    >
      {items.map((item) => (
        <ToastCard key={item.id} item={item} store={store} reduced={reduced} />
      ))}
    </View>
  );
}

function ToastCard({ item, store, reduced }: { item: ToastItem; store: ToastStore; reduced: boolean }) {
  const styles = useStyles();
  const { colors } = useTheme();
  // A toast that already came in (in the host this one took over from, or
  // gave back to) stays put instead of playing its entrance again.
  const [enter] = useState(() => new Animated.Value(reduced || !firstEntrance(item.id) ? 1 : 0));
  const [lift] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (firstAnnouncement(item.id)) AccessibilityInfo.announceForAccessibility?.(item.message);
    Animated.timing(enter, { toValue: 1, duration: reduced ? 0 : MOTION_MS.toast, easing: EASE_OUT, useNativeDriver: true }).start();
    // Announced and shown once, when it comes.
  }, []);
  useEffect(() => {
    if (!item.leaving) return;
    Animated.timing(enter, { toValue: 2, duration: reduced ? 0 : MOTION_MS.toastExit, easing: EASE_IN, useNativeDriver: true }).start(
      () => store.remove(item.id),
    );
  }, [item.leaving, item.id, enter, store, reduced]);
  const [pan] = useState(() =>
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => g.dy < -6 && Math.abs(g.dy) > Math.abs(g.dx),
      onPanResponderMove: (_, g) => lift.setValue(Math.min(0, g.dy)),
      onPanResponderRelease: (_, g) => {
        if (g.dy < -TOAST_SWIPE_DY || g.vy < -0.5) store.dismiss(item.id);
        else Animated.timing(lift, { toValue: 0, duration: MOTION_MS.state, easing: EASE_OUT, useNativeDriver: true }).start();
      },
    }),
  );
  // 0 → 1 comes (8px down into place), 1 → 2 goes (4px up and out).
  const opacity = enter.interpolate({ inputRange: [0, 1, 2], outputRange: [0, 1, 0] });
  const shift = enter.interpolate({ inputRange: [0, 1, 2], outputRange: [-TOAST_SHIFT, 0, -TOAST_EXIT_SHIFT] });
  const tint = item.type === "error" ? colors.dangerSoft : item.type === "warn" ? colors.warnSoft : null;
  const edge = item.type === "error" ? colors.dangerEdge : item.type === "warn" ? colors.warnEdge : colors.rule;
  return (
    <Animated.View
      {...pan.panHandlers}
      pointerEvents={item.leaving ? "none" : "auto"}
      style={[styles.card, { borderColor: edge, opacity, transform: [{ translateY: Animated.add(shift, lift) }] }]}
    >
      {tint ? <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: tint, borderRadius: radii.card }]} /> : null}
      <Pressable
        accessibilityRole="alert"
        accessibilityHint="Dismisses this message"
        onPress={() => store.dismiss(item.id)}
        style={styles.row}
      >
        {item.type === "warn" ? <TriangleAlert size={15} color={colors.warn} strokeWidth={ICON_STROKE} style={styles.icon} /> : null}
        <Text style={styles.message}>{item.message}</Text>
        {item.action ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={item.action.label}
            hitSlop={{ top: 14, bottom: 14, left: 12, right: 12 }}
            onPress={() => store.runAction(item.id)}
          >
            <Text style={styles.action}>{item.action.label}</Text>
          </Pressable>
        ) : null}
      </Pressable>
    </Animated.View>
  );
}

const useStyles = makeStyles((colors) => ({
  host: { position: "absolute", zIndex: 1000, elevation: 30, gap: 8 },
  card: {
    backgroundColor: colors.paper,
    borderWidth: 1,
    borderRadius: radii.card,
    ...shadowsFor(colors).toast,
  },
  row: { flexDirection: "row", alignItems: "center", gap: 16, paddingVertical: 9, paddingHorizontal: 14 },
  icon: { marginRight: -8 },
  message: { flex: 1, minWidth: 0, fontFamily: fonts.medium, fontSize: 13, lineHeight: 19, color: colors.ink },
  // The app's calm text link (Survey --link is text-2), underlined.
  action: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 19, color: colors.inkSoft, textDecorationLine: "underline" },
}));
