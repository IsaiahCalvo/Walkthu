import type { VisualFeatureResult, VisualFeatureProvenance, VisualFeatureQuality } from './tracker.js';

export const FEATURE_OBSERVATION_PROTOCOL: 'visual-feature-observations-v1';
export type FeatureObservationWatermark = {
  /** Tracker software read ordinal, not a native frame number or backend acknowledgement. */
  readonly inputReadAttempt: number;
  readonly provenance: VisualFeatureProvenance;
};
export type CurrentFeatureObservation = {
  /** Safe positive integer scoped to streamId. Never a hardware feature identity. */
  readonly featureId: number;
  readonly x: number;
  readonly y: number;
  /** Original frontend diagnostic, not measurement covariance/confidence. */
  readonly forwardBackwardErrorPx: number;
  readonly lineage: 'new' | 'continued';
};
export type FeatureObservationResult = {
  readonly protocol: 'visual-feature-observations-v1';
  /** Caller-owned software tracker-instance scope; a new tracker needs a new scope. */
  readonly streamId: string;
  readonly state: 'unknown' | 'seeded' | 'observed';
  readonly reason: string;
  readonly inputReadAttempt: number | null;
  readonly inputState: VisualFeatureResult['state'] | null;
  readonly inputReason: string | null;
  readonly provenance: VisualFeatureProvenance | null;
  /** Last monotonically validated source envelope consumed by this adapter, even if no observations pass. */
  readonly consumedWatermark: FeatureObservationWatermark | null;
  /** Current envelope only when current observations are emitted; never a previous-frame backfill. */
  readonly observationWatermark: FeatureObservationWatermark | null;
  readonly coordinateUnit: 'pixels';
  readonly observations: readonly CurrentFeatureObservation[];
  readonly retiredFeatureIds: readonly number[];
  readonly continuityResetReasons: readonly string[];
  readonly quality: VisualFeatureQuality | null;
  readonly identityQualification: 'software-exact-pixel-lineage';
  readonly acquisitionQualification: 'unknown';
  readonly nativeFrameIdentity: 'unknown' | 'source-reported-not-hardware-verified';
  readonly cameraCalibration: null;
  readonly cameraImuExtrinsics: null;
  readonly metricPose: null;
  readonly walkingHeadingRad: null;
  readonly walkingState: 'unknown';
};
export type FeatureObservationSnapshot = {
  readonly streamId: string;
  readonly active: readonly Pick<CurrentFeatureObservation, 'featureId' | 'x' | 'y'>[];
  readonly lastReadAttempt: number | null;
  readonly consumedWatermark: FeatureObservationWatermark | null;
  readonly nextFeatureId: number | null;
  readonly idExhausted: boolean;
};
export class FeatureObservationAdapter {
  constructor(options: { readonly streamId: string; readonly firstFeatureId?: number });
  accept(result: VisualFeatureResult): FeatureObservationResult;
  /** Retires observations but preserves ID, input-ordinal and clock watermarks. */
  reset(): number[];
  snapshot(): FeatureObservationSnapshot;
}
