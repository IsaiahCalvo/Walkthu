"""MIT. Actual wait-status decoder control; no process or signal runs."""
from pathlib import Path
from types import SimpleNamespace
import sys
import unittest
sys.path.insert(0,str(Path(__file__).resolve().parent))
from run_guest import observe_reaped_child


class Controls(unittest.TestCase):
    def test_subreaper_never_loses_real_child_wait_status(self):
        for status,expected in [(9,-9),(256,1),(0,0)]:
            child=SimpleNamespace(pid=1234,returncode=None)
            self.assertEqual(observe_reaped_child(child,1234,status),expected)
            self.assertEqual(child.returncode,expected)
        child=SimpleNamespace(pid=1234,returncode=None)
        self.assertIsNone(observe_reaped_child(child,5678,9)); self.assertIsNone(child.returncode)


if __name__=='__main__': unittest.main()
