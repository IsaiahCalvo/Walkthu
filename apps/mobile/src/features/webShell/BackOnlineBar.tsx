import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import NetInfo from "@react-native-community/netinfo";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { fonts } from "@/theme";
import { makeStyles } from "@/appearance";
import { phoneIsBackOnline } from "./shellOffline";

/**
 * Shown over the phone's own screens, which opened because the web screens
 * couldn't load offline, once the phone is back online (KAL-966 phase B2).
 * Waits while the "A recording is still on" bar holds the top (App.tsx).
 */
export function BackOnlineBar({ onOpenFullApp }: { onOpenFullApp: () => void }) {
  const styles = useStyles();
  const insets = useSafeAreaInsets();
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

/** True once the phone is online again while its own screens stand in. */
export function useBackOnline(standingIn: boolean): boolean {
  const [online, setOnline] = useState(false);
  useEffect(() => {
    if (!standingIn) return;
    const stop = NetInfo.addEventListener((state) => setOnline(phoneIsBackOnline(state)));
    return () => { stop(); setOnline(false); };
  }, [standingIn]);
  return standingIn && online;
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
