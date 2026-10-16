"""Bounded post-candidate reference access, reusing the original frozen math."""
import csv
import json
from pathlib import Path

from metrics import audit, clock_ns, finite_vector, proper_rotation, quaternion_matrix
from posthoc_runtime_contract import check_deadline, digest
from public_runtime_contract import QUERY_COUNT, SUFFIX_COUNT, WARMUP_COUNT, first_later_availability
from replay import FILE_LIMIT, load_rows, reference_camera_model

MAX_REFERENCE_BYTES = 128 * 1024**2
MAX_REFERENCE_ROWS = 1000000


def staged_imu_clocks(stage_root, staged, deadline):
    rows = []
    with (Path(stage_root) / "imu-source-identities.jsonl").open() as stream:
        for line in stream:
            check_deadline(deadline)
            if len(line) > 4096 or len(rows) >= 100000:
                raise ValueError("Staged original IMU identity resource bound")
            row = json.loads(line)
            ns = clock_ns(row["source_ns"])
            if type(row.get("ordinal")) is not int or row["ordinal"] != len(rows) or rows and ns <= rows[-1]:
                raise ValueError("Staged original IMU order/identity differs")
            rows.append(ns)
    if (len(rows) != staged["inertial"]["samples"] or not rows or
            str(rows[0]) != staged["inertial"]["first_source_ns"] or
            str(rows[-1]) != staged["inertial"]["last_source_ns"]):
        raise ValueError("Staged original IMU denominator differs")
    return rows


def reference_prefix(path, final_target, deadline):
    """Only called after all candidate groups are terminal. Never interpolates."""
    path = Path(path)
    if not path.is_file() or path.is_symlink() or path.stat().st_size > MAX_REFERENCE_BYTES:
        raise ValueError("Original reference is absent or exceeds its resource bound")
    result = []
    count = 0
    with path.open() as stream:
        for text in stream:
            check_deadline(deadline)
            if not text.strip() or text.startswith("#"):
                continue
            if len(text) > 4096 or count >= MAX_REFERENCE_ROWS:
                raise ValueError("Reference row resource bound")
            row = next(csv.reader([text]))
            if len(row) < 8:
                raise ValueError("Malformed original reference row")
            ns = clock_ns(row[0])
            # The first later timestamp only stops this read; its pose values
            # are not parsed, associated, interpolated or supplied to candidates.
            if ns > final_target:
                break
            position = [float(v) for v in row[1:4]]
            rotation = quaternion_matrix([float(v) for v in row[4:8]])
            if (not finite_vector(position, 3) or not proper_rotation(rotation) or
                    result and ns <= result[-1][0]):
                raise ValueError("Invalid original reference pose/order")
            result.append((ns, rotation, position))
            count += 1
    return result


def score_case(output, staged, imu_clocks, truth, reference_k, deadline):
    check_deadline(deadline)
    output = Path(output)
    if output.is_file() and output.stat().st_size > FILE_LIMIT:
        raise ValueError("Original driver output exceeds its fixed128MiB bound")
    rows = load_rows(output)
    check_deadline(deadline)
    targets = [clock_ns(ns) for ns in staged["camera_source_targets_ns"]]
    availability = first_later_availability(rows, targets, imu_clocks, int(staged["source_epoch_ns"]))
    # A new malformed input-watermark contract must latch unknown using the
    # original scorer's existing source gate; its math/thresholds are unchanged.
    admitted_rows = [dict(row, consumed_mapping_unknown=True) if timing["latched_availability_failure"] else row
                     for row, timing in zip(rows, availability["availability"])]
    aggregate = audit(admitted_rows, targets, truth, reference_k, int(staged["source_epoch_ns"]))
    check_deadline(deadline)
    aggregate.update(warmup_queries=WARMUP_COUNT,
                     publication_availability="first-after-camera original IMU prefix bracket; not target-time publication",
                     target_time_causal_publications=0,
                     source_acquisition_to_host_or_session_mapping=None,
                     availability_contract_valid=availability["all_emitted_rows_have_valid_available_prefix"])
    if availability["latched_availability_failure"]:
        aggregate["diagnostic_seed_recovery"] = False
    return aggregate, availability


def unavailable(error):
    return {"status": "unavailable", "selected_queries": QUERY_COUNT, "warmup_queries": WARMUP_COUNT,
            "suffix_queries": SUFFIX_COUNT, "failure_type": type(error).__name__, "failure": str(error),
            "diagnostic_seed_recovery": False, "source_acquisition_to_host_or_session_mapping": None,
            "native_qualified_positions": 0}


def reference_inputs(dataset, source, targets, deadline):
    """This lookup is deliberately separate from staging and candidate launch."""
    check_deadline(deadline)
    truth_path = next((Path(dataset) / "mav0" / name / "data.csv"
                       for name in ("state_groundtruth_estimate0", "gt", "mocap0")
                       if (Path(dataset) / "mav0" / name / "data.csv").is_file()), None)
    if truth_path is None:
        raise ValueError("Original reference unavailable; preserve unknown scores")
    truth = reference_prefix(truth_path, targets[-1], deadline)
    acquisition = json.loads((Path(__file__).resolve().parent / "results/source-acquisition.json").read_text())
    name = "config/tum_vi/kalibr_imucam_chain.yaml"
    expected = next(row["sha256"] for row in acquisition["files"] if row["path"] == name)
    if digest(Path(source) / name, deadline) != expected:
        raise ValueError("Original post-candidate reference camera model changed")
    reference_k = reference_camera_model(Path(source))
    if digest(Path(source) / name, deadline) != expected:
        raise ValueError("Original reference camera model changed during scoring")
    check_deadline(deadline)
    return truth_path, truth, reference_k
