"""Authored UNRUN. No public sensor rows/image decode; deterministic integers/calibration/batches."""
import unittest,copy
from prepare import calibration,paired_batches,ns,q2
class Prepare(unittest.TestCase):
 def test_int64_text(self):
  self.assertEqual(ns('9007199254740993'),9007199254740993)
  for s in ['01','-1','1.0','9223372036854775808','１２']:self.assertRaises(ValueError,ns,s)
 def test_q2_exact_integer_centroid_and_overflow(self):
  import numpy as np
  a=np.zeros((512,512),np.uint16);a[:2,:2]=[[0,256],[512,768]];self.assertEqual(int(q2(a)[0,0]),1)
  a.fill(65535);self.assertTrue((q2(a)==255).all())
 def test_K_and_extrinsics_preserved_bias_not_twice(self):
  c={'value0':{'resolution':[[512,512]],'intrinsics':[{'camera_type':'ds','intrinsics':{'fx':400.,'fy':420.,'cx':250.,'cy':251.,'xi':.2,'alpha':.6}}],'T_imu_cam':[{'untouched':[1,2,3]}],'calib_accel_bias':[1]*9,'calib_gyro_bias':[2]*12,'imu_update_rate':200}}
  before=copy.deepcopy(c);out=calibration(c)['value0'];self.assertEqual(c,before);self.assertEqual(out['intrinsics'][0]['intrinsics']['cx'],124.75);self.assertEqual(out['intrinsics'][0]['intrinsics']['xi'],.2);self.assertEqual(out['T_imu_cam'],c['value0']['T_imu_cam']);self.assertEqual(out['calib_gyro_bias'],[0.]*12)
 def test_causal_exact_first_later_no_double_ingestion(self):
  cameras=[{'source_ns':'1000000000'},{'source_ns':'1050000000'}];imus=[[str(t),'1','2','3','4','5','6']for t in range(980000000,1060000000,5000000)]
  b=list(paired_batches(cameras,imus));self.assertEqual([len(x[1])for x in b],[12,20]);self.assertEqual(b[0][1][-1]['sourceClock']['value'],'1005000000');self.assertEqual(b[1][1][0]['ordinal'],12);self.assertEqual(b[0][1][0]['vector'],[4.,5.,6.])
 def test_overflow_and_missing_later_fail_no_drop(self):
  c=[{'source_ns':'1000000000'}];self.assertRaises(ValueError,lambda:list(paired_batches(c,[['0','0','0','0','0','0','0']])))
  rows=[[str(t),'0','0','0','0','0','0']for t in range(0,2000000000,10000000)];self.assertRaises(ValueError,lambda:list(paired_batches(c,rows)))
if __name__=='__main__':unittest.main()
