import type { FeatureObservationResult, FeatureObservationSnapshot } from './feature-observations.js';
import type { PartialVisualFeatureResult, IndividualFeaturePolicy } from './partial-tracker.js';
export const FEATURE_OBSERVATION_PROTOCOL: 'visual-feature-individual-observations-v1';
export type PartialFeatureObservationResult = Omit<FeatureObservationResult, 'protocol' | 'state' | 'inputState'> & {
  readonly protocol: 'visual-feature-individual-observations-v1';
  readonly state: 'unknown' | 'seeded' | 'observed' | 'partial-observed';
  readonly inputState: PartialVisualFeatureResult['state'] | null;
  readonly policy: IndividualFeaturePolicy | null;
};
export class PartialFeatureObservationAdapter {
  constructor(options: { readonly streamId: string; readonly firstFeatureId?: number });
  accept(result: PartialVisualFeatureResult): PartialFeatureObservationResult;
  reset(): number[];
  snapshot(): FeatureObservationSnapshot;
}
