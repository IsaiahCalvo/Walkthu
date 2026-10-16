// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { useRef, useState } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { WebXRProviderOptions } from "./webxr-provider";
import type { CameraObservationOptions } from "./camera-observations";
import { IndoorTrackingPanel } from "./indoor-tracking-panel";

const mock = vi.hoisted(() => ({ options: null as WebXRProviderOptions | null, stop: vi.fn(async () => {}), running: false }));
const camera = vi.hoisted(() => ({ options: null as CameraObservationOptions | null,
  stop: vi.fn(async () => { camera.running = false; }), start: vi.fn(async () => { camera.running = true; return true; }), running: false }));
vi.mock("./camera-observations", () => ({ createCameraObservations: (options: CameraObservationOptions) => {
  camera.options = options; return { start: camera.start, stop: camera.stop, isRunning: () => camera.running };
} }));
vi.mock("./webxr-provider", () => ({ createWebXRProvider: (options: WebXRProviderOptions) => {
  mock.options = options;
  return { start: async () => { mock.running = true; return true; }, stop: mock.stop, isRunning: () => mock.running };
} }));
afterEach(() => { cleanup(); vi.useRealTimers(); mock.options = null; mock.running = false; mock.stop.mockClear();
  camera.options = null; camera.running = false; camera.stop.mockClear(); camera.start.mockClear(); });
const assets = { upload: "asset" };
function Host({ enabled = true, suspended = false }: { enabled?: boolean; suspended?: boolean }) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const [fixing, setFixing] = useState(false);
  return <div ref={viewportRef} data-testid="viewport">
    <div data-page-key="upload:0" data-page-source-width="1000" data-page-source-height="500" data-testid="plan" />
    <IndoorTrackingPanel viewportRef={viewportRef} assetIds={assets} enabled={enabled} suspended={suspended} fixing={fixing} onFixingChange={setFixing} />
  </div>;
}
function geometry() {
  screen.getByTestId("viewport").getBoundingClientRect = () => new DOMRect(0, 0, 1200, 900);
  screen.getByTestId("plan").getBoundingClientRect = () => new DOMRect(0, 0, 1000, 500);
}
function pose(x: number) {
  const options = mock.options!;
  const at = options.nowSessionMs();
  options.onEvent({ eventId: `synthetic-${x}`, receivedSessionMs: at,
    clock: { id: "synthetic-receipt", epoch: "fixture", value: performance.now(), unit: "ms", semantics: "receipt-only", mappedSessionMs: null, mappingErrorMs: null },
    kind: "provider-pose", pose: { providerId: "synthetic-camera", frameId: "local", frameEpoch: "one", horizontalHandedness: "left-handed-up",
      xM: x, yM: 0, upM: 0, reportedErrorM: null, tracking: "tracking", qualification: "conditional", qualificationEvidenceId: "synthetic-only",
      nativeBuildId: null, providerVersion: "fixture", correlationGroups: ["fixture"] },
    webXR: { providerInstanceId: "synthetic-provider", rawClock: "browser-performance-time-origin", animationFrameCallbackTimeMs: performance.now(), predictedDisplayTimeMs: null, receiptPerformanceMs: performance.now(), sessionSequence: 1, frameSequence: x,
      referenceSpace: "local-floor", referenceEpoch: 0, domOverlayType: "screen" } });
}

describe("actual-viewer location control", () => {
  it("runs two explicit fixes through the shared pipeline and renders a conditional estimate", async () => {
    vi.useFakeTimers(); render(<Host />); geometry();
    fireEvent.click(screen.getByRole("button", { name: /^Location/ }));
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Camera motion" })); });
    act(() => pose(0));
    fireEvent.click(screen.getByRole("button", { name: "I am here" }));
    fireEvent.click(screen.getByTestId("physical-location-picker"), { clientX: 100, clientY: 250 });
    act(() => { vi.advanceTimersByTime(200); pose(1); });
    fireEvent.click(screen.getByRole("button", { name: "I am here" }));
    fireEvent.click(screen.getByTestId("physical-location-picker"), { clientX: 200, clientY: 250 });
    act(() => { vi.advanceTimersByTime(200); pose(2); vi.advanceTimersByTime(200); });
    expect(screen.getByLabelText("Experimental estimated location")).toHaveStyle({ left: "300px", top: "250px" });
    expect(screen.getByText(/Source timing unavailable/)).toBeVisible();
    expect(screen.getByText(/accuracy unknown/)).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Pause" }));
    act(() => vi.advanceTimersByTime(200));
    expect(screen.queryByLabelText("Experimental estimated location")).not.toBeInTheDocument();
    expect(mock.stop).toHaveBeenCalled();
  });
  it("does not activate physical selection in readonly, inactive or linking views", () => {
    const view = render(<Host enabled={false} />);
    expect(screen.queryByRole("button", { name: /^Location/ })).toBeNull();
    view.rerender(<Host suspended />);
    expect(screen.queryByTestId("physical-location-picker")).toBeNull();
    expect(mock.options).toBeNull();
  });
  it("offers a separate explicit pixel check when WebXR is unsupported and stops it on pause", async () => {
    vi.useFakeTimers(); render(<Host />);
    fireEvent.click(screen.getByRole("button", { name: /^Location/ }));
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Camera motion" })); });
    act(() => {
      const at = mock.options!.nowSessionMs();
      mock.options!.onEvent({ eventId: "unsupported-fixture", receivedSessionMs: at,
        clock: { id: "fixture-status", epoch: "fixture", value: performance.now(), unit: "ms",
          semantics: "receipt-only", mappedSessionMs: null, mappingErrorMs: null },
        kind: "signal-status", signal: "vio", status: "unsupported", reason: "webxr-api-unavailable",
        webXR: { providerInstanceId: "fixture", rawClock: "browser-performance-time-origin", predictedDisplayTimeMs: null,
          animationFrameCallbackTimeMs: null, receiptPerformanceMs: performance.now(), sessionSequence: 1,
          frameSequence: null, referenceSpace: "local-floor", referenceEpoch: 0, domOverlayType: null } });
      vi.advanceTimersByTime(200);
    });
    expect(camera.start).not.toHaveBeenCalled();
    expect(screen.getByText(/does not estimate position/)).toBeVisible();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Check camera observations" })); });
    expect(camera.start).toHaveBeenCalledOnce();
    act(() => vi.advanceTimersByTime(200));
    expect(screen.getByRole("button", { name: "Stop camera check" })).toBeVisible();
    expect(screen.queryByLabelText("Experimental estimated location")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Pause" }));
    expect(camera.stop).toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(200));
    expect(screen.getByRole("button", { name: "Check camera observations" })).toBeDisabled();
  });
  it("stops camera observations when a live viewer becomes readonly", () => {
    const view = render(<Host />); view.rerender(<Host enabled={false} />);
    expect(camera.start).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: /^Location/ })).toBeNull();
  });
});
