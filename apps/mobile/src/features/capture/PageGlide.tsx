import { cloneElement, isValidElement, useEffect, useRef, useState, type ReactNode } from "react";
import { Animated, Easing, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { useReduceMotion } from "@/lib/motion";
import { PAGE_GLIDE_MS, pageGlideDirection } from "./pageGlideMath";

const EASE_OUT = Easing.bezier(0.33, 1, 0.68, 1);
/** A floor switch is not a move along the pages: the new plan fades in. */
const FLOOR_FADE_MS = 220;

type Leaving = { key: string; node: ReactNode; direction: 1 | -1 };

/**
 * Survey's page move (utils/pageScrollGlide.js): Previous and Next, a typed
 * page and a thumbnail glide one screen over 250ms, easing out, whatever the
 * distance. Survey's pages scroll Down, so the next page comes up from below
 * while the one you leave goes up and out of view, both at once: one motion,
 * never hold then snap. Walkthru shows one page at a time, so the page you
 * leave is kept on screen (frozen, untouchable) only for the glide.
 * Reduce motion: the new page lands at once.
 */
export function PageGlide({ swapKey, order, group, leavingProps, style, children }: {
  /** Changes with each page (and floor). */
  swapKey: string;
  /** The page's place in the list: a higher one glides in from below. */
  order: number;
  /** Pages of one group glide; a change of group (a floor) fades. */
  group: string;
  /** Props laid over the leaving page, so it lets go of refs the new page takes. */
  leavingProps?: Record<string, unknown>;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const reduced = useReduceMotion();
  const [height, setHeight] = useState(0);
  const [progress] = useState(() => new Animated.Value(1));
  const [fade] = useState(() => new Animated.Value(1));
  const [shown, setShown] = useState<{ key: string; order: number; group: string; leaving: Leaving | null; fading: boolean }>(
    { key: swapKey, order, group, leaving: null, fading: false });
  const lastNode = useRef<ReactNode>(children);
  let state = shown;
  if (swapKey !== shown.key) {
    const direction = group === shown.group ? pageGlideDirection(shown.order, order) : 0;
    const glide = !reduced && height > 0 && direction !== 0;
    const previous = lastNode.current;
    state = {
      key: swapKey, order, group, fading: !reduced && !glide && group !== shown.group,
      leaving: glide ? {
        key: shown.key,
        node: leavingProps && isValidElement(previous) ? cloneElement(previous, leavingProps) : previous,
        direction,
      } : null,
    };
    // Park the layers before this frame paints, so the new page never shows
    // for a frame where it will land before it glides or fades there.
    if (state.leaving) progress.setValue(0);
    if (state.fading) fade.setValue(0);
    setShown(state);
  }
  lastNode.current = children;

  const leaving = state.leaving;
  useEffect(() => {
    if (!leaving) return;
    progress.setValue(0);
    const run = Animated.timing(progress, { toValue: 1, duration: PAGE_GLIDE_MS, easing: EASE_OUT, useNativeDriver: true });
    run.start(() => setShown(current => current.leaving === leaving ? { ...current, leaving: null } : current));
    return () => run.stop();
  }, [leaving, progress]);
  const fading = state.fading;
  const fadeKey = state.key;
  useEffect(() => {
    if (!fading) return;
    fade.setValue(0);
    const run = Animated.timing(fade, { toValue: 1, duration: FLOOR_FADE_MS, easing: EASE_OUT, useNativeDriver: true });
    run.start(() => setShown(current => current.key === fadeKey ? { ...current, fading: false } : current));
    return () => run.stop();
  }, [fading, fadeKey, fade]);

  const travel = leaving ? leaving.direction * height : 0;
  const layers: { key: string; node: ReactNode; leaving: boolean; style: object }[] = [];
  if (leaving) layers.push({ key: leaving.key, node: leaving.node, leaving: true,
    style: { transform: [{ translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [0, -travel] }) }] } });
  layers.push({ key: state.key, node: children, leaving: false,
    style: leaving ? { transform: [{ translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [travel, 0] }) }] }
      : fading ? { opacity: fade } : {} });
  return <View style={[styles.frame, style]} onLayout={event => setHeight(event.nativeEvent.layout.height)}>
    {layers.map(layer => <Animated.View key={layer.key} pointerEvents={layer.leaving ? "none" : "auto"}
      accessibilityElementsHidden={layer.leaving} importantForAccessibility={layer.leaving ? "no-hide-descendants" : "auto"}
      style={[StyleSheet.absoluteFill, layer.style]}>
      {layer.node}
    </Animated.View>)}
  </View>;
}

const styles = StyleSheet.create({
  frame: { flex: 1, overflow: "hidden" },
});
