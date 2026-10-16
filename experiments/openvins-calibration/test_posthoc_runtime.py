"""Authored source controls only; no original binary or public data paths."""
import copy
import hashlib
from pathlib import Path
import tempfile
import time
import unittest

from attest_driver_metadata import attempt_receipts, previous_wall, terminal_publication
from posthoc_runtime_contract import (DRIVER, DRIVER_OBJECT, LIBRARY, admit_runtime_alias,
                                     audit_saved_dependencies, digest, identity,
                                     original_attempt_basis, runtime_pins)


def elf(kind=3):
    return bytes([127, 69, 76, 70, 2, 1]) + bytes(10) + kind.to_bytes(2, "little") + (62).to_bytes(2, "little")


class CanonicalRuntimeAdmission(unittest.TestCase):
    def fixture(self, root):
        canonical = root / "runtime/libauthored.so.1.2"
        canonical.parent.mkdir()
        canonical.write_bytes(elf() + b"authored")
        alias = root / "runtime/libauthored.so.1"
        alias.symlink_to(canonical.name)
        return canonical, alias, {str(canonical): hashlib.sha256(canonical.read_bytes()).hexdigest()}

    def test_current_alias_to_existing_canonical_pin_is_allowed_without_history_claim(self):
        with tempfile.TemporaryDirectory() as t:
            canonical, alias, pins = self.fixture(Path(t))
            observed = identity(alias, time.monotonic() + 2)
            result = admit_runtime_alias(DRIVER, alias, pins, observed, "original-frozen-wrapper-control-flow")
            self.assertEqual(result["current_identity"]["resolved"], str(canonical))
            self.assertFalse(result["historical_raw_alias_chain_attested"])
            self.assertFalse(result["explicit_per_file_pre_post_ledger"])

    def test_compile_or_library_link_cannot_use_runtime_alias_escape(self):
        with tempfile.TemporaryDirectory() as t:
            _, alias, pins = self.fixture(Path(t))
            observed = identity(alias, time.monotonic() + 2)
            for output in (DRIVER_OBJECT, LIBRARY, "unknown.o"):
                with self.assertRaisesRegex(ValueError, "only allowed"):
                    admit_runtime_alias(output, alias, pins, observed, "original-frozen-wrapper-control-flow")

    def test_unlisted_canonical_mismatched_content_and_forged_observation_fail(self):
        with tempfile.TemporaryDirectory() as t:
            canonical, alias, pins = self.fixture(Path(t))
            observed = identity(alias, time.monotonic() + 2)
            for expected, actual in (({}, observed), ({str(canonical): "0" * 64}, observed),
                                     (pins, {**observed, "resolved": str(canonical.parent / "other.so")})):
                with self.assertRaises(ValueError):
                    admit_runtime_alias(DRIVER, alias, expected, actual, "original-frozen-wrapper-control-flow")
            canonical.write_bytes(elf() + b"changed")
            with self.assertRaises(ValueError):
                admit_runtime_alias(DRIVER, alias, pins, identity(alias, time.monotonic() + 2), "original-frozen-wrapper-control-flow")

    def test_header_non_elf_wrong_type_and_missing_original_basis_fail(self):
        with tempfile.TemporaryDirectory() as t:
            root = Path(t)
            for data in (b"#pragma once\n", elf(1)):
                file = root / "not-runtime.h"
                file.write_bytes(data)
                observed = identity(file, time.monotonic() + 2)
                with self.assertRaisesRegex(ValueError, "ELF"):
                    admit_runtime_alias(DRIVER, file, {str(file): observed["sha256"]}, observed, "original-frozen-wrapper-control-flow")
            _, alias, pins = self.fixture(root)
            with self.assertRaisesRegex(ValueError, "pre/post"):
                admit_runtime_alias(DRIVER, alias, pins, identity(alias, time.monotonic() + 2), "invented-ledger")

    def test_alias_to_unlisted_file_with_same_bytes_is_not_promoted(self):
        with tempfile.TemporaryDirectory() as t:
            root = Path(t)
            canonical, alias, pins = self.fixture(root)
            other = root / "runtime/unlisted.so"
            other.write_bytes(canonical.read_bytes())
            alias.unlink()
            alias.symlink_to(other.name)
            with self.assertRaises(ValueError):
                admit_runtime_alias(DRIVER, alias, pins, identity(alias, time.monotonic() + 2), "original-frozen-wrapper-control-flow")

    def test_deadline_and_malformed_runtime_pin_fail_closed(self):
        with tempfile.TemporaryDirectory() as t:
            file = Path(t) / "tiny"
            file.write_bytes(b"authored")
            with self.assertRaisesRegex(ValueError, "deadline"):
                digest(file, time.monotonic() - 1)
        for row in ({"path": "relative", "sha256": "0" * 64},
                    {"path": "/canonical.so", "sha256": "bad"}):
            with self.assertRaises(ValueError):
                runtime_pins({"resolved_elf_closure": {"authored": row}})


