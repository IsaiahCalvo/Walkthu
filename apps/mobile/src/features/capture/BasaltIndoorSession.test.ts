// SPDX-License-Identifier: MIT
// @vitest-environment jsdom
import React from "react";
import { Buffer } from "node:buffer";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { NativeCaptureFrame } from "./indoor-capture-controller";
import { BASALT_OBSERVED_MODULE_SHA256 } from "../../../../../packages/shared/src/indoor/basalt-provider-state";
import type { BasaltConditionalCandidate } from "../../../../../packages/shared/src/indoor/basalt-provider-state";
import type { NativeWorkerState } from "../../../../../experiments/native-worker-vio/processor.mjs";
import type { CloudWorkerStatus } from "./cloud-worker-status";
const host = vi.hoisted(() => ({
  active: "active", assets: true, native: true, listeners: new Set<(state: string) => void>(), back: null as null | (() => boolean),
  hookCalls: 0, options: null as null | { onCandidate(c: BasaltConditionalCandidate | null, source: unknown): void; onState(s: unknown): void },
  props: null as null | { active: boolean; pixelsEnabled: boolean; onFrame(e: { nativeEvent: Record<string, unknown> }): void; onCaptureStatus(e: { nativeEvent: Record<string, unknown> }): void },
  permission: vi.fn(), frameAck: vi.fn(), imuAck: vi.fn(), reset: vi.fn(), frame: vi.fn(),
  emit: true, mutation: null as null | ((c: BasaltConditionalCandidate) => void), badEvidence: false,
}));
vi.mock("react-native", async () => {
  const R = await import("react"); const box = (p: { children?: React.ReactNode }) => R.createElement("div", null, p.children);
  return { View: box, Text: (p: { children?: React.ReactNode }) => R.createElement("span", null, p.children), StyleSheet: { create: <T,>(v: T) => v },
    Pressable: (p: { children?: React.ReactNode; onPress?(): void; disabled?: boolean; accessibilityRole?: string; accessibilityState?: { checked?: boolean } }) =>
      R.createElement("button", { onClick: p.onPress, disabled: p.disabled, role: p.accessibilityRole, "aria-checked": p.accessibilityState?.checked }, p.children),
    AppState: { get currentState() { return host.active; }, addEventListener: (_: string, fn: (state: string) => void) => { host.listeners.add(fn); return { remove: () => host.listeners.delete(fn) }; } },
    BackHandler: { addEventListener: (_: string, fn: () => boolean) => { host.back = fn; return { remove: () => { host.back = null; } }; } },
  };
});
vi.mock("expo-camera", () => ({ Camera: { requestCameraPermissionsAsync: () => host.permission() } }));
vi.mock("../../../modules/walkthu-indoor-capture", async () => {
  const R = await import("react");
  const Native = R.forwardRef((props: NonNullable<typeof host.props>, ref) => {
    R.useImperativeHandle(ref, () => ({ acknowledgeFrame: host.frameAck, acknowledgeImu: host.imuAck }), []);
    R.useLayoutEffect(() => { host.props = props; }, [props]);
    R.useEffect(() => { props.onCaptureStatus({ nativeEvent: { protocol: "walkthu-android-capture-v1", state: "warming", sessionEpoch: "native-session" } }); }, []);
    return R.createElement("div", { "data-testid": "authored-native-camera" });
  });
  return { getIndoorCaptureView: () => host.native ? Native : null, prepareIndoorCaptureHandoff: () => "native-participant" };
});
vi.mock("../../../../../experiments/native-worker-vio/OfflineNativeWorkerHost", async () => {
  const R = await import("react");
  return { useOfflineNativeWorkerProcessor: (options: NonNullable<typeof host.options>) => {
    host.hookCalls++; host.options = options;
    const processor = R.useMemo(() => ({ processFrame: (frame: NativeCaptureFrame) => host.frame(frame), reset: () => host.reset() }), []);
    return { processor: host.assets ? processor : undefined, host: R.createElement("div", { "data-testid": "authored-offline-worker-host" }),
      availability: { status: host.assets ? "available" : "unavailable" }, snapshot: () => null };
  } };
});
import { BasaltIndoorSession, type BasaltSessionDiagnostic } from "./BasaltIndoorSession";
import { IndoorCaptureSession } from "./IndoorCaptureSession";
import type { IndoorTrackingEvent } from "@walkthrough/shared";
function candidate(frame: NativeCaptureFrame): BasaltConditionalCandidate {
  return { xM: 1, yM: 2, upM: 3, quaternionWxyz: [1, 0, 0, 0], qualification: "conditional",
    qualificationBasis: "explicit-unmeasured-Basalt-model-and-current-graph-lineage", coordinateBasis: "Basalt-world-XY-and-positive-Z-from-configured-gravity-model",
    physicalUp: null, reportedErrorM: null, walkingHeading: null, physicalFloor: null, nativeQualified: false,
    geometricInlierVerification: null, visualObservability: null, sameWorldRecoveryQualified: null,
    sourceClock: "android-api-common-timebase-explicit-prior", clockEpoch: frame.sessionEpoch, frameEpoch: "actual-backend-world",
    worldEpoch: "actual-backend-world", profileId: "declared-developer-model", profileRestartKey: "actual-profile", artifactSha256: BASALT_OBSERVED_MODULE_SHA256,
    reactorHandle: 1, observerInstanceEpoch: "actual-observer", targetNs: frame.sourceClock.value,
    consumedImuNs: (BigInt(frame.sourceClock.value) + BigInt(5_000_000)).toString(), emissionSteadyNs: "9007199254741000", receiptSteadyNs: "9007199254742000",
    captureId: frame.token, continuousLandmarks: 8, consecutiveSupportedEmissions: 3 };
}
function evidence(frame: NativeCaptureFrame, c: BasaltConditionalCandidate) {
  return { protocol: "native-worker-source-evidence/v1", captureId: host.badEvidence ? "wrong" : c.captureId,
    rawCameraFrameId: frame.frameId, rawCameraFrameEpoch: frame.frameEpoch, rawCameraSourceClock: frame.sourceClock, rawCameraReceiptClock: frame.receiptClock,
    metadataScope: { sessionEpoch: frame.sessionEpoch, cameraBindingEpoch: "binding", opticalFrameId: "logical-output", opticalEpoch: "0" },
    profileRestartKey: c.profileRestartKey, actualBackendConsumedNs: c.consumedImuNs, backendConsumedGridTimes: [c.targetNs], contributingNativeSources: [],
    consumptionMeaning: "dependencies-of-actual-consumed-derived-grid-not-raw-ABI-pop", sourceToHostMapping: null, nativeQualified: false };
}
function frame(index = 1): Record<string, unknown> {
  return { protocol: "walkthu-android-capture-v1", kind: "camera-frame-candidate", token: `native-session:frame-transport:callback-${index}`,
    sessionEpoch: "native-session", frameId: "native-session:image-coordinates", frameEpoch: "0", nativeFrameId: null,
    sourceClock: { id: "android-camera-imageinfo", epoch: "native-session", value: (BigInt("9007199254740993") + BigInt(index * 100000000)).toString(), unit: "ns", semantics: "api-image-timestamp", timestampSource: "unknown" },
    receiptClock: { id: "android-elapsed-realtime", epoch: "native-session", value: (BigInt("9007199354740993") + BigInt(index * 100000000)).toString(), unit: "ns", semantics: "receipt-only" },
    outputWidth: 160, outputHeight: 120, outputRowStride: 160, format: "gray8", rotationDegreesToUpright: 0, rotationAppliedToPixels: false,
    sourceDimensions: [640, 480], cropRect: [0, 0, 640, 480], sourceRowStride: 640, sourcePixelStride: 1,
    pixelTransform: "sourceX=left+floor((2*x+1)*cropWidth/(2*outputWidth));sourceY=top+floor((2*y+1)*cropHeight/(2*outputHeight));no-rotation",
    pixelsBase64: Buffer.from(new Uint8Array(160 * 120)).toString("base64"), captureResultMatched: false, captureResult: null, captureResultFrameNumber: null,
    mappingErrorNs: null, intrinsics: null, extrinsics: null, mirroring: "unknown", acquisitionQualification: "unknown", backendCalibrationEligible: false };
}
const view = (events: IndoorTrackingEvent[] = [], diagnostics: BasaltSessionDiagnostic[] = [], scope = "owner/walk", close = vi.fn(), onWorkerDiagnostics?: (status: CloudWorkerStatus) => void) =>
  React.createElement(BasaltIndoorSession, { ownerScope: scope, onClose: close, onWorkerDiagnostics, onEvent: (event, diagnostic) => { events.push(event); diagnostics.push(diagnostic); } });
