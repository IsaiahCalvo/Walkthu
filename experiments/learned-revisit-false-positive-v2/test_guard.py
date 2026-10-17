"""MIT. Authored metadata; no actual magnetic, location, reference or timing rows."""
import copy
import unittest
from guard import OLD, analyze, as_of


def win(key, start, end, scope='authored-clock'):
    return dict(id=key, start_us=start, end_us=end, scope=scope)


def row(key, start, end, selected='a', direction='forward', status='candidate', confidence='retained'):
    return {'query_id': key, 'original_prediction': {
        'window': win(key, start, end), 'status': status,
        'matched_training_id': selected, 'direction': direction},
        'guard': {'contract': OLD, 'original_status': status,
                  'confidence': confidence if status == 'candidate' else 'original-abstention',
                  'original_classifier_rewritten': False, 'reference_labels_used': False,
                  'physical_revisit_qualified': False, 'automatic_fix_authorized': False}}


class DelayedFalsifierControls(unittest.TestCase):
    def setUp(self):
        self.training = [win('a', 0, 10), win('b', 20, 30)]
        self.rows = [row('q0', 100, 110), row('q1', 120, 130, 'b')]

    def run_rule(self, rows=None, training=None):
        rows = self.rows if rows is None else rows
        training = self.training if training is None else training
        return analyze(rows, training, len(rows), len(training))

    def test_disjoint_forward_confirmation_is_delayed_until_followup_END(self):
        d = self.run_rule()['decisions'][0]
        self.assertEqual(d['state'], 'sequence-confirmed')
        self.assertEqual(d['decision_available_source_us'], 130)
        self.assertEqual(d['confirmation_delay_us'], 20)
        self.assertEqual(as_of(d, 129)['state'], 'awaiting-source-evidence')
        self.assertIsNone(as_of(d, 129)['followup_query_id'])
        self.assertEqual(as_of(d, 130)['state'], 'sequence-confirmed')

    def test_overlapping_query_windows_cannot_supply_continuation(self):
        self.rows[1]['original_prediction']['window'] = win('q1', 105, 115)
        self.assertEqual(self.run_rule()['decisions'][0]['state'], 'unknown')

    def test_touching_query_endpoints_still_overlap(self):
        self.rows[1]['original_prediction']['window'] = win('q1', 110, 120)
        self.assertEqual(self.run_rule()['decisions'][0]['state'], 'unknown')

    def test_inverse_direction_falsifies_same_pass(self):
        self.rows[1]['original_prediction']['direction'] = 'reverse'
        self.assertEqual(self.run_rule()['decisions'][0]['state'], 'contradicted')

    def test_same_enrollment_span_is_not_independent_continuation(self):
        self.rows[1]['original_prediction']['matched_training_id'] = 'a'
        self.assertEqual(self.run_rule()['decisions'][0]['reason'], 'same-or-overlapping-enrolled-support')

    def test_overlapping_enrollment_span_is_not_independent_continuation(self):
        self.training[1] = win('b', 5, 15)
        self.assertEqual(self.run_rule()['decisions'][0]['state'], 'unconfirmed')

    def test_reverse_order_can_be_consistent_without_becoming_physical_truth(self):
        self.rows = [row('q0', 100, 110, 'b', 'reverse'), row('q1', 120, 130, 'a', 'reverse')]
        d = self.run_rule()['decisions'][0]
        self.assertEqual(d['state'], 'sequence-confirmed')
        self.assertFalse(d['physical_revisit_qualified'])
        self.assertFalse(d['automatic_fix_authorized'])

    def test_wrong_enrollment_order_falsifies_same_pass(self):
        self.rows[0]['original_prediction']['matched_training_id'] = 'b'
        self.rows[1]['original_prediction']['matched_training_id'] = 'a'
        self.assertEqual(self.run_rule()['decisions'][0]['state'], 'contradicted')

    def test_first_disjoint_abstention_cannot_be_skipped_for_favorable_candidate(self):
        self.rows.insert(1, row('abstain', 115, 119, status='ambiguous'))
        d = self.run_rule()['decisions'][0]
        self.assertEqual(d['state'], 'unconfirmed')
        self.assertEqual(d['followup_query_id'], 'abstain')

    def test_old_clique_retention_is_required_for_followup_but_not_recomputed(self):
        self.rows[1]['guard']['confidence'] = 'withdrawn'
        self.assertEqual(self.run_rule()['decisions'][0]['state'], 'unconfirmed')

    def test_old_withdrawal_never_promoted_by_new_rule(self):
        self.rows[0]['guard']['confidence'] = 'withdrawn'
        self.assertEqual(self.run_rule()['decisions'][0]['state'], 'prior-clique-withdrawn')

    def test_missing_intervening_time_prevents_support_selection(self):
        missing = row('missing', 115, 119)
        missing['original_prediction']['window']['start_us'] = None
        self.rows.insert(1, missing)
        self.assertEqual(self.run_rule()['decisions'][0]['reason'], 'intervening-query-time-unavailable')

    def test_end_of_cohort_and_missing_current_time_keep_denominator(self):
        self.rows[0]['original_prediction']['window']['end_us'] = None
        result = self.run_rule()
        self.assertEqual(result['summary']['queries'], 2)
        self.assertEqual(len(result['decisions']), 2)
        self.assertEqual(result['decisions'][0]['reason'], 'source-time-unavailable')
        self.assertEqual(result['decisions'][1]['reason'], 'no-disjoint-followup-before-cohort-end')

    def test_scope_cannot_be_relabelled_by_followup(self):
        self.rows[1]['original_prediction']['window']['scope'] = 'foreign-clock'
        self.assertEqual(self.run_rule()['decisions'][0]['state'], 'unknown')

    def test_unchanged_original_abstentions_and_input_objects(self):
        self.rows.append(row('low', 140, 150, status='low_information'))
        before = copy.deepcopy((self.rows, self.training))
        result = self.run_rule()
        self.assertEqual((self.rows, self.training), before)
        self.assertEqual(result['summary']['original_statuses'], {'candidate': 2, 'low_information': 1})
        self.assertEqual(result['decisions'][2]['state'], 'original-abstention')

    def test_ordered_remote_alias_STILL_confirms_and_defeats_place_certification(self):
        # Separate authored truth deliberately says q and training are remote.
        # It never enters analyze(); no independent evidence detects this alias.
        authored_places = {'q0': 'remote-site', 'q1': 'remote-site', 'a': 'enrollment-site', 'b': 'enrollment-site'}
        self.assertNotEqual(authored_places['q0'], authored_places['a'])
        result = self.run_rule()
        self.assertEqual(result['decisions'][0]['state'], 'sequence-confirmed')
        self.assertIsNone(result['summary']['population_false_positive_rate'])
        self.assertFalse(result['summary']['independent_sensor_confirmation'])

    def test_counter_and_duplicate_identity_cannot_shrink_cohort(self):
        with self.assertRaisesRegex(ValueError, 'denominator'):
            analyze(self.rows, self.training, 1, 2)
        self.rows[1]['query_id'] = 'q0'
        with self.assertRaisesRegex(ValueError, 'identity'):
            self.run_rule()

    def test_no_reference_or_location_argument_exists(self):
        with self.assertRaises(TypeError):
            analyze(self.rows, self.training, 2, 2, reference_labels={'q0': True})


if __name__ == '__main__':
    unittest.main(verbosity=2)
