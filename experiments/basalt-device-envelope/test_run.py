"""Authored bounded orchestration/source-clock tests; no public dataset or estimator."""
import json,sys,tempfile,unittest
from pathlib import Path
from run import comparable_targets,execute,raw_clock_check,rows
class RunTests(unittest.TestCase):
 def setUp(self):self.tmp=tempfile.TemporaryDirectory(prefix='walkthu-envelope-run-');self.root=Path(self.tmp.name)
 def tearDown(self):self.tmp.cleanup()
 def test_actual_retained_clock_membership_and_strict_existing_gap_delay_gates(self):
  p=self.root/'imu';p.write_text('#header\n1234567890123456789,0,0,0,0,0,0\n1234567890173456789,0,0,0,0,0,0\n')
  row=dict(target_ns=1234567890133456789,consumed_imu_ns=1234567890173456789,maximum_consumed_imu_gap_ns=50000000,native_qualified_position=False)
  a=raw_clock_check([row],p);self.assertEqual(a['reported_gap_above20ms_outputs'],1);self.assertEqual(a['support_delay_above10ms_outputs'],1);self.assertEqual(a['consumed_not_in_retained_source'],0)
  row['consumed_imu_ns']=row['target_ns'];self.assertEqual(raw_clock_check([row],p)['consumed_not_in_retained_source'],1)
 def test_subprocess_failure_and_deadline_preserve_nonzero(self):
  r=execute([sys.executable,'-c','raise SystemExit(7)'],self.root/'failure.log',2);self.assertEqual(r['exit_code'],7)
  r=execute([sys.executable,'-c','import time;time.sleep(10)'],self.root/'deadline.log',.05);self.assertEqual(r['exit_code'],124)
 def test_missing_and_partial_output_rows_remain_unknown_or_malformed(self):
  self.assertEqual(rows(self.root/'missing'),([],1));p=self.root/'partial';p.write_text('{"finite":true}\n{')
  parsed,bad=rows(p);self.assertEqual(len(parsed),1);self.assertEqual(bad,1)
 def test_paired_comparison_requires_contract_and_latches_loss_not_reported_flag(self):
  rows=[dict(target_ns=i,finite=True,source_valid=True,support_lost=False,synthetic_support_eligible=True,current_unique_landmark_ids=40,shared_unique_landmark_ids=40,bbox_area_ratio=.2)for i in [1,2,3]]
  self.assertEqual(comparable_targets(rows,[1,2,3],lambda r,e:True),{1,2,3})
  self.assertEqual(comparable_targets(rows,[1,2,3],lambda r,e:r['target_ns']!=2),{1})
if __name__=='__main__':unittest.main()
