import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import NetInfo from "@react-native-community/netinfo";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { fonts } from "@/theme";
import { makeStyles } from "@/appearance";
import { activeAudioCapture, orphanedActiveTake } from "@/features/capture/activeAudioCapture";
import { phoneIsBackOnline } from "./shellOffline";

/**
 * Shown over the phone's own screens, which opened because the web screens
 * couldn't load offline, once the phone is back online (KAL-966 phase B2).
 * Waits while the "A recording is still on" bar holds the top.
 */
export function BackOnlineBar({ onOpenFullApp }: { onOpenFullApp: () => void }) {
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const [online, setOnline] = useState(false);
  const [orphan, setOrphan] = useState(() => orphanedActiveTake(activeAudioCapture.getSnapshot()) !== null);
  useEffect(() => NetInfo.addEventListener((state) => setOnline(phoneIsBackOnline(state))), []);
  useEffect(
    () =>
      activeAudioCapture.subscribe(() => {
        setOrphan(orphanedActiveTake(activeAudioCapture.getSnapshot()) !== null);
      }),
    [],
  );
  if (!online || orphan) return null;
  return (
    <View style={[styles.bar, { paddingTop: insets.top + 8 }]}>
      <Text style={styles.label}>You’re back online.</Text>
      <Pressable
        accessibilityRole="button"
        onPress={onOpenFullApp}
        style={({ pressed }) => [styles.button, pressed && styles.buttonPressed]}
      >
        <Text style={styles.buttonLabel}>Open full app</Text>
      </Pressable>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  bar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 16,
    paddingBottom: 8,
    backgroundColor: colors.paper,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: colors.rule,
  },
  label: { flex: 1, color: colors.ink, fontFamily: fonts.medium, fontSize: 13 },
  button: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 6,
    backgroundColor: colors.accent,
  },
  buttonPressed: { backgroundColor: colors.accentPressed },
  buttonLabel: { color: colors.onAccent, fontFamily: fonts.semibold, fontSize: 13 },
}));
