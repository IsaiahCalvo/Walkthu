"""Authored controls, prepared before dataset access. No physical qualification."""
import copy
import importlib.util
import json
import math
from pathlib import Path
import unittest
from admission import TimeBinActivityAdmission, exact_ns
from pipeline import MotionActivityAdmissionPipeline
from retention import PastOnly20HzRetention


def event(index, timestamp_ns, xyz=None, **extra):
    value = {'source_clock': 'authored-source-clock', 'frame_id': 'authored-device',
             'epoch': 'one', 'adapter_epoch': 'identity', 'clock_kind': 'native-source',
             'sample_index': index, 'timestamp_ns': str(timestamp_ns), 'raw_timestamp': None,
             'source_domain_available_ns': None, 'derived_schedule_target_ns': None,
             'source_to_session_mapping': None, 'acceleration_unit': 'g', 'gravity_included': True,
             'acceleration_g': xyz if xyz is not None else [0., 0., 1.]}
    value.update(extra)
    return value


def stream(rate, seconds=8, frequency=None):
    period = 1_000_000_000 // rate
    for index in range(seconds * rate + 1):
        magnitude = 1.0 if frequency is None else 1.0 + .1 * math.sin(2 * math.pi * frequency * index / rate)
        yield event(index, index * period, [0., 0., magnitude])


def decisions(pipeline, events):
    return [cue for value in events if (cue := pipeline.accept(value)['cue']) is not None]


