"""Original causal KLT/depth/PnP composition. No trajectory labels enter this module."""
from decimal import Decimal, InvalidOperation
import bisect
import math

import cv2
import numpy as np

CONFIG = dict(protocol_id="tum-causal-rgbd-pnp-v1", fx=525.0, fy=525.0, cx=319.5, cy=239.5,
              width=640, height=480, depth_factor=5000.0, depth_min_m=.3, depth_max_m=5.,
              depth_patch_radius=1, depth_patch_min_valid=3, depth_patch_max_spread_m=.05,
              depth_max_age_ns=40_000_000, rgb_gap_limit_ns=100_000_000,
              max_corners=800, quality_level=.01, min_distance=8, block_size=7,
              klt_window=21, klt_levels=3, klt_iterations=30, klt_epsilon=.01,
              max_photometric_error=30., max_forward_backward_error_px=1.,
              min_correspondences=20, ransac_iterations=200, ransac_reprojection_px=2.,
              ransac_confidence=.999, min_inlier_ratio=.5, max_median_reprojection_px=2.5,
              max_translation_m=.5, max_rotation_degrees=30.)
K = np.array([[CONFIG["fx"], 0, CONFIG["cx"]], [0, CONFIG["fy"], CONFIG["cy"]], [0, 0, 1]], dtype=np.float64)


def timestamp_ns(raw):
    if not isinstance(raw, str) or not raw.strip():
        raise ValueError("Invalid source timestamp")
    try:
        value = Decimal(raw) * 1_000_000_000
        if not value.is_finite() or value < 0 or value != value.to_integral_value():
            raise ValueError("Timestamp is not finite integer nanoseconds")
        return int(value)
    except InvalidOperation as error:
        raise ValueError("Invalid source timestamp") from error


def nearest_past(times, query, max_age_ns):
    index = bisect.bisect_right(times, query) - 1
    return index if index >= 0 and query - times[index] <= max_age_ns else None


