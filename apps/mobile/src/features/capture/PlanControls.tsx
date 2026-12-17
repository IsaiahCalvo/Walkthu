import { useEffect, useMemo, useRef, useState, type ComponentRef, type ReactNode } from "react";
import { Animated, Easing, PanResponder, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from "react-native";
import { makeStyles, useTheme } from "@/appearance";
import { useReduceMotion } from "@/lib/motion";
import { sliderValue, trackX } from "./sliderValue";

// A slider that keeps its own drag (a sheet swipe never takes it): 4pt track,
// accent fill, a 16pt thumb, 44pt to touch. `onCommit` runs on release.
export function PlanSlider({ value, min, max, step, label, onChange, onCommit, valueText, track }: {
  value: number; min: number; max: number; step?: number; label: string;
  onChange: (value: number) => void; onCommit?: (value: number) => void; valueText?: string;
  /** Paint the track instead of the accent fill (the hue strip). */
  track?: ReactNode;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const [width, setWidth] = useState(0);
  const latest = useRef({ width, min, max, step, onChange, onCommit, value });
  latest.current = { width, min, max, step, onChange, onCommit, value };
  const host = useRef<ComponentRef<typeof View>>(null);
  const responder = useMemo(() => {
    let last = 0;
    // The slider's left edge in the window, measured as the finger lands: a
    // touch on the track or the hue strip reports locationX against that
    // child, not the slider, so only pageX is trusted (review 2, item 13).
    let left: number | null = null;
    let pending: number | null = null;
    const at = (pageX: number) => {
      if (left === null) { pending = pageX; return; }
      const { width: w, min: lo, max: hi, step: s } = latest.current;
      last = sliderValue(trackX(pageX, left), w, lo, hi, s);
      latest.current.onChange(last);
    };
    const end = () => {
      if (left !== null) latest.current.onCommit?.(last);
      left = null;
      pending = null;
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: event => {
        left = null;
        last = latest.current.value;
        pending = event.nativeEvent.pageX;
        const node = host.current;
        if (!node?.measureInWindow) return;
        node.measureInWindow(x => {
          left = x;
          if (pending !== null) at(pending);
          pending = null;
        });
      },
      onPanResponderMove: (_event, gesture) => at(gesture.moveX),
      onPanResponderRelease: end,
      onPanResponderTerminate: end,
    });
  }, []);
  const ratio = max > min ? Math.min(1, Math.max(0, (value - min) / (max - min))) : 0;
  const nudge = step || (max - min) / 20;
  return <View accessible accessibilityRole="adjustable" accessibilityLabel={label}
    accessibilityValue={{ min, max, now: value, text: valueText }}
    accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
    onAccessibilityAction={event => {
      const delta = nudge * (event.nativeEvent.actionName === "increment" ? 1 : -1);
      const next = Math.min(max, Math.max(min, value + delta));
      onChange(next);
      onCommit?.(next);
    }}
    ref={host} collapsable={false} style={styles.slider} {...responder.panHandlers}>
    <View onLayout={(event: LayoutChangeEvent) => setWidth(event.nativeEvent.layout.width)} style={styles.track}>
      {track ?? <View style={[styles.fill, { width: `${ratio * 100}%`, backgroundColor: colors.accent }]} />}
    </View>
    <View pointerEvents="none" style={[styles.thumb, { left: 14 + ratio * width - 8 }]} />
  </View>;
}


const useStyles = makeStyles(colors => ({
  slider: { height: 44, justifyContent: "center", paddingHorizontal: 14 },
  track: { height: 4, borderRadius: 2, backgroundColor: colors.paperRaised2, overflow: "hidden" },
  fill: { height: 4 },
  thumb: { position: "absolute", top: 14, width: 16, height: 16, borderRadius: 8, backgroundColor: colors.ink,
    borderWidth: 2, borderColor: colors.paper, shadowColor: "#000", shadowOpacity: 0.35, shadowRadius: 2,
    shadowOffset: { width: 0, height: 1 }, elevation: 2 },
}));

/**
 * Survey's panel-to-panel swap (useMobileSheetMotion "PANEL TO PANEL"): the
 * sheet stays where it is, the old content goes and the new content fades in
 * over 200ms ease out. Give it a new `swapKey` for each panel.
 */
export function FadeSwap({ swapKey, children, style, ms = 200 }: { swapKey: string; children: ReactNode; style?: StyleProp<ViewStyle>; ms?: number }) {
  const reduced = useReduceMotion();
  const [fade] = useState(() => new Animated.Value(1));
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    fade.setValue(reduced ? 1 : 0);
    const run = Animated.timing(fade, { toValue: 1, duration: reduced ? 0 : ms, easing: Easing.bezier(0.33, 1, 0.68, 1), useNativeDriver: true });
    run.start();
    return () => run.stop();
  }, [swapKey, reduced, fade, ms]);
  return <Animated.View style={[{ opacity: fade, gap: 12 }, style]}>{children}</Animated.View>;
}
