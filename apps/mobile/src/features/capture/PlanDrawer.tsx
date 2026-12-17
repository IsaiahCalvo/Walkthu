import { useEffect, useRef, useState, type ReactNode } from "react";
import { Keyboard, Platform, Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import { GestureDetector, ScrollView, usePanGesture } from "react-native-gesture-handler";
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useSharedValue, withSpring, withTiming } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { makeStyles } from "@/appearance";
import { useReduceMotion } from "@/lib/motion";
import { SHEET } from "@/phoneLayout";
import { closeDuration, drawerHeights, drawerRelease, drawerTakesDrag, SHEET_DRAG, type DrawerStop } from "./sheetMotion";

export { drawerHeights } from "./sheetMotion";

const OPEN_EASE = Easing.bezier(...SHEET.curve);
const CLOSE_EASE = Easing.bezier(...SHEET_DRAG.closeCurve);
const SCRIM_EASE = Easing.bezier(0.33, 1, 0.68, 1);
const SPRING = { stiffness: SHEET_DRAG.stiffness, damping: SHEET_DRAG.damping, mass: 1 } as const;

// Survey's browse panel (useMobileSheetMotion.js): it stands on the dock, opens
// at Standard, pulls to Full, and you drag it from anywhere on it. The drag
// moves the panel with translate only (its height is held at Full while the
// finger is down), so the list never reflows mid-drag. A pull inside a list
// that is scrolled down scrolls the list first; at its top the panel takes over.
export function PlanDrawer({ visible, title, onClose, tabs, children }: {
  visible: boolean; title: string; onClose: () => void; tabs: ReactNode; children: ReactNode;
}) {
  const styles = useStyles();
  const { height: windowHeight } = useWindowDimensions();
  const { top, bottom } = useSafeAreaInsets();
  const reduced = useReduceMotion();
  const [mounted, setMounted] = useState(visible);
  const [stop, setStop] = useState<"standard" | "full">("standard");
  const [keyboard, setKeyboard] = useState(0);
  const shown = useRef({ title, tabs, children });
  if (visible) shown.current = { title, tabs, children };
  const bounds = drawerHeights(windowHeight, top, bottom);

  const limits = useSharedValue(bounds);
  const height = useSharedValue(bounds.standard);
  const shift = useSharedValue(bounds.standard + 1);
  const scrim = useSharedValue(0);
  const fade = useSharedValue(1);
  const scrollY = useSharedValue(0);
  const at = useSharedValue<"standard" | "full">("standard");
  const drag = useSharedValue({ taking: false, base: 0, start: 0, last: 0, from: "standard" as "standard" | "full" });
  const motionOff = useSharedValue(reduced);
  const latest = useRef({ onClose, visible });
  latest.current = { onClose, visible };
  const closedByDrag = useRef(false);
  // Where the list starts in the panel: above it (the grip and the tabs) a
  // drag moves the panel; on the list a drag scrolls it (review 2, item 15).
  const listTop = useSharedValue(0);
  const closing = useRef(false);

  useEffect(() => { motionOff.value = reduced; }, [reduced, motionOff]);
  useEffect(() => {
    limits.value = bounds;
    if (!visible) return;
    // A rotation or a new safe area: keep the stop, at its new size.
    height.value = at.value === "full" ? bounds.full : bounds.standard;
    shift.value = 0;
  }, [bounds.full, bounds.standard, bounds.inset]); // eslint-disable-line react-hooks/exhaustive-deps

  function landed(next: "standard" | "full") { setStop(next); }
  function closedFromDrag() {
    closedByDrag.current = true;
    closing.current = false;
    setMounted(false);
    // A tap on the scrim may have closed it already: close once.
    if (latest.current.visible) latest.current.onClose();
  }
  function startClosing() { closing.current = true; }
  function tapOutside() {
    if (closing.current) return;
    latest.current.onClose();
  }

  /** Glide to a stop. Runs on either thread; the drag calls it with the finger's speed. */
  function settle(target: DrawerStop, velocity: number) {
    "worklet";
    const { standard, full } = limits.value;
    const showing = height.value - shift.value;
    height.value = full;
    shift.value = full - showing;
    if (target === "closed") {
      scheduleOnRN(startClosing);
      const ms = motionOff.value ? 0 : velocity > 0 ? closeDuration(showing, velocity) : SHEET.closeMs;
      scrim.value = withTiming(0, { duration: ms });
      shift.value = withTiming(full + 1, { duration: ms, easing: velocity > 0 ? CLOSE_EASE : OPEN_EASE }, done => {
        if (done) scheduleOnRN(closedFromDrag);
      });
      return;
    }
    const goal = target === "full" ? 0 : full - standard;
    at.value = target;
    const finish = (done?: boolean) => {
      "worklet";
      if (!done) return;
      if (target === "standard") {
        height.value = standard;
        shift.value = 0;
      }
      scheduleOnRN(landed, target);
    };
    if (motionOff.value) {
      shift.value = goal;
      finish(true);
    } else {
      shift.value = withSpring(goal, { ...SPRING, velocity }, finish);
    }
  }

  useEffect(() => {
    if (visible) {
      closedByDrag.current = false;
      closing.current = false;
      setMounted(true);
      setStop("standard");
      at.value = "standard";
      cancelAnimation(shift);
      height.value = bounds.standard;
      // Parked one height below, so the first frame paints nothing on screen.
      shift.value = bounds.standard + 1;
      shift.value = withTiming(0, { duration: reduced ? 0 : SHEET.openMs, easing: OPEN_EASE });
      scrim.value = withTiming(1, { duration: reduced ? 0 : SHEET_DRAG.scrimInMs, easing: SCRIM_EASE });
      return;
    }
    if (closedByDrag.current || !mounted) return;
    cancelAnimation(shift);
    const ms = reduced ? 0 : SHEET.closeMs;
    scrim.value = withTiming(0, { duration: ms });
    shift.value = withTiming(height.value + 1, { duration: ms, easing: OPEN_EASE }, done => {
      if (done) scheduleOnRN(setMounted, false);
    });
  }, [visible]); // eslint-disable-line react-hooks/exhaustive-deps

  // The tab's content cross-fades over 200ms; the panel itself stays put.
  const tab = shown.current.title;
  useEffect(() => {
    fade.value = reduced ? 1 : 0;
    fade.value = withTiming(1, { duration: reduced ? 0 : 200, easing: SCRIM_EASE });
    scrollY.value = 0;
  }, [tab]); // eslint-disable-line react-hooks/exhaustive-deps

  // A browse panel does not ride the keyboard: typing takes it to Full, the
  // keyboard slides over its lower part, and the list gets room to scroll the
  // last row above it. Both platforms (edge-to-edge Android does not resize).
  useEffect(() => {
    if (!visible) return;
    const showEvent = Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow";
    const hideEvent = Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide";
    const show = Keyboard.addListener(showEvent, event => {
      setKeyboard(Math.max(0, event.endCoordinates.height));
      if (at.value !== "full") settle("full", 0);
    });
    const hide = Keyboard.addListener(hideEvent, () => setKeyboard(0));
    return () => { show.remove(); hide.remove(); setKeyboard(0); };
  }, [visible]); // eslint-disable-line react-hooks/exhaustive-deps

  const pan = usePanGesture({
    enabled: visible,
    activeOffsetY: [-SHEET_DRAG.slop, SHEET_DRAG.slop],
    failOffsetX: [-SHEET_DRAG.slop, SHEET_DRAG.slop],
    onActivate: event => {
      cancelAnimation(shift);
      const { full } = limits.value;
      const showing = height.value - shift.value;
      height.value = full;
      shift.value = full - showing;
      // Survey: the list scrolls at both stops; the grip and tabs move the
      // panel, and a pull down with the list at its top closes or lowers it.
      const taking = drawerTakesDrag(event.y, listTop.value, scrollY.value, event.translationY);
      drag.value = { taking, base: event.translationY, start: showing, last: event.translationY, from: at.value };
    },
    onUpdate: event => {
      const state = drag.value;
      const moved = event.translationY;
      if (!state.taking) {
        // The list scrolls first; once it is at its top, a pull down moves the panel.
        drag.value = scrollY.value <= 0 && moved > state.last
          ? { ...state, taking: true, base: moved, last: moved }
          : { ...state, last: moved };
        return;
      }
      const { full } = limits.value;
      const showing = Math.max(0, Math.min(full, state.start - (moved - state.base)));
      shift.value = full - showing;
      drag.value = { ...state, last: moved };
    },
    onDeactivate: event => {
      const state = drag.value;
      const { standard, full } = limits.value;
      if (!state.taking) {
        settle(state.from, 0);
        return;
      }
      const showing = full - shift.value;
      const target = event.canceled ? state.from : drawerRelease({
        from: state.from, height: showing, travel: event.translationY - state.base,
        velocity: event.velocityY, standard, full,
      });
      settle(target, event.velocityY);
    },
  });

  const panelStyle = useAnimatedStyle(() => ({ height: height.value, transform: [{ translateY: shift.value }] }));
  const scrimStyle = useAnimatedStyle(() => ({ opacity: scrim.value }));
  const fadeStyle = useAnimatedStyle(() => ({ opacity: fade.value }));

  if (!visible && !mounted) return null;
  return <View style={[styles.overlay, { bottom: bounds.inset }]} pointerEvents={visible ? "box-none" : "none"}>
    <Animated.View style={[StyleSheet.absoluteFill, styles.scrim, scrimStyle]} pointerEvents="none" />
    <Pressable style={StyleSheet.absoluteFill} accessible={false} importantForAccessibility="no" onPress={tapOutside} />
    <GestureDetector gesture={pan}>
      <Animated.View style={[styles.panel, panelStyle]} accessibilityViewIsModal onAccessibilityEscape={onClose}>
        <Pressable accessibilityRole="button" accessibilityLabel={stop === "full" ? "Collapse panel" : "Expand panel"}
          onPress={() => settle(stop === "full" ? "standard" : "full", 0)} style={styles.handle}>
          <View style={styles.grip} />
        </Pressable>
        {shown.current.tabs}
        <Animated.View style={[styles.grow, fadeStyle]} onLayout={event => { listTop.value = event.nativeEvent.layout.y; }}>
          <ScrollView key={tab} simultaneousWith={pan} bounces={false} overScrollMode="never"
            keyboardShouldPersistTaps="handled" keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"}
            scrollEventThrottle={16} onScroll={event => { scrollY.value = event.nativeEvent.contentOffset.y; }}
            contentContainerStyle={[styles.content, { paddingBottom: SHEET.inset + Math.max(0, keyboard - bounds.inset) }]}>
            {shown.current.children}
          </ScrollView>
        </Animated.View>
      </Animated.View>
    </GestureDetector>
  </View>;
}

const useStyles = makeStyles(colors => ({
  overlay: { position: "absolute", top: 0, left: 0, right: 0, overflow: "hidden", justifyContent: "flex-end", zIndex: 49, elevation: 16 },
  scrim: { backgroundColor: "rgba(0,0,0,0.3)" },
  // Survey frames both sheet kinds the same way: an edge-coloured top line and
  // grip, and --shadow-sheet (0 -15px 38px rgba(0,0,0,.5)).
  panel: { backgroundColor: colors.paper, borderTopWidth: 1, borderLeftWidth: 1, borderRightWidth: 1, borderColor: colors.edge,
    borderTopLeftRadius: SHEET.radius, borderTopRightRadius: SHEET.radius, overflow: "hidden",
    shadowColor: "#000", shadowOpacity: 0.5, shadowRadius: 19, shadowOffset: { width: 0, height: -15 } },
  handle: { height: SHEET.handleRow, alignItems: "center", justifyContent: "center" },
  grip: { height: SHEET.handleHeight, width: SHEET.handleWidth, borderRadius: 2, backgroundColor: colors.edge },
  grow: { flex: 1 },
  content: { padding: SHEET.inset, gap: 12, maxWidth: 640, width: "100%" as const, alignSelf: "center" },
}));
