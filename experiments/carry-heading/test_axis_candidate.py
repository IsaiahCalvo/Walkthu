import copy
import json
import math
import unittest

from axis_candidate import (HorizontalAxisCandidate, axis_fixtures, horizontal_packet,
                            run_axis_fixtures)


class AxisTests(unittest.TestCase):
    def candidate(self, fixture_index=0):
        item = axis_fixtures()[fixture_index]
        candidate = HorizontalAxisCandidate()
        for event in item["packets"]:
            candidate.accept(event)
        return candidate

    def estimate(self, candidate, source_ms=1980, clock="fixture-monotonic-ms", receipt=1985):
        return candidate.estimate(source_ms, clock, receipt)

    def test_qualified_attitude_compensates_fixture_phone_swivel(self):
        fixed, swivel = (self.estimate(self.candidate(index)) for index in (0, 1))
        for a, b in zip(fixed["axis_hypotheses_rad"], swivel["axis_hypotheses_rad"]):
            self.assertAlmostEqual(a, b)
        self.assertAlmostEqual(fixed["axis_hypotheses_rad"][1] -
                               fixed["axis_hypotheses_rad"][0], math.pi)

    def test_true_world_motion_axis_turn_changes_both_hypotheses(self):
        result = self.estimate(self.candidate(2))
        self.assertAlmostEqual(result["axis_hypotheses_rad"][0], math.pi / 2)
        self.assertIsNone(result["walking_heading_rad"])
        self.assertIsNone(result["position_m"])

    def test_zero_and_isotropic_windows_abstain(self):
        expected = ("insufficient_dynamic_energy", "no_dominant_horizontal_axis")
        for index, reason in zip((3, 4), expected):
            result = self.estimate(self.candidate(index))
            self.assertIsNone(result["axis_hypotheses_rad"])
            self.assertEqual(result["reason"], reason)

    def test_pca_axis_cannot_prove_that_person_is_walking(self):
        walking = self.estimate(self.candidate(0))
        shaking = self.estimate(self.candidate(5))
        self.assertEqual(walking, shaking)
        self.assertIsNone(shaking["walking_heading_rad"])

    def test_forward_and_reverse_acceleration_have_the_same_axis(self):
        candidate = HorizontalAxisCandidate()
        for event in axis_fixtures()[0]["packets"]:
            packet = copy.deepcopy(event)
            packet["linear_acceleration_world_xy_mps2"] = [
                -value for value in packet["linear_acceleration_world_xy_mps2"]]
            candidate.accept(packet)
        self.assertEqual(self.estimate(self.candidate(0)), self.estimate(candidate))

    def test_raw_device_xyz_and_unqualified_gravity_are_rejected(self):
        for overrides in ({"frame_qualified": False}, {"gravity_removed": False},
                          {"tracking": "lost"}, {"linear_acceleration_world_xy_mps2": [float("nan"), 0]}):
            candidate = self.candidate()
            candidate.accept(horizontal_packet(100, [1, 0], **overrides))
            result = self.estimate(candidate, source_ms=2000, receipt=2005)
            self.assertIsNone(result["axis_hypotheses_rad"])
            self.assertEqual(result["sample_count"], 0)

    def test_reset_frames_epochs_clocks_and_gaps_do_not_mix_covariance(self):
        for overrides in ({"frame_id": "other-world"}, {"epoch": "relocalized"},
                          {"source_clock": "other-clock"}, {"source_ms": 4000, "received_ms": 4005}):
            candidate = self.candidate()
            event = horizontal_packet(100, [1, 0], **overrides)
            candidate.accept(event)
            result = self.estimate(candidate, event["source_ms"], event["source_clock"], event["received_ms"])
            self.assertEqual(result["sample_count"], 1)
            self.assertIsNone(result["axis_hypotheses_rad"])

    def test_future_acquisition_and_delivery_are_excluded(self):
        candidate = self.candidate()
        self.assertEqual(self.estimate(candidate, source_ms=100, receipt=105)["sample_count"], 6)
        self.assertEqual(self.estimate(candidate, receipt=105)["sample_count"], 6)
        self.assertIsNone(self.estimate(candidate, receipt=105)["axis_hypotheses_rad"])

    def test_query_clock_mismatch_and_stale_windows_abstain(self):
        self.assertEqual(self.estimate(self.candidate(), clock="unknown")["sample_count"], 0)
        result = self.estimate(self.candidate(), source_ms=2300, receipt=2305)
        self.assertEqual(result["reason"], "stale_world_acceleration")
        self.assertIsNone(result["axis_hypotheses_rad"])

    def test_duplicate_native_and_out_of_order_receipts_cannot_increase_evidence(self):
        candidate = self.candidate()
        duplicate = horizontal_packet(99, [500, 500], received_ms=1990)
        candidate.accept(duplicate)
        candidate.accept(horizontal_packet(100, [500, 500], received_ms=1980))
        result = self.estimate(candidate)
        self.assertEqual(result["sample_count"], 100)
        self.assertEqual(result["rejections"], 2)
        self.assertAlmostEqual(result["axis_hypotheses_rad"][0], 0)

    def test_constant_bias_removed_before_covariance_and_outputs_are_copied(self):
        candidate = HorizontalAxisCandidate()
        for event in axis_fixtures()[0]["packets"]:
            packet = copy.deepcopy(event)
            packet["linear_acceleration_world_xy_mps2"][0] += 15
            packet["linear_acceleration_world_xy_mps2"][1] += 20
            candidate.accept(packet)
            packet["linear_acceleration_world_xy_mps2"][0] = 999
        self.assertAlmostEqual(self.estimate(candidate)["axis_hypotheses_rad"][0], 0)

    def test_axis_fixture_run_is_deterministic(self):
        self.assertEqual(run_axis_fixtures(), run_axis_fixtures())

    def test_finite_inputs_overflowing_means_squares_or_sums_fail_unknown(self):
        # No arbitrary sensor ceiling: reject unrepresentable derived moments.
        windows = ([1e308] * 20,
                   [1e308, -1e308] * 10,
                   [5e153, -5e153] * 10)
        for values in windows:
            with self.subTest(first=values[0]):
                candidate = HorizontalAxisCandidate()
                for index, value in enumerate(values):
                    candidate.accept(horizontal_packet(index, [value, value]))
                result = candidate.estimate(380, "fixture-monotonic-ms", 385)
                self.assertEqual(result["reason"], "numeric_overflow")
                self.assertIsNone(result["axis_hypotheses_rad"])
                self.assertIsNone(result["rms_mps2"])
                self.assertIsNone(result["anisotropy"])
                json.dumps(result, allow_nan=False)

    def test_constructor_rejects_invalid_numeric_thresholds(self):
        for name in ("window_ms", "min_rms", "max_age_ms", "max_gap_ms"):
            for value in (0, -1, float("nan"), float("inf"), True, "1", 10 ** 1000):
                with self.subTest(name=name, value=str(value)[:20]):
                    with self.assertRaises(ValueError):
                        HorizontalAxisCandidate(**{name: value})
        for value in (1, 0, -1, 2.0, True, float("inf")):
            with self.subTest(min_samples=value):
                with self.assertRaises(ValueError):
                    HorizontalAxisCandidate(min_samples=value)
        for value in (-0.1, 1.1, float("inf"), float("nan"), True, "0.8", 10 ** 1000):
            with self.subTest(min_anisotropy=str(value)[:20]):
                with self.assertRaises(ValueError):
                    HorizontalAxisCandidate(min_anisotropy=value)
        for bound in (0, 1):
            HorizontalAxisCandidate(min_anisotropy=bound, min_samples=2)

    def test_malformed_provenance_clears_axis_without_rolling_back_watermarks(self):
        for bad in (None, {}, {"source_ms": float("nan")},
                    horizontal_packet(100, [1, 0], source_clock=""),
                    horizontal_packet(100, [1, 0], source_ms=10**1000)):
            candidate = self.candidate()
            candidate.accept(bad)
            result = self.estimate(candidate, receipt=2005)
            self.assertIsNone(result["axis_hypotheses_rad"])
            self.assertEqual(result["sample_count"], 0)
            candidate.accept(horizontal_packet(98, [100, 100], received_ms=2006))
            self.assertEqual(self.estimate(candidate, receipt=2006)["sample_count"], 0)

    def test_huge_integer_query_stays_unknown_instead_of_crashing(self):
        self.assertEqual(self.estimate(self.candidate(), source_ms=10**1000)["reason"],
                         "invalid_query_time")


if __name__ == "__main__":
    unittest.main()
