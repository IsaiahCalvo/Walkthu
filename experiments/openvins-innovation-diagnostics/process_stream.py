"""Read-only bounded causal diagnostic packet processor; no estimator/reference API."""
import argparse
import json
import os
from pathlib import Path
import time

from diagnostic_contract import (SCHEMA, MAX_CAMERAS, MAX_LINE_BYTES, MAX_STREAM_BYTES,
                                 MAX_UPDATES, checked_deadline, gate_summary, information_proxy)


def exact_ns(value):
    if not isinstance(value, str) or not value.isascii() or not value.isdigit() or int(value) >= 2**63:
        raise ValueError("Exact original source nanoseconds absent")
    return int(value)


def exact_count(value, expected):
    return type(value) is int and value == expected


def process_packets(packets, deadline, expected_cameras=MAX_CAMERAS):
    if type(expected_cameras) is not int or not 1 <= expected_cameras <= MAX_CAMERAS:
        raise ValueError("Fixed camera denominator invalid")
    camera = None
    finished = False
    started = False
    cameras = updates = update_count = 0
    last_target = -1
    results = []
    no_update_cameras = 0
    for row in packets:
        checked_deadline(deadline)
        if not isinstance(row, dict) or row.get("schema") != SCHEMA or finished:
            raise ValueError("Diagnostic schema/order invalid or trailing packets")
        kind = row.get("type")
        if not started:
            if (kind != "start" or not exact_count(row.get("expected_cameras"), expected_cameras) or
                    not exact_count(row.get("max_updates"), MAX_UPDATES) or
                    not exact_count(row.get("max_bytes"), MAX_STREAM_BYTES) or
                    row.get("global_observability_certificate") is not False or row.get("seed_selected") is not None or
                    not exact_count(row.get("native_qualified_positions"), 0)):
                raise ValueError("Frozen diagnostic stream header absent")
            started = True
            continue
        if kind == "camera_begin":
            query = row.get("query")
            target = exact_ns(row.get("camera_source_ns"))
            bracket = exact_ns(row.get("required_raw_bracket_ns"))
            if camera is not None or type(query) is not int or query != cameras or query >= expected_cameras or target <= last_target or bracket <= target:
                raise ValueError("Sequential camera source/bracket context invalid")
            camera = query, target, bracket
            update_count = 0
            last_target = target
        elif kind in ("update", "camera_end"):
            if camera is None or type(row.get("query")) is not int or (row.get("query"), exact_ns(row.get("camera_source_ns")),
                                  exact_ns(row.get("required_raw_bracket_ns"))) != camera:
                raise ValueError("Stale or unmapped update/ending context")
            if kind == "camera_end":
                if type(row.get("updates")) is not int or row["updates"] != update_count:
                    raise ValueError("Per-camera updater count invalid")
                no_update_cameras += update_count == 0
                cameras += 1; camera = None
                continue
            if type(row.get("update")) is not int or row["update"] != updates or updates >= MAX_UPDATES:
                raise ValueError("Updater order/cap invalid")
            if row.get("target_time_publication") is not False or row.get("source_to_session_clock_mapping") is not None:
                raise ValueError("Diagnostic metadata invented target-time/session causality")
            gates = gate_summary(row.get("gates"), row.get("counts"))
            if row.get("system_status") == "captured":
                try:
                    information = information_proxy(row.get("jacobian"), row.get("columns"),
                                                    row.get("sigma_pix_sq"), row.get("active"), deadline)
                except (ValueError, ArithmeticError) as error:
                    information = {"information_status": "unavailable", "failure": str(error), "conditional_rank": None}
            else:
                information = {"information_status": "unavailable", "reason": row.get("system_status"), "conditional_rank": None,
                               "active": row.get("active"), "global_observability_certificate": False}
            results.append({"query": camera[0], "update": updates, "original_gates": gates,
                            "information": information, "seed_selected": None, "metric_provider_qualified": False})
            updates += 1; update_count += 1
        elif kind == "finish":
            if (camera is not None or cameras != expected_cameras or not exact_count(row.get("cameras"), cameras) or
                    not exact_count(row.get("updates"), updates) or not exact_count(row.get("native_qualified_positions"), 0)):
                raise ValueError("Incomplete camera/update stream; retain unknown")
            finished = True
        else:
            raise ValueError("Unknown or repeated diagnostic packet")
    if not started or not finished:
        raise ValueError("Interrupted diagnostic stream; no completed result")
    checked_deadline(deadline)
    return {"schema": "walkthu-openvins-innovation-summary-v1", "status": "completed-diagnostics",
            "cameras": cameras, "updates": updates, "cameras_without_msckf_update": no_update_cameras,
            "records": results, "seed_selected": None, "native_qualified_positions": 0,
            "metric_provider_qualified": False, "global_observability_certificate": False,
            "source_to_session_clock_mapping": None,
            "limits": ["No true K/extrinsic, GT, reference pose or accuracy label is read",
                       "MSCKF updater only; no claim of all SLAM/ZUPT/dynamic-initializer innovations",
                       "No-updater cameras are distinct from successful or well-informed calibration",
                       "Accepted-feature compressed information is a local proxy, not a whole-history observability proof",
                       "No seed comparison/ranking/selection and no replacement for missing physical camera/IMU calibration"]}


def bounded_packets(path, deadline):
    path = Path(path)
    if path.is_symlink() or not path.is_file() or path.stat().st_size > MAX_STREAM_BYTES:
        raise ValueError("Diagnostic stream missing/nonregular/over cap")
    size = 0
    with path.open("rb") as stream:
        while True:
            checked_deadline(deadline)
            line = stream.readline(MAX_LINE_BYTES + 1)
            if not line:
                break
            size += len(line)
            if len(line) > MAX_LINE_BYTES or size > MAX_STREAM_BYTES:
                raise ValueError("Diagnostic packet/stream byte cap exceeded")
            yield json.loads(line, parse_constant=lambda _: (_ for _ in ()).throw(ValueError("Nonfinite JSON")))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--input", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    started = time.monotonic(); deadline = started + 18
    try:
        result = process_packets(bounded_packets(args.input, deadline), deadline)
    except Exception as error:
        result = {"status": "unavailable", "failure_type": type(error).__name__, "failure": str(error),
                  "native_qualified_positions": 0, "seed_selected": None, "metric_provider_qualified": False,
                  "global_observability_certificate": False}
    # Output completion is measured outside its durable write; stdout must be
    # retained with the file, just as in the preceding immutable public method.
    result["persisted_wall_is_lower_bound"] = True
    result["wall_s"] = time.monotonic() - started
    with args.output.open("x") as stream:
        json.dump(result, stream, allow_nan=False); stream.write("\n"); stream.flush(); os.fsync(stream.fileno())
    actual = time.monotonic() - started
    terminal = {"status": result["status"] if actual <= 18 else "unavailable", "actual_after_output_write_wall_s": actual,
                "within18s": actual <= 18, "output": str(args.output), "seed_selected": None, "native_qualified_positions": 0}
    print(json.dumps(terminal))
    return 0 if terminal["status"] == "completed-diagnostics" else 1


if __name__ == "__main__":
    raise SystemExit(main())
