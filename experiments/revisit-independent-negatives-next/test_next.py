# SPDX-License-Identifier: MIT
import dataclasses
import unittest
from source_format import parse_uci343,feature_blind_windows,segment_membership,Window
from negative_universe import FullWindowEnvelope,assess

def body(n=160,segment_rows=None,mutate=None):
    rows=[str(1400000000000+i*100)+'\t'+'\t'.join(str(x)for x in[20+i%7,30,40,.1,.2,.3,1,2,3])for i in range(n)]
    if mutate:mutate(rows)
    footer=segment_rows or['40 -3 40.001 -3.001 1 '+str(n)]
    return ('\n'.join(rows+[str(len(footer))]+footer)+'\n').encode()

def window(name,start=0):return Window(name,start,start+10,'a'*64,(0,1),'group-'+name)
def label(w,minimum=(0.,0.,0.),maximum=(1.,1.,1.),**kw):
    base=FullWindowEnvelope(w.episode,w.source_sha256,w.start_ns,w.end_ns,'authored-optical-frame',minimum,maximum,'b'*64,'independent-continuous-full-window-envelope',0.,0,w.independent_trial_group,True)
    return dataclasses.replace(base,**kw)

class NextTests(unittest.TestCase):
    def test_actual_author_angle_count_marker_and_malformed_marker(self):
        raw=body().replace(b'\n1\n',b'\n<1>\n');self.assertEqual(len(parse_uci343(raw,'angle').segments),1)
        for marker in[b'<1',b'1>',b'<NaN>']:
            with self.subTest(marker=marker),self.assertRaises(ValueError):parse_uci343(raw.replace(b'<1>',marker),'invalid')
    def test_native_ms_exact_and_sensor_units_never_become_pose_labels(self):
        e=parse_uci343(body(),'training/l1n_01.txt');self.assertEqual(e.captures[0].raw_timestamp_ms,'1400000000000');self.assertEqual(e.captures[0].source_ns,1400000000000000000);self.assertFalse(e.native_clock_attested);self.assertEqual(e.boundary_complete_bases,(1,));self.assertIn('not-continuous-pose',e.reference_kind)
    def test_full_sensor_window_checks_intermediate_original_rows(self):
        e=parse_uci343(body(segment_rows=['40 -3 40.001 -3.001 1 30','40.001 -3.001 40.002 -3.002 40 160']),'test/tt01.txt');w=feature_blind_windows(e)[0];self.assertEqual(segment_membership(e,w)['status'],'unknown-range-coverage')
    def test_segments_crossing_window_are_membership_not_interpolated_points(self):
        e=parse_uci343(body(segment_rows=['40 -3 40.001 -3.001 1 30','40.001 -3.001 40.002 -3.002 31 160']),'test/tt01.txt');r=segment_membership(e,feature_blind_windows(e)[0]);self.assertEqual(r['segments'],(0,1));self.assertFalse(r['continuous_pose_available'])
    def test_clock_rollback_duplicate_nonfinite_and_footer_corruption_fail(self):
        def nonfinite(r):
            fields=r[2].split('\t');fields[1]='nan';r[2]='\t'.join(fields)
        mutations=[lambda r:r.__setitem__(1,r[0]),nonfinite,lambda r:r.append('bad')]
        for mutate in mutations:
            with self.subTest(mutate=mutate),self.assertRaises((ValueError,OverflowError)):parse_uci343(body(mutate=mutate),'episode')
        e=parse_uci343(body(segment_rows=['40 -3 40 -3 0 999']),'episode');self.assertEqual(e.possible_index_bases,());self.assertEqual(segment_membership(e,feature_blind_windows(e)[0])['status'],'unknown-annotation-index-domain')
        with self.assertRaises(ValueError):parse_uci343(body(segment_rows=['40 -3 40 -3 7 2']),'episode')
    def test_schedule_is_feature_blind_and_does_not_cross_clock_gap(self):
        a=body();b=a.replace(b'30\t40\t',b'99\t99\t');self.assertEqual([(w.start_ns,w.end_ns,w.ordinals)for w in feature_blind_windows(parse_uci343(a,'same'))],[(w.start_ns,w.end_ns,w.ordinals)for w in feature_blind_windows(parse_uci343(b,'same'))])
        def gap(r):
            for i in range(80,len(r)):
                p=r[i].split('\t');p[0]=str(int(p[0])+5000);r[i]='\t'.join(p)
        e=parse_uci343(body(240,mutate=gap),'gap');self.assertTrue(all(not(w.ordinals[0]<80<=w.ordinals[-1])for w in feature_blind_windows(e)))
    def test_window_inventory_is_generated_without_parsing_reference_values(self):
        e=parse_uci343(body(segment_rows=['labels are deliberately not numeric here']),'unlabeled',with_segments=False);self.assertTrue(feature_blind_windows(e));self.assertEqual(e.segments,());self.assertEqual(e.reference_kind,'segment-label-values-not-parsed')
    def test_missing_old_label_invalidates_negative_even_when_candidate_old_is_known(self):
        a,b,q=window('a'),window('b'),window('q');labels={a:label(a),q:label(q,(20.,0.,0.),(21.,1.,1.))};r=assess([a,b],[(q,'candidate')],labels.get,official_training_complete=True,source_evidence_sealed=True);self.assertEqual(r['counts']['unknown_training_reference'],1);self.assertIsNone(r['conditional_false_candidate_fraction'])
    def test_all_statuses_and_false_alias_remain_in_one_negative_universe(self):
        a=window('a');qs=[window('q'+str(i))for i in range(4)];labels={a:label(a),**{q:label(q,(20.,0.,0.),(21.,1.,1.))for q in qs}};r=assess([a],list(zip(qs,['candidate','no_match','low_information','ambiguous'])),labels.get,official_training_complete=True,source_evidence_sealed=True);self.assertEqual(r['counts']['fully_labeled_negative_queries'],4);self.assertEqual(r['counts']['false_candidates'],1);self.assertEqual(r['conditional_false_candidate_fraction'],.25);self.assertIsNone(r['population_FPR']);self.assertFalse(r['automaticFixAuthorized'])
    def test_unsealed_or_incomplete_official_training_prevents_negative_denominator(self):
        a,q=window('a'),window('q');labels={a:label(a),q:label(q,(20.,0.,0.),(21.,1.,1.))}
        for complete,sealed in[(False,True),(True,False)]:
            r=assess([a],[(q,'candidate')],labels.get,official_training_complete=complete,source_evidence_sealed=sealed);self.assertEqual(r['counts']['unknown_training_universe'],1)
    def test_correlated_sparse_unknown_error_frame_or_clock_do_not_qualify(self):
        a,q=window('a'),window('q');old=label(a);valid=label(q,(20.,0.,0.),(21.,1.,1.));changes=[{'basis':'corridor-endpoints'},{'feature_independent':False},{'uncertainty_bound_m':None},{'clock_mapping_error_ns':None},{'source_sha256':'c'*64},{'start_ns':q.start_ns+1}]
        for change in changes:
            labels={a:old,q:dataclasses.replace(valid,**change)};r=assess([a],[(q,'candidate')],labels.get,official_training_complete=True,source_evidence_sealed=True);self.assertEqual(r['counts']['unknown_query_reference'],1)
    def test_unknown_or_shared_trial_group_is_not_independent_episode(self):
        a,q=window('a'),dataclasses.replace(window('q'),independent_trial_group='group-a');labels={a:label(a),q:label(q,(20.,0.,0.),(21.,1.,1.))};r=assess([a],[(q,'candidate')],labels.get,official_training_complete=True,source_evidence_sealed=True);self.assertEqual(r['counts']['unknown_independent_episode'],1)
    def test_error_expansion_can_remove_apparent_eight_metre_negative(self):
        a,q=window('a'),window('q');labels={a:label(a),q:label(q,(10.,0.,0.),(11.,1.,1.),uncertainty_bound_m=2.)};r=assess([a],[(q,'candidate')],labels.get,official_training_complete=True,source_evidence_sealed=True);self.assertEqual(r['counts']['not_established_negative'],1)
    def test_missing_predictions_do_not_produce_zero_false_positive_fraction(self):
        a,q=window('a'),window('q');labels={a:label(a),q:label(q,(20.,0.,0.),(21.,1.,1.))};r=assess([a],[(q,None)],labels.get,official_training_complete=True,source_evidence_sealed=True);self.assertEqual(r['counts']['fully_labeled_negative_queries'],1);self.assertIsNone(r['conditional_false_candidate_fraction'])
    def test_duplicate_windows_or_unknown_status_fail_explicitly(self):
        a,q=window('a'),window('q')
        with self.assertRaises(ValueError):assess([a,a],[(q,'candidate')],lambda w:None,official_training_complete=True,source_evidence_sealed=True)
        with self.assertRaises(ValueError):assess([a],[(q,'invented-status')],lambda w:None,official_training_complete=True,source_evidence_sealed=True)
    def test_nonzero_clock_uncertainty_refuses_nominal_only_coverage(self):
        a,q=window('a'),window('q',100);labels={a:label(a),q:label(q,(20.,0.,0.),(21.,1.,1.),clock_mapping_error_ns=7)}
        r=assess([a],[(q,'candidate')],labels.get,official_training_complete=True,source_evidence_sealed=True);self.assertEqual(r['counts']['unknown_query_reference'],1);self.assertIsNone(r['conditional_false_candidate_fraction'])
    def test_expanded_time_envelope_covers_nonzero_clock_bound(self):
        a,q=window('a'),window('q',100);labels={a:label(a),q:label(q,(20.,0.,0.),(21.,1.,1.),start_ns=q.start_ns-7,end_ns=q.end_ns+7,clock_mapping_error_ns=7)}
        r=assess([a],[(q,'candidate')],labels.get,official_training_complete=True,source_evidence_sealed=True);self.assertEqual(r['counts']['fully_labeled_negative_queries'],1)
    def test_clock_bound_is_inclusive_and_one_ns_short_coverage_fails(self):
        a,q=window('a'),window('q',200000000);valid=label(q,(20.,0.,0.),(21.,1.,1.),start_ns=q.start_ns-100000000,end_ns=q.end_ns+100000000,clock_mapping_error_ns=100000000)
        labels={a:label(a),q:valid};r=assess([a],[(q,'no_match')],labels.get,official_training_complete=True,source_evidence_sealed=True);self.assertEqual(r['counts']['fully_labeled_negative_queries'],1)
        labels[q]=dataclasses.replace(valid,end_ns=valid.end_ns-1);r=assess([a],[(q,'candidate')],labels.get,official_training_complete=True,source_evidence_sealed=True);self.assertEqual(r['counts']['unknown_query_reference'],1)

if __name__=='__main__':unittest.main(verbosity=2)
