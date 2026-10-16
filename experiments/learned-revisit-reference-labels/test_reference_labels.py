import hashlib
from pathlib import Path
import tempfile
import unittest

from reference_labels import (Window, Prediction, Pose, Trajectory, seal_predictions,
                              read_cached_trajectory, label_all_queries)


def batch(statuses=('candidate',)):
    train = Window('train', 100_000, 200_000)
    queries = []
    for index, status in enumerate(statuses):
        w = Window('q'+str(index), 40_000_000+index*10_000_000, 40_100_000+index*10_000_000)
        queries.append(Prediction(w, status, 'train' if status == 'candidate' else None,
                                  'forward' if status == 'candidate' else None, 200_000 if status == 'candidate' else None))
    return seal_predictions([train], queries, 1_000_000)


def trajectory(b, x=10.):
    poses = [Pose('a',0,(0.,0.,0.)), Pose('b',100_000,(0.,0.,0.)), Pose('c',200_000,(0.,0.,0.)), Pose('d',300_000,(0.,0.,0.))]
    for index, q in enumerate(b.queries):
        for j, t in enumerate((q.window.start_us-100_000,q.window.start_us,q.window.end_us,q.window.end_us+100_000)):
            poses.append(Pose(f'q{index}-{j}', t, (x,0.,0.)))
    return Trajectory(b, poses)


