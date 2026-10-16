"""Authored matrix/protocol/source controls; no benchmark/native/GT input."""
import copy
import hashlib
import json
from pathlib import Path
import tempfile
import time
import unittest
import numpy as np

from diagnostic_contract import (INTRINSIC_COMPONENTS, EXTRINSIC_COMPONENTS, SCALES,
                                 information_proxy, gate_summary)
from process_stream import bounded_packets, process_packets
from source_hooks import HERE, TARGETS, patched_sources


def layout(intrinsic=True, extrinsic=False, nuisance=0):
    columns = []
    for kind, active, names in (("intrinsic", intrinsic, INTRINSIC_COMPONENTS),
                                ("extrinsic", extrinsic, EXTRINSIC_COMPONENTS)):
        if active:
            columns.extend({"kind": kind, "component": name, "camera_id": 0} for name in names)
    columns.extend({"kind": "nuisance", "component": "nuisance", "camera_id": None} for _ in range(nuisance))
    return columns


def design(intrinsic=True, extrinsic=False, nuisance=0):
    scales = (list(SCALES["intrinsic"]) if intrinsic else []) + (list(SCALES["extrinsic"]) if extrinsic else [])
    matrix = np.eye(len(scales) + nuisance)
    for index, scale in enumerate(scales):
        matrix[:, index] /= scale
    return matrix


def gate_packet(nis=1., rejected=False):
    return {"dof": 2, "nis": nis, "threshold": 5., "upstream_rejected": rejected, "inputs_finite": True}


def counts(accepted=1, rejected=0, short=0, triangulation=0):
    return {"input_features": accepted + rejected + short + triangulation, "short_tracks": short,
            "triangulation_failures": triangulation, "gate_evaluations": accepted + rejected,
            "accepted": accepted, "rejected": rejected}


def stream(update=None):
    common = {"schema": "walkthu-openvins-innovation-v1"}
    context = {"query": 0, "camera_source_ns": "100", "required_raw_bracket_ns": "105"}
    rows = [dict(common, type="start", expected_cameras=1, max_updates=2048, max_bytes=67108864, global_observability_certificate=False,
                 seed_selected=None, native_qualified_positions=0), dict(common, type="camera_begin", **context)]
    if update:
        rows.append(dict(common, type="update", **context, **update))
    rows.extend([dict(common, type="camera_end", **context, updates=int(update is not None)),
                 dict(common, type="finish", cameras=1, updates=int(update is not None), native_qualified_positions=0)])
    return rows


def update_packet():
    return {"update": 0, "counts": counts(), "gates": [gate_packet()], "active": {"intrinsic": True, "extrinsic": False},
            "system_status": "captured", "sigma_pix_sq": 1., "columns": layout(), "jacobian": design().tolist(),
            "target_time_publication": False, "source_to_session_clock_mapping": None}


