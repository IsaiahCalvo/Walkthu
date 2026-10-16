import math
import unittest

from compare_frequency import Queries, agreement, compare
from run_public import replay
from axis_candidate import HorizontalAxisCandidate
from frequency_axis import FrequencyAxisCandidate
from test_ipin_replay import acceleration, orientation


def signal(seconds=8):
    events = []
    for i in range(int(seconds*50)):
        t, native = i*.02, 200000+i*.02
        events.extend([orientation(t, native),
                       acceleration(t, native, math.sin(2*math.pi*1.6*t))])
    return events


class ComparisonTests(unittest.TestCase):
    def test_observer_does_not_change_baseline_result(self):
        events = signal()
        q = Queries()
        self.assertEqual(replay(events), replay(events, on_query=q))
        self.assertEqual(len(q.axes), replay(events)['conditional_axis_queries_at_observations'])

    def test_reference_free_comparison_preserves_unknown_heading(self):
        events = signal()
        result = compare(events, replay(events))
        self.assertTrue(result['saved_pca_baseline_exact_match'])
        self.assertGreater(result['frequency']['conditional_queries_with_two_axes'], 0)
        for model in ('pca', 'frequency'):
            for key in ('strict_axis_outputs', 'signed_walking_heading_outputs', 'position_outputs'):
                self.assertEqual(result[model][key], 0)

    def test_different_baseline_stops_comparison(self):
        with self.assertRaises(AssertionError):
            compare(signal(1), {})

    def test_agreement_is_antipodal_and_missing_is_not_zero_angle(self):
        result = agreement([0, None, 1, None], [math.pi, 0, None, None])
        self.assertEqual(result['availability_counts'],
                         {'both': 1, 'frequency_only': 1, 'pca_only': 1, 'neither': 1})
        self.assertAlmostEqual(result['axis_disagreement_degrees_modulo_180']['max'], 0)
        with self.assertRaises(AssertionError):
            agreement([0], [])

    def test_missing_attitude_remains_unavailable_with_shared_denominator(self):
        events = [acceleration(i*.02, 200000+i*.02, math.sin(i)) for i in range(400)]
        result = compare(events)
        self.assertEqual(result['frequency']['conditional_queries_with_two_axes'], 0)
        self.assertEqual(result['matched_query_comparison']['availability_counts'],
                         {'neither': result['pca']['conditional_axis_queries_at_observations']})

    def test_later_events_do_not_rewrite_earlier_online_query_outputs(self):
        events = signal()
        for factory in (HorizontalAxisCandidate, FrequencyAxisCandidate):
            prefix, extended = [], []
            replay(events[:600], axis_factory=factory, on_query=prefix.append)
            replay(events, axis_factory=factory, on_query=extended.append)
            self.assertEqual(prefix, extended[:len(prefix)])


if __name__ == '__main__':
    unittest.main()
