import { View } from "react-native";
import { useTheme } from "@/appearance";

/**
 * Grey rows the size of the real ones while a list loads (SUITE-RULES "Show
 * the frame at once"): never a blank or a word. No shimmer, so Reduce motion
 * has nothing to stop.
 */
export function SkeletonRows({ count = 3, height = 44, label = "Loading" }: { count?: number; height?: number; label?: string }) {
  const { colors } = useTheme();
  return <View accessible accessibilityLabel={label} accessibilityRole="progressbar" style={{ gap: 8 }}>
    {Array.from({ length: count }, (_, row) =>
      <View key={row} style={{ height, borderRadius: 6, backgroundColor: colors.paperRaised, opacity: 1 - row * 0.2 }} />)}
  </View>;
}
