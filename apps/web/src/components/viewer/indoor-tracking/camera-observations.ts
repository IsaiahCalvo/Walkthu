import type { IndoorTrackingEvent } from "@walkthrough/shared";
import { VisualFeatureTracker, type VisualFeatureResult } from "../../../../../../experiments/visual-features/tracker.js";
import { createBrowserCameraFrames, type BrowserCameraFrame, type BrowserCameraFrameOptions,
  type BrowserCameraFrameStatus } from "./browser-camera-frames";

export type CameraObservationEvent = Extract<IndoorTrackingEvent, { kind: "signal-status" }> & {
  cameraObservation: {
    source: "browser-camera-feature-observations-v1";
    status: BrowserCameraFrameStatus | null;
    features: VisualFeatureResult | null;
    image: Pick<BrowserCameraFrame, "sourceWidth" | "sourceHeight" | "width" | "height" |
      "pixelTransform" | "orientation" | "intrinsics" | "extrinsics" | "raw" | "stats" |
      "callbackClock" | "receiveClock" | "expectedDisplayClock" | "presentedFramesSemantics"> | null;
    /** Availability of image correspondences is never availability of a position. */
    metricPose: null;
    walkingHeadingRad: null;
  };
};
export type CameraObservationOptions = Pick<BrowserCameraFrameOptions,
  "nowSessionMs" | "timeOriginPerformanceMs" | "environment"> & {
  onEvent(event: CameraObservationEvent): void;
  onFeatures?(features: VisualFeatureResult): void;
};

/** Local, opt-in feature capture. Pixel buffers never enter the engine, journal or network. */
export function createCameraObservations(options: CameraObservationOptions) {
  const tracker = new VisualFeatureTracker();
  const instance = globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`;
  let sequence = 0;
  let latestFeatures: VisualFeatureResult | null = null;
  const source = createBrowserCameraFrames({ ...options,
    onStatus(status) {
      if (status.status !== "available") latestFeatures = null;
      const current = latestFeatures?.provenance?.epoch === status.epoch ? latestFeatures : null;
      const usable = current && current.state !== "unknown";
      options.onEvent({ eventId: `camera-observation:${instance}:${++sequence}`,
        receivedSessionMs: status.receivedSessionMs,
        clock: { id: "browser-performance-camera-status", epoch: status.epoch,
          value: status.receiptPerformanceMs, unit: "ms", semantics: "receipt-only",
          mappedSessionMs: null, mappingErrorMs: null },
        kind: "signal-status", signal: "camera",
        status: status.status === "available" && !usable ? "unknown" : status.status,
        reason: status.status === "available" ? current?.reason ?? "camera-features-awaiting-frame" : status.reason,
        cameraObservation: { source: "browser-camera-feature-observations-v1", status,
          features: null, image: null, metricPose: null, walkingHeadingRad: null } });
    },
    onFrame(frame) {
      const features = tracker.accept(frame);
      latestFeatures = features;
      const { sourceWidth, sourceHeight, width, height, pixelTransform, orientation, intrinsics,
        extrinsics, raw, stats, callbackClock, receiveClock, expectedDisplayClock,
        presentedFramesSemantics } = frame;
      options.onEvent({ eventId: `camera-observation:${instance}:${++sequence}`,
        receivedSessionMs: frame.receivedSessionMs,
        // Session subtraction of a receipt does not establish an acquisition clock.
        clock: { id: frame.receiptClock.id, epoch: frame.receiptClock.epoch,
          value: frame.receiptClock.value, unit: frame.receiptClock.unit,
          semantics: "receipt-only", mappedSessionMs: null, mappingErrorMs: null },
        kind: "signal-status", signal: "camera", status: features.state === "unknown" ? "unknown" : "available",
        reason: features.reason,
        cameraObservation: { source: "browser-camera-feature-observations-v1", status: null, features,
          image: { sourceWidth, sourceHeight, width, height, pixelTransform, orientation, intrinsics,
            extrinsics, raw, stats, callbackClock, receiveClock, expectedDisplayClock, presentedFramesSemantics },
          metricPose: null, walkingHeadingRad: null } });
      options.onFeatures?.(features);
    },
  });
  return {
    probe: source.probe,
    async start() { if (source.isRunning()) return false; latestFeatures = null; tracker.reset(); return source.start(); },
    async stop() { latestFeatures = null; tracker.reset(); await source.stop(); },
    isRunning: source.isRunning,
  };
}
