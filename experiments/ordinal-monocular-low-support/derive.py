# SPDX-License-Identifier: MIT
"""Exact independently declared12-support experiment. No canonical source edits."""
from pathlib import Path
H=Path(__file__).resolve().parent
B=Path('/workspace/scratch/indoor-runtime/experiments/ordinal-monocular-public-replay/streaming320/backend')
PNP_RULES=[("from '../ordinal-monocular-vo/contract.mjs'",f"from '{B}/ordinal-monocular-vo/contract.mjs'"),("from './covariance-rank.mjs'",f"from '{B}/ordinal-monocular-tracking-v2/covariance-rank.mjs'"),("from './linalg12.mjs'",f"from '{B}/ordinal-monocular-tracking-v2/linalg12.mjs'"),('walkthu-ordinal-fixed-map-six-point-pnp/v2-rank-preflight','walkthu-fixed-map-pnp/experimental-support12-v1'),('maxMatches:80,minMatches:24','maxMatches:80,minMatches:12'),('minInliers:24,minInlierRatio:.7','minInliers:12,minInlierRatio:.7')]
DECLARATION='''
export const LOW_SUPPORT_EXPERIMENT = freeze({
  protocol: 'walkthu-fixed-map-support12-experiment/v1', experimental: true,
  kernelSampleSize: 6, declaredMultiplier: 2, minimumMatches: 12, minimumInliers: 12,
  canonicalMinimumMatches: 24, canonicalMinimumInliers: 24,
  otherNumericalGatesChanged: false, bootstrapSupportChanged: false,
  qualification: 'conditional-map-gauge-not-physical-accuracy',
});
'''
TRACKER_RULES=[
("from '../ordinal-monocular-streaming-bootstrap/frame-owner.mjs'",f"from '{B}/ordinal-monocular-streaming-bootstrap/frame-owner.mjs'"),
("from '../ordinal-monocular-streaming-bootstrap/bootstrap.mjs'",f"from '{B}/ordinal-monocular-streaming-bootstrap/bootstrap.mjs'"),
("import { solveFixedMapPnP } from '../ordinal-monocular-tracking-v2/pnp.mjs';","import { solveFixedMapPnP, LOW_SUPPORT_EXPERIMENT } from './pnp.mjs';"),
("from '../ordinal-monocular-tracking-v2/linalg12.mjs'",f"from '{B}/ordinal-monocular-tracking-v2/linalg12.mjs'"),
("from '../ordinal-monocular-map-third-view/third-view.mjs'",f"from '{B}/ordinal-monocular-map-third-view/third-view.mjs'"),
("walkthu-causal-streaming-camera-map/v1","walkthu-causal-camera-map/experimental-support12-v1"),
("walkthu-conditional-streaming-camera-pose/v1","walkthu-conditional-camera-pose/experimental-support12-v1"),
("let lastPose = null, lastConsumedSource = null, accepting = false;","let lastPose = null, lastConsumedSource = null, accepting = false;\n  let supportObservation = null;"),
("walkingHeadingRad: null });","walkingHeadingRad: null, fixedMapSupportExperiment: LOW_SUPPORT_EXPERIMENT, supportObservation });"),
("const result = solveFixedMapPnP(pairs, all.model, current.readOrdinal+1);",'''const result = solveFixedMapPnP(pairs, all.model, current.readOrdinal+1);
        supportObservation = freeze({ effectiveReadOrdinal: current.readOrdinal,
          matches: result.checks?.matches ?? null, finalInliers: result.checks?.inliers ?? null,
          accepted: result.accepted,
          belowCanonicalSupportCount: pairs.length < 24 ||
            (result.accepted && result.checks.inliers < 24),
          qualification: 'support-count-comparison-only-not-parallel-canonical-replay' });'''),
]
def apply(source,rules):
 for before,after in rules:
  assert source.count(before)==1,(before,source.count(before));source=source.replace(before,after)
 return source
def make():return{'pnp.mjs':apply((B/'ordinal-monocular-tracking-v2/pnp.mjs').read_text(),PNP_RULES)+DECLARATION,'tracker.mjs':apply((B/'ordinal-monocular-streaming-tracking/tracker.mjs').read_text(),TRACKER_RULES)}
def verify():
 for name,source in make().items():assert(H/name).read_text()==source,('exact-low-support-derivation',name)
if __name__=='__main__':
 for name,source in make().items():
  with(H/name).open('x')as f:f.write(source)
