"""Conservative capture/reference continuation; relocalization stays unknown."""
import hashlib
import itertools
import math
import cv2
import numpy as np
from baseline import v1

CONFIG = {**v1.CONFIG, "protocol_id": "tum-causal-rgbd-capture-reference-v2",
          "max_reference_age_ns": 250_000_000, "max_capture_hashes": 65536,
          "max_clock_epochs": 16, "max_keyframes": 8, "keyframe_interval": 15,
          "orb_features": 600, "orb_ratio": .7, "relocalization_min_inliers": 40,
          "relocalization_min_ratio": .6, "relocalization_max_median_px": 1.5,
          "relocalization_min_hull_ratio": .1, "relocalization_min_cells": 6,
          "relocalization_min_eigen_ratio": .001, "consensus_translation_m": .15,
          "consensus_angle_degrees": 5., "automatic_relocalization": False}


def reference(gray, depth, rgb_time, depth_time, pose, origin):
    points = cv2.goodFeaturesToTrack(gray, maxCorners=CONFIG['max_corners'], qualityLevel=CONFIG['quality_level'],
        minDistance=CONFIG['min_distance'], blockSize=CONFIG['block_size'], useHarrisDetector=False)
    if points is None:
        return None
    mask, xyz = v1.depth_points(points, depth)
    if len(xyz) < CONFIG['min_correspondences']:
        return None
    return dict(gray=gray.copy(), points=points.reshape(-1, 2)[mask].astype(np.float32), xyz=xyz,
                rgb_time=rgb_time, depth_time=depth_time, pose=pose.copy(), origin=origin)


def optical_delta(prior, gray):
    settings = dict(winSize=(21, 21), maxLevel=3,
        criteria=(cv2.TERM_CRITERIA_EPS | cv2.TERM_CRITERIA_COUNT, 30, .01))
    try:
        current, status, error = cv2.calcOpticalFlowPyrLK(prior['gray'], gray, prior['points'], None, **settings)
        if current is None or status is None or error is None:
            raise ValueError('missing-flow')
        current = current.reshape(-1, 2)
        valid = status.ravel().astype(bool) & np.isfinite(current).all(axis=1) & np.isfinite(error.ravel()) & (error.ravel() <= 30)
        valid &= (current[:, 0] >= 1) & (current[:, 0] < 639) & (current[:, 1] >= 1) & (current[:, 1] < 479)
        indices = np.flatnonzero(valid)
        if len(indices) < 20:
            raise ValueError('few-flow')
        back, status, _ = cv2.calcOpticalFlowPyrLK(gray, prior['gray'], current[indices], None, **settings)
        if back is None or status is None:
            raise ValueError('missing-backflow')
        distance = np.linalg.norm(back.reshape(-1, 2) - prior['points'][indices], axis=1)
        indices = indices[status.ravel().astype(bool) & np.isfinite(distance) & (distance <= 1)]
        return v1.estimate_transform(prior['xyz'][indices], current[indices])
    except (ValueError, cv2.error, OverflowError):
        return None, {'reason': 'optical-flow-failed'}