async function open() {
  fireEvent.click(screen.getByRole("checkbox")); fireEvent.click(await screen.findByRole("button", { name: "Start camera" }));
  await screen.findByTestId("authored-native-camera");
}
async function send(index = 1) { await act(async () => { host.props?.onFrame({ nativeEvent: frame(index) }); await Promise.resolve(); }); await waitFor(() => expect(host.frame).toHaveBeenCalledTimes(index)); }
beforeEach(() => {
  cleanup(); vi.clearAllMocks(); host.active = "active"; host.assets = true; host.native = true; host.listeners.clear(); host.back = null;
  host.hookCalls = 0; host.options = null; host.props = null; host.emit = true; host.mutation = null; host.badEvidence = false;
  host.permission.mockReset().mockResolvedValue({ granted: true }); host.frameAck.mockReset().mockResolvedValue(true); host.imuAck.mockReset().mockResolvedValue(true); host.reset.mockReset();
  host.frame.mockReset().mockImplementation(async (packet: NativeCaptureFrame) => {
    if (host.emit) { const c = candidate(packet); host.mutation?.(c); host.options?.onCandidate(c, evidence(packet, c)); }
    return { state: "observed", featureCount: 12, reason: "authored-fake-worker-output" };
  });
});
const workerState = (patch: Partial<NativeWorkerState> = {}): NativeWorkerState => ({ phase: "ready", reason: "actual-worker-ready-awaiting-bracketed-source",
  generation: 0, startupFramesNotAdmitted: 1, startupImuRecordsUnknown: 7, completedFrames: 0, nativeQualified: false,
  metricPose: null, graphHealth: null, continuityQualified: null, conditionalEligible: false, lastBackend: null, ...patch });
