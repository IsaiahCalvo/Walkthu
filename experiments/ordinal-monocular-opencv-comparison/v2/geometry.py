"""MIT. Independent OpenCV diagnostics. Imports only in later leased numerical stages."""
import math
import cv2
import numpy as np


def pose_metrics(R, t, truth):
    actual_R = np.asarray(R, dtype=np.float64).reshape(3, 3)
    actual_t = np.asarray(t, dtype=np.float64).reshape(3)
    target_R = np.asarray(truth['R'], dtype=np.float64).reshape(3, 3)
    target_t = np.asarray(truth['t'], dtype=np.float64).reshape(3)
    if not np.isfinite(actual_R).all() or not np.isfinite(actual_t).all():
        return {'status': 'unknown-nonfinite-pose'}
    cosine = float((np.trace(actual_R.T@target_R)-1)/2)
    angle = math.degrees(math.acos(max(-1., min(1., cosine))))
    norm = float(np.linalg.norm(target_t)); actual_norm = float(np.linalg.norm(actual_t))
    direction = None; direction_cosine = None
    if norm > 1e-12 and actual_norm > 1e-12:
        cosine = float(actual_t@target_t/(norm*actual_norm)); direction_cosine = max(-1.,min(1.,cosine))
        direction = math.degrees(math.acos(max(-1., min(1., cosine))))
    return {'status': 'analytic-relative-camera-diagnostic', 'rotation_error_deg': angle,
            'oriented_translation_direction_error_deg': direction,
            'maximum_rotation_element_error':float(np.abs(actual_R-target_R).max()),
            'oriented_unit_translation_cosine':direction_cosine,
            'translation_direction_reason': 'unit-direction-only' if direction is not None else 'zero-analytic-or-recovered-translation-unobservable',
            'scale_fit': False, 'rotation_fit': False, 'metric_translation_error': None}


def alternatives(E, pairs, K, inlier_mask=None):
    """All4 decompositions. Counts use the FULL original input cohort as well as an explicit mask."""
    R1, R2, t = cv2.decomposeEssentialMat(np.asarray(E, dtype=np.float64).reshape(3, 3))
    a = np.asarray([p['a'] for p in pairs], dtype=np.float64)
    b = np.asarray([p['b'] for p in pairs], dtype=np.float64)
    mask = np.ones(len(pairs), dtype=bool) if inlier_mask is None else np.asarray(inlier_mask, dtype=bool).reshape(-1)
    if len(mask) != len(pairs): raise ValueError('full-cohort-mask-shape')
    P0 = K@np.column_stack((np.eye(3), np.zeros(3)))
    output = []
    for index, (R, v) in enumerate((R, t.reshape(3)*sign) for R in (R1, R2) for sign in (1, -1)):
        P1 = K@np.column_stack((R, v)); h = cv2.triangulatePoints(P0, P1, a.T, b.T)
        denominator = h[3]; valid_w = np.isfinite(h).all(axis=0) & (np.abs(denominator) > 1e-12)
        points = np.full((len(pairs), 3), np.nan)
        points[valid_w] = (h[:3, valid_w]/denominator[valid_w]).T
        current = (R@points.T).T+v
        finite = np.isfinite(points).all(axis=1) & np.isfinite(current).all(axis=1)
        positive = finite & (points[:, 2] > .01) & (current[:, 2] > .01)
        depth = np.linalg.norm(points, axis=1) <= 1000.
        qa = (K@points.T).T; qb = (K@current.T).T
        projectable = finite & (np.abs(qa[:, 2]) > 1e-12) & (np.abs(qb[:, 2]) > 1e-12)
        errors = np.full(len(pairs), np.inf)
        errors[projectable] = np.maximum(np.linalg.norm(qa[projectable, :2]/qa[projectable, 2:]-a[projectable], axis=1),
                                         np.linalg.norm(qb[projectable, :2]/qb[projectable, 2:]-b[projectable], axis=1))
        accepted = positive & depth & (errors <= 2.)
        values = errors[accepted]
        output.append({'index': index, 'R': R.reshape(-1).tolist(), 't': v.tolist(),
            'full_input_count': len(pairs), 'finite_triangulated': int(finite.sum()),
            'positive_depth_both_all_inputs': int(positive.sum()),
            'positive_depth_both_masked': int((positive & mask).sum()),
            'positive_depth_reprojection2px_depth1000_all_inputs': int(accepted.sum()),
            'positive_depth_reprojection2px_depth1000_masked': int((accepted & mask).sum()),
            'accepted_reprojection_px': {'count': len(values), 'median': float(np.median(values)) if len(values) else None,
                                         'maximum': float(values.max()) if len(values) else None},
            'unit_translation_gauge_not_metres': True})
    return output
