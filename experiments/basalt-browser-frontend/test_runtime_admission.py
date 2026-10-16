import importlib.util
import json
from pathlib import Path
import struct
import tempfile
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('authored_runtime_admission', Path(__file__).with_name('runtime_admission.py'))
runner = importlib.util.module_from_spec(spec)
spec.loader.exec_module(runner)


def fixture_bytes(identity=0):
    # Serialization-only contract fixture, no image/detector/frontend execution.
    data = bytearray()
    for kind in runner.CASES:
        for frame in range(16):
            count = 0 if kind == 'empty' else 1
            data += struct.pack('<qQ', 1000000000 + frame * 50000000, count)
            if count:
                data += struct.pack('<Q6f', identity, *([0.] * 6))
    return data


def frontend_aggregate(mode):
    return {'native_qualified_positions': 0, 'source_ns_exact': True,
            'opencv_use_optimized': mode != 'disabled',
            'cases': {kind: {'frames': 16, 'maximum_current_ids': 0 if kind == 'empty' else 1,
                             'maximum_shared_ids': 0 if kind == 'empty' else 1,
                             'native_qualified_positions': 0} for kind in runner.CASES}}


class AdmissionControls(unittest.TestCase):
    def build_and_audit(self):
        receipt = {'passed': True, 'status': 'passed', 'source_freeze_sha256': 'stage',
                   'inclusive_wall_s': 1., 'child': {'exit_code': 0},
                   'runtime_launched': False, 'jobs': {t + '-' + m: {'status': 'not-executed'} for t, m in runner.JOBS},
                   'binaries_sha256': {t: 'actual-pending-hash' for t in runner.continuation.TARGETS},
                   'actual_dependency_files_sha256': {'authored-dependency': 'actual-pending-hash'}}
        audit = {'schema': 'walkthu-basalt-frontend-independent-compiled-admission-v1', 'passed': True,
                 'compiled_receipt_sha256': 'receipt', 'continuation_source_freeze_sha256': 'stage',
                 'binaries_sha256': dict(receipt['binaries_sha256']),
                 'actual_dependency_files_sha256': dict(receipt['actual_dependency_files_sha256']),
                 'native_qualified_positions': 0}
        return receipt, audit

    def test_complete_independent_audit_required_no_partial_or_wrong_stage(self):
        receipt, audit = self.build_and_audit()
        runner.require_complete_audited_build(receipt, audit, 'receipt', 'stage')
        for replacement in [{}, dict(audit, compiled_receipt_sha256='wrong'), dict(audit, passed=False)]:
            with self.assertRaises(ValueError):
                runner.require_complete_audited_build(receipt, replacement, 'receipt', 'stage')
        receipt['binaries_sha256'].pop('frontend_scalar')
        with self.assertRaises(ValueError):
            runner.require_complete_audited_build(receipt, audit, 'receipt', 'stage')

    def test_no_actual_binary_freeze_without_completed_independent_stage(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / 'actual-binaries.json'
            with patch.object(runner, 'BINARY_FREEZE', path), patch.object(runner, 'complete_current_stage', side_effect=ValueError('not compiled/audited')):
                with self.assertRaises(ValueError):
                    runner.seal()
            self.assertFalse(path.exists())

    def test_id_zero_full_fields_and_all_frames_preserved(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / 'serialization-only.bin'
            path.write_bytes(fixture_bytes())
            summary = runner.inspect_binary(path)
            self.assertTrue(summary['raw_zero_id_preserved'])
            self.assertEqual(summary['frames'], 48)
            nonfinite = fixture_bytes()
            struct.pack_into('<f', nonfinite, 24, float('nan'))
            for data in [fixture_bytes(1), fixture_bytes()[:-1], fixture_bytes() + b'x', nonfinite]:
                path.write_bytes(data)
                with self.assertRaises(ValueError):
                    runner.inspect_binary(path)

    def test_complete_detector_and_frontend_denominators_required(self):
        for data in [{'passed': True, 'native_qualified_positions': 0},
                     {'passed': True, 'native_qualified_positions': 0, 'fast_comparisons': 160, 'grid_comparisons': 55, 'failures': []}]:
            with self.assertRaises(ValueError):
                runner.validate_aggregate('detector_compare', 'matrix', data)
        data = frontend_aggregate('disabled')
        data['cases']['frozen']['frames'] = 15
        with self.assertRaises(ValueError):
            runner.validate_aggregate('frontend_direct', 'disabled', data)

    def execute_fixture(self, directory, fail_final=False, first_wall=.01, mismatch=False, unreturned_child=False):
        here = Path(directory) / 'repo'
        folder = Path(directory) / 'external/uuid'
        (here / 'results').mkdir(parents=True)
        folder.mkdir(parents=True)
        calls = []

        def child(args, log, seconds):
            if seconds <= 4:
                raise ValueError('Budget exhausted before spawn')
            calls.append(args)
            target = Path(args[0]).name
            mode = 'disabled' if 'disable-optimized' in args else 'default'
            aggregate = {'passed': True, 'native_qualified_positions': 0, 'fast_comparisons': 160,
                         'grid_comparisons': 56, 'failures': []} if target == 'detector_compare' else frontend_aggregate(mode)
            log.write_text('malformed-json' if fail_final and len(calls) == 7 else json.dumps(aggregate))
            if target != 'detector_compare':
                data = fixture_bytes()
                if mismatch and target == 'frontend_scalar':
                    struct.pack_into('<f', data, 24, 1.)
                Path(args[2]).write_bytes(data)
            if unreturned_child:
                raise RuntimeError('mocked possible after-spawn cleanup failure')
            return {'exit_code': 0, 'wall_s': first_wall if len(calls) == 1 else .01}

        state = {'passed': False, 'status': 'pending', 'runtime_child_wall_s_sum': 0,
                 'jobs': {t + '-' + m: {'status': 'not-executed'} for t, m in runner.JOBS}}
        with patch.object(runner, 'verify_admission', return_value={}), patch.object(runner.original, 'HERE', here), patch.object(runner.original, 'ROOT', folder.parent), patch.object(runner.original, 'command', side_effect=child):
            runner.execute(state, folder)
        return state, calls

    def test_all_seven_mocked_jobs_and_exact_whole_outputs_required(self):
        with tempfile.TemporaryDirectory() as directory:
            state, calls = self.execute_fixture(directory)
            self.assertTrue(state['passed'])
            self.assertEqual(len(calls), 7)
            self.assertTrue(state['all_six_full_ordered_outputs_identical'])
            self.assertTrue(state['all_six_case_aggregates_identical'])

    def test_final_malformed_output_keeps_seven_executed_records_and_fails(self):
        with tempfile.TemporaryDirectory() as directory:
            state, calls = self.execute_fixture(directory, fail_final=True)
            self.assertFalse(state['passed'])
            self.assertEqual(len(calls), 7)
            self.assertTrue(all('child' in x for x in state['jobs'].values()))
            self.assertEqual(state['jobs']['detector_compare-matrix']['status'], 'failed-output')

    def test_single_finite_affine_bitstream_difference_cannot_pass(self):
        with tempfile.TemporaryDirectory() as directory:
            state, calls = self.execute_fixture(directory, mismatch=True)
            self.assertFalse(state['passed'])
            self.assertFalse(state['all_six_full_ordered_outputs_identical'])
            self.assertEqual(len(calls), 7)

    def test_unreturned_child_charges_elapsed_aborts_later_spawns_preserves_unknown(self):
        with tempfile.TemporaryDirectory() as directory:
            with patch.object(runner.time, 'monotonic', side_effect=[100., 102.5]):
                state, calls = self.execute_fixture(directory, unreturned_child=True)
            self.assertFalse(state['passed'])
            self.assertEqual(len(calls), 1)
            first = state['jobs']['frontend_threaded-default']
            self.assertEqual(first['status'], 'launch-or-exit-unknown')
            self.assertFalse(first['cleanup_proven'])
            self.assertEqual(state['runtime_charged_wall_s_sum'], 2.5)
            self.assertFalse(state['runtime_child_wall_s_sum_complete'])
            self.assertTrue(state['further_spawns_aborted_on_unknown_outcome'])
            self.assertEqual(sum(x['status'] == 'not-executed' for x in state['jobs'].values()), 6)

    def test_exhausted_budget_keeps_all_unexecuted_denominators(self):
        with tempfile.TemporaryDirectory() as directory:
            state, calls = self.execute_fixture(directory, first_wall=26)
            self.assertFalse(state['passed'])
            self.assertEqual(len(calls), 1)
            self.assertEqual(sum(x['status'] == 'not-executed' for x in state['jobs'].values()), 6)

    def test_missing_admission_keeps_uuid_failure_and_original_failed_build(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            here = root / 'repo'
            external = root / 'external'
            (here / 'results').mkdir(parents=True)
            external.mkdir()
            failed = here / 'results/native-build.json'
            failed.write_text('preserved original failure')
            with patch.object(runner, 'ROOT', external), patch.object(runner, 'RESULTS', here / 'results'), patch.object(runner, 'BINARY_FREEZE', here / 'not-created.json'), patch.object(runner.original, 'HERE', here), patch.object(runner.original, 'ROOT', external):
                self.assertEqual(runner.run(), 1)
            state = json.loads((here / 'results' / runner.RESULT_NAME).read_text())
            self.assertEqual(len(state['run_id']), 32)
            self.assertEqual(len(state['jobs']), 7)
            self.assertTrue(all(x['status'] == 'not-executed' for x in state['jobs'].values()))
            self.assertFalse(state['passed'])
            self.assertEqual(failed.read_text(), 'preserved original failure')


if __name__ == '__main__':
    unittest.main()
