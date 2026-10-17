"""Tiny authored guard classifications only: no candidate/source body reads."""
import importlib.util,unittest
from pathlib import Path
spec=importlib.util.spec_from_file_location('full_guard',Path(__file__).with_name('full_guard.py'))
g=importlib.util.module_from_spec(spec);spec.loader.exec_module(g)
class Controls(unittest.TestCase):
 def test_prefix_boundary_avoids_foreign_checkout(self):
  p='/workspace/scratch/owned'
  self.assertEqual(g.path_mentions(b'"/workspace/scratch/owned-other/code.py"',[p]),[])
  for b in (b'"/workspace/scratch/owned"',b'/workspace/scratch/owned/code.py\x00',b'/workspace/scratch/owned\n'):
   self.assertEqual(g.path_mentions(b,[p]),[p])
 def test_independent_duplicate_lookup_preserves_all_exact_blobs(self):
  self.assertEqual(g.reverse_blobs({'z':('100644','a'),'a':('100755','a'),'other':('100644','b')}),{'a':['a','z'],'b':['other']})
 def test_data_like_and_large_source_requires_root_duplicate(self):
  self.assertTrue(g.protected('safe-looking/metadata.json',1));self.assertTrue(g.protected('x.ts',262144));self.assertFalse(g.protected('x.ts',262143))
 def test_current_source_scope_excludes_raw_and_capacity_self_reference(self):
  self.assertTrue(g.scan_source('experiments/active/runtime-plan.json'));self.assertTrue(g.scan_source('apps/mobile/source.ts'))
  for p in ('experiments/active/results/raw.jsonl','experiments/data/case.py','docs/research/indoor-capacity-guest-v20/proposal.json','experiments/active/trace.json'):
   self.assertFalse(g.scan_source(p))
if __name__=='__main__':unittest.main()
