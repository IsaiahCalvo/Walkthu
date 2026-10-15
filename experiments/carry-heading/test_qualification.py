import copy
import json
import math
import unittest

from qualification import (NaiveYawBaseline, ObservablePolicy, beginning, fixtures,
                           orient, packet, run_fixture)
from run import run


class QualificationTests(unittest.TestCase):
    def fixture(self, name):
        return next(item for item in fixtures() if item["name"] == name)

    def final(self, name, rigid=False):
        return run_fixture(self.fixture(name), ObservablePolicy(rigid))["final"]

    def test_selected_yaw_and_step_inputs_cannot_distinguish_swivel_from_body_turn(self):
        straight = self.fixture("phone_swivel_person_straight")
        turn = self.fixture("body_turn_with_rigid_phone")
        self.assertEqual(straight["events"], turn["events"])
        self.assertNotEqual(straight["truth_endpoint_m"], turn["truth_endpoint_m"])
        for make in (ObservablePolicy, lambda: ObservablePolicy(True), NaiveYawBaseline):
            self.assertEqual(run_fixture(straight, make())["final"],
                             run_fixture(turn, make())["final"])

    def test_swiveling_phone_breaks_rigid_hypothesis_even_with_known_start_heading(self):
        fixture = self.fixture("phone_swivel_person_straight")
        self.assertAlmostEqual(run_fixture(fixture, ObservablePolicy(True))["endpoint_error_m"],
                               math.sqrt(50))
        self.assertIsNone(run_fixture(fixture, ObservablePolicy())["endpoint_error_m"])

    def test_valid_rigid_hypothesis_can_follow_actual_turn_without_magnetic_input(self):
        fixture = self.fixture("body_turn_with_rigid_phone")
        self.assertTrue(all(item.get("magnetic") == "absent" for item in fixture["events"]
                            if item["kind"] == "orientation"))
        self.assertAlmostEqual(run_fixture(fixture, ObservablePolicy(True))["endpoint_error_m"], 0)

    def test_one_position_fix_and_device_orientation_do_not_register_plan_heading(self):
        result = self.final("one_position_pin_no_heading", True)
        self.assertIsNone(result["position_m"])
        self.assertEqual(result["heading_state"], "unknown")
        self.assertEqual(result["reachability_radius_m"], 5)

    def test_user_initial_heading_alone_does_not_prove_later_walking_direction(self):
        result = self.final("body_turn_with_rigid_phone")
        self.assertIsNone(result["position_m"])
        self.assertEqual(result["last_explicit_fix_m"], [0, 0])
        self.assertEqual(result["reachability_radius_m"], 5)

    def test_stationary_note_taking_does_not_move_position_and_invalidates_carry(self):
        result = self.final("stationary_note_taking", True)
        self.assertEqual(result["position_m"], [0, 0])
        self.assertEqual(result["heading_state"], "unknown")
        self.assertIsNone(self.final("resume_after_stationary_phone_handling", True)["position_m"])

    def test_missing_orientation_and_magnetic_channels_are_distinct(self):
        self.assertIsNone(self.final("orientation_missing", True)["position_m"])
        present = self.final("magnetic_absent_but_relative_orientation_available", True)
        self.assertEqual(present["position_m"], [1, 0])
        self.assertEqual(present["heading_state"], "conditional_rigid_carry")

    def test_frame_epoch_and_clock_changes_invalidate_heading_binding(self):
        for name in ("orientation_frame_reset", "orientation_clock_changes"):
            with self.subTest(name=name):
                result = self.final(name, True)
                self.assertIsNone(result["position_m"])
                self.assertEqual(result["heading_state"], "unknown")

    def test_orientation_gap_invalidates_heading_without_dropping_known_step_distance(self):
        result = self.final("orientation_gap", True)
        self.assertIsNone(result["position_m"])
        self.assertEqual(result["reachability_radius_m"], 1)

    def test_capture_gap_and_pause_do_not_claim_a_finite_motion_bound(self):
        for name in ("capture_gap_restart", "pause_resume_unknown_motion"):
            with self.subTest(name=name):
                result = self.final(name, True)
                self.assertIsNone(result["position_m"])
                self.assertIsNone(result["reachability_radius_m"])

    def test_later_fix_restores_location_forward_without_rewriting_history(self):
        candidate = ObservablePolicy(True)
        first = candidate.accept(packet("position_fix", 0, position_m=[0, 0]))
        candidate.accept(packet("capture_gap", 100))
        lost = candidate.estimate()
        recovered = candidate.accept(packet("position_fix", 200, position_m=[8, 3], radius_m=2))
        self.assertEqual(recovered["position_m"], [8, 3])
        self.assertEqual(recovered["reachability_radius_m"], 2)
        self.assertEqual(first["position_m"], [0, 0])
        self.assertIsNone(lost["position_m"])

    def test_future_acquisition_sample_cannot_supply_past_heading(self):
        candidate = ObservablePolicy(True)
        candidate.accept(dict(orient(100), received_ms=0))
        candidate.accept(packet("position_fix", 1, position_m=[0, 0], walking_heading_rad=0))
        result = candidate.accept(packet("step", 2, distance_m=1))
        self.assertIsNone(result["position_m"])
        self.assertEqual(result["heading_state"], "unknown")

    def test_stale_orientation_does_not_extrapolate_a_heading(self):
        candidate = ObservablePolicy(True)
        for event in beginning():
            candidate.accept(event)
        result = candidate.accept(packet("step", 501, distance_m=1))
        self.assertIsNone(result["position_m"])

    def test_invalid_duplicate_and_out_of_order_observations_are_rejected(self):
        candidate = ObservablePolicy(True)
        candidate.accept(orient(100))
        candidate.accept(dict(orient(100), received_ms=111))
        candidate.accept(dict(orient(99), received_ms=112))
        candidate.accept(dict(orient(102), received_ms=109))
        candidate.accept(dict(orient(103), source_ms=float("nan")))
        self.assertEqual(candidate.estimate()["rejected"], [
            "duplicate_or_out_of_order_orientation", "duplicate_or_out_of_order_orientation",
            "out_of_order_receipt", "invalid_clock_envelope"])

    def test_relative_heading_wrap_and_plan_offset_use_declared_anchor(self):
        candidate = ObservablePolicy(True)
        candidate.accept(orient(0, 179))
        candidate.accept(packet("position_fix", 1, position_m=[0, 0],
                                walking_heading_rad=math.radians(90)))
        candidate.accept(orient(100, -179))
        result = candidate.accept(packet("step", 101, distance_m=1))["position_m"]
        self.assertAlmostEqual(result[0], math.cos(math.radians(92)))
        self.assertAlmostEqual(result[1], math.sin(math.radians(92)))

    def test_magnetic_presence_never_supplies_a_walking_to_plan_transform(self):
        candidate = ObservablePolicy(True)
        candidate.accept(orient(0, magnetic="calibrated"))
        candidate.accept(packet("position_fix", 1, position_m=[0, 0]))
        result = candidate.accept(packet("step", 2, distance_m=1))
        self.assertIsNone(result["position_m"])

    def test_truth_is_evaluator_only_and_never_mutates_candidate_history(self):
        fixture = copy.deepcopy(self.fixture("body_turn_with_rigid_phone"))
        first = run_fixture(fixture, ObservablePolicy(True))
        fixture["truth_endpoint_m"] = [999, -999]
        second = run_fixture(fixture, ObservablePolicy(True))
        self.assertEqual(first["outputs"], second["outputs"])
        self.assertNotEqual(first["endpoint_error_m"], second["endpoint_error_m"])

    def test_deterministic_finite_json_and_fixture_input_hashes(self):
        first = run()
        self.assertEqual(first, run())
        json.dumps(first, allow_nan=False)
        self.assertEqual(first["fixtures"][0]["input_sha256"],
                         first["fixtures"][1]["input_sha256"])
        self.assertFalse(first["field_accuracy_established"])


if __name__ == "__main__":
    unittest.main()
