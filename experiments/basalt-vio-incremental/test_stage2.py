"""Original MIT stage isolation/receipt preflight, no compiler or sensor input."""
import hashlib,json,subprocess,sys,tempfile,unittest
from pathlib import Path
from build_stage2 import stage2_anchor,old_snapshot_unchanged,pin_include_shim
class Stage2Tests(unittest.TestCase):
 def test_actual_include_shim_bytes_and_extra_files_are_checked(self):
  with tempfile.TemporaryDirectory() as folder:
   root=Path(folder)/'shim';(root/'tbb').mkdir(parents=True);f=root/'tbb/serial.h';f.write_text('authored fixture')
   pinned={'shim/tbb/serial.h':hashlib.sha256(f.read_bytes()).hexdigest()}
   self.assertEqual(pin_include_shim(['clang++','-I',str(root)],pinned),{str(f):pinned['shim/tbb/serial.h']})
   f.write_text('changed')
   with self.assertRaises(ValueError):pin_include_shim(['clang++','-I',str(root)],pinned)
   f.write_text('authored fixture');(root/'unexpected.h').write_text('extra')
   with self.assertRaises(ValueError):pin_include_shim(['clang++','-I',str(root)],pinned)
 def test_unpinned_or_ambiguous_shim_root_fails(self):
  for command in [['clang++'],['clang++','-I','/one/shim','-I/two/shim']]:
   with self.subTest(command=command),self.assertRaises(ValueError):pin_include_shim(command,{})
 def test_separate_budget_preserves_first_stage_anchor(self):
  with tempfile.TemporaryDirectory() as folder:
   root=Path(folder);first={'first_start_epoch_s':0,'deadline_epoch_s':900,'budget_s':900}
   (root/'budget-origin.json').write_text(json.dumps(first));a=stage2_anchor(root,None,2000)
   self.assertEqual(a['deadline_epoch_s'],2900);self.assertEqual(stage2_anchor(root,{},2100),a)
   self.assertEqual(json.loads((root/'budget-origin.json').read_text()),first)
   with self.assertRaises(ValueError):stage2_anchor(root,{},2900)
 def test_retry_without_anchor_fails(self):
  with tempfile.TemporaryDirectory() as folder:
   with self.assertRaises(ValueError):stage2_anchor(Path(folder),{},1000)
 def test_invalid_anchor_fails_without_reset(self):
  for start,end in [(float('nan'),1900),(1000,float('inf')),('1000',1900),(1000,2000),(1200,2100)]:
   with self.subTest(start=start,end=end),tempfile.TemporaryDirectory() as folder:
    root=Path(folder);p=root/'budget-origin-stage2.json';p.write_text(json.dumps({'first_start_epoch_s':start,'deadline_epoch_s':end,'budget_s':900}));old=p.read_bytes()
    with self.assertRaises(ValueError):stage2_anchor(root,{},1100)
    self.assertEqual(p.read_bytes(),old)
 def test_changed_compiled_input_is_not_a_tooling_exception(self):
  with self.assertRaisesRegex(ValueError,'compiled first-stage input changed'):
   old_snapshot_unchanged({'source_freeze':{'controls.cpp':'0'*64}})
 def test_failed_preflight_replaces_stale_success_and_preserves_history(self):
  with tempfile.TemporaryDirectory() as folder:
   root=Path(folder);p=root/'build-stage2.json';p.write_text(json.dumps({'completed':True,'attempt':1}))
   command=[sys.executable,str(Path(__file__).with_name('build_stage2.py')),'--cache',folder,'--external',folder,'--batch-external',folder,'--sdk',folder]
   child=subprocess.run(command,capture_output=True,text=True,timeout=10);self.assertNotEqual(child.returncode,0)
   d=json.loads(p.read_text());self.assertFalse(d['completed']);self.assertEqual(d['phase'],'failed');self.assertIn('missing persisted original anchor',d['error']);self.assertTrue(d['previous_runs'][0]['completed']);self.assertNotIn('budget',d)
if __name__=='__main__':unittest.main()
