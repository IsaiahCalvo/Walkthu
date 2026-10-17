import { describe, expect, it } from "vitest";
import { createBrowserGaugeController } from "./controller";
import { BROWSER_GAUGE_PROTOCOL } from "./protocol.mjs";
import type { BrowserGaugeOptions, BrowserGaugeState, BrowserGaugeWorker } from "./types";
import type { CameraObservationSource } from "../camera-observations";
import type { BrowserCameraFrame } from "../browser-camera-frames";
import type { FeatureObservationResult } from "../../../../../../../experiments/visual-features/feature-observations.js";
const source: CameraObservationSource = { protocol: "walkthu-browser-camera-source/v1", epoch: "authored-e", frameId: "image", imageTransformId: "transform", width: 320, height: 240, sourceWidth: 640, sourceHeight: 480,
  featureStreamId: "features", pixelTransform: { scale: .5, translateX: 0, translateY: 0, convention: "source-video-pixels-to-output-pixels", padding: "transparent-letterbox" },
  receiptClockId: "browser-performance-receipt", receiptClockDomain: "dom-performance", ordinalOrigin: "browser-callback-sequence-minus-one" };
const owner = Object.freeze({ ownerId: "owner", walkthroughId: "walk", sessionId: "s", ownerEpoch: "owner-e" });
class FakeWorker implements BrowserGaugeWorker {
  onmessage: BrowserGaugeWorker["onmessage"] = null; onerror: BrowserGaugeWorker["onerror"] = null;
  messages: Record<string, unknown>[] = []; terminated = false;
  postMessage(message: unknown) { this.messages.push(message as Record<string, unknown>); }
  terminate() { this.terminated = true; }
  reply(fields: Record<string, unknown> = {}) { const request = this.messages.at(-1)!;
    this.onmessage?.({ data: { protocol: BROWSER_GAUGE_PROTOCOL, owner, id: request.id, kind: "status", reason: "authored-status",
      canConfirmCurrent: false, currentSource: null, conditionalPlan: null, planState: { anchorCount: 0, registrationStatus: "unknown" }, ...fields } } as MessageEvent); }
}
const observations = {} as FeatureObservationResult;
function frame(sequence: number, receipt = 100) { return { ...source, callbackSequence: sequence,
  receiptClock: { value: receipt } } as unknown as Omit<BrowserCameraFrame, "data">; }
