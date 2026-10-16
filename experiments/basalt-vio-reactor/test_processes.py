"""Authored process controls; no estimator or sensor input."""
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from processes import active, cleanup, remember, watch


class Ownership(unittest.TestCase):
    def test_normal_exit_is_reaped(self):
        child = subprocess.Popen([sys.executable, '-c', 'pass'], start_new_session=True)
        owned = set()
        self.assertEqual(watch(child, 3, owned), 0)
        self.assertEqual(cleanup(child, owned)['active_owned_processes_after_cleanup'], 0)

    def test_detached_term_ignoring_descendant_is_removed_after_leader_exit(self):
        with tempfile.TemporaryDirectory() as folder:
            marker = Path(folder) / 'ready'
            code = "import os,signal,time; p=os.fork();\nif p==0:\n os.setsid();signal.signal(signal.SIGTERM,signal.SIG_IGN);open(" + repr(str(marker)) + ",'w').write(str(os.getpid()));time.sleep(20)\nelse:time.sleep(.6)"
            child = subprocess.Popen([sys.executable, '-c', code], start_new_session=True)
            owned = set()
            try:
                self.assertEqual(watch(child, 3, owned), 0)
                self.assertTrue(marker.exists())
                self.assertTrue(active(owned))
                self.assertEqual(cleanup(child, owned)['active_owned_processes_after_cleanup'], 0)
            finally:
                cleanup(child, owned)

    def test_timeout_preserves_real_exit_and_cleans_child(self):
        child = subprocess.Popen([sys.executable, '-c', 'import time;time.sleep(20)'], start_new_session=True)
        owned = set()
        with self.assertRaises(subprocess.TimeoutExpired):
            watch(child, .15, owned)
        self.assertEqual(cleanup(child, owned)['active_owned_processes_after_cleanup'], 0)
        self.assertIn(child.returncode, [-15, -9])


if __name__ == '__main__':
    unittest.main()
