import importlib.util,json,tempfile,unittest
from pathlib import Path
from unittest.mock import patch
spec=importlib.util.spec_from_file_location('frontend_native_runner',Path(__file__).with_name('native_parity.py'));runner=importlib.util.module_from_spec(spec);spec.loader.exec_module(runner)
class Receipts(unittest.TestCase):
 def test_failed_runtime_preserves_seven_not_executed_denominators(self):
  with tempfile.TemporaryDirectory()as directory:
   root=Path(directory);(root/'results').mkdir()
   with patch.object(runner,'HERE',root),patch.object(runner,'run',return_value=False):self.assertEqual(runner.dispatch('run'),1)
   r=json.loads((root/'results/native-runtime.json').read_text());self.assertEqual(r['status'],'failed');self.assertFalse(r['passed']);self.assertEqual(len(r['jobs']),7);self.assertEqual(len(r['action_id']),32)
 def test_exception_replaces_latest_and_uuid_external_receipt(self):
  with tempfile.TemporaryDirectory()as directory:
   root=Path(directory);(root/'results').mkdir();external=root/'external';folder=external/'native-runs'/'authored-uuid';folder.mkdir(parents=True)
   def fail():runner.save('native-runtime.json',{'run_id':'authored-uuid','status':'pending','passed':False,'jobs':{t+'-'+m:{'status':'not-executed'}for t,m in runner.JOBS}});raise ValueError('authored malformed output')
   with patch.object(runner,'HERE',root),patch.object(runner,'ROOT',external),patch.object(runner,'run',side_effect=fail):self.assertEqual(runner.dispatch('run'),1)
   self.assertEqual(json.loads((folder/'receipt.json').read_text())['status'],'failed')
if __name__=='__main__':unittest.main()
