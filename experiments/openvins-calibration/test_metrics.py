"""Authored scorer math/denominator controls only, no estimator or benchmark."""
import copy
import math
import unittest
from metrics import RAY_GRID, audit as source_audit, calibration_metrics, project_equidistant, proper_rotation, quaternion_matrix, summary

IDENTITY = [[1., 0., 0.], [0., 1., 0.], [0., 0., 1.]]
K = [256., 256., 255.5, 255.5, 0., 0., 0., 0.]
TARGETS = [1_000_000_000_000_000_000 + i * 50_000_000 for i in range(601)]


def audit(rows, targets, truth, reference_k, source_epoch_ns=TARGETS[0]):
    return source_audit(rows, targets, truth, reference_k, source_epoch_ns)


def fixtures():
    rows, truth = [], []
    for i, target in enumerate(TARGETS):
        p = [i * .01, 0., 0.]
        rows.append({'query': i, 'camera_source_ns': str(target), 'state_contract_finite': True,
                     'source_epoch_ns': str(TARGETS[0]), 'relative_seconds': (target - TARGETS[0]) * 1e-9,
                     'p_IinG': p, 'R_ItoG_row_major': [x for row in IDENTITY for x in row],
                     'K': K.copy(), 'consumed_max_ns': str(target + 5_000_000), 'consumed_max_gap_ns': '5000000',
                     'emitted_host_steady_ns': str(i * 10), 'receipt_host_steady_ns': str(i * 10 + 1),
                     'revision': 0, 'identity_unique': True, 'pixels_valid': True,
                     'consumed_mapping_unknown': False, 'native_acquisition_qualified': False,
                     'physical_carry_qualified': False, 'bbox_fraction': .5, 'current_ids': 60, 'shared_ids': 60})
        truth.append((target, copy.deepcopy(IDENTITY), p.copy()))
    return rows, truth


