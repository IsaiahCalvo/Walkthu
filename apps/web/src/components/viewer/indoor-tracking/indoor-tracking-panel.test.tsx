// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { useRef, useState } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { WebXRProviderOptions, WebXRSession } from "./webxr-provider";
import type { CameraObservationOptions } from "./camera-observations";
import { IndoorTrackingEngine, IndoorTranslationDirection, type IndoorClock, type IndoorPose, type IndoorTrackingEvent } from "@walkthrough/shared";
import type { PhysicalLevelControls } from "../physical-levels/use-physical-levels";
import { IndoorTrackingPanel } from "./indoor-tracking-panel";
import * as pageLocation from "./page-location";

const mock = vi.hoisted(() => ({ options: null as WebXRProviderOptions | null, stop: vi.fn(async () => {}), running: false, useReal: false }));
const camera = vi.hoisted(() => ({ options: null as CameraObservationOptions | null,
  stop: vi.fn(async () => { camera.running = false; }), start: vi.fn(async () => { camera.running = true; return true; }), running: false }));
vi.mock("./camera-observations", () => ({ createCameraObservations: (options: CameraObservationOptions) => {
  camera.options = options; return { start: camera.start, stop: camera.stop, isRunning: () => camera.running };
} }));
vi.mock("./webxr-provider", async importOriginal => {
  const actual = await importOriginal<typeof import("./webxr-provider")>();
  return { createWebXRProvider: (options: WebXRProviderOptions) => {
    mock.options = options;
    return mock.useReal ? actual.createWebXRProvider(options) :
      { start: async () => { mock.running = true; return true; }, stop: mock.stop, isRunning: () => mock.running };
  } };
});
afterEach(() => { cleanup(); vi.useRealTimers(); mock.options = null; mock.running = false; mock.stop.mockClear();
  mock.useReal = false; camera.options = null; camera.running = false; camera.stop.mockClear(); camera.start.mockClear(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });
const assets = { upload: "asset" };
function Host({ enabled = true, suspended = false, physicalLevels }: { enabled?: boolean; suspended?: boolean; physicalLevels?: PhysicalLevelControls }) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const [fixing, setFixing] = useState(false);
  return <div ref={viewportRef} data-testid="viewport">
    <div data-page-key="upload:0" data-page-source-width="1000" data-page-source-height="500" data-testid="plan" />
    <IndoorTrackingPanel physicalLevels={physicalLevels} viewportRef={viewportRef} assetIds={assets} enabled={enabled} suspended={suspended} fixing={fixing} onFixingChange={setFixing} />
  </div>;
}
function geometry() {
  screen.getByTestId("viewport").getBoundingClientRect = () => new DOMRect(0, 0, 1200, 900);
  screen.getByTestId("plan").getBoundingClientRect = () => new DOMRect(0, 0, 1000, 500);
}
function pose(x: number, tracking: "tracking" | "lost" = "tracking", patch: Partial<IndoorPose> = {}, clockPatch: Partial<IndoorClock> = {}) {
  const options = mock.options!;
  const at = options.nowSessionMs();
  options.onEvent({ eventId: `synthetic-${x}-${tracking}`, receivedSessionMs: at,
    clock: { id: "synthetic-receipt", epoch: "fixture", value: performance.now(), unit: "ms", semantics: "receipt-only",
      mappedSessionMs: clockPatch.semantics === "prediction" ? at : null, mappingErrorMs: clockPatch.semantics === "prediction" ? 0 : null, ...clockPatch },
    kind: "provider-pose", pose: { providerId: "synthetic-camera", frameId: "local", frameEpoch: "one", horizontalHandedness: "left-handed-up",
      xM: x, yM: 0, upM: 0, reportedErrorM: null, tracking, qualification: "conditional", qualificationEvidenceId: "synthetic-only",
      nativeBuildId: null, providerVersion: "fixture", correlationGroups: ["fixture"], ...patch },
    webXR: { providerInstanceId: "synthetic-provider", rawClock: "browser-performance-time-origin", animationFrameCallbackTimeMs: performance.now(), predictedDisplayTimeMs: null, receiptPerformanceMs: performance.now(), sessionSequence: 1, frameSequence: x,
      referenceSpace: "local-floor", referenceEpoch: 0, domOverlayType: "screen" } });
}

