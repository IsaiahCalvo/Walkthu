import { VisualFeatureTracker, type VisualFeatureFrame, type VisualFeatureResult } from './tracker.js';
export const CONTINUOUS_FEATURE_PROCESSING: Readonly<{
  id: 'visual-feature-continuous-quota60-v1';
  qualification: 'software-processing-declaration-not-acquisition-attestation';
  minimumCurrentSupport: 30; futurePoolTarget: number; initialSeedMaximum: number;
  deferredUntilFutureFlow: true;
}>;
export class ContinuousVisualFeatureTracker extends VisualFeatureTracker {
  lastReplenishment?: { added: number; retained: number; futurePoolTarget: number; deferredUntilFutureFlow: true };
  accept(frame: VisualFeatureFrame): VisualFeatureResult;
  reset(): void;
}
