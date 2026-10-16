// SPDX-License-Identifier: MIT
import { useCallback, useEffect, useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import type { IndoorTrackingEvent } from "@walkthrough/shared";
import { IndoorCaptureSession, type IndoorCaptureDiagnostics } from "./IndoorCaptureSession";
import { BasaltIndoorSession, type BasaltSessionDiagnostic } from "./BasaltIndoorSession";
import {OriginalFlowIndoorSession} from "./OriginalFlowIndoorSession";
import type {OriginalFlowSessionDiagnostic} from "./original-flow-viewer-source";
import {createOriginalFlowWorkerStatus,type OriginalFlowWorkerStatus} from "./original-flow-worker-status";
import {probeOriginalFlowAssetCapability} from "../../../modules/walkthu-vio-assets/original-flow";
import {hasOriginalFlowAssetCapability} from "./original-flow-asset-capability";
import {AuthoredOriginalFlowSelfTest} from "../../../../../experiments/basalt-frontend-pipeline/native-worker-host/AuthoredOriginalFlowSelfTest";
import {AuthoredGenericFlowSelfTest} from "./AuthoredGenericFlowSelfTest";
import {probeGenericFlowAssetCapability} from "../../../modules/walkthu-vio-assets/generic-flow";
import { IndoorCloudWorkerFixture } from "./IndoorCloudWorkerFixture";
import { initialCloudWorkerStatus, type CloudWorkerStatus } from "./cloud-worker-status";

const reasons = new Set([
  "original-flow-current-candidate-lost", "original-flow-source-retired", "original-flow-current-evidence-invalid", "original-flow-current-evidence-lost", "original-flow-runtime-retired", "original-flow-camera-stopped", "original-flow-app-inactive", "original-flow-source-closed", "original-flow-session-unmounted", "original-flow-back",
  "observer-backed-conditional-unmeasured-model", "basalt-current-candidate-lost", "basalt-current-input-provenance-mismatch",
  "basalt-candidate-contract-invalid", "basalt-world-or-source-order-changed", "basalt-receipt-clock-invalid",
  "basalt-worker-failed", "basalt-camera-stopped", "basalt-session-retired", "basalt-session-closed", "basalt-candidate-presentation-invalid",
]);
type Totals = { events: number; candidates: number; losses: number; reason: string; saturated: boolean };
const initial = (): Totals => ({ events: 0, candidates: 0, losses: 0, reason: "none", saturated: false });
const increment = (value: number) => Math.min(Number.MAX_SAFE_INTEGER, value + 1);

/** Local smoke route: no plans, accounts, database, remote event sink or raw-event retention. */
export function IndoorCloudSelfTest() {
  const [mode, setMode] = useState<"capture" | "basalt" | "authored" | "authored-original-flow" | "authored-generic-flow" | "original-flow" | null>(null);
  const [run, setRun] = useState(0);
  const [capture, setCapture] = useState<IndoorCaptureDiagnostics | null>(null);
  const [worker, setWorker] = useState<CloudWorkerStatus>(initialCloudWorkerStatus);
  const [genericFlowAvailable,setGenericFlowAvailable]=useState(false);
  useEffect(()=>{let live=true;void probeGenericFlowAssetCapability().then(value=>{if(live)setGenericFlowAvailable(value.status==="available");},()=>{if(live)setGenericFlowAvailable(false);});return()=>{live=false;};},[]);
  const [originalFlowAvailable,setOriginalFlowAvailable]=useState(false);
  const [originalFlow,setOriginalFlow]=useState<OriginalFlowWorkerStatus>(()=>createOriginalFlowWorkerStatus().snapshot());
  useEffect(()=>{let live=true;void probeOriginalFlowAssetCapability().then(value=>{if(live)setOriginalFlowAvailable(hasOriginalFlowAssetCapability(value));},()=>{if(live)setOriginalFlowAvailable(false);});return()=>{live=false;};},[]);
  const generation = useRef(0);
  const [totals, setTotals] = useState<Totals>(initial);
  useEffect(() => () => { generation.current += 1; }, []);
  const open = (next: "capture" | "basalt" | "authored" | "authored-original-flow" | "authored-generic-flow" | "original-flow") => {
    generation.current += 1; setRun(generation.current); setCapture(null); setWorker(initialCloudWorkerStatus()); setOriginalFlow(createOriginalFlowWorkerStatus().snapshot()); setMode(next);
  };
  const close = () => { generation.current += 1; setMode(null); };
  const onDiagnostics = useCallback((summary: IndoorCaptureDiagnostics) => {
    if (generation.current === run && mode === "capture") setCapture(summary);
  }, [run, mode]);
  const onWorkerDiagnostics = useCallback((summary: CloudWorkerStatus) => {
    if (generation.current === run && mode === "basalt") setWorker(summary);
  }, [run, mode]);
  const onOriginalFlowDiagnostics=useCallback((summary:OriginalFlowWorkerStatus)=>{if(generation.current===run&&mode==="original-flow")setOriginalFlow(summary);},[run,mode]);
  const onEvent = (event: IndoorTrackingEvent, diagnostic: BasaltSessionDiagnostic | OriginalFlowSessionDiagnostic) => {
    if (generation.current !== run || (mode !== "basalt" && mode !== "original-flow")) return;
    const candidate = diagnostic.state === "conditional";
    const lost = event.kind === "provider-pose" && event.pose.tracking === "lost";
    const reason = reasons.has(diagnostic.reason) ? diagnostic.reason : "unrecognized";
    // The queued updater captures primitives, never the event or diagnostic.
    setTotals(previous => ({
      events: increment(previous.events),
      candidates: candidate ? increment(previous.candidates) : previous.candidates,
      losses: lost ? increment(previous.losses) : previous.losses,
      reason,
      saturated: previous.saturated || previous.events === Number.MAX_SAFE_INTEGER,
    }));
  };
  return <View style={styles.root}>
    <Text style={styles.title}>Indoor cloud self-test</Text>
    <Text style={styles.note}>Local source smoke only · physical accuracy unmeasured</Text>
    <Text style={styles.note}>Events {totals.events} · candidates {totals.candidates} · losses {totals.losses}{totals.saturated ? " · count limit reached" : ""}</Text>
    <Text style={styles.note}>Last reason: {totals.reason}</Text>
    {mode === "original-flow" ? <Text accessible testID="indoor-selftest-original-flow" style={styles.note} accessibilityLabel={`WALKTHU_ORIGINAL_FLOW_STATUS ${JSON.stringify(originalFlow)}`}>{`WALKTHU_ORIGINAL_FLOW_STATUS ${JSON.stringify(originalFlow)}`}</Text> : null}
    {mode === "basalt" ? <Text accessible testID="indoor-selftest-worker" style={styles.note}
      accessibilityLabel={`WALKTHU_WORKER_STATUS ${JSON.stringify(worker)}`}>{`WALKTHU_WORKER_STATUS ${JSON.stringify(worker)}`}</Text> : null}
    {mode === "capture" && capture ? <Text style={styles.note}>
      Frames accepted {capture.framesAccepted} · ACK successes (all channels) {capture.transportAckSuccesses} · failures {capture.transportAckFailures}
    </Text> : null}
    {mode === "capture" && capture ? <Text style={styles.note}>
      Frame ACK successes {capture.frameAckSuccesses} · IMU ACK successes {capture.imuAckSuccesses} · failures {capture.transportAckFailures}
    </Text> : null}
    {mode === null ? <ScrollView contentContainerStyle={styles.menu}>
      <Pressable accessibilityRole="button" accessibilityLabel="Open capture diagnostics" testID="indoor-selftest-capture" style={styles.button} onPress={() => open("capture")}><Text style={styles.label}>Open capture diagnostics</Text></Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel="Open offline Basalt" testID="indoor-selftest-basalt" style={styles.button} onPress={() => open("basalt")}><Text style={styles.label}>Open offline Basalt</Text></Pressable>
      {originalFlowAvailable?<Pressable accessibilityRole="button" accessibilityLabel="Experimental camera tracking" testID="indoor-selftest-original-flow-open" style={styles.button} onPress={()=>open("original-flow")}><Text style={styles.label}>Experimental camera tracking</Text></Pressable>:null}
      {originalFlowAvailable?<Pressable accessibilityRole="button" accessibilityLabel="Run authored OriginalFlow check" testID="indoor-selftest-authored-original-flow" style={styles.button} onPress={()=>open("authored-original-flow")}><Text style={styles.label}>Run authored OriginalFlow check</Text></Pressable>:null}
      {genericFlowAvailable?<Pressable accessibilityRole="button" accessibilityLabel="Run authored generic Worker check" testID="indoor-selftest-authored-generic-flow" style={styles.button} onPress={()=>open("authored-generic-flow")}><Text style={styles.label}>Run authored generic Worker check</Text></Pressable>:null}
      <Pressable accessibilityRole="button" accessibilityLabel="Run authored Worker check" testID="indoor-selftest-authored" style={styles.button} onPress={() => open("authored")}><Text style={styles.label}>Run authored Worker check</Text></Pressable>
    </ScrollView> : mode === "authored-generic-flow" ? <AuthoredGenericFlowSelfTest key={run} onClose={close}/> : mode === "authored-original-flow" ? <AuthoredOriginalFlowSelfTest key={run} onClose={close}/> : mode === "capture" ? <IndoorCaptureSession key={run} onClose={close} onDiagnostics={onDiagnostics} /> : mode === "authored" ? <IndoorCloudWorkerFixture key={run} onClose={close} /> : mode === "original-flow" ? <OriginalFlowIndoorSession key={run} ownerScope={`cloud-original-flow:run-${run}`} onEvent={onEvent} onClose={close} onWorkerDiagnostics={onOriginalFlowDiagnostics}/> :
      <BasaltIndoorSession key={run} ownerScope={`cloud-selftest:run-${run}`} onEvent={onEvent} onClose={close} onWorkerDiagnostics={onWorkerDiagnostics} />}
  </View>;
}
const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#101318", paddingTop: 36 }, title: { color: "#fff", fontSize: 18, fontWeight: "600", padding: 12 },
  note: { color: "#c2c8d0", fontSize: 12, paddingHorizontal: 12, paddingBottom: 6 }, menu: { padding: 12, gap: 12 },
  button: { backgroundColor: "#2563eb", borderRadius: 8, padding: 12 }, label: { color: "#fff", fontWeight: "600" },
});
