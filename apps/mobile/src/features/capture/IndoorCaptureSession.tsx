import { useCallback, useEffect, useLayoutEffect, useId, useMemo, useRef, useState } from "react";
import { AppState, Pressable, StyleSheet, Text, View } from "react-native";
import { Camera } from "expo-camera";
import { getIndoorCaptureView, type IndoorCaptureViewHandle } from "../../../modules/walkthu-indoor-capture";
import { DEFAULT_NATIVE_CAPTURE_OUTPUT_PROFILE, type NativeCaptureOutputProfile } from "../../../modules/walkthu-indoor-capture/capture-output-profile";
import * as NativeCaptureSource from "../../../modules/walkthu-indoor-capture";
import { IndoorCaptureController, type IndoorCaptureProcessor, type IndoorCaptureSnapshot, type NativeDiagnostic } from "./indoor-capture-controller";

import type { NativeAuxiliarySourceScope } from "./native-auxiliary-source";

function diagnosticText(value: NativeDiagnostic<string | number> | undefined): string {
  if (!value) return "unknown";
  if (value.state !== "reported") return value.state;
  const text = String(value.value);
  return text.length > 64 ? `${text.slice(0, 64)}…` : text;
}

/** Primitive counters only; cumulative for one controller instance, including across Stop/Start.
 * Successful ACKs increment in the controller only after the native promise resolves and
 * its generation/transport are still current. This is transport proof, never estimator consumption.
 */
export type IndoorCaptureDiagnostics = Readonly<{
  counterScope: "controller-instance-lifetime";
  generation: number; phase: IndoorCaptureSnapshot["phase"]; active: boolean;
  framesAccepted: number; imuBatchesAccepted: number; imuSamplesAccepted: number; auxiliaryBatchesAccepted: number;
  transportAckSuccesses: number; transportAckFailures: number;
  frameAckSuccesses: number; imuAckSuccesses: number; auxiliaryAckSuccesses: number;
  frameOwnership?: Readonly<{ counterScope: "current-mailbox-lifetime"; phase: "active" | "retired";
    copied: number; replaced: number; discardedOnRetire: number; ownershipAcksFulfilled: number;
    processingCallbacksFulfilled: number; lateResultsSuppressed: number; backendConsumedWatermark: null }>;
}>;

