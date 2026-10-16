"""Original MIT cheap authored stage2 cache/budget guards; no numerical replay."""
import hashlib,json,tempfile,unittest
from pathlib import Path
from stage2 import budget,cache_entry,pending_result,unit_identity
from replay import pending_execution
from prepare import sha
class Stage2Tests(unittest.TestCase):
 def test_separate_persisted_stage_does_not_change_original_anchor(self):
  with tempfile.TemporaryDirectory() as folder:
   root=Path(folder);original=root/'budget-origin.json';original.write_text('original-expired')
   first=budget(root,None,2000);self.assertEqual(first['deadline_epoch_s'],2900)
   self.assertEqual(budget(root,{'attempt':1},2300),first)
   self.assertEqual(original.read_text(),'original-expired')
   with self.assertRaises(ValueError):budget(root,{'attempt':1},2900)
 def test_retry_missing_anchor_and_extension_rejected(self):
  with tempfile.TemporaryDirectory() as folder:
   root=Path(folder)
   with self.assertRaises(ValueError):budget(root,{},2000)
   first=budget(root,None,2000);first['deadline_epoch_s']+=1
   (root/'stage2-budget-origin.json').write_text(json.dumps(first))
   with self.assertRaises(ValueError):budget(root,{},2300)
 def test_stale_success_is_replaced_before_long_preflight_with_history(self):
  with tempfile.TemporaryDirectory() as folder:
   root=Path(folder);path=root/'build-stage2.json';old={'completed_estimator':True,'module':{'sha256':'authored'}}
   path.write_text(json.dumps(old));pending_result(path,old)
   self.assertIs(json.loads(path.read_text())['completed_estimator'],False)
   self.assertEqual(json.loads(path.read_text())['previous_runs'],[old])
   execution=root/'execution-stage2.json';execution.write_text(json.dumps({'passed':True,'cases':{'authored':{}}}))
   previous=pending_execution(execution);value=json.loads(execution.read_text())
   self.assertIs(value['passed'],False);self.assertEqual(value['cases'],{})
   self.assertIs(previous[0]['passed'],True)
 def test_driver_extra_flag_has_distinct_unit_identity(self):
  with tempfile.TemporaryDirectory() as folder:
   source=Path(folder)/'source.cpp';source.write_text('authored')
   self.assertNotEqual(unit_identity(source,'fixed'),unit_identity(source,'fixed',['-fignore-exceptions']))
 def test_object_bytes_source_and_common_identity_all_required(self):
  with tempfile.TemporaryDirectory() as folder:
   root=Path(folder);source=root/'source.cpp';source.write_text('authored original');obj=root/'unit-0.o';obj.write_bytes(b'authored-cache-control')
   saved={'identity':hashlib.sha256(('fixed-common'+sha(source)).encode()).hexdigest(),'sha256':sha(obj)}
   self.assertEqual(cache_entry(0,source,'fixed-common',root,saved)['index'],0)
   with self.assertRaises(ValueError):cache_entry(0,source,'other-common',root,saved)
   source.write_text('changed')
   with self.assertRaises(ValueError):cache_entry(0,source,'fixed-common',root,saved)
   source.write_text('authored original');obj.write_bytes(b'changed')
   with self.assertRaises(ValueError):cache_entry(0,source,'fixed-common',root,saved)
if __name__=='__main__':unittest.main()
