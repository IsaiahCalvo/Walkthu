import type { VisualFeatureFrame, VisualFeatureResult } from './tracker.js';
export type IndividualFeaturePolicy = {
  readonly id: 'visual-feature-individual-support-v1';
  readonly minimumIndividualTracks: number;
  readonly canonicalCohortMinimumRatio: number;
  readonly futurePoolTarget: null | 60;
  /** Counterfactual gate on this candidate cohort, never an actual parallel canonical replay. */
  readonly canonicalGateStateForCurrentCohort: 'unknown' | 'seeded' | 'tracked';
  readonly canonicalGateReasonForCurrentCohort: string;
};
export type PartialVisualFeatureResult = Omit<VisualFeatureResult, 'protocol' | 'state'> & {
  readonly protocol: 'visual-feature-individual-frontend-v1';
  readonly state: 'unknown' | 'seeded' | 'tracked' | 'partial';
  readonly policy: IndividualFeaturePolicy;
};
export const PARTIAL_FEATURE_POLICY: Readonly<{
  id: 'visual-feature-individual-support-v1';
  qualification: 'individual-software-correspondences-not-geometry-or-acquisition';
  cohortRetentionIsDiagnostic: true;
  geometryMustIndependentlyQualifyEveryPose: true;
}>;
export class PartialVisualFeatureTracker {
  constructor(options?: { readonly futurePoolTarget?: null | 60 });
  accept(frame: VisualFeatureFrame): PartialVisualFeatureResult;
  reset(): void;
  readonly lastReplenishment: { readonly added: number; readonly retained: number; readonly deferredUntilFutureFlow: true };
}
