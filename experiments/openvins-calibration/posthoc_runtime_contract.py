"""Separate current-identity audit; never changes the original failed method.

The extra branch accepts only executable-link ELF dependencies already covered
by the original canonical runtime manifest. Current alias observations are not
historical alias-chain attestations. No compiler, binary or loader is invoked.
"""
import hashlib
import os
from pathlib import Path
import stat
import struct
import time

from capture_resume_inputs import parse_deps

DRIVER = "walkthu_calibration_driver"
DRIVER_OBJECT = "CMakeFiles/walkthu_calibration_driver.dir/walkthu_calibration_driver.cpp.o"
LIBRARY = "libov_msckf_lib.so"


def check_deadline(deadline):
    if time.monotonic() >= deadline:
        raise ValueError("Inclusive metadata audit deadline exceeded")


def digest(path, deadline):
    check_deadline(deadline)
    if not stat.S_ISREG(Path(path).stat().st_mode):
        raise ValueError("Metadata input is not a regular file")
    value = hashlib.sha256()
    with Path(path).open("rb") as stream:
        while True:
            check_deadline(deadline)
            block = stream.read(65536)
            if not block:
                break
            value.update(block)
    return value.hexdigest()


def identity(path, deadline):
    """Same component-chain semantics as the frozen capture, with a deadline."""
    path = Path(os.path.abspath(path))
    pending = list(path.parts[1:])
    current = Path("/")
    links = []
    while pending:
        check_deadline(deadline)
        current = current / pending.pop(0)
        if current.is_symlink():
            if len(links) >= 40:
                raise ValueError("Metadata symlink chain exceeds bound")
            target = os.readlink(current)
            links.append({"path": str(current), "target": target})
            destination = Path(target) if os.path.isabs(target) else current.parent / target
            pending = list(Path(os.path.abspath(destination)).parts[1:]) + pending
            current = Path("/")
    resolved = path.resolve(strict=True)
    return {"resolved": str(resolved), "sha256": digest(resolved, deadline),
            "bytes": resolved.stat().st_size, "symlinks": links}


def elf_kind(path, expected):
    with Path(path).open("rb") as stream:
        header = stream.read(20)
    if (len(header) != 20 or header[:6] != bytes([127, 69, 76, 70, 2, 1]) or
            struct.unpack("<HH", header[16:20]) != (expected, 62)):
        raise ValueError("Unapproved ELF class, type or machine")


def runtime_pins(manifest):
    pins = {}
    for row in manifest["resolved_elf_closure"].values():
        name, value = row["path"], row["sha256"]
        if (not isinstance(name, str) or not Path(name).is_absolute() or
                os.path.normpath(name) != name or not isinstance(value, str) or
                len(value) != 64 or any(c not in "0123456789abcdef" for c in value)):
            raise ValueError("Malformed original runtime pin")
        if name in pins and pins[name] != value:
            raise ValueError("Conflicting original runtime pin")
        pins[name] = value
    return pins


def admit_runtime_alias(output, path, pins, observed, before_after_basis):
    """Narrow additive branch; original compile/header admission stays closed."""
    if output != DRIVER:
        raise ValueError("Runtime ELF alias is only allowed for executable link")
    if before_after_basis != "original-frozen-wrapper-control-flow":
        raise ValueError("Original pre/post canonical runtime checks are not established")
    canonical = observed["resolved"]
    if str(Path(path).resolve(strict=True)) != canonical:
        raise ValueError("Runtime alias observation names a different canonical file")
    if canonical not in pins or pins[canonical] != observed["sha256"]:
        raise ValueError("Runtime ELF is absent or differs from original canonical pin")
    elf_kind(path, 3)
    return {"raw_path": os.path.abspath(path), "current_identity": observed,
            "basis": "already-frozen-runtime-canonical-ELF",
            "original_pre_post_basis": before_after_basis,
            "explicit_per_file_pre_post_ledger": False,
            "historical_raw_alias_chain_attested": False}


