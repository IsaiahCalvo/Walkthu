import unittest,json,tempfile
from pathlib import Path
from unittest.mock import patch
import tail_audit
from tail_audit import audit,scorer
class FirstOrigin(unittest.TestCase):
 def setUp(self):self.source=scorer()
 def pose(self,t,x=0):return {'t_ns':t,'position':[x,0,0],'quaternion_wxyz':[1,0,0,0]}
 def output(self,t,x=0,**changes):
  r={**self.pose(t,x),'target_ns':t,'consumed_imu_ns':t+1000000,'maximum_consumed_imu_gap_ns':5000000,'emission_steady_ns':1,'receipt_steady_ns':2,'revision':0,'finite':True,'source_valid':True,'support_lost':False,'synthetic_support_eligible':False,'native_qualified_position':False,'source_clock':'TUMVI-export-author-shared-nanoseconds-center-of-image-exposure','clock_epoch':'room1-author-export-1','frame_epoch':'Basalt-source-initial-origin-1','frame':'Basalt-local-world-from-IMU-body-T_world_imu','units':'m','native_build':None,'native_acquisition_uncertainty_ns':None,'sensor_to_host_mapping':None,'physical_up_qualification':None,'current_unique_landmark_ids':40,'shared_unique_landmark_ids':40,'bbox_area_ratio':.2};r.update(changes);return r
 def test_loss_tail_is_descriptive_never_requalified_or_reanchored(self):
  rows=[self.output(1,x=10),self.output(150000001,x=12,support_lost=True)];truth=[self.pose(1,x=0),self.pose(150000001,x=1)];r=audit(rows,truth,[1,150000001],self.source)
  self.assertEqual(r['groups']['original_loss_tail_UNQUALIFIED']['translation_error_m']['max'],1);self.assertEqual(r['counters']['recovered_or_newly_qualified_positions'],0);self.assertTrue(rows[1]['support_lost']);self.assertFalse(rows[1]['synthetic_support_eligible'])
 def test_invalid_first_pose_cannot_borrow_later_origin(self):
  r=audit([self.output(1,source_valid=False),self.output(150000001,support_lost=True)],[self.pose(1),self.pose(150000001)],[1,150000001],self.source);self.assertFalse(r['first_emitted_origin_available']);self.assertEqual(r['groups']['original_loss_tail_UNQUALIFIED']['translation_error_m']['count'],0)
 def test_fractional_or_boolean_timestamps_cannot_anchor_or_score(self):
  for field,value in [('target_ns',1.5),('target_ns',True),('revision',False),('consumed_imu_ns',1000001.5)]:
   row=self.output(1,**{field:value});r=audit([row],[self.pose(1)],[1],self.source);self.assertFalse(r['first_emitted_origin_available']);self.assertEqual(r['counters']['temporal_or_order_invalid_outputs'],1)
 def test_fresh_failure_receipt_preserves_all11_cases_and_previous_success(self):
  with tempfile.TemporaryDirectory()as directory,patch.object(tail_audit,'HERE',Path(directory)):
   self.assertEqual(tail_audit.run(),1);output=Path(directory)/'results/tail-audit.json';first=json.loads(output.read_text());self.assertEqual(len(first['cases']),11);self.assertEqual(first['completed_case_count'],0);self.assertEqual(first['status'],'failed')
   output.write_text(json.dumps({'status':'completed','run_id':'prior-authored-success'}));self.assertEqual(tail_audit.run(),1);second=json.loads(output.read_text());self.assertNotEqual(first['run_id'],second['run_id']);self.assertEqual(len(second['cases']),11);history=list((Path(directory)/'results/history').glob('*'));self.assertEqual(json.loads(history[0].read_text())['run_id'],'prior-authored-success')
 def test_future_reference_does_not_anchor(self):self.assertFalse(audit([self.output(1)],[self.pose(2)],[1],self.source)['first_emitted_origin_available'])
 def test_reference_lag_boundary_20ms_inclusive(self):
  self.assertTrue(audit([self.output(20000001)],[self.pose(1)],[20000001],self.source)['first_emitted_origin_available']);self.assertFalse(audit([self.output(20000002)],[self.pose(1)],[20000002],self.source)['first_emitted_origin_available'])
 def test_source_invalid_controls_never_receive_tail_residuals(self):
  r=audit([self.output(1),self.output(150000001,source_valid=False,support_lost=True)],[self.pose(1),self.pose(150000001)],[1,150000001],self.source);self.assertEqual(r['groups']['original_loss_tail_UNQUALIFIED']['candidate_rows'],0)
if __name__=='__main__':unittest.main()