class DiagnosticControls(unittest.TestCase):
    def proxy(self, matrix, columns=None, variance=1., intrinsic=True, extrinsic=False):
        return information_proxy(np.asarray(matrix).tolist(), layout(intrinsic, extrinsic) if columns is None else columns,
                                 variance, {"intrinsic": intrinsic, "extrinsic": extrinsic})

    def test_zero_design_has_zero_local_information(self):
        result = self.proxy(np.zeros((8, 8)))
        self.assertEqual(result["conditional_rank"], 0)
        self.assertFalse(result["global_observability_certificate"])

    def test_orthogonal_unit_scaled_information_rank_eight(self):
        result = self.proxy(design())
        self.assertEqual(result["conditional_rank"], 8)
        np.testing.assert_allclose(result["singular_values"], np.ones(8))
        self.assertIsNone(result["seed_selected"])
        self.assertFalse(result["metric_provider_qualified"])

    def test_calibration_direction_confounded_by_nuisance_is_removed(self):
        matrix = design(nuisance=1); matrix[:, 8] = matrix[:, 0] * 512
        result = self.proxy(matrix, layout(nuisance=1))
        self.assertEqual(result["conditional_rank"], 7)
        self.assertAlmostEqual(abs(result["weak_directions"][0][0]), 1.)

    def test_nuisance_column_units_do_not_create_information(self):
        matrix = design(nuisance=1); matrix[:, 8] = matrix[:, 0] * 512
        baseline = self.proxy(matrix, layout(nuisance=1))
        for scale in (1e-100, 1e100):
            changed = matrix.copy(); changed[:, 8] *= scale
            result = self.proxy(changed, layout(nuisance=1))
            self.assertEqual(result["conditional_rank"], baseline["conditional_rank"])
            np.testing.assert_allclose(result["singular_values"], baseline["singular_values"], atol=1e-12)

    def test_noise_variance_and_orthogonal_measurement_rotation(self):
        matrix = design(); rotated = matrix[::-1].copy()
        first = self.proxy(matrix); second = self.proxy(rotated, variance=4.)
        np.testing.assert_allclose(second["singular_values"], np.asarray(first["singular_values"]) / 2)
        self.assertEqual(second["conditional_rank"], 8)

    def test_active_extrinsic_block_separate_from_fixed_prior(self):
        result = self.proxy(design(True, True), intrinsic=True, extrinsic=True)
        self.assertEqual(result["conditional_rank"], 14)
        fixed = self.proxy(np.eye(2), layout(False, False, nuisance=2), intrinsic=False)
        self.assertIsNone(fixed["conditional_rank"])
        self.assertEqual(fixed["extrinsics"], "fixed-prior-unexamined")

    def test_rank_tolerance_does_not_promote_tiny_or_confounded_residue(self):
        matrix = design(); matrix[-1, -1] *= 1e-11
        result = self.proxy(matrix)
        self.assertEqual(result["conditional_rank"], 7)
        self.assertEqual(len(result["weak_directions"]), 1)

    def test_absent_duplicate_reordered_and_inactive_columns_rejected(self):
        for mode in ("missing", "duplicate", "reordered", "inactive"):
            columns = layout()
            if mode == "missing": columns.pop()
            elif mode == "duplicate": columns[-1] = copy.deepcopy(columns[0])
            elif mode == "reordered": columns[0], columns[1] = columns[1], columns[0]
            with self.subTest(mode=mode), self.assertRaises(ValueError):
                self.proxy(np.ones((8, len(columns))), columns, intrinsic=mode != "inactive")

    def test_nonfinite_bad_noise_and_resource_bounds_rejected(self):
        for variance in (0, -1, float("nan"), float("inf"), True):
            with self.subTest(variance=variance), self.assertRaises(ValueError): self.proxy(design(), variance=variance)
        invalid = design(); invalid[0, 0] = float("nan")
        with self.assertRaises(ValueError): self.proxy(invalid)
        with self.assertRaises(ValueError): self.proxy(np.zeros((129, 8)))

    def test_original_gate_scalar_and_drop_counters_conserve(self):
        result = gate_summary([gate_packet(), gate_packet(6., True)], counts(1, 1, 2, 3))
        self.assertEqual((result["upstream_accepted"], result["upstream_rejected"]), (1, 1))
        self.assertAlmostEqual(result["nis_per_dof_mean"], 1.75)
        self.assertFalse(result["true_calibration_qualified"])

    def test_inconsistent_original_gate_and_counts_rejected(self):
        with self.assertRaises(ValueError): gate_summary([gate_packet(6., False)], counts())
        wrong = counts(); wrong["input_features"] += 1
        with self.assertRaises(ValueError): gate_summary([gate_packet()], wrong)

    def test_invalid_upstream_nis_is_unknown_not_an_observer_gate_fix(self):
        for nis in (None, -1., float("nan")):
            result = gate_summary([gate_packet(nis)], counts())
            self.assertEqual(result["invalid_original_innovations"], 1)
            self.assertEqual(result["upstream_accepted"], 1)
            self.assertFalse(result["covariance_spd_qualified"])

    def test_complete_source_context_and_zero_update_camera_stay_distinct(self):
        result = process_packets(stream(), time.monotonic() + 5, expected_cameras=1)
        self.assertEqual(result["cameras_without_msckf_update"], 1)
        self.assertEqual(result["updates"], 0)
        self.assertIsNone(result["seed_selected"])

    def test_captured_packet_has_local_rank_without_seed_promotion(self):
        result = process_packets(stream(update_packet()), time.monotonic() + 5, expected_cameras=1)
        self.assertEqual(result["records"][0]["information"]["conditional_rank"], 8)
        self.assertFalse(result["metric_provider_qualified"])
        self.assertFalse(result["global_observability_certificate"])

    def test_stale_target_only_or_unknown_session_context_rejected(self):
        for mode in ("stale", "target-only", "session-claim"):
            rows = stream(update_packet())
            if mode == "stale": rows[2]["query"] = 1
            elif mode == "target-only": rows[1]["required_raw_bracket_ns"] = "100"
            else: rows[2]["source_to_session_clock_mapping"] = 0
            with self.subTest(mode=mode), self.assertRaises(ValueError):
                process_packets(rows, time.monotonic() + 5, expected_cameras=1)

    def test_interrupted_duplicate_footer_and_missing_update_count_rejected(self):
        rows = stream(update_packet())
        variants = [rows[:-1], rows + [rows[-1]], copy.deepcopy(rows)]
        variants[-1][-2]["updates"] = 0
        for variant in variants:
            with self.assertRaises(ValueError): process_packets(variant, time.monotonic() + 5, expected_cameras=1)

    def test_unavailable_jacobian_retains_unknown_rank(self):
        update = update_packet(); update.update(system_status="no-accepted-system", columns=None, jacobian=None)
        result = process_packets(stream(update), time.monotonic() + 5, expected_cameras=1)
        self.assertIsNone(result["records"][0]["information"]["conditional_rank"])
        self.assertIsNone(result["seed_selected"])

    def test_deadline_and_oversized_line_bound(self):
        with self.assertRaises(ValueError): process_packets(stream(), 0, expected_cameras=1)
        with tempfile.TemporaryDirectory() as root:
            path = Path(root) / "packets.jsonl"; path.write_bytes(b"x" * (512 * 1024 + 1))
            with self.assertRaises(ValueError): list(bounded_packets(path, time.monotonic() + 5))

    def test_actual_pinned_source_patch_only_adds_observer_hooks(self):
        pins = json.loads((HERE / "source-pins.json").read_text())
        sources = {}
        for name in TARGETS:
            data = (Path(pins["source_root"]) / name).read_bytes()
            self.assertEqual(hashlib.sha256(data).hexdigest(), pins["primary_source_files"][name])
            sources[name] = data.decode()
        modified = patched_sources(sources)
        # Every original line is retained in order: hooks only, no altered math,
        # option, chi-square comparison, measurement or parser branch.
        for name in TARGETS:
            cursor = iter(modified[name].splitlines())
            for line in sources[name].splitlines():
                self.assertTrue(any(candidate == line for candidate in cursor))
        self.assertIn('diagnostic.gate(chi2, res.rows()', modified[TARGETS[0]])
        self.assertIn('diagnostic.system(Hx_big', modified[TARGETS[0]])

    def test_changed_or_repeated_source_anchor_refuses_overlay(self):
        pins = json.loads((HERE / "source-pins.json").read_text())
        sources = {name: (Path(pins["source_root"]) / name).read_text() for name in TARGETS}
        sources[TARGETS[0]] += '\n#include "UpdaterMSCKF.h"\n'
        with self.assertRaises(ValueError): patched_sources(sources)

    def test_boolean_packet_context_and_header_footer_counters_rejected(self):
        base = stream(update_packet())
        cases = []
        for index, field, value in ((0, "expected_cameras", True), (0, "native_qualified_positions", False),
                                    (0, "max_updates", True), (0, "max_bytes", True),
                                    (2, "query", False), (2, "update", False),
                                    (3, "query", False), (3, "updates", True),
                                    (4, "cameras", True), (4, "updates", True),
                                    (4, "native_qualified_positions", False)):
            rows = copy.deepcopy(base); rows[index][field] = value; cases.append((rows, 1))
        two = copy.deepcopy(base)
        two[0]["expected_cameras"] = 2
        second = copy.deepcopy(base[1:4])
        for row in second:
            row.update(query=1, camera_source_ns="200", required_raw_bracket_ns="205")
        second[1]["update"] = 1
        two[-1].update(cameras=2, updates=2)
        two[-1:-1] = second
        for index in (5, 6):
            rows = copy.deepcopy(two); rows[index]["query"] = True; cases.append((rows, 2))
        for rows, cameras in cases:
            with self.subTest(packet=rows), self.assertRaises(ValueError):
                process_packets(rows, time.monotonic() + 5, expected_cameras=cameras)


if __name__ == "__main__":
    unittest.main()
