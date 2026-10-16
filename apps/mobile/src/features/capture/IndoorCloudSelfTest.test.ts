// SPDX-License-Identifier: MIT
// @vitest-environment jsdom
import React from "react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const native = vi.hoisted(() => ({ permission: vi.fn(), frameAck: vi.fn(), imuAck: vi.fn(), reset: vi.fn(),
  mounts: 0, workerCalls: 0, active: "active", listeners: new Set<(value: string) => void>() }));
vi.mock("react-native", async () => {
  const R = await import("react");
  const box = (p: { children?: React.ReactNode }) => R.createElement("div", null, p.children);
  return { View: box, Text: box, StyleSheet: { create: <T,>(value: T) => value },
    Pressable: (p: { children?: React.ReactNode; onPress?(): void; disabled?: boolean; accessibilityRole?: string; accessibilityState?: { checked?: boolean } }) =>
      R.createElement("button", { onClick: p.onPress, disabled: p.disabled, role: p.accessibilityRole, "aria-checked": p.accessibilityState?.checked }, p.children),
    AppState: { get currentState() { return native.active; }, addEventListener: (_: string, fn: (s: string) => void) => { native.listeners.add(fn); return { remove: () => native.listeners.delete(fn) }; } },
    BackHandler: { addEventListener: () => ({ remove() {} }) },
  };
});
vi.mock("expo-camera", () => ({ Camera: { requestCameraPermissionsAsync: () => native.permission() } }));
vi.mock("../../../modules/walkthu-indoor-capture", async () => {
  const R = await import("react");
  const Native = R.forwardRef((_props, ref) => {
    R.useImperativeHandle(ref, () => ({ acknowledgeFrame: native.frameAck, acknowledgeImu: native.imuAck }), []);
    R.useEffect(() => { native.mounts++; return () => { native.mounts--; }; }, []);
    return R.createElement("div", { "data-testid": "mock-native-camera" });
  });
  return { getIndoorCaptureView: () => Native, prepareIndoorCaptureHandoff: () => "native-participant" };
});
vi.mock("../../../../../experiments/native-worker-vio/OfflineNativeWorkerHost", async () => {
  const R = await import("react");
  return { useOfflineNativeWorkerProcessor: () => {
    native.workerCalls++;
    const processor = R.useMemo(() => ({ processFrame: async () => ({ state: "unknown", featureCount: 0 }), reset: native.reset }), []);
    return { processor, availability: { status: "available" }, host: R.createElement("div", { "data-testid": "mock-worker-host" }) };
  } };
});
vi.mock("../../lib/supabase", () => { throw Error("Self-test must not load Supabase"); });
import { IndoorCloudSelfTest } from "./IndoorCloudSelfTest";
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
beforeEach(() => { cleanup(); native.permission.mockReset().mockResolvedValue({ granted: true }); native.reset.mockReset(); native.mounts = 0; native.workerCalls = 0; native.active = "active"; native.listeners.clear(); });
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
