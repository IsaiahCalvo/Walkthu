"""Causal RGB-only baseline; translation units deliberately have no metric meaning."""
from __future__ import annotations

from dataclasses import dataclass
from decimal import Decimal, InvalidOperation
import math
import cv2
import numpy as np

MAX_FEATURES = 800
MIN_INITIAL = 30
MIN_TRACKING = 20
MAX_GAP_S = Decimal('0.1')


@dataclass(frozen=True)
class Calibration:
    identity: str
    matrix: np.ndarray
    distortion: np.ndarray


def camera_pose(rotation: np.ndarray, translation: np.ndarray) -> np.ndarray:
    """World-from-camera; image x right, y down, z forward; right handed."""
    pose = np.eye(4)
    pose[:3, :3] = rotation.T
    pose[:3, 3] = -rotation.T @ translation.reshape(3)
    return pose


def project(points, rotation, translation, matrix):
    cam = (rotation @ np.asarray(points).T).T + np.asarray(translation).reshape(3)
    image = (matrix @ cam.T).T
    with np.errstate(divide='ignore', invalid='ignore'):
        image = image[:, :2] / image[:, 2:]
    return image, cam[:, 2]


def triangulate(uv0, uv1, rotation0, translation0, rotation1, translation1, matrix):
    """Only current/past views, fixed geometry gates, returns rows plus validity."""
    count = len(uv0)
    if not count:
        return np.empty((0, 3)), np.zeros(0, dtype=bool)
    p0 = matrix @ np.column_stack((rotation0, np.asarray(translation0).reshape(3)))
    p1 = matrix @ np.column_stack((rotation1, np.asarray(translation1).reshape(3)))
    homogeneous = cv2.triangulatePoints(p0, p1, np.asarray(uv0, dtype=np.float64).T,
                                       np.asarray(uv1, dtype=np.float64).T).T
    with np.errstate(divide='ignore', invalid='ignore'):
        points = homogeneous[:, :3] / homogeneous[:, 3:]
    a, z0 = project(points, rotation0, translation0, matrix)
    b, z1 = project(points, rotation1, translation1, matrix)
    center0 = -rotation0.T @ np.asarray(translation0).reshape(3)
    center1 = -rotation1.T @ np.asarray(translation1).reshape(3)
    ray0, ray1 = points - center0, points - center1
    with np.errstate(divide='ignore', invalid='ignore'):
        cosine = np.sum(ray0 * ray1, axis=1) / (np.linalg.norm(ray0, axis=1) * np.linalg.norm(ray1, axis=1))
        parallax = np.degrees(np.arccos(np.clip(cosine, -1, 1)))
    valid = (np.all(np.isfinite(points), axis=1) & np.isfinite(parallax)
             & (z0 >= .05) & (z0 <= 100) & (z1 >= .05) & (z1 <= 100)
             & (np.linalg.norm(a - uv0, axis=1) <= 2)
             & (np.linalg.norm(b - uv1, axis=1) <= 2) & (parallax >= 1))
    return points, valid