describe("optional actual-controller/Worker diagnostic projection with authored native/Worker seams", () => {
  it("reports Worker completion and actual native ACK fulfillment separately", async () => {
    let complete!: () => void, acknowledge!: (value: boolean) => void;
    const work = new Promise<void>(resolve => { complete = resolve; });
    const ack = new Promise<boolean>(resolve => { acknowledge = resolve; });
    const markers: CloudWorkerStatus[] = []; host.emit = false; host.frameAck.mockReturnValueOnce(ack);
    host.frame.mockImplementationOnce(async () => {
      const owner = host.options; owner?.onState(workerState()); await work;
      owner?.onState(workerState({ completedFrames: 1, lastBackend: { actualConsumedNs: "12", backendConsumedGridTimes: ["2", "7", "12"], raw: "must-not-export" } }));
      return { state: "seeded", featureCount: 0, reason: "authored-worker-contract" };
    });
    render(view([], [], "owner/walk", vi.fn(), value => markers.push(value))); await open(); await send();
    expect(markers.at(-1)).toMatchObject({ phase: "ready", completedFrames: 0, kernelReadyObserved: true, transportAckSuccesses: 0 });
    await act(async () => { complete(); });
    expect(markers.at(-1)).toMatchObject({ completedFrames: 1, lastConsumedDerivedGridRecords: 3, transportAckSuccesses: 0 });
    await act(async () => { acknowledge(true); });
    await waitFor(() => expect(markers.at(-1)?.frameAckSuccesses).toBe(1));
    expect(markers.at(-1)?.imuAckSuccesses).toBe(0);
    expect(JSON.stringify(markers)).not.toMatch(/must-not-export|pixelsBase64|actualConsumedNs|targetNs|quaternion/);
  });
  it("commits a replacement diagnostics observer without restarting the active source", async () => {
    const first: CloudWorkerStatus[] = [], second: CloudWorkerStatus[] = [];
    const ui = render(view([], [], "owner/walk", vi.fn(), value => first.push(value)));
    await open(); const owner = host.options, resetCount = host.reset.mock.calls.length;
    ui.rerender(view([], [], "owner/walk", vi.fn(), value => second.push(value)));
    const oldCount = first.length;
    act(() => owner?.onState(workerState()));
    expect(first).toHaveLength(oldCount); expect(second.at(-1)).toMatchObject({ phase: "ready", kernelReadyObserved: true });
    expect(host.reset).toHaveBeenCalledTimes(resetCount); expect(host.permission).toHaveBeenCalledOnce();
    expect(screen.getByTestId("authored-native-camera")).toBeTruthy();
  });
  it("scope replacement ignores old Worker callbacks without reviving readiness", async () => {
    const markers: CloudWorkerStatus[] = []; const ui = render(view([], [], "first", vi.fn(), value => markers.push(value)));
    await open(); const old = host.options; act(() => old?.onState(workerState()));
    ui.rerender(view([], [], "second", vi.fn(), value => markers.push(value)));
    const count = markers.length; act(() => old?.onState(workerState({ completedFrames: 999 })));
    expect(markers).toHaveLength(count); expect(markers.at(-1)).toMatchObject({ phase: "retired", kernelReadyObserved: false });
    fireEvent.click(screen.getByRole("checkbox")); expect(markers.at(-1)).toMatchObject({ phase: "idle", completedFrames: null, kernelReadyObserved: false });
  });
  it("keeps a genuine Worker failure visible after camera retirement", async () => {
    const markers: CloudWorkerStatus[] = []; render(view([], [], "owner/walk", vi.fn(), value => markers.push(value))); await open();
    act(() => host.options?.onState(workerState({ phase: "failed", reason: "native-processor-total-frame-deadline" })));
    expect(markers.at(-1)).toMatchObject({ phase: "failed", reason: "native-processor-total-frame-deadline", kernelReadyObserved: false, transportAckSuccesses: null });
    expect(screen.getByRole("checkbox").getAttribute("aria-checked")).toBe("false");
  });
});
afterEach(cleanup);
describe("Basalt source composition with actual capture controller and authored Worker/native hosts", () => {
  it("is inert until explicit unmeasured-model opt-in and camera start", async () => {
    render(view()); expect(host.hookCalls).toBe(0); expect(host.permission).not.toHaveBeenCalled(); expect(screen.queryByText(/position unavailable/)).toBeNull();
    fireEvent.click(screen.getByRole("checkbox")); await screen.findByRole("button", { name: "Start camera" });
    expect(host.hookCalls).toBeGreaterThan(0); expect(host.permission).not.toHaveBeenCalled(); expect(screen.queryByTestId("authored-native-camera")).toBeNull();
  });
  it("passes actual native frame through controller/processor and emits only the hook candidate with raw clocks", async () => {
    const events: IndoorTrackingEvent[] = [], diagnostics: BasaltSessionDiagnostic[] = []; render(view(events, diagnostics)); await open(); await send();
    expect(host.frame).toHaveBeenCalledOnce(); expect(host.props?.pixelsEnabled).toBe(true); const e = events.find(e => e.kind === "provider-pose");
    expect(e).toMatchObject({ kind: "provider-pose", clock: { id: "basalt-js-receipt", semantics: "receipt-only", mappedSessionMs: null, mappingErrorMs: null },
      pose: { providerId: "basalt-observer-conditional", frameEpoch: "actual-backend-world", xM: 1, yM: 2, upM: 3, qualification: "conditional", nativeBuildId: null, physicalFloorId: null } });
    expect(diagnostics[0]).toMatchObject({ raw: { source: "walkthu-basalt-viewer-source-v1", sessionEpoch: "native-session", targetNs: frame().sourceClock && (frame().sourceClock as { value: string }).value },
      projectionEvidence: { basis: "conditional-configured-basalt-gravity-model", physicalUp: "unknown" }, sourceInput: { rawCameraFrameEpoch: "0", sourceToHostMapping: null } });
    expect(JSON.stringify(diagnostics)).not.toContain("pixelsBase64"); expect(events.some(e => e.kind === "confirm-location")).toBe(false);
    expect(screen.getByText("Conditional camera signal active.")).toBeTruthy();
  });
  it("feature counts/ready backend snapshots alone cannot create a pose", async () => {
    const events: IndoorTrackingEvent[] = []; host.emit = false; render(view(events)); await open(); await send();
    act(() => host.options?.onState({ phase: "ready", completedFrames: 100, lastBackend: { finite: true, pose: [999, 999, 999] } }));
    expect(events.some(e => e.kind === "provider-pose" && e.pose.tracking === "tracking")).toBe(false);
  });
  it("candidate callbacks without an owned current native frame fail closed", async () => {
    const events: IndoorTrackingEvent[] = []; render(view(events)); await open();
    act(() => host.options?.onCandidate({} as BasaltConditionalCandidate, null)); expect(events.every(e => e.kind !== "provider-pose" || e.pose.tracking !== "tracking")).toBe(true);
    expect(screen.getByRole("checkbox").getAttribute("aria-checked")).toBe("false");
  });
  it("rejects mismatched current source provenance", async () => {
    const events: IndoorTrackingEvent[] = []; host.badEvidence = true; render(view(events)); await open(); await send();
    expect(events.some(e => e.kind === "provider-pose" && e.pose.tracking === "tracking")).toBe(false);
  });
  it("null candidate immediately retires an existing source with a null-order loss", async () => {
    const events: IndoorTrackingEvent[] = []; render(view(events)); await open(); await send(); act(() => host.options?.onCandidate(null, null));
    expect(events.at(-1)).toMatchObject({ kind: "provider-pose", clock: { value: null }, pose: { tracking: "lost", frameEpoch: "actual-backend-world" } });
    expect(screen.getByRole("checkbox").getAttribute("aria-checked")).toBe("false");
  });
  it("stop disables the camera/worker run and cannot auto-start after a late candidate", async () => {
    const events: IndoorTrackingEvent[] = []; render(view(events)); await open(); await send(); const old = host.options;
    fireEvent.click(screen.getByRole("button", { name: "Stop camera" })); const length = events.length;
    act(() => old?.onCandidate({} as BasaltConditionalCandidate, null)); expect(events).toHaveLength(length); expect(host.reset).toHaveBeenCalled();
    expect(screen.queryByTestId("authored-native-camera")).toBeNull(); expect(host.permission).toHaveBeenCalledOnce();
  });
  it("background retires capture and foreground still requires a new opt-in", async () => {
    const events: IndoorTrackingEvent[] = []; render(view(events)); await open(); await send();
    act(() => { for (const fn of [...host.listeners]) fn("background"); });
    act(() => { for (const fn of [...host.listeners]) fn("active"); });
    expect(screen.getByRole("checkbox").getAttribute("aria-checked")).toBe("false"); expect(host.permission).toHaveBeenCalledOnce();
    expect(events.at(-1)).toMatchObject({ kind: "provider-pose", pose: { tracking: "lost" } });
  });
  it("scope replacement retires old callbacks and never emits a page/floor/fix", async () => {
    const events: IndoorTrackingEvent[] = []; const ui = render(view(events)); await open(); await send(); const old = host.options;
    ui.rerender(view(events, [], "other-owner/walk")); const count = events.length; act(() => old?.onCandidate({} as BasaltConditionalCandidate, null));
    expect(events).toHaveLength(count); expect(screen.getByRole("checkbox").getAttribute("aria-checked")).toBe("false");
    expect(events.every(e => e.kind === "provider-pose" || e.kind === "signal-status")).toBe(true);
  });
  it("world/profile changes cannot silently recycle external registration", async () => {
    const events: IndoorTrackingEvent[] = []; render(view(events)); await open(); await send(); host.frameAck.mockClear();
    host.mutation = c => { (c as { worldEpoch: string }).worldEpoch = "other-world"; }; await send(2);
    expect(events.filter(e => e.kind === "provider-pose" && e.pose.tracking === "tracking")).toHaveLength(1);
    expect(events.at(-1)).toMatchObject({ kind: "provider-pose", pose: { tracking: "lost" } });
  });
  it("nonfinite candidate coordinates never reach the viewer as tracking", async () => {
    const events: IndoorTrackingEvent[] = []; host.mutation = c => { (c as { xM: number }).xM = NaN; };
    render(view(events)); await open(); await send(); expect(events.some(e => e.kind === "provider-pose" && e.pose.tracking === "tracking")).toBe(false);
    expect(screen.getByRole("checkbox").getAttribute("aria-checked")).toBe("false");
  });
  it("receipt clock rollback invalidates an active candidate instead of clamping a fresh pose", async () => {
    const events: IndoorTrackingEvent[] = []; render(view(events)); await open(); await send();
    const spy = vi.spyOn(performance, "now").mockReturnValue(-1);
    try { await send(2); } finally { spy.mockRestore(); }
    expect(events.filter(e => e.kind === "provider-pose" && e.pose.tracking === "tracking")).toHaveLength(1);
    expect(events.at(-1)).toMatchObject({ kind: "provider-pose", clock: { value: null }, pose: { tracking: "lost" } });
  });
  it("scope change cancels pending permission without starting a later camera", async () => {
    let resolve!: (v: { granted: boolean }) => void;
    host.permission.mockReturnValueOnce(new Promise<{ granted: boolean }>(done => { resolve = done; }));
    const ui = render(view()); fireEvent.click(screen.getByRole("checkbox")); fireEvent.click(await screen.findByRole("button", { name: "Start camera" }));
    ui.rerender(view([], [], "new-owner/walk")); await act(async () => { resolve({ granted: true }); await Promise.resolve(); });
    expect(screen.queryByTestId("authored-native-camera")).toBeNull(); expect(screen.getByRole("checkbox").getAttribute("aria-checked")).toBe("false");
  });
  it("malformed callback evidence retires a live source even when the Worker swallows observer errors", async () => {
    const events: IndoorTrackingEvent[] = []; render(view(events)); await open(); await send();
    act(() => host.options?.onCandidate({} as BasaltConditionalCandidate, { protocol: "native-worker-source-evidence/v1" }));
    expect(events.at(-1)).toMatchObject({ kind: "provider-pose", clock: { value: null }, pose: { tracking: "lost" } });
    expect(screen.queryByTestId("authored-native-camera")).toBeNull();
  });
  it("Worker failure closes an opted-in run and emits loss", async () => {
    const events: IndoorTrackingEvent[] = []; render(view(events)); await open(); await send(); act(() => host.options?.onState({ phase: "failed", reason: "actual-source-loss" }));
    expect(events.at(-1)).toMatchObject({ kind: "provider-pose", pose: { tracking: "lost" } }); expect(screen.queryByTestId("authored-native-camera")).toBeNull();
  });
  it("unavailable offline assets never mount camera or request permission", async () => {
    host.assets = false; render(view()); fireEvent.click(screen.getByRole("checkbox")); await screen.findByText("Offline tracking unavailable in this build.");
    expect(screen.queryByRole("button", { name: "Start camera" })).toBeNull(); expect(host.permission).not.toHaveBeenCalled();
  });
  it("default diagnostic presentation stays compatible with old callers", async () => {
    render(React.createElement(IndoorCaptureSession, { onClose: vi.fn() })); await screen.findByRole("button", { name: "Start sources" });
    expect(screen.getByText("Indoor sources · position unavailable")).toBeTruthy(); expect(screen.queryByText("Camera source")).toBeNull();
  });
  it("hardware back closes once and retires the actual run", async () => {
    const close = vi.fn(), events: IndoorTrackingEvent[] = []; render(view(events, [], "owner/walk", close)); await open(); await send();
    act(() => { host.back?.(); }); expect(close).toHaveBeenCalledOnce(); expect(events.at(-1)).toMatchObject({ kind: "provider-pose", pose: { tracking: "lost" } });
  });
});
