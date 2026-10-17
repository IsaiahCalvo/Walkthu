# SPDX-License-Identifier: MIT
"""Authored metadata/source controls only; no compiler/public case read."""
import json,unittest,os
from run import clean_compiler_environment
from pathlib import Path
H=Path(__file__).resolve().parent
class CapRepair(unittest.TestCase):
 def test_exact_single_source_delta(self):
  p=json.loads((H/'plan-v2.json').read_bytes());original=Path(p['canonical_source']).read_bytes();old=b'file(provenance.at("evidence"),65536);'
  self.assertEqual(original.count(old),1);self.assertEqual((H/'consumer.cpp').read_bytes(),original.replace(old,b'file(provenance.at("evidence"),1024*1024);'))
 def test_case_size_within_new_but_outside_old_cap(self):
  p=json.loads((H/'plan-v2.json').read_bytes());self.assertGreater(p['observed_derivation_document_bytes'],65536);self.assertLessEqual(p['observed_derivation_document_bytes'],1024**2)
 def test_only_one_new_object_in_same22_order(self):
  p=json.loads((H/'plan-v2.json').read_bytes());self.assertEqual((p['reused_GNU_objects'],p['fresh_GNU_TUs'],p['math_TUs_compiled']),(21,1,0));self.assertEqual(len(p['ordered_objects']),22)
  linked=[x for x in p['link_argv']if x.endswith('.o')];self.assertEqual(linked,p['ordered_objects']);self.assertNotIn(str(H.parent/'consumer.cpp'),p['expected_preflight_paths'])
 def test_exact_bound_and_no_math_or_runtime_command(self):
  p=json.loads((H/'plan-v2.json').read_bytes());self.assertEqual(p['consumer_source'],p['compile_argv'][-1]);self.assertIn('-O1',p['compile_argv']);self.assertIn('-DNDEBUG',p['compile_argv']);self.assertIn('-DBASALT_INSTANTIATIONS_DOUBLE',p['compile_argv']);self.assertFalse(p['actual_estimator_or_GT_execution']);self.assertEqual(p['whole_s'],180)
  keys=['CPATH','CPLUS_INCLUDE_PATH','C_INCLUDE_PATH','LIBRARY_PATH','COMPILER_PATH','GCC_EXEC_PREFIX','GCC_SPECS'];saved={k:os.environ.get(k)for k in keys}
  try:
   for k in keys:os.environ[k]='authored-forbidden-compiler-override'
   removed=clean_compiler_environment();self.assertTrue(set(keys).issubset(removed));self.assertTrue(all(k not in os.environ for k in keys))
  finally:
   for k,v in saved.items():
    if v is not None:os.environ[k]=v
if __name__=='__main__':unittest.main()
