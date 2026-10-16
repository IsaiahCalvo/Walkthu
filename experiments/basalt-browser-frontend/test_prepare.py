import importlib.util,unittest
from pathlib import Path
spec=importlib.util.spec_from_file_location('frontend_prepare',Path(__file__).with_name('prepare.py'));m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
class SourcePreparation(unittest.TestCase):
 def test_entire_original_math_tracking_replenishment_and_filter_are_exact(self):
  original=m.FRONTEND.read_text();result=m.patch_header(original);self.assertEqual(m.numerical_body(original),m.numerical_body(result));self.assertNotIn('std::thread',result);self.assertIn('  void processFrame(',result);self.assertIn('  void processingLoop()',result)
 def test_patch_rejects_nonmatching_or_already_prepared_source(self):
  result=m.patch_header(m.FRONTEND.read_text())
  with self.assertRaises(ValueError):m.patch_header(result)
  with self.assertRaises(ValueError):m.patch_header('')
 def test_external_output_cannot_modify_repository_or_shared_cache(self):
  for path in [m.HERE,m.CACHE,Path('/workspace/scratch/other-lane')]:
   with self.assertRaises(ValueError):m.external_root(path)
  self.assertEqual(m.external_root(m.EXTERNAL/'port'),m.EXTERNAL/'port')
if __name__=='__main__':unittest.main()
