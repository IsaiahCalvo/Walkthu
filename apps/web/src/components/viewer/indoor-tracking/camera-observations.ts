import type { IndoorTrackingEvent } from "@walkthrough/shared";
import { VisualFeatureTracker, type VisualFeatureResult } from "../../../../../../experiments/visual-features/tracker.js";
import { FeatureObservationAdapter, type FeatureObservationResult } from "../../../../../../experiments/visual-features/feature-observations.js";
import { createBrowserCameraFrames, type BrowserCameraFrame, type BrowserCameraFrameOptions,
  type BrowserCameraFrameStatus, type BrowserCameraSource } from "./browser-camera-frames";

export type CameraObservationEvent = Extract<IndoorTrackingEvent, { kind: "signal-status" }> & {
  cameraObservation: {
    source: "browser-camera-feature-observations-v1";
    status: BrowserCameraFrameStatus | null;
    features: VisualFeatureResult | null;
    /** Current pixel associations; adapter ingestion is not acknowledgement by a VIO backend. */
    featureObservations: FeatureObservationResult | null;
    featureContinuity: { streamId: string; retiredFeatureIds: number[]; reason: string } | null;
    backendConsumedObservationWatermark: null;
    /** Logical feature lifetimes never establish a VIO coordinate frame. */
    vioWorldFrameId: null;
    image: Pick<BrowserCameraFrame, "sourceWidth" | "sourceHeight" | "width" | "height" |
      "pixelTransform" | "orientation" | "intrinsics" | "extrinsics" | "raw" | "stats" |
      "callbackClock" | "receiveClock" | "expectedDisplayClock" | "presentedFramesSemantics"> | null;
    /** Availability of image correspondences is never availability of a position. */
    metricPose: null;
    walkingHeadingRad: null;
  };
};
export type CameraObservationSource = BrowserCameraSource & Readonly<{ featureStreamId: string }>;
export type CameraObservationOptions = Pick<BrowserCameraFrameOptions,
  "nowSessionMs" | "timeOriginPerformanceMs" | "environment" | "outputProfile"> & {
  onEvent(event: CameraObservationEvent): void;
  onSource?(source: CameraObservationSource): void;
  onFeatures?(features: VisualFeatureResult): void;
  /** Synchronous local handoff after every actual frontend/identity ingestion; never pixels. */
  onFeatureFrame?(frame: Omit<BrowserCameraFrame, "data">, observations: FeatureObservationResult): void;
};

/** Local, opt-in feature capture. Pixel buffers never enter the engine, journal or network. */
export function createCameraObservations(options: CameraObservationOptions) {
  const instance = globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`;
  let sequence = 0;
  let starting = false;
  let generation = 0;
  let logicalStream = 0;
  type Session = { tracker: VisualFeatureTracker; adapter: FeatureObservationAdapter; latestFeatures: VisualFeatureResult | null };
  let session: Session | null = null;
  function retire(reason: string) {
    if (!session) return null;
    session.latestFeatures = null;
    session.tracker.reset();
    return { streamId: session.adapter.snapshot().streamId, retiredFeatureIds: session.adapter.reset(), reason };
  }
  const source = createBrowserCameraFrames({ ...options,
    onSource(scope) {
      const currentSession = session;
      if (currentSession) options.onSource?.(Object.freeze({ ...scope, featureStreamId: currentSession.adapter.snapshot().streamId }));
    },
    onStatus(status) {
      const featureContinuity = status.status !== "available" ? retire(status.reason) : null;
      const current = session?.latestFeatures?.provenance?.epoch === status.epoch ? session.latestFeatures : null;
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
          features: null, featureObservations: null, featureContinuity,
          backendConsumedObservationWatermark: null, vioWorldFrameId: null,
          image: null, metricPose: null, walkingHeadingRad: null } });
    },
    onFrame(frame) {
      const currentSession = session;
      if (!currentSession || !source.isRunning()) return;
      const features = currentSession.tracker.accept(frame);
      const featureObservations = currentSession.adapter.accept(features);
      currentSession.latestFeatures = features;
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
          featureObservations, featureContinuity: null, backendConsumedObservationWatermark: null, vioWorldFrameId: null,
          image: { sourceWidth, sourceHeight, width, height, pixelTransform, orientation, intrinsics,
            extrinsics, raw, stats, callbackClock, receiveClock, expectedDisplayClock, presentedFramesSemantics },
          metricPose: null, walkingHeadingRad: null } });
      // A synchronous journal/UI consumer can stop or restart capture while handling this event.
      if (session === currentSession) {
        options.onFeatures?.(features);
        // Keep the full original source-clock/frame sidecar separate from the solver protocol.
        const { data: _pixels, ...provenance } = frame;
        void _pixels;
        if (session === currentSession) options.onFeatureFrame?.(provenance, featureObservations);
      }
    },
  });
  return {
    probe: source.probe,
    async start() {
      if (starting || source.isRunning()) return false;
      starting = true;
      const ticket = ++generation;
      const currentSession: Session = { tracker: new VisualFeatureTracker(),
        adapter: new FeatureObservationAdapter({ streamId: `browser-camera-features:${instance}:${++logicalStream}` }),
        latestFeatures: null };
      session = currentSession;
      try {
        const started = await source.start();
        if (ticket !== generation || session !== currentSession) return false;
        if (!started) { retire("camera-start-failed"); session = null; }
        return started;
      } finally { starting = false; }
    },
    async stop() {
      generation++;
      const previous = session;
      // The source emits its loss status synchronously, journaling retired IDs before disposal.
      const stopped = source.stop();
      if (session === previous) { retire("camera-stopped"); session = null; }
      await stopped;
    },
    isRunning: source.isRunning,
  };
}
