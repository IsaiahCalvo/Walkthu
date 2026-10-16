"""Proposed separately reviewed metadata-only stage; no child process capability.

Only reads the original receipts, saved logs and current pinned regular files.
An --execute release must follow independent review of this separate freeze.
The original native receipt is never opened for writing or relabelled.
"""
import argparse
import hashlib
import json
import math
import os
from pathlib import Path
import sys
import time
import uuid

from posthoc_runtime_contract import (DRIVER, DRIVER_OBJECT, LIBRARY, audit_saved_dependencies,
                                     check_deadline, digest, elf_kind, identity,
                                     original_attempt_basis, runtime_pins)

HERE = Path(__file__).resolve().parent
MAX_SECONDS = 120
FINAL_RESERVE = 20
MAX_TEXT_BYTES = 8 * 1024**2


def read_text(path, deadline, expected=None):
    check_deadline(deadline)
    if not Path(path).is_file():
        raise ValueError("Metadata text input is not a regular file")
    chunks = []
    count = 0
    with Path(path).open("rb") as stream:
        while True:
            check_deadline(deadline)
            block = stream.read(min(65536, MAX_TEXT_BYTES + 1 - count))
            if not block:
                break
            chunks.append(block)
            count += len(block)
            if count > MAX_TEXT_BYTES:
                raise ValueError("Metadata text exceeds fixed byte cap")
    data = b"".join(chunks)
    if expected is not None and hashlib.sha256(data).hexdigest() != expected:
        raise ValueError("Read metadata snapshot differs from immutable pin")
    return data.decode("utf-8")


def read_json(path, deadline, expected=None):
    return json.loads(read_text(path, deadline, expected))


def write_receipt(path, row):
    pending = path.with_suffix(".pending")
    with pending.open("w") as stream:
        json.dump(row, stream, indent=2, allow_nan=False)
        stream.write("\n")
        stream.flush()
        os.fsync(stream.fileno())
    os.replace(pending, path)
    directory = os.open(path.parent, os.O_RDONLY | os.O_DIRECTORY)
    try:
        os.fsync(directory)
    finally:
        os.close(directory)


def verify(path, expected, deadline):
    if digest(path, deadline) != expected:
        raise ValueError("Pinned metadata or artifact changed: " + str(path))


def previous_wall(rows):
    for row in rows:
        if row.get("status") not in ("failed", "passed"):
            raise ValueError("Prior metadata attempt pending or malformed")
        value = row.get("wall_s")
        if type(value) not in (int, float) or not math.isfinite(value) or value < 0:
            raise ValueError("Prior metadata wall unknown")
        if row.get("audit_started") is not False:
            raise ValueError("Metadata audit already started; no automatic repeat")
    total = sum(row["wall_s"] for row in rows)
    if not math.isfinite(total):
        raise ValueError("Prior metadata wall aggregate overflows")
    if rows:
        # A receipt cannot persist its own final-write completion timestamp.
        # Never charge a later retry from that persisted lower bound. The
        # separate stage is one-shot, including failed preflights.
        raise ValueError("Prior metadata attempt exists; no automatic repeat")
    return total


def attempt_receipts(parent, deadline, current=None):
    """An orphan directory or pending publication is unknown, never absent."""
    receipts = []
    for folder in parent.iterdir():
        check_deadline(deadline)
        if folder.is_symlink() or not folder.is_dir():
            raise ValueError("Unexpected metadata/native attempt directory entry")
        receipt = folder / "receipt.json"
        pending = receipt.with_suffix(".pending")
        if receipt.is_symlink() or not receipt.is_file() or pending.exists() or pending.is_symlink():
            raise ValueError("Attempt directory has missing, nonregular or pending receipt")
        if folder != current:
            receipts.append(receipt)
    return receipts


