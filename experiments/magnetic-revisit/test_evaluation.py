import unittest
from dataclasses import dataclass

from evaluation import Pair, classify_pair, radio_gate, summarize
from run_public import TrailingRadio, generate


@dataclass
class Ref:
    t: float
    x: float | None
    y: float | None
    floor: int | None


@dataclass
class Observation:
    t: float
    kind: str
    values: dict
    event_id: str
    native_time: float = 9999.0


class HeldOutScoringTests(unittest.TestCase):
    def test_same_place_same_floor_is_compatible(self):
        self.assertEqual(classify_pair(Pair(100, 0), [Ref(0, 0, 0, 1), Ref(100, 1, 1, 1)]), 'compatible')

    def test_same_xy_different_floor_is_conflicting(self):
        self.assertEqual(classify_pair(Pair(100, 0), [Ref(0, 0, 0, 1), Ref(100, 0, 0, 2)]), 'conflicting')

    def test_far_apart_same_floor_is_conflicting(self):
        self.assertEqual(classify_pair(Pair(100, 0), [Ref(0, 0, 0, 1), Ref(100, 100, 0, 1)]), 'conflicting')

    def test_no_interpolation_to_fill_sparse_labels(self):
        refs = [Ref(0, 0, 0, 1), Ref(200, 0, 0, 1)]
        self.assertEqual(classify_pair(Pair(100, 0), refs), 'unscorable_missing_endpoint_reference')

    def test_both_endpoints_need_nearby_labels(self):
        self.assertEqual(classify_pair(Pair(100, 20), [Ref(0, 0, 0, 1), Ref(100, 0, 0, 1)]), 'unscorable_missing_endpoint_reference')

    def test_uncertain_distance_is_not_forced_into_correct_or_wrong(self):
        self.assertEqual(classify_pair(Pair(100, 0), [Ref(0, 0, 0, 1), Ref(100, 5, 0, 1)]), 'indeterminate_distance')

    def test_empty_scorable_set_has_no_fake_zero_error(self):
        result = summarize([Pair(100, 0)], [])
        self.assertEqual(result['scored_pairs'], 0)
        self.assertIsNone(result['conflicting_fraction_scored'])

    def test_candidate_cannot_reference_future_or_itself(self):
        for old in (100, 101):
            with self.assertRaises(ValueError):
                classify_pair(Pair(100, old), [])

    def test_missing_radios_are_unavailable_not_corroboration(self):
        self.assertEqual(radio_gate(set(), {'a'}), 'unavailable')

    def test_identical_radios_cannot_veto_a_geometric_conflict(self):
        gate = radio_gate({'same'}, {'same'})
        self.assertEqual(gate, 'pass')
        self.assertEqual(classify_pair(Pair(100, 0, gate), [Ref(0, 0, 0, 1), Ref(100, 100, 0, 1)]), 'conflicting')

    def test_end_to_end_correlated_false_signatures_stay_provisional(self):
        events = []
        shape = [40, 43, 47, 46, 42, 38, 35, 36, 39, 43, 48, 45, 41, 37, 34, 39]
        for offset in (0, 50):
            for i, magnitude in enumerate(shape):
                t = offset+i*0.5
                events.append(Observation(t, 'wifi', {'id': 'shared-unregistered-ap', 'rssi_dbm': -45}, f'w{t}'))
                events.append(Observation(t, 'magnetic', {'x': magnitude, 'y': 0., 'z': 0.}, f'm{t}'))
        # Position truth is created for the scorer only, after generation.
        pairs, diagnostics = generate(events, 'synthetic-hard-negative')
        self.assertEqual(len(pairs), 1)
        self.assertEqual(pairs[0].radio_gate, 'pass')
        self.assertEqual(diagnostics['causal_overlap_violations'], 0)
        self.assertEqual(classify_pair(pairs[0], [Ref(7.5, 0, 0, 1), Ref(57.5, 100, 0, 1)]), 'conflicting')

    def test_radio_context_expires_and_does_not_look_ahead(self):
        radio = TrailingRadio()
        radio.observe(10, 'old', -45)
        self.assertEqual(radio.snapshot(10), frozenset({'old'}))
        self.assertEqual(radio.snapshot(16), frozenset())
        radio.observe(20, 'future-to-query', -45)
        self.assertEqual(radio.snapshot(19), frozenset())

    def test_evicted_radio_context_is_not_reported_as_absent_wifi(self):
        events = []
        shape = [40, 43, 47, 46, 42, 38, 35, 36, 39, 43, 48, 45, 41, 37, 34, 39]
        for offset in (0, 20, 80):
            for i, magnitude in enumerate(shape):
                t = offset+i*0.5
                events.append(Observation(t, 'wifi', {'id': 'ap', 'rssi_dbm': -45}, f'w{t}'))
                events.append(Observation(t, 'magnetic', {'x': magnitude+(20 if offset == 20 else 0), 'y': 0., 'z': 0.}, f'm{t}'))
        pairs, diagnostic = generate(events, 'synthetic-eviction', context_capacity=1)
        self.assertEqual(pairs[0].radio_gate, 'context_evicted')
        self.assertGreater(diagnostic['radio_context_evictions'], 0)

    def test_adapter_rejects_future_receipt_prefix_instead_of_sorting_it_away(self):
        events = [Observation(t, 'wifi', {'id': 'a', 'rssi_dbm': -45}, f'w{t}') for t in (20, 10)]
        with self.assertRaises(ValueError):
            generate(events, 'unordered')

    def test_native_features_join_receipt_labels_by_identity_without_equating_epochs(self):
        events = []
        shape = [40, 43, 47, 46, 42, 38, 35, 36, 39, 43, 48, 45, 41, 37, 34, 39]
        for offset in (0, 50):
            for i, magnitude in enumerate(shape):
                acquired = offset+i*0.5
                receipt = float(int(acquired))
                events.append(Observation(receipt, 'wifi', {'id': 'ap', 'rssi_dbm': -45}, f'w{acquired}'))
                events.append(Observation(receipt, 'magnetic', {'x': magnitude, 'y': 0., 'z': 0.},
                                          f'm{acquired}', 200000.+acquired))
        pairs, diagnostic = generate(events, 'quantized-receipt', feature_clock='native')
        self.assertEqual(len(pairs), 1)
        self.assertEqual((pairs[0].prior_end_s, pairs[0].current_end_s), (7., 57.))
        self.assertEqual(pairs[0].radio_gate, 'pass')
        self.assertEqual(diagnostic['ingest_statuses'].get('invalid', 0), 0)
        self.assertGreater(diagnostic['magnetic_receipt_ties_with_increasing_native_time'], 0)

    def test_missing_native_time_does_not_fall_back_silently(self):
        event = Observation(0., 'magnetic', {'x': 40., 'y': 0., 'z': 0.}, 'missing', None)
        pairs, diagnostic = generate([event], 'missing-native', feature_clock='native')
        self.assertFalse(pairs)
        self.assertEqual(diagnostic['ingest_statuses']['invalid'], 1)


if __name__ == '__main__':
    unittest.main()
