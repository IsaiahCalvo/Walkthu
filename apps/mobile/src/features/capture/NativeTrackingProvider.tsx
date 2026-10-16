import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { ArcoreIndoorSession } from "./ArcoreIndoorSession";
import { BasaltIndoorSession } from "./BasaltIndoorSession";
import type { NativeViewerProviderPortProps } from "./NativeViewerHostBridge";

/** One request chooses one camera owner. Changing sources requires closing the
 * request; each native broker still proves its own actual camera release. */
export function NativeTrackingProvider({ request, onEvent, onClose }: NativeViewerProviderPortProps) {
  const [choice, setChoice] = useState<"basalt" | "arcore" | null>(null);
  if (choice === "basalt") return <BasaltIndoorSession ownerScope={request.requestId} onEvent={onEvent} onClose={onClose} />;
  if (choice === "arcore") return <ArcoreIndoorSession ownerScope={request.requestId} locationAuthority="external-viewer"
    allowConditionalSdkPlane onEvent={onEvent} onClose={onClose} />;
  return <View style={styles.root}>
    <Text>Choose camera motion</Text>
    <Text style={styles.hint}>Experimental estimates need two position confirmations on the plan. Accuracy is unknown.</Text>
    <Pressable accessibilityRole="button" onPress={() => setChoice("basalt")} style={styles.button}><Text>Open-source camera motion</Text></Pressable>
    <Pressable accessibilityRole="button" onPress={() => setChoice("arcore")} style={styles.button}><Text>ARCore camera motion</Text></Pressable>
    <Pressable accessibilityRole="button" onPress={onClose}><Text>Cancel camera motion</Text></Pressable>
  </View>;
}
const styles = StyleSheet.create({ root: { padding: 12, gap: 8 }, hint: { fontSize: 12 }, button: { padding: 10, borderWidth: 1, borderColor: "#9ca3af", borderRadius: 8 } });
