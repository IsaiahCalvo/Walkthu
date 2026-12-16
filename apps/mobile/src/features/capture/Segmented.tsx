import { Pressable, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { makeStyles } from "@/appearance";
import { fonts } from "@/theme";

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

const useStyles = makeStyles(colors => ({
  well: { flexDirection: "row", padding: 2, gap: 2, borderRadius: 8, backgroundColor: colors.paperDeep, alignSelf: "stretch" },
  segment: { flex: 1, minHeight: 28, alignItems: "center", justifyContent: "center", paddingHorizontal: 8, borderRadius: 6 },
  chosen: { backgroundColor: colors.paperRaised2, shadowColor: "#000", shadowOpacity: 0.3, shadowRadius: 2,
    shadowOffset: { width: 0, height: 1 }, elevation: 1 },
  pressed: { backgroundColor: colors.pressed },
  word: { fontFamily: fonts.semibold, fontSize: 12, color: colors.inkMuted },
  wordChosen: { color: colors.ink },
}));
