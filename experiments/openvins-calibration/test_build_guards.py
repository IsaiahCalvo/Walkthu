"""Small authored subprocess/disk/freeze controls; no compiler or estimator."""
import os
import json
from pathlib import Path
import sys
import subprocess
import tempfile
import time
import unittest
from unittest.mock import patch

from build_native import ProcessFailure, actual_loaded_libraries, bounded_process, remaining_budget, sha, verify_files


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
        with self.assertRaisesRegex(ProcessFailure, 'deadline exceeded') as caught:
            self.run_command('import time; time.sleep(10)', deadline=0.05)
        self.assertLess(time.monotonic() - started, 3)
        record = caught.exception.evidence
        self.assertTrue(record['started'])
        self.assertTrue(record['timed_out'])
        self.assertLess(record['exit_code'], 0)
        self.assertTrue(record['termination']['sigterm_sent'])
        self.assertFalse(record['termination']['original_process_group_still_present'])
        self.assertGreater(record['wall_s'], 0)

    def test_nonzero_native_child_cannot_be_passed(self):
        with self.assertRaisesRegex(ProcessFailure, 'nonzero: 7') as caught:
            self.run_command('raise SystemExit(7)')
        self.assertEqual(caught.exception.evidence['exit_code'], 7)
        self.assertFalse(caught.exception.evidence['timed_out'])
        self.assertTrue(caught.exception.evidence['started'])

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

    def test_aggregate_budget_charges_failed_preflight_and_current_whole_wall(self):
        attempts = [{'status': 'failed', 'wall_s': 20, 'execution_wall_s': 0},
                    {'status': 'failed', 'wall_s': 30, 'execution_wall_s': 10}]
        self.assertEqual(remaining_budget(attempts, 100, 110), 840)
        self.assertLess(remaining_budget(attempts, 100, 1000), 0)
        for bad in (-1, float('nan'), float('inf'), True):
            with self.assertRaises(ValueError):
                remaining_budget([{'wall_s': bad}], 0, 1)

    def test_actual_cli_without_execution_release_keeps_distinct_failed_receipts(self):
        script = Path(__file__).with_name('build_native.py')
        with tempfile.TemporaryDirectory() as t:
            root = Path(t)
            for _ in range(2):
                result = subprocess.run([sys.executable, str(script), '--external', str(root)],
                                        capture_output=True, text=True, timeout=3)
                self.assertEqual(result.returncode, 1)
                self.assertEqual(json.loads(result.stdout)['status'], 'failed')
            receipts = [json.loads(p.read_text()) for p in root.glob('build-attempts/*/receipt.json')]
            self.assertEqual(len(receipts), 2)
            self.assertEqual(len({row['attempt'] for row in receipts}), 2)
            for row in receipts:
                self.assertEqual(row['processes'], [])
                self.assertFalse(row['native_process_started'])
                self.assertFalse(row['compiler_started'])
                self.assertFalse(row['benchmark_started'])
                self.assertTrue(row['no_children_remaining'])
                self.assertGreaterEqual(row['wall_s'], 0)

    def test_actual_loader_paths_must_match_real_audited_file_hashes(self):
        with tempfile.TemporaryDirectory() as t:
            library = Path(t) / 'libauthored.so'
            library.write_bytes(b'authored metadata fixture; not a numeric library')
            approved = {str(library): sha(library)}
            text = f'linux-vdso.so.1 (0x1234)\n libauthored.so => {library} (0x1234)\n'
            self.assertEqual(actual_loaded_libraries(text, approved)[0]['path'], str(library))
            for bad in ('libmissing.so => not found\n', 'unexpected output\n', ''):
                with self.assertRaises(ValueError):
                    actual_loaded_libraries(bad, approved)
            library.write_bytes(b'changed metadata')
            with self.assertRaises(ValueError):
                actual_loaded_libraries(text, approved)


if __name__ == '__main__':
    unittest.main()
