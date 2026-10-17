// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { useRef, useState } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { IndoorTrackingPanel } from "../indoor-tracking-panel";
import type { CameraObservationOptions, CameraObservationSource } from "../camera-observations";
import type { BrowserCameraFrame } from "../browser-camera-frames";
import type { FeatureObservationResult } from "../../../../../../../experiments/visual-features/feature-observations.js";
import { createBrowserGaugeRuntime } from "./runtime.mjs";

const capture = vi.hoisted(() => ({ options: null as CameraObservationOptions | null, running: false, stops: 0 }));
vi.mock("../camera-observations", () => ({ createCameraObservations: (options: CameraObservationOptions) => {
  capture.options = options; return { start: async () => { capture.running = true; return true; }, stop: async () => { capture.running = false; capture.stops++; }, isRunning: () => capture.running };
} }));
vi.mock("../webxr-provider", () => ({ createWebXRProvider: (options: { nowSessionMs(): number; onEvent(value: unknown): void }) => ({
  start: async () => { options.onEvent({ eventId: "authored-unsupported", receivedSessionMs: options.nowSessionMs(),
    clock: { id: "authored", epoch: "s", value: performance.now(), unit: "ms", semantics: "receipt-only", mappedSessionMs: null, mappingErrorMs: null },
    kind: "signal-status", signal: "vio", status: "unsupported", reason: "webxr-api-unavailable" }); return false; },
  stop: async () => {}, isRunning: () => false,
}) }));
// Authored transport only: actual geometry/plan owner, not a real browser Worker or camera claim.
class AuthoredWorker {
  static instances: AuthoredWorker[] = [];
  runtime = createBrowserGaugeRuntime(); terminated = false;
  onmessage: ((event: MessageEvent) => void) | null = null; onerror: ((event: ErrorEvent) => void) | null = null;
  constructor() { AuthoredWorker.instances.push(this); }
  postMessage(message: unknown) { void Promise.resolve().then(() => { if (!this.terminated) this.onmessage?.({ data: this.runtime.accept(message) } as MessageEvent); }); }
  terminate() { this.terminated = true; }
}
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); AuthoredWorker.instances = []; capture.options = null; capture.running = false; capture.stops = 0; });
function Host({ suspended = false, readOnly = false, assetId = "asset-1", ownerId = "authored-owner" }: { suspended?: boolean; readOnly?: boolean; assetId?: string; ownerId?: string }) {
  const viewportRef = useRef<HTMLDivElement>(null), [fixing, setFixing] = useState(false);
  return <div ref={viewportRef} data-testid="viewport"><div data-testid="plan" data-page-key="upload:0" data-page-source-width="1000" data-page-source-height="1000" data-pdf-asset-id={assetId} />
    <IndoorTrackingPanel viewportRef={viewportRef} assetIds={{ upload: assetId }} enabled suspended={suspended} fixing={fixing} onFixingChange={setFixing}
      archiveScope={{ ownerId, walkthroughId: "authored-walk", readOnly }} />
  </div>;
}
const source: CameraObservationSource = { protocol: "walkthu-browser-camera-source/v1", epoch: "browser-authored", frameId: "authored-camera-image", imageTransformId: "authored-letterbox",
  featureStreamId: "authored-feature-stream", width: 320, height: 240, sourceWidth: 640, sourceHeight: 480,
  pixelTransform: { scale: .5, translateX: 0, translateY: 0, convention: "source-video-pixels-to-output-pixels", padding: "transparent-letterbox" },
  receiptClockId: "browser-performance-receipt", receiptClockDomain: "dom-performance", ordinalOrigin: "browser-callback-sequence-minus-one" };
const I = [1,0,0,0,1,0,0,0,1], angle = .035, R = [Math.cos(angle),0,Math.sin(angle),0,1,0,-Math.sin(angle),0,Math.cos(angle)];
function coordinates(rotation: number[], t: number[]) { return Array.from({ length: 60 }, (_, id) => {
  const row = Math.floor(id / 10), col = id % 10, X = [(col-4.5)*.3,(row-2.5)*.3,5+((col*7+row*3)%11)*.32];
  const q = [0,1,2].map(i => rotation.slice(i*3,i*3+3).reduce((s,x,k) => s+x*X[k], t[i]));
  return { featureId: id+1, x: 320*q[0]/q[2]+159.5, y: 320*q[1]/q[2]+119.5, forwardBackwardErrorPx: 0, lineage: "continued" as const };
}); }
async function drain(fn: () => void) { await act(async () => { fn(); for (let i = 0; i < 8; i++) await Promise.resolve(); }); }