class SavedMetadataGuards(unittest.TestCase):
    def test_original_failed_status_and_pre_post_sequence_are_preserved(self):
        names = ["dry-run", "driver-compile-link", "actual-loader"] + ["smoke-" + str(i) for i in range(6)] + ["post-deps"]
        receipt = {"status": "failed", "frozen_inputs_postcheck": {"status": "failed", "failure": "Consumed input lacks a pre-stage pin"},
                   "processes": [{"name": name, "status": "passed", "started": True, "exit_code": 0, "timed_out": False,
                                  "within_budget": True, "no_children_remaining": True} for name in names],
                   "within_budget": True, "no_children_remaining": True, "compiler_started": True,
                   "public_data_opened": False, "native_qualified_positions": 0,
                   "authored_native_controls": {"status": "passed", "cases": [{"status": "passed", "expected_rejection": True,
                       "exit_code": 2, "timed_out": False, "termination": {"original_process_group_still_present": False}} for _ in range(8)]}}
        original = copy.deepcopy(receipt)
        self.assertEqual(original_attempt_basis(receipt), "original-frozen-wrapper-control-flow")
        self.assertEqual(receipt, original)
        for key, value in (("status", "passed"), ("public_data_opened", True), ("no_children_remaining", None)):
            altered = copy.deepcopy(receipt)
            altered[key] = value
            with self.assertRaises(ValueError):
                original_attempt_basis(altered)
        receipt["processes"] = receipt["processes"][:-1]
        with self.assertRaises(ValueError):
            original_attempt_basis(receipt)

    def test_history_never_resets_failed_wall_or_unknown_started_state(self):
        self.assertEqual(previous_wall([]), 0)
        for row in ({"status": "pending", "audit_started": False, "wall_s": 1},
                    {"status": "failed", "audit_started": False, "wall_s": True},
                    {"status": "failed", "audit_started": False, "wall_s": float("inf")},
                    {"status": "failed", "audit_started": None, "wall_s": 1},
                    {"status": "passed", "audit_started": True, "wall_s": 1},
                    {"status": "failed", "audit_started": False, "wall_s": 2.5}):
            with self.assertRaises(ValueError):
                previous_wall([row])

    def test_missing_nonregular_symlink_and_pending_attempt_receipts_are_unknown(self):
        with tempfile.TemporaryDirectory() as t:
            parent = Path(t)
            old = parent / "orphan"
            old.mkdir()
            deadline = time.monotonic() + 2
            with self.assertRaisesRegex(ValueError, "missing"):
                attempt_receipts(parent, deadline)
            receipt = old / "receipt.json"
            receipt.mkdir()
            with self.assertRaisesRegex(ValueError, "nonregular"):
                attempt_receipts(parent, deadline)
            receipt.rmdir()
            target = old / "actual.json"
            target.write_text("{}")
            receipt.symlink_to(target.name)
            with self.assertRaises(ValueError):
                attempt_receipts(parent, deadline)
            receipt.unlink()
            receipt.write_text("{}")
            self.assertEqual(attempt_receipts(parent, deadline), [receipt])
            pending = receipt.with_suffix(".pending")
            pending.write_text("uncommitted")
            with self.assertRaisesRegex(ValueError, "pending"):
                attempt_receipts(parent, deadline)

    def test_slow_final_durable_write_cannot_return_a_budget_pass(self):
        now = [119.0]
        published = []

        def publish(_path, row):
            published.append(copy.deepcopy(row))
            now[0] += 3.0

        terminal = terminal_publication(Path("unused-authored-path"), {"status": "passed"},
                                        0.0, 0.0, lambda: now[0], publish)
        self.assertEqual(terminal["status"], "failed")
        self.assertFalse(terminal["within_budget"])
        self.assertEqual(terminal["wall_s"], 125.0)
        self.assertEqual(published[-1]["status"], "failed")
        self.assertEqual(published[-1]["wall_s"], 122.0)
        self.assertTrue(published[-1]["persisted_wall_is_lower_bound"])
        self.assertTrue(terminal["after_all_terminal_durable_writes"])

    def test_terminal_observation_includes_fast_durable_publication(self):
        now = [10.0]

        def publish(_path, _row):
            now[0] += 0.25

        terminal = terminal_publication(Path("unused-authored-path"), {"status": "passed"},
                                        0.0, 0.0, lambda: now[0], publish)
        self.assertTrue(terminal["within_budget"])
        self.assertEqual(terminal["wall_s"], 10.25)
        self.assertFalse(terminal["public_stage_admitted"])

    def test_selected_mismatch_never_falls_through_to_runtime_allowance(self):
        with tempfile.TemporaryDirectory() as t:
            root = Path(t)
            for name, kind in (("cached.o", 1), (LIBRARY, 3), (DRIVER_OBJECT, 1), (DRIVER, 3)):
                file = root / name
                file.parent.mkdir(parents=True, exist_ok=True)
                file.write_bytes(elf(kind))
            header = root / "header.h"
            header.write_text("old")
            selected = identity(header, time.monotonic() + 2)
            cached = {"declared_count": 1, "object_mtime_ns": 1, "status": "VALID", "paths": [str(header)]}
            closure = {"compile_records": {"cached.o": cached}, "link_records": {}, "files": {str(header): selected}}
            text = f"cached.o: #deps 1, deps mtime 1 (VALID)\n    {header}\n{DRIVER_OBJECT}: #deps 1, deps mtime 2 (VALID)\n    {header}\n{DRIVER}: #deps 1, deps mtime 3 (VALID)\n    {root / DRIVER_OBJECT}\n"
            header.write_text("changed")
            deadline = time.monotonic() + 2
            with self.assertRaisesRegex(ValueError, "selected dependency changed"):
                audit_saved_dependencies(text, root, closure, root / "source", {}, root / "prefix", {}, {},
                                         "original-frozen-wrapper-control-flow", lambda p: identity(p, deadline), deadline)


if __name__ == "__main__":
    unittest.main()
