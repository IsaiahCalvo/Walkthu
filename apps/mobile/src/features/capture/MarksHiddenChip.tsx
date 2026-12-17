import { useEffect, useState } from "react";
import { Animated, Easing, Pressable, Text } from "react-native";
import { makeStyles } from "@/appearance";
import { useReduceMotion } from "@/lib/motion";
import { fonts, radii, shadowsFor } from "@/theme";

// Survey's "Marks hidden" notice (components/MarksHiddenChip.jsx,
// styles/marksHidden.css): while Hide marks is on, the toast's card stands
// centred over the bottom of the plan, "Marks hidden" with Show as the calm
// underlined link, so the plan never looks empty with no way back. It comes
// in like a toast (8pt up, 150ms ease out).
export function MarksHiddenChip({ bottom, show }: { bottom: number; show: () => void }) {
  const styles = useStyles();
  const reduced = useReduceMotion();
  const [enter] = useState(() => new Animated.Value(reduced ? 1 : 0));
  useEffect(() => {
    Animated.timing(enter, { toValue: 1, duration: reduced ? 0 : 150, easing: Easing.bezier(0.33, 1, 0.68, 1), useNativeDriver: true }).start();
  }, [enter, reduced]);
  return <Animated.View accessibilityRole="text" accessibilityLiveRegion="polite" pointerEvents="box-none"
    style={[styles.chip, { bottom, opacity: enter,
      transform: [{ translateY: enter.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) }] }]}>
    <Text style={styles.words}>Marks hidden</Text>
    <Pressable accessibilityRole="button" accessibilityLabel="Show marks" hitSlop={{ top: 14, bottom: 14, left: 12, right: 12 }} onPress={show}>
      <Text style={styles.link}>Show</Text>
    </Pressable>
  </Animated.View>;
}

const useStyles = makeStyles(colors => ({
  chip: { position: "absolute", alignSelf: "center", zIndex: 4, flexDirection: "row", alignItems: "center", gap: 16,
    paddingVertical: 9, paddingHorizontal: 14, backgroundColor: colors.paper, borderWidth: 1, borderColor: colors.rule,
    borderRadius: radii.card, ...shadowsFor(colors).toast },
  words: { fontFamily: fonts.medium, fontSize: 13, lineHeight: 19, color: colors.ink },
  link: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 19, color: colors.inkSoft, textDecorationLine: "underline" },
}));
