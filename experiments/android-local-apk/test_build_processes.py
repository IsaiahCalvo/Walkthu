"""Regression: long-build ledger overflow cannot prevent owned child cleanup."""
import importlib.util
import os
from pathlib import Path
import subprocess
import sys
import time
import unittest
from unittest.mock import patch

HERE = Path(__file__).resolve().parent
SPEC = importlib.util.spec_from_file_location('walkthu_build_processes', HERE / 'build_processes.py')
PROCESSES = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(PROCESSES)


class BuildOwnershipTests(unittest.TestCase):
    def test_more_than_replay_history_limit_is_valid_for_build(self):
        child = type('Child', (), {'pid': 8})()
        history = {(10000 + i, i) for i in range(513)}
        with patch.object(PROCESSES, 'snapshot', return_value={8: (1, 999, 'S')}):
            PROCESSES.remember(child, history)
        self.assertEqual(len(history), 514)

    def test_overflow_keeps_discovered_identities_for_cleanup(self):
        child = type('Child', (), {'pid': 8})()
        history = set()
        with patch.object(PROCESSES, 'MAX_OBSERVED_IDENTITIES', 1), patch.object(
                PROCESSES, 'snapshot', return_value={8: (1, 999, 'S'), 9: (8, 1000, 'S')}):
            with self.assertRaisesRegex(ValueError, 'owned-build-process-history-cap'):
                PROCESSES.remember(child, history)
        self.assertEqual(history, {(8, 999), (9, 1000)})

    def test_reused_pid_and_zombie_are_not_active(self):
        with patch.object(PROCESSES, 'snapshot', return_value={8: (1, 123, 'S'), 9: (1, 456, 'Z')}):
            self.assertEqual(PROCESSES.active({(8, 122), (9, 456)}), [])

    def test_real_child_is_terminated_even_after_history_cap_failure(self):
        child = subprocess.Popen([sys.executable, '-c', 'import time; time.sleep(30)'], start_new_session=True)
        history = set()
        try:
            with patch.object(PROCESSES, 'MAX_OBSERVED_IDENTITIES', 0):
                with self.assertRaisesRegex(ValueError, 'owned-build-process-history-cap'):
                    PROCESSES.remember(child, history)
                result = PROCESSES.cleanup(child, history)
            self.assertIsNotNone(child.returncode)
            self.assertEqual(result['active_owned_processes_after_cleanup'], 0)
        finally:
            if child.poll() is None:
                os.killpg(child.pid, 9)
                child.wait(timeout=3)

    def test_cleanup_does_not_reenforce_observation_cap(self):
        # This reproduces the original build's exact failure mechanism without
        # launching thousands of compiler children or signalling any fake PID.
        child = type('Child', (), {'pid': 8, 'wait': lambda _self, timeout: 0})()
        history = {(8, 999)}
        with patch.object(PROCESSES, 'MAX_OBSERVED_IDENTITIES', 0), patch.object(
                PROCESSES, 'snapshot', return_value={8: (1, 999, 'Z')}), patch.object(
                PROCESSES.os, 'killpg') as groups:
            result = PROCESSES.cleanup(child, history)
        self.assertEqual(result['active_owned_processes_after_cleanup'], 0)
        self.assertEqual(groups.call_count, 2)


if __name__ == '__main__':
    unittest.main()
