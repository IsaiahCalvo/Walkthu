"""MIT. Authored mechanics/geometry controls; not public positive qualification."""
from dataclasses import dataclass
from pathlib import Path
import json
import unittest
from coverage import audit, seal_decisions
from positive_proxy import pair_category, audit_catalog, audit_both_catalog
from ordered_curve import Work, Curve, paired_within, MAX_PHASE_ENDPOINTS, MAX_CACHED_KNOTS
from fractions import Fraction
from source_loader import load_source, LABEL_SHA, GUARD_SHA

SOURCE_PLAN = json.loads((Path(__file__).resolve().parent/'plan.json').read_bytes())
REFERENCE_SOURCE = Path(SOURCE_PLAN['reference_function_source']['path'])
GUARD_SOURCE = Path(next(row['path'] for row in SOURCE_PLAN['reviewed_existing_sources']
                         if row['path'].endswith('/learned-revisit-false-positive-v2/guard.py')))


@dataclass(frozen=True)
class Box:
    lower: tuple = (0., 0., 0.)
    upper: tuple = (0., 0., 0.)
    status: str = 'provided-reference-envelope'


def fixture(status='candidate', state='unconfirmed'):
    p = {'window': {'id': 'q'}, 'status': status}
    d = {'index': 0, 'query_id': 'q', 'original_status': status,
         'original_clique_confidence': 'retained' if status == 'candidate' else 'original-abstention',
         'state': state, 'reason': 'authored-only',
         'physical_revisit_qualified': False, 'automatic_fix_authorized': False}
    c = {'query_id': 'q', 'original_status': status,
         'guard_confidence': d['original_clique_confidence'],
         'offline_reference_category': 'not-established-as-negative'}
    return p, d, c