class PostCandidateMetrics(unittest.TestCase):
    def test_fixed_grid_49_rays_and_same_lens_zero_residual(self):
        self.assertEqual(len(RAY_GRID), 49)
        self.assertEqual(len(set(RAY_GRID)), 49)
        result = calibration_metrics(K, K)
        self.assertEqual(result['projectable_rays'], 49)
        self.assertEqual(result['fixed_ray_reprojection_px']['max'], 0)
        self.assertEqual(project_equidistant(K, (0, 0, 1)), [255.5, 255.5])

    def test_genuine_equidistant_projection_not_pinhole(self):
        projected = project_equidistant(K, (1, 0, 1))
        self.assertAlmostEqual(projected[0], 255.5 + 256 * math.pi / 4)
        self.assertNotEqual(projected[0], 255.5 + 256)

    def test_nonfinite_wrong_shape_negative_focal_and_bad_ray_reject(self):
        for bad in (None, [], K[:7], [0.] + K[1:], [float('nan')] + K[1:], [True] + K[1:]):
            self.assertIsNone(project_equidistant(bad, (0, 0, 1)))
            self.assertIsNone(calibration_metrics(bad, K))
        self.assertIsNone(project_equidistant(K, (0, 0, 0)))
        self.assertIsNone(project_equidistant(K, (0, 0, -1)))

    def test_finite_values_with_derived_projection_overflow_fail_unknown(self):
        huge = K[:4] + [1e308] * 4
        self.assertIsNone(calibration_metrics(huge, K))
        self.assertIsNone(project_equidistant([1e308, 1e308, 1e308, 1e308, 0, 0, 0, 0], (1, 1, 1e-308)))

    def test_large_finite_metric_summary_does_not_square_overflow(self):
        result = summary([1e308, 1e308])
        self.assertEqual(result['mean'], 1e308)
        self.assertEqual(result['median'], 1e308)
        self.assertEqual(result['rmse'], 1e308)
        self.assertIsNone(summary([])['median'])
        with self.assertRaises(ValueError):
            summary([float('inf')])

    def test_authored_matched_fixture_counts_not_physical_accuracy(self):
        rows, truth = fixtures()
        result = audit(rows, TARGETS, truth, K)
        self.assertEqual(result['selected_queries'], 601)
        self.assertEqual(result['suffix_queries'], 200)
        self.assertEqual(result['supported_suffix_queries'], 200)
        self.assertEqual(result['scored_suffix_queries'], 200)
        self.assertTrue(result['diagnostic_seed_recovery'])
        self.assertEqual(result['position_error_m']['max'], 0)
        self.assertEqual(result['rotation_error_degrees']['max'], 0)
        self.assertEqual(result['consecutive_step_error_m']['count'], 199)
        self.assertEqual(result['native_qualified_positions'], 0)

    def test_single_origin_changes_basis_without_trajectory_or_scale_fit(self):
        rows, truth = fixtures()
        rotation = [0., -1., 0., 1., 0., 0., 0., 0., 1.]
        for row in rows:
            x = row['p_IinG'][0]
            row.update(p_IinG=[3., x - 2., 7.], R_ItoG_row_major=rotation.copy())
        result = audit(rows, TARGETS, truth, K)
        self.assertLess(result['position_error_m']['max'], 1e-12)
        self.assertEqual(result['rotation_error_degrees']['max'], 0)
        rows, truth = fixtures()
        for row in rows:
            row['p_IinG'][0] *= 2
        self.assertGreater(audit(rows, TARGETS, truth, K)['position_error_m']['max'], 5)

    def test_first_origin_truth_absent_does_not_reanchor_later(self):
        rows, truth = fixtures()
        result = audit(rows, TARGETS, truth[1:], K)
        self.assertEqual(result['first_finite_pose_query'], 0)
        self.assertFalse(result['first_origin_anchor_available'])
        self.assertEqual(result['position_error_m']['count'], 0)

    def test_future_reference_or_stale_past_never_used(self):
        rows, truth = fixtures()
        future = [(t + 1, r, p) for t, r, p in truth]
        stale = [(TARGETS[0] - 20_000_001, IDENTITY, [0., 0., 0.])]
        for reference in (future, stale):
            result = audit(rows, TARGETS, reference, K)
            self.assertFalse(result['first_origin_anchor_available'])
            self.assertEqual(result['scored_suffix_queries'], 0)

    def test_missing_rows_keep_601_and_200_denominators(self):
        rows, truth = fixtures()
        result = audit(rows[:410] + rows[412:], TARGETS, truth, K)
        self.assertEqual(result['missing_queries'], 2)
        self.assertEqual(result['selected_queries'], 601)
        self.assertEqual(result['suffix_queries'], 200)
        self.assertEqual(result['supported_suffix_queries'], 198)
        self.assertFalse(result['diagnostic_seed_recovery'])
        self.assertEqual(result['consecutive_step_error_m']['count'], 196)

    def test_duplicate_cannot_replace_missing_suffix_query_or_recover(self):
        rows, truth = fixtures()
        rows = rows[:500] + rows[501:] + [copy.deepcopy(rows[-1])]
        result = audit(rows, TARGETS, truth, K)
        self.assertEqual(result['emitted_query_rows'], 601)
        self.assertEqual(result['missing_queries'], 1)
        self.assertEqual(result['duplicate_query_rows'], 1)
        self.assertEqual(result['out_of_order_query_rows'], 1)
        self.assertEqual(result['finite_projectable_unique_suffix_models'], 199)
        self.assertFalse(result['complete_unique_query_coverage'])
        self.assertFalse(result['diagnostic_seed_recovery'])

    def test_unique_but_reordered_tail_cannot_recover_from_earlier_support(self):
        rows, truth = fixtures()
        rows[-2], rows[-1] = rows[-1], rows[-2]
        result = audit(rows, TARGETS, truth, K)
        self.assertEqual(result['missing_queries'], 0)
        self.assertEqual(result['duplicate_query_rows'], 0)
        self.assertEqual(result['out_of_order_query_rows'], 1)
        self.assertFalse(result['diagnostic_seed_recovery'])

    def test_warming_statuses_do_not_become_pose_origin_or_latch_loss(self):
        rows, truth = fixtures()
        for row in rows[:80]:
            row.update(state_contract_finite=False, p_IinG=None, R_ItoG_row_major=None, consumed_max_ns=None)
        result = audit(rows, TARGETS, truth, K)
        self.assertEqual(result['first_finite_pose_query'], 80)
        self.assertTrue(result['first_origin_anchor_available'])
        self.assertFalse(result['latched_contract_loss'])

    def test_clock_failure_after_first_pose_latches_despite_plausible_later_rows(self):
        rows, truth = fixtures()
        rows[450]['consumed_max_ns'] = str(TARGETS[450] + 10_000_001)
        result = audit(rows, TARGETS, truth, K)
        self.assertEqual(result['supported_suffix_queries'], 49)
        self.assertTrue(result['latched_contract_loss'])
        self.assertFalse(result['diagnostic_seed_recovery'])

    def test_unsupported_feature_count_not_silently_dropped_from_suffix(self):
        rows, truth = fixtures()
        for row in rows[401:442]:
            row['shared_ids'] = 29
        result = audit(rows, TARGETS, truth, K)
        self.assertEqual(result['supported_suffix_queries'], 159)
        self.assertFalse(result['diagnostic_seed_recovery'])
        self.assertEqual(result['calibration_suffix']['fx_relative_error']['count'], 200)

    def test_finite_wrong_focal_does_not_recover_by_finite_pose(self):
        rows, truth = fixtures()
        for row in rows:
            row['K'] = [v * 1.1 if i < 2 else v for i, v in enumerate(K)]
        result = audit(rows, TARGETS, truth, K)
        self.assertEqual(result['finite_pose_rows'], 601)
        self.assertEqual(result['supported_suffix_queries'], 200)
        self.assertFalse(result['diagnostic_seed_recovery'])

    def test_native_flag_and_bad_first_contract_cannot_gain_new_origin(self):
        rows, truth = fixtures()
        rows[0]['native_acquisition_qualified'] = True
        result = audit(rows, TARGETS, truth, K)
        self.assertFalse(result['first_origin_anchor_available'])
        self.assertTrue(result['latched_contract_loss'])
        self.assertEqual(result['native_qualified_positions'], 0)

    def test_reflection_scaled_and_nonunit_reference_rotations_rejected(self):
        self.assertTrue(proper_rotation(IDENTITY))
        self.assertFalse(proper_rotation([[-1., 0., 0.], [0., 1., 0.], [0., 0., 1.]]))
        self.assertFalse(proper_rotation([[2., 0., 0.], [0., 1., 0.], [0., 0., 1.]]))
        self.assertEqual(quaternion_matrix([1., 0., 0., 0.]), IDENTITY)
        with self.assertRaises(ValueError):
            quaternion_matrix([2., 0., 0., 0.])

    def test_invalid_denominators_rejected_before_any_metric(self):
        rows, truth = fixtures()
        for targets in (TARGETS[:600], [TARGETS[0]] * 601):
            with self.assertRaises(ValueError):
                audit(rows, targets, truth, K)

    def test_mismatched_epoch_relative_clock_and_boolean_query_fail_closed(self):
        for field, value in (('source_epoch_ns', str(TARGETS[0] - 1)),
                             ('relative_seconds', 1.), ('query', True), ('revision', False)):
            rows, truth = fixtures()
            rows[410][field] = value
            result = audit(rows, TARGETS, truth, K, source_epoch_ns=TARGETS[0])
            self.assertTrue(result['latched_contract_loss'])
            self.assertEqual(result['supported_suffix_queries'], 9)

    def test_float_or_boolean_raw_clocks_never_get_integer_truncated(self):
        for field, value in (('camera_source_ns', float(TARGETS[410])), ('consumed_max_ns', float(TARGETS[410])),
                             ('consumed_max_gap_ns', .1), ('emitted_host_steady_ns', True)):
            rows, truth = fixtures()
            rows[410][field] = value
            with self.assertRaises(ValueError):
                audit(rows, TARGETS, truth, K)


if __name__ == '__main__':
    unittest.main()
