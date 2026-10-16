"""Authored protocol controls only; no archive, public rows or native process."""
import copy
from pathlib import Path
import unittest
from unittest.mock import patch

import public_replay as entry
import public_runtime_contract as contract


class PublicRuntimeControls(unittest.TestCase):
    def release(self):
        pin = "a" * 64
        binding = {"schema": "walkthu-openvins-public-runtime-binding-v1", "released_for_fixed_six_cases": True,
                   "original_native_stage_status": "failed", "historical_raw_alias_chain_attestation": False,
                   "native_qualified_positions": 0, "public_source_files": dict.fromkeys(contract.PUBLIC_SOURCE_FILES, pin),
                   "metadata_receipt": {"sha256": pin}, "metadata_terminal": {"sha256": "b" * 64}}
        metadata = {"status": "passed", "method_freeze_sha256": contract.METADATA_METHOD_SHA256,
                    "original_receipt_sha256": contract.ORIGINAL_NATIVE_RECEIPT_SHA256,
                    "original_native_stage_status": "failed", "no_children_remaining": True,
                    "child_processes_started": 0, "public_data_opened": False, "public_stage_admitted": False,
                    "native_qualified_positions": 0, "historical_raw_alias_chain_attested": False,
                    "explicit_original_per_file_pre_post_ledger": False,
                    "original_pre_post_canonical_basis": "original-frozen-wrapper-control-flow",
                    "persisted_wall_is_lower_bound": True, "final_postpublication_stdout_observation_required": True,
                    "wall_s": 10, "dependency_audit": {"compile_records": 36, "link_records": 2,
                    "original_stage_status": "failed", "cached_records_preserved": True,
                    "historical_raw_alias_chain_attestation": False, "public_stage_admitted": False}}
        terminal = {"status": "passed", "within_budget": True, "after_all_terminal_durable_writes": True,
                    "method_freeze_sha256": contract.METADATA_METHOD_SHA256, "original_native_stage_status": "failed",
                    "public_stage_admitted": False, "receipt": "/authored/receipt.json", "prior_metadata_wall_s": 0,
                    "wall_s": 11, "metadata_aggregate_wall_s": 11}
        review = {"public_runtime_admission_basis": {
            "schema": "walkthu-openvins-current-metadata-result-review-v1", "status": "accepted-current-metadata-only",
            "metadata_receipt_sha256": pin, "metadata_terminal_sha256": "b" * 64,
            "metadata_method_freeze_sha256": contract.METADATA_METHOD_SHA256,
            "original_native_receipt_sha256": contract.ORIGINAL_NATIVE_RECEIPT_SHA256,
            "original_native_stage_status": "failed", "historical_raw_alias_chain_attestation": False,
            "public_stage_admitted": False, "native_qualified_positions": 0}}
        native = {"binary_sha256": contract.BINARY_SHA256, "library_sha256": contract.LIBRARY_SHA256}
        return [binding, metadata, terminal, review, native, Path("/authored/receipt.json")]

    def validate(self, values):
        with patch.object(contract, "original_attempt_basis"):
            return contract.validate_metadata_release(*values)

    def rows(self):
        targets = [100 + 10 * i for i in range(601)]
        imus = list(range(0, targets[-1] + 6, 5))
        rows = [{"query": i, "camera_source_ns": str(target), "source_epoch_ns": "0",
                 "ingested_imu_count": target // 5 + 2, "consumed_imu_count": i + 1,
                 "consumed_max_ns": str(target), "consumed_mapping_unknown": False}
                for i, target in enumerate(targets)]
        return rows, targets, imus

    def test_exact_nested_current_review_accepts_without_promoting_native(self):
        result = self.validate(self.release())
        self.assertEqual(result["original_native_stage_status"], "failed")
        self.assertFalse(result["historical_raw_alias_chain_attestation"])
        self.assertEqual(result["native_qualified_positions"], 0)

    def test_unreleased_entry_stops_before_metadata_or_archive(self):
        with patch.object(entry, "read_json", return_value={"released_for_fixed_six_cases": False}) as read:
            with self.assertRaises(ValueError):
                entry.load_release(Path("/authored/binding"), "a" * 64, Path("/authored/external"), 1)
        self.assertEqual(read.call_count, 1)

    def test_failed_or_process_or_public_metadata_rejected(self):
        for field, value in (("status", "failed"), ("child_processes_started", 1), ("public_data_opened", True)):
            values = self.release()
            values[1][field] = value
            with self.subTest(field=field), self.assertRaises(ValueError):
                self.validate(values)

    def test_actual_terminal_cap_and_lower_bound_are_required(self):
        for field, value in (("wall_s", 9), ("wall_s", 121), ("after_all_terminal_durable_writes", False)):
            values = self.release()
            values[2][field] = value
            with self.subTest(field=field, value=value), self.assertRaises(ValueError):
                self.validate(values)

    def test_historical_alias_claim_cannot_be_upgraded(self):
        values = self.release()
        values[1]["historical_raw_alias_chain_attested"] = True
        with self.assertRaises(ValueError):
            self.validate(values)

    def test_independent_review_binds_exact_actual_receipts(self):
        values = self.release()
        values[3]["public_runtime_admission_basis"]["metadata_terminal_sha256"] = "c" * 64
        with self.assertRaises(ValueError):
            self.validate(values)

    def test_original_fixed_split_and_first_later_available_prefix(self):
        rows, targets, imus = self.rows()
        result = contract.first_later_availability(rows, targets, imus, 0)
        self.assertEqual((result["selected_queries"], result["warmup_queries"], result["suffix_queries"]), (601, 401, 200))
        self.assertTrue(result["all_emitted_rows_have_valid_available_prefix"])
        self.assertEqual(result["availability"][0]["required_available_source_prefix_ns"], "105")
        self.assertEqual(result["target_time_causal_publications"], 0)
        self.assertIsNone(result["availability"][0]["source_to_host_or_session_clock_mapping"])

    def test_future_consumed_identity_latches_unknown(self):
        rows, targets, imus = self.rows()
        rows[10]["consumed_max_ns"] = str(targets[11])
        result = contract.first_later_availability(rows, targets, imus, 0)
        self.assertEqual(result["invalid_watermark_rows"], 1)
        self.assertTrue(result["availability"][11]["latched_availability_failure"])

    def test_target_only_ingestion_does_not_claim_publication(self):
        rows, targets, imus = self.rows()
        rows[0]["ingested_imu_count"] -= 1
        self.assertFalse(contract.first_later_availability(rows, targets, imus, 0)["all_emitted_rows_have_valid_available_prefix"])

    def test_missing_duplicate_and_counter_reset_stay_unknown(self):
        rows, targets, imus = self.rows()
        rows[500] = copy.deepcopy(rows[501])
        rows[510]["consumed_imu_count"] = 0
        result = contract.first_later_availability(rows, targets, imus, 0)
        self.assertTrue(result["latched_availability_failure"])
        self.assertEqual(result["missing_query_rows"], 1)
        self.assertEqual(result["suffix_queries"], 200)

    def test_six_actual_started_bounded_terminal_cases_required(self):
        cases = [{"execution": {"started": True, "within_budget": True, "no_children_remaining": True},
                  "aggregate": {"availability_contract_valid": True}} for _ in range(6)]
        self.assertTrue(contract.execution_integrity(cases, True))
        self.assertFalse(contract.execution_integrity(cases, False))
        cases[5]["execution"]["started"] = False
        self.assertFalse(contract.execution_integrity(cases, True))
        self.assertFalse(contract.execution_integrity(cases[:5], True))

    def test_final_durable_write_overrun_fails_actual_terminal(self):
        result = {"status": "completed-diagnostics"}
        with patch.object(entry.time, "monotonic", side_effect=[1079, 1081, 1082]), \
                patch.object(entry, "durable_json") as writes, patch("builtins.print"):
            terminal = entry.publish_terminal(Path("/authored/receipt"), result, 0)
        self.assertEqual(writes.call_count, 2)
        self.assertEqual(terminal["status"], "failed")
        self.assertEqual(terminal["whole_stage_wall_s"], 1082)
        self.assertFalse(terminal["whole_stage_within_budget"])


