"""Separately released six-case replay using the existing executable stages.

No benchmark file, metadata entry or candidate is opened/run on import. A future
successful metadata result, its actual terminal timing and independent result
review are mandatory before even hashing the existing public archive.
"""
import argparse
import json
import os
from pathlib import Path
import time
import uuid

from attest_driver_metadata import attempt_receipts, read_json
from posthoc_runtime_contract import check_deadline, digest, runtime_pins
from public_archive import archive_identity, reconcile_members
from public_runtime_contract import (BINARY_SHA256, CASES, LIBRARY_SHA256,
                                     ORIGINAL_NATIVE_RECEIPT_SHA256, PUBLIC_SOURCE_FILES,
                                     QUERY_COUNT, SUFFIX_COUNT, WARMUP_COUNT,
                                     METADATA_METHOD_SHA256, execution_integrity,
                                     valid_hash, validate_metadata_release)
from public_scoring import reference_inputs, score_case, staged_imu_clocks, unavailable
from replay import (ARCHIVE, ARCHIVE_SHA256, DATASET, case_manifest,
                    durable_json, run_candidate, tree_bytes)
from stage import MAX_DERIVATIVE_BYTES, stage

HERE = Path(__file__).resolve().parent
EXTERNAL = Path("/workspace/scratch/openvins-calibration-external")
NATIVE_ATTEMPT = "21f1d1b0-bd96-44e3-a2e7-55ff6c799d21"
OLD_REPLAY_FREEZE_SHA256 = "7633673d6d4f61ce844fd06b4532f8b65508bb0f10004da3f049957d095beef0"
ORIGINAL_METHOD_SHA256 = "38bd8e6a825f640c7263cdee993c8e6025ed05a954689f79d921a97f6bbc3296"
WHOLE_SECONDS = 1080
PREFLIGHT_SECONDS = 90
CANDIDATE_SECONDS = 600
EACH_CANDIDATE_SECONDS = 100
SCORING_SECONDS = 120
FINAL_RESERVE = 90


def verify(path, expected, deadline):
    if not valid_hash(expected) or digest(path, deadline) != expected:
        raise ValueError("Reviewed public runtime input identity differs")


def pinned_json(record, deadline):
    path = Path(record["path"])
    if not path.is_absolute() or not valid_hash(record["sha256"]):
        raise ValueError("Runtime binding needs an absolute pinned metadata file")
    return path, read_json(path, deadline, record["sha256"])


def load_release(binding_path, binding_hash, external, deadline):
    binding = read_json(binding_path, deadline, binding_hash)
    # A source/example binding never opens an attestation, archive or dataset.
    if binding.get("released_for_fixed_six_cases") is not True:
        raise ValueError("Metadata audit and explicit public runtime binding have not been released")
    files = binding.get("public_source_files")
    if not isinstance(files, dict) or set(files) != PUBLIC_SOURCE_FILES:
        raise ValueError("Exact reviewed public source set absent")
    for name, expected in files.items():
        verify(HERE / name, expected, deadline)
    metadata_path, metadata = pinned_json(binding["metadata_receipt"], deadline)
    _, terminal = pinned_json(binding["metadata_terminal"], deadline)
    _, independent = pinned_json(binding["metadata_result_review"], deadline)
    _, source_review = pinned_json(binding["public_source_review"], deadline)
    if (source_review.get("schema") != "walkthu-openvins-public-source-review-v1" or
            source_review.get("status") != "source-ack-only" or
            source_review.get("public_source_files") != files):
        raise ValueError("Public runtime source review is absent or bound to different source")
    native_path = external / "driver-attempts" / NATIVE_ATTEMPT / "receipt.json"
    native = read_json(native_path, deadline, ORIGINAL_NATIVE_RECEIPT_SHA256)
    admitted = validate_metadata_release(binding, metadata, terminal, independent, native, metadata_path)
    return binding, native, admitted


def method_pins(deadline):
    pins = {}
    for name, expected in (("replay-freeze.json", OLD_REPLAY_FREEZE_SHA256),
                           ("posthoc-runtime-freeze.json", METADATA_METHOD_SHA256),
                           ("driver-completion-freeze.json", ORIGINAL_METHOD_SHA256)):
        frozen = read_json(HERE / name, deadline, expected)
        pins[name] = expected
        for owned, identity in frozen["owned_files"].items():
            if owned in pins and pins[owned] != identity:
                raise ValueError("Frozen source identities conflict")
            pins[owned] = identity
    for name, expected in pins.items():
        verify(HERE / name, expected, deadline)
    return pins