def terminal_publication(path, result, started, prior, clock=time.monotonic, publish=write_receipt):
    """Observe after durable I/O; terminal stdout is the final timing receipt.

    A persisted timestamp cannot include its own write completion. The file
    explicitly retains a lower bound; the returned observation follows every
    final publication and must accompany it. A late write always fails closed.
    """
    def observed():
        wall = clock() - started
        aggregate = prior + wall if prior is not None else None
        return {"wall_s": wall, "prior_metadata_wall_s": prior,
                "metadata_aggregate_wall_s": aggregate,
                "within_budget": aggregate <= MAX_SECONDS if aggregate is not None else None}

    result.update(observed())
    result.update(persisted_wall_is_lower_bound=True,
                  final_postpublication_stdout_observation_required=True)
    if result["within_budget"] is not True:
        result["status"] = "failed"
    publish(path, result)
    final = observed()
    if final["within_budget"] is not True:
        result.update(final, status="failed", terminal_publication_budget_not_proven=True,
                      terminal_publication_exceeded_cap=final["within_budget"] is False)
        # One bounded correction; its completion is measured in the returned
        # terminal observation, without pretending to have persisted that time.
        publish(path, result)
        final = observed()
    final.update(status=result["status"], after_all_terminal_durable_writes=True,
                 original_native_stage_status="failed", public_stage_admitted=False)
    return final


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--external", type=Path, required=True)
    parser.add_argument("--execute", action="store_true")
    args = parser.parse_args()
    started = time.monotonic()
    external = args.external.resolve()
    parent = external / "driver-metadata-attestations"
    parent.mkdir(exist_ok=True)
    root = parent / str(uuid.uuid4())
    root.mkdir()
    path = root / "receipt.json"
    result = {"status": "pending", "attempt": root.name, "audit_started": False,
              "scope": "Separate current compiled/parser metadata attestation; no process/data runtime",
              "original_native_stage_status": "failed", "no_children_remaining": True,
              "child_processes_started": 0, "public_data_opened": False,
              "native_qualified_positions": 0, "public_stage_admitted": False}
    write_receipt(path, result)
    prior = None
    deadline = started + MAX_SECONDS
    observations = {}
    try:
        if not args.execute:
            raise ValueError("Independent source review and explicit metadata CPU release absent")
        prior = previous_wall([read_json(p, deadline) for p in attempt_receipts(parent, deadline, root)])
        deadline = started + MAX_SECONDS - prior
        if time.monotonic() + FINAL_RESERVE >= deadline:
            raise ValueError("Cumulative metadata allowance exhausted")
        freeze_path = HERE / "posthoc-runtime-freeze.json"
        freeze_text = read_text(freeze_path, deadline)
        freeze = json.loads(freeze_text)
        freeze_digest = hashlib.sha256(freeze_text.encode("utf-8")).hexdigest()
        result["method_freeze_sha256"] = freeze_digest
        if freeze["schema"] != 1 or freeze["max_metadata_stage_s"] != MAX_SECONDS or freeze["final_reserve_s"] != FINAL_RESERVE:
            raise ValueError("Separate metadata method schema or caps differ")
        interpreter = freeze["interpreter"]
        if sys.executable != interpreter["path"] or sys.version != interpreter["version"]:
            raise ValueError("Metadata interpreter path or version differs")
        verify(Path(sys.executable).resolve(), interpreter["resolved_executable_sha256"], deadline)
        verify(Path(interpreter["venv_config"]), interpreter["venv_config_sha256"], deadline)
        for name, expected in freeze["owned_files"].items():
            verify(HERE / name, expected, deadline)
        if str(external) != freeze["external"]:
            raise ValueError("External generation differs from source-reviewed method")
        profile_path = HERE / "driver-completion-freeze.json"
        verify(profile_path, freeze["original_method_freeze_sha256"], deadline)
        profile = read_json(profile_path, deadline, freeze["original_method_freeze_sha256"])
        for name, expected in profile["owned_files"].items():
            verify(HERE / name, expected, deadline)
        if {str(p) for group in ("build-attempts", "resume-attempts")
                for p in attempt_receipts(external / group, deadline)} != {
                    row["path"] for row in profile["prior_receipts"]}:
            raise ValueError("Original native history set changed")
        historical = []
        for row in profile["prior_receipts"]:
            verify(Path(row["path"]), row["sha256"], deadline)
            old = read_json(Path(row["path"]), deadline)
            wall = old.get("wall_s")
            if old.get("status") == "pending" or type(wall) not in (int, float) or not math.isfinite(wall) or wall < 0:
                raise ValueError("Original native history has unknown wall")
            historical.append(wall)
        if sum(historical) != profile["prior_charged_wall_s"]:
            raise ValueError("Original native charged wall changed")
        receipt_path = Path(freeze["native_receipt"])
        if set(attempt_receipts(external / "driver-attempts", deadline)) != {receipt_path}:
            raise ValueError("Driver attempt history differs from single immutable attempt")
        verify(receipt_path, freeze["native_receipt_sha256"], deadline)
        receipt = read_json(receipt_path, deadline, freeze["native_receipt_sha256"])
        result["original_receipt_sha256"] = freeze["native_receipt_sha256"]
        result["original_native_cumulative_wall_s"] = receipt["cumulative_all_native_stages_wall_s"]
        basis = original_attempt_basis(receipt)
        if receipt["driver_freeze_sha256"] != freeze["original_method_freeze_sha256"]:
            raise ValueError("Original attempt used another source method")
        for row in receipt["processes"]:
            verify(receipt_path.parent / (row["name"] + ".log"), row["log_sha256"], deadline)
        for row in receipt["authored_native_controls"]["cases"]:
            verify(receipt_path.parent / "authored-native-controls" / (row["name"] + ".log"), row["log_sha256"], deadline)
        verify(HERE / "results/dependency-audit.json", freeze["canonical_runtime_manifest_sha256"], deadline)
        pins = runtime_pins(read_json(HERE / "results/dependency-audit.json", deadline,
                                      freeze["canonical_runtime_manifest_sha256"]))
        if len(pins) != 205:
            raise ValueError("Original runtime closure size differs")
        capture_path = Path(profile["capture_receipt"])
        verify(capture_path, profile["capture_receipt_sha256"], deadline)
        capture = read_json(capture_path, deadline, profile["capture_receipt_sha256"])
        closure_path = Path(capture["closure"])
        verify(closure_path, capture["closure_sha256"], deadline)
        closure = read_json(closure_path, deadline, capture["closure_sha256"])
        cache = Path(capture["cache"])
        if str(cache) != freeze["cache"]:
            raise ValueError("Compiled cache differs from reviewed generation")
        baseline = read_json(HERE / "results/resume-actual-partial-artifacts.json", deadline)
        for row in baseline["objects"]:
            elf_kind(cache / row["path"], 1)
            verify(cache / row["path"], row["sha256"], deadline)
        if len(baseline["objects"]) != 35:
            raise ValueError("Cached object count differs")
        expected_objects = {row["path"] for row in baseline["objects"]} | {DRIVER_OBJECT}
        actual_objects = set()
        for file in cache.rglob("*.o"):
            check_deadline(deadline)
            if file.is_file():
                actual_objects.add(str(file.relative_to(cache)))
        if actual_objects != expected_objects:
            raise ValueError("Current compiled object set differs")
        for name, expected in capture["cache_descriptors"].items():
            if name not in (".ninja_deps", ".ninja_log"):
                verify(cache / name, expected, deadline)
        records = {}
        action_text = read_text(cache / ".ninja_log", deadline)
        for line in action_text.splitlines():
            if not line or line.startswith("#"):
                continue
            fields = line.split("\t")
            if len(fields) != 5 or fields[3] in records:
                raise ValueError("Current Ninja action records malformed")
            records[fields[3]] = fields
        cached = capture["cached_action_records"]
        if set(records) != set(cached) | {DRIVER_OBJECT, DRIVER} or any(records[p] != row for p, row in cached.items()):
            raise ValueError("Actual driver action set or cached actions changed")
        if records[DRIVER_OBJECT] != receipt["driver_compilation_evidence"]["ninja_action"]:
            raise ValueError("Original actual driver action changed")
        if {name: records[name] for name in (DRIVER_OBJECT, DRIVER)} != freeze["actual_completed_action_records"]:
            raise ValueError("Completed driver compile/link actions differ from method snapshot")
        if set(records) - set(cached) != {DRIVER_OBJECT, DRIVER}:
            raise ValueError("Unexpected new build action")
        for name, expected, kind in ((DRIVER, receipt["binary_sha256"], 3),
                                     (LIBRARY, receipt["library_sha256"], 3),
                                     (DRIVER_OBJECT, receipt["driver_compilation_evidence"]["sha256"], 1)):
            elf_kind(cache / name, kind)
            verify(cache / name, expected, deadline)
        # Observe every selected pre-stage input and every canonical runtime file.
        # These are new current observations, never invented historical ledgers.
        def observe(file):
            key = os.path.abspath(file)
            if key not in observations:
                observations[key] = identity(file, deadline - FINAL_RESERVE)
            return observations[key]
        result["audit_started"] = True
        write_receipt(path, result)
        for name, expected in closure["files"].items():
            if observe(Path(name)) != expected:
                raise ValueError("Selected pre-stage input current identity differs")
        for name, expected in pins.items():
            if observe(Path(name))["sha256"] != expected:
                raise ValueError("Original canonical runtime current bytes differ")
        source_record = read_json(HERE / "results/observer-preparation.json", deadline)
        source = Path(source_record["instrumented_source_directory"]).resolve()
        prefix_record = read_json(HERE / "results/prefix-files-freeze.json", deadline)
        inventory_path = Path(prefix_record["external_inventory"])
        verify(inventory_path, prefix_record["sha256"], deadline)
        prefix = read_json(inventory_path, deadline, prefix_record["sha256"])
        deps = receipt_path.parent / "post-deps.log"
        deps_pin = next(row["log_sha256"] for row in receipt["processes"] if row["name"] == "post-deps")
        deps_text = read_text(deps, deadline, deps_pin)
        result["dependency_audit"] = audit_saved_dependencies(
            deps_text, cache, closure, source, source_record["instrumented_source_hashes"],
            external / "native-prefix", prefix["files"], pins, basis, observe, deadline - FINAL_RESERVE)
        approved_loader = dict(pins)
        approved_loader[str((cache / LIBRARY).resolve())] = receipt["library_sha256"]
        for row in receipt["actual_loaded_runtime"]:
            if approved_loader.get(row["path"]) != row["sha256"] or observe(Path(row["path"]))["sha256"] != row["sha256"]:
                raise ValueError("Saved actual loader target differs from approved current bytes")
        # A final current round detects changes during this metadata stage.
        for name, expected in observations.items():
            if identity(Path(name), deadline) != expected:
                raise ValueError("Current metadata identity changed during attestation")
        verify(receipt_path, freeze["native_receipt_sha256"], deadline)
        verify(cache / DRIVER, receipt["binary_sha256"], deadline)
        if read_text(cache / ".ninja_log", deadline) != action_text:
            raise ValueError("Current action records changed during metadata audit")
        for name, expected in capture["cache_descriptors"].items():
            if name not in (".ninja_deps", ".ninja_log"):
                verify(cache / name, expected, deadline)
        for name, expected in freeze["owned_files"].items():
            verify(HERE / name, expected, deadline)
        for name, expected in profile["owned_files"].items():
            verify(HERE / name, expected, deadline)
        verify(freeze_path, freeze_digest, deadline)
        result.update(status="passed", observed_current_inputs=len(observations),
                      historical_raw_alias_chain_attested=False,
                      original_pre_post_canonical_basis=basis,
                      explicit_original_per_file_pre_post_ledger=False)
    except Exception as error:
        result.update(status="failed", failure_type=type(error).__name__, failure=str(error))
    finally:
        terminal = terminal_publication(path, result, started, prior)
        terminal.update(receipt=str(path), method_freeze_sha256=result.get("method_freeze_sha256"))
        print(json.dumps(terminal, allow_nan=False))
    return 0 if terminal["status"] == "passed" and terminal["within_budget"] is True else 1


if __name__ == "__main__":
    raise SystemExit(main())