function motionBrowser(requestPermission = vi.fn(async () => "granted")) {
  vi.stubGlobal("isSecureContext", true);
  vi.stubGlobal("DeviceMotionEvent", { requestPermission });
  return requestPermission;
}
function motionReading(timeStamp = 100) {
  const event = new Event("devicemotion");
  Object.defineProperty(event, "timeStamp", { value: timeStamp });
  Object.assign(event, { interval: 20, acceleration: { x: 0, y: 1, z: 2 },
    accelerationIncludingGravity: { x: 0, y: 9.81, z: 2 }, rotationRate: { alpha: 180, beta: 0, gamma: -90 } });
  window.dispatchEvent(event);
}
async function showCameraCheck() {
  fireEvent.click(screen.getByRole("button", { name: /^Location/ }));
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Camera motion" })); });
  act(() => {
    const at = mock.options!.nowSessionMs();
    mock.options!.onEvent({ eventId: "unsupported-motion-fixture", receivedSessionMs: at,
      clock: { id: "fixture-status", epoch: "fixture", value: performance.now(), unit: "ms", semantics: "receipt-only", mappedSessionMs: null, mappingErrorMs: null },
      kind: "signal-status", signal: "vio", status: "unsupported", reason: "webxr-api-unavailable",
      webXR: { providerInstanceId: "fixture", rawClock: "browser-performance-time-origin", predictedDisplayTimeMs: null,
        animationFrameCallbackTimeMs: null, receiptPerformanceMs: performance.now(), sessionSequence: 1,
        frameSequence: null, referenceSpace: "local-floor", referenceEpoch: 0, domOverlayType: null } });
    vi.advanceTimersByTime(200);
  });
}

function confirmHere(clientX: number) {
  fireEvent.click(screen.getByRole("button", { name: "I am here" }));
  fireEvent.click(screen.getByTestId("physical-location-picker"), { clientX, clientY: 250 });
}

async function registeredMovementWithMotion(options: { clock?: Partial<IndoorClock>; foreign?: boolean } = {}) {
  vi.useFakeTimers(); motionBrowser(); render(<Host />); geometry();
  await showCameraCheck();
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Check camera + motion" })); });
  if (options.foreign) act(() => pose(-1, "tracking", { providerId: "foreign-provider" }));
  act(() => pose(0, "tracking", {}, options.clock)); confirmHere(100);
  act(() => { vi.advanceTimersByTime(200); pose(1, "tracking", {}, options.clock); }); confirmHere(200);
  act(() => { vi.advanceTimersByTime(200); pose(2, "tracking", {}, options.clock); vi.advanceTimersByTime(200); pose(3, "tracking", {}, options.clock); vi.advanceTimersByTime(200); });
  expect(screen.getByLabelText("Movement estimate")).toBeInTheDocument();
}

