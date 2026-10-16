import json
import tempfile
from pathlib import Path
import unittest
from replay import rows,save_result,require_external_prefix


class PartialOutputTests(unittest.TestCase):
 def test_killed_candidate_retains_complete_rows_and_malformed_count(self):
  with tempfile.TemporaryDirectory()as directory:
   path=Path(directory)/'partial.jsonl'
   path.write_text('{"synthetic_support_eligible":false}\n{"target_ns":')
   parsed,malformed=rows(path,True)
   self.assertEqual(len(parsed),1)
   self.assertFalse(parsed[0]['synthetic_support_eligible'])
   self.assertEqual(malformed,1)
   with self.assertRaises(ValueError):rows(path)

 def test_child_failure_is_persisted_before_nonzero_status_without_performance_gate(self):
  result={'files_unchanged':True,'cases':{name:{'generation':{'exit_code':0},'candidate':{'exit_code':code},'aggregate':{'synthetic_support_eligible':0}}for name,code in [('stereo',0),('mono',124),('empty',0)]}}
  with tempfile.TemporaryDirectory()as directory:
   path=Path(directory)/'result.json'
   self.assertEqual(save_result(result,path),1)
   persisted=json.loads(path.read_text())
   self.assertFalse(persisted['execution_integrity_ok'])
   self.assertEqual(persisted['cases']['mono']['candidate']['exit_code'],124)
   result['cases']['mono']['candidate']['exit_code']=0
   self.assertEqual(save_result(result,path),0)
   result['files_unchanged']=False
   self.assertEqual(save_result(result,path),1)

 def test_external_sibling_is_allowed_but_repository_and_descendant_are_rejected(self):
  here=Path('/scratch/repo/experiments/basalt-runtime/authored')
  require_external_prefix(here,Path('/scratch/external'))
  for root in [Path('/scratch/repo'),Path('/scratch/repo/raw')]:
   with self.assertRaises(ValueError):require_external_prefix(here,root)

 def test_absent_candidate_output_is_retained_as_no_outputs(self):
  with tempfile.TemporaryDirectory()as directory:self.assertEqual(rows(Path(directory)/'missing',True),([],0))


if __name__=='__main__':unittest.main()
