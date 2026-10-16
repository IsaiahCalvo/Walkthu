import math
import unittest
from dataclasses import replace
from provided_grid import GridPair, GridWindow, SOURCE, compare, generate, score, windows

A=(40,43,47,52,46,38,33,39,48,55,49,41,35,42,50,44)


def window(values,start=0,identifier=0):
    return GridWindow(identifier,tuple(range(start,start+16)),tuple((start+i)*.5 for i in range(16)),tuple(values))


class AuthoredControls(unittest.TestCase):
    def test_unknowns_are_never_calibrated_or_qualified(self):
        self.assertEqual(SOURCE.calibration_state,'unknown')
        self.assertIsNone(SOURCE.native_timestamp);self.assertIsNone(SOURCE.receipt_timestamp)
        self.assertFalse(SOURCE.qualified_relocation)
        with self.assertRaisesRegex(ValueError,'cannot claim'):
            replace(SOURCE,calibration_state='calibrated')
        with self.assertRaisesRegex(ValueError,'cannot claim'):
            replace(SOURCE,qualified_relocation=True)

    def test_reverse_exact_start_anchor(self):
        status,pair=compare(window(A[::-1],100,1),[window(A)])
        self.assertEqual(status,'candidate');self.assertEqual(pair.prior_index,0)
        self.assertEqual(pair.direction,'reverse')

    def test_same_signature_distinct_place_conflict(self):
        _,pair=compare(window(A,100,1),[window(A)])
        positions=[(math.nan,)*3]*116
        positions[15]=(0,0,0);positions[115]=(100,0,0)
        result=score([pair],positions,2)
        self.assertEqual(result['outcomes'],{'conflicting':1});self.assertFalse(result['qualified_relocation'])

    def test_missing_reference_stays_unknown_without_backfill(self):
        result=score([GridPair(2,0,'forward',0)],[(0,0,0),(0,0,0),(math.nan,0,0)],2)
        self.assertEqual(result['outcomes'],{'unknown_missing_finite_endpoint':1})

    def test_unknown_frame_or_clock_abstains(self):
        result=score([GridPair(2,0,'forward',0)],[(0,0,0)]*3,2,False)
        self.assertEqual(result['outcomes'],{'unknown_source_clock_or_frame_contract':1})

    def test_future_reference_not_selected(self):
        result=score([GridPair(2,0,'forward',0)],[(0,0,0),(0,0,0),(math.nan,0,0),(0,0,0)],2)
        self.assertEqual(result['scored_pairs'],0)

    def test_no_verification_enrollment(self):
        rows=[(i,A[i%16]) for i in range(400)]
        _,a=generate(rows,2,100)
        _,b=generate(rows,2,100,'continually_learning_diagnostic')
        self.assertEqual(a['enrolled_verification_windows'],0)
        self.assertGreater(b['enrolled_verification_windows'],0)
        self.assertEqual(a['enrolled_first_half_windows'],b['enrolled_first_half_windows'])

    def test_causal_prefix(self):
        rows=[(i,A[i%16]) for i in range(400)]
        prefix,_=generate(rows[:300],2,80)
        full,_=generate(rows,2,80)
        self.assertEqual(prefix,[p for p in full if p.current_index<300])

    def test_constant_abstains(self):
        pairs,d=generate([(i,40) for i in range(400)],2,100)
        self.assertEqual(pairs,[]);self.assertEqual(set(d['statuses']),{'low_information'})

    def test_alias_episodes_abstain(self):
        status,pair=compare(window(A,200,2),[window(A),window(A,80,1)])
        self.assertEqual(status,'ambiguous');self.assertIsNone(pair)

    def test_invalid_value_keeps_unknown_gap(self):
        produced=list(windows([(i,float(A[i%16])) for i in range(8)]+[(8,None)]+[(i,float(A[i%16])) for i in range(9,16)],2))
        self.assertEqual(produced,[])

    def test_numeric_distance_overflow_stays_unknown(self):
        result=score([GridPair(1,0,'forward',0)],[(-1e308,0,0),(1e308,0,0)],2)
        self.assertEqual(result['outcomes'],{'unknown_numeric_distance_overflow':1})

    def test_nominal_clock_gap_is_not_hidden(self):
        produced=list(windows([(i,float(A[i%16])) for i in list(range(8))+list(range(100,108))],2))
        self.assertEqual(produced,[])


if __name__=='__main__':unittest.main()
