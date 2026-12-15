import { useEffect, useRef, useState, type ReactNode } from "react";
import { Animated, Easing, Keyboard, PanResponder, Platform, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { makeStyles } from "@/appearance";
import { useReduceMotion } from "@/lib/motion";
import { SHEET, VIEWER } from "@/phoneLayout";

export function drawerHeights(windowHeight: number, top: number, bottom: number, keyboard: number) {
  const dock = VIEWER.dockBar + VIEWER.dockMinInset + bottom;
  const inset = Math.max(dock, keyboard);
  const full = Math.max(0, windowHeight - top - 18 - inset);
  return { inset, standard: Math.min(448, full, Math.max(0, Math.round((windowHeight - top - inset) * 0.66))), full };
}

// Like Survey, the dock stays usable and the tab row stays still as the panel scrolls.
export function PlanDrawer({ visible, title, onClose, tabs, children }: {
  visible: boolean; title: string; onClose: () => void; tabs: ReactNode; children: ReactNode;
}) {
  const styles = useStyles();
  const { height } = useWindowDimensions();
  const { top, bottom } = useSafeAreaInsets();
  const reduced = useReduceMotion();
  const [keyboard, setKeyboard] = useState(0);
  const [mounted, setMounted] = useState(visible);
  const [full, setFull] = useState(false);
  const [slide] = useState(() => new Animated.Value(0));
  const [size] = useState(() => new Animated.Value(0));
  const [fade] = useState(() => new Animated.Value(1));
  const shown = useRef({ title, tabs, children });
  if (visible) shown.current = { title, tabs, children };
  const bounds = drawerHeights(height, top, bottom, keyboard);
  const target = full || keyboard ? bounds.full : bounds.standard;
  useEffect(() => {
    if (!visible || Platform.OS !== "ios") return;
    const show = Keyboard.addListener("keyboardWillChangeFrame", e => setKeyboard(Math.max(0, height - e.endCoordinates.screenY)));
    const hide = Keyboard.addListener("keyboardWillHide", () => setKeyboard(0));
    return () => { show.remove(); hide.remove(); setKeyboard(0); };
  }, [visible, height]);
  useEffect(() => {
    if (visible) {
      setMounted(true);
      setFull(false);
      size.setValue(bounds.standard);
    }
    const transition = Animated.timing(slide, { toValue: visible ? 1 : 0, useNativeDriver: true,
      duration: reduced ? 0 : visible ? SHEET.openMs : SHEET.closeMs, easing: Easing.bezier(...SHEET.curve) });
    transition.start(({ finished }) => { if (!visible && finished) setMounted(false); });
    return () => transition.stop();
  }, [visible, reduced, slide, size]);
  useEffect(() => {
    if (visible) size.setValue(target);
  }, [target, size, visible]);
  const tab = shown.current.title;
  useEffect(() => {
    fade.setValue(reduced ? 1 : 0);
    const swap = Animated.timing(fade, { toValue: 1, duration: reduced ? 0 : 200,
      easing: Easing.bezier(0.33, 1, 0.68, 1), useNativeDriver: true });
    swap.start();
    return () => swap.stop();
  }, [tab, reduced, fade]);
  const latest = useRef({ full, bounds, target, onClose, reduced });
  latest.current = { full, bounds, target, onClose, reduced };
  function settle(expand: boolean) {
    const now = latest.current;
    Animated.timing(size, { toValue: expand ? now.bounds.full : now.bounds.standard,
      duration: now.reduced ? 0 : 260, easing: Easing.bezier(...SHEET.curve), useNativeDriver: false })
      .start(({ finished }) => { if (finished) setFull(expand); });
  }
  const [drag] = useState(() => PanResponder.create({
    onMoveShouldSetPanResponderCapture: (_, g) => Math.abs(g.dy) > 6 && Math.abs(g.dy) > Math.abs(g.dx),
    onPanResponderGrant: () => size.stopAnimation(),
    onPanResponderMove: (_, g) => size.setValue(Math.max(0, Math.min(latest.current.bounds.full, latest.current.target - g.dy))),
    onPanResponderTerminate: () => settle(latest.current.full),
    onPanResponderRelease: (_, g) => {
      const travel = g.dy + g.vy * 180;
      if (travel > 48 && !latest.current.full) latest.current.onClose();
      else settle(Math.abs(travel) < 36 ? latest.current.full : travel < 0);
    },
  }));
  if (!visible && !mounted) return null;
  return <View style={[styles.overlay, { bottom: bounds.inset }]} pointerEvents={visible ? "auto" : "none"} onAccessibilityEscape={onClose}>
    <Animated.View style={[StyleSheet.absoluteFill, styles.scrim, { opacity: slide }]} />
    <Pressable style={StyleSheet.absoluteFill} accessibilityRole="button" accessibilityLabel="Close panel" onPress={onClose} />
    <Animated.View style={{ transform: [{ translateY: slide.interpolate({ inputRange: [0, 1], outputRange: [target, 0] }) }] }}>
      <Animated.View style={[styles.panel, { height: size, maxHeight: bounds.full }]}>
      <View {...drag.panHandlers}>
        <Pressable accessibilityRole="button" accessibilityLabel={full ? "Collapse panel" : "Expand panel"}
          onPress={() => settle(!full)} style={styles.handle}><View style={styles.grip} /></Pressable>
        {shown.current.tabs}
      </View>
      <Animated.View style={{ flex: 1, opacity: fade }}>
        <ScrollView key={tab} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
          contentContainerStyle={styles.content}>{shown.current.children}</ScrollView>
      </Animated.View>
      </Animated.View>
    </Animated.View>
  </View>;
}

const useStyles = makeStyles(colors => ({
  overlay: { position: "absolute", top: 0, left: 0, right: 0, overflow: "hidden", justifyContent: "flex-end", zIndex: 49, elevation: 16 },
  scrim: { backgroundColor: "rgba(0,0,0,0.3)" },
  panel: { backgroundColor: colors.paper, borderTopWidth: 1, borderColor: colors.ruleStrong,
    borderTopLeftRadius: SHEET.radius, borderTopRightRadius: SHEET.radius, overflow: "hidden" },
  handle: { height: SHEET.handleRow, alignItems: "center", justifyContent: "center" },
  grip: { height: SHEET.handleHeight, width: SHEET.handleWidth, borderRadius: 2, backgroundColor: colors.inkMuted },
  content: { padding: SHEET.inset, gap: 12, maxWidth: 640, width: "100%", alignSelf: "center" },
}));
