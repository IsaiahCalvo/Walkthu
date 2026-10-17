# SPDX-License-Identifier: MIT
"""Exact named research-policy derivation; canonical sources are read only."""
from pathlib import Path
import hashlib,json
HERE=Path(__file__).resolve().parent
F=HERE.parent/'visual-features'
TRACKER_WRAPPER='''  accept(frame) {
    const result = this.#acceptIndividual(frame);
    result.policy = Object.freeze({ id: PARTIAL_FEATURE_POLICY.id,
      minimumIndividualTracks: VISUAL_FEATURE_CONFIG.minTracks,
      canonicalCohortMinimumRatio: VISUAL_FEATURE_CONFIG.minTrackRatio,
      futurePoolTarget: this.futurePoolTarget,
      canonicalGateStateForCurrentCohort: result.state === 'partial' ? 'unknown' : result.state,
      canonicalGateReasonForCurrentCohort: result.state === 'partial' ? 'insufficient-consistent-tracks' : result.reason });
    this.lastReplenishment = { added: 0, retained: result.tracks.length, deferredUntilFutureFlow: true };
    if ((result.state === 'tracked' || result.state === 'partial') && this.futurePoolTarget === 60 && this.previous.points.length < 60) {
      const retained = this.previous.points;
      const additions = replenish(this.previous.gray, frame.width, frame.height, retained).slice(0, 60 - retained.length);
      this.previous.points = [...retained, ...additions];
      this.lastReplenishment.added = additions.length;
    }
    return result;
  }
'''
CONSTRUCTOR='''    const fields = Object.getOwnPropertyDescriptors(options);
    if (![Object.prototype, null].includes(Object.getPrototypeOf(options)) || Object.getOwnPropertySymbols(options).length ||
        Object.keys(fields).some(key => key !== 'futurePoolTarget') || Object.values(fields).some(field => !('value' in field)) ||
        fields.futurePoolTarget && fields.futurePoolTarget.value !== null && fields.futurePoolTarget.value !== 60)
      throw new TypeError('explicit-partial-future-pool-null-or60-required');
    this.futurePoolTarget = fields.futurePoolTarget?.value ?? null;
    this.lastReplenishment = { added: 0, retained: 0, deferredUntilFutureFlow: true };
'''
POLICY='''export const PARTIAL_FEATURE_POLICY = Object.freeze({
  id: 'visual-feature-individual-support-v1',
  qualification: 'individual-software-correspondences-not-geometry-or-acquisition',
  cohortRetentionIsDiagnostic: true,
  geometryMustIndependentlyQualifyEveryPose: true,
});
'''
POLICY_CHECK='''    const policy = record(result.policy, 6);
    if (!policy || Object.keys(policy).length !== 6 || policy.id !== PARTIAL_FEATURE_POLICY.id ||
        policy.minimumIndividualTracks !== VISUAL_FEATURE_CONFIG.minTracks ||
        policy.canonicalCohortMinimumRatio !== VISUAL_FEATURE_CONFIG.minTrackRatio ||
        ![null, 60].includes(policy.futurePoolTarget) ||
        policy.canonicalGateStateForCurrentCohort !== (result.state === 'partial' ? 'unknown' : result.state) ||
        policy.canonicalGateReasonForCurrentCohort !== (result.state === 'partial' ? 'insufficient-consistent-tracks' : result.reason))
      return fail('invalid-individual-policy');
    output.policy = owned(policy);
'''
TRACKER_RULES=[
("export const VISUAL_FEATURE_CONFIG = Object.freeze({ protocol: 'visual-feature-frontend-v1',", "export const VISUAL_FEATURE_CONFIG = Object.freeze({ protocol: 'visual-feature-individual-frontend-v1',"),
('export class VisualFeatureTracker {','export class PartialVisualFeatureTracker {'),
('  constructor() {','  constructor(options = {}) {\n'+CONSTRUCTOR),
('  accept(frame) {',TRACKER_WRAPPER+'  #acceptIndividual(frame) {'),
("if (tracks.length < c.minTracks || output.quality.retainedRatio < c.minTrackRatio) return fail('insufficient-consistent-tracks');", "if (tracks.length < c.minTracks) return fail('insufficient-consistent-tracks');"),
("output.state = 'tracked'; output.reason = 'pixel-correspondences-only';", "output.state = output.quality.retainedRatio < c.minTrackRatio ? 'partial' : 'tracked';\n    output.reason = output.state === 'partial' ? 'individual-correspondences-cohort-retention-low' : 'pixel-correspondences-only';"),
]
ADAPTER_RULES=[
("import { VISUAL_FEATURE_CONFIG } from './tracker.js';", "import { VISUAL_FEATURE_CONFIG, PARTIAL_FEATURE_POLICY } from './partial-tracker.js';"),
("'visual-feature-observations-v1'", "'visual-feature-individual-observations-v1'"),
('export class FeatureObservationAdapter {','export class PartialFeatureObservationAdapter {'),
("walkingState: 'unknown' };", "walkingState: 'unknown', policy: null };"),
("!['unknown', 'seeded', 'tracked'].includes(result.state)", "!['unknown', 'seeded', 'tracked', 'partial'].includes(result.state)"),
('    output.inputReadAttempt = result.readAttempt;',POLICY_CHECK+'    output.inputReadAttempt = result.readAttempt;'),
("if (result.state !== 'tracked') {", "if (result.state !== 'tracked' && result.state !== 'partial') {"),
('checkedQuality.retainedRatio < VISUAL_FEATURE_CONFIG.minTrackRatio)', "(result.state === 'partial') !== (checkedQuality.retainedRatio < VISUAL_FEATURE_CONFIG.minTrackRatio))"),
("output.state = 'observed'; output.reason = 'current-pixel-observations-only';", "output.state = result.state === 'partial' ? 'partial-observed' : 'observed';\n    output.reason = result.state === 'partial' ? 'individual-pixel-observations-cohort-retention-low' : 'current-pixel-observations-only';"),
]
def apply(source,rules):
 for old,new in rules:
  assert source.count(old)==1,(old,source.count(old))
  source=source.replace(old,new)
 return source
def make():
 canonical=(F/'tracker.js').read_text();continuous=(F/'continuous-tracker.js').read_text();helper=continuous[continuous.index('function replenish('):continuous.index('\n\n/** Opt in')]
 tracker=apply(canonical,TRACKER_RULES)+'\n'+POLICY+'\nconst c = VISUAL_FEATURE_CONFIG;\n'+helper+'\n'
 adapter=apply((F/'feature-observations.js').read_text(),ADAPTER_RULES)
 return tracker,adapter
if __name__=='__main__':
 tracker,adapter=make()
 for name,body in [('partial-tracker.js',tracker),('partial-feature-observations.js',adapter)]:
  path=F/name
  with path.open('x')as stream:stream.write(body)
 print(json.dumps({'tracker_sha256':hashlib.sha256(tracker.encode()).hexdigest(),'adapter_sha256':hashlib.sha256(adapter.encode()).hexdigest()}))