/** Mount exclusively with media capture. No native view/permission is started by rendering. */
export function IndoorCaptureSession({ processor, onClose, presentation = "diagnostics", onDiagnostics, onSourceScope, outputProfile = DEFAULT_NATIVE_CAPTURE_OUTPUT_PROFILE, frameScheduling = "completion-ack" }: {
  processor?: IndoorCaptureProcessor; onClose(): void; presentation?: "diagnostics" | "source-only";
  /** Opt-in budget only. Callers must separately qualify a tracking model before selecting it. */
  outputProfile?: NativeCaptureOutputProfile;
  /** Explicit publication ownership policy; the baseline keeps completion-time ACK. */
  frameScheduling?: "completion-ack" | "owned-latest";
  onDiagnostics?(summary: IndoorCaptureDiagnostics): void;
  /** Checked native status owner only; never inferred from the first auxiliary batch. */
  onSourceScope?(scope: NativeAuxiliarySourceScope): void;
}) {
  // This only resolves the native component type. Permission and camera mounting stay explicit.
  const [NativeView] = useState<ReturnType<typeof getIndoorCaptureView>>(() => {
    try { return getIndoorCaptureView(); } catch { return null; }
  });
  const sourceScopeId = `native-capture-controller-${useId()}`;
  const sourceCallback = useRef(onSourceScope);
  useLayoutEffect(() => { sourceCallback.current = onSourceScope; }, [onSourceScope]);
  const diagnosticsCallback = useRef(onDiagnostics);
  useEffect(() => { diagnosticsCallback.current = onDiagnostics; }, [onDiagnostics]);
  const [rendered, setRendered] = useState<{ owner: IndoorCaptureController; snapshot: IndoorCaptureSnapshot } | null>(null);
  const controller = useMemo(() => {
    const controllerId = sourceScopeId;
    const next: IndoorCaptureController = new IndoorCaptureController({ available: NativeView !== null,
      requestPermission: () => Camera.requestCameraPermissionsAsync(), processor, outputProfile, frameScheduling,
      beforeNativeCameraMount: () => "prepareIndoorCaptureHandoff" in NativeCaptureSource ? NativeCaptureSource.prepareIndoorCaptureHandoff() : "unavailable",
      onChange: snapshot => {
        const report = snapshot.nativeDiagnostics.status;
        const admitted = snapshot.active && report?.envelopeAccepted === true && report.generation === snapshot.generation && report.sessionEpoch !== null;
        try { sourceCallback.current?.(Object.freeze({ controllerId, generation: snapshot.generation, nativeSessionEpoch: admitted ? report!.sessionEpoch : null, active: admitted })); }
        catch { /* Optional journal admission cannot alter capture or ACK ownership. */ }
        setRendered({ owner: next, snapshot });
      } });
    return next;
  }, [processor, NativeView, outputProfile, frameScheduling, sourceScopeId]);
  const snapshot = rendered?.owner === controller ? rendered.snapshot : controller.snapshot();
  const summary = useMemo<IndoorCaptureDiagnostics>(() => Object.freeze({
    counterScope: "controller-instance-lifetime", generation: snapshot.generation, phase: snapshot.phase, active: snapshot.active,
    framesAccepted: snapshot.framesReceived, imuBatchesAccepted: snapshot.imuBatchesReceived, imuSamplesAccepted: snapshot.imuSamplesReceived,
    auxiliaryBatchesAccepted: snapshot.auxiliaryBatchesReceived, transportAckSuccesses: snapshot.transportAcks, transportAckFailures: snapshot.transportAckFailures,
    frameAckSuccesses: snapshot.frameAckSuccesses, imuAckSuccesses: snapshot.imuAckSuccesses, auxiliaryAckSuccesses: snapshot.auxiliaryAckSuccesses,
    ...(snapshot.frameMailbox ? { frameOwnership: Object.freeze({ counterScope: "current-mailbox-lifetime" as const, phase: snapshot.frameMailbox.phase,
      copied: snapshot.frameMailbox.copied, replaced: snapshot.frameMailbox.replaced, discardedOnRetire: snapshot.frameMailbox.discardedOnRetire,
      ownershipAcksFulfilled: snapshot.frameMailbox.ownershipAcksFulfilled, processingCallbacksFulfilled: snapshot.frameMailbox.processingFulfilled,
      lateResultsSuppressed: snapshot.frameMailbox.lateResultsSuppressed, backendConsumedWatermark: null }) } : {}),
  }), [snapshot.generation, snapshot.phase, snapshot.active, snapshot.framesReceived, snapshot.imuBatchesReceived, snapshot.imuSamplesReceived,
    snapshot.auxiliaryBatchesReceived, snapshot.transportAcks, snapshot.transportAckFailures,
    snapshot.frameAckSuccesses, snapshot.imuAckSuccesses, snapshot.auxiliaryAckSuccesses, snapshot.frameMailbox?.phase,
    snapshot.frameMailbox?.copied, snapshot.frameMailbox?.replaced, snapshot.frameMailbox?.discardedOnRetire,
    snapshot.frameMailbox?.ownershipAcksFulfilled, snapshot.frameMailbox?.processingFulfilled, snapshot.frameMailbox?.lateResultsSuppressed]);
  useEffect(() => {
    try { diagnosticsCallback.current?.(summary); } catch { /* Presentation failure cannot change native ACK or camera ownership. */ }
  }, [summary]);
  useEffect(() => {
    controller.setMounted(true);
    controller.setAppActive(AppState.currentState === "active");
    const subscription = AppState.addEventListener("change", state => controller.setAppActive(state === "active"));
    return () => { subscription.remove(); controller.setMounted(false); };
  }, [controller]);
  const diagnostics = snapshot.nativeDiagnostics;
  const sensorReport = diagnostics.sensorReport?.details;
  const imuRequest = diagnostics.imu?.details.requestedPeriodUs ?? sensorReport?.requestedPeriodUs;
  const ticket = snapshot.generation;
  const attach = useCallback((value: IndoorCaptureViewHandle | null) => { controller.setTransport(ticket, value); }, [controller, ticket]);
  const stop = () => controller.stop();
  const close = () => { controller.stop("closed"); onClose(); };
  return (
    <View style={styles.container}>
      {snapshot.active && NativeView ? (
        <NativeView style={styles.preview} active pixelsEnabled={snapshot.pixelsEnabled} outputProfile={outputProfile}
          ref={attach}
          onCaptureStatus={event => controller.status(ticket, event.nativeEvent)}
          onFrame={event => { void controller.receiveFrame(ticket, event.nativeEvent); }}
          onImu={event => { void controller.receiveImu(ticket, event.nativeEvent); }}
          onAuxiliary={event => { void controller.receiveAuxiliary(ticket, event.nativeEvent); }} />
      ) : null}
      <View style={styles.panel}>
        <Text style={styles.title}>{presentation === "source-only" ? "Camera source" : "Indoor sources · position unavailable"}</Text>
        <Text style={styles.status}>
          {NativeView ? (presentation === "source-only" ? snapshot.phase : `${snapshot.phase} · ${snapshot.featureCount} features · ${snapshot.imuSamplesReceived} IMU samples received`) : "Indoor capture unavailable in this build"}
        </Text>
        {NativeView && presentation === "diagnostics" ? <>
          <Text style={styles.status}>Native: {diagnosticText(diagnostics.status?.details.reason)} · accel {diagnosticText(sensorReport?.sensors.accelerometer)} · gyro {diagnosticText(sensorReport?.sensors.gyroscope)}</Text>
          <Text style={styles.status}>ACK drops F/I: {diagnosticText(diagnostics.frame?.details.droppedForUnacknowledgedFrame)}/{diagnosticText(diagnostics.imu?.details.droppedBatchesForUnacknowledgedImu)} · IMU dropped: {diagnosticText(diagnostics.imu?.details.droppedSamples)} · request: {diagnosticText(imuRequest)}µs</Text>
          <Text style={styles.status}>Mag/P: {diagnosticText(diagnostics.auxiliarySensorReport?.details.sensors.magnetic)}/{diagnosticText(diagnostics.auxiliarySensorReport?.details.sensors.pressure)} · {snapshot.auxiliarySamplesReceived} auxiliary · clock {snapshot.nativeClockRead?.state ?? "unknown"}</Text>
        </> : null}
        <View style={styles.controls}>
          {snapshot.active || snapshot.phase === "permission" ? (
            <Pressable accessibilityRole="button" onPress={stop} style={styles.button}><Text style={styles.buttonText}>{presentation === "source-only" ? "Stop camera" : "Stop sources"}</Text></Pressable>
          ) : NativeView ? (
            <Pressable accessibilityRole="button" onPress={() => { void controller.start(); }} style={styles.button}><Text style={styles.buttonText}>{presentation === "source-only" ? "Start camera" : "Start sources"}</Text></Pressable>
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
