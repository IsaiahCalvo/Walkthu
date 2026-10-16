import importlib.util,json,sys,tempfile,unittest
from pathlib import Path
from unittest.mock import patch
spec=importlib.util.spec_from_file_location('jsfeat_runner',Path(__file__).with_name('run.py'));runner=importlib.util.module_from_spec(spec);spec.loader.exec_module(runner)
class FailClosed(unittest.TestCase):
 def setUp(self):
  self.temp=tempfile.TemporaryDirectory();self.root=Path(self.temp.name);(self.root/'results').mkdir();self.here=patch.object(runner,'HERE',self.root);self.here.start();self.external=patch.object(runner,'EXTERNAL',self.root/'external');self.external.start();runner.EXTERNAL.mkdir()
 def tearDown(self):self.external.stop();self.here.stop();self.temp.cleanup()
 def test_child_failure_cannot_return_success_and_stale_build_is_replaced(self):
  runner.save('build.json',{'status':'passed','execution_integrity_ok':True})
  def failed_build():
   child=runner.command([sys.executable,'-c','raise SystemExit(7)'],runner.EXTERNAL/'failure.log',2)
   self.assertEqual(child['exit_code'],7);return False
  with patch.object(runner,'build',failed_build):self.assertEqual(runner.dispatch('build'),1)
  self.assertEqual(json.loads((self.root/'results/build.json').read_text())['status'],'failed')
 def test_contract_failure_is_nonzero_with_failed_receipt(self):
  with patch.object(runner,'run',lambda:False):self.assertEqual(runner.dispatch('run'),1)
  self.assertFalse(json.loads((self.root/'results/replay.json').read_text())['execution_integrity_ok'])
 def test_exception_is_failed_receipt(self):
  with patch.object(runner,'run',side_effect=ValueError('authored invalid contract')):self.assertEqual(runner.dispatch('run'),1)
  self.assertEqual(json.loads((self.root/'results/action-receipt.json').read_text())['status'],'failed')
 def test_exhausted_budget_does_not_spawn(self):
  with patch.object(runner.subprocess,'Popen')as popen:
   with self.assertRaises(ValueError):runner.command(['false'],runner.EXTERNAL/'never.log',0)
   popen.assert_not_called()
 def test_disk_reservation_does_not_spawn(self):
  with patch.object(runner,'disk',return_value=100*1024*1024),patch.object(runner.subprocess,'Popen')as popen:
   with self.assertRaises(ValueError):runner.command(['false'],runner.EXTERNAL/'never.log',1)
   popen.assert_not_called()
 def test_child_file_cap_is_enforced(self):
  output=runner.EXTERNAL/'oversized'
  code='import os,sys\nf=open(sys.argv[1],"wb")\nfor i in range(33):f.write(bytes(1024*1024));f.flush()'
  child=runner.command([sys.executable,'-c',code,output],runner.EXTERNAL/'cap.log',3,64)
  self.assertNotEqual(child['exit_code'],0);self.assertLessEqual(output.stat().st_size,32*1024*1024)
if __name__=='__main__':unittest.main()
