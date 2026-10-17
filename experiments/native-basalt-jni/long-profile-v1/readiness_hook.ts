// SPDX-License-Identifier: MIT
// Reuse the existing causal evaluator; never relabel the WASI321a loader proof.
import {evaluate, type Sample} from '/workspace/scratch/indoor-runtime/experiments/native-high-detail-profile/config-budget-ablation/longer20hz/carry-post/readiness';
import type {CarryHooks} from '/workspace/scratch/indoor-runtime/experiments/native-high-detail-profile/config-budget-ablation/longer20hz/carry-post/observer';
/** Until a GNU provider-proof adapter is independently admitted, actual native
 * replies remain unavailable to the heading/map engine. Null physical authority
 * cannot be replaced with finite output, successful CABI calls or good timing.
 * Source/health counters can still be reported independently from this result. */
export function evaluateUnadmittedGNUReadiness(samples: readonly Sample[], hooks: CarryHooks = {}) {
  if (samples.length !== 601 || samples.some(s => s.eligible || s.qualification !== 'none' || s.position !== null)) {
    throw Error('separate-GNU-provider-proof-admission-required');
  }
  return {
    protocol: 'walkthu-GNU-unadmitted-causal-readiness/v1' as const,
    interpretation: 'source-unavailable negative control through unchanged causal engine; no WASI or physical authority borrowed',
    halfMetre: evaluate(samples, {minimumChordM: .5}, hooks),
    oneMetre: evaluate(samples, {minimumChordM: 1}, hooks),
    nativeQualified: false as const,
    physicalAccuracy: null,
    actualNativeProviderProofAdmitted: false as const,
  };
}