class ReferenceLabelsChecks(unittest.TestCase):
    def test_nominal_negative_is_cross_modal_reference_defined_not_hardware_truth(self):
        b=batch(); out=label_all_queries(b,trajectory(b))
        self.assertEqual(out['counts']['nominal_reference_negative_queries'],1)
        self.assertEqual(out['counts']['false_candidate_on_nominal_negative'],1)
        self.assertIsNone(out['population_false_positive_rate'])
        self.assertFalse(out['physical_negative_truth_qualified'])
        self.assertFalse(out['automatic_fix_authorized'])
        self.assertFalse(out['magnetic_values_or_scores_accepted_by_label_adapter'])

    def test_all_query_abstentions_are_in_negative_denominator(self):
        b=batch(('candidate','no_match','ambiguous','low_information','invalid'))
        out=label_all_queries(b,trajectory(b))
        self.assertEqual(out['counts']['all_queries'],5)
        self.assertEqual(out['counts']['nominal_reference_negative_queries'],5)
        self.assertEqual(out['counts']['negative_abstentions'],4)
        self.assertEqual(out['conditional_false_candidate_fraction_provided_reference_negatives'],.2)

    def test_eight_metre_boundary_is_unchanged_and_inclusive(self):
        b=batch()
        self.assertEqual(label_all_queries(b,trajectory(b,8))['counts']['nominal_reference_negative_queries'],1)
        self.assertEqual(label_all_queries(b,trajectory(b,7.999))['counts']['nominal_reference_negative_queries'],0)

    def test_endpoint_only_distance_cannot_hide_interior_approach(self):
        b=batch(); rows=list(trajectory(b)._poses)
        rows.insert(6,Pose('interior',40_050_000,(2.,0.,0.)))
        out=label_all_queries(b,Trajectory(b,rows))
        self.assertEqual(out['counts']['not_established_as_negative'],1)

    def test_bracket_points_outside_window_are_in_conservative_envelope(self):
        b=seal_predictions([Window('train',100_000,200_000)],[Prediction(Window('q',40_000_010,40_099_990),'no_match')],1_000_000)
        rows=[Pose('a',100_000,(0.,0.,0.)),Pose('b',200_000,(0.,0.,0.)),
              Pose('c',40_000_000,(7.,0.,0.)),Pose('d',40_100_000,(10.,0.,0.))]
        e=Trajectory(b,rows).envelope(b.queries[0].window)
        self.assertEqual(e.lower,(7.,0.,0.)); self.assertEqual(e.first_row_us,40_000_000)
        self.assertEqual(label_all_queries(b,Trajectory(b,rows))['counts']['nominal_reference_negative_queries'],0)

    def test_missing_any_eligible_training_coverage_blocks_negative(self):
        b=seal_predictions([Window('train',100_000,200_000),Window('unlabeled',700_000,800_000)],
            [Prediction(Window('q',40_000_000,40_100_000),'candidate','train','forward',200_000)],1_000_000)
        out=label_all_queries(b,trajectory(b))
        self.assertEqual(out['counts']['unknown_reference_coverage'],1)

    def test_missing_query_boundary_is_unknown_not_extrapolated(self):
        b=batch(); rows=list(trajectory(b)._poses)[:-2]
        self.assertEqual(label_all_queries(b,Trajectory(b,rows))['counts']['unknown_reference_coverage'],1)

    def test_nonfinite_source_positions_remain_missing_not_dropped(self):
        b=batch(); rows=list(trajectory(b)._poses); p=rows[5];rows[5]=Pose(p.row_id,p.time_us,None)
        self.assertEqual(label_all_queries(b,Trajectory(b,rows))['counts']['unknown_reference_coverage'],1)

    def test_reference_gap_over_fixed_100ms_is_unknown(self):
        b=batch(); rows=[Pose('a',100_000,(0.,0.,0.)),Pose('b',200_000,(0.,0.,0.)),
                         Pose('c',39_999_999,(10.,0.,0.)),Pose('d',40_100_000,(10.,0.,0.))]
        self.assertEqual(label_all_queries(b,Trajectory(b,rows))['counts']['unknown_reference_coverage'],1)

    def test_reference_prefix_before_a_query_does_not_change_its_envelope(self):
        short=batch(); full=batch(('candidate','no_match'))
        self.assertEqual(trajectory(short).envelope(short.queries[0].window),trajectory(full).envelope(full.queries[0].window))

    def test_node_nearest_is_approximate_and_tie_chooses_past_without_clock_fit(self):
        b=batch(); t=Trajectory(b,[Pose('before',0,(0.,0.,0.)),Pose('after',100_000,(1.,0.,0.))])
        node=t.node_correspondence(50_000,tuple([1.]*21))
        self.assertEqual(node['status'],'approximate-official-nearest')
        self.assertEqual(node['selected_row_id'],'before');self.assertEqual(node['selected_minus_node_us'],-50_000)
        self.assertFalse(node['clock_offset_estimated']);self.assertIsNone(node['physical_error_bound_m'])
        self.assertFalse(node['covariance_quality']['guaranteed_error_bound'])
        self.assertFalse(node['covariance_quality']['positive_semidefinite_verified'])

    def test_exact_node_is_named_exact_only_on_actual_row_identity(self):
        b=batch();self.assertEqual(trajectory(b).node_correspondence(100_000)['status'],'exact-provided-row')

    def test_first_out_of_range_covariance_node_is_unknown(self):
        b=batch();t=Trajectory(b,[Pose('a',10_000,(0.,0.,0.)),Pose('b',100_000,(1.,0.,0.))])
        self.assertEqual(t.node_correspondence(9_999)['status'],'unknown')

    def test_covariance_does_not_shrink_a_reference_envelope_or_certify_error(self):
        b=batch();t=trajectory(b);before=t.envelope(b.queries[0].window)
        node=t.node_correspondence(40_050_000,tuple([0.]*21))
        self.assertFalse(node['covariance_quality']['guaranteed_error_bound'])
        self.assertEqual(t.envelope(b.queries[0].window),before)

    def test_negative_covariance_diagonal_is_reported_without_claimed_psd(self):
        b=batch();cov=[1.]*21;cov[0]=-1
        self.assertFalse(trajectory(b).node_correspondence(100_000,tuple(cov))['covariance_quality']['diagonal_nonnegative'])

    def test_reverse_match_requires_actual_old_start_anchor(self):
        old=Window('train',100_000,200_000);w=Window('q',40_000_000,40_100_000)
        seal_predictions([old],[Prediction(w,'candidate','train','reverse',100_000)],1_000_000)
        with self.assertRaises(ValueError):seal_predictions([old],[Prediction(w,'candidate','train','reverse',200_000)],1_000_000)

    def test_boolean_clock_is_not_a_zero_anchor(self):
        with self.assertRaises(ValueError):seal_predictions([Window('a',0,100_000)],
            [Prediction(Window('q',40_000_000,40_100_000),'candidate','a','reverse',False)],1_000_000)

    def test_query_cannot_reenroll_or_match_a_heldout_window(self):
        b=batch();q=b.queries[0]
        with self.assertRaises(ValueError):seal_predictions(list(b.training),[q,Prediction(Window('later',80_000_000,80_100_000),'candidate',q.window.id,'forward',q.window.end_us)],1_000_000)

    def test_split_crossing_and_duplicate_queries_are_not_silently_discarded(self):
        b=batch()
        with self.assertRaises(ValueError):seal_predictions(b.training,[b.queries[0],b.queries[0]],1_000_000)
        with self.assertRaises(ValueError):seal_predictions(b.training,[Prediction(Window('cross',999_999,1_100_000),'no_match')],1_000_000)

    def test_wrong_clock_frame_scope_is_not_mapped_by_epoch_guess(self):
        with self.assertRaises(ValueError):seal_predictions([Window('a',0,100_000,'unknown-clock')],[],1_000_000)

    def test_label_trajectory_cannot_be_reused_for_a_new_prediction_batch(self):
        a=batch();b=batch()
        with self.assertRaises(ValueError):label_all_queries(b,trajectory(a))

    def test_csv_access_requires_seal_before_open(self):
        with self.assertRaisesRegex(ValueError,'seal all predictions'):read_cached_trajectory(None,Path('/must-not-open'),'0'*64)

    def test_actual_parser_shape_checks_hash_and_keeps_exact_microseconds(self):
        b=batch();raw=b'1000000000000001,1,2,3,0,0,0\n1000000000000002,2,3,4,0,0,0\n'
        with tempfile.TemporaryDirectory() as d:
            p=Path(d)/'authored.csv';p.write_bytes(raw)
            t=read_cached_trajectory(b,p,hashlib.sha256(raw).hexdigest())
            self.assertEqual(t._times,(1000000000000001,1000000000000002))
            with self.assertRaisesRegex(ValueError,'identity differs'):read_cached_trajectory(b,p,'0'*64)

    def test_magnetic_columns_and_fractional_timestamps_cannot_enter_reference_parser(self):
        b=batch()
        for raw in (b'100000,1,2,3,4,5,6,7,8,9\n',b'100000.5,1,2,3,0,0,0\n'):
            with tempfile.TemporaryDirectory() as d:
                p=Path(d)/'authored.csv';p.write_bytes(raw)
                with self.assertRaises(ValueError):read_cached_trajectory(b,p,hashlib.sha256(raw).hexdigest())

    def test_reference_time_order_and_numeric_overflow_abstain(self):
        b=batch()
        with self.assertRaises(ValueError):Trajectory(b,[Pose('b',200_000,(0.,0.,0.)),Pose('a',100_000,(0.,0.,0.))])
        rows=[Pose('a',100_000,(-1e308,0.,0.)),Pose('b',200_000,(-1e308,0.,0.)),
              Pose('c',40_000_000,(1e308,0.,0.)),Pose('d',40_100_000,(1e308,0.,0.))]
        self.assertEqual(label_all_queries(b,Trajectory(b,rows))['counts']['unknown_reference_coverage'],1)


if __name__ == '__main__':unittest.main()
