import copy
import json
import math
import unittest

from frequency_axis import CONFIG, FrequencyAxisCandidate


def packet(timestamp, xy, **changes):
    result = dict(source_ms=timestamp, received_ms=timestamp + 5,
                  source_clock="fixture-native", frame_id="fixture-world", epoch="fixture-1",
                  frame_qualified=True, gravity_removed=True, tracking="tracking",
                  qualification_tier="conditional_fixture_not_physical",
                  hypothesis_id="perfect-synthetic-world-transform",
                  linear_acceleration_world_xy_mps2=list(xy))
    result.update(changes)
    return result


def wave(time_ms, axis=0, amplitude=1, frequency=2):
    value = amplitude * math.sin(2 * math.pi * frequency * time_ms / 1000)
    return [value * math.cos(axis), value * math.sin(axis)]


def stream(function=wave, times=None):
    return [packet(timestamp, function(timestamp)) for timestamp in
            (range(0, 4001, 20) if times is None else times)]


def candidate(events=None):
    model = FrequencyAxisCandidate()
    for event in stream() if events is None else events:
        model.accept(event)
    return model


def estimate(model, source=4000, receipt=4005, clock="fixture-native"):
    return model.estimate(source, clock, receipt)


def axis_distance(a, b):
    return abs(math.atan2(math.sin(2 * (a-b)), math.cos(2 * (a-b)))) / 2


