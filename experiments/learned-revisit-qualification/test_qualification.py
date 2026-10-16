import unittest

from qualification import FrozenHoldout, PlaceInterval, PlaceLabels, load_baseline, score_closed_holdout


def stream():
    baseline = load_baseline()
    p = baseline.Provenance('authored-device', 'authored-sensor', 'authored-calibration', 'authored-axes', 'authored-clock')
    # One informative training episode, then two identical distant-time episodes.
    pattern = [40 + i for i in range(16)]
    samples = [baseline.MagneticSample(start + i * .5, f'{episode}-{i}', p, magnitude_ut=v, raw_timestamp=str(start + i * .5))
               for episode, start in enumerate((0, 40, 80)) for i, v in enumerate(pattern)]
    return baseline, p, samples


def replay(samples):
    run = FrozenHoldout(8)
    for sample in samples:
        run.ingest(sample)
    return run.close()


def labels(p, second='B', basis='authored-counterexample'):
    return PlaceLabels(basis, 'explicit-authored-locations-not-public-truth', p,
                       (PlaceInterval(0, 7.5, 'A'), PlaceInterval(40, 47.5, second), PlaceInterval(80, 87.5, 'C')))


class QualificationChecks(unittest.TestCase):
    def test_actual_source_counterexample_remains_false_on_both_independent_negative_episodes(self):
        _, p, samples = stream(); run = replay(samples); result = score_closed_holdout(run, labels(p))
        self.assertEqual(result['counts']['all_heldout_queries'], 2)
        self.assertEqual(result['counts']['fully_labeled_negative_queries'], 2)
        self.assertEqual(result['counts']['false_candidate_on_negative_query'], 2)
        self.assertEqual(result['conditional_false_candidate_fraction_negative_queries'], 1)
        self.assertIsNone(result['population_false_positive_rate'])
        self.assertFalse(result['auto_fix_authorized'])

    def test_frozen_index_never_learns_heldout_and_baseline_continual_behavior_differs(self):
        baseline, _, samples = stream(); run = replay(samples)
        self.assertEqual(len(run.training_windows), 1)
        self.assertEqual([q.candidate_old.start_s for q in run.queries], [0, 0])
        continual = baseline.MagneticRevisitDetector()
        for row in samples: last = continual.ingest(row)
        self.assertEqual(last.status, 'ambiguous')  # Old baseline enrolled the first held-out episode.
        self.assertEqual(run.queries[-1].status, 'candidate')

    def test_prefix_causality_and_training_snapshot_are_exact(self):
        _, _, samples = stream(); short = replay(samples[:32]); full = replay(samples)
        self.assertEqual(short.queries, full.queries[:1]); self.assertEqual(short.training_windows, full.training_windows)

    def test_training_decisions_are_not_returned_as_validation_candidates(self):
        _, _, rows = stream(); run = FrozenHoldout(8)
        for sample in rows[:16]: decision = run.ingest(sample)
        self.assertEqual(decision.status, 'training'); self.assertEqual(decision.candidates, ())
        self.assertEqual(run.queries, ())

    def test_missing_labels_keep_all_candidate_queries_unknown(self):
        _, _, samples = stream(); result = score_closed_holdout(replay(samples), None)
        self.assertEqual(result['counts']['candidate_queries'], 2)
        self.assertEqual(result['counts']['fully_labeled_negative_queries'], 0)
        self.assertIsNone(result['conditional_false_candidate_fraction_negative_queries'])

    def test_source_correlated_proxy_cannot_be_relabelled_independent_truth(self):
        _, p, samples = stream(); result = score_closed_holdout(replay(samples), labels(p, basis='SLAM-odometry-interpolated-proxy'))
        self.assertEqual(result['counts']['fully_labeled_negative_queries'], 0)

    def test_sparse_endpoint_labels_do_not_fill_a_complete_window(self):
        _, p, samples = stream(); sparse = PlaceLabels('independent-full-window-place-labels', 'authored-sparse', p,
            tuple(PlaceInterval(t, t, place) for t, place in [(7.5,'A'),(47.5,'B'),(87.5,'C')]))
        self.assertEqual(score_closed_holdout(replay(samples), sparse)['counts']['fully_labeled_negative_queries'], 0)

    def test_unknown_training_label_prevents_a_negative_query_claim(self):
        _, p, samples = stream(); missing = PlaceLabels('authored-counterexample', 'authored-missing-train', p,
            (PlaceInterval(40, 47.5, 'B'), PlaceInterval(80, 87.5, 'C')))
        result = score_closed_holdout(replay(samples), missing)
        self.assertEqual(result['counts']['unknown_training_window_labels'], 2)

    def test_conflicting_partial_interval_cannot_hide_behind_a_full_interval(self):
        _, p, samples = stream(); ordinary = labels(p)
        conflicting = PlaceLabels(ordinary.basis, ordinary.evidence_id, p, ordinary.intervals + (PlaceInterval(42,43,'other'),))
        self.assertEqual(score_closed_holdout(replay(samples), conflicting)['counts']['fully_labeled_negative_queries'], 1)

    def test_revisit_and_wrong_place_negative_are_separate(self):
        _, p, samples = stream(); result = score_closed_holdout(replay(samples), labels(p, second='A'))
        self.assertEqual(result['counts']['known_revisit_queries'], 1)
        self.assertEqual(result['counts']['correct_candidate_on_revisit'], 1)
        self.assertEqual(result['counts']['fully_labeled_negative_queries'], 1)

    def test_no_match_and_low_information_queries_remain_in_negative_denominator(self):
        baseline, p, rows = stream()
        for i in range(16,32):
            s=rows[i]; rows[i]=baseline.MagneticSample(s.t_s,s.sample_id,p,magnitude_ut=100+i)
        for i in range(32,48):
            s=rows[i]; rows[i]=baseline.MagneticSample(s.t_s,s.sample_id,p,magnitude_ut=50)
        run=replay(rows); result=score_closed_holdout(run,labels(p))
        self.assertEqual([q.status for q in run.queries],['no_match','low_information'])
        self.assertEqual(result['counts']['fully_labeled_negative_queries'],2)
        self.assertEqual(result['counts']['negative_query_abstentions'],2)
        self.assertEqual(result['counts']['false_candidate_on_negative_query'],0)

    def test_label_source_clock_scope_mismatch_is_unknown(self):
        baseline, p, rows=stream(); wrong=baseline.Provenance(p.device_id,p.sensor_id,p.calibration_id,p.frame_id,'another-clock')
        a=labels(wrong); self.assertEqual(score_closed_holdout(replay(rows),a)['counts']['fully_labeled_negative_queries'],0)

    def test_scoring_is_impossible_before_generation_close(self):
        with self.assertRaisesRegex(ValueError,'close all prediction'): score_closed_holdout(FrozenHoldout(8),None)

    def test_no_generation_can_resume_after_label_scoring(self):
        _,_,rows=stream(); run=replay(rows[:32]); score_closed_holdout(run,None)
        with self.assertRaisesRegex(ValueError,'generation closed'): run.ingest(rows[32])

    def test_split_crossing_window_is_excluded_not_added_to_training_or_scored(self):
        baseline,p,_=stream(); run=FrozenHoldout(4)
        for i in range(16): decision=run.ingest(baseline.MagneticSample(i*.5,str(i),p,magnitude_ut=40+i))
        self.assertEqual(decision.status,'split_boundary'); self.assertEqual(len(run.training_windows),0)
        self.assertEqual(len(run.queries),0); self.assertEqual(run.counts['excluded_split_boundary_windows'],1)

    def test_coverage_cap_fails_instead_of_evicting_a_negative_query(self):
        _,_,rows=stream(); run=FrozenHoldout(8,query_cap=1)
        with self.assertRaisesRegex(ValueError,'query cap'):
            for row in rows: run.ingest(row)
        self.assertEqual(len(run.queries),1)

    def test_invalid_and_rewound_source_time_is_not_a_new_training_episode(self):
        _,_,rows=stream(); run=FrozenHoldout(8)
        for row in rows[:32]: run.ingest(row)
        self.assertEqual(run.ingest(rows[0]).status,'invalid'); self.assertEqual(len(run.training_windows),1)

    def test_boolean_and_nonfinite_cutoffs_are_not_admitted(self):
        for value in (True,float('nan'),float('inf')):
            with self.assertRaises(ValueError): FrozenHoldout(value)


if __name__ == '__main__':
    unittest.main()
