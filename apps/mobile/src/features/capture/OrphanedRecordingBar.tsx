import { useEffect, useState } from "react";
import { Alert, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { fonts } from "@/theme";
import { makeStyles } from "@/appearance";
import { activeAudioCapture, orphanedActiveTake } from "./activeAudioCapture";

/**
 * Shown on any screen while a take is still recording but the capture screen
 * that owns its Stop control is gone (sign-out or account change while Stop
 * failed). Stopping here saves the take for its owner.
 */
export function OrphanedRecordingBar({
  sessionUserId,
  walkthroughId,
}: {
  sessionUserId: string | null;
  walkthroughId: string | null;
}) {
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const [snapshot, setSnapshot] = useState(() => activeAudioCapture.getSnapshot());
  useEffect(
    () =>
      activeAudioCapture.subscribe(() => {
        setSnapshot(activeAudioCapture.getSnapshot());
      }),
    [],
  );
  const take = orphanedActiveTake(snapshot, { sessionUserId, walkthroughId });
  if (!take) return null;

  async function stop() {
    const result = await activeAudioCapture.stopAndKeepIfRecording();
    if (result && !result.ok) {
      Alert.alert(result.alert ?? "Recording could not be stopped. Try tapping Stop again.");
    }
  }

  return (
    <View style={[styles.bar, { paddingTop: insets.top + 8 }]} accessibilityRole="alert">
      <Text style={styles.label}>A recording is still on.</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Stop recording"
        accessibilityState={{ busy: snapshot.stopping }}
        disabled={snapshot.stopping}
        onPress={() => void stop()}
        style={({ pressed }) => [styles.button, pressed && styles.buttonPressed]}
      >
        <Text style={styles.buttonLabel}>Stop</Text>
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
    borderColor: colors.ruleStrong,
  },
  label: { flex: 1, color: colors.ink, fontFamily: fonts.medium, fontSize: 13 },
  button: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 2,
    backgroundColor: colors.accent,
  },
  buttonPressed: { backgroundColor: colors.accentPressed },
  buttonLabel: { color: colors.onAccent, fontFamily: fonts.semibold, fontSize: 13 },
}));
