"""Private trace -> causal original-Fusion orientation diagnostics, no position.

Only aggregate output is produced. Samples and native timestamps remain local.
"""
from __future__ import annotations

import argparse
import bisect
import collections
import json
import math
import os
from pathlib import Path
import subprocess

from run import HERE, acquire

GAP_SECONDS = 0.25
MAX_CUE_AGE_SECONDS = 0.25
TYPES = ("acceleration", "gyroscope", "magnetometer")


def distribution(values):
    values = sorted(values)
    if not values:
        return None
    def percentile(p):
        index = (len(values) - 1) * p
        lo = math.floor(index)
        return values[lo] + (values[math.ceil(index)] - values[lo]) * (index - lo)
    return {"min": values[0], "p50": percentile(0.5), "p95": percentile(0.95), "max": values[-1]}


def prepare(events, accel_sign):
    # Preserve event receipt order. Buffer only events already received, then
    # select the newest measurement timestamp <= current gyro timestamp.
    streams = {t: [] for t in TYPES}
    stats = {t: collections.Counter() for t in TYPES}
    native_deltas = {t: [] for t in TYPES}
    arrival_minus_native_deltas = {t: [] for t in TYPES}
    last_pair = {}
    rows, metadata = [], []
    last_gyro = None
    reset = True
    arrival_decreases = 0
    previous_arrival = -math.inf
    skipped = collections.Counter()
    for event in events:
        arrival = float(event["elapsedMs"]) / 1000
        if arrival < previous_arrival:
            arrival_decreases += 1
        previous_arrival = arrival
        kind = event["type"]
        if kind not in streams:
            continue
        stats[kind]["received"] += 1
        data = event["data"]
        try:
            timestamp = float(data["timestamp"])
            vector = tuple(float(data[a]) for a in "xyz")
        except (KeyError, TypeError, ValueError):
            stats[kind]["invalid"] += 1
            continue
        if not all(math.isfinite(v) for v in (timestamp, *vector)):
            stats[kind]["invalid"] += 1
            continue
        if streams[kind]:
            delta = timestamp - streams[kind][-1][0]
            if delta <= 0:
                stats[kind]["duplicate" if delta == 0 else "out_of_order"] += 1
                continue
            native_deltas[kind].append(delta)
            if delta > GAP_SECONDS:
                stats[kind]["gaps_over_250ms"] += 1
        if kind in last_pair:
            old_t, old_arrival = last_pair[kind]
            arrival_minus_native_deltas[kind].append((arrival - old_arrival) - (timestamp - old_t))
        last_pair[kind] = (timestamp, arrival)
        streams[kind].append((timestamp, vector, arrival))
        if kind != "gyroscope":
            continue
        if last_gyro is None:
            last_gyro = timestamp
            skipped["first_gyro_without_delta"] += 1
            continue
        dt = timestamp - last_gyro
        last_gyro = timestamp
        if dt > GAP_SECONDS:
            reset = True
            skipped["gyro_gap_restart"] += 1
            continue
        chosen = {}
        for cue in ("acceleration", "magnetometer"):
            source = streams[cue]
            index = bisect.bisect_right(source, (timestamp, (math.inf,) * 3, math.inf)) - 1
            if index >= 0 and timestamp - source[index][0] <= MAX_CUE_AGE_SECONDS:
                chosen[cue] = source[index]
        if "acceleration" not in chosen:
            skipped["missing_or_stale_acceleration"] += 1
            reset = True
            continue
        acceleration = tuple(accel_sign * v for v in chosen["acceleration"][1])
        magnetometer = chosen.get("magnetometer")
        mag_vector = magnetometer[1] if magnetometer else (0, 0, 0)
        gyro = tuple(math.degrees(v) for v in vector)
        rows.append((int(reset), dt, *gyro, *acceleration, *mag_vector, int(magnetometer is not None)))
        metadata.append({"gyro_timestamp": timestamp, "gyro_receipt_s": arrival,
                         "accel_timestamp": chosen["acceleration"][0],
                         "mag_timestamp": magnetometer[0] if magnetometer else None,
                         "reset": reset})
        reset = False
    summary = {t: {**{key: stats[t][key] for key in
                         ("received", "invalid", "duplicate", "out_of_order", "gaps_over_250ms")},
                   "native_interval_s": distribution(native_deltas[t]),
                   "input_vector_magnitude": distribution([math.sqrt(sum(v*v for v in r[1])) for r in streams[t]]),
                   "receipt_delta_minus_native_delta_s": distribution(arrival_minus_native_deltas[t])}
               for t in TYPES}
    ages = {"acceleration_age_s": distribution([r["gyro_timestamp"] - r["accel_timestamp"] for r in metadata]),
            "magnetometer_age_s": distribution([r["gyro_timestamp"] - r["mag_timestamp"]
                                                for r in metadata if r["mag_timestamp"] is not None])}
    assert all(r["accel_timestamp"] <= r["gyro_timestamp"] and
               (r["mag_timestamp"] is None or r["mag_timestamp"] <= r["gyro_timestamp"]) for r in metadata)
    return rows, metadata, {"streams": summary, "cue_ages": ages, "skipped": dict(skipped),
                             "receipt_order_decreases": arrival_decreases,
                             "causal_timestamp_violations": 0,
                             "magnetometer_eligible_updates": sum(r[-1] for r in rows)}


