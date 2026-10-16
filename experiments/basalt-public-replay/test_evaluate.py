import unittest
from evaluate import audit


def output(t,x=0,eligible=True):return dict(target_ns=t,consumed_imu_ns=t+2_500_000,emission_steady_ns=0,receipt_steady_ns=1,revision=0,finite=True,position=[x,0,0],quaternion_wxyz=[1,0,0,0],source_valid=True,support_lost=False,current_unique_landmark_ids=40,shared_unique_landmark_ids=40,bbox_area_ratio=.2,synthetic_support_eligible=eligible,native_qualified_position=False,maximum_consumed_imu_gap_ns=5_000_000,source_clock='TUMVI-export-author-shared-nanoseconds-center-of-image-exposure',clock_epoch='room1-author-export-1',frame_epoch='Basalt-source-initial-origin-1',frame='Basalt-local-world-from-IMU-body-T_world_imu',units='m',native_build=None,native_acquisition_uncertainty_ns=None,sensor_to_host_mapping=None,physical_up_qualification=None)
def truth(t,x=0):return dict(t_ns=t,position=[x,0,0],quaternion_wxyz=[1,0,0,0])


class PublicScorerTests(unittest.TestCase):
 def test_future_only_origin_does_not_borrow_later_anchor(self):
  result=audit([output(0),output(50_000_000,100)],[truth(1_000_000),truth(50_000_000,1)],[0,50_000_000])
  self.assertFalse(result['first_origin_anchor_available']);self.assertEqual(result['unscorable_supported'],2)
 def test_reference20ms_inclusive_and_no_later_alignment(self):
  result=audit([output(20_000_000,0),output(50_000_000,3)],[truth(0,10),truth(30_000_000,11)],[20_000_000,50_000_000])
  self.assertEqual(result['supported_translation_error_m']['max'],2);self.assertEqual(result['reference_past_association_ms']['max'],20)
  result=audit([output(20_000_001)],[truth(0)],[20_000_001]);self.assertFalse(result['first_origin_anchor_available'])
 def test_nonfinite_first_origin_unknown_and_controls_never_score(self):
  first=output(0,eligible=False);first.update(finite=False,position=None)
  result=audit([first,output(50_000_000,99)],[truth(0),truth(50_000_000,1)],[0,50_000_000]);self.assertFalse(result['first_origin_anchor_available'])
  result=audit([output(0)],[truth(0)],[0],control='frozen');self.assertEqual(result['diagnostic_supported'],0);self.assertEqual(result['output_contract_violations'],1)
 def test_bad_clock_revision_order_and_missing_rows_remain_visible(self):
  rows=[output(0),output(50_000_000),output(25_000_000),output(100_000_000)];rows[1]['revision']=1;rows[-1]['consumed_imu_ns']=110_000_001
  result=audit(rows,[truth(t)for t in [0,25_000_000,50_000_000,100_000_000]],[0,25_000_000,50_000_000,100_000_000,150_000_000])
  self.assertEqual(result['diagnostic_supported'],1);self.assertEqual(result['output_contract_violations'],3);self.assertEqual(result['missing_output_queries'],1)
 def test_first_origin_clock_revision_target_and_frame_must_be_safe(self):
  for key,value in [('revision',1),('consumed_imu_ns',-1),('target_ns',1),('units','cm'),('frame_epoch','different'),('clock_epoch','different'),('maximum_consumed_imu_gap_ns',20_000_001)]:
   first=output(0,eligible=False);first[key]=value
   result=audit([first,output(50_000_000,999)],[truth(0),truth(50_000_000,1)],[0,50_000_000])
   self.assertFalse(result['first_origin_anchor_available'],key)
   self.assertIsNone(result['supported_translation_error_m']['rmse'])
 def test_frame_loss_latches_unknown_in_independent_scorer(self):
  rows=[output(0),output(50_000_000),output(100_000_000)];rows[1]['frame_epoch']='unexpected'
  result=audit(rows,[truth(0),truth(50_000_000),truth(100_000_000)],[0,50_000_000,100_000_000])
  self.assertEqual(result['diagnostic_supported'],1);self.assertEqual(result['output_contract_violations'],2)

 def test_duplicate_references_rejected(self):
  with self.assertRaises(ValueError):audit([output(0)],[truth(0),truth(0)],[0])


if __name__=='__main__':unittest.main()