describe("actual-viewer location control", () => {
  it("withdraws the active arrow on rejected source-clock rollback and cannot revive that context", async () => {
    const accept = vi.spyOn(IndoorTrackingEngine.prototype, "accept");
    await registeredMovementWithMotion();
    act(() => pose(4, "tracking", {}, { value: 1 }));
    expect(accept.mock.results.at(-1)!.value.reason).toBe("nonincreasing-provider-source-time");
    expect(screen.queryByLabelText("Movement estimate"), "validated source-clock rollback withdraws the current translation").toBeNull();
    expect(screen.getByLabelText("Experimental estimated location")).toBeInTheDocument();
    act(() => { vi.advanceTimersByTime(200); pose(5); vi.advanceTimersByTime(200); });
    expect(screen.queryByLabelText("Movement estimate")).toBeNull();
    // Same-context fixes and a complete pause/resume/re-registration cannot
    // make an uncertain source clock valid or clear its presentation block.
    confirmHere(400);
    fireEvent.click(screen.getByRole("button", { name: "Pause" }));
    act(() => vi.advanceTimersByTime(200));
    fireEvent.click(screen.getByRole("button", { name: "Resume" }));
    act(() => { vi.advanceTimersByTime(200); pose(6); }); confirmHere(100);
    act(() => { vi.advanceTimersByTime(200); pose(7); }); confirmHere(200);
    act(() => { vi.advanceTimersByTime(200); pose(8); vi.advanceTimersByTime(200); pose(9); vi.advanceTimersByTime(200); });
    expect(screen.getByLabelText("Experimental estimated location")).toBeInTheDocument();
    expect(screen.queryByLabelText("Movement estimate")).toBeNull();
  });

  it("blocks rejected mapped-target rollback even while the raw source clock advances", async () => {
    const accept = vi.spyOn(IndoorTrackingEngine.prototype, "accept");
    const observe = vi.spyOn(IndoorTranslationDirection.prototype, "observe");
    const clock = { semantics: "prediction" as const };
    await registeredMovementWithMotion({ clock });
    const observations = observe.mock.calls.length;
    act(() => pose(4, "tracking", {}, { ...clock, value: performance.now()-100, mappedSessionMs: mock.options!.nowSessionMs()-201 }));
    expect(accept.mock.results.at(-1)!.value.reason).toBe("nonincreasing-predicted-target-time");
    expect(observe.mock.calls).toHaveLength(observations);
    expect(screen.queryByLabelText("Movement estimate")).toBeNull();
    act(() => { vi.advanceTimersByTime(200); pose(5, "tracking", {}, clock); vi.advanceTimersByTime(200); pose(6, "tracking", {}, clock); vi.advanceTimersByTime(200); });
    expect(screen.getByLabelText("Experimental estimated location")).toBeInTheDocument();
    expect(screen.queryByLabelText("Movement estimate")).toBeNull();
  });

  it("ignores an unrelated foreign-provider order rejection without erasing the active arrow", async () => {
    const accept = vi.spyOn(IndoorTrackingEngine.prototype, "accept");
    await registeredMovementWithMotion({ foreign: true });
    act(() => pose(-2, "tracking", { providerId: "foreign-provider" }, { value: 1 }));
    expect(accept.mock.results.at(-1)!.value.reason).toBe("nonincreasing-provider-source-time");
    expect(screen.getByLabelText("Movement estimate")).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(200));
    expect(screen.getByLabelText("Movement estimate")).toBeInTheDocument();
  });

  it.each(["duplicate-event", "invalid-clock-envelope"] as const)("does not arbitrarily withdraw translation for rejected %s", async reason => {
    const accept = vi.spyOn(IndoorTrackingEngine.prototype, "accept");
    await registeredMovementWithMotion();
    act(() => reason === "duplicate-event" ? pose(3) : pose(4, "tracking", {}, { mappingErrorMs: -1 }));
    expect(accept.mock.results.at(-1)!.value.reason).toBe(reason);
    expect(screen.getByLabelText("Movement estimate")).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(200));
    expect(screen.getByLabelText("Movement estimate")).toBeInTheDocument();
  });

  it.each(["clock-epoch", "frame-epoch"] as const)("requires fresh positions and fixes when %s replaces the blocked context", async change => {
    const accept = vi.spyOn(IndoorTrackingEngine.prototype, "accept");
    await registeredMovementWithMotion();
    act(() => pose(4, "tracking", {}, { value: 1 }));
    expect(accept.mock.results.at(-1)!.value.reason).toBe("nonincreasing-provider-source-time");
    expect(screen.queryByLabelText("Movement estimate")).toBeNull();
    const frame = change === "frame-epoch" ? { frameEpoch: "new-source-frame" } : {};
    const clock = change === "clock-epoch" ? { epoch: "new-source-clock" } : {};
    act(() => pose(5, "tracking", frame, clock));
    expect(screen.queryByLabelText("Movement estimate")).toBeNull();
    confirmHere(100);
    act(() => { vi.advanceTimersByTime(200); pose(6, "tracking", frame, clock); }); confirmHere(200);
    act(() => { vi.advanceTimersByTime(200); pose(7, "tracking", frame, clock); vi.advanceTimersByTime(200); pose(8, "tracking", frame, clock); vi.advanceTimersByTime(200); });
    expect(screen.getByLabelText("Experimental estimated location")).toBeInTheDocument();
    expect(screen.getByLabelText("Movement estimate")).toBeInTheDocument();
  });

  it("retains translation across real motion callbacks without renewing endpoint provenance or expiry", async () => {
    const movement = vi.spyOn(pageLocation, "trackingMovementInViewport");
    const accept = vi.spyOn(IndoorTrackingEngine.prototype, "accept");
    await registeredMovementWithMotion();
    const original = movement.mock.calls.at(-1)![3]!;
    expect(original.state).toBe("conditional");
    expect(original.to?.eventId).toBe("synthetic-3-tracking");
    const endpoint = original.to;
    const originalAngle = screen.getByLabelText("Movement estimate").querySelector("svg")!.style.transform;
    act(() => { motionReading(100); vi.advanceTimersByTime(200); });
    const readings = accept.mock.calls.map(([event]) => event as IndoorTrackingEvent)
      .filter(event => event.kind === "signal-status" && "motionObservation" in event &&
        (event as { motionObservation: { sample: unknown } }).motionObservation.sample);
    expect(readings.map(event => event.kind === "signal-status" ? event.signal : null)).toEqual(["acceleration", "gyroscope"]);
    expect(screen.getByLabelText("Movement estimate").querySelector("svg")!.style.transform).toBe(originalAngle);
    expect(movement.mock.calls.at(-1)![3]).toBe(original);
    expect(movement.mock.calls.at(-1)![3]!.to).toBe(endpoint);
    // Keep receiving auxiliary data through the exact original receipt-age boundary.
    act(() => { vi.advanceTimersByTime(600); motionReading(200); });
    expect(screen.getByLabelText("Movement estimate")).toBeInTheDocument();
    act(() => { vi.advanceTimersByTime(200); motionReading(300); });
    expect(screen.queryByLabelText("Movement estimate")).toBeNull();
    expect(movement.mock.calls.at(-1)![3]).toBe(original);
    expect(movement.mock.calls.at(-1)![3]!.to).toBe(endpoint);
  });

  it.each(["fix", "pause", "source-loss", "floor-loss"] as const)("withdraws translation on %s despite later auxiliary callbacks", async action => {
    await registeredMovementWithMotion();
    if (action === "fix") confirmHere(400);
    if (action === "pause") fireEvent.click(screen.getByRole("button", { name: "Pause" }));
    if (action === "floor-loss") act(() => pose(4, "tracking", { upM: 3 }));
    if (action === "source-loss") act(() => {
      const options = mock.options!, at = options.nowSessionMs();
      options.onEvent({ eventId: "movement-source-loss", receivedSessionMs: at,
        clock: { id: "fixture-status", epoch: "fixture", value: performance.now(), unit: "ms", semantics: "receipt-only", mappedSessionMs: null, mappingErrorMs: null },
        kind: "signal-status", signal: "vio", status: "failed", reason: "authored-source-loss",
        webXR: { providerInstanceId: "fixture", rawClock: "browser-performance-time-origin", predictedDisplayTimeMs: null,
          animationFrameCallbackTimeMs: null, receiptPerformanceMs: performance.now(), sessionSequence: 1,
          frameSequence: null, referenceSpace: "local-floor", referenceEpoch: 0, domOverlayType: null } });
    });
    act(() => { motionReading(100); vi.advanceTimersByTime(200); });
    expect(screen.queryByLabelText("Movement estimate")).toBeNull();
    if (action === "floor-loss") expect(screen.getByRole("status")).toHaveTextContent("Level uncertain");
  });

  it("selects reusable physical levels without a fix until map tap, including return to a prior level", () => {
    vi.useFakeTimers();
    const accept = vi.spyOn(IndoorTrackingEngine.prototype, "accept");
    const catalog: PhysicalLevelControls = { levels: [{ id: "ground", label: "Ground" }, { id: "upper", label: "Upper" }], bindings: {}, writable: true, status: "loaded",
      createLevel: vi.fn(async () => null), bindSheet: vi.fn(async () => true), reload: vi.fn(), resetStale: vi.fn(async () => true) };
    const view = render(<Host physicalLevels={catalog} />); geometry();
    const fixes = () => accept.mock.calls.map(([event]) => event as IndoorTrackingEvent).filter(event => event.kind === "confirm-location");
    fireEvent.click(screen.getByRole("button", { name: /^Location/ }));
    fireEvent.click(screen.getByRole("button", { name: "I am here" }));
    fireEvent.change(screen.getByRole("combobox", { name: "Physical level" }), { target: { value: "ground" } });
    expect(fixes()).toHaveLength(0);
    fireEvent.click(screen.getByTestId("physical-location-picker"), { clientX: 100, clientY: 250 });
    act(() => vi.advanceTimersByTime(200)); expect(fixes().at(-1)).toMatchObject({ physicalFloorId: "ground" });
    fireEvent.click(screen.getByRole("button", { name: "I am here" }));
    fireEvent.change(screen.getByRole("combobox", { name: "Physical level" }), { target: { value: "upper" } });
    expect(fixes()).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Cancel selection" }));
    view.rerender(<Host physicalLevels={{ ...catalog, bindings: { "upload:0": { id: "upper", label: "Upper" } } }} suspended />);
    view.rerender(<Host physicalLevels={catalog} />); expect(fixes()).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "I am here" }));
    fireEvent.change(screen.getByRole("combobox", { name: "Physical level" }), { target: { value: "upper" } });
    fireEvent.click(screen.getByTestId("physical-location-picker"), { clientX: 200, clientY: 250 });
    act(() => vi.advanceTimersByTime(200));
    fireEvent.click(screen.getByRole("button", { name: "I am here" }));
    fireEvent.change(screen.getByRole("combobox", { name: "Physical level" }), { target: { value: "ground" } });
    expect(fixes()).toHaveLength(2);
    fireEvent.click(screen.getByTestId("physical-location-picker"), { clientX: 300, clientY: 250 });
    expect(fixes().map(event => event.kind === "confirm-location" ? event.physicalFloorId : null)).toEqual(["ground", "upper", "ground"]);
    expect(catalog.bindSheet).not.toHaveBeenCalled();
  });

  it("preserves a known sheet-level conflict until explicit selection is reviewed", () => {
    vi.useFakeTimers(); const accept = vi.spyOn(IndoorTrackingEngine.prototype, "accept");
    const catalog: PhysicalLevelControls = { levels: [{ id: "ground", label: "Ground" }, { id: "upper", label: "Upper" }], bindings: { "upload:0": { id: "upper", label: "Upper" } }, writable: true, status: "loaded",
      createLevel: vi.fn(async () => null), bindSheet: vi.fn(async () => true), reload: vi.fn(), resetStale: vi.fn(async () => true) };
    render(<Host physicalLevels={catalog} />); geometry(); fireEvent.click(screen.getByRole("button", { name: /^Location/ }));
    fireEvent.click(screen.getByRole("button", { name: "I am here" }));
    fireEvent.change(screen.getByRole("combobox", { name: "Physical level" }), { target: { value: "ground" } });
    fireEvent.click(screen.getByTestId("physical-location-picker"), { clientX: 100, clientY: 250 });
    expect(screen.getByRole("alert")).toHaveTextContent("assigned to Upper");
    expect(accept.mock.calls.filter(([e]) => (e as IndoorTrackingEvent).kind === "confirm-location")).toHaveLength(0);
    fireEvent.change(screen.getByRole("combobox", { name: "Physical level" }), { target: { value: "upper" } });
    fireEvent.click(screen.getByTestId("physical-location-picker"), { clientX: 100, clientY: 250 });
    expect(accept.mock.calls.filter(([e]) => (e as IndoorTrackingEvent).kind === "confirm-location")).toHaveLength(1);
  });

  it("can restart real WebXR after pause/resume without the old native permission resolving", async () => {
    vi.useFakeTimers(); mock.useReal = true; vi.stubGlobal("isSecureContext", true);
    const deferred = () => { let resolve!: (session: WebXRSession) => void;
      const promise = new Promise<WebXRSession>(done => { resolve = done; }); return { promise, resolve }; };
    const old = deferred(), fresh = deferred();
    const requestSession = vi.fn().mockReturnValueOnce(old.promise).mockReturnValueOnce(fresh.promise);
    vi.stubGlobal("navigator", { xr: { requestSession }, userActivation: { isActive: true } });
    render(<Host />); fireEvent.click(screen.getByRole("button", { name: /^Location/ }));
    fireEvent.click(screen.getByRole("button", { name: "Camera motion" }));
    expect(requestSession).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Starting…" })).toBeDisabled();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Pause" })); });
    act(() => vi.advanceTimersByTime(200));
    fireEvent.click(screen.getByRole("button", { name: "Resume" }));
    act(() => vi.advanceTimersByTime(200));
    expect(screen.getByRole("button", { name: "Camera motion" })).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "Camera motion" }));
    expect(requestSession).toHaveBeenCalledTimes(2);
    const oldSession = { end: vi.fn(async () => {}) } as unknown as WebXRSession;
    await act(async () => { old.resolve(oldSession); });
    expect(oldSession.end).toHaveBeenCalledOnce();
    expect(screen.getByRole("button", { name: "Starting…" })).toBeDisabled();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Pause" })); });
    const freshSession = { end: vi.fn(async () => {}) } as unknown as WebXRSession;
    await act(async () => { fresh.resolve(freshSession); });
    expect(freshSession.end).toHaveBeenCalledOnce();
  });

  it("guides fresh first and separated second fixes without consuming a pre-camera manual fix", async () => {
    vi.useFakeTimers(); const view = render(<Host />); geometry();
    fireEvent.click(screen.getByRole("button", { name: /^Location/ }));
    const confirm = (x: number) => {
      fireEvent.click(screen.getByRole("button", { name: "I am here" }));
      fireEvent.click(screen.getByTestId("physical-location-picker"), { clientX: x, clientY: 250 });
      act(() => vi.advanceTimersByTime(200));
    };
    confirm(100);
    expect(screen.getByRole("status")).toHaveTextContent("Location saved. Camera alignment is waiting.");
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Camera motion" })); });
    act(() => { pose(0); vi.advanceTimersByTime(200); });
    expect(screen.getByRole("status")).toHaveTextContent("Camera motion ready. Confirm where you are now.");
    expect(screen.queryByLabelText("Experimental estimated location")).toBeNull();
    confirm(100);
    expect(screen.getByRole("status")).toHaveTextContent("Move, then confirm a second position on the same page.");
    view.rerender(<Host suspended />); view.rerender(<Host />);
    expect(screen.getByRole("status")).toHaveTextContent("Move, then confirm a second position on the same page.");
    confirm(100);
    expect(screen.getByRole("status")).toHaveTextContent("Move, then confirm a second position on the same page.");
    expect(screen.queryByLabelText("Experimental estimated location")).toBeNull();
    act(() => pose(1)); confirm(200);
    expect(screen.getByRole("status")).toHaveTextContent("accuracy unknown");
    act(() => { pose(2, "lost"); vi.advanceTimersByTime(200); pose(3); vi.advanceTimersByTime(200); });
    expect(screen.getByRole("status")).toHaveTextContent("Camera motion ready. Confirm where you are now.");
    expect(screen.queryByLabelText("Experimental estimated location")).toBeNull();
  });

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
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Check camera + motion" })); });
    expect(camera.start).toHaveBeenCalledOnce();
    act(() => vi.advanceTimersByTime(200));
    expect(screen.getByRole("button", { name: "Stop camera + motion check" })).toBeVisible();
    expect(screen.queryByLabelText("Experimental estimated location")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Pause" }));
    expect(camera.stop).toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(200));
    expect(screen.getByRole("button", { name: "Check camera + motion" })).toBeDisabled();
  });
  it("stops camera observations when a live viewer becomes readonly", () => {
    const view = render(<Host />); view.rerender(<Host enabled={false} />);
    expect(camera.start).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: /^Location/ })).toBeNull();
  });
  it("starts real motion permission in the same explicit click and journals authored readings without a pose", async () => {
    vi.useFakeTimers(); const permission = motionBrowser(); render(<Host />); geometry();
    expect(permission).not.toHaveBeenCalled(); await showCameraCheck(); expect(permission).not.toHaveBeenCalled();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Check camera + motion" })); });
    expect(permission).toHaveBeenCalledOnce(); expect(permission.mock.invocationCallOrder[0]).toBeLessThan(camera.start.mock.invocationCallOrder[0]);
    act(() => { motionReading(); vi.advanceTimersByTime(200); });
    expect(screen.getByText("Motion readings received.")).toBeVisible();
    expect(screen.queryByLabelText("Experimental estimated location")).toBeNull();
    type SavedSession = { events: { event: { kind: string; motionObservation?: { sample?: unknown; backendInput: null } } }[]; snapshot: { localPose: null; pageEstimate: null } };
    let payload: SavedSession | null = null;
    const OriginalBlob = globalThis.Blob;
    vi.stubGlobal("Blob", class extends OriginalBlob { constructor(parts: BlobPart[], options?: BlobPropertyBag) { super(parts, options); payload = JSON.parse(String(parts[0])); } });
    const create = vi.fn(() => "blob:motion-fixture"); vi.stubGlobal("URL", Object.assign(class extends URL {}, { createObjectURL: create, revokeObjectURL: vi.fn() }));
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    fireEvent.click(screen.getByRole("button", { name: "Save local session" }));
    expect(create).toHaveBeenCalledOnce(); expect(payload).not.toBeNull();
    const saved = payload as unknown as SavedSession;
    const readings = saved.events.filter(e => e.event.motionObservation?.sample);
    expect(readings).toHaveLength(2); expect(readings.every(e => e.event.kind === "signal-status" && e.event.motionObservation!.backendInput === null)).toBe(true);
    expect(JSON.stringify(readings)).toContain('"alpha":180'); expect(JSON.stringify(readings)).toContain('"eventTimeStamp":100');
    expect(saved.snapshot).toMatchObject({ localPose: null, pageEstimate: null });
    fireEvent.click(screen.getByRole("button", { name: "Pause" }));
    act(() => { motionReading(200); vi.advanceTimersByTime(200); });
    expect(screen.queryByText("Motion readings received.")).toBeNull();
  });
  it("keeps camera usable when motion permission is denied", async () => {
    vi.useFakeTimers(); motionBrowser(vi.fn(async () => "denied")); render(<Host />); await showCameraCheck();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Check camera + motion" })); });
    act(() => vi.advanceTimersByTime(200)); expect(camera.start).toHaveBeenCalledOnce();
    expect(screen.getByRole("button", { name: "Stop camera + motion check" })).toBeEnabled();
    expect(screen.getByText("Motion permission denied.")).toBeVisible();
  });
  it("does not hold camera controls hostage to a pending motion permission and cancels late grants", async () => {
    vi.useFakeTimers(); let resolve!: (value: string) => void;
    motionBrowser(vi.fn(() => new Promise<string>(done => { resolve = done; })));
    render(<Host />); await showCameraCheck();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Check camera + motion" })); });
    act(() => vi.advanceTimersByTime(200)); expect(screen.getByRole("button", { name: "Stop camera + motion check" })).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "Stop camera + motion check" }));
    await act(async () => { resolve("granted"); });
    act(() => { motionReading(); vi.advanceTimersByTime(200); });
    expect(screen.queryByText("Motion readings received.")).toBeNull();
  });
  it("stops real motion callbacks when a viewer becomes readonly", async () => {
    vi.useFakeTimers(); motionBrowser(); const view = render(<Host />); await showCameraCheck();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Check camera + motion" })); });
    act(() => { motionReading(); vi.advanceTimersByTime(200); }); expect(screen.getByText("Motion readings received.")).toBeVisible();
    view.rerender(<Host enabled={false} />); act(() => motionReading(200));
    view.rerender(<Host />); act(() => vi.advanceTimersByTime(200));
    expect(screen.queryByText("Motion readings received.")).toBeNull();
  });

  it("offers a stop control for motion even when camera startup returns unavailable", async () => {
    vi.useFakeTimers(); motionBrowser(); camera.start.mockImplementationOnce(async () => false);
    render(<Host />); await showCameraCheck();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Check camera + motion" })); });
    act(() => { motionReading(); vi.advanceTimersByTime(200); });
    expect(screen.getByRole("button", { name: "Stop camera + motion check" })).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "Stop camera + motion check" }));
    act(() => { motionReading(200); vi.advanceTimersByTime(200); });
    expect(screen.queryByText("Motion readings received.")).toBeNull();
  });

});
