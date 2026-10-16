// @vitest-environment jsdom
import React from "react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { NativeCaptureOutputProfile } from "../../../modules/walkthu-indoor-capture/capture-output-profile";
const host = vi.hoisted(() => ({ permission: vi.fn(), props: null as null | { outputProfile: NativeCaptureOutputProfile; onCaptureStatus(e: { nativeEvent: Record<string, unknown> }): void }, mounts: [] as string[] }));
vi.mock("react-native", async () => {
  const R = await import("react");
  const box = (p: { children?: React.ReactNode }) => R.createElement("div", null, p.children);
  return { View: box, Text: box, StyleSheet: { create: <T,>(v: T) => v },
    Pressable: (p: { children?: React.ReactNode; onPress?(): void }) => R.createElement("button", { onClick: p.onPress }, p.children),
    AppState: { currentState: "active", addEventListener: () => ({ remove() {} }) } };
});
vi.mock("expo-camera", () => ({ Camera: { requestCameraPermissionsAsync: () => host.permission() } }));
vi.mock("../../../modules/walkthu-indoor-capture", async () => {
  const R = await import("react");
  const Native = R.forwardRef((props: NonNullable<typeof host.props>, ref) => {
    R.useImperativeHandle(ref, () => ({ acknowledgeFrame: async () => true, acknowledgeImu: async () => true }), []);
    R.useLayoutEffect(() => { host.props = props; }, [props]);
    R.useEffect(() => { host.mounts.push(props.outputProfile); props.onCaptureStatus({ nativeEvent: { protocol: "walkthu-android-capture-v1", state: "warming", sessionEpoch: "authored-profile-native" } }); }, []);
    return R.createElement("div", { "data-testid": "profile-native-view" });
  });
  return { getIndoorCaptureView: () => Native, prepareIndoorCaptureHandoff: () => "native-participant" };
});
import { IndoorCaptureSession } from "./IndoorCaptureSession";
afterEach(cleanup);
beforeEach(() => { host.props = null; host.mounts = []; host.permission.mockReset().mockResolvedValue({ granted: true }); });
describe("capture session output profile lifetime", () => {
  it("defaults to the existing native diagnostic budget and never mounts on render", async () => {
    render(React.createElement(IndoorCaptureSession, { onClose() {} }));
    expect(screen.queryByTestId("profile-native-view")).toBeNull(); expect(host.permission).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Start sources" }));
    await waitFor(() => expect(host.mounts).toEqual(["diagnostic-160x120"]));
  });
  it("retires an active tracking profile and resets its processor without auto restarting", async () => {
    const processor = { processFrame: vi.fn(), reset: vi.fn() }, onClose = vi.fn();
    const view = render(React.createElement(IndoorCaptureSession, { processor, onClose, outputProfile: "tracking-320x240" }));
    fireEvent.click(screen.getByRole("button", { name: "Start sources" }));
    await waitFor(() => expect(host.mounts).toEqual(["tracking-320x240"]));
    const stale = host.props!;
    view.rerender(React.createElement(IndoorCaptureSession, { processor, onClose, outputProfile: "diagnostic-160x120" }));
    expect(screen.queryByTestId("profile-native-view")).toBeNull(); expect(processor.reset).toHaveBeenCalled();
    act(() => stale.onCaptureStatus({ nativeEvent: { protocol: "walkthu-android-capture-v1", state: "capturing-candidates", sessionEpoch: "authored-profile-native" } }));
    expect(screen.queryByTestId("profile-native-view")).toBeNull(); expect(host.permission).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Start sources" }));
    await waitFor(() => expect(host.mounts).toEqual(["tracking-320x240", "diagnostic-160x120"]));
    expect(host.permission).toHaveBeenCalledTimes(2); expect(processor.processFrame).not.toHaveBeenCalled();
  });
  it("cannot turn an old pending permission grant into a new-profile mount", async () => {
    let grant!: (v: { granted: boolean }) => void;
    host.permission.mockImplementationOnce(() => new Promise(resolve => { grant = resolve; }));
    const view = render(React.createElement(IndoorCaptureSession, { onClose() {} }));
    fireEvent.click(screen.getByRole("button", { name: "Start sources" }));
    view.rerender(React.createElement(IndoorCaptureSession, { onClose() {}, outputProfile: "tracking-320x240" }));
    await act(async () => { grant({ granted: true }); });
    expect(host.mounts).toEqual([]); expect(screen.getByRole("button", { name: "Start sources" })).toBeTruthy();
  });
});
