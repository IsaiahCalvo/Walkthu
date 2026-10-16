"""MIT. Independent fixed first-candidate rigid scoring; never estimator input."""
import bisect
import csv
import hashlib
import json
import math
from pathlib import Path

BRACKET_NS = 20_000_000
EXPECTED_REFERENCE_SHA = "24c577e2dcddcd54a4b5d9d988277d00b3b1b64785033bce93775da75eb95fa5"
EXPECTED_CANDIDATE_SHA = "033c196bf1c035f4d00438b1cca643b84033796f587485733b4539fb5e1d952a"
MODULE_SHA = "922423750adee6b97331ce0b2d20914435a33ccd12cd0d63d0a36c34b001755f"


def sha(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def ns(value):
    if type(value) is not str or not value.isascii() or not value.isdecimal() or len(value) > 19 or str(int(value)) != value or not 0 <= int(value) <= 2**63 - 1:
        raise ValueError("canonical nonnegative int64 ns required")
    return int(value)


def vector(value, size):
    if type(value) is not list or len(value) != size or any(type(v) not in (int, float) or not math.isfinite(v) for v in value):
        raise ValueError("finite vector required")
    return tuple(float(v) for v in value)


def norm(value):
    return math.hypot(*value)


def quaternion(value):
    q = vector(value, 4)
    length = norm(q)
    if abs(length - 1) > 0.001:
        raise ValueError("unit WXYZ quaternion required")
    return tuple(v / length for v in q)


def multiply(a, b):
    w, x, y, z = a
    v, i, j, k = b
    return (w*v-x*i-y*j-z*k, w*i+x*v+y*k-z*j,
            w*j-x*k+y*v+z*i, w*k+x*j-y*i+z*v)


def conjugate(q):
    return (q[0], -q[1], -q[2], -q[3])


def rotate(q, point):
    return multiply(multiply(q, (0, *point)), conjugate(q))[1:]


def interpolate_q(a, b, ratio):
    dot = sum(x*y for x, y in zip(a, b))
    if dot < 0:
        b = tuple(-v for v in b)
        dot = -dot
    dot = min(1.0, max(-1.0, dot))
    if dot > 0.9995:
        q = tuple((1-ratio)*x+ratio*y for x, y in zip(a, b))
        length = norm(q)
        return tuple(v/length for v in q)
    angle = math.acos(dot)
    return tuple((math.sin((1-ratio)*angle)*x+math.sin(ratio*angle)*y)/math.sin(angle) for x, y in zip(a, b))


def reference_at(truth, times, target):
    index = bisect.bisect_left(times, target)
    if index < len(times) and times[index] == target:
        return truth[index], (0, 0)
    if index == 0 or index == len(times):
        return None
    before, after = truth[index-1], truth[index]
    left, right = target-before["t_ns"], after["t_ns"]-target
    if left < 0 or right < 0 or left+right > BRACKET_NS:
        return None
    # Only bounded ns differences become floating point; never absolute clocks.
    ratio = left/(left+right)
    return {"t_ns": target,
            "position": tuple((1-ratio)*a+ratio*b for a, b in zip(before["position"], after["position"])),
            "quaternion": interpolate_q(before["quaternion"], after["quaternion"], ratio)}, (left, right)


def statistics(values):
    if not values:
        return {"count": 0, "mean": None, "rmse": None, "median": None, "p95_nearest_rank": None, "max": None}
    ordered = sorted(values)
    n = len(values)
    return {"count": n, "mean": math.fsum(values)/n,
            "rmse": math.sqrt(math.fsum(v*v for v in values)/n),
            "median": (ordered[(n-1)//2]+ordered[n//2])/2,
            "p95_nearest_rank": ordered[math.ceil(0.95*n)-1], "max": max(values)}


def assess(estimates, truth):
    if any(b["t_ns"] <= a["t_ns"] for a, b in zip(estimates, estimates[1:])):
        raise ValueError("candidate targets must strictly increase")
    if any(b["t_ns"] <= a["t_ns"] for a, b in zip(truth, truth[1:])):
        raise ValueError("reference targets must strictly increase")
    times = [r["t_ns"] for r in truth]
    references = [reference_at(truth, times, r["t_ns"]) for r in estimates]
    first = references[0] if references else None
    q_align = translation = None
    if first is not None:
        # The sole alignment uses exactly the first candidate and its reference.
        q_align = multiply(first[0]["quaternion"], conjugate(estimates[0]["quaternion"]))
        origin = rotate(q_align, estimates[0]["position"])
        translation = tuple(a-b for a, b in zip(first[0]["position"], origin))
    errors, after_anchor, steps, brackets = [], [], [], []
    previous = None
    reference_path = estimate_path = 0.0
    matched = 0
    endpoint = reference_displacement = estimate_displacement = None
    for index, (row, actual) in enumerate(zip(estimates, references)):
        if actual is None or q_align is None:
            previous = None
            continue
        matched += 1
        moved = rotate(q_align, row["position"])
        estimate = tuple(a+b for a, b in zip(moved, translation))
        target = actual[0]["position"]
        error = norm(tuple(a-b for a, b in zip(estimate, target)))
        errors.append(error)
        if index > 0:
            after_anchor.append(error)
        brackets.append(sum(actual[1])/1e6)
        if previous is not None:
            ep = tuple(a-b for a, b in zip(estimate, previous[0]))
            gp = tuple(a-b for a, b in zip(target, previous[1]))
            estimate_path += norm(ep)
            reference_path += norm(gp)
            steps.append(norm(tuple(a-b for a, b in zip(ep, gp))))
        previous = estimate, target
        if index == len(estimates)-1:
            endpoint = error
            reference_displacement = norm(tuple(a-b for a, b in zip(target, first[0]["position"])))
            initial_estimate = first[0]["position"]
            estimate_displacement = norm(tuple(a-b for a, b in zip(estimate, initial_estimate)))
    complete = matched == len(estimates) and bool(estimates)
    return {
        "candidate_queries": len(estimates), "reference_bracket_available": sum(r is not None for r in references),
        "first_candidate_anchor_available": first is not None, "scored_queries": matched,
        "unscorable_queries": len(estimates)-matched, "complete_reference_coverage": complete,
        "source_span_s": (estimates[-1]["t_ns"]-estimates[0]["t_ns"])/1e9 if estimates else None,
        "translation_error_m_including_forced_anchor": statistics(errors),
        "translation_error_m_excluding_forced_anchor": statistics(after_anchor),
        "consecutive_translation_step_error_m": statistics(steps),
        "reference_bracket_width_ms": statistics(brackets),
        "consecutive_reference_path_m": reference_path if steps else None,
        "consecutive_aligned_estimate_path_m": estimate_path if steps else None,
        "reference_endpoint_displacement_m": reference_displacement,
        "aligned_estimate_endpoint_displacement_m": estimate_displacement,
        "endpoint_translation_error_m": endpoint,
        "endpoint_error_per_reference_path_m": endpoint/reference_path if complete and reference_path >= 0.01 and endpoint is not None else None,
        "alignment": "SE3 from first conditional candidate and its bounded query-time GT only; fixed scale1; no later seed or fit",
        "reference_association": "exact source ns; otherwise linear position and shortest-arc quaternion interpolation inside GT bracket<=20ms; no extrapolation",
        "native_phone_accuracy": None, "walking_direction": None, "physical_floor": None,
        "live_position_qualification": False,
    }


def load_truth(path):
    path = Path(path)
    if path.is_symlink() or not path.is_file() or path.stat().st_size > 8*1024*1024 or sha(path) != EXPECTED_REFERENCE_SHA:
        raise ValueError("pinned bounded reference required")
    rows = []
    with path.open() as source:
        for row in csv.reader(line for line in source if line.strip() and not line.startswith("#")):
            if len(row) != 8 or len(rows) >= 50000:
                raise ValueError("reference shape/cap")
            record = {"t_ns": ns(row[0]), "position": vector([float(v) for v in row[1:4]], 3),
                      "quaternion": quaternion([float(v) for v in row[4:8]])}
            if rows and record["t_ns"] <= rows[-1]["t_ns"]:
                raise ValueError("nonmonotone reference")
            rows.append(record)
    if len(rows) != 16541:
        raise ValueError("reference fixed denominator")
    return rows


def load_candidates(path):
    path = Path(path)
    if path.is_symlink() or not path.is_file() or path.stat().st_size > 2*1024*1024 or sha(path) != EXPECTED_CANDIDATE_SHA:
        raise ValueError("sealed pinned prefix required")
    estimates, count, last, owner = [], 0, -1, None
    for line in path.read_text().splitlines():
        if len(line.encode()) > 1024*1024:
            raise ValueError("row cap")
        row = json.loads(line, parse_constant=lambda _: (_ for _ in ()).throw(ValueError("nonfinite JSON")))
        if row["source_camera_index"] != count or count >= 60:
            raise ValueError("exact source prefix order")
        target = ns(row["source_ns"])
        if target <= last:
            raise ValueError("candidate source clock order")
        last = target
        provider, output = row["provider"], row["output"]
        if provider["nativeQualified"] is not False or output["native_qualified_position"] is not False or output["source_support_observer"]["metadata_complete"] is not True:
            raise ValueError("qualification/source integrity")
        candidate = provider["candidate"]
        if candidate is not None:
            if provider["state"] != "conditional" or candidate["qualification"] != "conditional" or candidate["nativeQualified"] is not False:
                raise ValueError("conditional candidate contract")
            if candidate["artifactSha256"] != MODULE_SHA or candidate["targetNs"] != row["source_ns"] or output["target_ns"] != row["source_ns"]:
                raise ValueError("candidate artifact/clock")
            if candidate["physicalUp"] is not None or candidate["reportedErrorM"] is not None or candidate["physicalFloor"] is not None:
                raise ValueError("no physical qualification")
            if output["frame"] != "Basalt-local-world-from-IMU-body-T_world_imu" or output["units"] != "m" or output["finite"] is not True or output["revision"] != 0:
                raise ValueError("pose source frame/units")
            position = [candidate[k] for k in ("xM", "yM", "upM")]
            if position != output["position"] or candidate["quaternionWxyz"] != output["quaternion_wxyz"]:
                raise ValueError("candidate source pose mismatch")
            scope = tuple(candidate[k] for k in ("sourceClock", "clockEpoch", "frameEpoch", "worldEpoch", "profileId", "profileRestartKey", "reactorHandle", "observerInstanceEpoch"))
            if owner is not None and scope != owner:
                raise ValueError("mixed candidate world")
            owner = scope
            estimates.append({"t_ns": target, "index": count, "position": vector(position, 3), "quaternion": quaternion(candidate["quaternionWxyz"])})
        count += 1
    if count != 60 or [r["index"] for r in estimates] != list(range(34, 60)):
        raise ValueError("sealed60 rows/26 published candidates required; no reselection")
    return estimates
