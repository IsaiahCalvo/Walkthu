"""Original MIT source-transform invariants against the pinned external source."""
import importlib.util,unittest
from pathlib import Path
spec=importlib.util.spec_from_file_location('incremental_prepare',Path(__file__).with_name('prepare.py'));p=importlib.util.module_from_spec(spec);spec.loader.exec_module(p)
SOURCE=Path('/workspace/scratch/basalt-runtime-external/source')
class PatchTests(unittest.TestCase):
 def test_complete_numerical_suffix_is_exact_except_observer(self):
  raw=(SOURCE/'src/vi_estimator/sqrt_keypoint_vio.cpp').read_text();text=p.patch_cpp(raw);marker='bool SqrtKeypointVioEstimator<Scalar_>::measure('
  self.assertEqual(text[text.index(marker):].replace('    walkthu_basalt_emit(data->t_ns);\n',''),raw[raw.index(marker):])
 def test_original_one_target_body_retained_without_numeric_rewrite(self):
  raw=(SOURCE/'src/vi_estimator/sqrt_keypoint_vio.cpp').read_text();text=p.patch_cpp(raw)
  start=raw.index('      if (!initialized) {');end=raw.index('      prev_frame = curr_frame;',start)+len('      prev_frame = curr_frame;')
  current=text[text.index('      if (!initialized) {'):text.index('      prev_frame = curr_frame;')+len('      prev_frame = curr_frame;')]
  current=current.replace('if (!data) throw std::runtime_error("incremental preflight violated");','if (!data) break;').replace('if (!data.get()) throw std::runtime_error("incremental preflight violated");','if (!data.get()) break;')
  self.assertEqual(current,raw[start:end])
 def test_header_has_explicit_pump_and_no_implicit_thread_or_join(self):
  raw=(SOURCE/'include/basalt/vi_estimator/sqrt_keypoint_vio.h').read_text();text=p.patch_header(raw)
  self.assertNotIn('processing_thread',text);self.assertIn('pumpOneTarget',text);self.assertIn('finishIncremental',text)
 def test_unsupported_seed_rejects_before_state_writes(self):
  raw=(SOURCE/'src/vi_estimator/sqrt_keypoint_vio.cpp').read_text();text=p.patch_cpp(raw)
  start=text.index('    int64_t t_ns,');end=text.index('template <class Scalar_>',start)
  body=text[start:end].split(' {',1)[1]
  self.assertEqual(body.strip(),'throw std::runtime_error("explicit pose initialization unsupported in incremental API");\n}')
 def test_repatch_is_rejected_instead_of_duplicate_instrumentation(self):
  raw=(SOURCE/'src/vi_estimator/sqrt_keypoint_vio.cpp').read_text()
  with self.assertRaises(ValueError):p.patch_cpp(p.patch_cpp(raw))
if __name__=='__main__':unittest.main()
