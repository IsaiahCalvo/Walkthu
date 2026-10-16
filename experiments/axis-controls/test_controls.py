import copy
import math
import random
import unittest

from runner import (DURATION_MS, NOISE, Trial, all_trials, canonical, digest, evaluate,
                    family_summary, packets, paired_alias_checks, replay)


class AxisControlTests(unittest.TestCase):
    def test_declared_matrix_is_fixed_and_unique(self):
        trials = all_trials()
        self.assertEqual(len(trials), 420)
        self.assertEqual(len({trial.identity for trial in trials}), 420)
        for name in NOISE:
            self.assertEqual([t.seed for t in trials if t.name == name], list(range(100)))

    def test_activity_labels_are_not_present_in_identical_candidate_packets(self):
        a, b = packets(Trial("nominal_2hz")), packets(Trial("stationary_identical_2hz"))
        self.assertEqual(canonical(a), canonical(b))
        for packet in a:
            self.assertFalse({"activity", "evaluator_label", "walking_heading_rad", "position_m"} & packet.keys())
        labels = [evaluate(Trial(name))["evaluator_label"] for name in ("nominal_2hz", "stationary_identical_2hz")]
        self.assertNotEqual(*labels)

    def test_packet_provenance_and_clock_offset_are_explicit(self):
        for packet in packets(Trial("nominal_2hz")):
            self.assertEqual(packet["received_ms"] - packet["source_ms"], 5)
            self.assertEqual(packet["qualification_tier"], "conditional_synthetic_only")
            for key in ("source_clock", "frame_id", "epoch", "hypothesis_id", "source_sample_id"):
                self.assertTrue(packet[key])

    def test_noise_reproducible_and_reuses_one_stationary_initial_state(self):
        for family, (rho, sigma) in NOISE.items():
            trial = Trial(family, 12)
            a = packets(trial)
            self.assertEqual(digest(a), digest(packets(trial)))
            self.assertNotEqual(digest(a), digest(packets(Trial(family, 13))))
            rng = random.Random(12)
            initial = [sigma[axis] * rng.gauss(0, 1) for axis in (0, 1)]
            second = [rho * initial[axis] + sigma[axis] * math.sqrt(1-rho*rho) * rng.gauss(0, 1) for axis in (0, 1)]
            self.assertEqual(a[0]["linear_acceleration_world_xy_mps2"], initial)
            self.assertEqual(a[1]["linear_acceleration_world_xy_mps2"], second)

    def test_query_denominators_include_warmup_and_disclose_cadence(self):
        for name, all_queries, elapsed_queries, count in (("nominal_2hz", 47, 31, 601),
                                                         ("reference_2hz_10hz", 41, 27, 121)):
            result = evaluate(Trial(name))
            self.assertEqual(result["packet_count"], count)
            for method in result["methods"].values():
                self.assertEqual(method["all"]["queries"], all_queries)
                self.assertEqual(method["elapsed_at_least_4s"]["queries"], elapsed_queries)

    def test_jitter_samples_actual_time_and_never_extends_declared_duration(self):
        a = packets(Trial("jitter_2hz_50hz"))
        self.assertEqual(len(a), 600)
        self.assertEqual([p["source_ms"] for p in a[:4]], [3, 17, 43, 57])
        self.assertLessEqual(a[-1]["source_ms"], DURATION_MS)
        self.assertNotEqual(a[0]["linear_acceleration_world_xy_mps2"], [0.0, 0.0])

    def test_exact_aliases_reproduce_available_unoriented_axes(self):
        for pair in paired_alias_checks():
            self.assertLess(pair["max_negative_sample_error_mps2"], 1e-10)
            for result in pair["methods"].values():
                self.assertTrue(result["query_availability_equal"])
                self.assertGreater(result["compared_axes"], 0)
                self.assertLess(result["maximum_antipodal_difference_rad"], 1e-10)

    def test_prefix_results_are_unchanged_by_later_transient_packets(self):
        events = packets(Trial("damped_ring"))
        prefix = [event for event in events if event["source_ms"] <= 5980]
        _, a = replay(prefix, snapshots=True)
        _, b = replay(events, snapshots=True)
        for method in a:
            self.assertEqual(a[method], b[method][:len(a[method])])
        frozen = copy.deepcopy(a)
        replay(packets(Trial("handling_impulse")))
        self.assertEqual(a, frozen)

    def test_zero_motion_remains_unknown_and_transients_never_emit_signed_heading(self):
        for name in ("zero", "handling_pulse", "dc_step", "handling_impulse", "damped_ring"):
            _, results = replay(packets(Trial(name)), snapshots=True)
            for outputs in results.values():
                for result in outputs:
                    self.assertIsNone(result["walking_heading_rad"])
                    self.assertIsNone(result["position_m"])
                    canonical(result)
                    if name == "zero":
                        self.assertIsNone(result["axis_hypotheses_rad"])

    def test_family_summary_retains_seed_level_unknown_denominators(self):
        trials = [evaluate(Trial("white_anisotropic", seed)) for seed in (0, 1)]
        summary = family_summary(trials)["white_anisotropic"]
        self.assertEqual(summary["trials"], 2)
        for method in summary["methods"].values():
            self.assertEqual(method["queries"], 62)
            self.assertLessEqual(method["axis_available"], 62)
            self.assertLessEqual(method["seed_fraction_min"], method["seed_fraction_median"])
            self.assertLessEqual(method["seed_fraction_median"], method["seed_fraction_max"])

    def test_unknown_trial_and_misapplied_seed_are_rejected(self):
        for trial in (Trial("unknown"), Trial("nominal_2hz", 3), Trial("white_isotropic")):
            with self.assertRaises(ValueError):
                packets(trial)


if __name__ == "__main__":
    unittest.main()
