"""New public-runtime admission and availability checks; no data opened on import."""
import bisect
import math

from posthoc_runtime_contract import original_attempt_basis

QUERY_COUNT = 601
WARMUP_COUNT = 401
SUFFIX_COUNT = 200
CASES = tuple((fraction, refine) for fraction in (.25, .5, 1.) for refine in (False, True))
ORIGINAL_NATIVE_RECEIPT_SHA256 = "abb8cb086266ecb7d3e791c153d9664d967f2394bee8b96562b6ef0a23a2ce16"
METADATA_METHOD_SHA256 = "2af9e0cbcc6dac47d4480966e88323f1955b8dfc3b945f8e5369099af092fdfb"
BINARY_SHA256 = "7496a530618fc5093dc49045621a554e6a25b77f004307f1494cfafbb27aaab3"
LIBRARY_SHA256 = "21b27f3e6e867eb103c0aeb555b7a6a06c50d9da21945a581f71e4d932213520"
PUBLIC_SOURCE_FILES = frozenset(("public_runtime_contract.py", "public_replay.py", "public_scoring.py", "public_archive.py",
                                 "test_public_runtime.py", "public-runtime-protocol.md"))


def finite_time(value):
    return type(value) in (int, float) and math.isfinite(value) and value >= 0


def valid_hash(value):
    return isinstance(value, str) and len(value) == 64 and all(c in "0123456789abcdef" for c in value)


def validate_metadata_release(binding, metadata, terminal, independent, native, metadata_path):
    """One actual metadata result and its terminal observation must be reviewed.

    The caller hashes these exact JSON snapshots against the explicitly supplied
    external binding. This function never promotes the old failed native stage.
    """
    if (binding.get("schema") != "walkthu-openvins-public-runtime-binding-v1" or
            binding.get("released_for_fixed_six_cases") is not True or
            binding.get("original_native_stage_status") != "failed" or
            binding.get("historical_raw_alias_chain_attestation") is not False or
            binding.get("native_qualified_positions") != 0):
        raise ValueError("Public runtime binding is absent or not explicitly released")
    files = binding.get("public_source_files")
    if not isinstance(files, dict) or set(files) != PUBLIC_SOURCE_FILES or not all(valid_hash(v) for v in files.values()):
        raise ValueError("Exact reviewed public source pins are absent")
    if (metadata.get("status") != "passed" or metadata.get("method_freeze_sha256") != METADATA_METHOD_SHA256 or
            metadata.get("original_receipt_sha256") != ORIGINAL_NATIVE_RECEIPT_SHA256 or
            metadata.get("original_native_stage_status") != "failed" or metadata.get("no_children_remaining") is not True or
            metadata.get("child_processes_started") != 0 or metadata.get("public_data_opened") is not False or
            metadata.get("public_stage_admitted") is not False or metadata.get("native_qualified_positions") != 0 or
            metadata.get("historical_raw_alias_chain_attested") is not False or
            metadata.get("explicit_original_per_file_pre_post_ledger") is not False or
            metadata.get("original_pre_post_canonical_basis") != "original-frozen-wrapper-control-flow" or
            metadata.get("persisted_wall_is_lower_bound") is not True or
            metadata.get("final_postpublication_stdout_observation_required") is not True):
        raise ValueError("A successful current metadata attestation is required before public inputs")
    wall, total = terminal.get("wall_s"), terminal.get("metadata_aggregate_wall_s")
    if (terminal.get("status") != "passed" or terminal.get("within_budget") is not True or
            terminal.get("after_all_terminal_durable_writes") is not True or
            terminal.get("method_freeze_sha256") != METADATA_METHOD_SHA256 or
            terminal.get("original_native_stage_status") != "failed" or terminal.get("public_stage_admitted") is not False or
            terminal.get("receipt") != str(metadata_path) or terminal.get("prior_metadata_wall_s") != 0 or
            not finite_time(wall) or not finite_time(total) or total != wall or total > 120 or
            not finite_time(metadata.get("wall_s")) or metadata["wall_s"] > wall):
        raise ValueError("Actual post-publication metadata timing receipt is absent or over cap")
    dependency = metadata.get("dependency_audit", {})
    if (dependency.get("compile_records") != 36 or dependency.get("link_records") != 2 or
            dependency.get("original_stage_status") != "failed" or dependency.get("cached_records_preserved") is not True or
            dependency.get("historical_raw_alias_chain_attestation") is not False or
            dependency.get("public_stage_admitted") is not False):
        raise ValueError("Completed current compiled closure was not admitted by the separate method")
    expected_review = {
        "schema": "walkthu-openvins-current-metadata-result-review-v1",
        "status": "accepted-current-metadata-only",
        "metadata_receipt_sha256": binding["metadata_receipt"]["sha256"],
        "metadata_terminal_sha256": binding["metadata_terminal"]["sha256"],
        "metadata_method_freeze_sha256": METADATA_METHOD_SHA256,
        "original_native_receipt_sha256": ORIGINAL_NATIVE_RECEIPT_SHA256,
        "original_native_stage_status": "failed",
        "historical_raw_alias_chain_attestation": False,
        "public_stage_admitted": False,
        "native_qualified_positions": 0,
    }
    reviewed = independent.get("public_runtime_admission_basis", independent)
    if not isinstance(reviewed, dict) or any(reviewed.get(key) != value for key, value in expected_review.items()):
        raise ValueError("Independent actual metadata-result review is absent or bound to different evidence")
    original_attempt_basis(native)
    if native.get("binary_sha256") != BINARY_SHA256 or native.get("library_sha256") != LIBRARY_SHA256:
        raise ValueError("Actual original driver/library identity changed")
    return {"metadata_accepted": True, "original_native_stage_status": "failed",
            "original_native_receipt_sha256": ORIGINAL_NATIVE_RECEIPT_SHA256,
            "binary_sha256": BINARY_SHA256, "library_sha256": LIBRARY_SHA256,
            "historical_raw_alias_chain_attestation": False, "native_qualified_positions": 0}


