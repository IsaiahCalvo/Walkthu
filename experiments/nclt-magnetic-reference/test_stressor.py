from dataclasses import replace
import math
from pathlib import Path
import random
import tempfile
import time
import unittest
from unittest.mock import patch

from engine import ClockSample, Index, Pair, SOURCE, Window, dtw, emit_windows, envelopes, exact_time, generate, read_magnetic
from scoring import Reference, nearest_past, read_references, spatial_support, summarize
from collections import Counter

A=(40,43,47,52,46,38,33,39,48,55,49,41,35,42,50,44)


def window(values,start=0,identifier=0):
    rows=tuple(ClockSample(i,str(start+i*500000),start+i*500000,float(v)) for i,v in enumerate(values))
    return Window(identifier,rows,tuple(float(v) for v in values))


class StressControls(unittest.TestCase):
    def test_exact_epoch_text_without_float_subtraction(self):
        self.assertEqual(exact_time('1326047925396067'),1326047925396067)
        self.assertEqual(exact_time('1.326047925396067e15'),1326047925396067)
        with self.assertRaises(ValueError):exact_time('1.5')

    def test_units_and_raw_clock_retained(self):
        with tempfile.TemporaryDirectory() as d:
            p=Path(d)/'ms25.csv';p.write_text('1326047925396067,0.3,0.4,0,0,0,0,0,0,0\n')
            rows,_=read_magnetic(p)
            self.assertEqual(rows[0].magnitude_ut,50)
            self.assertEqual(rows[0].raw_time_text,'1326047925396067')

    def test_source_cannot_claim_native_calibration(self):
        with self.assertRaises(ValueError):replace(SOURCE,calibration_state='known')
        with self.assertRaises(ValueError):replace(SOURCE,qualified_relocation=True)
        self.assertIsNone(SOURCE.native_timestamp);self.assertIsNone(SOURCE.receipt_timestamp)

    def test_reverse_anchors_old_start(self):
        index=Index();index.enroll(window(A))
        status,pair=index.query(window(A[::-1],50000000,1),'verification')
        self.assertEqual(status,'candidate');self.assertEqual(pair.direction,'reverse')
        self.assertEqual(pair.prior_us,0)

    def test_local_speed_warp(self):
        warped=A[:4]+(A[3],)+A[4:9]+A[10:]
        self.assertGreater(math.sqrt(sum((a-b)**2 for a,b in zip(A,warped))/16),1.5)
        index=Index();index.enroll(window(A))
        self.assertEqual(index.query(window(warped,50000000,1),'verification')[0],'candidate')

    def test_repeated_episodes_abstain(self):
        index=Index();index.enroll(window(A));index.enroll(window(A,50000000,1))
        self.assertEqual(index.query(window(A,100000000,2),'verification')[0],'ambiguous')

    def test_separation_boundary(self):
        index=Index();index.enroll(window(A))
        self.assertEqual(index.query(window(A,37499999,1),'verification')[0],'no_match')
        self.assertEqual(index.query(window(A,37500000,1),'verification')[0],'candidate')

    def test_gap_and_invalid_magnitude_reset(self):
        rows=[ClockSample(i,str(i*500000),i*500000,float(A[i])) for i in range(8)]
        rows += [ClockSample(i,str(30000000+i*500000),30000000+i*500000,float(A[i])) for i in range(8,16)]
        self.assertEqual(list(emit_windows(rows,Counter())),[])
        rows[7]=replace(rows[7],magnitude_ut=None)
        self.assertEqual(list(emit_windows(rows,Counter())),[])

    def test_nonincreasing_clock_preserves_unknown_reset(self):
        rows=[ClockSample(i,str(i*500000),i*500000,float(A[i])) for i in range(16)]
        rows.insert(8,rows[7]);counts=Counter()
        self.assertEqual(list(emit_windows(rows,counts)),[])
        self.assertEqual(counts['invalid_nonincreasing_source_clock'],1)

    def test_query_before_current_enrollment(self):
        original=Index.query
        def checked(index,current,phase):
            self.assertTrue(all(old.id!=current.id for old,_,_ in index.rows))
            return original(index,current,phase)
        rows=[ClockSample(i,str(i*500000),i*500000,float(A[i%16])) for i in range(200)]
        with patch.object(Index,'query',checked):generate(rows,'continually_learning',time.monotonic()+10)

    def test_no_frozen_verification_enrollment(self):
        rows=[ClockSample(i,str(i*500000),i*500000,float(A[i%16])) for i in range(200)]
        _,d=generate(rows,'frozen_first_half',time.monotonic()+10)
        self.assertFalse(d['verification_enrollment'])
        self.assertEqual(d['retained_history_windows'],d['phase_counts']['first_half']['enrolled'])

    def test_causal_query_prefix_continual(self):
        rows=[ClockSample(i,str(i*500000),i*500000,float(A[i%16])) for i in range(200)]
        a,_=generate(rows[:150],'continually_learning',time.monotonic()+10)
        b,_=generate(rows,'continually_learning',time.monotonic()+10)
        # TIME midpoint changes the label only, not candidate selection.
        self.assertEqual([(p.current_us,p.prior_us,p.direction,p.distance_ut) for p in a],
                         [(p.current_us,p.prior_us,p.direction,p.distance_ut) for p in b if p.current_us<=rows[149].source_time_us])

    def test_history_bound_and_fifo_are_real(self):
        index=Index()
        for i in range(1030):index.enroll(window(A,i*50000000,i))
        self.assertEqual(len(index.rows),1024)
        self.assertEqual(index.rows[0][0].id,6)
        self.assertEqual(index.rows[-1][0].id,1029)

    def test_clock_or_frame_change_cannot_match_old_history(self):
        index=Index();index.enroll(window(A))
        for source in [replace(SOURCE,clock_id='other-clock'),replace(SOURCE,sensor_frame='other-frame')]:
            current=replace(window(A,50000000,1),source=source)
            self.assertEqual(index.query(current,'verification')[0],'no_match')

    def test_safe_pruning_matches_frozen_utility(self):
        rng=random.Random(96812)
        for i in range(1000):
            old=tuple(rng.uniform(20,80) for _ in range(16))
            current=old if i%4==0 else old[::-1] if i%4==1 else tuple(v+rng.uniform(-2,2) for v in old) if i%4==2 else tuple(rng.uniform(20,80) for _ in range(16))
            expected=min((dtw(values,current)[0],direction=='reverse',direction) for direction,values in [('forward',old),('reverse',old[::-1])])
            index=Index();index.enroll(window(old))
            status,pair=index.query(window(current,50000000,1),'verification')
            self.assertEqual(status=='candidate',expected[0]<=1.5)
            if pair:self.assertEqual((pair.distance_ut,pair.direction),(expected[0],expected[2]))

    def test_exact_distance_threshold(self):
        old=tuple(float(v) for v in A)
        for delta,passes in [(1.5,True),(1.500001,False)]:
            # Alternating extreme values make the diagonal the unique cheapest path.
            old=(10.,100.)*8;current=tuple(v+delta for v in old)
            index=Index();index.enroll(window(old));status,_=index.query(window(current,50000000,1),'verification')
            self.assertEqual(status=='candidate',passes)

    def test_distinct_signature_collision_is_preserved(self):
        index=Index();index.enroll(window(A));_,pair=index.query(window(A,50000000,1),'verification')
        refs=[Reference('',pair.prior_us,(0,0,0)),Reference('',pair.current_us,(100,0,0))]
        result=summarize([pair],refs,100000,'authored')
        self.assertEqual(result['outcomes'],{'conflicting_proxy':1})
        self.assertIsNone(result['population_false_positive_rate']);self.assertFalse(result['qualified_relocation'])

    def test_graph_exact_join_excludes_interpolated_or_nearest(self):
        with tempfile.TemporaryDirectory() as d:
            truth=Path(d)/'t';cov=Path(d)/'c'
            truth.write_text('100,0,0,0,0,0,0\n200,1,0,0,0,0,0\n300,2,0,0,0,0,0\n')
            cov.write_text('100,0\n201,0\n300,0\n')
            _,graph,counts=read_references(truth,cov)
            self.assertEqual([r.source_time_us for r in graph],[100,300])
            self.assertEqual(counts['graph_timestamps_without_exact_dense_join'],1)

    def test_past_only_and_age_boundary(self):
        refs=[Reference('',100,(0,0,0)),Reference('',200,(100,0,0))];times=[100,200]
        self.assertEqual(nearest_past(refs,times,199,99)[0].source_time_us,100)
        self.assertIsNone(nearest_past(refs,times,199,98)[0])
        self.assertIsNone(nearest_past(refs,times,99,100)[0])

    def test_missing_reference_is_not_backfilled(self):
        refs=[Reference('',0,(0,0,0)),Reference('',100,None)]
        result=summarize([Pair(100,0,'forward',0,'verification')],refs,100000,'authored')
        self.assertEqual(result['outcomes'],{'unknown_nonfinite_reference_position':1})

    def test_reference_negative_support_has_denominator(self):
        refs=[Reference('',0,(0,0,0)),Reference('',50000000,(100,0,0))]
        result=spatial_support(refs,25000000)
        self.assertEqual(result['pair_counts']['pairs'],1);self.assertEqual(result['pair_counts']['distant_ge8m'],1)


if __name__=='__main__':unittest.main()
