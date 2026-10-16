"""Authored lifecycle/file-limit controls; child programs are not estimators."""
import json
import os
import subprocess
from pathlib import Path
import sys
import tempfile
import time
import unittest
from unittest.mock import patch

from controls import negative_cases
from replay import load_rows, run_candidate


class ReplayGuards(unittest.TestCase):
    def invoke(self, root, body, seconds=2):
        output = root / 'driver-publication.jsonl'
        command = [sys.executable, '-c', body.replace('OUTPUT_PATH', repr(str(output)))]
        record = run_candidate(command, root / 'native.log', output, root, time.monotonic() + seconds, os.environ.copy())
        return record, output

    def test_actual_authored_process_ledger_not_numeric_estimator_stub(self):
        with tempfile.TemporaryDirectory() as t:
            root = Path(t)
            record, output = self.invoke(root, 'from pathlib import Path; Path(OUTPUT_PATH).write_text("authored ledger only")')
            self.assertEqual(record['status'], 'exited')
            self.assertTrue(record['started'])
            self.assertEqual(record['exit_code'], 0)
            self.assertTrue(record['no_children_remaining'])
            self.assertEqual(record['output_bytes'], output.stat().st_size)

    def test_nonzero_and_timeout_retained_with_actual_exit_codes(self):
        for body, seconds in (('raise SystemExit(7)', 2), ('import time;time.sleep(10)', .05)):
            with tempfile.TemporaryDirectory() as t:
                root = Path(t)
                record, _ = self.invoke(root, body, seconds)
                self.assertEqual(record['status'], 'failed')
                self.assertTrue(record['no_children_remaining'])
                if seconds == 2:
                    self.assertEqual(record['exit_code'], 7)
                    self.assertFalse(record['timed_out'])
                else:
                    self.assertTrue(record['timed_out'])
                    self.assertLess(record['exit_code'], 0)

    def test_existing_output_not_overwritten_and_budget_exhaustion_never_spawns(self):
        with tempfile.TemporaryDirectory() as t:
            root = Path(t)
            output = root / 'driver-publication.jsonl'
            output.write_text('retain old authored receipt')
            record, _ = self.invoke(root, 'raise SystemExit(99)')
            self.assertFalse(record['started'])
            self.assertEqual(output.read_text(), 'retain old authored receipt')
        with tempfile.TemporaryDirectory() as t:
            record, output = self.invoke(Path(t), 'raise SystemExit(99)', seconds=-1)
            self.assertFalse(record['started'])
            self.assertFalse(output.exists())

    def test_combined_reservation_rejects_before_spawn(self):
        with tempfile.TemporaryDirectory() as t, patch('replay.MAX_DERIVATIVE_BYTES', 16):
            record, output = self.invoke(Path(t), 'raise SystemExit(99)')
            self.assertFalse(record['started'])
            self.assertIn('reservation', record['failure'])
            self.assertFalse(output.exists())

    def test_kernel_output_file_limit_is_real_for_authored_process(self):
        with tempfile.TemporaryDirectory() as t, patch('replay.FILE_LIMIT', 1024):
            root = Path(t)
            record, output = self.invoke(root, 'from pathlib import Path;Path(OUTPUT_PATH).write_text("x"*100000)')
            self.assertEqual(record['status'], 'failed')
            self.assertLessEqual(output.stat().st_size, 1024)
            self.assertTrue(record['no_children_remaining'])

    def test_output_parser_rejects_nonfinite_and_excess_driver_rows(self):
        with tempfile.TemporaryDirectory() as t:
            root = Path(t)
            self.assertEqual(load_rows(root / 'missing'), [])
            path = root / 'rows'
            for body in ('{"x": NaN}\n', '{}\n' * 602, 'truncated{'):
                path.write_text(body)
                with self.assertRaises((ValueError, json.JSONDecodeError)):
                    load_rows(path)

    def test_native_authored_controls_are_eight_rejected_input_paths_only(self):
        with tempfile.TemporaryDirectory() as t:
            root = Path(t)
            cases = negative_cases(root, root / 'guessed.yaml', root / 'real-driver')
            self.assertEqual(len(cases), 8)
            self.assertEqual(len({name for name, _ in cases}), 8)
            self.assertEqual(len((root / 'camera.tsv').read_text().splitlines()), 601)
            self.assertEqual(len((root / 'camera-short.tsv').read_text().splitlines()), 600)
            self.assertFalse((root / 'must-not-open.png').exists())
            self.assertTrue(all('1000000000000000000' in line or line.startswith('100') for line in (root / 'camera.tsv').read_text().splitlines()))

    def test_actual_cli_without_separate_release_opens_no_build_or_benchmark(self):
        with tempfile.TemporaryDirectory() as t:
            root = Path(t)
            command = [sys.executable, str(Path(__file__).with_name('replay.py')), '--external', str(root),
                       '--build-receipt', str(root / 'must-not-open-build-receipt')]
            for _ in range(2):
                result = subprocess.run(command, capture_output=True, text=True, timeout=3)
                self.assertEqual(result.returncode, 1)
            receipts = [json.loads(p.read_text()) for p in root.glob('replay-attempts/*/result.json')]
            self.assertEqual(len({row['attempt'] for row in receipts}), 2)
            for row in receipts:
                self.assertEqual(row['cases'], [])
                self.assertFalse(row['sensors_opened'])
                self.assertFalse(row['ground_truth_opened_after_all_candidates'])
                self.assertTrue(row['no_children_remaining'])


if __name__ == '__main__':
    unittest.main()