class PublicArchiveControls(unittest.TestCase):
    def fixture(self, root, mode=None):
        import hashlib
        import io
        import json
        import tarfile
        dataset = root / "dataset-room1_512_16"
        stage = root / "stage"
        (stage / "images").mkdir(parents=True)
        bodies = {"mav0/cam0/data.csv": b"authored camera index\n", "mav0/imu0/data.csv": b"authored inertial index\n"}
        images = []
        for i in range(601):
            name = str(i) + ".png"
            body = ("authored image " + str(i)).encode()
            bodies["mav0/cam0/data/" + name] = body
            images.append({"filename": name, "source_ns": str(i), "sha256": hashlib.sha256(body).hexdigest()})
        for name, body in bodies.items():
            path = dataset / name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(body)
        for row in images:
            (stage / "images" / row["filename"]).symlink_to(dataset / "mav0/cam0/data" / row["filename"])
        manifest = stage / "source-images.json"
        manifest.write_text(json.dumps(images))
        staged = {"source_images_manifest_sha256": hashlib.sha256(manifest.read_bytes()).hexdigest(),
                  "camera_source_targets_ns": [str(i) for i in range(601)],
                  "camera_index_sha256": hashlib.sha256(bodies["mav0/cam0/data.csv"]).hexdigest(),
                  "source_imu_index_sha256": hashlib.sha256(bodies["mav0/imu0/data.csv"]).hexdigest()}
        archive_path = root / "fixture.tar"
        with tarfile.open(archive_path, "w:") as archive:
            for name, body in bodies.items():
                info = tarfile.TarInfo(dataset.name + "/" + name)
                if mode == "member-mismatch" and name.endswith("/0.png"):
                    body = b"different archive image"
                if mode == "selected-symlink" and name.endswith("/0.png"):
                    info.type, info.linkname = tarfile.SYMTYPE, "other.png"
                    archive.addfile(info)
                else:
                    info.size = len(body)
                    archive.addfile(info, io.BytesIO(body))
                if mode == "duplicate" and name.endswith("/0.png"):
                    archive.addfile(info, io.BytesIO(body))
            excluded = tarfile.TarInfo(dataset.name + "/mav0/mocap0/data.csv")
            excluded_body = b"excluded authored sentinel!\n"
            excluded.size = len(excluded_body)
            staged["_authored_excluded_range"] = (archive.fileobj.tell() + 512,
                                                  archive.fileobj.tell() + 512 + len(excluded_body))
            archive.addfile(excluded, io.BytesIO(excluded_body))
        return archive_path, dataset, stage, staged

    def reconcile(self, root, mode=None):
        import time
        from public_archive import archive_identity, reconcile_members
        values = self.fixture(root, mode)
        return reconcile_members(*values, time.monotonic() + 10, archive_identity(values[0]))

    def test_exact603_bodies_match_and_excluded_body_never_opened(self):
        import tarfile
        import tempfile
        original = tarfile.TarFile.extractfile
        opened = []

        def selected_only(archive, info):
            opened.append(info.name)
            self.assertNotIn("mocap0", info.name)
            return original(archive, info)

        with tempfile.TemporaryDirectory() as root, patch.object(tarfile.TarFile, "extractfile", autospec=True,
                                                               side_effect=selected_only):
            result = self.reconcile(Path(root))
        self.assertEqual(result["selected_member_bodies_hashed"], 603)
        self.assertEqual(len(opened), 603)
        self.assertEqual(result["unselected_bodies_opened"], 0)
        self.assertFalse(result["extraction_performed"])

    def test_same_tar_does_not_admit_modified_extracted_csv(self):
        import tempfile
        import time
        from public_archive import archive_identity, reconcile_members
        with tempfile.TemporaryDirectory() as root:
            values = self.fixture(Path(root))
            (values[1] / "mav0/imu0/data.csv").write_bytes(b"altered extracted CSV\n")
            with self.assertRaises(ValueError):
                reconcile_members(*values, time.monotonic() + 10, archive_identity(values[0]))

    def test_duplicate_special_and_different_tar_member_rejected(self):
        import tempfile
        for mode in ("duplicate", "selected-symlink", "member-mismatch"):
            with self.subTest(mode=mode), tempfile.TemporaryDirectory() as root, self.assertRaises(ValueError):
                self.reconcile(Path(root), mode)

    def test_archive_drift_after_checksum_identity_rejected(self):
        import tempfile
        import time
        from public_archive import archive_identity, reconcile_members
        with tempfile.TemporaryDirectory() as root:
            values = self.fixture(Path(root))
            before = archive_identity(values[0])
            with values[0].open("ab") as stream:
                stream.write(b"changed after checksum")
            with self.assertRaises(ValueError):
                reconcile_members(*values, time.monotonic() + 10, before)

    def test_metadata_seek_does_not_probe_any_excluded_body_byte(self):
        import tempfile
        import time
        from public_archive import archive_identity, reconcile_members
        original_open = Path.open
        control = self
        with tempfile.TemporaryDirectory() as root:
            values = self.fixture(Path(root))
            excluded_start, excluded_end = values[3]["_authored_excluded_range"]
            identity = archive_identity(values[0])

            class CheckedArchive:
                def __init__(self, stream):
                    self.stream = stream

                def __getattr__(self, key):
                    return getattr(self.stream, key)

                def __enter__(self):
                    return self

                def __exit__(self, *arguments):
                    return self.stream.__exit__(*arguments)

                def read(self, size=-1):
                    start = self.stream.tell()
                    block = self.stream.read(size)
                    control.assertFalse(start < excluded_end and start + len(block) > excluded_start,
                                        "Unselected reference sentinel body byte was read")
                    return block

            def opened(path, *arguments, **keywords):
                stream = original_open(path, *arguments, **keywords)
                return CheckedArchive(stream) if path == values[0] else stream

            with patch.object(Path, "open", autospec=True, side_effect=opened):
                result = reconcile_members(*values, time.monotonic() + 10, identity)
            self.assertEqual(result["selected_member_bodies_hashed"], 603)


if __name__ == "__main__":
    unittest.main()
