"""Small authored subprocess/disk/freeze controls; no compiler or estimator."""
import os
from pathlib import Path
import sys
import tempfile
import time
import unittest
from unittest.mock import patch

from build_native import bounded_process, sha, verify_files


class BuildGuards(unittest.TestCase):
    def run_command(self, body, deadline=1):
        with tempfile.TemporaryDirectory() as t:
            root = Path(t)
            log = root / 'log.txt'
            with patch('build_native.MAX_BUILD_BYTES', 1024 * 1024):
                result = bounded_process([sys.executable, '-c', body], log, time.monotonic() + deadline, root, os.environ.copy())
            return result, log.read_bytes()

    def test_actual_authored_child_output_identity_is_retained(self):
        result, body = self.run_command('print("authored subprocess, not estimator")')
        self.assertEqual(result['exit_code'], 0)
        self.assertEqual(result['log_bytes'], len(body))
        self.assertEqual(body, b'authored subprocess, not estimator\n')

    def test_deadline_kills_authored_sleeping_child(self):
        started = time.monotonic()
        with self.assertRaisesRegex(ValueError, 'deadline exceeded'):
            self.run_command('import time; time.sleep(10)', deadline=0.05)
        self.assertLess(time.monotonic() - started, 3)

    def test_nonzero_native_child_cannot_be_passed(self):
        with self.assertRaisesRegex(ValueError, 'nonzero: 7'):
            self.run_command('raise SystemExit(7)')

    def test_expired_or_oversize_pre_spawn_rejects_without_log(self):
        with tempfile.TemporaryDirectory() as t:
            root = Path(t)
            marker = root / 'must-not-exist'
            command = [sys.executable, '-c', f'open({str(marker)!r}, "w").write("bad")']
            for expired in (True, False):
                log = root / ('expired.log' if expired else 'disk.log')
                with patch('build_native.MAX_BUILD_BYTES', -1 if not expired else 1024):
                    with self.assertRaises(ValueError):
                        bounded_process(command, log, time.monotonic() + (-1 if expired else 1), root, os.environ.copy())
                self.assertFalse(marker.exists())
                self.assertFalse(log.exists())

    def test_output_flood_fails_and_does_not_exceed_log_cap(self):
        with patch('build_native.MAX_LOG_BYTES', 128):
            with self.assertRaisesRegex(ValueError, 'log bound exceeded'):
                self.run_command('print("x" * 10000)')

    def test_owned_freeze_rejects_mutated_or_missing_file(self):
        with tempfile.TemporaryDirectory() as t:
            root = Path(t)
            p = root / 'source.cpp'
            p.write_bytes(b'original source')
            pins = {'source.cpp': sha(p)}
            verify_files(root, pins)
            p.write_bytes(b'modified source')
            with self.assertRaises(ValueError):
                verify_files(root, pins)
            p.unlink()
            with self.assertRaises(ValueError):
                verify_files(root, pins)


if __name__ == '__main__':
    unittest.main()
