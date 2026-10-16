// SPDX-License-Identifier: MIT
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { AppState, BackHandler, Linking, Pressable, StyleSheet, Text, View } from "react-native";
import { Camera } from "expo-camera";
import { IndoorTrackingEngine, type IndoorPagePoint, type IndoorTrackingEvent, type IndoorTrackingSnapshot } from "@walkthrough/shared";
import { getOptionalArcorePoseView, type ArcorePoseHandle } from "../../../modules/walkthu-arcore-pose";
import { ArcoreCameraHandoff, type ArcoreNativeHandoff } from "./arcore-camera-handoff";
import { ArcorePoseConsumer, type ArcoreConsumerResult } from "./arcore-pose-consumer";

export type ArcorePlanHost = Readonly<{
  documentId: string; assetId: string; pageIndex: number; width: number; height: number;
  physicalFloorId: string;
  /** Resolve only an explicit current-location map tap; browsing/selection is never a fix. */
  pickCurrentLocation(): Promise<IndoorPagePoint | null>;
}>;
export type ArcoreIndoorSessionProps = {
  ownerScope: string;
  /** Must be a real native broker; current plain ARCore start(string) cannot implement this. */
  createNativeHandoff?: (view: ArcorePoseHandle) => ArcoreNativeHandoff | null;
  allowConditionalSdkPlane?: boolean;
  plan?: ArcorePlanHost;
  onEvent?: (event: IndoorTrackingEvent, diagnostic: ArcoreConsumerResult | null) => void;
  onClose(): void;
};
let nextSession = 0;
const textId = (v: unknown): v is string => typeof v === "string" && v.length > 0 && v.length <= 256;
function validPlan(p: ArcorePlanHost | undefined): p is ArcorePlanHost {
  return !!p && textId(p.documentId) && textId(p.assetId) && textId(p.physicalFloorId) &&
    Number.isSafeInteger(p.pageIndex) && p.pageIndex >= 0 && Number.isFinite(p.width) && p.width > 0 && Number.isFinite(p.height) && p.height > 0;
}

/** Optional source consumer, not mounted by CaptureScreen until native release proof is implemented.
 * A real plan host supplies page identity/geometry and explicit taps. No equipment-node fallback exists.
 */
