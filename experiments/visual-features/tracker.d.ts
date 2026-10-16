export type VisualFrameClock = {
  readonly id: string;
  readonly epoch: string;
  readonly value: number | null;
  readonly unit: 'ms' | 's' | 'unknown';
  /** Extra raw contract fields remain flat primitives, never an inferred acquisition mapping. */
  readonly [field: string]: string | number | boolean | null | undefined;
};
export type VisualReceiptClock = VisualFrameClock & { readonly value: number; readonly unit: 'ms' | 's' };
export type VisualFeatureFrame = {
  readonly width: number;
  readonly height: number;
  readonly format: 'rgba8' | 'gray8';
  readonly data: Uint8Array | Uint8ClampedArray;
  readonly stride?: number;
  /** Stable coordinate-frame identity; do not supply a changing per-callback ID here. */
  readonly frameId: string;
  readonly epoch: string;
  readonly imageTransformId: string;
  readonly nativeFrameId?: string | null;
  /** Adapter callback identity/ordinal only, not a native captured-image identity. */
  readonly callbackFrameId?: string | null;
  readonly callbackSequence?: number | null;
  readonly receiptClock: VisualReceiptClock;
  readonly presentationClock?: VisualFrameClock | null;
  readonly mediaClock?: VisualFrameClock | null;
  readonly captureClock?: VisualFrameClock | null;
};
export type VisualFeatureProvenance = Omit<VisualFeatureFrame, 'data' | 'stride' | 'nativeFrameId' |
  'callbackFrameId' | 'callbackSequence' | 'presentationClock' | 'mediaClock' | 'captureClock'> & {
  readonly stride: number;
  readonly nativeFrameId: string | null;
  readonly callbackFrameId: string | null;
  readonly callbackSequence: number | null;
  readonly presentationClock: VisualFrameClock | null;
  readonly mediaClock: VisualFrameClock | null;
  readonly captureClock: VisualFrameClock | null;
};
export type VisualPixelPoint = { readonly x: number; readonly y: number };
export type VisualFeatureTrack = {
  readonly from: VisualPixelPoint;
  readonly to: VisualPixelPoint;
  readonly forwardBackwardErrorPx: number;
};
export type VisualFeatureQuality = {
  readonly seeded: number;
  readonly previous: number;
  readonly forwardAccepted: number;
  readonly retained: number;
  readonly retainedRatio: number | null;
};
export type VisualFeatureResult = {
  readonly protocol: 'visual-feature-frontend-v1';
  readonly state: 'unknown' | 'seeded' | 'tracked';
  readonly reason: string;
  readonly readAttempt: number;
  readonly provenance: VisualFeatureProvenance | null;
  readonly coordinateUnit: 'pixels';
  readonly tracks: readonly VisualFeatureTrack[];
  readonly quality: VisualFeatureQuality;
  readonly acquisitionQualification: 'unknown';
  readonly nativeFrameIdentity: 'unknown' | 'source-reported-not-hardware-verified';
  readonly metricPose: null;
  readonly walkingHeadingRad: null;
  readonly walkingState: 'unknown';
};
export const VISUAL_FEATURE_CONFIG: Readonly<{
  protocol: 'visual-feature-frontend-v1'; minWidth: number; minHeight: number;
  maxWidth: number; maxHeight: number; maxPixels: number; maxFeatures: number;
  fastThreshold: number; border: number; spacing: number; pyramidLevels: number;
  lkWindow: number; lkIterations: number; lkEpsilon: number; lkMinEigen: number;
  maxForwardBackwardErrorPx: number; minTracks: number; minTrackRatio: number; maxReceiptGapMs: number;
}>;
export class VisualFeatureTracker {
  constructor();
  accept(frame: VisualFeatureFrame): VisualFeatureResult;
  reset(): void;
}
