import { Text, type StyleProp, type TextStyle } from "react-native";

export function DashboardSyncStatus({
  message,
  style,
}: {
  message: string | null;
  style?: StyleProp<TextStyle>;
}) {
  if (!message) return null;

  return (
    <Text
      accessibilityLiveRegion="polite"
      accessibilityRole="alert"
      accessible
      style={style}
    >
      {message}
    </Text>
  );
}