it("actual panel keeps the initial manual fix separate, admits later current fixes and renders a real three-fix plane without pausing for page focus", async () => {
  vi.useFakeTimers(); let clock = 1000; vi.spyOn(performance, "now").mockImplementation(() => clock); vi.stubGlobal("Worker", AuthoredWorker);
  const view = render(<Host />);
  screen.getByTestId("viewport").getBoundingClientRect = () => new DOMRect(0,0,1000,1000);
  screen.getByTestId("plan").getBoundingClientRect = () => new DOMRect(0,0,1000,1000);
  fireEvent.click(screen.getByRole("button", { name: /^Location/ }));
  await drain(() => { fireEvent.click(screen.getByRole("button", { name: "Camera motion" })); });
  await drain(() => { vi.advanceTimersByTime(200); });
  await drain(() => { fireEvent.click(screen.getByRole("button", { name: "Check camera + motion" })); });
  expect(capture.options?.outputProfile).toBe("tracking320-v1");
  await drain(() => capture.options!.onSource!(source));
  const feed = async (n: number, points: ReturnType<typeof coordinates> = []) => {
    clock += 50;
    const receiptClock = { id: source.receiptClockId, epoch: source.epoch, value: clock, unit: "ms" as const, domain: "dom-performance" as const,
      semantics: "receipt-only" as const, mappedSessionMs: clock-1000, mappingErrorMs: null, acquisitionQualified: false as const };
    const frame = { ...source, callbackSequence: n+1, callbackFrameId: `${source.epoch}:callback-${n+1}`, stride: 1280, format: "rgba8", nativeFrameId: null,
      intrinsics: null, extrinsics: null, receiptClock, presentationClock: null, mediaClock: null, captureClock: null } as unknown as Omit<BrowserCameraFrame,"data">;
    const observations = { protocol: "visual-feature-observations-v1", streamId: source.featureStreamId, state: points.length ? "observed" : "seeded",
      provenance: frame, observations: points, coordinateUnit: "pixels", acquisitionQualification: "unknown", metricPose: null, walkingHeadingRad: null } as unknown as FeatureObservationResult;
    await drain(() => capture.options!.onFeatureFrame!(frame, observations));
  };
  const tap = async (x: number, y: number) => {
    fireEvent.click(screen.getByRole("button", { name: "I am here" }));
    await drain(() => fireEvent.click(screen.getByTestId("physical-location-picker"), { clientX: x*1000, clientY: y*1000 }));
  };
  await feed(0); await feed(1, coordinates(I,[0,0,0])); await feed(2, coordinates(R,[.7,.04,.03])); await feed(3, coordinates(R,[.4,.04,.03]));
  await tap(.42,.492);
  expect(screen.getByText(/Location saved. A recent camera sample was unavailable/)).toBeVisible();
  expect(screen.queryByLabelText("Recent experimental camera estimate")).toBeNull();
  for (const [n,t] of [[4,[.45,.04,.03]],[5,[.65,.04,.03]],[6,[.45,.24,.03]]] as const) {
    await feed(n, coordinates(R,[...t])); await tap(.5-.2*t[0],.5-.2*t[1]);
  }
  await feed(7, coordinates(R,[.55,.14,.03]));
  const marker = screen.getByLabelText("Recent experimental camera estimate");
  expect(Math.abs(parseFloat(marker.style.left)-390)).toBeLessThan(2); expect(Math.abs(parseFloat(marker.style.top)-472)).toBeLessThan(2);
  const worker = AuthoredWorker.instances.at(-1)!;
  view.rerender(<Host suspended />); expect(worker.terminated).toBe(false);
  await feed(8, coordinates(R,[.56,.14,.03]));
  view.rerender(<Host />); expect(screen.getByLabelText("Recent experimental camera estimate")).toBeVisible();
  view.rerender(<Host assetId="asset-2" />); expect(screen.queryByLabelText("Recent experimental camera estimate")).toBeNull();
  view.rerender(<Host readOnly assetId="asset-2" />); expect(worker.terminated).toBe(true); expect(capture.stops).toBeGreaterThan(0);
  view.rerender(<Host assetId="asset-2" />); expect(screen.queryByLabelText("Recent experimental camera estimate")).toBeNull();
  view.rerender(<Host ownerId="another-owner" assetId="asset-2" />); expect(screen.queryByLabelText("Recent experimental camera estimate")).toBeNull();
});
