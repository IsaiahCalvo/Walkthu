"""Small actual-process checks of the copied root adoption/reap pattern."""
from pathlib import Path
import sys
import tempfile
import time
import unittest
from process_runner import Runner


class ProcessOwnershipControls(unittest.TestCase):
    def test_normal_owned_process_retains_exit_and_strict_group_absence(self):
        with tempfile.TemporaryDirectory() as value:
            receipt={'commands':[]};runner=Runner(Path(value),time.monotonic(),90,receipt)
            record=runner.run([sys.executable,'-c','pass'],'normal',8)
            self.assertEqual(record['actual_exit_code'],0)
            self.assertEqual(record['remaining_after_cleanup'],[])
            self.assertTrue(record['cleanup_complete'])

    def test_term_ignoring_detached_child_reaped_after_actual_leader_exit(self):
        # The leader exits immediately; a real separately-sessioned child stays
        # alive. Linux adoption, not same-group-only polling, must own/reap it.
        code='import os,signal,time; p=os.fork();\nif p==0:\n os.setsid(); signal.signal(signal.SIGTERM,signal.SIG_IGN); time.sleep(30)\nelse:\n time.sleep(.2)'
        with tempfile.TemporaryDirectory() as value:
            receipt={'commands':[]};runner=Runner(Path(value),time.monotonic(),90,receipt)
            record=runner.run([sys.executable,'-c',code],'detached',8)
            self.assertEqual(record['actual_exit_code'],0)
            self.assertTrue(any(p['pgid']!=record['process_group'] for p in record['original_members_before_cleanup']))
            self.assertEqual(record['remaining_after_cleanup'],[])
            self.assertTrue(record['cleanup_complete'])

    def test_actual_timeout_retains_real_signal_exit_and_reaps_before_failure(self):
        with tempfile.TemporaryDirectory() as value:
            receipt={'commands':[]};runner=Runner(Path(value),time.monotonic(),90,receipt)
            with self.assertRaises(RuntimeError):
                runner.run([sys.executable,'-c','import signal,time;signal.signal(signal.SIGTERM,signal.SIG_IGN);time.sleep(30)'],'timeout',8)
            record=receipt['commands'][-1]
            self.assertTrue(record['timed_out']);self.assertEqual(record['actual_exit_code'],-9)
            self.assertEqual(record['status'],'failed');self.assertTrue(record['cleanup_complete'])
            self.assertEqual(record['remaining_after_cleanup'],[])


if __name__=='__main__':unittest.main()
