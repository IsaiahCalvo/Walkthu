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

from controls import hard_control_limits, negative_cases
from replay import case_manifest, durable_json, load_rows, run_candidate
import build_native
import replay
import contextlib


class ReplayGuards(unittest.TestCase):
    @contextlib.contextmanager
    def authored_main_boundaries(self, root):
        """Receipt integration only: no native process or public file is opened."""
        here = root / 'owned'
        here.mkdir()
        (here / 'results').mkdir()
        seeds = [dict(case, directory=str(root / str(case['index'])), files={}) for case in case_manifest()]
        for name, value in [('replay-freeze.json', {'owned_files': {}, 'native_build_freeze_sha256': 'authored'}),
                            ('preflight-freeze.json', {}), ('source-allowlist.json', {'files': []}),
                            ('results/native-preparation.json', {'seed_configs': seeds})]:
            (here / name).write_text(json.dumps(value))
        build = root / 'build.json'
        build.write_text(json.dumps({'status': 'passed', 'no_children_remaining': True,
                                     'frozen_inputs_postcheck': {'status': 'passed'},
                                     'freeze_sha256': 'authored', 'binary': str(root / 'never-executed'),
                                     'binary_sha256': 'authored', 'library_sha256': 'authored'}))
        with contextlib.ExitStack() as stack:
            stack.enter_context(patch.object(replay, 'HERE', here))
            stack.enter_context(patch.object(replay, 'sha', lambda p: replay.ARCHIVE_SHA256 if p == replay.ARCHIVE else 'authored'))
            stack.enter_context(patch.object(replay, 'verify_files'))
            stack.enter_context(patch.object(replay, 'validate_frozen_inputs'))
            stack.enter_context(patch.object(replay, 'run_controls', return_value={'status': 'passed'}))
            stack.enter_context(patch.object(sys, 'argv', ['replay', '--external', str(root), '--build-receipt', str(build), '--execute']))
            yield lambda: next((root / 'replay-attempts').glob('*/result.json'))

    def invoke(self, root, body, seconds=2):
        output = root / 'driver-publication.jsonl'
        command = [sys.executable, '-c', body.replace('OUTPUT_PATH', repr(str(output)))]
        record = run_candidate(command, root / 'native.log', output, root, time.monotonic() + seconds, os.environ.copy(), cleanup_reserve_s=.01)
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
                self.assertEqual(len(row['cases']), 6)
                self.assertTrue(all(case['status'] == 'not-executed' and case['query_denominator'] == 601
                                    and case['suffix_denominator'] == 200 for case in row['cases']))
                self.assertFalse(row['sensors_opened'])
                self.assertFalse(row['ground_truth_opened_after_all_candidates'])
                self.assertTrue(row['no_children_remaining'])

    def test_partial_staging_receipt_never_claims_no_sensor_access(self):
        with tempfile.TemporaryDirectory() as t, self.authored_main_boundaries(Path(t)) as receipt:
            def partial_stage(*_):
                row = json.loads(receipt().read_text())
                self.assertTrue(row['sensor_access_started'])
                self.assertIsNone(row['sensors_opened'])
                raise ValueError('Authored interrupted stage boundary; no public input')
            with patch.object(replay, 'stage', side_effect=partial_stage):
                self.assertEqual(replay.main(), 1)
            row = json.loads(receipt().read_text())
            self.assertTrue(row['sensor_access_started'])
            self.assertIsNone(row['sensors_opened'])
            self.assertFalse(row['ground_truth_opened_after_all_candidates'])

    def test_launch_intent_and_active_pid_never_claim_no_children(self):
        with tempfile.TemporaryDirectory() as t, self.authored_main_boundaries(Path(t)) as receipt:
            def interrupted_launch(*_, on_start, **kwargs):
                intent = json.loads(receipt().read_text())
                self.assertIsNone(intent['no_children_remaining'])
                self.assertTrue(intent['cases'][0]['execution']['launch_intent'])
                on_start({'started': True, 'pid': 123, 'status': 'pending'})
                active = json.loads(receipt().read_text())
                self.assertFalse(active['no_children_remaining'])
                self.assertEqual(active['cases'][0]['execution']['pid'], 123)
                raise ValueError('Authored interrupted launch boundary; no child spawned')
            with patch.object(replay, 'stage', return_value={'source_epoch_ns': '1'}), patch.object(replay, 'run_candidate', side_effect=interrupted_launch):
                self.assertEqual(replay.main(), 1)
            self.assertFalse(json.loads(receipt().read_text())['no_children_remaining'])

    def test_started_child_is_durably_published_before_it_finishes(self):
        with tempfile.TemporaryDirectory() as t:
            root = Path(t)
            result = {'cases': case_manifest()}
            result['cases'][0]['execution'] = {'launch_intent': True, 'started': None}
            receipt = root / 'receipt.json'
            durable_json(receipt, result)
            snapshots = []
            def on_start(evidence):
                result['cases'][0]['execution'] = evidence
                durable_json(receipt, result)
                snapshots.append(json.loads(receipt.read_text()))
            output = root / 'out'
            record = run_candidate([sys.executable, '-c', 'import time;time.sleep(.05);raise SystemExit(7)'],
                                   root / 'log', output, root, time.monotonic() + 2, os.environ.copy(),
                                   on_start=on_start, cleanup_reserve_s=.01)
            self.assertEqual(record['exit_code'], 7)
            self.assertEqual(len(snapshots), 1)
            self.assertTrue(snapshots[0]['cases'][0]['execution']['started'])
            self.assertIsNotNone(snapshots[0]['cases'][0]['execution']['pid'])
            self.assertEqual(len(snapshots[0]['cases']), 6)

    def test_control_log_cap_is_checked_before_write_not_after_bulk_capture(self):
        with tempfile.TemporaryDirectory() as t:
            root = Path(t)
            prior = build_native.MAX_LOG_BYTES, build_native.MAX_BUILD_BYTES
            with hard_control_limits():
                with self.assertRaises(build_native.ProcessFailure) as caught:
                    build_native.bounded_process([sys.executable, '-c', 'print("x"*(2*1024**2))'], root / 'control.log',
                                                  time.monotonic() + 2, root, os.environ.copy())
                self.assertLessEqual((root / 'control.log').stat().st_size, 1024**2)
                self.assertLessEqual(caught.exception.evidence['log_bytes'], 1024**2)
            self.assertEqual((build_native.MAX_LOG_BYTES, build_native.MAX_BUILD_BYTES), prior)

    def test_exit_zero_cannot_hide_cleanup_overrun(self):
        with tempfile.TemporaryDirectory() as t:
            root = Path(t)
            original_cleanup = __import__('replay').terminate_group
            actual_monotonic = time.monotonic
            cleanup_finished = []
            def clock_with_cleanup_cost():
                return actual_monotonic() + (10 if cleanup_finished else 0)
            def costly_cleanup(process):
                result = original_cleanup(process)
                # Keep the real child/cleanup boundary, but inject a deterministic
                # elapsed cleanup cost instead of racing a100ms host deadline.
                cleanup_finished.append(True)
                return result
            with patch('replay.terminate_group', costly_cleanup), patch('replay.time.monotonic', clock_with_cleanup_cost):
                record, _ = self.invoke(root, 'from pathlib import Path;Path(OUTPUT_PATH).write_text("authored")', seconds=2)
            self.assertEqual(record['exit_code'], 0)
            self.assertFalse(record['within_budget'])
            self.assertEqual(record['status'], 'failed')


if __name__ == '__main__':
    unittest.main()
