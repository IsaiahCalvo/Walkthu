"""Image-only estimator execution followed by a separate past-reference-only scorer."""
import argparse
from collections import Counter
import hashlib
import json
import math
from pathlib import Path
import platform
import subprocess
import time

import cv2
import numpy as np

from acquire import acquire, sha256, SOURCES
from odometry import CONFIG, RGBDOdometry, nearest_past, timestamp_ns

CONTROLS = ("unaltered", "zero-depth", "frozen-first-rgb", "duplicate-rgb-clock")


def stream_index(root, name, strict=True):
    rows = []
    previous = None
    for line in (root / name).read_text().splitlines():
        if not line.strip() or line.lstrip().startswith("#"):
            continue
        fields = line.split()
        if len(fields) != 2 and strict:
            raise ValueError("Invalid stream index row")
        raw, filename = fields[0] if fields else "", fields[1] if len(fields) == 2 else None
        try:
            clock = timestamp_ns(raw)
        except ValueError:
            if strict:
                raise
            clock = None
        if strict and previous is not None and clock <= previous:
            raise ValueError("Nonincreasing stream index")
        path = (root / filename).resolve() if filename else None
        if path is not None and root.resolve() not in path.parents:
            raise ValueError("Invalid indexed image path")
        rows.append((clock, raw, path))
        previous = clock
    return rows


def run_estimator(root, sequence, control):
    if control not in CONTROLS:
        raise ValueError("Unknown control")
    rgb = stream_index(root, "rgb.txt", strict=False)
    depth = stream_index(root, "depth.txt")
    depth_times = [row[0] for row in depth]
    candidate = RGBDOdometry(sequence)
    results, timings = [], []
    frozen = None
    for index, (clock, raw, image_path) in enumerate(rgb):
        gray = cv2.imread(str(image_path), cv2.IMREAD_GRAYSCALE) if image_path and image_path.is_file() else None
        if frozen is None and gray is not None:
            frozen = gray.copy()
        if control == "frozen-first-rgb":
            gray = frozen
        j = nearest_past(depth_times, clock, CONFIG["depth_max_age_ns"]) if clock is not None else None
        depth_raw, depth_image = (None, None) if j is None else (depth[j][1], cv2.imread(str(depth[j][2]), cv2.IMREAD_UNCHANGED) if depth[j][2].is_file() else None)
        if control == "zero-depth" and depth_image is not None:
            depth_image = np.zeros_like(depth_image)
        supplied_time = rgb[index - 1][1] if control == "duplicate-rgb-clock" and index == len(rgb) // 2 else raw
        started = time.perf_counter()
        output = candidate.accept(supplied_time, gray, depth_raw, depth_image)
        output["source_rgb_index"] = index
        output["indexed_rgb_timestamp"] = raw
        output["control"] = control
        timings.append((time.perf_counter() - started) * 1000)
        results.append(output)
    valid_rgb_clocks = [row[0] for row in rgb if row[0] is not None]
    return results, timings, {"rgb_frames": len(rgb), "depth_frames": len(depth),
        "malformed_rgb_timestamps": sum(row[0] is None for row in rgb),
        "rgb_duration_s": (valid_rgb_clocks[-1] - valid_rgb_clocks[0]) / 1e9 if valid_rgb_clocks else 0,
        "rgb_delta_ms": statistics([(b[0] - a[0]) / 1e6 for a, b in zip(rgb, rgb[1:]) if a[0] is not None and b[0] is not None])}