def angle(a, b):
    norms = math.sqrt(sum(x*x for x in a) * sum(x*x for x in b))
    dot = abs(sum(x*y for x, y in zip(a, b)) / norms)
    return math.degrees(2 * math.acos(min(1, max(-1, dot))))


def relative(reference, q):
    # inv(reference) * q, normalized: removes the arbitrary initial world yaw.
    norm = math.sqrt(sum(x*x for x in reference))
    w, x, y, z = [v / norm for v in reference]
    a, b, c, d = q
    return (w*a + x*b + y*c + z*d, w*b - x*a - y*d + z*c,
            w*c + x*d - y*a - z*b, w*d - x*c + y*b - z*a)


def summarize(output, metadata):
    values = [[float(x) for x in line.split()] for line in output.splitlines()]
    assert len(values) == len(metadata)
    result = {}
    quaternions = []
    for name, offset in (("gyro_accel", 0), ("gyro_accel_calibrated_mag", 11)):
        v = [r[offset:offset+11] for r in values]
        qs = [r[:4] for r in v]
        quaternions.append(qs)
        norms = [math.sqrt(sum(x*x for x in q)) for q in qs]
        increments = [angle(qs[i-1], qs[i]) for i in range(1, len(qs)) if not metadata[i]["reset"]]
        steady_increments = [angle(qs[i-1], qs[i]) for i in range(1, len(qs))
                             if not metadata[i]["reset"] and not v[i][8] and not v[i-1][8]]
        eligible = [i for i, m in enumerate(metadata) if m["mag_timestamp"] is not None and not v[i][8]]
        result[name] = {"updates": len(v), "nonfinite_values": sum(not math.isfinite(x) for r in v for x in r),
                        "quaternion_norm": distribution(norms), "increment_degrees": distribution(increments),
                        "max_quaternion_norm_error": max(abs(n-1) for n in norms),
                        "post_startup_increment_degrees": distribution(steady_increments),
                        "increments_over_30_degrees": sum(x > 30 for x in increments),
                        "post_startup_increments_over_30_degrees": sum(x > 30 for x in steady_increments),
                        "acceleration_error_degrees": distribution([r[4] for r in v]),
                        "accelerometer_ignored_updates": sum(int(r[5]) for r in v),
                        "startup_updates": sum(int(r[8]) for r in v),
                        "acceleration_recovery_updates": sum(int(r[9]) for r in v),
                        "magnetic_recovery_updates": sum(int(r[10]) for r in v)}
        if offset:
            result[name].update({"eligible_post_startup_magnetic_updates": len(eligible),
                                "magnetometer_ignored_post_startup_updates": sum(int(v[i][7]) for i in eligible),
                                "magnetic_error_degrees_post_startup": distribution([v[i][6] for i in eligible])})
        assert result[name]["nonfinite_values"] == 0
        assert max(abs(n-1) for n in norms) < 0.01
    divergence = [angle(a, b) for a, b in zip(*quaternions)]
    result["unaligned_between_estimators_rotation_difference_degrees"] = distribution(divergence)
    # Reset each estimator's reference only at the first jointly post-startup
    # sample of that segment. This is a causal diagnostic, not GT alignment.
    references = None
    aligned_divergence = []
    for i, m in enumerate(metadata):
        if m["reset"]:
            references = None
        if values[i][8] or values[i][19]:
            continue
        if references is None:
            references = (quaternions[0][i], quaternions[1][i])
        aligned_divergence.append(angle(relative(references[0], quaternions[0][i]),
                                        relative(references[1], quaternions[1][i])))
    result["relative_change_difference_after_causal_startup_reference_degrees"] = distribution(aligned_divergence)
    return result


