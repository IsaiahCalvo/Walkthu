"""MIT. Cached OpenCV5point/recoverPose; sealed inputs only, no analytic truth read."""
import argparse
import cv2
import numpy as np
from pathlib import Path
from common import inputs, write
from geometry import alternatives


def main():
    q = argparse.ArgumentParser(); q.add_argument('output', type=Path); a = q.parse_args()
    if cv2.__version__ != '4.12.0' or np.__version__ != '2.2.6':
        raise ValueError('exact-cached-reference-version')
    cv2.setNumThreads(1)
    data, seal = inputs(a.output); results = []
    for case in data['cases']:
        cv2.setRNGSeed(504)
        pairs = case['pairs']; K = np.asarray(case['model']['K'], dtype=np.float64).reshape(3, 3)
        p = np.asarray([v['a'] for v in pairs], dtype=np.float64)
        r = np.asarray([v['b'] for v in pairs], dtype=np.float64)
        record = {'id': case['id'], 'inputPairs': len(pairs), 'source_input_subset_removed': 0,
                  'pose_return_is_not_portable_bootstrap_acceptance': True}
        try:
            # Frozen existing monocular reference knobs; no case-dependent fit.
            E, mask = cv2.findEssentialMat(p, r, K, method=cv2.RANSAC, prob=.999, threshold=1., maxIters=1000)
            if E is None or mask is None:
                record.update(status='abstained-essential-unavailable', alternatives=[])
            elif E.shape != (3, 3) or not np.isfinite(E).all():
                record.update(status='unknown-nonunique-or-invalid-essential', actual_E_shape=list(E.shape), alternatives=[])
            else:
                count, R, t, recovered, _points = cv2.recoverPose(E, p, r, K, distanceThresh=100., mask=mask.copy())
                if not np.isfinite(R).all() or not np.isfinite(t).all():
                    record.update(status='unknown-nonfinite-recovered-pose', alternatives=[])
                else:
                    record.update(status='returned-relative-pose-not-VO-qualified', E=E.reshape(-1).tolist(),
                        R=R.reshape(-1).tolist(), t=t.reshape(-1).tolist(), essential_mask=mask.reshape(-1).astype(bool).tolist(),
                        recover_pose_mask=recovered.reshape(-1).astype(bool).tolist(), recover_pose_positive_count=int(count),
                        alternatives=alternatives(E, pairs, K, mask))
        except cv2.error:
            record.update(status='unknown-opencv-degeneracy-error', error_type='cv2.error', alternatives=[])
        results.append(record)
    value = {'schema': 'walkthu-opencv-five-point-reference-results/v1', 'algorithm': 'OpenCV4.12.0-findEssentialMat-RANSAC5point+recoverPose',
        'input_sha256': seal['inputs']['sha256'], 'truthFileOpened': False, 'cases': results,
        'knobs': {'RNGSeed': 504, 'threads': 1, 'prob': .999, 'thresholdPx': 1., 'maxIters': 1000, 'recoverPoseDistanceThreshold': 100.}}
    result_pin = write(a.output/'opencv-results.json', value)
    write(a.output/'opencv-seal.json', {**result_pin, 'input_sha256': seal['inputs']['sha256'], 'truthFileOpened': False})
    print('sealed-opencv-results10cases')


if __name__ == '__main__': main()
