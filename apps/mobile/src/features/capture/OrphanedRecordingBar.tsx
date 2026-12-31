import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { toast } from "@/components/toastStore";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { fonts } from "@/theme";
import { makeStyles } from "@/appearance";
import { activeAudioCapture, orphanedActiveTake } from "./activeAudioCapture";

/**
 * Shown while a take is still recording and no screen shows a Stop for it
 * (sign-out or account change while Stop failed, another walk or the camera
 * is open). Stopping here saves the take for its owner. AppShell renders one
 * at the top of every screen; full-screen modals render their own.
 */
export function OrphanedRecordingBar() {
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
  const take = orphanedActiveTake(snapshot);
  if (!take) return null;

  async function stop() {
    const result = await activeAudioCapture.stopAndKeepIfRecording();
    if (result && !result.ok) {
      toast.error(result.alert ?? "Recording could not be stopped. Try tapping Stop again.");
    }
  }

  return (
    <View style={[styles.bar, { paddingTop: insets.top + 8 }]} accessibilityRole="alert">
      <Text style={styles.label}>
        {take.pausedAtMs === null ? "A recording is still on." : "A recording is paused."}
      </Text>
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