class RGBDOdometryV2:
    def __init__(self, source_id):
        self.source_id = source_id
        self.context = None
        self.watermarks = {}
        self.depth_watermarks = {}
        self.seen_hashes = set()
        self.reference = None
        self.origin = None
        self.segment = 0
        self.keyframes = []
        self.depth_updates = 0
        self.orb = cv2.ORB_create(nfeatures=CONFIG['orb_features'])
        self.matcher = cv2.BFMatcher(cv2.NORM_HAMMING)
        cv2.setNumThreads(1); cv2.ocl.setUseOpenCL(False)

    def _add_keyframe(self, gray, depth, rgb_time, pose, depth_time=None):
        features, descriptors = self.orb.detectAndCompute(gray, None)
        if descriptors is None:
            return
        points = np.array([feature.pt for feature in features], dtype=np.float32)
        mask, xyz = v1.depth_points(points, depth)
        if len(xyz) < CONFIG['relocalization_min_inliers']:
            return
        self.keyframes.append(dict(descriptors=descriptors[mask].copy(), xyz=xyz.copy(),
            pose=pose.copy(), rgb_time=rgb_time, depth_time=depth_time))
        self.keyframes = self.keyframes[-CONFIG['max_keyframes']:]

    def _relocalization(self, gray):
        features, descriptors = self.orb.detectAndCompute(gray, None)
        if descriptors is None or len(descriptors) < 40:
            return {'relocalization_candidate': False, 'candidate_support_keyframes': 0}
        positions = np.array([feature.pt for feature in features])
        fits = []
        for key in self.keyframes:
            matches = self.matcher.knnMatch(key['descriptors'], descriptors, k=2)
            reverse = self.matcher.match(descriptors, key['descriptors'])
            reverse_best = {match.queryIdx: match.trainIdx for match in reverse}
            matches = [a for pair in matches if len(pair) == 2 for a, b in [pair]
                       if a.distance < .7 * b.distance and reverse_best.get(a.trainIdx) == a.queryIdx]
            if len(matches) < 40:
                continue
            objects = np.array([key['xyz'][match.queryIdx] for match in matches])
            pixels = np.array([positions[match.trainIdx] for match in matches])
            delta, info = v1.estimate_transform(objects, pixels)
            if delta is None or info.get('inliers', 0) < 40 or info['inlier_ratio'] < .6 or info['median_reprojection_px'] > 1.5:
                continue
            transformed = (delta[:3, :3] @ objects.T).T + delta[:3, 3]
            projected = (v1.K @ transformed.T).T
            residual = np.linalg.norm(projected[:, :2] / projected[:, 2:] - pixels, axis=1)
            inliers = (residual <= 2) & (transformed[:, 2] > 0)
            if inliers.sum() < 40:
                continue
            q = pixels[inliers]
            eigenvalues = np.linalg.eigvalsh(np.cov(objects[inliers].T))
            cells = set(map(tuple, np.clip((q / [160, 160]).astype(int), [0, 0], [3, 2])))
            hull = cv2.contourArea(cv2.convexHull(q.astype(np.float32))) / (640 * 480)
            if eigenvalues[-1] <= 0 or eigenvalues[0] / eigenvalues[-1] < .001 or len(cells) < 6 or hull < .1:
                continue
            fits.append((key['pose'] @ np.linalg.inv(delta), key))
        for a, b in itertools.combinations(fits, 2):
            translation = float(np.linalg.norm(a[0][:3, 3] - b[0][:3, 3]))
            angle = math.degrees(math.acos(float(np.clip((np.trace(a[0][:3, :3].T @ b[0][:3, :3]) - 1) / 2, -1, 1))))
            if translation <= .15 and angle <= 5:
                return dict(relocalization_candidate=True, candidate_support_keyframes=len(fits),
                            candidate_consensus_translation_m=translation, candidate_consensus_angle_degrees=angle,
                            candidate_keyframe_rgb_timestamps=[a[1]['rgb_time'], b[1]['rgb_time']],
                            candidate_keyframe_depth_timestamps=[a[1]['depth_time'], b[1]['depth_time']])
        return {'relocalization_candidate': False, 'candidate_support_keyframes': len(fits)}

    def accept(self, rgb_time, gray, depth_time, depth, frame_epoch='dataset-camera-epoch-1',
               clock_epoch='dataset-unix-epoch-1', capture_metadata=None):
        out = dict(state='unknown', reason='invalid-source', pose=None, segment=self.segment,
            rgb_source_clock=self.source_id + ':rgb-unix-seconds', rgb_timestamp=rgb_time,
            depth_source_clock=self.source_id + ':depth-unix-seconds', depth_timestamp=depth_time,
            depth_age_ns=None, origin_rgb_timestamp=self.origin, current_depth_timestamp=depth_time,
            current_depth_status='unknown', frame_epoch=frame_epoch, clock_epoch=clock_epoch,
            frame='source-epoch-origin-camera-optical-x-right-y-down-z-forward', metric_units='m',
            qualification='conditional-benchmark-only', uncertainty='unknown', physical_up=None,
            physical_floor=None, walking_heading=None, keyframes=len(self.keyframes),
            native_capture_identity=None, native_provider_build=None,
            capture_freshness='unqualified-decoded-pixels-only')
        try:
            timestamp = v1.timestamp_ns(rgb_time)
            if not all(isinstance(value, str) and value.strip() and len(value) <= 256 for value in (frame_epoch, clock_epoch)):
                raise ValueError('invalid-epoch')
        except ValueError:
            self.reference = None
            return out
        previous = self.watermarks.get(clock_epoch)
        if previous is not None and timestamp <= previous:
            self.reference = None
            return {**out, 'reason': 'nonincreasing-rgb-time'}
        if clock_epoch not in self.watermarks and len(self.watermarks) >= 16:
            self.reference = None
            return {**out, 'reason': 'clock-history-exhausted'}
        self.watermarks[clock_epoch] = timestamp
        if self.context != (clock_epoch, frame_epoch):
            self.context = (clock_epoch, frame_epoch)
            self.reference = None; self.origin = None; self.keyframes = []; self.seen_hashes.clear()
            self.depth_updates = 0; self.segment += 1
        if previous is not None and timestamp - previous > CONFIG['rgb_gap_limit_ns']:
            self.reference = None
        out.update(segment=self.segment, origin_rgb_timestamp=self.origin, keyframes=len(self.keyframes))
        if not isinstance(gray, np.ndarray) or gray.shape != (480, 640) or gray.dtype != np.uint8:
            self.reference = None
            return {**out, 'reason': 'invalid-image-contract'}
        digest = hashlib.sha256(gray.tobytes()).hexdigest()
        out['decoded_rgb_sha256'] = digest
        if digest in self.seen_hashes:
            if self.reference and timestamp - v1.timestamp_ns(self.reference['rgb_time']) > 250_000_000:
                self.reference = None
            return {**out, 'reason': 'repeated-pixels-unqualified-capture'}
        if len(self.seen_hashes) >= CONFIG['max_capture_hashes']:
            self.reference = None
            return {**out, 'reason': 'capture-history-exhausted'}
        self.seen_hashes.add(digest)
        valid_depth = None
        try:
            depth_clock = v1.timestamp_ns(depth_time)
            if depth_clock > timestamp or timestamp - depth_clock > 40_000_000:
                out['current_depth_status'] = 'future-or-stale'
            elif not isinstance(depth, np.ndarray) or depth.shape != gray.shape or depth.dtype != np.uint16:
                out['current_depth_status'] = 'invalid-image-contract'
            elif depth_clock < self.depth_watermarks.get(clock_epoch, -1):
                out['current_depth_status'] = 'nonincreasing-source-time'
            else:
                valid_depth = depth
                self.depth_watermarks[clock_epoch] = depth_clock
                out['current_depth_status'] = 'available'
        except ValueError:
            out['current_depth_status'] = 'missing-source-time'
        prior = self.reference
        if prior and timestamp - v1.timestamp_ns(prior['rgb_time']) > 250_000_000:
            self.reference = prior = None
        if prior is None:
            if self.origin is None and valid_depth is not None:
                made = reference(gray, valid_depth, rgb_time, depth_time, np.eye(4), rgb_time)
                if made:
                    self.reference, self.origin = made, rgb_time
                    self._add_keyframe(gray, valid_depth, rgb_time, np.eye(4), depth_time)
                    return {**out, 'state': 'initializing', 'reason': 'new-source-epoch-origin',
                            'origin_rgb_timestamp': rgb_time, 'keyframes': len(self.keyframes)}
            diagnostics = self._relocalization(gray) if self.origin is not None else {}
            return {**out, **diagnostics, 'reason': 'relocalization-candidate-unqualified' if diagnostics.get('relocalization_candidate') else 'no-valid-world-reference'}
        out.update(reference_rgb_timestamp=prior['rgb_time'], reference_depth_timestamp=prior['depth_time'],
                   reference_age_ns=timestamp - v1.timestamp_ns(prior['rgb_time']),
                   depth_timestamp=prior['depth_time'], depth_age_ns=timestamp - v1.timestamp_ns(prior['depth_time']))
        delta, info = optical_delta(prior, gray)
        if delta is None:
            self.reference = None
            return {**out, **info, 'state': 'lost', **self._relocalization(gray)}
        pose = prior['pose'] @ np.linalg.inv(delta)
        if valid_depth is not None:
            made = reference(gray, valid_depth, rgb_time, depth_time, pose, self.origin)
            if made:
                self.reference = made
                self.depth_updates += 1
                if self.depth_updates % 15 == 0:
                    self._add_keyframe(gray, valid_depth, rgb_time, pose, depth_time)
        return {**out, **info, 'state': 'tracking', 'pose': pose.copy(), 'keyframes': len(self.keyframes)}