def ground_truth(path):
    """This function is called after estimation; no truth is passed to RGBDOdometry."""
    rows = []
    for line in path.read_text().splitlines():
        if not line.strip() or line.lstrip().startswith("#"):
            continue
        fields = line.split()
        if len(fields) != 8:
            raise ValueError("Invalid ground truth row")
        clock = timestamp_ns(fields[0])
        values = np.array([float(value) for value in fields[1:]], dtype=float)
        if not np.isfinite(values).all() or (rows and clock <= rows[-1][0]):
            raise ValueError("Invalid ground truth values/time")
        x, y, z, w = values[3:]
        norm = float(np.linalg.norm([x, y, z, w]))
        if abs(norm - 1) > .01:
            raise ValueError("Invalid ground truth quaternion")
        x, y, z, w = np.array([x, y, z, w]) / norm
        rotation = np.array([[1-2*(y*y+z*z), 2*(x*y-z*w), 2*(x*z+y*w)],
                             [2*(x*y+z*w), 1-2*(x*x+z*z), 2*(y*z-x*w)],
                             [2*(x*z-y*w), 2*(y*z+x*w), 1-2*(x*x+y*y)]])
        matrix = np.eye(4)
        matrix[:3, :3], matrix[:3, 3] = rotation, values[:3]
        rows.append((clock, matrix))
    return rows


def statistics(values):
    values = np.asarray(values, dtype=float)
    if not len(values):
        return {"count": 0, "rmse": None, "median": None, "p90": None, "max": None, "last": None}
    if not np.isfinite(values).all():
        raise ValueError("Nonfinite aggregate")
    return {"count": len(values), "rmse": float(np.sqrt(np.mean(values * values))),
            "median": float(np.median(values)), "p90": float(np.percentile(values, 90)),
            "max": float(np.max(values)), "last": float(values[-1])}


def score(results, truth):
    clocks = [row[0] for row in truth]
    errors, first_errors, rotations, steps = [], [], [], []
    unscorable = 0
    per_segment = {}
    previous = None
    for result in results:
        if result["state"] != "tracking":
            previous = None
            continue
        query = timestamp_ns(result["rgb_timestamp"])
        origin = timestamp_ns(result["origin_rgb_timestamp"])
        j = nearest_past(clocks, query, 20_000_000)
        a = nearest_past(clocks, origin, 20_000_000)
        if j is None or a is None:
            unscorable += 1
            previous = None
            continue
        estimate = truth[a][1] @ result["pose"]
        actual = truth[j][1]
        error = float(np.linalg.norm(estimate[:3, 3] - actual[:3, 3]))
        angle = math.degrees(math.acos(float(np.clip((np.trace(estimate[:3, :3].T @ actual[:3, :3]) - 1) / 2, -1, 1))))
        errors.append(error)
        rotations.append(angle)
        per_segment.setdefault(result["segment"], []).append(error)
        if result["segment"] == 1:
            first_errors.append(error)
        if previous and previous[0] == result["segment"]:
            steps.append(float(np.linalg.norm((estimate[:3, 3] - previous[1]) - (actual[:3, 3] - previous[2]))))
        previous = (result["segment"], estimate[:3, 3], actual[:3, 3])
    return {"matching": "nearest-past-only-20ms-no-future-interpolation",
            "alignment": "segment-origin-reference-only-no-fitted-scale-or-endpoint",
            "first_segment_translation_error_m": statistics(first_errors),
            "all_segments_separately_anchored_translation_error_m": statistics(errors),
            "all_segments_separately_anchored_rotation_error_degrees": statistics(rotations),
            "consecutive_same_segment_world_step_translation_error_m": statistics(steps),
            "unscorable_tracking_outputs": unscorable,
            "per_segment_translation_error_m": {str(key): statistics(value) for key, value in per_segment.items()}}


