"""Authored interval/identity controls only; no cached sensor/reference rows."""
from dataclasses import replace
import unittest

from guard import Window, from_mapping, qualify

SCOPE = 'authored-common-source-clock-us-unqualified'


class CliqueControls(unittest.TestCase):
    def setUp(self):
        self.training = (Window('A', 0, 8_000_000, SCOPE), Window('B', 6_000_000, 14_000_000, SCOPE),
                         Window('C', 12_000_000, 20_000_000, SCOPE))
        self.current = Window('Q', 100_000_000, 108_000_000, SCOPE)

    def decide(self, **changes):
        arguments = dict(original_status='candidate', selected_id='A', groups=(('A', 'B', 'C'),),
                         current=self.current, training=self.training, cutoff_us=50_000_000, accounting_complete=True)
        arguments.update(changes)
        return qualify(**arguments)

    def test_transitive_abc_chain_withdraws_without_rewriting_original(self):
        value = self.decide()
        self.assertEqual(value['confidence'], 'withdrawn')
        self.assertEqual(value['reason'], 'non-clique-temporal-support')
        self.assertEqual(value['original_status'], 'candidate')
        self.assertEqual(value['missing_original_overlap_pairs'], 1)
        self.assertFalse(value['original_classifier_rewritten'])

    def test_complete_three_way_clique_retains_software_hypothesis(self):
        training = (self.training[0], replace(self.training[1], start_us=2_000_000, end_us=10_000_000),
                    replace(self.training[2], start_us=4_000_000, end_us=12_000_000))
        value = self.decide(training=training)
        self.assertEqual(value['confidence'], 'retained')
        self.assertEqual(value['pair_count'], 3)
        self.assertFalse(value['physical_revisit_qualified'])

    def test_equality_is_original_overlap_not_new_strict_threshold(self):
        training = (self.training[0], replace(self.training[1], start_us=8_000_000, end_us=16_000_000))
        self.assertEqual(self.decide(training=training, groups=(('A', 'B'),))['confidence'], 'retained')

    def test_one_microsecond_nonoverlap_is_not_silently_tolerated(self):
        training = (self.training[0], replace(self.training[1], start_us=8_000_001, end_us=16_000_001))
        value = self.decide(training=training, groups=(('A', 'B'),))
        self.assertEqual(value['confidence'], 'unknown')  # It was not even one original component.

    def test_singleton_is_vacuous_clique_not_spatial_truth(self):
        value = self.decide(groups=(('A',),))
        self.assertEqual(value['confidence'], 'retained')
        self.assertEqual(value['pair_count'], 0)
        self.assertFalse(value['reference_labels_used'])

    def test_two_original_components_cannot_be_laundered_as_candidate(self):
        self.assertEqual(self.decide(groups=(('A',), ('C',)))['confidence'], 'unknown')

    def test_original_abstentions_never_revive(self):
        for status in ('ambiguous', 'no_match', 'low_information', 'invalid'):
            value = self.decide(original_status=status, accounting_complete=False, groups=None)
            self.assertEqual(value['confidence'], 'original-abstention')
            self.assertFalse(value['research_candidate_retained'])

    def test_missing_or_nonboolean_completeness_is_unknown(self):
        for complete in (False, None, 1, 'true'):
            self.assertEqual(self.decide(accounting_complete=complete)['confidence'], 'unknown')

    def test_missing_groups_or_winner_is_unknown(self):
        for change in ({'groups': None}, {'groups': ()}, {'selected_id': None}, {'selected_id': 'foreign'}):
            self.assertEqual(self.decide(**change)['confidence'], 'unknown')

    def test_duplicate_or_foreign_alternative_is_unknown(self):
        for group in (('A', 'B', 'B'), ('A', 'foreign')):
            self.assertEqual(self.decide(groups=(group,))['confidence'], 'unknown')

    def test_reordered_group_does_not_invent_source_order(self):
        self.assertEqual(self.decide(groups=(('C', 'B', 'A'),))['confidence'], 'unknown')

    def test_mixed_clock_scope_is_unknown(self):
        self.assertEqual(self.decide(current=replace(self.current, scope='foreign-clock'))['confidence'], 'unknown')

    def test_future_training_or_cutoff_is_unknown(self):
        self.assertEqual(self.decide(cutoff_us=100_000_000)['confidence'], 'unknown')
        self.assertEqual(self.decide(training=(replace(self.training[0], end_us=60_000_000),), groups=(('A',),))['confidence'], 'unknown')

    def test_original_30second_eligibility_boundary_is_inclusive(self):
        current = replace(self.current, start_us=50_000_000, end_us=58_000_000)
        self.assertEqual(self.decide(current=current, cutoff_us=30_000_000, groups=(('C',),), selected_id='C')['confidence'], 'retained')
        self.assertEqual(self.decide(current=replace(current, start_us=49_999_999), cutoff_us=30_000_000,
                                     groups=(('C',),), selected_id='C')['confidence'], 'unknown')

    def test_malformed_boolean_or_float_clock_is_unknown(self):
        for start in (True, 0.0, -1, '0'):
            training = (replace(self.training[0], start_us=start),)+self.training[1:]
            self.assertEqual(self.decide(training=training)['confidence'], 'unknown')

    def test_reference_and_feature_fields_are_not_inputs(self):
        base = {'id': 'A', 'start_us': 0, 'end_us': 1, 'scope': SCOPE}
        self.assertEqual(from_mapping(base), Window('A', 0, 1, SCOPE))
        for forbidden in ('position', 'reference_label', 'distance_ut', 'threshold'):
            with self.assertRaises(ValueError):
                from_mapping(dict(base, **{forbidden: 0}))

    def test_unknown_status_cannot_create_confidence(self):
        self.assertEqual(self.decide(original_status='qualified-revisit')['confidence'], 'unknown')

    def test_inputs_remain_immutable(self):
        before = self.training
        self.decide()
        self.assertEqual(self.training, before)


if __name__ == '__main__':
    unittest.main(verbosity=2)
