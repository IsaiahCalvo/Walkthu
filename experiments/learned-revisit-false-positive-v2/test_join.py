"""MIT. Authored post-seal categories only; no actual reference input."""
import copy
import unittest
from offline_join import join


class SealedCategoryJoinControls(unittest.TestCase):
    def setUp(self):
        self.decisions = [{'index': i, 'query_id': str(i), 'original_status': 'candidate',
            'original_clique_confidence': 'retained', 'state': state,
            'decision_available_source_us': 12000+i*1000,
            'physical_revisit_qualified': False, 'automatic_fix_authorized': False}
            for i, state in enumerate(['sequence-confirmed', 'unconfirmed'])]
        self.categories = [{'query_id': str(i), 'original_status': 'candidate', 'guard_confidence': 'retained',
            'offline_reference_category': 'provided-reference-negative'} for i in range(2)]
        self.predictions = [{'window': {'id': str(i), 'end_us': 1000+i*1000}, 'status': 'candidate'}for i in range(2)]

    def run_join(self):
        return join(self.decisions, self.categories, self.predictions, 2)

    def test_false_confirmation_remains_explicit_not_certified(self):
        v = self.run_join()
        self.assertEqual(v['provided_reference_negative_new_sequence_confirmed'], 1)
        self.assertEqual(v['provided_reference_negative_original_candidates'], 2)
        self.assertIsNone(v['population_false_positive_rate'])
        self.assertFalse(v['physical_revisit_qualified'])

    def test_every_query_and_original_identity_must_join(self):
        with self.assertRaisesRegex(ValueError, 'cohort'):
            join(self.decisions[:-1], self.categories, self.predictions, 2)
        self.categories.reverse()
        with self.assertRaisesRegex(ValueError, 'query-state'):
            self.run_join()

    def test_labels_cannot_rewrite_original_clique_or_status(self):
        self.categories[0]['guard_confidence'] = 'withdrawn'
        with self.assertRaisesRegex(ValueError, 'query-state'):
            self.run_join()

    def test_delay_uses_later_end_and_missing_time_stays_unknown(self):
        v = self.run_join()['old_retained_decision_delay_source_ms']
        self.assertEqual(v, {'observed': 2, 'unknown': 0, 'minimum': 11.0, 'median_lower': 11.0, 'maximum': 11.0})
        self.predictions[0]['window']['end_us'] = None
        self.assertEqual(self.run_join()['old_retained_decision_delay_source_ms']['unknown'], 1)

    def test_negative_boolean_cannot_supply_source_clock(self):
        self.decisions[0]['decision_available_source_us'] = True
        self.assertEqual(self.run_join()['old_retained_decision_delay_source_ms']['unknown'], 1)

    def test_projection_does_not_rerun_or_mutate_rule(self):
        before = copy.deepcopy((self.decisions, self.categories, self.predictions))
        v = self.run_join()
        self.assertEqual(before, (self.decisions, self.categories, self.predictions))
        self.assertFalse(v['classifier_or_guard_rerun'])
        self.assertFalse(v['reference_used_for_selection'])


if __name__ == '__main__':
    unittest.main(verbosity=2)