def summarize(results, timings):
    states = Counter(row["state"] for row in results)
    segment_counts = {}
    segment_times, tracking_times = {}, {}
    for row in results:
        segment_counts.setdefault(str(row["segment"]), Counter())[row["state"]] += 1
        try:
            clock = timestamp_ns(row.get("indexed_rgb_timestamp", row["rgb_timestamp"]))
        except ValueError:
            continue
        segment_times.setdefault(str(row["segment"]), []).append(clock)
        if row["state"] == "tracking":
            tracking_times.setdefault(str(row["segment"]), []).append(clock)
    digest = hashlib.sha256()
    for row in results:
        serialized = {key: value.tolist() if isinstance(value, np.ndarray) else value for key, value in row.items()}
        digest.update(json.dumps(serialized, sort_keys=True, separators=(",", ":"), allow_nan=False).encode())
        digest.update(b"\n")
    return {"queries": len(results), "states": dict(states), "reasons": dict(Counter(row["reason"] for row in results)),
            "tracking_availability": states["tracking"] / len(results) if results else None,
            "observed_segments": max((row["segment"] for row in results), default=0),
            "per_segment_query_states": {key: dict(value) for key, value in segment_counts.items()},
            "per_segment_query_span_s": {key: (max(value) - min(value)) / 1e9 for key, value in segment_times.items()},
            "per_segment_tracking_query_span_s": {key: (max(value) - min(value)) / 1e9 for key, value in tracking_times.items()},
            "continuity_break_queries": sum(row["state"] in ("unknown", "lost") or row["reason"] == "source-gap" for row in results),
            "tracking_to_nontracking_transitions": sum(a["state"] == "tracking" and b["state"] != "tracking" for a, b in zip(results, results[1:])),
            "reference_reinitializations": max(0, max((row["segment"] for row in results), default=0) - 1),
            "estimator_output_sha256": digest.hexdigest(), "processing_ms_excluding_decode": statistics(timings),
            "depth_age_ms": statistics([row["depth_age_ns"] / 1e6 for row in results if row["depth_age_ns"] is not None]),
            "tracking_inliers": statistics([row["inliers"] for row in results if row["state"] == "tracking"]),
            "tracking_median_reprojection_px": statistics([row["median_reprojection_px"] for row in results if row["state"] == "tracking"])}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--cache", required=True)
    parser.add_argument("--sequence", choices=tuple(SOURCES), required=True)
    parser.add_argument("--output", required=True)
    parser.add_argument("--controls", nargs="+", choices=CONTROLS, default=list(CONTROLS))
    args = parser.parse_args()
    here = Path(__file__).parent
    implementation_hashes = {name: sha256(here / name) for name in ("protocol.md", "odometry.py", "replay.py", "acquire.py", "requirements.txt")}
    metadata = acquire(args.cache, args.sequence)
    root = Path(args.cache) / f"{args.sequence}-extracted" / SOURCES[args.sequence]["directory"]
    outputs = {}
    for control in args.controls:
        started = time.perf_counter()
        results, timings, inputs = run_estimator(root, args.sequence, control)
        # Labels are read only after this run is complete; no reference enters the estimator.
        truth = ground_truth(root / "groundtruth.txt")
        outputs[control] = {"inputs": inputs, **summarize(results, timings), "score": score(results, truth),
                            "run_wall_s": time.perf_counter() - started}
        print(json.dumps({"sequence": args.sequence, "control": control, "states": outputs[control]["states"]}), flush=True)
    if any(sha256(here / name) != digest for name, digest in implementation_hashes.items()):
        raise RuntimeError("Source changed during replay; discard this run")
    result = {"schema_version": 1, "sequence": args.sequence, "configuration": CONFIG,
              "source_archive": {key: value for key, value in metadata.items() if key != "extraction"},
              "extraction": {key: value for key, value in metadata["extraction"].items() if key != "files"},
              "ground_truth_sha256": sha256(root / "groundtruth.txt"),
              "implementation_sha256": implementation_hashes,
              "code_revision": subprocess.check_output(["git", "rev-parse", "HEAD"], text=True).strip(),
              "runtime": {"python": platform.python_version(), "opencv": cv2.__version__, "numpy": np.__version__,
                          "opencv_threads": cv2.getNumThreads(), "opencl_enabled": cv2.ocl.useOpenCL()},
              "controls": outputs,
              "evidence_limits": ["Camera-relative 3D metric estimate; no physical up/floor/walking heading or page registration",
                                  "Kinect benchmark depth and author-recommended calibration approximation; no phone qualification",
                                  "Ground truth used only for independent origin anchoring/scoring; no fitted later alignment",
                                  "Unknown/lost queries retained in availability; segments never imply global recovery",
                                  "Frozen-image/zero-depth/clock controls are synthetic alterations, not a real false-positive rate"]}
    output = Path(args.output)
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(result, indent=2, allow_nan=False) + "\n")


if __name__ == "__main__":
    main()