const page = { documentId: "doc", assetId: "rev", pageIndex: 0, width: 1000, height: 1000, xPct: .4, yPct: .5 };
function fixture() {
  let clock = 100, current = true; const workers: FakeWorker[] = [], events: BrowserGaugeState[] = [], timers = new Map<number, () => void>(); let timer = 0;
  const options: BrowserGaugeOptions = { owner, nowPerformance: () => clock, isCurrent: () => current,
    createWorker: () => { const w = new FakeWorker(); workers.push(w); return w; }, onChange: event => events.push(event),
    schedule: callback => { timers.set(++timer, callback); return timer as unknown as ReturnType<typeof setTimeout>; },
    cancel: id => { timers.delete(id as unknown as number); } };
  const controller = createBrowserGaugeController(options);
  controller.captureSource(source); workers[0].reply(); workers[0].reply();
  return { controller, workers, events, timers, setClock: (n: number) => { clock = n; }, setCurrent: (n: boolean) => { current = n; } };
}
function pose(f: ReturnType<typeof fixture>, sequence = 1) {
  f.controller.deliver(frame(sequence), observations);
  f.workers.at(-1)!.reply({ kind: "camera-gauge", canConfirmCurrent: true,
    currentSource: { epoch: source.epoch, imageFrameId: source.frameId, sourceReadOrdinal: sequence - 1, callbackSequence: sequence, requestSequence: 1, receiptPerformanceMs: 100 } });
}
describe("owned browser Worker bridge", () => {
  it("never queues busy frame deliveries and preserves the next original source callback", () => {
    const f = fixture(); f.controller.deliver(frame(2), observations); const before = f.workers[0].messages.length;
    f.controller.deliver(frame(3), observations); f.controller.deliver(frame(5), observations);
    expect(f.workers[0].messages).toHaveLength(before); expect(f.controller.snapshot().droppedWhileBusy).toBe(2);
    f.workers[0].reply(); f.controller.deliver(frame(7), observations);
    expect((f.workers[0].messages.at(-1)!.frame as BrowserCameraFrame).callbackSequence).toBe(7);
  });
  it("ignores callbacks from a terminated source generation rather than withdrawing its successor", () => {
    const f = fixture(), old = f.workers[0], lateMessage = old.onmessage!, lateError = old.onerror!;
    f.controller.sourceLost("resize"); f.controller.captureSource({ ...source, epoch: "new-e" });
    lateMessage({ data: { id: "old", protocol: BROWSER_GAUGE_PROTOCOL } } as MessageEvent); lateError(new Event("error") as ErrorEvent);
    expect(f.workers[1].terminated).toBe(false); expect(f.controller.snapshot().reason).not.toBe("browser-camera-worker-response-conflict");
  });
  it("a fresh latest worker-accepted sample remains eligible despite explicitly dropped busy callbacks", () => {
    const f = fixture(); f.controller.deliver(frame(1), observations); f.controller.deliver(frame(2), observations); f.setClock(400);
    f.workers[0].reply({ kind: "camera-gauge", canConfirmCurrent: true,
      currentSource: { epoch: source.epoch, callbackSequence: 1, receiptPerformanceMs: 100 } });
    expect(f.controller.snapshot().canConfirmCurrent).toBe(true); expect(f.controller.confirmHere(page, "fix")).toBe(true);
    expect(f.workers[0].messages.at(-1)!.parentReceiptProof).toMatchObject({ sourceReceiptPerformanceMs: 100, beforeSendPerformanceMs: 400 });
  });
  it("a solver response older than one second never authorizes a fix even with dropped busy callbacks", () => {
    const f = fixture(); f.controller.deliver(frame(1), observations); f.controller.deliver(frame(2), observations); f.setClock(1101);
    f.workers[0].reply({ kind: "camera-gauge", canConfirmCurrent: true,
      currentSource: { epoch: source.epoch, callbackSequence: 1, receiptPerformanceMs: 100 } });
    expect(f.controller.snapshot().canConfirmCurrent).toBe(false); expect(f.controller.confirmHere(page, "stale")).toBe(false);
    expect(f.controller.snapshot().staleResults).toBe(1);
  });
  it("an unsolicited reply cannot acquire authority when no request is pending", () => {
    const f = fixture(); f.workers[0].reply({ id: undefined });
    expect(f.workers[0].terminated).toBe(true); expect(f.controller.snapshot().canConfirmCurrent).toBe(false);
  });
  it("only the latest current worker source can authorize an explicit fix and busy commands invalidate it", () => {
    const f = fixture(); pose(f); expect(f.controller.snapshot().canConfirmCurrent).toBe(true);
    expect(f.controller.confirmHere(page, "fix")).toBe(true); expect(f.controller.snapshot().canConfirmCurrent).toBe(false);
    expect(f.controller.confirmHere(page, "second")).toBe(false); expect(f.workers[0].messages.at(-1)!.op).toBe("confirm");
  });
  it("level or asset-registration changes suppress an outstanding old projection before every publication", () => {
    for (const change of [(f: ReturnType<typeof fixture>) => f.controller.setPhysicalLevel("upper"), (f: ReturnType<typeof fixture>) => f.controller.resetRegistration()]) {
      const f = fixture(); f.controller.deliver(frame(1), observations); change(f); const after = f.events.length;
      f.workers[0].reply({ kind: "camera-gauge", canConfirmCurrent: true, conditionalPlan: { point: page },
        currentSource: { epoch: source.epoch, callbackSequence: 1, receiptPerformanceMs: 100 } });
      expect(f.events.slice(after).every(event => event.point === null && !event.canConfirmCurrent)).toBe(true);
      expect(["level", "reset-registration"]).toContain(f.workers[0].messages.at(-1)!.op);
    }
  });
  it("snapshot and confirmation reject regressing or nonfinite owner clocks", () => {
    for (const invalid of [99, NaN]) for (const action of ["snapshot", "confirm"] as const) {
      const f = fixture(); pose(f); f.setClock(invalid);
      if (action === "snapshot") expect(f.controller.snapshot().canConfirmCurrent).toBe(false);
      else expect(f.controller.confirmHere(page, "fix")).toBe(false);
      expect(f.workers[0].terminated).toBe(true); expect(f.controller.snapshot().point).toBeNull();
    }
  });
  it("source loss, owner change and acknowledgement timeout withdraw immediately without touching recording", () => {
    const lost = fixture(); lost.controller.sourceLost("camera-muted"); expect(lost.workers[0].terminated).toBe(true);
    const changed = fixture(); pose(changed); changed.setCurrent(false); expect(changed.controller.snapshot().canConfirmCurrent).toBe(false);
    expect(changed.workers[0].terminated).toBe(true);
    const timed = fixture(); timed.controller.deliver(frame(1), observations); [...timed.timers.values()][0]();
    expect(timed.workers[0].terminated).toBe(true); expect(timed.controller.snapshot().reason).toBe("browser-camera-solver-timeout");
  });
});