class MonocularOdometry:
    def __init__(self, calibration: Calibration):
        matrix = np.array(calibration.matrix, dtype=float, copy=True)
        distortion = np.array(calibration.distortion, dtype=float, copy=True)
        if (not calibration.identity or matrix.shape != (3, 3)
                or distortion.shape != (5,) or not np.all(np.isfinite(matrix))
                or not np.all(np.isfinite(distortion)) or abs(np.linalg.det(matrix)) < 1e-12):
            raise ValueError('invalid calibration')
        matrix.flags.writeable = False
        distortion.flags.writeable = False
        self.calibration = Calibration(calibration.identity, matrix, distortion)
        self.segment = -1
        self.last_clock = None
        self.identity = None
        self.clock_identity = None
        self.gray = None
        self.frame_number = 0
        self.next_feature = 0
        self.initialized = False
        self.rotation = np.eye(3)
        self.translation = np.zeros(3)
        self._empty()

    def _empty(self):
        self.points = np.empty((0, 2), np.float32)
        self.landmarks = np.empty((0, 3))
        self.anchor_points = np.empty((0, 2), np.float32)
        self.anchor_rotations = np.empty((0, 3, 3))
        self.anchor_translations = np.empty((0, 3))
        self.feature_ids = np.empty(0, np.int64)

    def _select(self, selection):
        for name in ('points', 'landmarks', 'anchor_points', 'anchor_rotations',
                     'anchor_translations', 'feature_ids'):
            setattr(self, name, getattr(self, name)[selection].copy())

    def _detect(self, gray):
        available = MAX_FEATURES - len(self.points)
        if available <= 0:
            return
        mask = np.full(gray.shape, 255, np.uint8)
        for point in self.points:
            cv2.circle(mask, tuple(np.rint(point).astype(int)), 8, 0, -1)
        new = cv2.goodFeaturesToTrack(gray, available, .01, 8, mask=mask, blockSize=7)
        if new is None:
            return
        new = new.reshape(-1, 2)
        count = len(new)
        self.points = np.concatenate((self.points, new))
        self.landmarks = np.concatenate((self.landmarks, np.full((count, 3), np.nan)))
        self.anchor_points = np.concatenate((self.anchor_points, new))
        self.anchor_rotations = np.concatenate((self.anchor_rotations, np.repeat(self.rotation[None], count, axis=0)))
        self.anchor_translations = np.concatenate((self.anchor_translations, np.repeat(self.translation[None], count, axis=0)))
        self.feature_ids = np.concatenate((self.feature_ids, np.arange(self.next_feature, self.next_feature + count)))
        self.next_feature += count

    def _seed(self, gray):
        self.segment += 1
        self.initialized = False
        self.rotation = np.eye(3)
        self.translation = np.zeros(3)
        self._empty()
        self._detect(gray)
        self.gray = gray.copy()

    def _result(self, state, reason, raw_clock, frame_id, *, source_epoch, source_frame, clock_domain, clock_semantics, **quality):
        return dict(state=state, reason=reason, segment=self.segment,
                    frame_id=frame_id, raw_clock=raw_clock, clock_domain=clock_domain,
                    clock_semantics=clock_semantics, acquisition_error_s=None,
                    frame='camera-optical-right-down-forward', scale='unknown-arbitrary-unit',
                    source_epoch=source_epoch, source_frame=source_frame,
                    calibration_identity=self.calibration.identity, native_build=None,
                    metric_position=None, walking_heading=None,
                    pose=camera_pose(self.rotation, self.translation).copy() if state == 'tracking' else None,
                    features=len(self.points), landmarks=int(np.isfinite(self.landmarks[:, 0]).sum()),
                    **quality)

    def _flow(self, gray):
        if not len(self.points):
            return np.zeros(0, dtype=bool)
        criteria = (cv2.TERM_CRITERIA_EPS | cv2.TERM_CRITERIA_COUNT, 30, .01)
        current, ok0, _ = cv2.calcOpticalFlowPyrLK(self.gray, gray, self.points, None,
                                                winSize=(21, 21), maxLevel=3, criteria=criteria)
        if current is None:
            return np.zeros(len(self.points), dtype=bool)
        previous, ok1, _ = cv2.calcOpticalFlowPyrLK(gray, self.gray, current, None,
                                                 winSize=(21, 21), maxLevel=3, criteria=criteria)
        if previous is None:
            return np.zeros(len(self.points), dtype=bool)
        h, w = gray.shape
        good = (ok0.ravel().astype(bool) & ok1.ravel().astype(bool)
                & np.all(np.isfinite(current), axis=1) & np.all(np.isfinite(previous), axis=1)
                & (np.linalg.norm(previous - self.points, axis=1) <= 1)
                & (current[:, 0] >= 0) & (current[:, 0] < w)
                & (current[:, 1] >= 0) & (current[:, 1] < h))
        self.points = current
        return good

    def _initialize(self):
        if len(self.points) < MIN_INITIAL:
            return False, 'too-few-initial-tracks'
        essential, mask = cv2.findEssentialMat(self.anchor_points, self.points,
                                              self.calibration.matrix, method=cv2.RANSAC,
                                              prob=.999, threshold=1.)
        if essential is None or essential.shape != (3, 3) or mask is None:
            return False, 'essential-unavailable'
        _, rotation, translation, pose_mask, _ = cv2.recoverPose(
            essential, self.anchor_points, self.points, self.calibration.matrix,
            distanceThresh=100., mask=mask.copy())
        world, valid = triangulate(self.anchor_points, self.points, np.eye(3), np.zeros(3),
                                   rotation, translation, self.calibration.matrix)
        valid &= pose_mask.ravel().astype(bool)
        if valid.sum() < MIN_INITIAL or valid.mean() < .5:
            return False, 'initial-parallax-or-inliers-insufficient'
        self._select(valid)
        self.landmarks = world[valid].copy()
        self.rotation, self.translation = rotation, translation.reshape(3)
        self.initialized = True
        return True, 'essential-initialized'

    def _track_pose(self):
        mapped = np.isfinite(self.landmarks[:, 0])
        if mapped.sum() < MIN_TRACKING:
            return False, 'too-few-mapped-tracks', 0
        object_points, image_points = self.landmarks[mapped], self.points[mapped]
        ok, rvec, tvec, inliers = cv2.solvePnPRansac(
            object_points, image_points, self.calibration.matrix, None,
            iterationsCount=200, reprojectionError=2., confidence=.999,
            flags=cv2.SOLVEPNP_EPNP)
        count = 0 if inliers is None else len(inliers)
        if not ok or count < MIN_TRACKING or count / len(object_points) < .5:
            return False, 'pnp-inliers-insufficient', count
        chosen = inliers.ravel()
        ok, rvec, tvec = cv2.solvePnP(object_points[chosen], image_points[chosen],
                                    self.calibration.matrix, None, rvec, tvec, True,
                                    flags=cv2.SOLVEPNP_ITERATIVE)
        if not ok or not np.all(np.isfinite(rvec)) or not np.all(np.isfinite(tvec)):
            return False, 'pnp-refinement-failed', count
        rotation, _ = cv2.Rodrigues(rvec)
        projected, depth = project(object_points, rotation, tvec, self.calibration.matrix)
        keep_map = np.zeros(len(object_points), dtype=bool)
        keep_map[chosen] = True
        keep_map &= (np.all(np.isfinite(projected), axis=1) & (depth > 0)
                     & (np.linalg.norm(projected - image_points, axis=1) <= 2))
        if keep_map.sum() < MIN_TRACKING:
            return False, 'refined-inliers-insufficient', int(keep_map.sum())
        keep = np.ones(len(self.points), dtype=bool)
        keep[np.flatnonzero(mapped)] = keep_map
        self._select(keep)
        self.rotation, self.translation = rotation, tvec.reshape(3)
        return True, 'pnp-tracked', int(keep_map.sum())

    def _extend_map(self):
        center = -self.rotation.T @ self.translation
        for index in np.flatnonzero(~np.isfinite(self.landmarks[:, 0])):
            anchor_r, anchor_t = self.anchor_rotations[index], self.anchor_translations[index]
            anchor_center = -anchor_r.T @ anchor_t
            if np.linalg.norm(center - anchor_center) < .2:
                continue
            world, valid = triangulate(self.anchor_points[index:index+1], self.points[index:index+1],
                                       anchor_r, anchor_t, self.rotation, self.translation,
                                       self.calibration.matrix)
            if valid[0]:
                self.landmarks[index] = world[0]

    def accept(self, raw_clock: str, gray: np.ndarray | None, *, frame_id: str, epoch='unknown', frame='unknown', clock_domain='unknown', clock_semantics='unknown'):
        def result(state, reason, **quality):
            return self._result(state, reason, raw_clock if isinstance(raw_clock, str) else None,
                                frame_id, source_epoch=epoch, source_frame=frame,
                                clock_domain=clock_domain, clock_semantics=clock_semantics, **quality)
        if not isinstance(raw_clock, str):
            return result('unknown', 'invalid-clock-type')
        try:
            clock = Decimal(raw_clock)
        except InvalidOperation:
            return result('unknown', 'invalid-clock')
        if not clock.is_finite():
            return result('unknown', 'invalid-clock')
        if (gray is None or not isinstance(gray, np.ndarray) or gray.dtype != np.uint8
                or gray.ndim != 2 or min(gray.shape) < 32):
            return result('unknown', 'invalid-image')
        identity = (epoch, frame, self.calibration.identity, gray.shape, clock_domain, clock_semantics)
        clock_identity = (epoch, clock_domain, clock_semantics)
        # Geometry changes reset the map, but cannot rebase the same clock.
        if self.clock_identity == clock_identity and self.last_clock is not None and clock <= self.last_clock:
            return result('unknown', 'nonincreasing-clock')
        reset = ('first-frame' if self.gray is None else
                 'source-identity-change' if self.identity != identity else
                 'source-gap' if clock - self.last_clock > MAX_GAP_S else None)
        self.identity, self.clock_identity, self.last_clock = identity, clock_identity, clock
        self.frame_number += 1
        if reset:
            self._seed(gray)
            return result('initializing', reset)
        try:
            self._select(self._flow(gray))
            if not self.initialized:
                ok, reason = self._initialize()
                if not ok:
                    if len(self.points) < MIN_INITIAL:
                        self._seed(gray)
                    self.gray = gray.copy()
                    return result('initializing', reason)
                self._detect(gray)
                self.gray = gray.copy()
                return result('tracking', reason)
            ok, reason, inliers = self._track_pose()
            if not ok:
                self._seed(gray)
                return result('lost', reason, pnp_inliers=inliers)
            self._extend_map()
            self._detect(gray)
            self.gray = gray.copy()
            return result('tracking', reason, pnp_inliers=inliers)
        except (cv2.error, FloatingPointError, np.linalg.LinAlgError):
            self._seed(gray)
            return result('lost', 'geometry-exception')