export function ArcoreIndoorSession({ ownerScope, createNativeHandoff, allowConditionalSdkPlane = false, plan, onEvent, onClose }: ArcoreIndoorSessionProps) {
  const [NativeView, setNativeView] = useState<ReturnType<typeof getOptionalArcorePoseView>>(null);
  const [handle, setHandle] = useState<ArcorePoseHandle | null>(null);
  const [reason, setReason] = useState("not-started");
  const [busy, setBusy] = useState(false);
  const [consented, setConsented] = useState(false);
  const [snapshot, setSnapshot] = useState<IndoorTrackingSnapshot | null>(null);
  const latest = useRef({ ownerScope, plan, onEvent });
  latest.current = { ownerScope, plan, onEvent };
  const lifecycle = useRef(0);
  const active = useRef(false);
  const resources = useMemo(() => {
    if (nextSession === Number.MAX_SAFE_INTEGER) throw new RangeError("ARCore consumer session counter exhausted");
    const epoch = `arcore-consumer:${++nextSession}`;
    const origin = performance.now();
    return { epoch, now: () => Math.max(0, performance.now()-origin),
      consumer: new ArcorePoseConsumer(epoch, allowConditionalSdkPlane),
      engine: new IndoorTrackingEngine(epoch, { allowConditionalProviders: allowConditionalSdkPlane, allowReceiptTimedProviderPoses: allowConditionalSdkPlane }),
      sequence: 0, retiredSessions: new Set<string>() };
  }, [ownerScope, allowConditionalSdkPlane]);
  const currentResources = useRef(resources);
  currentResources.current = resources;
  const broker = useMemo(() => handle && createNativeHandoff ? createNativeHandoff(handle) : null, [handle, createNativeHandoff]);
  const coordinator = useMemo(() => new ArcoreCameraHandoff(ownerScope, broker), [ownerScope, broker]);
  const emit = useCallback((event: IndoorTrackingEvent, diagnostic: ArcoreConsumerResult | null = null) => {
    resources.engine.accept(event);
    setSnapshot(resources.engine.snapshot(resources.now()));
    latest.current.onEvent?.(event, diagnostic);
  }, [resources]);
  const retire = useCallback((why: string) => {
    ++lifecycle.current; setBusy(false);
    const session = coordinator.snapshot().sessionEpoch;
    if (session && resources.retiredSessions.size < 32) resources.retiredSessions.add(session);
    coordinator.stop();
    const loss = resources.consumer.stop(resources.now(), why);
    emit(loss.event, loss); setReason(why);
    // This asks the native view to stop. It does not establish hardware release.
    void handle?.stop().catch(() => {});
  }, [coordinator, resources, emit, handle]);
  useLayoutEffect(() => {
    active.current = AppState.currentState === "active";
    return () => { ++lifecycle.current; active.current = false; coordinator.stop(); resources.consumer.stop(resources.now(), "scope-retired"); void handle?.stop().catch(() => {}); };
  }, [coordinator, resources, handle]);
  useEffect(() => {
    let found: ReturnType<typeof getOptionalArcorePoseView> = null;
    try { found = getOptionalArcorePoseView(); } catch { /* Optional module absence is honest capability failure. */ }
    setNativeView(() => found);
  }, []);
  useEffect(() => {
    const subscription = AppState.addEventListener("change", state => {
      if (state !== "active") { active.current = false; retire("app-inactive"); }
      else { active.current = true; setReason("explicit-start-required"); }
    });
    const back = BackHandler.addEventListener("hardwareBackPress", () => { retire("closed"); onClose(); return true; });
    return () => { subscription.remove(); back.remove(); };
  }, [retire, onClose]);
  useEffect(() => {
    if (!validPlan(plan)) return;
    const now = resources.now();
    emit({ eventId: `${resources.epoch}:plan:${++resources.sequence}`, receivedSessionMs: now,
      clock: { id: "arcore-ui-receipt", epoch: resources.epoch, value: null, unit: "ms", semantics: "receipt-only", mappedSessionMs: null, mappingErrorMs: null },
      kind: "plan-asset-current", documentId: plan.documentId, assetId: plan.assetId });
  }, [plan?.documentId, plan?.assetId, resources, emit]);
  const attach = useCallback((view: ArcorePoseHandle | null) => { setHandle(view); }, []);
  async function start() {
    if (busy || !handle || !consented || !active.current || !broker) return;
    const ticket = lifecycle.current, capturedHandle = handle;
    const owns = () => ticket === lifecycle.current && active.current && latest.current.ownerScope === ownerScope;
    setBusy(true);
    try {
      const permission = await Camera.requestCameraPermissionsAsync();
      if (!owns()) return;
      if (!permission.granted) { setReason("camera-permission-denied"); return; }
      const prepared = await capturedHandle.prepareService(true);
      if (!owns()) return;
      if (prepared.state !== "prepared") { setReason(typeof prepared.reason === "string" ? prepared.reason.slice(0,256) : "service-not-prepared"); return; }
      if (!await coordinator.start() || !owns()) return;
      const session = coordinator.snapshot().sessionEpoch;
      if (!session) { retire("native-session-unknown"); return; }
      resources.consumer.begin(session); setReason("awaiting-current-conditional-evidence");
    } catch { if (owns()) { retire("source-start-failed"); } }
    finally { if (owns()) setBusy(false); }
  }
  async function fix() {
    const captured = plan, ticket = lifecycle.current;
    if (!validPlan(captured)) return;
    let point: IndoorPagePoint | null;
    try { point = await captured.pickCurrentLocation(); }
    catch { if (ticket === lifecycle.current) setReason("current-location-pick-failed"); return; }
    if (!point || ticket !== lifecycle.current || !active.current || latest.current.plan !== captured || latest.current.ownerScope !== ownerScope) return;
    if (point.documentId !== captured.documentId || point.assetId !== captured.assetId || point.pageIndex !== captured.pageIndex ||
      point.width !== captured.width || point.height !== captured.height || !Number.isFinite(point.xPct) || !Number.isFinite(point.yPct) ||
      point.xPct < 0 || point.xPct > 1 || point.yPct < 0 || point.yPct > 1) return;
    const now = resources.now();
    emit({ eventId: `${resources.epoch}:fix:${++resources.sequence}`, receivedSessionMs: now,
      clock: { id: "arcore-ui-receipt", epoch: resources.epoch, value: now, unit: "ms", semantics: "receipt-only", mappedSessionMs: null, mappingErrorMs: null },
      kind: "confirm-location", physicalFloorId: captured.physicalFloorId, page: { ...point } });
  }
  function pose(packet: Record<string, unknown>) {
    const owner = handle;
    try {
      if (currentResources.current !== resources || latest.current.ownerScope !== ownerScope || !active.current || coordinator.snapshot().phase !== "active" ||
        (typeof packet.sessionEpoch === "string" && resources.retiredSessions.has(packet.sessionEpoch))) return;
      const result = resources.consumer.accept(packet, resources.now());
      emit(result.event, result); setReason(result.reason);
    } finally {
      if (textId(packet.ackToken)) void owner?.acknowledgePose(packet.ackToken).catch(() => {});
    }
  }
  function status(packet: Record<string, unknown>) {
    const owner = handle;
    try {
      if (currentResources.current !== resources || latest.current.ownerScope !== ownerScope || !active.current ||
        (typeof packet.sessionEpoch === "string" && resources.retiredSessions.has(packet.sessionEpoch))) return;
      if (packet.state !== "tracking") {
        const loss = resources.consumer.invalidate(resources.now(), typeof packet.reason === "string" ? packet.reason.slice(0,256) : "native-status-unknown");
        emit(loss.event, loss); setReason(loss.reason);
      }
    } finally {
      if (textId(packet.ackToken)) void owner?.acknowledgeStatus(packet.ackToken).catch(() => {});
    }
  }
  const close = () => { retire("closed"); onClose(); };
  const statusCopy = !NativeView ? "Camera unavailable in this build." : !broker ? "Camera unavailable." : busy ? "Starting camera…" :
    snapshot?.pageEstimate ? "Following your location on this plan." : snapshot?.reason === "physical-floor-reconfirmation-needed" ? "Confirm your current floor and location." :
    snapshot?.availableProviderIds.length ? "Mark your current location." : coordinator.snapshot().phase === "active" ? "Looking for tracking." :
    reason === "user-stopped" || reason === "app-inactive" ? "Stopped. Start again when ready." : reason === "camera-permission-denied" ? "Camera permission is required." :
    reason === "service-install-requested" ? "Finish ARCore setup, then start again." :
    reason === "source-start-failed" || coordinator.snapshot().phase === "failed" || coordinator.snapshot().phase === "unknown" ? "Camera could not start." : "Ready when you are.";
  return <View style={styles.root}>
    {NativeView ? <NativeView ref={attach} enabled planeUpEvidenceEnabled={allowConditionalSdkPlane} style={styles.preview}
      onPose={event => pose(event.nativeEvent)} onPoseStatus={event => status(event.nativeEvent)} /> : null}
    <View style={styles.panel}>
      <Text style={styles.title}>Indoor tracking{snapshot?.pageEstimate ? " · conditional" : " · position unavailable"}</Text>
      <Text style={styles.detail}>{statusCopy}</Text>
      <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: consented }} onPress={() => setConsented(v => !v)}><Text style={styles.detail}>{consented ? "☑" : "☐"} Optional Google ARCore service; terms and privacy apply.</Text></Pressable>
      <Pressable onPress={() => { void Linking.openURL("https://developers.google.com/ar/develop/terms"); }}><Text style={styles.link}>ARCore terms</Text></Pressable>
      <View style={styles.controls}>
        <Pressable accessibilityRole="button" disabled={!NativeView || !broker || !consented || busy || coordinator.snapshot().phase === "active"} onPress={() => { void start(); }}><Text style={styles.link}>{busy ? "Starting…" : "Start camera"}</Text></Pressable>
        <Pressable accessibilityRole="button" onPress={() => retire("user-stopped")}><Text style={styles.link}>Stop</Text></Pressable>
        {validPlan(plan) ? <Pressable accessibilityRole="button" onPress={() => { void fix(); }}><Text style={styles.link}>I am here</Text></Pressable> : null}
        <Pressable accessibilityRole="button" onPress={close}><Text style={styles.link}>Close</Text></Pressable>
      </View>
      {validPlan(plan) ? <Text style={styles.detail}>{snapshot?.registrationProgress === "needs-separated-fix" ? "Mark a second location after moving." : snapshot?.registrationProgress === "registered" ? "Location linked on this plan." : "Mark your current location on the plan."}</Text> : null}
    </View>
  </View>;
}
const styles = StyleSheet.create({ root: { flex: 1, backgroundColor: "#101318" }, preview: { flex: 1 }, panel: { padding: 16, gap: 10 }, title: { color: "white", fontWeight: "600" }, detail: { color: "#c2c8d0", fontSize: 12 }, link: { color: "#93c5fd" }, controls: { flexDirection: "row", gap: 16 } });
