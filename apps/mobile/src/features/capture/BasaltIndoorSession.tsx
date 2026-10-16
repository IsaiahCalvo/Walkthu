// SPDX-License-Identifier: MIT
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { AppState, BackHandler, Pressable, StyleSheet, Text, View } from "react-native";
import type { IndoorTrackingEvent } from "@walkthrough/shared";
import { BASALT_OBSERVED_MODULE_SHA256 } from "../../../../../packages/shared/src/indoor/basalt-provider-state";
import type { BasaltConditionalCandidate } from "../../../../../packages/shared/src/indoor/basalt-provider-state";
import { useOfflineNativeWorkerProcessor } from "../../../../../experiments/native-worker-vio/OfflineNativeWorkerHost";
import type { NativeWorkerState, NativeWorkerSourceEvidence } from "../../../../../experiments/native-worker-vio/processor.mjs";
import { IndoorCaptureSession, type IndoorCaptureDiagnostics } from "./IndoorCaptureSession";
import type { IndoorCaptureProcessor, NativeCaptureFrame } from "./indoor-capture-controller";
import { createCloudWorkerStatus, type CloudWorkerStatus } from "./cloud-worker-status";

export type BasaltSessionDiagnostic = Readonly<{
  state: "waiting" | "conditional" | "lost"; reason: string;
  raw: (BasaltConditionalCandidate & Readonly<{ source: "walkthu-basalt-viewer-source-v1"; sessionEpoch: string }>) | null;
  projectionEvidence: Readonly<{ basis: "conditional-configured-basalt-gravity-model"; physicalUp: "unknown" }>;
  sourceInput: NativeWorkerSourceEvidence | null;
  nativeQualified: false; physicalAccuracy: null;
}>;
export type BasaltIndoorSessionProps = {
  ownerScope: string;
  onEvent(event: IndoorTrackingEvent, diagnostic: BasaltSessionDiagnostic): void;
  onClose(): void;
  /** Optional primitive diagnostics only; never a candidate or raw sensor sink. */
  onWorkerDiagnostics?(status: CloudWorkerStatus): void;
};
const id = (v: unknown): v is string => typeof v === "string" && v.length > 0 && v.length <= 256;
const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const ns = (v: unknown): v is string => typeof v === "string" && /^(0|[1-9][0-9]{0,18})$/.test(v) && BigInt(v) <= BigInt("9223372036854775807");
let instances = 0;