def depth_points(points, depth):
    """Median depth in a conservative local patch; no invalid/future-depth filling."""
    p = np.asarray(points, dtype=np.float64).reshape(-1, 2)
    if not len(p):
        return np.zeros(0, dtype=bool), np.empty((0, 3), dtype=np.float64)
    pixels = np.rint(p).astype(np.int64)
    inside = (pixels[:, 0] >= 1) & (pixels[:, 0] < depth.shape[1] - 1) & (pixels[:, 1] >= 1) & (pixels[:, 1] < depth.shape[0] - 1)
    safe = np.clip(pixels, [1, 1], [depth.shape[1] - 2, depth.shape[0] - 2])
    offsets = np.array([(x, y) for y in (-1, 0, 1) for x in (-1, 0, 1)])
    xy = safe[:, None, :] + offsets[None, :, :]
    raw_samples = depth[xy[:, :, 1], xy[:, :, 0]].astype(np.float64)
    samples = raw_samples / CONFIG["depth_factor"]
    valid = (samples >= CONFIG["depth_min_m"]) & (samples <= CONFIG["depth_max_m"]) & np.isfinite(samples)
    count = valid.sum(axis=1)
    ordered = np.sort(np.where(valid, samples, np.inf), axis=1)
    indices = np.arange(len(p))
    z = (ordered[indices, np.maximum(0, (count - 1) // 2)] + ordered[indices, count // 2]) / 2
    maximum = np.max(np.where(valid, raw_samples, -np.inf), axis=1)
    minimum = np.min(np.where(valid, raw_samples, np.inf), axis=1)
    # Integer PNG units preserve the exact inclusive .05m boundary at different depths.
    usable = inside & (count >= CONFIG["depth_patch_min_valid"]) & (maximum - minimum <= CONFIG["depth_patch_max_spread_m"] * CONFIG["depth_factor"]) & np.isfinite(z)
    q, distance = p[usable], z[usable]
    xyz = np.column_stack(((q[:, 0] - CONFIG["cx"]) * distance / CONFIG["fx"],
                           (q[:, 1] - CONFIG["cy"]) * distance / CONFIG["fy"], distance))
    return usable, xyz


def estimate_transform(object_points, image_points):
    """Previous optical coordinates -> current optical coordinates (metres)."""
    objects = np.asarray(object_points, dtype=np.float64).reshape(-1, 3)
    images = np.asarray(image_points, dtype=np.float64).reshape(-1, 2)
    if len(objects) != len(images) or len(objects) < CONFIG["min_correspondences"] or not np.isfinite(objects).all() or not np.isfinite(images).all():
        return None, {"reason": "insufficient-correspondences", "correspondences": len(objects)}
    cv2.setRNGSeed(0)
    try:
        success, rotation, translation, inliers = cv2.solvePnPRansac(
            objects, images, K, None, iterationsCount=CONFIG["ransac_iterations"],
            reprojectionError=CONFIG["ransac_reprojection_px"], confidence=CONFIG["ransac_confidence"],
            flags=cv2.SOLVEPNP_ITERATIVE)
        selected = np.array([], dtype=int) if inliers is None else inliers.ravel()
        info = {"reason": "insufficient-inliers", "correspondences": len(objects), "inliers": len(selected),
                "inlier_ratio": len(selected) / len(objects)}
        if not success or len(selected) < CONFIG["min_correspondences"] or info["inlier_ratio"] < CONFIG["min_inlier_ratio"]:
            return None, info
        rotation, translation = cv2.solvePnPRefineLM(objects[selected], images[selected], K, None, rotation, translation)
        matrix, _ = cv2.Rodrigues(rotation)
        projected, _ = cv2.projectPoints(objects[selected], rotation, translation, K, None)
        residual = np.linalg.norm(projected.reshape(-1, 2) - images[selected], axis=1)
        transformed = (matrix @ objects[selected].T).T + translation.ravel()
        distance = float(np.linalg.norm(translation))
        angle = math.degrees(math.acos(float(np.clip((np.trace(matrix) - 1) / 2, -1, 1))))
        median = float(np.median(residual))
        info.update(median_reprojection_px=median, translation_m=distance, rotation_degrees=angle)
        if (not np.isfinite(matrix).all() or not np.isfinite(translation).all() or
                not all(math.isfinite(v) for v in (distance, angle, median)) or
                abs(float(np.linalg.det(matrix)) - 1) > 1e-6 or not (transformed[:, 2] > 0).all() or
                median > CONFIG["max_median_reprojection_px"] or distance > CONFIG["max_translation_m"] or
                angle > CONFIG["max_rotation_degrees"]):
            return None, {**info, "reason": "motion-or-reprojection-gate"}
        transform = np.eye(4)
        transform[:3, :3] = matrix
        transform[:3, 3] = translation.ravel()
        return transform, {**info, "reason": "pnp-inliers"}
    except cv2.error:
        return None, {"reason": "pnp-failed", "correspondences": len(objects)}


class RGBDOdometry:
    def __init__(self, source_id):
        self.source_id = source_id
        self.last_time = None
        self.reference = None
        self.segment = 0
        cv2.setNumThreads(1)
        cv2.ocl.setUseOpenCL(False)

    def _initialize(self, gray, depth, rgb_time, depth_time):
        points = cv2.goodFeaturesToTrack(gray, maxCorners=CONFIG["max_corners"], qualityLevel=CONFIG["quality_level"],
                                       minDistance=CONFIG["min_distance"], blockSize=CONFIG["block_size"], useHarrisDetector=False)
        if points is None:
            self.reference = None
            return False
        usable, xyz = depth_points(points, depth)
        points = points.reshape(-1, 2)[usable].astype(np.float32)
        if len(points) < CONFIG["min_correspondences"]:
            self.reference = None
            return False
        self.segment += 1
        self.reference = {"gray": gray.copy(), "points": points, "xyz": xyz,
                          "pose": np.eye(4), "origin": rgb_time, "rgb_time": rgb_time, "depth_time": depth_time}
        return True

    def accept(self, rgb_time, gray, depth_time, depth):
        result = {"state": "unknown", "reason": "invalid-source", "pose": None, "segment": self.segment,
                  "rgb_source_clock": self.source_id + ":rgb-unix-seconds", "rgb_timestamp": rgb_time,
                  "depth_source_clock": self.source_id + ":depth-unix-seconds", "depth_timestamp": depth_time,
                  "depth_age_ns": None, "origin_rgb_timestamp": None,
                  "frame": "segment-origin-camera-optical-x-right-y-down-z-forward", "metric_units": "m",
                  "qualification": "conditional-benchmark-only", "physical_up": None, "physical_floor": None, "walking_heading": None}
        try:
            time = timestamp_ns(rgb_time)
        except ValueError:
            self.reference = None
            return result
        if self.last_time is not None and time <= self.last_time:
            self.reference = None
            return {**result, "reason": "nonincreasing-rgb-time"}
        gap = self.last_time is not None and time - self.last_time > CONFIG["rgb_gap_limit_ns"]
        self.last_time = time
        try:
            depth_clock = timestamp_ns(depth_time)
        except ValueError:
            self.reference = None
            return result
        result["depth_age_ns"] = time - depth_clock
        if depth_clock > time or time - depth_clock > CONFIG["depth_max_age_ns"]:
            self.reference = None
            return {**result, "reason": "missing-past-depth"}
        if (not isinstance(gray, np.ndarray) or gray.shape != (CONFIG["height"], CONFIG["width"]) or gray.dtype != np.uint8 or
                not isinstance(depth, np.ndarray) or depth.shape != gray.shape or depth.dtype != np.uint16):
            self.reference = None
            return {**result, "reason": "invalid-image-contract"}
        if gap:
            self.reference = None
        prior = self.reference
        if prior is None:
            initialized = self._initialize(gray, depth, rgb_time, depth_time)
            return {**result, "state": "initializing" if initialized else "unknown", "segment": self.segment,
                    "reason": "source-gap" if gap else "new-reference" if initialized else "insufficient-depth-features",
                    "origin_rgb_timestamp": rgb_time if initialized else None}
        parameters = dict(winSize=(CONFIG["klt_window"],) * 2, maxLevel=CONFIG["klt_levels"],
                          criteria=(cv2.TERM_CRITERIA_EPS | cv2.TERM_CRITERIA_COUNT,
                                    CONFIG["klt_iterations"], CONFIG["klt_epsilon"]))
        try:
            current, status, error = cv2.calcOpticalFlowPyrLK(prior["gray"], gray, prior["points"], None, **parameters)
            if current is None or status is None or error is None:
                raise ValueError("Missing optical flow")
            current = current.reshape(-1, 2)
            usable = status.ravel().astype(bool) & np.isfinite(current).all(axis=1) & np.isfinite(error.ravel()) & (error.ravel() <= CONFIG["max_photometric_error"])
            usable &= (current[:, 0] >= 1) & (current[:, 0] < CONFIG["width"] - 1) & (current[:, 1] >= 1) & (current[:, 1] < CONFIG["height"] - 1)
            indices = np.flatnonzero(usable)
            if len(indices) < CONFIG["min_correspondences"]:
                raise ValueError("Insufficient optical flow")
            back, back_status, _ = cv2.calcOpticalFlowPyrLK(gray, prior["gray"], current[indices], None, **parameters)
            if back is None or back_status is None:
                raise ValueError("Missing backward optical flow")
            fb = np.linalg.norm(back.reshape(-1, 2) - prior["points"][indices], axis=1)
            accepted = back_status.ravel().astype(bool) & np.isfinite(fb) & (fb <= CONFIG["max_forward_backward_error_px"])
            indices = indices[accepted]
            delta, info = estimate_transform(prior["xyz"][indices], current[indices])
        except (cv2.error, ValueError, OverflowError):
            delta, info = None, {"reason": "optical-flow-failed"}
        if delta is None:
            self.reference = None
            self._initialize(gray, depth, rgb_time, depth_time)
            return {**result, **info, "state": "lost", "segment": self.segment}
        pose = prior["pose"] @ np.linalg.inv(delta)
        origin = prior["origin"]
        old_segment = self.segment
        self.reference = None
        initialized = self._initialize(gray, depth, rgb_time, depth_time)
        if initialized:
            self.segment = old_segment
            self.reference["pose"] = pose
            self.reference["origin"] = origin
        return {**result, **info, "state": "tracking", "pose": pose.copy(), "segment": old_segment,
                "origin_rgb_timestamp": origin}