class FrequencyAxisTests(unittest.TestCase):
    def assert_unknown(self, output, reason=None):
        self.assertIsNone(output["axis_hypotheses_rad"])
        self.assertIsNone(output["walking_heading_rad"])
        self.assertIsNone(output["position_m"])
        self.assertNotIn("principal_axis_rad", output)
        if reason:
            self.assertEqual(output["reason"], reason)
        json.dumps(output, allow_nan=False)

    def test_fixed_predeclared_parameters_and_output_preserve_conditional_tier(self):
        self.assertEqual(CONFIG["window_ms"], 4000)
        self.assertEqual(CONFIG["frequency_grid_hz"], (1, 1.25, 1.5, 1.75, 2, 2.25, 2.5, 2.75, 3))
        copied = FrequencyAxisCandidate.configuration()
        copied["window_ms"] = 1
        self.assertEqual(CONFIG["window_ms"], 4000)
        result = estimate(candidate())
        self.assertEqual(result["qualification_tier"], "conditional_fixture_not_physical")
        self.assertEqual(result["source_provenance"]["hypothesis_id"], "perfect-synthetic-world-transform")
        self.assertIsNone(result["walking_heading_rad"])
        self.assertIsNone(result["position_m"])

    def test_single_axis_peak_frequency_amplitude_and_antipodal_sign(self):
        axis = 0.7
        result = estimate(candidate(stream(lambda t: wave(t, axis=axis))))
        self.assertEqual(result["reason"], "axis_only_not_walking_direction")
        self.assertEqual(result["peak_frequency_hz"], 2)
        self.assertLess(axis_distance(result["axis_hypotheses_rad"][0], axis), 1e-10)
        self.assertAlmostEqual(result["axis_hypotheses_rad"][1] - result["axis_hypotheses_rad"][0], math.pi)
        self.assertAlmostEqual(result["rms_mps2"], 1/math.sqrt(2), delta=0.01)
        self.assertGreaterEqual(result["anisotropy"], 0.99)

    def test_axis_unchanged_by_sign_reversal(self):
        forward = estimate(candidate())
        reverse = estimate(candidate(stream(lambda t: wave(t, amplitude=-1))))
        self.assertEqual(forward, reverse)

    def test_elliptical_polarization_has_an_axis_circular_does_not(self):
        def ellipse(t, minor):
            phase = 2 * math.pi * 2 * t / 1000
            return [math.sin(phase), minor * math.cos(phase)]
        elliptic = estimate(candidate(stream(lambda t: ellipse(t, 0.2))))
        self.assertIsNotNone(elliptic["axis_hypotheses_rad"])
        self.assertLess(axis_distance(elliptic["axis_hypotheses_rad"][0], 0), 0.01)
        self.assert_unknown(estimate(candidate(stream(lambda t: ellipse(t, 1)))), "no_dominant_band_axis")

    def test_constant_and_linear_drift_and_out_of_band_contamination(self):
        def contaminated(t):
            return [wave(t)[0] + 200 + t * 0.03,
                    -100 - t * 0.02 + 5 * math.sin(2 * math.pi * 6 * t / 1000)]
        result = estimate(candidate(stream(contaminated)))
        self.assertEqual(result["peak_frequency_hz"], 2)
        self.assertLess(axis_distance(result["axis_hypotheses_rad"][0], 0), 0.01)

    def test_two_hz_hand_shaking_is_not_identifiable_as_walking(self):
        walking_packets = stream()
        shaking_packets = copy.deepcopy(walking_packets)
        self.assertEqual(estimate(candidate(walking_packets)), estimate(candidate(shaking_packets)))
        result = estimate(candidate(shaking_packets))
        self.assertIsNotNone(result["axis_hypotheses_rad"])
        self.assertIsNone(result["walking_heading_rad"])
        self.assertIsNone(result["position_m"])

    def test_low_dynamic_energy_and_constant_bias_abstain(self):
        for events in (stream(lambda t: [1, -2]), stream(lambda t: wave(t, amplitude=0.01))):
            self.assert_unknown(estimate(candidate(events)), "insufficient_band_energy")

    def test_out_of_band_only_does_not_pass_energy_gate(self):
        result = estimate(candidate(stream(lambda t: wave(t, frequency=6))))
        self.assert_unknown(result, "insufficient_band_energy")

    def test_declared_band_edges_and_spectral_concentration_gate(self):
        for frequency in (1, 3):
            result = estimate(candidate(stream(lambda t: wave(t, frequency=frequency))))
            self.assertIsNotNone(result["axis_hypotheses_rad"])
            self.assertEqual(result["peak_frequency_hz"], frequency)
        def broad(t):
            return [sum((-1)**index * math.cos(2 * math.pi * frequency * t / 1000)
                        for index, frequency in enumerate(CONFIG["frequency_grid_hz"])), 0]
        result = estimate(candidate(stream(broad)))
        self.assert_unknown(result, "insufficient_spectral_concentration")
        self.assertLess(result["peak_grid_fraction"], 0.3)

    def test_native_jitter_is_used_as_native_time_not_sample_index(self):
        times = [index * 20 + (3 if index % 2 else -3) for index in range(201)]
        events = stream(lambda t: wave(t, axis=1.1), times)
        result = estimate(candidate(events), source=times[-1], receipt=times[-1]+5)
        self.assertEqual(result["peak_frequency_hz"], 2)
        self.assertLess(axis_distance(result["axis_hypotheses_rad"][0], 1.1), 1e-10)

    def test_insufficient_sample_count_coverage_low_cadence_and_staleness(self):
        self.assert_unknown(estimate(candidate(stream(times=range(0, 1001, 20))), source=1000,
                                     receipt=1005), "insufficient_native_coverage")
        self.assert_unknown(estimate(candidate(stream(times=range(0, 4001, 125)))),
                            "insufficient_causal_samples")
        self.assert_unknown(estimate(candidate(), source=4300, receipt=4305), "stale_world_acceleration")
        # Many early clustered points cannot hide inadequate median cadence.
        times = list(range(14)) + list(range(138, 3889, 125))
        self.assert_unknown(estimate(candidate(stream(times=times)), source=3888, receipt=3893),
                            "insufficient_native_cadence")

    def test_dc_step_transient_is_not_a_validated_activity_classifier(self):
        result = estimate(candidate(stream(lambda t: [0 if t < 2000 else 2, 0])))
        # This declared counterexample DOES pass the fixed gates via leakage.
        # Do not tune thresholds after observing it or call availability gait.
        self.assertIsNotNone(result["axis_hypotheses_rad"])
        self.assertEqual(result["peak_frequency_hz"], 1)
        self.assertIsNone(result["walking_heading_rad"])
        self.assertIsNone(result["position_m"])
        self.assertEqual(result, estimate(candidate(stream(lambda t: [0 if t < 2000 else 2, 0]))))
        json.dumps(result, allow_nan=False)

    def test_future_acquisition_and_future_delivery_never_increase_causal_evidence(self):
        events = stream()
        prefix = candidate(events[:151])
        full = candidate(events)
        a, b = estimate(prefix, source=3000, receipt=3005), estimate(full, source=3000, receipt=3005)
        self.assertEqual(a, b)
        delayed = [dict(item, received_ms=item["source_ms"] + 1000) for item in events]
        self.assert_unknown(estimate(candidate(delayed), source=4000, receipt=4005),
                            "stale_world_acceleration")
        self.assertEqual(estimate(candidate(delayed), source=4000, receipt=4005)["sample_count"], 151)

    def test_online_prefix_results_and_prior_snapshots_do_not_change_with_future_motion(self):
        model = candidate()
        snapshot = estimate(model)
        frozen = copy.deepcopy(snapshot)
        future = [packet(t, wave(t, axis=math.pi/2, amplitude=100)) for t in range(4020, 6001, 20)]
        for event in future:
            model.accept(event)
        self.assertEqual(snapshot, frozen)
        # Historical recomputation after bounded-buffer eviction is allowed to
        # become unknown; a live estimate already emitted is never rewritten.
        self.assertEqual(frozen, estimate(candidate()))
        self.assert_unknown(estimate(model), "insufficient_native_coverage")

    def test_segment_reset_on_all_clock_frame_epoch_and_qualification_changes(self):
        for changes in ({"source_clock": "other-clock"}, {"frame_id": "other-frame"},
                        {"epoch": "new-epoch"}, {"qualification_tier": "different-tier"},
                        {"hypothesis_id": "other-hypothesis"}):
            with self.subTest(changes=changes):
                model = candidate()
                event = packet(4020, [1, 0], **changes)
                model.accept(event)
                result = model.estimate(4020, event["source_clock"], 4025)
                self.assert_unknown(result, "insufficient_causal_samples")
                self.assertEqual(result["sample_count"], 1)

    def test_missing_frame_clock_and_invalid_world_data_clear_old_axis(self):
        for changes in ({"frame_id": None}, {"source_clock": ""}, {"epoch": " "},
                        {"frame_qualified": False}, {"gravity_removed": False}, {"tracking": "lost"},
                        {"linear_acceleration_world_xy_mps2": [float("nan"), 0]},
                        {"linear_acceleration_world_xy_mps2": [float("inf"), 0]},
                        {"qualification_tier": None}, {"hypothesis_id": 3}):
            with self.subTest(changes=changes):
                model = candidate()
                self.assertIsNotNone(estimate(model)["axis_hypotheses_rad"])
                model.accept(packet(4020, [1, 0], **changes))
                self.assert_unknown(estimate(model, source=4020, receipt=4025))
                self.assertEqual(len(model.samples), 0)

    def test_gap_nonincreasing_native_and_backwards_receipt_invalidate_old_segment(self):
        for bad in (packet(4500, [1, 0]), packet(4000, [1, 0], received_ms=4025),
                    packet(3990, [1, 0], received_ms=4025), packet(4020, [1, 0], received_ms=4000)):
            model = candidate()
            model.accept(bad)
            self.assert_unknown(model.estimate(4500, "fixture-native", 4505))
            self.assertLessEqual(len(model.samples), 1)

    def test_bad_packet_reset_preserves_same_frame_native_order_watermark(self):
        for bad in (packet(4020, [float("nan"), 0]), packet(4000, [1, 0], received_ms=4025),
                    packet(4020, [1, 0], source_clock=None)):
            model = candidate()
            model.accept(bad)
            model.accept(packet(1000, [1, 0], received_ms=4045))
            self.assert_unknown(estimate(model, source=4040, receipt=4045), "nonincreasing_native_time")
            self.assertEqual(len(model.samples), 0)
            # A named new epoch permits its own source-native origin.
            event = packet(0, [1, 0], received_ms=4065, epoch="explicitly-new-epoch")
            model.accept(event)
            self.assertEqual(model.samples[-1]["source_ms"], 0)
            self.assertEqual(len(model.samples), 1)

    def test_malformed_envelopes_and_extreme_finite_numeric_overflow_fail_unknown(self):
        for bad in (None, [], {}, packet(4020, [1, 0], source_ms=float("nan")),
                    packet(4020, [1, 0], received_ms=10**1000),
                    packet(4020, [1, 0], linear_acceleration_world_xy_mps2=[10**1000, 0])):
            model = candidate()
            model.accept(bad)
            self.assert_unknown(estimate(model))
        extreme = candidate(stream(lambda t: [1e308 if (t//20) % 2 else -1e308, 1e308]))
        self.assert_unknown(estimate(extreme), "numeric_overflow")
        for bad_query in ((float("inf"), "fixture-native", 4005),
                          (10**1000, "fixture-native", 4005), (4000, None, 4005)):
            self.assert_unknown(candidate().estimate(*bad_query), "invalid_query_envelope")

    def test_packet_and_output_mutation_cannot_mutate_candidate_state(self):
        events = stream()
        model = candidate(events)
        events[-1]["linear_acceleration_world_xy_mps2"][0] = 999
        first = estimate(model)
        first["source_provenance"]["epoch"] = "changed"
        first["axis_hypotheses_rad"][0] = 999
        second = estimate(model)
        self.assertEqual(second["source_provenance"]["epoch"], "fixture-1")
        self.assertLess(axis_distance(second["axis_hypotheses_rad"][0], 0), 1e-10)


if __name__ == "__main__":
    unittest.main()
