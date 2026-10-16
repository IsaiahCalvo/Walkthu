"""MIT. Synthetic direction controls before real direction outputs."""
import math
import unittest
from assess_direction import CausalChord,angle_degrees,MIN_CHORD_M
class DirectionControls(unittest.TestCase):
    def line(self,axis=(1,0,0),step=.01):
        c=CausalChord();out=None
        for i in range(12):out=c.observe(i,i*50_000_000,tuple(i*step*v for v in axis),('clock','world'))
        return c,out
    def test_known_axis_forward_reverse_perpendicular(self):
        for axis in [(1,0,0),(-1,0,0),(0,1,0),(0,0,-1)]:
            _,r=self.line(axis);self.assertEqual(r['state'],'conditional');self.assertAlmostEqual(angle_degrees(tuple(v*.1 for v in r['unit']),tuple(v*.1 for v in axis)),0)
        self.assertEqual(angle_degrees([.1,0,0],[-.1,0,0]),180);self.assertEqual(angle_degrees([.1,0,0],[0,.1,0]),90)
    def test_fixed_rotation_changes_basis_not_person_yaw(self):
        _,a=self.line();_,b=self.line((0,1,0));rotated=(-a['unit'][1],a['unit'][0],a['unit'][2])
        self.assertAlmostEqual(angle_degrees(tuple(v*.1 for v in rotated),tuple(v*.1 for v in b['unit'])),0)
    def test_stationary_and_subthreshold_are_unknown(self):
        for step in [0,.004]:self.assertEqual(self.line(step=step)[1]['reason'],'estimated-chord-below-50mm')
    def test_exact_50mm_is_eligible(self):
        c=CausalChord()
        for i in range(11):r=c.observe(i,i*50_000_000,[i*.005,0,0],('clock','world'))
        self.assertEqual(r['state'],'conditional');self.assertAlmostEqual(r['estimated_chord_m'],MIN_CHORD_M)
    def test_500ms_history_and_no_future_endpoint_interpolation(self):
        c=CausalChord()
        for i in range(10):r=c.observe(i,i*50_000_000,[i*.01,0,0],('clock','world'))
        self.assertEqual(r['reason'],'lookback-unavailable')
        r=c.observe(10,500_000_001,[.1,0,0],('clock','world'));self.assertEqual(r['past_ns'],0);self.assertEqual(r['actual_interval_ns'],500_000_001)
    def test_prefix_causal_with_future_modified(self):
        c=CausalChord();prefix=[]
        for i in range(11):prefix.append(c.observe(i,i*50_000_000,[i*.01,0,0],('clock','world')))
        before=dict(prefix[-1]);c.observe(11,550_000_000,[100,100,100],('clock','world'));self.assertEqual(prefix[-1],before)
    def test_clock_rollback_or_index_gap_sticky_unknown(self):
        for index,stamp in [(13,600_000_000),(12,400_000_000),(12,700_000_000)]:
            c,_=self.line();r=c.observe(index,stamp,[1,0,0],('clock','world'));self.assertEqual(r['state'],'unknown');self.assertIn('reset-required',r['reason'])
    def test_loss_and_epoch_change_need_new_explicit_owner(self):
        c,_=self.line();c.unavailable();self.assertEqual(c.observe(12,600_000_000,[1,0,0],('clock','world'))['state'],'unknown')
        c,_=self.line();r=c.observe(12,600_000_000,[1,0,0],('clock','other'));self.assertEqual(r['reason'],'source-epoch-reset-required')
    def test_bounded_history_and_invalid_context(self):
        c=CausalChord()
        for i in range(65):r=c.observe(i,i*1_000_000,[i*.01,0,0],('clock','world'))
        self.assertIn('bounded-history',r['reason'])
        self.assertEqual(CausalChord().observe(True,0,[0,0,0],('clock','world'))['state'],'unknown')
    def test_reference_minimum_is_only_an_assessment_gate(self):
        c,r=self.line();self.assertEqual(r['state'],'conditional')
        with self.assertRaises(ValueError):angle_degrees([.1,0,0],[.01,0,0])