class AdmissionControls(unittest.TestCase):
    def test_profiles_and_exact_integer_clock(self):
        for rate in [True, 20.0, 10, 100, None]:
            with self.assertRaises(ValueError):
                TimeBinActivityAdmission(rate)
        for value in [1, 1., '-1', '+1', '01', ' 1', str(2**63), '1.0']:
            with self.assertRaises(ValueError):
                exact_ns(value)
        self.assertEqual(exact_ns(str(2**53 + 1)), 2**53 + 1)

    def test_time_window_closes_at_four_seconds_and_excludes_closing_sample(self):
        for rate, samples, last in [(50, 200, 3_980_000_000), (20, 80, 3_950_000_000)]:
            detector = MotionActivityAdmissionPipeline(rate)
            outputs = decisions(detector, stream(rate, 4))
            self.assertTrue(all(c['state'] == 'unknown' for c in outputs[:-1]))
            final = outputs[-1]
            self.assertEqual(final['state'], 'stationary_candidate')
            self.assertEqual(final['window_samples'], samples)
            self.assertEqual(final['window_start_ns'], '0')
            self.assertEqual(final['window_end_ns'], '4000000000')
            self.assertEqual(final['last_used_source_provenance']['timestamp_ns'], str(last))
            self.assertEqual(final['query_source_provenance']['timestamp_ns'], '4000000000')

    def test_retention_preserves_real_source_target_and_availability(self):
        selection = PastOnly20HzRetention()
        values = [selection.accept(event(i, i * 20_000_000)) for i in range(7)]
        chosen = [v['selected'] for v in values if v['selected'] is not None]
        self.assertEqual([v['timestamp_ns'] for v in chosen], ['0', '40000000', '100000000'])
        self.assertEqual(chosen[1]['derived_schedule_target_ns'], '50000000')
        self.assertEqual(chosen[1]['source_domain_available_ns'], '60000000')
        self.assertEqual(chosen[1]['sample_index'], 2)
        self.assertEqual(chosen[1]['epoch'], 'one')
        self.assertNotEqual(chosen[1]['adapter_epoch'], 'identity')

    def test_selected_cadence_and_four_second_window_remain_twenty_hz(self):
        pipeline = MotionActivityAdmissionPipeline(20, derived_from_50hz=True)
        result = decisions(pipeline, stream(50, 4))[-1]
        self.assertEqual(result['window_samples'], 80)
        self.assertEqual(result['profile_rate_hz'], 20)
        self.assertEqual(result['last_used_source_provenance']['timestamp_ns'], '3940000000')
        self.assertEqual(result['window_end_ns'], '4000000000')
        self.assertEqual(result['state'], 'stationary_candidate')

    def test_genuine_twenty_hz_is_not_relabelled_fifty(self):
        output = decisions(MotionActivityAdmissionPipeline(50), stream(20, 8))
        self.assertTrue(all(v['state'] == 'unknown' for v in output))
        self.assertTrue(any(v['reason'] == 'source_gap' for v in output))
        output = decisions(MotionActivityAdmissionPipeline(20), stream(50, 8))
        self.assertTrue(all(v['state'] == 'unknown' for v in output))
        self.assertTrue(any(v['reason'] == 'source_cadence_mismatch' for v in output))

    def test_original_reference_reset_is_preserved_on_genuine_twenty_hz(self):
        path = Path(__file__).resolve().parents[1] / 'activity-eligibility/activity.py'
        spec = importlib.util.spec_from_file_location('frozen_reference_activity', path)
        original = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(original)
        detector = original.ActivityEligibility()
        for i in range(50):
            detector.accept({'source_clock': 'old', 'frame_id': 'body', 'epoch': 'one',
                             'timestamp_ms': i * 50, 'sample_index': i, 'acceleration_unit': 'g',
                             'gravity_included': True, 'acceleration_g': [0., 0., 1.]})
        self.assertEqual(detector.estimate()['state'], 'unknown')
        self.assertEqual(detector.estimate()['reason'], 'source_gap')

    def test_gap_and_rollback_cannot_borrow_history(self):
        candidate = TimeBinActivityAdmission(20)
        for value in stream(20, 5):
            candidate.accept(value)
        self.assertEqual(candidate.estimate()['state'], 'stationary_candidate')
        result = candidate.accept(event(101, 6_000_000_000))
        self.assertEqual(result['reason'], 'source_gap')
        self.assertIsNone(result['window_start_ns'])
        result = candidate.accept(event(102, 5_900_000_000))
        self.assertEqual(result['reason'], 'nonincreasing_source_time_or_index')
        self.assertEqual(candidate.accept(event(103, 6_050_000_000))['state'], 'unknown')

    def test_malformed_acceleration_keeps_observed_clock_watermark(self):
        detector = TimeBinActivityAdmission(20)
        detector.accept(event(0, 0))
        result = detector.accept(event(1, 50_000_000, [math.nan, 0., 1.]))
        self.assertEqual(result['state'], 'unknown')
        self.assertEqual(detector.accept(event(2, 25_000_000))['reason'], 'nonincreasing_source_time_or_index')

    def test_scope_epoch_and_unqualified_clock_reset(self):
        detector = TimeBinActivityAdmission(20)
        for value in stream(20, 4):
            detector.accept(value)
        for key, value in [('epoch', 'two'), ('frame_id', 'changed'), ('clock_kind', 'receipt-only')]:
            result = detector.accept(event(81, 4_050_000_000, **{key: value}))
            self.assertEqual(result['state'], 'unknown')
            self.assertIsNone(result['position_m'])
            self.assertIsNone(result['walking_heading_rad'])

    def test_untrusted_cyclic_unit_extras_are_not_serialized(self):
        cycle = []
        cycle.append(cycle)
        detector = TimeBinActivityAdmission(20)
        value = event(0, 0, acceleration_unit=cycle, ignored_extra=cycle)
        result = detector.accept(value)
        json.dumps(result, allow_nan=False)
        self.assertEqual(result['reason'], 'unqualified_units_or_gravity')
        self.assertEqual(detector.accept(event(1, 0))['reason'], 'nonincreasing_source_time_or_index')

    def test_extreme_finite_arithmetic_fails_closed(self):
        detector = MotionActivityAdmissionPipeline(20)
        outputs = decisions(detector, [event(i, i * 50_000_000, [0., 0., 1e308]) for i in range(20)])
        self.assertTrue(any(v['reason'] == 'numeric_overflow' for v in outputs))
        for value in outputs:
            json.dumps(value, allow_nan=False)
            self.assertEqual(value['state'], 'unknown')

    def test_context_memory_is_bounded_and_overflow_requires_fresh_instance(self):
        detector = TimeBinActivityAdmission(20)
        for i in range(9):
            result = detector.accept(event(i, i * 50_000_000, epoch=str(i)))
        self.assertEqual(len(detector.watermarks), 8)
        self.assertEqual(result['reason'], 'context_capacity_requires_fresh_candidate')
        self.assertEqual(detector.accept(event(10, 500_000_000, epoch='0'))['state'], 'unknown')

    def test_identical_periodic_hand_walk_yaw_and_labels_produce_identical_cues(self):
        base = list(stream(20, 8, 2))
        changed = copy.deepcopy(base)
        for value in changed:
            value.update(label='stationary-hand-shaking', yaw_rad=math.pi / 2,
                         browsed_floor='different', walking_direction='made-up')
        left = decisions(MotionActivityAdmissionPipeline(20), base)
        right = decisions(MotionActivityAdmissionPipeline(20), changed)
        self.assertEqual(left, right)
        self.assertTrue(any(c['state'] == 'locomotion_candidate' for c in left))
        for result in left:
            for key in ['walking_heading_rad', 'position_m', 'floor', 'native_hardware_qualification', 'physical_stationary_proof']:
                self.assertIsNone(result[key])

    def test_synthetic_turn_without_magnitude_change_cannot_supply_heading(self):
        left = list(stream(20, 8, 2))
        for value in left:
            value['acceleration_g'][0:2] = [.3, .4]
        right = copy.deepcopy(left)
        for value in right[120:]:
            x, y, z = value['acceleration_g']
            value['acceleration_g'] = [-y, x, z]
            value['synthetic_turn_truth_rad'] = math.pi / 2
        self.assertNotEqual(left[120]['acceleration_g'], right[120]['acceleration_g'])
        a = decisions(MotionActivityAdmissionPipeline(20), left)
        b = decisions(MotionActivityAdmissionPipeline(20), right)
        self.assertEqual([v['state']for v in a], [v['state']for v in b])
        for first, second in zip(a, b):
            if first['deviation_g']is not None:
                self.assertAlmostEqual(first['deviation_g'], second['deviation_g'], places=12)
                self.assertAlmostEqual(first['periodicity'], second['periodicity'], places=12)
            self.assertIsNone(second['walking_heading_rad'])
            self.assertIsNone(second['position_m'])

    def test_eighteen_hz_point_sampling_alias_is_not_hardware_evidence(self):
        high = decisions(MotionActivityAdmissionPipeline(20), stream(20, 8, 18))
        low_events = list(stream(20, 8))
        for i, value in enumerate(low_events):
            value['acceleration_g'][2] = 1 - .1 * math.sin(2 * math.pi * 2 * i / 20)
        low = decisions(MotionActivityAdmissionPipeline(20), low_events)
        self.assertEqual([v['state'] for v in high], [v['state'] for v in low])
        self.assertTrue(any(v['state'] == 'locomotion_candidate' for v in high))
        for a, b in zip(high, low):
            if a['deviation_g'] is not None:
                self.assertAlmostEqual(a['deviation_g'], b['deviation_g'], places=12)

    def test_handling_pulse_prefix_invariance_and_immutable_snapshots(self):
        base = list(stream(20, 10))
        mutated = copy.deepcopy(base)
        for value in mutated[121:125]:
            value['acceleration_g'][2] += .5
        left = decisions(MotionActivityAdmissionPipeline(20), base[:121])
        right = decisions(MotionActivityAdmissionPipeline(20), mutated)
        self.assertEqual(left, right[:len(left)])
        detector = TimeBinActivityAdmission(20)
        for value in stream(20, 4):
            detector.accept(value)
        snapshot = detector.estimate()
        snapshot['last_used_source_provenance']['timestamp_ns'] = '999'
        self.assertNotEqual(detector.estimate(), snapshot)

    def test_retention_gap_invalid_units_and_caller_mutation_do_not_bridge(self):
        detector = PastOnly20HzRetention()
        value = event(0, 0)
        first = detector.accept(value)['selected']
        value['acceleration_g'][2] = 99
        first['acceleration_g'][2] = 88
        detector.accept(event(1, 20_000_000))
        result = detector.accept(event(2, 100_000_000))
        self.assertEqual(result['reset_reason'], 'raw_source_gap')
        self.assertNotEqual(first['adapter_epoch'], result['selected']['adapter_epoch'])
        result = detector.accept(event(3, 120_000_000, gravity_included=False))
        self.assertIsNone(result['selected'])
        self.assertEqual(result['reset_reason'], 'unqualified_units_or_gravity')


if __name__ == '__main__':
    unittest.main()
