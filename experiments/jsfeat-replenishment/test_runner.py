import importlib.util,json,os,sys,tempfile,time,unittest
from pathlib import Path
from unittest.mock import patch
spec=importlib.util.spec_from_file_location('jsfeat_replenishment_runner',Path(__file__).with_name('run.py'));runner=importlib.util.module_from_spec(spec);spec.loader.exec_module(runner)
class FailClosed(unittest.TestCase):
 def setUp(self):
  self.temp=tempfile.TemporaryDirectory();self.root=Path(self.temp.name);(self.root/'results').mkdir();self.here=patch.object(runner,'HERE',self.root);self.here.start();self.external=patch.object(runner,'EXTERNAL',self.root/'external');self.external.start();runner.EXTERNAL.mkdir()
 def tearDown(self):self.external.stop();self.here.stop();self.temp.cleanup()
 def test_child_failure_cannot_return_success_and_stale_run_is_replaced(self):
  runner.save('replay.json',{'status':'passed','execution_integrity_ok':True})
  def failed_run():
   child=runner.command([sys.executable,'-c','raise SystemExit(7)'],runner.EXTERNAL/'failure.log',6)
   self.assertEqual(child['exit_code'],7);return False
  with patch.object(runner,'run',failed_run):self.assertEqual(runner.dispatch('run'),1)
  self.assertEqual(json.loads((self.root/'results/replay.json').read_text())['status'],'failed')
 def test_contract_failure_is_nonzero_with_failed_receipt(self):
  with patch.object(runner,'run',lambda:False):self.assertEqual(runner.dispatch('run'),1)
  r=json.loads((self.root/'results/replay.json').read_text());self.assertFalse(r['execution_integrity_ok']);self.assertEqual(len(r['cases']),3);self.assertEqual(r['expected_case_count'],3)
 def test_exception_is_failed_receipt(self):
  with patch.object(runner,'run',side_effect=ValueError('authored invalid contract')):self.assertEqual(runner.dispatch('run'),1)
  self.assertEqual(json.loads((self.root/'results/action-receipt.json').read_text())['status'],'failed')
 def test_exhausted_budget_does_not_spawn(self):
  with patch.object(runner.subprocess,'Popen')as popen:
   with self.assertRaises(ValueError):runner.command(['false'],runner.EXTERNAL/'never.log',0)
   popen.assert_not_called()
 def test_disk_reservation_does_not_spawn(self):
  with patch.object(runner,'disk',return_value=100*1024*1024),patch.object(runner.subprocess,'Popen')as popen:
   with self.assertRaises(ValueError):runner.command(['false'],runner.EXTERNAL/'never.log',10)
   popen.assert_not_called()
 def test_timeout_cleans_TERM_ignoring_descendant_after_leader_exits(self):
  pidfile=runner.EXTERNAL/'descendant.pid'
  script='import subprocess,sys,time\nchild=subprocess.Popen([sys.executable,"-c","import os,signal,sys,time;signal.signal(signal.SIGTERM,signal.SIG_IGN);open(sys.argv[1],\\"w\\").write(str(os.getpid()));time.sleep(60)",sys.argv[1]])\ntime.sleep(60)'
  result=runner.command([sys.executable,'-c',script,pidfile],runner.EXTERNAL/'descendant.log',7)
  self.assertEqual(result['exit_code'],124);self.assertLess(result['wall_s'],8);self.assertFalse(result['owned_group_active_after_cleanup'])
  pid=int(pidfile.read_text())
  try:
   record=Path('/proc')/str(pid)/'stat'
   if record.exists():self.assertIn(record.read_text().split(') ')[1].split()[0],['Z','X'])
  finally:
   try:os.kill(pid,9)
   except ProcessLookupError:pass
 def test_child_file_cap_is_enforced(self):
  output=runner.EXTERNAL/'oversized'
  code='import os,sys\nf=open(sys.argv[1],"wb")\nfor i in range(33):f.write(bytes(1024*1024));f.flush()'
  child=runner.command([sys.executable,'-c',code,output],runner.EXTERNAL/'cap.log',7,64)
  self.assertNotEqual(child['exit_code'],0);self.assertLessEqual(output.stat().st_size,32*1024*1024)
if __name__=='__main__':unittest.main()