class QualificationControls(unittest.TestCase):
    def test_entire_box_inclusive_one_metre_positive(self):
        self.assertEqual(pair_category(Box(), Box((1., 0., 0.), (1., 0., 0.))),
                         'provided-reference-positive')

    def test_overlapping_boxes_are_not_automatically_positive(self):
        self.assertEqual(pair_category(Box((0., 0., 0.), (3., 0., 0.)), Box()),
                         'indeterminate-provided-reference')

    def test_vertical_separation_is_not_discarded(self):
        self.assertEqual(pair_category(Box(), Box((0., 0., 8.), (0., 0., 8.))),
                         'provided-reference-negative')

    def test_neither_positive_nor_negative_stays_indeterminate(self):
        self.assertEqual(pair_category(Box(), Box((2., 0., 0.), (2., 0., 0.))),
                         'indeterminate-provided-reference')

    def test_missing_full_window_coverage_is_unknown(self):
        self.assertEqual(pair_category(Box(status='unknown'), Box()), 'unknown-reference-coverage')

    def test_invalid_or_overflowing_bounds_stay_unknown(self):
        for b in (Box((float('nan'), 0., 0.)), Box((1., 0., 0.), (0., 0., 0.))):
            self.assertEqual(pair_category(b, Box()), 'unknown-reference-coverage')

    def test_not_negative_cannot_manufacture_positive_coverage(self):
        p, d, c = fixture(); r = audit(seal_decisions([d], [p], 1), [c])
        self.assertTrue(r['reject_all_observed']); self.assertIsNone(r['positive_recall'])
        self.assertEqual(r['positive_labels_established_by_this_label_contract'], 0)

    def test_all_abstentions_and_explicit_zero_denominators_retained(self):
        p, d, c = fixture('low_information', 'original-abstention')
        r = audit(seal_decisions([d], [p], 1), [c])
        self.assertEqual(r['queries'], 1); self.assertEqual(r['original_status_counts']['candidate'], 0)
        self.assertEqual(r['delayed_state_counts']['sequence-confirmed'], 0)
        self.assertFalse(r['useful_detector_qualified'])

    def test_reordered_or_incomplete_denominators_rejected(self):
        p, d, _ = fixture()
        with self.assertRaises(ValueError): seal_decisions([d], [p], 2)
        with self.assertRaises(ValueError): seal_decisions([{**d, 'index': 1}], [p], 1)

    def test_foreign_seal_and_positive_category_injection_rejected(self):
        p, d, c = fixture()
        with self.assertRaises(ValueError): audit(object(), [c])
        with self.assertRaises(ValueError): audit(seal_decisions([d], [p], 1),
                                                  [{**c, 'offline_reference_category': 'positive'}])

    def labels(self):
        return load_source(REFERENCE_SOURCE,
                           LABEL_SHA, '_authored_positive_labels')

    def catalog(self, selected='a', state='unconfirmed', old_b_position=(20., 0., 0.),
                old_a_position=(0., 0., 0.),
                current_start=40_000_000):
        m = self.labels(); training = [m.Window('a', 0, 100_000), m.Window('b', 200_000, 300_000)]
        q = m.Prediction(m.Window('q', current_start, current_start+100_000), 'candidate', selected,
                         'forward', training[0 if selected == 'a' else 1].end_us)
        batch = m.seal_predictions(training, [q], 500_000)
        p, d, _ = fixture(state=state)
        frozen = seal_decisions([d], [p], 1)
        points = [(0, old_a_position), (100_000, old_a_position),
                  (200_000, old_b_position), (300_000, old_b_position),
                  (current_start, (0., 0., 0.)), (current_start+100_000, (0., 0., 0.))]
        trajectory = m.Trajectory(batch, [m.Pose(str(i), t, x) for i, (t, x) in enumerate(points)])
        return audit_catalog(batch, trajectory, m, frozen)

    def test_all_catalog_positive_denominator_survives_reject_all_policy(self):
        r = self.catalog()
        self.assertEqual(r['positive_query_proxy_denominator'], 1)
        self.assertEqual(r['stage_metrics']['original']['compact_colocation_query_recall'], 1.)
        self.assertEqual(r['stage_metrics']['delayed']['compact_colocation_query_recall'], 0.)

    def test_wrong_selected_pair_cannot_wash_out_other_catalog_positive(self):
        r = self.catalog(selected='b')
        self.assertEqual(r['positive_query_proxy_denominator'], 1)
        self.assertEqual(r['selected_positive_pair_denominator'], 0)
        self.assertEqual(r['stage_metrics']['original']['compact_colocation_query_recall'], 0.)
        self.assertIsNone(r['stage_metrics']['original']['compact_colocation_selected_positive_pair_retention'])

    def test_missing_other_catalog_support_cannot_erase_known_positive(self):
        r = self.catalog(old_b_position=None)
        self.assertEqual(r['positive_query_proxy_denominator'], 1)
        self.assertEqual(r['catalog_pair_proxy_counts']['unknown-reference-coverage'], 1)

    def test_temporal_self_match_rejected_before_reference_access(self):
        with self.assertRaisesRegex(ValueError, 'causal frozen training'):
            self.catalog(current_start=1_000_000)

    def test_actual_guard_authored_confirmation_does_not_confirm_remote_geometry(self):
        g = load_source(GUARD_SOURCE, GUARD_SHA, '_authored_v2_guard')
        def w(key, a, b): return {'id': key, 'start_us': a, 'end_us': b, 'scope': 'authored-clock'}
        def row(key, a, b, selected):
            return {'query_id': key, 'original_prediction': {'window': w(key, a, b), 'status': 'candidate',
                'matched_training_id': selected, 'direction': 'forward'},
                'guard': {'contract': g.OLD, 'original_status': 'candidate', 'confidence': 'retained',
                'original_classifier_rewritten': False, 'reference_labels_used': False,
                'physical_revisit_qualified': False, 'automatic_fix_authorized': False}}
        result = g.analyze([row('q0', 100, 110, 'a'), row('q1', 120, 130, 'b')],
                           [w('a', 0, 10), w('b', 20, 30)], 2, 2)
        decision = result['decisions'][0]
        self.assertEqual(decision['state'], 'sequence-confirmed')
        self.assertEqual(g.as_of(decision, 129)['state'], 'awaiting-source-evidence')
        self.assertEqual(pair_category(Box(), Box((20., 0., 0.), (20., 0., 0.))),
                         'provided-reference-negative')
        self.assertFalse(decision['physical_revisit_qualified'])
        reference_audit = self.catalog(state=decision['state'], old_a_position=(20., 0., 0.),
                                       old_b_position=(30., 0., 0.))
        self.assertEqual(reference_audit['positive_query_proxy_denominator'], 0)
        self.assertIsNone(reference_audit['stage_metrics']['delayed']['compact_colocation_query_recall'])
        self.assertEqual(reference_audit['stage_metrics']['delayed']['provided_reference_negative_query_emission_fraction'], 1.)

    def test_coverage_over_100ms_remains_unknown_with_real_label_adapter(self):
        m = self.labels(); old = m.Window('a', 0, 200_000); q = m.Window('q', 40_000_000, 40_200_000)
        batch = m.seal_predictions([old], [m.Prediction(q, 'no_match')], 1_000_000)
        tr = m.Trajectory(batch, [m.Pose('a0', 0, (0., 0., 0.)), m.Pose('a1', 200_000, (0., 0., 0.)),
                                m.Pose('q0', 40_000_000, (0., 0., 0.)), m.Pose('q1', 40_200_000, (0., 0., 0.))])
        self.assertEqual(pair_category(tr.envelope(old), tr.envelope(q)), 'unknown-reference-coverage')

    def moving(self, reverse=False, declared='forward', remote=0., old_path=None, query_path=None):
        m = self.labels(); old = m.Window('a', 0, 200_000); q = m.Window('q', 40_000_000, 40_200_000)
        prediction = m.Prediction(q, 'candidate', 'a', declared, old.end_us if declared == 'forward' else old.start_us)
        batch = m.seal_predictions([old], [prediction], 1_000_000)
        # Different source knot calendars share the same exact linear moving path.
        old_points = old_path or [(0, 0.), (50_000, 1.), (100_000, 2.), (200_000, 4.)]
        query_points = query_path or [(0, 0.), (100_000, 2.), (150_000, 3.), (200_000, 4.)]
        positions = [(t, (4.-x if reverse else x, 0., 0.)) for t, x in old_points]
        positions += [(40_000_000+t, (x+remote, 0., 0.)) for t, x in query_points]
        trajectory = m.Trajectory(batch, [m.Pose(str(i), t, p) for i, (t, p) in enumerate(positions)])
        p, d, _ = fixture()
        return audit_both_catalog(batch, trajectory, m, seal_decisions([d], [p], 1))

    def test_perfect_moving_revisit_over1m_is_ordered_positive_and_compact_false(self):
        r = self.moving()
        self.assertEqual(r['compact-colocation']['positive_query_proxy_denominator'], 0)
        self.assertEqual(r['ordered-curve']['positive_query_proxy_denominator'], 1)
        self.assertEqual(r['ordered-curve']['stage_metrics']['original']['ordered_curve_direction_checked_query_recall'], 1.)
        self.assertGreater(r['work']['phase_union_endpoint_evaluations'], 0)

    def test_perfect_reverse_moving_revisit_and_actual_declared_direction(self):
        good = self.moving(reverse=True, declared='reverse')['ordered-curve']
        wrong = self.moving(reverse=True, declared='forward')['ordered-curve']
        self.assertEqual(good['stage_metrics']['original']['ordered_curve_direction_checked_query_recall'], 1.)
        self.assertEqual(wrong['positive_query_proxy_denominator'], 1)
        self.assertEqual(wrong['selected_positive_pair_direction_mismatches'], 1)
        self.assertEqual(wrong['stage_metrics']['original']['ordered_curve_direction_checked_query_recall'], 0.)

    def test_remote_ordered_alias_cannot_become_positive_and_is_safely_pruned(self):
        r = self.moving(remote=20.)
        self.assertEqual(r['ordered-curve']['negative_query_proxy_denominator'], 1)
        self.assertEqual(r['ordered-curve']['positive_query_proxy_denominator'], 0)
        self.assertEqual(r['work']['box_minimum_over1m_pruned'], 1)
        self.assertEqual(r['work']['phase_union_endpoint_evaluations'], 0)

    def test_union_interior_knot_not_just_window_endpoints_bounds_entire_curve(self):
        r = self.moving(old_path=[(0, 0.), (100_000, 4.), (200_000, 0.)],
                        query_path=[(0, 0.), (100_000, 0.), (200_000, 0.)])
        self.assertEqual(r['ordered-curve']['positive_query_proxy_denominator'], 0)
        self.assertEqual(r['ordered-curve']['query_proxy_counts']['indeterminate-provided-reference'], 1)

    def test_moving_gap_does_not_create_phase_correspondence(self):
        r = self.moving(old_path=[(0, 0.), (200_000, 4.)])
        self.assertEqual(r['ordered-curve']['query_proxy_counts']['unknown-reference-coverage'], 1)
        self.assertEqual(r['work']['phase_union_endpoint_evaluations'], 0)

    def test_expensive_work_failure_cannot_return_partial_positive_metrics(self):
        work = Work(); work.phase_endpoints = MAX_PHASE_ENDPOINTS
        curve = Curve(((Fraction(0), (0., 0., 0.)), (Fraction(1), (0., 0., 0.))))
        with self.assertRaisesRegex(ValueError, 'whole-audit-incomplete'):
            paired_within(curve, curve, work)
        work = Work(); work.reserved_knots = MAX_CACHED_KNOTS
        with self.assertRaisesRegex(ValueError, 'whole-audit-incomplete'):
            work.reserve(1)


if __name__ == '__main__':
    unittest.main(verbosity=2)
