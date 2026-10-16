"""Authored UNRUN controls. Future separate lease only; no inspected package or image input."""
import os
from pathlib import Path
import subprocess
import sys
import unittest
from reaping import children, cleanup_adopted, enable_subreaper

class ReapingTests(unittest.TestCase):
    def test_flag_and_initial_owner(self):
        observed = enable_subreaper()
        self.assertTrue(observed['linux_child_subreaper'])
        self.assertEqual(observed['owner_pid'], os.getpid())
        self.assertFalse(observed['historical_pid1_zombies_claimed'])

    def test_detached_term_ignoring_orphan_is_adopted_killed_reaped(self):
        enable_subreaper()
        script = 'import os,signal,time\nr,w=os.pipe()\np=os.fork()\nif p:\n os.close(w);os.read(r,1);os._exit(0)\nos.close(r);os.setsid();signal.signal(signal.SIGTERM,signal.SIG_IGN);os.write(w,b"R");os.close(w);time.sleep(30)'
        child = subprocess.Popen([sys.executable, '-c', script], start_new_session=True)
        try:
            child.wait(timeout=1)
            self.assertTrue(children())
        finally:
            if child.poll() is None:
                child.kill()
                child.wait(timeout=1)
            result = cleanup_adopted()
        self.assertTrue(result['reaped'])
        self.assertEqual(result['remaining_owned_children'], [])
        self.assertEqual(children(), {})

    def test_already_exited_adoptee_is_reaped_without_signalling_pid1(self):
        enable_subreaper()
        script = 'import os; p=os.fork(); os._exit(0)'
        child = subprocess.Popen([sys.executable, '-c', script], start_new_session=True)
        child.wait(timeout=1)
        result = cleanup_adopted()
        self.assertEqual(result['remaining_owned_children'], [])
        self.assertNotIn(1, [r['pid'] for r in result['signalled']])

if __name__ == '__main__':
    unittest.main()