def execution_integrity(cases, batch_within_budget):
    return (len(cases) == 6 and batch_within_budget is True and
            all(row.get("execution", {}).get("started") is True and
                row["execution"].get("within_budget") is True and
                row["execution"].get("no_children_remaining") is True and
                row.get("aggregate", {}).get("status") != "unavailable" and
                row.get("aggregate", {}).get("availability_contract_valid") is True for row in cases))


def first_later_availability(rows, targets, imu_clocks, epoch):
    """A row cannot be available before its first-after-camera raw IMU bracket.

    This audit reports source-prefix availability. It establishes no mapping
    between source acquisition, native host publication or a phone/session clock.
    """
    if (len(targets) != QUERY_COUNT or len(imu_clocks) < 2 or
            any(type(v) is not int for v in targets + imu_clocks) or
            any(a >= b for a, b in zip(targets, targets[1:])) or
            any(a >= b for a, b in zip(imu_clocks, imu_clocks[1:]))):
        raise ValueError("Original exact target/IMU identities are unavailable")
    seen = set()
    imu_ordinals = {ns: ordinal for ordinal, ns in enumerate(imu_clocks)}
    previous_consumed = 0
    invalid = 0
    latched = False
    availability = []
    for row_index, row in enumerate(rows):
        if not isinstance(row, dict):
            raise ValueError("Driver publication is not an object")
        query = row.get("query")
        valid = type(query) is int and query == row_index and 0 <= query < QUERY_COUNT and query not in seen
        if not valid:
            invalid += 1
            latched = True
            availability.append({"row_index": row_index, "query": query,
                                 "input_watermark_contract_valid": False,
                                 "latched_availability_failure": True,
                                 "required_available_source_prefix_ns": None,
                                 "target_time_causal_publication": False,
                                 "source_to_host_or_session_clock_mapping": None})
            continue
        seen.add(query)
        target = targets[query]
        index = bisect.bisect_right(imu_clocks, target)
        if index >= len(imu_clocks):
            raise ValueError("Original raw prefix lacks a strictly later bracket")
        bracket = imu_clocks[index]
        ingested, consumed = row.get("ingested_imu_count"), row.get("consumed_imu_count")
        raw_consumed = row.get("consumed_max_ns")
        used = int(raw_consumed) if isinstance(raw_consumed, str) and raw_consumed.isascii() and raw_consumed.isdigit() else None
        valid = (row.get("camera_source_ns") == str(target) and row.get("source_epoch_ns") == str(epoch) and
                 type(ingested) is int and ingested == index + 1 and type(consumed) is int and
                 previous_consumed <= consumed <= ingested and row.get("consumed_mapping_unknown") is False and
                 ((consumed == 0 and raw_consumed is None) or
                  (consumed > 0 and used in imu_ordinals and imu_ordinals[used] < ingested and used <= bracket)))
        previous_consumed = consumed if type(consumed) is int else previous_consumed
        if not valid:
            invalid += 1
            latched = True
        availability.append({"row_index": row_index, "query": query, "camera_source_target_ns": str(target),
                             "required_available_source_prefix_ns": str(bracket),
                             "source_lookahead_ns": str(bracket - target),
                             "input_watermark_contract_valid": valid,
                             "latched_availability_failure": latched,
                             "target_time_causal_publication": False,
                             "source_to_host_or_session_clock_mapping": None})
    return {"selected_queries": QUERY_COUNT, "warmup_queries": WARMUP_COUNT,
            "suffix_queries": SUFFIX_COUNT, "emitted_rows": len(rows),
            "missing_query_rows": QUERY_COUNT - len(seen), "invalid_watermark_rows": invalid,
            "latched_availability_failure": latched,
            "all_emitted_rows_have_valid_available_prefix": invalid == 0,
            "target_time_causal_publications": 0, "availability": availability,
            "native_acquisition_qualified": False,
            "limits": ["First strictly later raw IMU bracket is required publication availability",
                       "Camera acquisition target is not target-time causal publication",
                       "No next-camera input or future ground truth is supplied to candidates",
                       "Source acquisition, host receipt and phone/session mapping remain separate/unknown"]}
