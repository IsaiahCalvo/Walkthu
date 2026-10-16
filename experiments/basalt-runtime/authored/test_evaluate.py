import unittest
import numpy as np
from evaluate import audit,pose


def output(t,x,eligible=True):
 return dict(target_ns=t,consumed_imu_ns=t+2500000,emission_steady_ns=10000000+t,
 receipt_steady_ns=10000001+t,revision=0,finite=True,position=[x,0,0],quaternion_wxyz=[1,0,0,0],
 synthetic_support_eligible=eligible,native_qualified_position=False)


def truth(t,x):return dict(t_ns=t,position=[x,0,0],quaternion_wxyz=[1,0,0,0])


class ScorerTests(unittest.TestCase):
 def test_only_first_origin_used_and_empty_support_does_not_score(self):
  rows=[output(0,0,False),output(50000000,3),output(100000000,100,False),output(150000000,5)]
  refs=[truth(0,10),truth(50000000,11),truth(100000000,12),truth(150000000,13)]
  result=audit(rows,refs,4)
  self.assertEqual(result['eligible_translation_error_m']['count'],2)
  self.assertEqual(result['eligible_translation_error_m']['rmse'],2)
  self.assertEqual(result['eligible_consecutive_step_error_m']['count'],0)
  self.assertEqual(result['native_qualified_positions'],0)

 def test_nonfinite_first_emission_never_borrows_later_origin(self):
  rows=[output(0,0,False),output(50000000,999)]
  rows[0].update(finite=False,position=None,quaternion_wxyz=None)
  result=audit(rows,[truth(0,0),truth(50000000,1)],2)
  self.assertFalse(result['first_origin_anchor_available'])
  self.assertEqual(result['unscorable_eligible'],1)
  self.assertIsNone(result['eligible_translation_error_m']['rmse'])

 def test_missing_origin_never_borrows_later_truth(self):
  rows=[output(0,0,False),output(50000000,1)]
  result=audit(rows,[truth(50000000,1)],2)
  self.assertFalse(result['first_origin_anchor_available'])
  self.assertEqual(result['unscorable_eligible'],1)
  self.assertIsNone(result['eligible_translation_error_m']['rmse'])

 def test_rotated_first_origin_is_composed_without_later_fit(self):
  q=[np.sqrt(.5),0,0,np.sqrt(.5)]
  rows=[output(0,5,False),output(50000000,5)];rows[0]['quaternion_wxyz']=q;rows[1]['quaternion_wxyz']=q;rows[1]['position']=[5,1,0]
  result=audit(rows,[truth(0,10),truth(50000000,11)],2)
  self.assertLess(result['eligible_translation_error_m']['max'],1e-12)
  self.assertEqual(result['consumed_imu_lookahead_source_ms']['max'],2.5)

 def test_retrograde_duplicate_or_invalid_delay_never_score(self):
  rows=[output(0,0),output(50000000,1),output(50000000,900),output(25000000,900),output(100000000,900)]
  rows[-1]['consumed_imu_ns']=110000001
  result=audit(rows,[truth(0,0),truth(50000000,1),truth(25000000,0),truth(100000000,2)],4)
  self.assertFalse(result['target_order_strict'])
  self.assertEqual(result['reported_support_eligible'],5)
  self.assertEqual(result['output_contract_violations'],3)
  self.assertEqual(result['synthetic_support_eligible'],2)
  self.assertEqual(result['eligible_translation_error_m']['max'],0)

 def test_invalid_pose_and_accidental_native_qualification_fail_closed(self):
  with self.assertRaises(ValueError):pose(dict(position=[float('nan'),0,0],quaternion_wxyz=[1,0,0,0]))
  row=output(0,0);row['native_qualified_position']=True
  with self.assertRaises(ValueError):audit([row],[truth(0,0)],1)


if __name__=='__main__':unittest.main()