def stage_identities(stage_root, staged, deadline, images=True):
    verify(stage_root / "stage.json", staged["stage_receipt_sha256"], deadline)
    verify(stage_root / "imu.tsv", staged["inertial"]["input_tsv_sha256"], deadline)
    verify(stage_root / "imu-source-identities.jsonl", staged["inertial"]["source_identity_sidecar_sha256"], deadline)
    verify(stage_root / "camera.tsv", staged["camera_tsv_sha256"], deadline)
    verify(stage_root / "source-images.json", staged["source_images_manifest_sha256"], deadline)
    if images:
        for image in read_json(stage_root / "source-images.json", deadline):
            verify(stage_root / "images" / image["filename"], image["sha256"], deadline)


def groups_terminal(cases):
    return (len(cases) == 6 and all(row.get("status") in ("exited", "failed") and
            row.get("execution", {}).get("started") is True and
            row.get("execution", {}).get("no_children_remaining") is True for row in cases))


def publish_terminal(path, result, started):
    result.update(wall_s=time.monotonic() - started, persisted_wall_is_lower_bound=True,
                  final_postpublication_stdout_observation_required=True)
    result["whole_stage_within_budget"] = result["wall_s"] <= WHOLE_SECONDS
    if not result["whole_stage_within_budget"]:
        result["status"] = "failed"
    durable_json(path, result)
    wall = time.monotonic() - started
    if wall > WHOLE_SECONDS:
        result.update(status="failed", wall_s=wall, whole_stage_within_budget=False)
        durable_json(path, result)
        wall = time.monotonic() - started
    terminal = {"receipt": str(path), "status": result["status"], "whole_stage_wall_s": wall,
                "whole_stage_within_budget": wall <= WHOLE_SECONDS,
                "after_all_terminal_durable_writes": True,
                "original_native_stage_status": "failed", "native_qualified_positions": 0,
                "all_native_commands_succeeded": result.get("all_native_commands_succeeded"),
                "completion_semantics": "completed-diagnostics means fixed experiment completed; individual native commands may have failed"}
    print(json.dumps(terminal, allow_nan=False))
    return terminal


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--external", type=Path, required=True)
    parser.add_argument("--binding", type=Path, required=True)
    parser.add_argument("--binding-sha256", required=True)
    parser.add_argument("--execute", action="store_true")
    args = parser.parse_args()
    started = time.monotonic()
    deadline = started + WHOLE_SECONDS
    external = args.external.resolve()
    if external != EXTERNAL:
        raise ValueError("Public runtime external generation differs")
    parent = external / "public-replay-attempts"
    parent.mkdir(exist_ok=True)
    root = parent / str(uuid.uuid4())
    root.mkdir()
    result_path = root / "receipt.json"
    result = {"attempt": root.name, "status": "pending", "cases": case_manifest(),
              "original_native_stage_status": "failed", "original_native_receipt_sha256": ORIGINAL_NATIVE_RECEIPT_SHA256,
              "archive_identity_access_started": False, "sensor_access_started": False, "sensors_opened": False,
              "reference_access_started": False, "ground_truth_opened_after_all_candidates": False,
              "no_children_remaining": True, "native_qualified_positions": 0,
              "all_native_commands_succeeded": None,
              "completion_semantics": "completed-diagnostics means fixed experiment completed; individual native commands may have failed",
              "source_acquisition_to_host_or_session_mapping": None}
    for row in result["cases"]:
        row["warmup_queries"] = WARMUP_COUNT
    durable_json(result_path, result)
    try:
        if not args.execute:
            raise ValueError("Separate public-stage CPU release absent")
        if not valid_hash(args.binding_sha256):
            raise ValueError("Explicit reviewed runtime-binding hash absent")
        # A prior attempt, including orphan/unknown/preflight state, never
        # licenses a repeated batch or seventh candidate.
        if attempt_receipts(parent, deadline, root):
            raise ValueError("Prior public attempt exists; fixed batch is one-shot")
        legacy = external / "replay-attempts"
        if legacy.exists() and next(legacy.iterdir(), None) is not None:
            raise ValueError("Earlier public replay state exists; no second batch")
        preflight_deadline = min(deadline, started + PREFLIGHT_SECONDS)
        binding, native, admission = load_release(args.binding.resolve(), args.binding_sha256, external, preflight_deadline)
        result.update(metadata_admission=admission, runtime_binding_sha256=args.binding_sha256)
        source_pins = method_pins(preflight_deadline)
        binary = Path(native["binary"])
        verify(binary, BINARY_SHA256, preflight_deadline)
        verify(binary.parent / "libov_msckf_lib.so", LIBRARY_SHA256, preflight_deadline)
        runtime = runtime_pins(read_json(HERE / "results/dependency-audit.json", preflight_deadline))
        for name, expected in runtime.items():
            verify(Path(name), expected, preflight_deadline)
        preparation = read_json(HERE / "results/native-preparation.json", preflight_deadline)
        if tuple((row["focal_fraction"], row["refine"]) for row in preparation["seed_configs"]) != CASES:
            raise ValueError("Original six-case order changed")
        for row in preparation["seed_configs"]:
            for name, expected in row["files"].items():
                verify(Path(row["directory"]) / name, expected, preflight_deadline)
        result["archive_identity_access_started"] = True
        durable_json(result_path, result)
        archive_stat = archive_identity(ARCHIVE)
        verify(ARCHIVE, ARCHIVE_SHA256, preflight_deadline)
        if archive_identity(ARCHIVE) != archive_stat:
            raise ValueError("Original archive changed during checksum verification")
        if time.monotonic() + 180 + CANDIDATE_SECONDS + SCORING_SECONDS + FINAL_RESERVE > deadline:
            raise ValueError("Original staging/candidate/scorer reservations unavailable")
        result.update(sensor_access_started=True, sensors_opened=None)
        durable_json(result_path, result)
        stage_root = root / "candidate-input"
        sensor_phase_started = time.monotonic()
        sensor_phase_deadline = min(sensor_phase_started + 180, deadline - CANDIDATE_SECONDS - SCORING_SECONDS - FINAL_RESERVE)
        result["sensor_phase"] = {"started_host_monotonic_s": sensor_phase_started,
                                  "ended_host_monotonic_s": None, "wall_s": None,
                                  "cap_s": 180, "within_budget": None}
        durable_json(result_path, result)
        staged = stage(DATASET, stage_root)
        check_deadline(sensor_phase_deadline)
        if staged["queries"] != QUERY_COUNT:
            raise ValueError("Original601query stage changed")
        staged["stage_receipt_sha256"] = digest(stage_root / "stage.json", deadline)
        reconciliation = reconcile_members(ARCHIVE, DATASET, stage_root, staged, sensor_phase_deadline, archive_stat)
        durable_json(root / "archive-member-reconciliation.json", reconciliation)
        check_deadline(sensor_phase_deadline)
        result.update(sensors_opened=True, stage_receipt_sha256=staged["stage_receipt_sha256"],
                      source_member_reconciliation={key: value for key, value in reconciliation.items() if key != "matched_members"},
                      source_member_reconciliation_sha256=digest(root / "archive-member-reconciliation.json", sensor_phase_deadline),
                      source_epoch_ns=staged["source_epoch_ns"], query_denominator=QUERY_COUNT,
                      warmup_denominator=WARMUP_COUNT, suffix_denominator=SUFFIX_COUNT)
        durable_json(result_path, result)
        sensor_phase_ended = time.monotonic()
        result["sensor_phase"] = {"started_host_monotonic_s": sensor_phase_started,
                                  "ended_host_monotonic_s": sensor_phase_ended,
                                  "wall_s": sensor_phase_ended - sensor_phase_started,
                                  "cap_s": 180, "within_budget": sensor_phase_ended <= sensor_phase_deadline,
                                  "completion_observed_after_stage_reconciliation_receipt_write": True}
        check_deadline(sensor_phase_deadline)
        library_dir = external / "native-prefix/usr/lib/x86_64-linux-gnu"
        env = os.environ.copy()
        env["LD_LIBRARY_PATH"] = ":".join(map(str, [library_dir / "blas", library_dir / "lapack", library_dir])) + ":/usr/lib/x86_64-linux-gnu"
        for name in ("OMP_NUM_THREADS", "OPENBLAS_NUM_THREADS", "BLAS_NUM_THREADS"):
            env[name] = "1"
        execution_started = time.monotonic()
        execution_deadline = min(execution_started + CANDIDATE_SECONDS, deadline - SCORING_SECONDS - FINAL_RESERVE)
        for index, case in enumerate(preparation["seed_configs"]):
            record = result["cases"][index]
            output = root / ("case-" + str(index) + "-driver-publications.jsonl")
            log = root / ("case-" + str(index) + "-native.log")
            record.update(status="pending", execution={"launch_intent": True, "started": None, "status": "pending"})
            result["no_children_remaining"] = None
            durable_json(result_path, result)
            directory = Path(case["directory"])
            command = [str(binary), str(directory / "estimator_config.yaml"), str(stage_root / "imu.tsv"),
                       str(stage_root / "camera.tsv"), str(output), staged["source_epoch_ns"],
                       str(case["focal_fraction"]), "refine" if case["refine"] else "frozen", "source-clock-relative-seconds-only"]

            def launched(evidence):
                record["execution"] = dict(evidence, launch_intent=True)
                result["no_children_remaining"] = False
                durable_json(result_path, result)

            execution = run_candidate(command, log, output, root,
                                      min(execution_deadline, time.monotonic() + EACH_CANDIDATE_SECONDS), env,
                                      on_start=launched)
            execution["launch_intent"] = True
            record.update(status=execution["status"], execution=execution)
            result["no_children_remaining"] = execution["no_children_remaining"]
            durable_json(result_path, result)
            if not execution["no_children_remaining"]:
                raise ValueError("Candidate child remains; reference inputs stay blocked")
        result["candidate_execution_wall_s"] = time.monotonic() - execution_started
        result["all_native_commands_succeeded"] = all(row["execution"]["status"] == "exited" for row in result["cases"])
        result["candidate_batch_within_budget"] = result["candidate_execution_wall_s"] <= CANDIDATE_SECONDS
        if not groups_terminal(result["cases"]):
            raise ValueError("Reference access before all six terminal process receipts")
        stage_identities(stage_root, staged, deadline - FINAL_RESERVE, images=False)
        score_deadline = min(time.monotonic() + SCORING_SECONDS, deadline - FINAL_RESERVE)
        imu_clocks = staged_imu_clocks(stage_root, staged, score_deadline)
        result["reference_access_started"] = True
        durable_json(result_path, result)
        targets = [int(ns) for ns in staged["camera_source_targets_ns"]]
        truth_path, truth, reference_k = reference_inputs(DATASET, external / "source", targets, score_deadline)
        result["ground_truth_opened_after_all_candidates"] = True
        for index, record in enumerate(result["cases"]):
            try:
                aggregate, availability = score_case(root / ("case-" + str(index) + "-driver-publications.jsonl"),
                                                     staged, imu_clocks, truth, reference_k, score_deadline)
                aggregate["candidate_completed_successfully"] = record["execution"]["status"] == "exited"
                if record["execution"]["status"] != "exited":
                    aggregate["diagnostic_seed_recovery"] = False
                record["aggregate"] = aggregate
                durable_json(root / ("case-" + str(index) + "-availability.json"), availability)
            except Exception as error:
                record["aggregate"] = unavailable(error)
            durable_json(result_path, result)
        check_deadline(score_deadline)
        stage_identities(stage_root, staged, deadline)
        for row in preparation["seed_configs"]:
            for name, expected in row["files"].items():
                verify(Path(row["directory"]) / name, expected, deadline)
        for name, expected in runtime.items():
            verify(Path(name), expected, deadline)
        for name, expected in binding["public_source_files"].items():
            verify(HERE / name, expected, deadline)
        for name, expected in source_pins.items():
            verify(HERE / name, expected, deadline)
        for key in ("metadata_receipt", "metadata_terminal", "metadata_result_review", "public_source_review"):
            verify(Path(binding[key]["path"]), binding[key]["sha256"], deadline)
        verify(binary, BINARY_SHA256, deadline)
        verify(binary.parent / "libov_msckf_lib.so", LIBRARY_SHA256, deadline)
        verify(args.binding, args.binding_sha256, deadline)
        if archive_identity(ARCHIVE) != archive_stat:
            raise ValueError("Original archive changed after member reconciliation")
        if tree_bytes(root) > MAX_DERIVATIVE_BYTES:
            raise ValueError("Combined original derivative cap exceeded")
        integrity = execution_integrity(result["cases"], result["candidate_batch_within_budget"])
        if not integrity:
            for record in result["cases"]:
                record["aggregate"]["diagnostic_seed_recovery"] = False
        result.update(status="completed-diagnostics" if integrity else "failed", no_children_remaining=True,
                      candidate_failures=sum(row["execution"]["status"] != "exited" for row in result["cases"]),
                      all_six_candidates_started=all(row["execution"]["started"] is True for row in result["cases"]),
                      execution_integrity=integrity,
                      reference_sha256=digest(truth_path, deadline), derivative_bytes=tree_bytes(root))
    except Exception as error:
        if result.get("sensor_phase", {}).get("ended_host_monotonic_s") is None and "sensor_phase" in result:
            ended = time.monotonic()
            result["sensor_phase"].update(ended_host_monotonic_s=ended,
                                         wall_s=ended - sensor_phase_started,
                                         within_budget=ended <= sensor_phase_deadline,
                                         phase_completed=False)
        result.update(status="failed", failure_type=type(error).__name__, failure=str(error), execution_integrity=False)
    finally:
        terminal = publish_terminal(result_path, result, started)
    return 0 if terminal["status"] == "completed-diagnostics" and terminal["whole_stage_within_budget"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
