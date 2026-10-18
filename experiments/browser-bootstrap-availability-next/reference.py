"""Apache-licensed cached OpenCV method; sealed fixed cohorts only, no truth."""
import hashlib
import json
import os
from pathlib import Path

import cv2
import numpy as np

out = Path(os.environ['WALKTHU_AVAILABILITY_OUTPUT'])
seal = json.loads((out / 'cohort-seal.json').read_text())
body = (out / 'cohorts.jsonl').read_bytes()
if hashlib.sha256(body).hexdigest() != seal['cohortsSha256'] or seal['baselineParityTransactions'] != 905:
    raise ValueError('complete-baseline-cohort-seal-required')
candidate_seal = json.loads((out / 'candidate-seal.json').read_text())
if candidate_seal['cohortsSha256'] != seal['cohortsSha256'] or hashlib.sha256((out / 'candidate-results.json').read_bytes()).hexdigest() != candidate_seal['candidateResultsSha256']:
    raise ValueError('candidate-predictions-must-be-sealed-before-reference')
if cv2.__version__ != '4.12.0' or np.__version__ != '2.2.6':
    raise ValueError('exact-existing-reference-versions')
cv2.setNumThreads(1)
rows = [json.loads(line) for line in body.splitlines()]
if len(rows) != 4:
    raise ValueError('fixed-four-cohort-denominator')
results = []
for row in rows:
    world = np.asarray([p['world'] for p in row['pairs']], dtype=np.float64)
    image = np.asarray([p['image'] for p in row['pairs']], dtype=np.float64)
    K = np.asarray(row['model']['K'], dtype=np.float64).reshape(3, 3)
    result = {'case': row['case'], 'readIndex': row['readIndex'], 'matches': len(world),
              'providerAuthority': False, 'inputSubsetRemovedBeforeRansac': 0,
              'algorithm': 'existing-OpenCV-EPNP-RANSAC200-2px-.999+ITERATIVE-consensus-from-guess'}
    try:
        cv2.setRNGSeed(504)
        ok, rvec, tvec, inliers = cv2.solvePnPRansac(world, image, K, None,
            iterationsCount=200, reprojectionError=2., confidence=.999, flags=cv2.SOLVEPNP_EPNP)
        result['ransacReturned'] = bool(ok)
        result['ransacInliers'] = 0 if inliers is None else len(inliers)
        if not ok or inliers is None or len(inliers) < 4:
            result['state'] = 'unknown-reference-ransac-unavailable'
        else:
            chosen = inliers.ravel()
            ok, rvec, tvec = cv2.solvePnP(world[chosen], image[chosen], K, None,
                                         rvec, tvec, True, flags=cv2.SOLVEPNP_ITERATIVE)
            if not ok or not np.isfinite(rvec).all() or not np.isfinite(tvec).all():
                result['state'] = 'unknown-reference-refinement-failed'
            else:
                R, _ = cv2.Rodrigues(rvec)
                current = world @ R.T + tvec.reshape(1, 3)
                uv, _ = cv2.projectPoints(world, rvec, tvec, K, None)
                residual = np.linalg.norm(uv.reshape(-1, 2) - image, axis=1)
                supported = np.isfinite(current).all(axis=1) & (current[:, 2] > .01) & (np.linalg.norm(current, axis=1) <= 1000) & (residual <= 2.)
                count = int(supported.sum())
                result.update(state='reference-pose-returned-not-portable-acceptance',
                    fullCohortScored=len(world), finalInliers=count,
                    unchangedCountAndRatioGatePass=count >= 24 and count / len(world) >= .7,
                    R=R.reshape(-1).tolist(), t=tvec.reshape(-1).tolist())
    except cv2.error:
        result['state'] = 'unknown-reference-opencv-error'
    results.append(result)
(out / 'reference-results.json').write_text(json.dumps(results) + '\n')
print(json.dumps({'cohorts': len(results), 'referenceReturns': sum(r['state'].startswith('reference-pose') for r in results),
                  'fullCohortSupportPass': sum(r.get('unchangedCountAndRatioGatePass', False) for r in results), 'providerAuthority': False}))