def original_attempt_basis(receipt):
    """Bind the exact successful pre/post call paths while retaining failure.

    Caller must first verify the immutable receipt and all original method hashes.
    This proves execution of the frozen manifest comparisons, not new historical
    per-file observations or historical raw alias identities.
    """
    names = ["dry-run", "driver-compile-link", "actual-loader"] + [
        "smoke-" + str(i) for i in range(6)] + ["post-deps"]
    if (receipt.get("status") != "failed" or receipt.get("frozen_inputs_postcheck") !=
            {"status": "failed", "failure": "Consumed input lacks a pre-stage pin"}):
        raise ValueError("Original terminal dependency failure is not exact")
    processes = receipt.get("processes")
    if not isinstance(processes, list) or [row.get("name") for row in processes] != names:
        raise ValueError("Original pre/post process sequence changed")
    for row in processes:
        if (row.get("status") != "passed" or row.get("started") is not True or
                row.get("exit_code") != 0 or row.get("timed_out") is not False or
                row.get("within_budget") is not True or row.get("no_children_remaining") is not True):
            raise ValueError("Original process did not complete with known cleanup")
    if (receipt.get("within_budget") is not True or receipt.get("no_children_remaining") is not True or
            receipt.get("compiler_started") is not True or receipt.get("public_data_opened") is not False or
            receipt.get("native_qualified_positions") != 0):
        raise ValueError("Original budget, cleanup or no-data boundary changed")
    controls = receipt.get("authored_native_controls", {})
    if controls.get("status") != "passed" or len(controls.get("cases", [])) != 8:
        raise ValueError("Original eight actual parser rejects are incomplete")
    for row in controls["cases"]:
        if (row.get("status") != "passed" or row.get("expected_rejection") is not True or
                row.get("exit_code") != 2 or row.get("timed_out") is not False or
                row.get("termination", {}).get("original_process_group_still_present") is not False):
            raise ValueError("Original actual parser rejection or cleanup changed")
    return "original-frozen-wrapper-control-flow"


def audit_saved_dependencies(text, cache, closure, source, source_pins, prefix,
                             prefix_pins, pins, before_after_basis, observe, deadline):
    """Preserve all original branches; add canonical runtime ELF only last."""
    records = parse_deps(text)
    cached = {**closure["compile_records"], **closure["link_records"]}
    if set(records) != set(cached) | {DRIVER_OBJECT, DRIVER}:
        raise ValueError("Actual completed dependency output set differs")
    for name, row in cached.items():
        if records[name] != row:
            raise ValueError("Cached compile/link dependency record changed")
    aliases = []
    categories = {}
    for output, row in records.items():
        check_deadline(deadline)
        if output not in cached:
            elf_kind(cache / output, 1 if output == DRIVER_OBJECT else 3)
        for name in row["paths"]:
            check_deadline(deadline)
            path = Path(name) if Path(name).is_absolute() else cache / name
            key = os.path.abspath(path)
            actual = observe(path)
            resolved = Path(actual["resolved"])
            if key in closure["files"]:
                if actual != closure["files"][key]:
                    raise ValueError("Pre-stage selected dependency changed")
                category = "selected-prestage-closure"
            elif resolved.is_relative_to(source):
                if source_pins.get(str(resolved.relative_to(source))) != actual["sha256"]:
                    raise ValueError("New source dependency lacks its exact original pin")
                category = "original-source-pin"
            elif resolved.is_relative_to(prefix):
                if prefix_pins.get(str(resolved.relative_to(prefix))) != actual["sha256"]:
                    raise ValueError("New prefix dependency lacks its exact original pin")
                category = "original-prefix-pin"
            elif output == DRIVER and path == cache / DRIVER_OBJECT:
                if DRIVER_OBJECT not in records:
                    raise ValueError("Executable input has no driver compile record")
                elf_kind(path, 1)
                category = "actual-new-driver-object"
            else:
                aliases.append(admit_runtime_alias(output, path, pins, actual, before_after_basis))
                category = "separate-predeclared-runtime-canonical-ELF"
            categories[category] = categories.get(category, 0) + 1
    return {"compile_records": sum(name.endswith(".o") for name in records),
            "link_records": sum(name in (LIBRARY, DRIVER) for name in records),
            "dependency_occurrences": sum(len(row["paths"]) for row in records.values()),
            "categories": categories, "new_runtime_alias_observations": aliases,
            "cached_records_preserved": True,
            "historical_cached_header_attestation": False,
            "historical_link_input_attestation": False,
            "historical_raw_alias_chain_attestation": False,
            "original_stage_status": "failed",
            "public_stage_admitted": False, "native_qualified_positions": 0}
