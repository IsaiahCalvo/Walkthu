import { cloneElement, isValidElement, useEffect, useRef, useState, type ReactNode } from "react";
import { Animated, Easing, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { useReduceMotion } from "@/lib/motion";
import { PAGE_GLIDE_MS, carryOnGlide, freshGlide, pageGlideDirection, pageGlideEase, type PageGlidePath } from "./pageGlideMath";

const EASE_OUT = Easing.bezier(0.33, 1, 0.68, 1);
/** A floor switch is not a move along the pages: the new plan fades in. */
const FLOOR_FADE_MS = 220;

/** The pages gliding out (each with its node, frozen) and the path every page takes. */
type Glide = { nodes: Record<string, ReactNode>; path: PageGlidePath };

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
  const [shown, setShown] = useState<{ key: string; order: number; group: string; glide: Glide | null; fading: boolean }>(
    { key: swapKey, order, group, glide: null, fading: false });
  const lastNode = useRef<ReactNode>(children);
  /** When the running glide started, to know where it has got to. */
  const glideStart = useRef(0);
  let state = shown;
  if (swapKey !== shown.key) {
    const direction = group === shown.group ? pageGlideDirection(shown.order, order) : 0;
    const glide = !reduced && height > 0 && direction !== 0;
    const previous = lastNode.current;
    // A move during a glide carries on from where the pages are (Survey).
    const running = shown.glide;
    const path = !glide ? null : running
      ? carryOnGlide(running.path, shown.key, pageGlideEase((Date.now() - glideStart.current) / PAGE_GLIDE_MS),
        swapKey, direction, height)
      : freshGlide(shown.key, direction, height);
    const nodes: Record<string, ReactNode> = { ...running?.nodes,
      [shown.key]: leavingProps && isValidElement(previous) ? cloneElement(previous, leavingProps) : previous };
    state = {
      key: swapKey, order, group, fading: !reduced && !glide && group !== shown.group,
      glide: path ? { path, nodes: Object.fromEntries(path.leaving.map(layer => [layer.key, nodes[layer.key]])) } : null,
    };
    // Park the layers before this frame paints, so the new page never shows
    // for a frame where it will land before it glides or fades there.
    if (state.glide) progress.setValue(0);
    if (state.fading) fade.setValue(0);
    setShown(state);
  }
  lastNode.current = children;

  const glide = state.glide;
  useEffect(() => {
    if (!glide) return;
    progress.setValue(0);
    glideStart.current = Date.now();
    const run = Animated.timing(progress, { toValue: 1, duration: PAGE_GLIDE_MS, easing: EASE_OUT, useNativeDriver: true });
    run.start(() => setShown(current => current.glide === glide ? { ...current, glide: null } : current));
    return () => run.stop();
  }, [glide, progress]);
  const fading = state.fading;
  const fadeKey = state.key;
  useEffect(() => {
    if (!fading) return;
    fade.setValue(0);
    const run = Animated.timing(fade, { toValue: 1, duration: FLOOR_FADE_MS, easing: EASE_OUT, useNativeDriver: true });
    run.start(() => setShown(current => current.key === fadeKey ? { ...current, fading: false } : current));
    return () => run.stop();
  }, [fading, fadeKey, fade]);

  const slide = (from: number, to: number) => ({ transform: [{ translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [from, to] }) }] });
  const layers: { key: string; node: ReactNode; leaving: boolean; style: object }[] = [];
  for (const layer of glide?.path.leaving ?? []) {
    layers.push({ key: layer.key, node: glide!.nodes[layer.key], leaving: true, style: slide(layer.from, layer.to) });
  }
  layers.push({ key: state.key, node: children, leaving: false,
    style: glide ? slide(glide.path.incomingFrom, 0) : fading ? { opacity: fade } : {} });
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
