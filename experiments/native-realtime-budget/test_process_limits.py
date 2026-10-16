# SPDX-License-Identifier: MIT
import pathlib,subprocess,sys,tempfile,unittest
from process_limits import FILE_CAP_BYTES,apply_child_limits

class DeclaredFileBudget(unittest.TestCase):
    def write(self,size):
        with tempfile.TemporaryDirectory(prefix='walkthu-realtime-file-budget-',dir='/tmp') as folder:
            p=pathlib.Path(folder)/'owned-file'
            result=subprocess.run([sys.executable,'-B','-c','import pathlib,sys;pathlib.Path(sys.argv[1]).write_bytes(b"x"*int(sys.argv[2]))',str(p),str(size)],preexec_fn=lambda:apply_child_limits(FILE_CAP_BYTES),stdout=subprocess.PIPE,stderr=subprocess.PIPE,timeout=15)
            return result.returncode,p.stat().st_size if p.exists() else 0
    def test_legal_nine_mib_file_is_not_rejected_by_hidden_eight_mib_limit(self):
        code,size=self.write(9*1024**2)
        self.assertEqual(code,0)
        self.assertEqual(size,9*1024**2)
    def test_declared_sixteen_mib_file_limit_remains_hard(self):
        code,size=self.write(FILE_CAP_BYTES+1)
        self.assertNotEqual(code,0)
        self.assertLessEqual(size,FILE_CAP_BYTES)
    def test_no_arbitrary_larger_file_budget(self):
        with self.assertRaises(ValueError):apply_child_limits(FILE_CAP_BYTES+1)

if __name__=='__main__':unittest.main()