def main():
    p = argparse.ArgumentParser()
    p.add_argument("trace", type=Path)
    p.add_argument("--cache", type=Path, default=Path("/tmp/walkthu-oss-indoor-evaluation"))
    p.add_argument("--output", type=Path, required=True)
    p.add_argument("--acceleration-sign", type=int, choices=(-1, 1), default=-1)
    args = p.parse_args()
    acquire(args.cache)
    trace = json.loads(args.trace.read_text())
    if trace.get("format") != "walkthu-motion-check/v1" or trace.get("device", {}).get("os") != "ios":
        raise ValueError("This explicit frame adapter accepts only the audited iOS motion-check/v1 contract")
    units = trace["device"].get("units", {})
    if units.get("acceleration") != "g" or units.get("gyroscope") != "rad/s" or units.get("magnetometer") != "microtesla":
        raise ValueError("Unknown units: require acceleration g, gyro rad/s and magnetic microtesla")
    rows, metadata, acquisition = prepare(trace["events"], args.acceleration_sign)
    if not rows:
        raise RuntimeError("No eligible causal gyro updates")
    fusion = args.cache / "Fusion" / "Fusion"
    binary = args.cache / "orientation-replay"
    subprocess.run([os.environ.get("CC", "cc"), "-std=c99", "-O2", "-I", str(fusion),
                    str(HERE / "orientation-replay.c"), *(str(f) for f in sorted(fusion.glob("*.c"))),
                    "-lm", "-o", str(binary)], check=True, capture_output=True, text=True)
    text = "".join(" ".join(str(v) for v in row) + "\n" for row in rows)
    run = subprocess.run([str(binary)], input=text, check=True, capture_output=True, text=True)
    result = {"format": "walkthu-private-orientation-aggregate/v1", "actual_phone_trace": True,
              "position_or_heading_accuracy_measured": False,
              "configuration": {"convention": "NWU", "gyro_conversion": "rad/s to deg/s",
                                "gain": 0.5, "settings_sample_rate_hz": 20,
                                "per_update_delta_uses_native_gyro_timestamp": True,
                                "acceleration_rejection_degrees": 10,
                                "magnetic_rejection_degrees": 10, "rejection_timeout_s": 5,
                                "acceleration": f"input g multiplied by {args.acceleration_sign}; no 9.81 scaling",
                                "acceleration_sign_is_adapter_hypothesis": True,
                                "only_calibrated_magnetic_stream": True,
                                "max_cue_age_s": MAX_CUE_AGE_SECONDS, "restart_gap_s": GAP_SECONDS,
                                "initial_orientation_known": False, "startup_skipped": False},
              "replay_duration_s": metadata[-1]["gyro_timestamp"] - metadata[0]["gyro_timestamp"],
              "segments": sum(m["reset"] for m in metadata),
              "acquisition": acquisition, "orientation": summarize(run.stdout, metadata)}
    args.output.write_text(json.dumps(result, indent=2) + "\n")
    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    main()
