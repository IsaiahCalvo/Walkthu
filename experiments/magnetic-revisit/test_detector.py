import math
import unittest
from dataclasses import replace

from detector import Config, MagneticRevisitDetector, MagneticSample, Provenance


P = Provenance("phone-a", "calibrated-mag", "epoch-1", "device-right-up-out", "boot-1")
PATTERN = (40, 44, 41, 47)


class DetectorTests(unittest.TestCase):
    def setUp(self):
        self.config = Config(cadence_s=1, window_samples=4, stride_samples=4,
                             max_gap_s=1.1, min_separation_s=10)
        self.detector = MagneticRevisitDetector(self.config)

    def feed(self, start, values=PATTERN, provenance=P, vector=False, detector=None):
        detector = detector or self.detector
        results = []
        for i, value in enumerate(values):
            kwargs = {"vector_ut": (0, value, 0)} if vector else {"magnitude_ut": value}
            results.append(detector.ingest(MagneticSample(
                start+i, f"s{start+i}", provenance, raw_timestamp=f"native:{start+i}", **kwargs)))
        return results

    def test_first_visit_and_incomplete_window_abstain(self):
        results = self.feed(0)
        self.assertEqual([r.status for r in results], ["warming_up"]*3 + ["no_match"])
        self.assertFalse(any(r.candidates for r in results))

    def test_revisit_returns_prior_and_current_raw_metadata(self):
        self.feed(0)
        result = self.feed(20)[-1]
        self.assertEqual(result.status, "candidate")
        candidate, = result.candidates
        self.assertEqual((candidate.old.start_s, candidate.old.end_s), (0, 3))
        self.assertEqual((candidate.current.start_s, candidate.current.end_s), (20, 23))
        self.assertEqual(candidate.old.samples[0].raw_timestamp, "native:0")
        self.assertEqual(candidate.current.samples[-1].sample_id, "s23")
        self.assertEqual(candidate.score, 1)

    def test_minimum_separation_uses_whole_window_not_just_endpoint(self):
        self.feed(0)
        result = self.feed(12)[-1]
        self.assertEqual(result.status, "no_match")  # 12 - old end 3 < 10

    def test_eligibility_exact_boundary_is_inclusive(self):
        self.feed(0)
        self.assertEqual(self.feed(13)[-1].status, "candidate")

    def test_future_suffix_cannot_rewrite_prefix(self):
        prefix = self.feed(0)
        before = repr(prefix)
        self.feed(20)
        self.assertEqual(repr(prefix), before)
        self.assertEqual(prefix[-1].status, "no_match")

    def test_orthogonal_vector_rotation_preserves_magnitude(self):
        self.feed(0, vector=True)
        for i, magnitude in enumerate(PATTERN):
            result = self.detector.ingest(MagneticSample(20+i, f"r{i}", P, vector_ut=(0, 0, -magnitude)))
        self.assertEqual(result.status, "candidate")
        self.assertEqual(result.candidates[0].rmse_ut, 0)

    def test_constant_corridors_never_enroll(self):
        self.assertEqual(self.feed(0, (45,)*4)[-1].status, "low_information")
        self.assertEqual(self.feed(20, (45,)*4)[-1].status, "low_information")
        self.assertEqual(self.detector.retained_window_count, 0)

    def test_weak_variation_abstains(self):
        self.assertEqual(self.feed(0, (45,45.2,45.1,45.3))[-1].status, "low_information")

    def test_absolute_offset_is_not_removed(self):
        self.feed(0)
        self.assertEqual(self.feed(20, tuple(v+10 for v in PATTERN))[-1].status, "no_match")

    def test_threshold_and_score_semantics(self):
        self.feed(0)
        result = self.feed(20, tuple(v+1.5 for v in PATTERN))[-1]
        self.assertEqual(result.status, "candidate")
        self.assertEqual(result.candidates[0].score, .5)
        detector = MagneticRevisitDetector(self.config)
        self.feed(0, detector=detector)
        self.assertEqual(self.feed(20, tuple(v+1.50001 for v in PATTERN), detector=detector)[-1].status, "no_match")

    def test_changed_provenance_is_partitioned(self):
        for field in ("device_id", "sensor_id", "calibration_id", "frame_id", "clock_id"):
            with self.subTest(field=field):
                detector = MagneticRevisitDetector(self.config)
                self.feed(0, detector=detector)
                result = self.feed(20, provenance=replace(P, **{field:"changed"}), detector=detector)[-1]
                self.assertEqual(result.status, "no_match")

    def test_provenance_change_mid_window_restarts(self):
        self.feed(0, PATTERN[:2])
        result = self.feed(2, PATTERN[:2], provenance=replace(P, calibration_id="new"))[-1]
        self.assertEqual(result.status, "warming_up")

    def test_raw_or_unknown_provenance_rejected(self):
        for p in (replace(P, calibrated=False), replace(P, calibration_id=""), replace(P, unit="nT")):
            result = self.feed(0, provenance=p, detector=MagneticRevisitDetector(self.config))[-1]
            self.assertEqual(result.status, "invalid")

    def test_gap_does_not_build_a_window_across_missing_samples(self):
        self.feed(0, PATTERN[:2])
        result = self.feed(10, PATTERN[:2])[-1]
        self.assertEqual(result.status, "warming_up")

    def test_nonfinite_or_negative_magnitude_breaks_continuity(self):
        for value in (float("nan"), float("inf"), -1, True):
            detector = MagneticRevisitDetector(self.config)
            self.feed(0, PATTERN[:2], detector=detector)
            self.assertEqual(detector.ingest(MagneticSample(2, "bad", P, magnitude_ut=value)).status, "invalid")
            self.assertEqual(self.feed(3, PATTERN[:2], detector=detector)[-1].status, "warming_up")

    def test_duplicate_out_of_order_and_nonfinite_time_rejected(self):
        self.feed(0)
        for t in (3, 2, float("nan"), float("inf")):
            self.assertEqual(self.detector.ingest(MagneticSample(t, "bad", P, magnitude_ut=45)).status, "invalid")

    def test_invalid_vector_and_dual_values_rejected(self):
        for kwargs in ({"vector_ut": (1, 2)}, {"vector_ut": (1, math.nan, 2)},
                       {"vector_ut": (1,2,3), "magnitude_ut": 45}, {}):
            d = MagneticRevisitDetector(self.config)
            self.assertEqual(d.ingest(MagneticSample(0, "bad", P, **kwargs)).status, "invalid")

    def test_input_vector_mutation_does_not_rewrite_history(self):
        vector = [40,0,0]
        self.detector.ingest(MagneticSample(0, "a", P, vector_ut=vector))
        vector[0] = 999
        for t, value in enumerate(PATTERN[1:], 1):
            result = self.detector.ingest(MagneticSample(t, str(t), P, magnitude_ut=value))
        self.assertEqual(result.current.samples[0].vector_ut, (40,0,0))

    def test_multiple_distinct_prior_visits_are_ambiguous(self):
        self.feed(0)
        self.feed(20)
        result = self.feed(40)[-1]
        self.assertEqual(result.status, "ambiguous")
        self.assertEqual(result.matching_visit_groups, 2)
        self.assertEqual(result.candidates, ())

    def test_overlapping_old_windows_are_one_visit_group(self):
        detector = MagneticRevisitDetector(replace(self.config, stride_samples=1, max_rmse_ut=2.5))
        self.feed(0, (40,42,44,46,48), detector=detector)
        result = self.feed(20, (40,42,44,46), detector=detector)[-1]
        self.assertEqual(result.status, "candidate")
        self.assertEqual(result.matching_visit_groups, 1)
        self.assertIs(result.current_window, result.current)

    def test_skipped_input_has_no_decision_window(self):
        result = self.detector.ingest(MagneticSample(0, "first", P, magnitude_ut=40))
        self.assertIsNone(result.current_window)

    def test_duplicate_nonconstant_corridor_can_still_false_match(self):
        # Two places with identical informative magnitude sequences are
        # observationally indistinguishable. This test preserves that failure.
        self.feed(0)
        self.assertEqual(self.feed(20)[-1].status, "candidate")

    def test_bounded_eviction_can_forget_a_real_revisit(self):
        detector = MagneticRevisitDetector(replace(self.config, max_index_windows=2))
        self.feed(0, detector=detector)
        self.feed(20, tuple(v+10 for v in PATTERN), detector=detector)
        self.feed(40, tuple(v+20 for v in PATTERN), detector=detector)
        self.assertEqual(detector.retained_window_count, 2)
        self.assertEqual(self.feed(60, detector=detector)[-1].status, "no_match")

    def test_causal_downsampling_does_not_retain_future_samples(self):
        first = self.detector.ingest(MagneticSample(0, "first", P, magnitude_ut=40))
        skipped = self.detector.ingest(MagneticSample(.5, "skipped", P, magnitude_ut=999))
        self.assertEqual(first.status, "warming_up")
        self.assertEqual(skipped.status, "rate_limited")
        for t,value in enumerate(PATTERN[1:],1):
            result = self.detector.ingest(MagneticSample(t, str(t), P, magnitude_ut=value))
        self.assertEqual(result.current.magnitudes_ut, PATTERN)

    def test_malformed_configuration_fails_early(self):
        for kwargs in ({"cadence_s":0}, {"min_separation_s":math.nan},
                       {"window_samples":2}, {"stride_samples":17},
                       {"max_index_windows":0}, {"max_gap_s":.1}):
            with self.subTest(kwargs=kwargs), self.assertRaises(ValueError):
                Config(**kwargs)


if __name__ == "__main__":
    unittest.main()
