"""MIT. Authored stat-only output guard controls, no replay/estimator."""
from pathlib import Path
import tempfile,unittest
from replay_resource_supervisor import bounded_bytes,runtime_environment

class GuardControls(unittest.TestCase):
 def test_only_three_forbidden_environment_variables_removed(self):
  source={'NODE_OPTIONS':'authored-options','NODE_PATH':'authored-path','LD_PRELOAD':'authored-preload','PATH':'authored-retained','OTHER':'retained'}
  self.assertEqual(runtime_environment(source),{'PATH':'authored-retained','OTHER':'retained'})
  self.assertEqual(len(source),5)
 def test_absent_and_small_output(self):
  with tempfile.TemporaryDirectory()as d:
   p=Path(d)/'output';self.assertEqual(bounded_bytes(p),0);p.mkdir();(p/'a').write_bytes(b'abc');self.assertEqual(bounded_bytes(p),3)
 def test_count_and_byte_caps(self):
  with tempfile.TemporaryDirectory()as d:
   p=Path(d)
   with(p/'large').open('wb')as f:f.truncate(512*1024**2+1)
   with self.assertRaisesRegex(ValueError,'output-cap'):bounded_bytes(p)
   (p/'large').unlink()
   for i in range(65):(p/str(i)).touch()
   with self.assertRaisesRegex(ValueError,'output-cap'):bounded_bytes(p)
 def test_output_symlink_rejected(self):
  with tempfile.TemporaryDirectory()as d:
   p=Path(d);(p/'link').symlink_to('/tmp')
   with self.assertRaisesRegex(ValueError,'output-symlink'):bounded_bytes(p)

if __name__=='__main__':unittest.main()