/** Source-only port. The external viewer alone owns plans, fixes, registration and physical floors. */
export function BasaltIndoorSession(props: BasaltIndoorSessionProps) {
  if (!id(props.ownerScope)) return <Text>Camera source unavailable.</Text>;
  return <BasaltOwner key={props.ownerScope} {...props} />;
}
function BasaltOwner(props: BasaltIndoorSessionProps) {
  const [allowExperimentalModel, setAllowExperimentalModel] = useState(false);
  const [appActive, setAppActive] = useState(AppState.currentState === "active");
  const [message, setMessage] = useState("Enable experimental tracking to start.");
  const latest = useRef(props);
  useLayoutEffect(() => { latest.current = props; }, [props]);
  useEffect(() => {
    const subscription = AppState.addEventListener("change", state => {
      setAppActive(state === "active");
      if (state !== "active") { setAllowExperimentalModel(false); setMessage("Tracking stopped. Start again when ready."); }
    });
    const back = BackHandler.addEventListener("hardwareBackPress", () => { setAllowExperimentalModel(false); latest.current.onClose(); return true; });
    return () => { subscription.remove(); back.remove(); };
  }, []);
  const retired = useCallback(() => { setAllowExperimentalModel(false); setMessage("Tracking stopped. Start again when ready."); }, []);
  return <View style={styles.container}>
    <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: allowExperimentalModel }} disabled={!appActive}
      onPress={() => { setAllowExperimentalModel(value => !value); setMessage("Enable experimental tracking to start."); }} style={styles.optin}>
      <Text style={styles.text}>{allowExperimentalModel ? "☑" : "☐"} Use experimental camera tracking</Text>
    </Pressable>
    {allowExperimentalModel && appActive ? <BasaltRun {...props} onRetire={retired} /> : <>
      <Text style={styles.status}>{message}</Text><Text style={styles.status}>Camera and gravity model accuracy is unmeasured.</Text>
      <Pressable accessibilityRole="button" onPress={props.onClose}><Text style={styles.text}>Close</Text></Pressable>
    </>}
  </View>;
}
function rawCandidate(c: BasaltConditionalCandidate): NonNullable<BasaltSessionDiagnostic["raw"]> {
  return Object.freeze({ source: "walkthu-basalt-viewer-source-v1", sessionEpoch: c.clockEpoch,
    xM: c.xM, yM: c.yM, upM: c.upM, quaternionWxyz: Object.freeze([...c.quaternionWxyz]),
    qualification: c.qualification, qualificationBasis: c.qualificationBasis, coordinateBasis: c.coordinateBasis,
    physicalUp: c.physicalUp, reportedErrorM: c.reportedErrorM, walkingHeading: c.walkingHeading, physicalFloor: c.physicalFloor,
    nativeQualified: c.nativeQualified, geometricInlierVerification: c.geometricInlierVerification, visualObservability: c.visualObservability,
    sameWorldRecoveryQualified: c.sameWorldRecoveryQualified, sourceClock: c.sourceClock, clockEpoch: c.clockEpoch,
    frameEpoch: c.frameEpoch, worldEpoch: c.worldEpoch, profileId: c.profileId, profileRestartKey: c.profileRestartKey,
    artifactSha256: c.artifactSha256, reactorHandle: c.reactorHandle, observerInstanceEpoch: c.observerInstanceEpoch,
    targetNs: c.targetNs, consumedImuNs: c.consumedImuNs, emissionSteadyNs: c.emissionSteadyNs, receiptSteadyNs: c.receiptSteadyNs,
    captureId: c.captureId, continuousLandmarks: c.continuousLandmarks, consecutiveSupportedEmissions: c.consecutiveSupportedEmissions });
}
function BasaltRun(props: BasaltIndoorSessionProps & { onRetire(): void }) {
  const latest = useRef(props);
  useLayoutEffect(() => { latest.current = props; }, [props]);
  const [status, setStatus] = useState("Preparing offline tracking.");
  // Mutable ownership belongs to this ref, not to a memoized render value.
  // Receipt origin and software instance identity are established only on commit.
  const resourcesRef = useRef({ epoch: "", origin: 0, mounted: false, retired: false,
    serial: 0, receipt: 0, context: null as string | null, target: null as bigint | null,
    lastRaw: null as BasaltSessionDiagnostic["raw"], sourceInput: null as NativeWorkerSourceEvidence | null,
    pendingFrame: null as NativeCaptureFrame | null, workerDiagnostics: createCloudWorkerStatus() });
  const publishWorkerDiagnostics = useCallback((value: CloudWorkerStatus) => {
    try { latest.current.onWorkerDiagnostics?.(value); } catch { /* Diagnostics cannot reject an ABI call or native ACK. */ }
  }, []);
  const onCaptureDiagnostics = useCallback((value: IndoorCaptureDiagnostics) => {
    const resources = resourcesRef.current;
    if (!resources.mounted || resources.retired || !latest.current.onWorkerDiagnostics) return;
    publishWorkerDiagnostics(resources.workerDiagnostics.capture(value));
  }, [publishWorkerDiagnostics]);
  const emit = useCallback((candidate: BasaltConditionalCandidate | null, reason: string) => {
    const resources = resourcesRef.current;
    let receipt = performance.now() - resources.origin;
    if (!finite(receipt) || receipt < resources.receipt) { if (candidate) return false; receipt = resources.receipt; }
    resources.receipt = receipt;
    if (++resources.serial > Number.MAX_SAFE_INTEGER) throw Error("basalt-session-event-overflow");
    const clock = { id: "basalt-js-receipt", epoch: resources.epoch, value: candidate ? receipt : null,
      unit: "ms" as const, semantics: "receipt-only" as const, mappedSessionMs: null, mappingErrorMs: null };
    const envelope = { eventId: `${resources.epoch}:${resources.serial}`, receivedSessionMs: receipt, clock };
    const raw = candidate ? rawCandidate(candidate) : resources.lastRaw;
    const diagnostic: BasaltSessionDiagnostic = Object.freeze({ state: candidate ? "conditional" : "lost", reason, raw,
      projectionEvidence: Object.freeze({ basis: "conditional-configured-basalt-gravity-model", physicalUp: "unknown" }),
      sourceInput: resources.sourceInput, nativeQualified: false, physicalAccuracy: null });
    const event: IndoorTrackingEvent = raw ? { ...envelope, kind: "provider-pose", pose: {
      providerId: "basalt-observer-conditional", frameId: "Basalt-configured-world-XY-Z", frameEpoch: raw.frameEpoch,
      horizontalHandedness: candidate ? "right-handed-up" : "unknown", xM: candidate?.xM ?? 0, yM: candidate?.yM ?? 0,
      upM: candidate?.upM ?? null, reportedErrorM: null, tracking: candidate ? "tracking" : "lost",
      qualification: candidate ? "conditional" : "unknown", qualificationEvidenceId: candidate ? "explicit-unmeasured-Basalt-camera-and-gravity-model" : null,
      nativeBuildId: null, providerVersion: candidate ? "Basalt-observed-reactor:" + candidate.artifactSha256 : null,
      correlationGroups: ["Basalt-camera-IMU-shared-estimator"], physicalFloorId: null,
    } } : { ...envelope, kind: "signal-status", signal: "vio", status: "unknown", reason };
    if (candidate) resources.lastRaw = raw;
    latest.current.onEvent(event, diagnostic);
    return true;
  }, []);
  const retire = useCallback((reason: string) => {
    const resources = resourcesRef.current;
    if (resources.retired) return;
    resources.retired = true; resources.pendingFrame = null;
    if (latest.current.onWorkerDiagnostics) publishWorkerDiagnostics(resources.workerDiagnostics.retire(reason));
    try { emit(null, reason); }
    finally { latest.current.onRetire(); }
  }, [emit, publishWorkerDiagnostics]);
  const onCandidate = useCallback((candidate: BasaltConditionalCandidate | null, sourceInput: NativeWorkerSourceEvidence | null) => {
    const resources = resourcesRef.current;
    if (!resources.mounted || resources.retired) return;
    try {
    if (candidate === null) {
      if (resources.lastRaw) retire("basalt-current-candidate-lost");
      return;
    }
    const frame = resources.pendingFrame;
    if (!frame || !sourceInput || sourceInput.protocol !== "native-worker-source-evidence/v1" ||
        candidate.clockEpoch !== frame.sessionEpoch || sourceInput.captureId !== candidate.captureId || candidate.captureId !== frame.token || sourceInput.profileRestartKey !== candidate.profileRestartKey ||
        sourceInput.actualBackendConsumedNs !== candidate.consumedImuNs || sourceInput.rawCameraSourceClock.value !== candidate.targetNs ||
        sourceInput.rawCameraSourceClock.value !== frame.sourceClock.value || sourceInput.rawCameraSourceClock.id !== frame.sourceClock.id ||
        sourceInput.rawCameraSourceClock.epoch !== frame.sourceClock.epoch || sourceInput.metadataScope.sessionEpoch !== frame.sessionEpoch ||
        sourceInput.rawCameraFrameId !== frame.frameId || sourceInput.rawCameraFrameEpoch !== frame.frameEpoch ||
        sourceInput.rawCameraReceiptClock.value !== frame.receiptClock.value) {
      retire("basalt-current-input-provenance-mismatch"); return;
    }
    if (!Array.isArray(candidate.quaternionWxyz) || candidate.quaternionWxyz.length !== 4 || !candidate.quaternionWxyz.every(finite) ||
        typeof candidate.profileRestartKey !== "string" || candidate.profileRestartKey.length > 16384 ||
        candidate.artifactSha256 !== BASALT_OBSERVED_MODULE_SHA256 ||
        ![candidate.xM, candidate.yM, candidate.upM].every(finite) || candidate.qualification !== "conditional" || candidate.nativeQualified !== false ||
        ![candidate.sourceClock, candidate.clockEpoch, candidate.frameEpoch, candidate.worldEpoch, candidate.profileId, candidate.observerInstanceEpoch, candidate.captureId].every(id) ||
        !ns(candidate.targetNs) || !ns(candidate.consumedImuNs) || !ns(candidate.emissionSteadyNs) || !ns(candidate.receiptSteadyNs)) {
      retire("basalt-candidate-contract-invalid"); return;
    }
    const context = JSON.stringify([candidate.sourceClock, candidate.clockEpoch, candidate.frameEpoch, candidate.worldEpoch,
      candidate.profileId, candidate.profileRestartKey, candidate.reactorHandle, candidate.observerInstanceEpoch, candidate.artifactSha256]);
    const target = BigInt(candidate.targetNs);
    if (resources.context !== null && (resources.context !== context || resources.target !== null && target <= resources.target)) {
      retire("basalt-world-or-source-order-changed"); return;
    }
    resources.context = context; resources.target = target;
    resources.sourceInput = sourceInput;
    if (!emit(candidate, "observer-backed-conditional-unmeasured-model")) { retire("basalt-receipt-clock-invalid"); return; }
    setStatus("Conditional camera signal active.");
    } catch { retire("basalt-candidate-presentation-invalid"); }
  }, [retire, emit]);
  const onState = useCallback((state: NativeWorkerState) => {
    const resources = resourcesRef.current;
    if (!resources.mounted || resources.retired) return;
    if (latest.current.onWorkerDiagnostics) publishWorkerDiagnostics(resources.workerDiagnostics.worker(state));
    if (state.phase === "failed") { retire("basalt-worker-failed"); return; }
    if (!resources.lastRaw) setStatus(state.phase === "waiting-model" ? "Camera model unavailable." : "Looking for a tracking signal.");
  }, [retire, publishWorkerDiagnostics]);
  const runtime = useOfflineNativeWorkerProcessor({ enabled: true, onState, onCandidate });
  const processor = useMemo<IndoorCaptureProcessor | undefined>(() => runtime.processor ? {
    async processFrame(frame) {
      const resources = resourcesRef.current;
      if (resources.retired) throw Error("basalt-run-retired");
      resources.pendingFrame = frame;
      try { return await runtime.processor!.processFrame(frame); }
      finally { if (resources.pendingFrame === frame) resources.pendingFrame = null; }
    },
    processImu: batch => runtime.processor!.processImu?.(batch),
    processAuxiliary: batch => runtime.processor!.processAuxiliary?.(batch),
    reset() { retire("basalt-camera-stopped"); runtime.processor!.reset(); },
  } : undefined, [runtime.processor, retire]);
  useLayoutEffect(() => {
    const resources = resourcesRef.current;
    if (!resources.epoch) {
      if (++instances > Number.MAX_SAFE_INTEGER) throw Error("basalt-session-instance-overflow");
      resources.epoch = "basalt-session-" + instances;
      resources.origin = performance.now();
    }
    resources.mounted = true;
    publishWorkerDiagnostics(resources.workerDiagnostics.snapshot());
    return () => { resources.mounted = false; retire("basalt-session-retired"); };
  }, [retire, publishWorkerDiagnostics]);
  useEffect(() => {
    const resources = resourcesRef.current;
    if (resources.mounted && !resources.retired && runtime.availability?.status === "unavailable")
      publishWorkerDiagnostics(resources.workerDiagnostics.unavailable());
  }, [runtime.availability?.status, publishWorkerDiagnostics]);
  return <View style={styles.container}>
    {runtime.host}
    <Text style={styles.status}>{runtime.availability?.status === "unavailable" ? "Offline tracking unavailable in this build." : status}</Text>
    {runtime.processor ? <IndoorCaptureSession presentation="source-only" processor={processor} onDiagnostics={props.onWorkerDiagnostics ? onCaptureDiagnostics : undefined}
      onClose={() => { retire("basalt-session-closed"); latest.current.onClose(); }} /> :
      <Pressable accessibilityRole="button" onPress={() => { retire("basalt-session-closed"); latest.current.onClose(); }}><Text style={styles.text}>Close</Text></Pressable>}
  </View>;
}
const styles = StyleSheet.create({ container: { flex: 1, backgroundColor: "#101318" }, optin: { padding: 12 },
  text: { color: "#fff" }, status: { color: "#c2c8d0", fontSize: 12, paddingHorizontal: 12, paddingVertical: 6 } });
