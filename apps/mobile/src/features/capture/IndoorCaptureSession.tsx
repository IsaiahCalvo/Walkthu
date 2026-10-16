import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppState, Pressable, StyleSheet, Text, View } from "react-native";
import { Camera } from "expo-camera";
import { getIndoorCaptureView, type IndoorCaptureViewHandle } from "../../../modules/walkthu-indoor-capture";
import { IndoorCaptureController, type IndoorCaptureProcessor, type IndoorCaptureSnapshot } from "./indoor-capture-controller";

/** Mount exclusively with media capture. No native view/permission is started by rendering. */
export function IndoorCaptureSession({ processor, onClose }: { processor?: IndoorCaptureProcessor; onClose(): void }) {
  const [NativeView, setNativeView] = useState<ReturnType<typeof getIndoorCaptureView>>(null);
  const available = useRef(false);
  const [rendered, setRendered] = useState<{ owner: IndoorCaptureController; snapshot: IndoorCaptureSnapshot } | null>(null);
  const controller = useMemo(() => {
    const next: IndoorCaptureController = new IndoorCaptureController({ available: () => available.current,
      requestPermission: () => Camera.requestCameraPermissionsAsync(), processor,
      onChange: snapshot => setRendered({ owner: next, snapshot }) });
    return next;
  }, [processor]);
  const snapshot = rendered?.owner === controller ? rendered.snapshot : controller.snapshot();
  useEffect(() => {
    let view: ReturnType<typeof getIndoorCaptureView> = null;
    try { view = getIndoorCaptureView(); } catch { /* Missing native capability stays unavailable. */ }
    available.current = view !== null;
    // A component constructor is a state value, not a state-updater function.
    setNativeView(() => view);
    controller.setMounted(true);
    controller.setAppActive(AppState.currentState === "active");
    const subscription = AppState.addEventListener("change", state => controller.setAppActive(state === "active"));
    return () => { subscription.remove(); controller.setMounted(false); available.current = false; };
  }, [controller]);
  const ticket = snapshot.generation;
  const attach = useCallback((value: IndoorCaptureViewHandle | null) => { controller.setTransport(ticket, value); }, [controller, ticket]);
  const stop = () => controller.stop();
  const close = () => { controller.stop("closed"); onClose(); };
  return (
    <View style={styles.container}>
      {snapshot.active && NativeView ? (
        <NativeView style={styles.preview} active pixelsEnabled={snapshot.pixelsEnabled}
          ref={attach}
          onCaptureStatus={event => controller.status(ticket, event.nativeEvent)}
          onFrame={event => { void controller.receiveFrame(ticket, event.nativeEvent); }}
          onImu={event => { void controller.receiveImu(ticket, event.nativeEvent); }} />
      ) : null}
      <View style={styles.panel}>
        <Text style={styles.title}>Indoor sources · position unavailable</Text>
        <Text style={styles.status}>
          {NativeView ? `${snapshot.phase} · ${snapshot.featureCount} features · ${snapshot.imuSamplesReceived} IMU samples received` : "Indoor capture unavailable in this build"}
        </Text>
        <View style={styles.controls}>
          {snapshot.active || snapshot.phase === "permission" ? (
            <Pressable accessibilityRole="button" onPress={stop} style={styles.button}><Text style={styles.buttonText}>Stop sources</Text></Pressable>
          ) : NativeView ? (
            <Pressable accessibilityRole="button" onPress={() => { void controller.start(); }} style={styles.button}><Text style={styles.buttonText}>Start sources</Text></Pressable>
          ) : null}
          <Pressable accessibilityRole="button" onPress={close} style={styles.secondary}><Text>Close</Text></Pressable>
        </View>
      </View>
    </View>
  );
}
const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#101318" }, preview: { flex: 1 },
  panel: { padding: 16, gap: 10 }, title: { color: "#fff", fontWeight: "600" }, status: { color: "#c2c8d0", fontSize: 12 },
  controls: { flexDirection: "row", gap: 10 }, button: { backgroundColor: "#2563eb", padding: 12, borderRadius: 8 },
  buttonText: { color: "#fff", fontWeight: "600" }, secondary: { backgroundColor: "#e5e7eb", padding: 12, borderRadius: 8 },
});
