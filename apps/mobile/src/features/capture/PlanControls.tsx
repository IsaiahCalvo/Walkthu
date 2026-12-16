import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Animated, Easing, PanResponder, Pressable, Text, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from "react-native";
import { makeStyles, useTheme } from "@/appearance";
import { fonts } from "@/theme";
import { useReduceMotion } from "@/lib/motion";
import { sliderValue } from "./sliderValue";

// Survey's segmented control (.mobile-tool-sheet__seg): one well with 2pt
// padding and gap, 28pt segments in 600 12 text-3; the chosen segment is
// raised-2 with a small shadow, in text-1. Each segment reaches 44pt to touch.
export function Segmented<T extends string>({ value, options, onChange, label, style, disabled }: {
  value: T; options: readonly (T | { value: T; label: string })[]; onChange: (value: T) => void;
  label: string; style?: StyleProp<ViewStyle>; disabled?: boolean;
}) {
  const styles = useStyles();
  return <View accessibilityRole="radiogroup" accessibilityLabel={label} style={[styles.well, style]}>
    {options.map(entry => {
      const option = typeof entry === "string" ? { value: entry, label: entry } : entry;
      const chosen = option.value === value;
      return <Pressable key={option.value} accessibilityRole="radio" accessibilityLabel={option.label}
        accessibilityState={{ selected: chosen, checked: chosen, disabled }} disabled={disabled} hitSlop={{ top: 8, bottom: 8 }}
        onPress={() => { if (!chosen) onChange(option.value); }}
        style={({ pressed }) => [styles.segment, chosen && styles.chosen, pressed && !chosen && styles.pressed]}>
        <Text numberOfLines={1} style={[styles.word, chosen && styles.wordChosen]}>{option.label}</Text>
      </Pressable>;
    })}
  </View>;
}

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
  const responder = useMemo(() => {
    let last = 0;
    let startX = 0;
    const at = (x: number) => {
      const { width: w, min: lo, max: hi, step: s } = latest.current;
      last = sliderValue(x, w, lo, hi, s);
      latest.current.onChange(last);
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: event => { startX = event.nativeEvent.locationX - 14; at(startX); },
      onPanResponderMove: (_event, gesture) => at(startX + gesture.dx),
      onPanResponderRelease: () => latest.current.onCommit?.(last),
      onPanResponderTerminate: () => latest.current.onCommit?.(last),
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
    style={styles.slider} {...responder.panHandlers}>
    <View onLayout={(event: LayoutChangeEvent) => setWidth(event.nativeEvent.layout.width)} style={styles.track}>
      {track ?? <View style={[styles.fill, { width: `${ratio * 100}%`, backgroundColor: colors.accent }]} />}
    </View>
    <View pointerEvents="none" style={[styles.thumb, { left: 14 + ratio * width - 8 }]} />
  </View>;
}


const useStyles = makeStyles(colors => ({
  well: { flexDirection: "row", padding: 2, gap: 2, borderRadius: 8, backgroundColor: colors.paperDeep, alignSelf: "stretch" },
  segment: { flex: 1, minHeight: 28, alignItems: "center", justifyContent: "center", paddingHorizontal: 8, borderRadius: 6 },
  chosen: { backgroundColor: colors.paperRaised2, shadowColor: "#000", shadowOpacity: 0.3, shadowRadius: 2,
    shadowOffset: { width: 0, height: 1 }, elevation: 1 },
  pressed: { backgroundColor: colors.pressed },
  word: { fontFamily: fonts.semibold, fontSize: 12, color: colors.inkMuted },
  wordChosen: { color: colors.ink },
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
export function FadeSwap({ swapKey, children, style }: { swapKey: string; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const reduced = useReduceMotion();
  const [fade] = useState(() => new Animated.Value(1));
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    fade.setValue(reduced ? 1 : 0);
    const run = Animated.timing(fade, { toValue: 1, duration: reduced ? 0 : 200, easing: Easing.bezier(0.33, 1, 0.68, 1), useNativeDriver: true });
    run.start();
    return () => run.stop();
  }, [swapKey, reduced, fade]);
  return <Animated.View style={[{ opacity: fade, gap: 12 }, style]}>{children}</Animated.View>;
}
