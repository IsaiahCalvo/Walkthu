"""Original MIT deterministic patch-scope tests; no real event/data input."""
import unittest
import difflib
from pathlib import Path
from prepare import patch_driver,patch_estimator,patch_header,patch_clang_keywords,HERE,REPO

class PatchTests(unittest.TestCase):
 def test_estimator_suffix_is_identical_except_observer(self):
  raw=(Path('/workspace/scratch/basalt-runtime-external/source/src/vi_estimator/sqrt_keypoint_vio.cpp')).read_text()
  patched=patch_estimator(raw)
  marker='bool SqrtKeypointVioEstimator<Scalar_>::measure('
  self.assertEqual(raw[raw.index(marker):],patched[patched.index(marker):].replace('    walkthu_basalt_emit(data->t_ns);\n',''))
  self.assertIn('processing_function = proc_func;',patched)
  self.assertNotIn('new std::thread',patched)
  self.assertEqual(patched.count('walkthu_basalt_raw_imu(data->t_ns)'),1)
 def test_header_has_one_shot_deferred_call_not_thread_emulation(self):
  raw=Path('/workspace/scratch/basalt-runtime-external/source/include/basalt/vi_estimator/sqrt_keypoint_vio.h').read_text()
  patched=patch_header(raw)
  self.assertNotIn('processing_thread',patched)
  self.assertIn('auto work = std::move(processing_function);\n      processing_function = nullptr;\n      work();',patched)
 def test_driver_preserves_support_and_raw_clock_logic(self):
  raw=(REPO/'experiments/basalt-runtime/authored/estimate.cpp').read_text();patched=patch_driver(raw)
  self.assertNotIn('std::thread',patched);self.assertNotIn('std::mutex',patched)
  for line in raw.splitlines():
   if any(key in line for key in ['const bool eligible=','const bool clock=','source_clock','capture_id','native_qualified_position','emission.consumed','sensor_to_host_mapping']):
    self.assertIn(line.replace("outputCount.load()","outputCount").replace("eligibleCount.load()","eligibleCount"),patched)
  self.assertIn('packets.size()>=2048',patched);self.assertIn('receiver();',patched)
 def test_nonunique_or_already_patched_sources_fail_closed(self):
  raw=Path('/workspace/scratch/basalt-runtime-external/source/src/vi_estimator/sqrt_keypoint_vio.cpp').read_text()
  for value in [patch_estimator(raw),raw+'\n  processing_thread.reset(new std::thread(proc_func));']:
   with self.assertRaises(ValueError):patch_estimator(value)
 def test_clang_amendment_changes_only_four_disambiguator_keywords(self):
  raw=Path('/workspace/scratch/basalt-runtime-external/source/src/linearization/linearization_abs_qr.cpp').read_text()
  changed=patch_clang_keywords(raw)
  diff=list(difflib.ndiff(raw.splitlines(),changed.splitlines()))
  removed=[line[2:] for line in diff if line.startswith('- ')]
  added=[line[2:] for line in diff if line.startswith('+ ')]
  self.assertEqual(len(removed),4);self.assertEqual(len(added),4)
  self.assertEqual([line.replace('template ','') for line in removed],added)
  with self.assertRaises(ValueError):patch_clang_keywords(changed)
 def test_host_exception_paths_never_return(self):
  source=(HERE/'runtime.cjs').read_text()
  self.assertIn('throw Error(`unsupported-cxx-exception-path:',source)
  self.assertIn('entry.kind',source);self.assertIn("env:{}",source)
  self.assertNotIn('return 0',source)

if __name__=='__main__':unittest.main()
