"""Original authored geometric controls; no reference/sensor files."""
import math
import unittest
from assess import assess, ns, reference_at, interpolate_q, quaternion, rotate, multiply


def pose(t, p, q=(1, 0, 0, 0)):
    return {"t_ns": t, "position": tuple(p), "quaternion": tuple(q)}


class RigidAssessment(unittest.TestCase):
    def test_arbitrary_first_rotation_translation_only(self):
        q = (math.sqrt(0.5), 0, 0, math.sqrt(0.5))
        estimates = [pose(t, [x, 0, 0]) for t, x in [(0, 0), (10, 1), (20, 2)]]
        truth = [pose(t, [5, x+7, -2], q) for t, x in [(0, 0), (10, 1), (20, 2)]]
        result = assess(estimates, truth)
        self.assertLess(result["translation_error_m_excluding_forced_anchor"]["max"], 1e-12)
        self.assertAlmostEqual(result["reference_endpoint_displacement_m"], 2)

    def test_no_oracle_scale_or_future_endpoint_fit(self):
        estimates = [pose(0, [0, 0, 0]), pose(10, [2, 0, 0]), pose(20, [4, 0, 0])]
        truth = [pose(0, [5, 0, 0]), pose(10, [6, 0, 0]), pose(20, [7, 0, 0])]
        result = assess(estimates, truth)
        self.assertAlmostEqual(result["endpoint_translation_error_m"], 2)
        self.assertAlmostEqual(result["endpoint_error_per_reference_path_m"], 1)

    def test_missing_first_reference_never_borrows_later_anchor(self):
        result = assess([pose(0, [0, 0, 0]), pose(10, [1, 0, 0])], [pose(10, [0, 0, 0])])
        self.assertFalse(result["first_candidate_anchor_available"])
        self.assertEqual(result["reference_bracket_available"], 1)
        self.assertEqual(result["scored_queries"], 0)

    def test_no_endpoint_extrapolation(self):
        truth = [pose(10, [0, 0, 0]), pose(20, [1, 0, 0])]
        self.assertIsNone(reference_at(truth, [10, 20], 9))
        self.assertIsNone(reference_at(truth, [10, 20], 21))

    def test_bracket_bound_exact_inclusive(self):
        truth = [pose(0, [0, 0, 0]), pose(20_000_000, [2, 0, 0])]
        actual = reference_at(truth, [0, 20_000_000], 10_000_000)
        self.assertEqual(actual[0]["position"], (1, 0, 0))
        truth[1]["t_ns"] += 1
        self.assertIsNone(reference_at(truth, [0, 20_000_001], 10_000_000))

    def test_large_ns_small_differences_are_exact(self):
        start = ns("1500000000000000000")
        truth = [pose(start, [0, 0, 0]), pose(start+2, [2, 0, 0])]
        self.assertEqual(reference_at(truth, [start, start+2], start+1)[0]["position"], (1, 0, 0))

    def test_sign_equivalent_quaternion_shortest_arc(self):
        q = quaternion([math.sqrt(0.5), 0, 0, math.sqrt(0.5)])
        result = interpolate_q(q, tuple(-v for v in q), 0.5)
        self.assertLess(math.dist(result, q), 1e-12)

    def test_rigid_rotation_composition_preserves_metric_length(self):
        q = quaternion([0.5, 0.5, 0.5, 0.5])
        self.assertAlmostEqual(math.hypot(*rotate(q, (2, 3, 4))), math.sqrt(29))
        self.assertLess(math.dist(multiply(q, (q[0], -q[1], -q[2], -q[3])), (1, 0, 0, 0)), 1e-12)

    def test_missing_reference_gap_not_bridged_for_path(self):
        estimates = [pose(t, [t/1e6, 0, 0]) for t in [0, 10_000_000, 40_000_000]]
        truth = [pose(0, [0, 0, 0]), pose(40_000_000, [40, 0, 0])]
        result = assess(estimates, truth)
        self.assertEqual(result["scored_queries"], 2)
        self.assertEqual(result["consecutive_translation_step_error_m"]["count"], 0)
        self.assertIsNone(result["endpoint_error_per_reference_path_m"])

    def test_stationary_denominator_is_unknown(self):
        result = assess([pose(0, [0, 0, 0]), pose(10, [0, 0, 0])], [pose(0, [5, 0, 0]), pose(10, [5, 0, 0])])
        self.assertIsNone(result["endpoint_error_per_reference_path_m"])

    def test_duplicate_reference_and_target_rejected(self):
        for estimates, truth in [([pose(0, [0, 0, 0])], [pose(0, [0, 0, 0]), pose(0, [1, 0, 0])]),
                                 ([pose(0, [0, 0, 0]), pose(0, [1, 0, 0])], [pose(0, [0, 0, 0])])]:
            with self.assertRaises(ValueError):
                assess(estimates, truth)

    def test_malformed_ns_and_orientation_rejected(self):
        for value in [1, "01", "-1", "9223372036854775808"]:
            with self.assertRaises(ValueError):
                ns(value)
        with self.assertRaises(ValueError):
            quaternion([2, 0, 0, 0])


if __name__ == "__main__":
    unittest.main()
