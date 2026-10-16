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

class ActualCompiledInputs(unittest.TestCase):
 def test_other_worktree_copy_pin_cannot_substitute_actual_include(self):
  with tempfile.TemporaryDirectory()as directory:
   root=Path(directory);here=root/'actual/experiments/frontend';public=root/'reference/experiments/public';actual=here.parent/'basalt-runtime/authored/common.h';reference=public.parent/'basalt-runtime/authored/common.h'
   for path in [actual,reference]:path.parent.mkdir(parents=True,exist_ok=True);path.write_text('declared original header')
   with patch.object(runner,'HERE',here),patch.object(runner,'PUBLIC',public):
    identity=runner.common_header_identity();frozen={'compiled_common_header':identity,'files_sha256':{str(reference):runner.sha(reference)}}
    with self.assertRaisesRegex(ValueError,'not pinned'):runner.common_header_identity(frozen)
    frozen['files_sha256'][str(actual)]=runner.sha(actual);runner.common_header_identity(frozen);actual.write_text('different actual compiled input')
    frozen['files_sha256'][str(actual)]=runner.sha(actual)
    with self.assertRaisesRegex(ValueError,'differs from declared original'):runner.common_header_identity(frozen)

class AggregateDisk(unittest.TestCase):
 @staticmethod
 def exceed(root):
  # Sparse logical files keep this regression cheap. Each respects32MiB;
  # their135MiB aggregate exceeds128MiB without allocating that much data.
  for index in range(5):
   with (root/('failed-artifact-'+str(index))).open('wb')as f:f.truncate(27*1024*1024)
 def test_final_build_child_aggregate_exceed_cannot_publish_passed(self):
  with tempfile.TemporaryDirectory()as directory:
   here=Path(directory)/'repo';root=Path(directory)/'external';(here/'results').mkdir(parents=True);root.mkdir();calls=[]
   def child(*args):
    calls.append(args)
    if len(calls)==2:self.exceed(root)
    return {'exit_code':0,'wall_s':.001}
   with patch.object(runner,'HERE',here),patch.object(runner,'ROOT',root),patch.object(runner,'verify',return_value={'compiler':'authored-no-compiler'}),patch.object(runner,'command',side_effect=child):self.assertEqual(runner.dispatch('build'),1)
   result=json.loads((here/'results/native-build.json').read_text());self.assertFalse(result['passed']);self.assertEqual(result['steps'][-1]['exit_code'],0);self.assertGreater(result['disk_failure_snapshot']['observed_bytes'],128*1024*1024);self.assertEqual(len(list(root.glob('failed-artifact-*'))),5)
 def test_final_runtime_child_aggregate_exceed_preserves_all_executed_jobs(self):
  with tempfile.TemporaryDirectory()as directory:
   here=Path(directory)/'repo';root=Path(directory)/'external';(here/'results').mkdir(parents=True);root.mkdir();(here/'results/native-build.json').write_text(json.dumps({'passed':True,'binaries_sha256':{}}));calls=[]
   def child(args,log,seconds):
    calls.append(args);log.write_text(json.dumps({'passed':True}))
    if len(args)>=3:Path(args[2]).write_bytes(b'authored-identical-output')
    if len(calls)==7:self.exceed(root)
    return {'exit_code':0,'wall_s':.001}
   with patch.object(runner,'HERE',here),patch.object(runner,'ROOT',root),patch.object(runner,'verify',return_value={}),patch.object(runner,'command',side_effect=child):self.assertEqual(runner.dispatch('run'),1)
   result=json.loads((here/'results/native-runtime.json').read_text());self.assertEqual(len(result['jobs']),7);self.assertTrue(all('child'in job for job in result['jobs'].values()));self.assertEqual(result['status'],'failed');self.assertGreater(result['disk_failure_snapshot']['observed_bytes'],128*1024*1024);self.assertEqual(json.loads((root/'native-runs'/result['run_id']/'receipt.json').read_text())['status'],'failed')

if __name__=='__main__':unittest.main()
