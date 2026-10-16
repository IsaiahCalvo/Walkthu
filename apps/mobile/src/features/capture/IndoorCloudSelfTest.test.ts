// SPDX-License-Identifier: MIT
// @vitest-environment jsdom
import React from "react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const native = vi.hoisted(() => ({ permission: vi.fn(), frameAck: vi.fn(), imuAck: vi.fn(), reset: vi.fn(),
  props: null as null | { onFrame(e: { nativeEvent: Record<string, unknown> }): void; onCaptureStatus(e: { nativeEvent: Record<string, unknown> }): void },
  available: true, mounts: 0, authoredMounts: 0, workerCalls: 0, genericAvailable:false,genericMounts:0,flowAvailable:false,authoredFlowMounts:0,flowMounts:0,flowProps:null as null | {onClose():void;onWorkerDiagnostics?(status:import("./original-flow-worker-status").OriginalFlowWorkerStatus):void}, active: "active", listeners: new Set<(value: string) => void>() }));
vi.mock("react-native", async () => {
  const R = await import("react");
  const box = (p: { children?: React.ReactNode }) => R.createElement("div", null, p.children);
  return { View: box, ScrollView:box,Text: box, StyleSheet: { create: <T,>(value: T) => value },
    Pressable: (p: { children?: React.ReactNode; onPress?(): void; disabled?: boolean; accessibilityRole?: string; accessibilityState?: { checked?: boolean } }) =>
      R.createElement("button", { onClick: p.onPress, disabled: p.disabled, role: p.accessibilityRole, "aria-checked": p.accessibilityState?.checked }, p.children),
    AppState: { get currentState() { return native.active; }, addEventListener: (_: string, fn: (s: string) => void) => { native.listeners.add(fn); return { remove: () => native.listeners.delete(fn) }; } },
    BackHandler: { addEventListener: () => ({ remove() {} }) },
  };
});
vi.mock("expo-camera", () => ({ Camera: { requestCameraPermissionsAsync: () => native.permission() } }));
vi.mock("../../../modules/walkthu-indoor-capture", async () => {
  const R = await import("react");
  const Native = R.forwardRef((props: NonNullable<typeof native.props>, ref) => {
    R.useImperativeHandle(ref, () => ({ acknowledgeFrame: native.frameAck, acknowledgeImu: native.imuAck }), []);
    R.useLayoutEffect(() => { native.props = props; }, [props]);
    R.useEffect(() => { native.mounts++; props.onCaptureStatus({ nativeEvent: { protocol: "walkthu-android-capture-v1", state: "warming", sessionEpoch: "authored-native" } }); return () => { native.mounts--; }; }, []);
    return R.createElement("div", { "data-testid": "mock-native-camera" });
  });
  return { getIndoorCaptureView: () => native.available ? Native : null, prepareIndoorCaptureHandoff: () => "native-participant" };
});
vi.mock("../../../../../experiments/native-worker-vio/OfflineNativeWorkerHost", async () => {
  const R = await import("react");
  return { useOfflineNativeWorkerProcessor: () => {
    native.workerCalls++;
    const processor = R.useMemo(() => ({ processFrame: async () => ({ state: "unknown", featureCount: 0 }), reset: native.reset }), []);
    return { processor, availability: { status: "available" }, host: R.createElement("div", { "data-testid": "mock-worker-host" }) };
  } };
});
// The authored leaf has its own real lifecycle controls; this seam checks mode ownership only.
vi.mock("./IndoorCloudWorkerFixture", async () => {
  const R = await import("react");
  return { IndoorCloudWorkerFixture: ({ onClose }: { onClose(): void }) => {
    R.useEffect(() => { native.authoredMounts++; return () => { native.authoredMounts--; }; }, []);
    return R.createElement("div", { "data-testid": "authored-fixture-port" },
      R.createElement("button", { onClick: onClose }, "Close"));
  } };
});
vi.mock("../../../modules/walkthu-vio-assets/original-flow",()=>({probeOriginalFlowAssetCapability:async()=>({status:native.flowAvailable?"available":"unavailable",assetsVerified:native.flowAvailable,runtimeProtocol:"walkthu-original-flow-native-worker-assets/v1",frontendSha256:"fd7751a110df17204dc2b1e346b93679c679a2f0770aa9417bf12df2d1f74bd9",backendSha256:"659bc07edfef93fc786cd1c6314c1374b0053ae24c8fc8f88aaf70b23b63e701"})}));
vi.mock("../../../modules/walkthu-vio-assets/generic-flow",()=>({probeGenericFlowAssetCapability:async()=>({status:native.genericAvailable?"available":"unavailable"})}));
vi.mock("./AuthoredGenericFlowSelfTest",async()=>{const R=await import("react");return{AuthoredGenericFlowSelfTest:({onClose}:{onClose():void})=>{R.useEffect(()=>{native.genericMounts++;return()=>{native.genericMounts--;};},[]);return R.createElement("div",{"data-testid":"authored-generic-flow-port"},R.createElement("button",{onClick:onClose},"Close"));}};});
vi.mock("./OriginalFlowIndoorSession",async()=>{const R=await import("react");return{OriginalFlowIndoorSession:(props:NonNullable<typeof native.flowProps>)=>{native.flowProps=props;R.useEffect(()=>{native.flowMounts++;return()=>{native.flowMounts--;};},[]);return R.createElement("div",{"data-testid":"new-original-flow-port"},R.createElement("button",{onClick:props.onClose},"Close"));}};});
vi.mock("../../../../../experiments/basalt-frontend-pipeline/native-worker-host/AuthoredOriginalFlowSelfTest",async()=>{const R=await import("react");return{AuthoredOriginalFlowSelfTest:({onClose}:{onClose():void})=>{R.useEffect(()=>{native.authoredFlowMounts++;return()=>{native.authoredFlowMounts--;};},[]);return R.createElement("div",{"data-testid":"authored-original-flow-port"},R.createElement("button",{onClick:onClose},"Close"));}};});
vi.mock("../../lib/supabase", () => { throw Error("Self-test must not load Supabase"); });
import { IndoorCloudSelfTest } from "./IndoorCloudSelfTest";
import { IndoorCaptureSession, type IndoorCaptureDiagnostics } from "./IndoorCaptureSession";
const text = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");
function config(environment: Record<string, string | undefined>) {
  const original = JSON.parse(text("app.json")).expo;
  const configModule = { exports: {} as { default(context: { config: unknown }): typeof original } };
  runInNewContext(ts.transpileModule(text("app.config.ts"), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText,
    { module: configModule, exports: configModule.exports, process: { env: environment } });
  return { original, result: configModule.exports.default({ config: original }) };
}
function entry(expoConfig: unknown) {
  const calls: string[] = []; let registered: unknown;
  const SelfTest = () => null; const Normal = () => null;
  const require = (name: string) => {
    calls.push(name);
    if (name === "expo") return { registerRootComponent: (value: unknown) => { registered = value; } };
    if (name === "expo-constants") return { default: { expoConfig }, __esModule: true };
    if (name === "./src/features/capture/IndoorCloudSelfTest") return { IndoorCloudSelfTest: SelfTest };
    if (name === "./src/App") return { default: Normal };
    throw Error("Unexpected entry import");
  };
  runInNewContext(ts.transpileModule(text("index.js"), { compilerOptions: { module: ts.ModuleKind.CommonJS, allowJs: true } }).outputText, { require, exports: {} });
  return { calls, registered, SelfTest, Normal };
}
beforeEach(() => {
  native.genericAvailable=false;native.genericMounts=0;native.flowAvailable=false;native.authoredFlowMounts=0;native.flowMounts=0;native.flowProps=null; cleanup(); native.permission.mockReset().mockResolvedValue({ granted: true }); native.reset.mockReset(); native.frameAck.mockReset().mockResolvedValue(true); native.imuAck.mockReset().mockResolvedValue(true); native.props = null; native.available = true; native.mounts = 0; native.workerCalls = 0; native.active = "active"; native.listeners.clear(); });
afterEach(cleanup);
describe("explicit build configuration and lazy native root selection", () => {
  it.each([{}, { WALKTHU_INDOOR_SELF_TEST: "1" }, { WALKTHU_INDOOR_ANDROID_BUILD: "true", WALKTHU_INDOOR_SELF_TEST: "1" }])("leaves normal app configuration and route unchanged for %j", env => {
    const c = config(env); expect(c.result).toBe(c.original);
    const e = entry(c.result); expect(e.registered).toBe(e.Normal); expect(e.calls).not.toContain("./src/features/capture/IndoorCloudSelfTest");
  });
  it("keeps the existing Android variant on the normal app without the explicit self-test flag", () => {
    const c = config({ WALKTHU_INDOOR_ANDROID_BUILD: "1" }); expect(c.result.extra.walkthuIndoorSelfTest).toBe(false);
    const e = entry(c.result); expect(e.registered).toBe(e.Normal);
  });
  it("selects only the local screen with both explicit build flags", () => {
    const c = config({ WALKTHU_INDOOR_ANDROID_BUILD: "1", WALKTHU_INDOOR_SELF_TEST: "1" });
    const e = entry(c.result); expect(e.registered).toBe(e.SelfTest);
    expect(e.calls).toEqual(["expo", "expo-constants", "./src/features/capture/IndoorCloudSelfTest"]);
  });
  it.each([null, { extra: { walkthuIndoorAndroidBuild: true, walkthuIndoorSelfTest: true } },
    { android: { package: "com.kalvoe.walkthrough" }, extra: { walkthuIndoorAndroidBuild: true, walkthuIndoorSelfTest: true } },
    { android: { package: "com.kalvoe.walkthu.indoor" }, extra: { walkthuIndoorAndroidBuild: "1", walkthuIndoorSelfTest: true } }])("refuses missing/ordinary/malformed variant metadata %j", metadata => {
    const e = entry(metadata); expect(e.registered).toBe(e.Normal);
  });
  it("preserves variant update/identity defaults when self-test is enabled", () => {
    const c = config({ WALKTHU_INDOOR_ANDROID_BUILD: "1" }).result;
    const gated = config({ WALKTHU_INDOOR_ANDROID_BUILD: "1", WALKTHU_INDOOR_SELF_TEST: "1" }).result;
    expect({ ...gated, extra: { ...gated.extra, walkthuIndoorSelfTest: false } }).toEqual(c);
  });
});
describe("actual capture and Basalt composition with mocked native/worker boundaries", () => {
  it("exposes the accessible versioned Worker marker without inventing startup success", () => {
    render(React.createElement(IndoorCloudSelfTest)); expect(screen.queryByText(/^WALKTHU_WORKER_STATUS /)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Open offline Basalt" }));
    const text = screen.getByText(/^WALKTHU_WORKER_STATUS /).textContent!;
    expect(JSON.parse(text.slice("WALKTHU_WORKER_STATUS ".length))).toMatchObject({ protocol: "walkthu-cloud-worker-status/v2",
      phase: "idle", generation: null, completedFrames: null, kernelReadyObserved: false, transportAckSuccesses: null, imuAbiCommandCount: null, nativeQualified: false, metricPose: null });
    expect(native.workerCalls).toBe(0); expect(native.permission).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Close" })); expect(screen.queryByText(/^WALKTHU_WORKER_STATUS /)).toBeNull();
  });
  it("opens only the separately selected authored leaf without native counters or a camera source", () => {
    render(React.createElement(IndoorCloudSelfTest)); expect(native.authoredMounts).toBe(0);
    fireEvent.click(screen.getByRole("button", { name: "Run authored Worker check" }));
    expect(native.authoredMounts).toBe(1); expect(screen.getByTestId("authored-fixture-port")).toBeTruthy();
    expect(native.mounts).toBe(0); expect(native.workerCalls).toBe(0); expect(native.permission).not.toHaveBeenCalled();
    expect(screen.queryByText(/^WALKTHU_WORKER_STATUS /)).toBeNull();
    expect(screen.queryByText(/^Frame ACK successes/)).toBeNull();
    expect(screen.getByText(/Events 0 · candidates 0 · losses 0/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Close" })); expect(native.authoredMounts).toBe(0);
    expect(screen.queryByTestId("authored-fixture-port")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Run authored Worker check" })); expect(native.authoredMounts).toBe(1);
  });
  it("requests no camera or Worker on the initial local menu", () => {
    render(React.createElement(IndoorCloudSelfTest)); expect(native.permission).not.toHaveBeenCalled(); expect(native.workerCalls).toBe(0); expect(native.mounts).toBe(0);
    expect(screen.getByText(/Events 0 · candidates 0 · losses 0/)).toBeTruthy();
  });
  it("opens real diagnostics without camera until Start, then closes and reopens stopped", async () => {
    render(React.createElement(IndoorCloudSelfTest)); fireEvent.click(screen.getByRole("button", { name: "Open capture diagnostics" }));
    expect(native.permission).not.toHaveBeenCalled(); expect(native.workerCalls).toBe(0); expect(native.mounts).toBe(0);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Start sources" })); });
    expect(native.mounts).toBe(1); expect(native.permission).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole("button", { name: "Close" })); expect(native.mounts).toBe(0);
    fireEvent.click(screen.getByRole("button", { name: "Open capture diagnostics" })); expect(native.mounts).toBe(0); expect(native.permission).toHaveBeenCalledOnce();
  });
  it("requires actual Basalt opt-in and camera Start separately, never fabricating candidates", async () => {
    render(React.createElement(IndoorCloudSelfTest)); fireEvent.click(screen.getByRole("button", { name: "Open offline Basalt" }));
    expect(native.workerCalls).toBe(0); expect(native.permission).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("checkbox")); expect(native.workerCalls).toBeGreaterThan(0); expect(native.mounts).toBe(0);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Start camera" })); });
    expect(native.mounts).toBe(1); expect(screen.getByText(/Events 0 · candidates 0 · losses 0/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Close" })); expect(native.mounts).toBe(0);
    fireEvent.click(screen.getByRole("button", { name: "Open offline Basalt" })); expect(screen.getByRole("checkbox").getAttribute("aria-checked")).toBe("false");
  });
  it("backgrounds an active Basalt camera without restarting on foreground", async () => {
    render(React.createElement(IndoorCloudSelfTest)); fireEvent.click(screen.getByRole("button", { name: "Open offline Basalt" })); fireEvent.click(screen.getByRole("checkbox"));
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Start camera" })); });
    act(() => { native.active = "background"; for (const fn of native.listeners) fn("background"); }); expect(native.mounts).toBe(0);
    act(() => { native.active = "active"; for (const fn of native.listeners) fn("active"); }); expect(native.mounts).toBe(0); expect(native.permission).toHaveBeenCalledOnce();
  });
});

const deferred = <T,>() => { let resolve!: (value: T) => void; const promise = new Promise<T>(done => { resolve = done; }); return { promise, resolve }; };
function rawFrame(index = 1): Record<string, unknown> {
  return { protocol: "walkthu-android-capture-v1", kind: "camera-frame-candidate", token: `authored-native:frame-transport:callback-${index}`,
    sessionEpoch: "authored-native", frameId: "authored-native:image-coordinates", frameEpoch: "0", nativeFrameId: null,
    sourceClock: { id: "android-camera-imageinfo", epoch: "authored-native", value: String(index * 100000000), unit: "ns", semantics: "api-image-timestamp", timestampSource: "unknown" },
    receiptClock: { id: "android-elapsed-realtime", epoch: "authored-native", value: String(index * 100000000 + 1000), unit: "ns", semantics: "receipt-only" },
    outputWidth: 160, outputHeight: 120, outputRowStride: 160, format: "gray8", rotationDegreesToUpright: 0, rotationAppliedToPixels: false,
    sourceDimensions: [640, 480], cropRect: [0, 0, 640, 480], sourceRowStride: 640, sourcePixelStride: 1,
    pixelTransform: "sourceX=left+floor((2*x+1)*cropWidth/(2*outputWidth));sourceY=top+floor((2*y+1)*cropHeight/(2*outputHeight));no-rotation",
    pixelsBase64: null, captureResultMatched: false, captureResult: null, captureResultFrameNumber: null,
    mappingErrorNs: null, intrinsics: null, extrinsics: null, mirroring: "unknown", acquisitionQualification: "unknown", backendCalibrationEligible: false };
}
async function diagnosticsStart() {
  fireEvent.click(screen.getByRole("button", { name: "Open capture diagnostics" }));
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Start sources" })); });
}
describe("actual accepted-frame/awaited-ACK diagnostics without raw-event exposure", () => {
  it("shows frame acceptance before ACK resolves and success only after the actual promise", async () => {
    const ack = deferred<boolean>(); native.frameAck.mockReturnValueOnce(ack.promise);
    render(React.createElement(IndoorCloudSelfTest)); await diagnosticsStart();
    await act(async () => { native.props?.onFrame({ nativeEvent: rawFrame() }); });
    expect(screen.getByText(/Frames accepted 1 · ACK successes \(all channels\) 0 · failures 0/)).toBeTruthy();
    await act(async () => { ack.resolve(true); });
    expect(screen.getByText(/Frames accepted 1 · ACK successes \(all channels\) 1 · failures 0/)).toBeTruthy();
    expect(screen.queryByText(/authored-native|100001000|pixelsBase64/)).toBeNull();
  });
  it("does not count rejected ACKs as success", async () => {
    native.frameAck.mockResolvedValueOnce(false); render(React.createElement(IndoorCloudSelfTest)); await diagnosticsStart();
    await act(async () => { native.props?.onFrame({ nativeEvent: rawFrame() }); });
    expect(screen.getByText(/Frames accepted 1 · ACK successes \(all channels\) 0 · failures 1/)).toBeTruthy(); expect(native.mounts).toBe(0);
  });
  it("ignores late ACKs and callbacks after Stop and resets on Close/reopen", async () => {
    const ack = deferred<boolean>(); native.frameAck.mockReturnValueOnce(ack.promise);
    render(React.createElement(IndoorCloudSelfTest)); await diagnosticsStart(); const old = native.props;
    await act(async () => { old?.onFrame({ nativeEvent: rawFrame() }); });
    fireEvent.click(screen.getByRole("button", { name: "Stop sources" }));
    await act(async () => { ack.resolve(true); old?.onFrame({ nativeEvent: rawFrame(2) }); });
    expect(screen.getByText(/Frames accepted 1 · ACK successes \(all channels\) 0 · failures 0/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Close" })); fireEvent.click(screen.getByRole("button", { name: "Open capture diagnostics" }));
    expect(screen.getByText(/Frames accepted 0 · ACK successes \(all channels\) 0 · failures 0/)).toBeTruthy();
    await act(async () => { old?.onFrame({ nativeEvent: rawFrame(3) }); });
    expect(screen.getByText(/Frames accepted 0 · ACK successes \(all channels\) 0 · failures 0/)).toBeTruthy();
  });
  it("exports only immutable primitive aggregate fields, and a throwing observer cannot reject an ACK", async () => {
    const summaries: IndoorCaptureDiagnostics[] = []; const report = (summary: IndoorCaptureDiagnostics) => { summaries.push(summary); throw Error("authored presentation failure"); };
    render(React.createElement(IndoorCaptureSession, { onClose() {}, onDiagnostics: report }));
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Start sources" })); });
    await act(async () => { native.props?.onFrame({ nativeEvent: rawFrame() }); });
    expect(summaries.at(-1)).toMatchObject({ counterScope: "controller-instance-lifetime", framesAccepted: 1, transportAckSuccesses: 1, transportAckFailures: 0 });
    expect(Object.isFrozen(summaries.at(-1))).toBe(true);
    expect(Object.keys(summaries.at(-1)!)).toEqual(["counterScope", "generation", "phase", "active", "framesAccepted", "imuBatchesAccepted", "imuSamplesAccepted", "auxiliaryBatchesAccepted", "transportAckSuccesses", "transportAckFailures", "frameAckSuccesses", "imuAckSuccesses", "auxiliaryAckSuccesses"]);
    expect(native.mounts).toBe(1);
  });
});

describe("native type lookup and per-controller lifecycle ownership", () => {
  it("keeps denied permission stopped and reports no invented ACK", async () => {
    native.permission.mockResolvedValueOnce({ granted: false }); render(React.createElement(IndoorCloudSelfTest)); await diagnosticsStart();
    expect(native.mounts).toBe(0); expect(native.frameAck).not.toHaveBeenCalled(); expect(screen.getByText(/denied · 0 features/)).toBeTruthy();
    expect(screen.getByText(/Frames accepted 0 · ACK successes \(all channels\) 0 · failures 0/)).toBeTruthy();
  });
  it("keeps an absent native module explicitly unavailable without requesting permission", () => {
    native.available = false; render(React.createElement(IndoorCloudSelfTest)); fireEvent.click(screen.getByRole("button", { name: "Open capture diagnostics" }));
    expect(screen.getByText("Indoor capture unavailable in this build")).toBeTruthy(); expect(screen.queryByRole("button", { name: "Start sources" })).toBeNull();
    expect(native.permission).not.toHaveBeenCalled(); expect(native.mounts).toBe(0);
  });
  it("a retired processor/controller permission cannot disable or mount over the new owner", async () => {
    const firstPermission = deferred<{ granted: boolean }>(); native.permission.mockReturnValueOnce(firstPermission.promise);
    const a = { processFrame: async () => ({ state: "unknown" as const, featureCount: 0, reason: "authored-a" }), reset: vi.fn() };
    const b = { processFrame: async () => ({ state: "unknown" as const, featureCount: 0, reason: "authored-b" }), reset: vi.fn() };
    const summaries: IndoorCaptureDiagnostics[] = []; const report = (summary: IndoorCaptureDiagnostics) => { summaries.push(summary); };
    const view = render(React.createElement(IndoorCaptureSession, { processor: a, onClose() {}, onDiagnostics: report }));
    fireEvent.click(screen.getByRole("button", { name: "Start sources" })); expect(native.permission).toHaveBeenCalledOnce(); expect(native.mounts).toBe(0);
    view.rerender(React.createElement(IndoorCaptureSession, { processor: b, onClose() {}, onDiagnostics: report }));
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Start sources" })); });
    expect(native.permission).toHaveBeenCalledTimes(2); expect(native.mounts).toBe(1);
    await act(async () => { firstPermission.resolve({ granted: true }); });
    expect(native.mounts).toBe(1); expect(summaries.at(-1)).toMatchObject({ active: true, framesAccepted: 0, transportAckSuccesses: 0 }); expect(a.reset).toHaveBeenCalled();
  });
});

describe("separate new Worker cloud entry with authored component seam",()=>{
 it("hides the new route when the new packaged capability is unavailable",async()=>{render(React.createElement(IndoorCloudSelfTest));await act(async()=>{await Promise.resolve();});expect(screen.queryByRole("button",{name:"Experimental camera tracking"})).toBeNull();expect(native.flowMounts).toBe(0);});
 it("requires explicit new mode selection and keeps its primitive marker separate",async()=>{native.flowAvailable=true;render(React.createElement(IndoorCloudSelfTest));const button=await screen.findByRole("button",{name:"Experimental camera tracking"});expect(native.flowMounts).toBe(0);expect(native.permission).not.toHaveBeenCalled();fireEvent.click(button);expect(native.flowMounts).toBe(1);expect(screen.queryByTestId("mock-native-camera")).toBeNull();expect(screen.getByText(/^WALKTHU_ORIGINAL_FLOW_STATUS /)).toBeTruthy();expect(screen.queryByText(/^WALKTHU_WORKER_STATUS /)).toBeNull();fireEvent.click(screen.getByRole("button",{name:"Close"}));await waitFor(()=>expect(native.flowMounts).toBe(0));expect(screen.getByRole("button",{name:"Open capture diagnostics"})).toBeTruthy();});
});

 it("separately gates and mounts authored OriginalFlow without acquired camera/provider counters",async()=>{native.flowAvailable=true;render(React.createElement(IndoorCloudSelfTest));fireEvent.click(await screen.findByRole("button",{name:"Run authored OriginalFlow check"}));expect(native.authoredFlowMounts).toBe(1);expect(native.flowMounts).toBe(0);expect(native.mounts).toBe(0);expect(native.permission).not.toHaveBeenCalled();expect(screen.queryByText(/^WALKTHU_ORIGINAL_FLOW_STATUS /)).toBeNull();expect(screen.queryByText(/^WALKTHU_WORKER_STATUS /)).toBeNull();fireEvent.click(screen.getByRole("button",{name:"Close"}));expect(native.authoredFlowMounts).toBe(0);});

it("opens the distinct generic authored lane only after explicit selection with verified capability",async()=>{native.genericAvailable=true;render(React.createElement(IndoorCloudSelfTest));expect(native.genericMounts).toBe(0);fireEvent.click(await screen.findByRole("button",{name:"Run authored generic Worker check"}));expect(native.genericMounts).toBe(1);expect(native.mounts).toBe(0);expect(native.authoredFlowMounts).toBe(0);expect(native.flowMounts).toBe(0);expect(screen.queryByText(/WALKTHU_ORIGINAL_FLOW_STATUS/)).toBeNull();fireEvent.click(screen.getByRole("button",{name:"Close"}));await screen.findByRole("button",{name:"Run authored generic Worker check"});expect(native.genericMounts).toBe(0);});
