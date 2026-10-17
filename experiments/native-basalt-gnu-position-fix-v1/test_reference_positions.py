# SPDX-License-Identifier: MIT
import unittest
from reference_positions import positions_at_lines
class ReferencePositions(unittest.TestCase):
 def test_only_positions_no_orientation_parse(self):
  lines=['0,1,2,999,not-a-quaternion,still-not,unused,ignored\n','10000000,3,6,999,no,no,no,no\n'];v,m=positions_at_lines(lines,[5000000],2);self.assertEqual((v[5000000]['x'],v[5000000]['y']),(2,4));self.assertEqual(m['orientation_fields_parsed'],0)
 def test_missing_bracket_is_unknown_no_later_anchor(self):
  v,_=positions_at_lines(['10,0,0,0,0,0,0,0','30000011,1,1,1,0,0,0,0'],[0,20],2);self.assertIsNone(v[0]);self.assertIsNone(v[20])
 def test_no_extrapolation_or_clock_offset(self):
  v,m=positions_at_lines(['10,1,2,3,0,0,0,0','20,3,4,5,0,0,0,0'],[0,15,30],2);self.assertIsNone(v[0]);self.assertIsNone(v[30]);self.assertEqual(v[15]['x'],2);self.assertFalse(m['clock_offset_fit'])
 def test_bad_reference_order_and_denominator_fail(self):
  with self.assertRaises(ValueError):positions_at_lines(['10,1,2,3,0,0,0,0','9,1,2,3,0,0,0,0'],[10],2)
  with self.assertRaises(ValueError):positions_at_lines(['10,1,2,3,0,0,0,0'],[10],2)
if __name__=='__main__':unittest.main()
